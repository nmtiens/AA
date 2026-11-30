import { parseNameList, expandProjectNames, normName, normNameSql, canonicalProjectName, projectAliasesVersion, ensureProjectAliases } from '../server/projectAlias.js';
import rateLimit from 'express-rate-limit';
import type { Request, Response } from 'express';
import { timedQuery } from '../db.js';
import { requireWarmupSecret } from '../server/auth.js';
import { REPORT_COLUMNS, parseSafeDate, getRelevantVersions, refreshAllDataCache, numericColQualified, sapKeySql } from '../server/data.js';
import { createCache, cachedByVersions } from '../server/cache.js';
import { laGioNghiDb } from '../server/gioNghi.js';
import { app, warmupLimiter } from '../server/app.js';
import { expandWorkshops, workshopGroupsVersion, workshopGroupSql } from '../server/workshopGroups.js';
import {
  chonCuoiThang, ghepDauVaoV5, sqlDonPsa, sqlDongLuong, sqlMoTaPsa, sqlNgayChot, sqlTonKhoV5, sqlTonNgay, tinhTonKhoV5,
  type InputTonKhoV5, type ThamSoSql,
} from '../server/tonKhoV5.js';
import {
  LoiChiTiet, canDocChiTiet, chiTietTonKhoV5, docYeuCauChiTiet, ghepDocThem, laNgay, type BangMoTa, type ChiTietTonKho,
} from '../server/tonKhoV5ChiTiet.js';

// /api/stock/by-project, /api/stock/items, /api/stock/total-count (có lọc): cache theo phiên bản tồn kho +
// sản xuất (xem server/cache.ts). items trả tới 5.000 dòng => giữ ít entry hơn.
const stockQueryCache = createCache<unknown>(40);
const stockItemsCache = createCache<unknown>(10);
const STOCK_VERSION_KEYS = ['stock', 'production'];
// Báo cáo v5: đầu vào đọc 5–10 giây nên giữ lại để bấm chi tiết liên tiếp không đọc lại; mỗi đầu vào ~10 MB => giữ rất ít
const stockHealthVersionKeys = [...STOCK_VERSION_KEYS, 'inventory', 'export'];
const stockHealthInputCache = createCache<InputTonKhoV5>(3);
const stockHealthPayloadCache = createCache<string>(12); // chuỗi JSON của /api/stock/health (xem route)
const stockHealthMoTaCache = createCache<BangMoTa>(1);
const stockHealthDetailCache = createCache<ChiTietTonKho>(20);

interface StockFilterParams {
  congTrinh: string[];
  xuong: string[];
  tinhTrang: string[];
  tinhTrangIpo: string[];
}
const parseStockFilters = (req: Request): StockFilterParams => ({
  // Mọi cách viết của công trình được chọn (xem server/projectAlias.ts)
  congTrinh: expandProjectNames(parseNameList(req.query.congTrinh)).sort(), // sắp xếp => khoá cache không theo thứ tự chọn
  // Xưởng đã gộp -> mọi mã gốc (setup gộp xưởng)
  xuong: expandWorkshops(String(req.query.xuong || '').split(',').map(s => s.trim().toUpperCase()).filter(Boolean)),
  tinhTrang: String(req.query.tinhTrang || '').split(',').map(s => s.trim().toUpperCase()).filter(Boolean).sort(),
  tinhTrangIpo: String(req.query.tinhTrangIpo || '').split(',').map(s => s.trim().toUpperCase()).filter(Boolean).sort(),
});

// [ĐO TIMING] Endpoint từng bị "pending" 25.39s trên production — điểm nóng số 2.
// Nhớ qua cachedByVersions (trước là Map tự viết, không gộp lượt đang chạy: warmup + mở trang / 2 tab cùng chạy câu nặng
// này 2 lần). Khoá: bộ lọc; hợp lệ theo phiên bản ton_kho (+ sản xuất khi lọc xưởng / tình trạng), setup gộp xưởng và
// bảng tên công trình (mặc định của cachedByVersions) — như khoá cũ. Nhánh KHÔNG lọc: thêm bản dùng chung mọi instance
// (khoá = đường dẫn) — kết quả là số cả kho theo ngày chốt, không theo người dùng / quyền và không dùng bảng tên
// (phạm vi theo view đi qua tham số congTrinh = nhánh có lọc, không dùng bản chung).
const refreshStockDatesCache = async (filters: StockFilterParams) => {
  const needsJoin = hasProductionFilter(filters);
  const khongLoc = !needsJoin && filters.congTrinh.length === 0;
  let tinhLai = false;
  const payload = await cachedByVersions(stockQueryCache, `dates|${JSON.stringify(filters)}`, needsJoin ? ['stock', 'production'] : ['stock'], async () => {
  tinhLai = true;
  const conds: string[] = ['s.date_parsed IS NOT NULL'];
  const params: any[] = [];
  if (filters.congTrinh.length) {
    params.push(filters.congTrinh);
    conds.push(`${normNameSql('s.ten_cong_trinh')} = ANY($${params.length}::text[])`);
  }

  // SỬA: thay LEFT JOIN trực tiếp trên toàn bộ lịch sử ton_kho (rất nặng, gây
  // statement timeout) bằng CTE lọc TRƯỚC tập ma_id_sap thỏa điều kiện xưởng/
  // tình trạng/IPO từ production_status_app (bảng snapshot hiện tại, nhỏ hơn
  // nhiều và không có nhiều dòng lặp theo ngày như ton_kho), sau đó chỉ INNER
  // JOIN ton_kho với tập ma_id_sap đã lọc sẵn này — giảm chi phí đáng kể.
  let cteClause = '';
  let joinClause = '';
  if (needsJoin) {
    cteClause = `WITH matched_ids AS (${matchedIdsSql(productionConds(filters, params))})`;
    joinClause = `INNER JOIN matched_ids m ON m.ma_id_sap::text = s.ma_id_sap::text`;
  }

  // Mọi ngày chốt của bảng, kể cả khi phạm vi lọc không còn dòng (ra 0): ngày chốt không phụ thuộc bộ lọc.
  // count = mã giá trị ≠ 0; count0 = mã chỉ có dòng giá trị 0.
  const giaTri = numericColQualified('ton_kho', 's', 'gia_tri');
  const q = `
    ${cteClause ? `${cteClause},` : 'WITH'}
    moi_ngay AS (SELECT DISTINCT date_parsed AS d FROM ton_kho WHERE date_parsed IS NOT NULL),
    loc AS (
      SELECT s.date_parsed AS d,
             COUNT(DISTINCT s.ma_id_sap) FILTER (WHERE ${giaTri} <> 0) AS count,
             COUNT(DISTINCT s.ma_id_sap) AS tat_ca,
             COALESCE(SUM(${giaTri}), 0) AS value
      FROM ton_kho s
      ${joinClause}
      WHERE ${conds.join(' AND ')}
      GROUP BY 1
    )
    SELECT n.d, COALESCE(l.count, 0) AS count, COALESCE(l.tat_ca - l.count, 0) AS count0, COALESCE(l.value, 0) AS value
    FROM moi_ngay n LEFT JOIN loc l ON l.d = n.d
    ORDER BY 1 DESC
  `;
  const r = await timedQuery(q, params);
  // date: chuỗi ISO (đúng chuỗi res.json vẫn tạo từ Date) => bản tính tại chỗ và bản đọc từ jsonb dùng chung giống hệt nhau
  return r.rows.map(row => ({
    date: row.d instanceof Date ? row.d.toISOString() : row.d,
    count: Number(row.count), count0: Number(row.count0), value: Number(row.value),
  }));
  }, workshopGroupsVersion(), khongLoc ? '/api/stock/dates' : '');
  return { payload, fromCache: !tinhLai };
};

// Tập ma_id_sap thoả bộ lọc xưởng / tình trạng / IPO — xét DÒNG SẢN XUẤT MỚI NHẤT của mỗi mã
// (giống biểu đồ tồn theo xưởng: buildMatchedProductionCTE). Trước đây xét mọi dòng nên 1 mã có
// dòng ở nhiều xưởng bị tính vào mọi xưởng đó => tổng các xưởng khi lọc lớn hơn tổng thật.
// Điều kiện gộp thành 1 cột boolean `ok` rồi lọc `WHERE ok`: lọc thẳng 2 điều kiện trở lên (vd. tình trạng +
// IPO) Postgres ước ~1 mã rồi chọn nested loop so từng dòng tồn với từng mã => 9–15s, vượt statement timeout.
// Cột boolean không có thống kê => ước 50% số mã => hash join (~0,1–0,2s).
// Mã SAP phía sản xuất chuẩn hoá về 12 số (sapKeySql) — cột ra ma_id_sap là text đã chuẩn hoá.
const PSA_SAP_KEY = sapKeySql('ma_id_sap');
const matchedIdsSql = (pConds: string[]) => `
  SELECT ma_id_sap FROM (
    SELECT DISTINCT ON (${PSA_SAP_KEY}) ${PSA_SAP_KEY} AS ma_id_sap${pConds.length ? `, (${pConds.join(' AND ')}) AS ok` : ''}
    FROM production_status_app
    WHERE ma_id_sap IS NOT NULL
    ORDER BY ${PSA_SAP_KEY}, updated_at DESC NULLS LAST, id DESC
  ) lp${pConds.length ? ' WHERE ok' : ''}
`;

// Điều kiện xưởng / tình trạng / IPO (theo dòng sản xuất mới nhất của mã) — đẩy tham số vào params
const productionConds = (filters: StockFilterParams, params: any[]): string[] => {
  const pConds: string[] = [];
  if (filters.xuong.length) { params.push(filters.xuong); pConds.push(`UPPER(TRIM(xuong_chinh)) = ANY($${params.length}::text[])`); }
  if (filters.tinhTrang.length) { params.push(filters.tinhTrang); pConds.push(`UPPER(TRIM(tinh_trang)) = ANY($${params.length}::text[])`); }
  if (filters.tinhTrangIpo.length) { params.push(filters.tinhTrangIpo); pConds.push(`UPPER(TRIM(tinh_trang_ipo)) = ANY($${params.length}::text[])`); }
  return pConds;
};
const hasProductionFilter = (filters: StockFilterParams) =>
  filters.xuong.length > 0 || filters.tinhTrang.length > 0 || filters.tinhTrangIpo.length > 0;

// Điều kiện phạm vi công trình / xưởng / tình trạng / IPO trên bảng ton_kho (alias tuỳ chọn) — dùng cho
// CSV / đếm dòng / chi tiết từng mã; cùng tập mã với /api/stock/by-project (matchedIdsSql)
const stockScopeConds = (filters: StockFilterParams, params: any[], alias = '', withProject = true): string[] => {
  const a = alias ? `${alias}.` : '';
  const conds: string[] = [];
  if (withProject && filters.congTrinh.length) {
    params.push(filters.congTrinh);
    conds.push(`${normNameSql(`${a}ten_cong_trinh`)} = ANY($${params.length}::text[])`);
  }
  if (hasProductionFilter(filters)) {
    conds.push(`${a}ma_id_sap::text IN (SELECT mi.ma_id_sap::text FROM (${matchedIdsSql(productionConds(filters, params))}) mi)`);
  }
  return conds;
};

app.get('/api/stock/dates', async (req: Request, res: Response) => {
  try {
    const { payload } = await refreshStockDatesCache(parseStockFilters(req));
    res.json(payload);
  } catch (error) {
    console.error('Lỗi stock/dates:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// ============================================================================
// WARM-UP ENDPOINT — nay yêu cầu header x-warmup-key + rate limit riêng
// (trước đây public hoàn toàn, có thể bị gọi dồn dập để ép tính lại cache nặng)
// ============================================================================
app.get('/api/warmup', warmupLimiter, requireWarmupSecret, async (_req: Request, res: Response) => {
  if (laGioNghiDb()) return res.json({ ok: true, boQua: 'gio-nghi-db' });
  const startedAt = Date.now();
  const warmed: string[] = [];
  try {
    const { fromCache: allDataFromCache } = await refreshAllDataCache();
    warmed.push(allDataFromCache ? 'all-data (cached)' : 'all-data (refreshed)');

    // MỚI: chỉ warm-up cache cho trường hợp KHÔNG lọc (mặc định), vì không thể
    // warm trước mọi tổ hợp filter có thể có.
    const { fromCache: stockFromCache } = await refreshStockDatesCache({
      congTrinh: [], xuong: [], tinhTrang: [], tinhTrangIpo: [],
    });
    warmed.push(stockFromCache ? 'stock-dates (cached)' : 'stock-dates (refreshed)');

    res.json({ ok: true, warmed, ms: Date.now() - startedAt });
  } catch (error) {
    console.error('Lỗi warmup:', error);
    res.status(500).json({ ok: false, error: 'Warmup failed' });
  }
});

// Trả về: tồn kho theo công trình, tại 1 ngày cụ thể
app.get('/api/stock/by-project', async (req: Request, res: Response) => {
  try {
    const { date } = req.query as { date: string };
    if (!date) return res.status(400).json({ error: 'Missing date' });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !parseSafeDate(date)) return res.status(400).json({ error: 'Invalid date' });

    const filters = parseStockFilters(req);
    const needsJoin = hasProductionFilter(filters);

    const rows = await cachedByVersions(stockQueryCache, `by-project|${date}|${JSON.stringify(filters)}`, STOCK_VERSION_KEYS, async () => {
    // Chỉ dòng giá trị ≠ 0: cùng tập với thẻ 6 và báo cáo v5
    const conds: string[] = ['s.date_parsed = $1', `${numericColQualified('ton_kho', 's', 'gia_tri')} <> 0`];
    const params: any[] = [date];
    if (filters.congTrinh.length) {
      params.push(filters.congTrinh);
      conds.push(`${normNameSql('s.ten_cong_trinh')} = ANY($${params.length}::text[])`);
    }

    let cteClause = '';
    let joinClause = '';
    if (needsJoin) {
      cteClause = `WITH matched_ids AS (${matchedIdsSql(productionConds(filters, params))})`;
      joinClause = `INNER JOIN matched_ids m ON m.ma_id_sap::text = s.ma_id_sap::text`;
    }

    const q = `
      ${cteClause}
      SELECT COALESCE(NULLIF(MIN(TRIM(REGEXP_REPLACE(s.ten_cong_trinh, '\\s+', ' ', 'g'))), ''), 'Chưa xác định') AS name,
            COUNT(DISTINCT s.ma_id_sap) AS count,
             COALESCE(SUM(${numericColQualified('ton_kho', 's', 'gia_tri')}), 0) AS value
      FROM ton_kho s
      ${joinClause}
      WHERE ${conds.join(' AND ')}
      GROUP BY ${normNameSql('s.ten_cong_trinh')} -- tên chuẩn hoá như khi lọc / xem chi tiết
      ORDER BY value DESC
    `;
    const r = await timedQuery(q, params);
    // Gộp các cách viết của cùng 1 công trình về tên chuẩn — khớp biểu đồ nhập / xuất kho theo công trình
    const merged = new Map<string, { count: number; value: number }>();
    for (const row of r.rows) {
      const name = row.name === 'Chưa xác định' ? row.name : canonicalProjectName(row.name);
      const e = merged.get(name) ?? { count: 0, value: 0 };
      e.count += Number(row.count);
      e.value += Number(row.value);
      merged.set(name, e);
    }
    return [...merged.entries()].map(([name, v]) => ({ name, ...v })).sort((a, b) => b.value - a.value);
    }, workshopGroupsVersion());
    res.json(rows);
  } catch (error) {
    console.error('Lỗi stock/by-project:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// Tồn kho theo công trình × nhóm sản phẩm × khu vực × khách hàng (thẻ Nhóm đơn hàng khi chọn thanh Tồn kho của
// phễu). Cùng tập dòng, cùng phạm vi lọc với /api/stock/by-project (tổng value / count bằng nhau).
// Thông tin của dòng tồn tra sang bảng sản xuất: theo HEX (như XLOOKUP HEX -> PHÂN LOẠI NHÓM của file TON_KHO),
// không có HEX (hoặc HEX 0 / không có trong bảng) thì theo mã ID SAP đã chuẩn hoá 12 số (PSA_SAP_KEY). Nhóm SP còn tra
// thêm bảng phân loại của file TON_KHO (ton_kho_phan_loai): HEX -> bảng sản xuất, HEX -> bảng đó, mã SAP -> bảng sản
// xuất, mã SAP -> bảng đó; vẫn không ra => null. Khu vực / khách hàng null thì trình duyệt tra tiếp theo tên công trình.
// count: mỗi mã SAP của 1 công trình chỉ đếm 1 lần, ở nhóm của dòng tồn giá trị lớn nhất của mã (bằng by-project).
app.get('/api/stock/by-project-nhom', async (req: Request, res: Response) => {
  try {
    const { date } = req.query as { date: string };
    if (!date) return res.status(400).json({ error: 'Missing date' });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !parseSafeDate(date)) return res.status(400).json({ error: 'Invalid date' });

    const filters = parseStockFilters(req);
    const needsJoin = hasProductionFilter(filters);

    const rows = await cachedByVersions(stockQueryCache, `by-project-nhom3|${date}|${JSON.stringify(filters)}`, STOCK_VERSION_KEYS, async () => {
      const giaTri = numericColQualified('ton_kho', 's', 'gia_tri');
      const conds: string[] = ['s.date_parsed = $1', `${giaTri} <> 0`];
      const params: any[] = [date];
      if (filters.congTrinh.length) {
        params.push(filters.congTrinh);
        conds.push(`${normNameSql('s.ten_cong_trinh')} = ANY($${params.length}::text[])`);
      }
      const ttCot = `NULLIF(TRIM(phan_loai_nhom_san_pham), '') AS pl, NULLIF(TRIM(khu_vuc_du_an), '') AS kv, NULLIF(TRIM(khach_hang), '') AS kh`;
      const ctes: string[] = [];
      let joinClause = '';
      if (needsJoin) {
        ctes.push(`matched_ids AS (${matchedIdsSql(productionConds(filters, params))})`);
        joinClause = `INNER JOIN matched_ids m ON m.ma_id_sap::text = s.ma_id_sap::text`;
      }
      // Chỉ tra các HEX / mã có trong tồn kho của ngày đó (đỡ quét cả bảng sản xuất 2 lần)
      ctes.push(
        `ton AS (SELECT s.ten_cong_trinh, s.ma_id_sap::text AS ma,
                  CASE WHEN s.hex > 0 AND s.hex = TRUNC(s.hex) AND s.hex < 9e15 THEN s.hex::bigint END AS hex,
                  ${giaTri} AS gia
           FROM ton_kho s ${joinClause} WHERE ${conds.join(' AND ')})`,
        `tt_hex AS (SELECT DISTINCT ON (hex) hex, ${ttCot}
           FROM production_status_app WHERE hex IN (SELECT hex FROM ton WHERE hex IS NOT NULL)
           ORDER BY hex, updated_at DESC NULLS LAST, id DESC)`,
        `tt_sap AS (SELECT DISTINCT ON (${PSA_SAP_KEY}) ${PSA_SAP_KEY} AS ms, ${ttCot}
           FROM production_status_app
           WHERE ma_id_sap IS NOT NULL AND ${PSA_SAP_KEY} IN (SELECT ma FROM ton)
             AND NULLIF(TRIM(phan_loai_nhom_san_pham), '') IS NOT NULL
           ORDER BY ${PSA_SAP_KEY}, updated_at DESC NULLS LAST, id DESC)`,
        `dong AS (SELECT t.ten_cong_trinh, ${normNameSql('t.ten_cong_trinh')} AS ct, t.ma, t.gia,
                  COALESCE(th.pl, ph.phan_loai, ts.pl, ps.phan_loai) AS nhom,
                  CASE WHEN th.hex IS NOT NULL THEN th.kv ELSE ts.kv END AS kv,
                  CASE WHEN th.hex IS NOT NULL THEN th.kh ELSE ts.kh END AS kh
           FROM ton t LEFT JOIN tt_hex th ON th.hex = t.hex LEFT JOIN tt_sap ts ON ts.ms = t.ma
           -- Bảng phân loại của file TON_KHO (DEMAND theo HEX, MASTER_TON_KHO theo mã SAP) — 2026-11-28_ton_kho_phan_loai.sql
           LEFT JOIN ton_kho_phan_loai ph ON ph.loai = 'hex' AND ph.khoa = t.hex::text
           LEFT JOIN ton_kho_phan_loai ps ON ps.loai = 'sap' AND ps.khoa = t.ma)`,
        // Mỗi (công trình, mã) đếm 1 lần — ở nhóm của dòng giá trị lớn nhất
        `dem AS (SELECT DISTINCT ON (ct, ma) ct, ma, nhom, kv, kh FROM dong ORDER BY ct, ma, ABS(gia) DESC, nhom, kv, kh)`,
      )
      const q = `
        WITH ${ctes.join(',\n')}
        SELECT COALESCE(NULLIF(MIN(TRIM(REGEXP_REPLACE(d.ten_cong_trinh, '\\s+', ' ', 'g'))), ''), 'Chưa xác định') AS name,
               d.nhom, d.kv, d.kh, SUM(d.gia) AS value,
               (SELECT COUNT(*) FROM dem x WHERE x.ct = d.ct AND x.nhom IS NOT DISTINCT FROM d.nhom
                  AND x.kv IS NOT DISTINCT FROM d.kv AND x.kh IS NOT DISTINCT FROM d.kh) AS count
        FROM dong d
        GROUP BY d.ct, d.nhom, d.kv, d.kh
      `;
      const r = await timedQuery(q, params);
      const merged = new Map<string, { name: string; nhom: string | null; kv: string | null; kh: string | null; count: number; value: number }>();
      for (const row of r.rows) {
        const name = row.name === 'Chưa xác định' ? row.name : canonicalProjectName(row.name);
        const khoa = [name, row.nhom ?? '', row.kv ?? '', row.kh ?? ''].join('|');
        const e = merged.get(khoa) ?? { name, nhom: row.nhom ?? null, kv: row.kv ?? null, kh: row.kh ?? null, count: 0, value: 0 };
        e.count += Number(row.count);
        e.value += Number(row.value);
        merged.set(khoa, e);
      }
      return [...merged.values()].sort((a, b) => b.value - a.value);
    }, workshopGroupsVersion());
    res.json(rows);
  } catch (error) {
    console.error('Lỗi stock/by-project-nhom:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// Báo cáo "Tồn kho thành phẩm" v5 tại 1 ngày chốt (cửa sổ Tồn kho, tab Tổng quan sức khoẻ). Cùng phạm vi lọc với
// /api/stock/by-project. Route chỉ đọc dữ liệu; cách tính và câu truy vấn ở server/tonKhoV5.ts. Giá trị: triệu đồng.
// Bỏ lọc tinhTrang: cột production_status_app.tinh_trang đã đổi nội dung, báo cáo này không dùng
const parseHealthFilters = (req: Request): StockFilterParams => ({ ...parseStockFilters(req), tinhTrang: [] });
const healthCoLoc = (filters: StockFilterParams) => filters.congTrinh.length > 0 || hasProductionFilter(filters);
const thamSoHealth = (date: string, filters: StockFilterParams, cuoiThang: string[]): ThamSoSql => ({
  date,
  cuoiThang,
  giaTriTon: numericColQualified('ton_kho', 's', 'gia_tri'),
  tienNhap: numericColQualified('nhap_kho', 'n', 'thanh_tien_nhap_kho'),
  soLuongXuat: numericColQualified('xuat_kho', 'x', 'so_luong_xuat_kho'),
  phamViTon: ps => stockScopeConds(filters, ps, 's'),
  phamViPsa: healthCoLoc(filters) ? ps => productionConds(filters, ps) : null,
});
// DB gói free có lúc khựng hàng chục giây rồi cắt kết nối: câu đọc chạy lại 1 lần là qua, khỏi báo lỗi cho người xem
const docLaiKhiDutKetNoi = async <T>(doc: () => Promise<T>): Promise<T> => {
  try {
    return await doc();
  } catch (e) {
    if (!/idle-in-transaction|Connection terminated|conn crashed/i.test(String((e as Error)?.message))) throw e;
    return doc();
  }
};

const docDauVaoHealth = (date: string, filters: StockFilterParams) =>
  cachedByVersions(stockHealthInputCache, `${date}|${JSON.stringify(filters)}`, stockHealthVersionKeys, () => docLaiKhiDutKetNoi(async () => {
    const chot = sqlNgayChot(date);
    const ngayChot = (await timedQuery(chot.sql, chot.params)).rows.map(r => String(r.d));
    const c = sqlTonKhoV5(thamSoHealth(date, filters, chonCuoiThang(ngayChot)));
    const [ton, tonMoc, psa, luong] = await Promise.all([
      timedQuery(c.ton.sql, c.ton.params),
      timedQuery(c.tonMoc.sql, c.tonMoc.params, { workMemMb: 32 }),
      timedQuery(c.psa.sql, c.psa.params, { workMemMb: 32 }),
      timedQuery(c.luong.sql, c.luong.params, { workMemMb: 32 }),
    ]);
    return { ...ghepDauVaoV5(date, ngayChot, { ton: ton.rows, tonMoc: tonMoc.rows, psa: psa.rows, luong: luong.rows }), tenChuan: t => normName(canonicalProjectName(t)) };
  }), `${workshopGroupsVersion()}|${projectAliasesVersion()}`);

const CHO_BANG_TEN_MS = 2000;
app.get('/api/stock/health', async (req: Request, res: Response) => {
  try {
    const { date } = req.query;
    if (!laNgay(date)) return res.status(400).json({ error: 'Invalid date' });
    const filters = parseHealthFilters(req);
    // Xem toàn kho: kết quả không theo người dùng / quyền (phạm vi view đi qua tham số congTrinh = nhánh có lọc) => lưu
    // thêm bản dùng chung mọi instance, instance mới khỏi chạy lại 5 câu đọc 5–10 giây. Payload có đếm công trình theo
    // bảng tên nên CHỈ đọc / ghi bản chung khi bảng tên đã nạp (phiên bản bảng tên nằm trong extraVersion): instance
    // mới chờ bảng tên tối đa CHO_BANG_TEN_MS (thường là 1 câu đọc bản lưu); chưa kịp thì chạy như cũ, không dùng bản chung.
    // 1 dòng trong api_result_cache, ghi đè theo ngày xem gần nhất (ngày nằm trong extraVersion).
    // Nhớ CHUỖI JSON (không phải object): jsonb sắp lại thứ tự khoá của object, mà giao diện duyệt Object.keys của
    // các bảng theo dự án => lưu chuỗi để bản đọc từ DB giống từng byte bản tính tại chỗ (đúng chuỗi res.json tạo ra).
    let khoaChung = '';
    if (!healthCoLoc(filters)) {
      if (!projectAliasesVersion()) {
        await Promise.race([ensureProjectAliases().catch(() => { /* giữ bảng cũ */ }), new Promise(resolve => setTimeout(resolve, CHO_BANG_TEN_MS))]);
      }
      if (projectAliasesVersion()) khoaChung = 'stock-health';
    }

    const chuoi = await cachedByVersions(stockHealthPayloadCache, `health5|${date}|${JSON.stringify(filters)}`, stockHealthVersionKeys,
      async () => JSON.stringify(tinhTonKhoV5(await docDauVaoHealth(date, filters))), `${workshopGroupsVersion()}|${projectAliasesVersion()}|${date}`, khoaChung);
    res.type('json').send(chuoi);
  } catch (error) {
    console.error('Lỗi stock/health:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// Hạng mục / xưởng / nhóm SP của cả PSA: HEX trước, không có thì dòng mới nhất của mã SAP (như /api/stock/items)
const docMoTaHealth = () => cachedByVersions(stockHealthMoTaCache, 'mo-ta', ['production'], async () => {
  const c = sqlMoTaPsa(PSA_SAP_KEY, workshopGroupSql);
  const bang: BangMoTa = { hex: new Map(), sap: new Map() };
  for (const r of (await timedQuery(c.sql, c.params, { workMemMb: 32 })).rows) {
    const m = { hm: r.hm ?? null, xg: r.xg || null, nsp: r.nsp ?? null };
    if (r.hex && !bang.hex.has(r.hex)) bang.hex.set(r.hex, m);
    if (r.sap && !bang.sap.has(r.sap)) bang.sap.set(r.sap, m);
  }
  return bang;
}, workshopGroupsVersion());

// Danh sách dòng tạo nên 1 con số của báo cáo v5: loai + tham số ở đầu server/tonKhoV5ChiTiet.ts. Cùng đầu vào và bộ lọc với /api/stock/health.
app.get('/api/stock/health/chi-tiet', async (req: Request, res: Response) => {
  try {
    const { date } = req.query;
    if (!laNgay(date)) return res.status(400).json({ error: 'Invalid date' });
    const filters = parseHealthFilters(req);
    const yc = docYeuCauChiTiet(req.query as Record<string, unknown>);
    if (healthCoLoc(filters) && (yc.loai === 'du' || yc.loai === 'so_sach')) return res.status(400).json({ error: 'Chỉ tính khi xem toàn kho' });

    const payload = await cachedByVersions(stockHealthDetailCache, `${date}|${JSON.stringify(filters)}|${JSON.stringify(yc)}`, stockHealthVersionKeys, async () => {
      const [input, moTa] = await Promise.all([docDauVaoHealth(date, filters), docMoTaHealth()]);
      const can = canDocChiTiet(input, yc);
      const t = thamSoHealth(date, filters, []);
      const doc = (c: { sql: string; params: unknown[] }) => docLaiKhiDutKetNoi(async () => (await timedQuery(c.sql, c.params as any[])).rows);
      const [tonNgay, nhap, xuat, don] = await Promise.all([
        can.tonNgay.length ? doc(sqlTonNgay(t, can.tonNgay)) : null,
        can.nhap ? doc(sqlDongLuong(t, { loai: 'n', ...can.nhap })) : null,
        can.xuat ? doc(sqlDongLuong(t, { loai: 'x', ...can.xuat })) : null,
        can.don ? doc(sqlDonPsa(t, can.don)) : null,
      ]);
      return chiTietTonKhoV5(input, yc, { moTa, ...ghepDocThem(can.tonNgay, tonNgay, nhap, xuat, don) });
    }, workshopGroupsVersion());
    res.json(payload);
  } catch (error) {
    if (error instanceof LoiChiTiet) return res.status(400).json({ error: error.message });
    console.error('Lỗi stock/health/chi-tiet:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// Chi tiết TỪNG MÃ tồn kho tại 1 ngày (bấm số "P022. TỒN KHO" ở phễu).
// project = 1 công trình (bỏ trống = mọi công trình trong phạm vi lọc congTrinh / xuong).
// Kèm hạng mục / xưởng / nhóm SP lấy từ production_status_app theo mã ID SAP.
const STOCK_ITEMS_LIMIT = 5000;
app.get('/api/stock/items', async (req: Request, res: Response) => {
  try {
    const { date } = req.query as { date: string };
    if (!date) return res.status(400).json({ error: 'Missing date' });
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !parseSafeDate(date)) return res.status(400).json({ error: 'Invalid date' });
    const project = String(req.query.project || '').trim().toUpperCase();
    const filters = parseStockFilters(req);

    const payload = await cachedByVersions(stockItemsCache, `items|${date}|${project}|${JSON.stringify(filters)}`, STOCK_VERSION_KEYS, async () => {
    const conds: string[] = ['s.date_parsed = $1', `${numericColQualified('ton_kho', 's', 'gia_tri')} <> 0`];
    const params: any[] = [date];
    if (project === 'CHƯA XÁC ĐỊNH') {
      conds.push(`TRIM(COALESCE(s.ten_cong_trinh, '')) = ''`);
    } else if (project) {
      // Tên chuẩn (dòng ở biểu đồ theo công trình) -> mọi cách viết của cùng công trình
      params.push(expandProjectNames([project]));
      conds.push(`${normNameSql('s.ten_cong_trinh')} = ANY($${params.length}::text[])`);
    }
    // Công trình (khi không chọn 1 công trình cụ thể) + xưởng / tình trạng / IPO — cùng tập mã với
    // /api/stock/by-project (trước bỏ qua tinhTrang / tinhTrangIpo => tổng chi tiết lớn hơn biểu đồ)
    conds.push(...stockScopeConds(filters, params, 's', !project));
    params.push(STOCK_ITEMS_LIMIT + 1);

    const r = await timedQuery(
      // Dòng sản xuất mới nhất của mỗi mã: tính 1 lần rồi nối (trước dùng LATERAL tra lại cho TỪNG mã
      // tồn => ~4k lần quét bảng sản xuất, vượt statement timeout khi không lọc công trình)
      `WITH p AS (
         SELECT DISTINCT ON (${PSA_SAP_KEY}) ${PSA_SAP_KEY} AS sap_id, ten_hang_muc, xuong_chinh, phan_loai_nhom_san_pham
         FROM production_status_app
         WHERE ma_id_sap IS NOT NULL
         ORDER BY ${PSA_SAP_KEY}, updated_at DESC NULLS LAST, id DESC
       ),
       -- Hạng mục của CHÍNH HEX tồn kho (công trình -> hạng mục -> ...): nhiều HEX dùng chung 1 mã SAP nên tra theo mã
       -- có thể ra tên / xưởng của HEX khác; chỉ dòng tồn không có HEX mới lấy theo mã SAP
       h AS (
         SELECT DISTINCT ON (hex::text) hex::text AS hex, ten_hang_muc, xuong_chinh, phan_loai_nhom_san_pham
         FROM production_status_app
         WHERE hex IS NOT NULL AND hex::text IN (SELECT DISTINCT hex::bigint::text FROM ton_kho WHERE date_parsed = $1 AND hex IS NOT NULL)
         ORDER BY hex::text, updated_at DESC NULLS LAST, id DESC
       )
       -- Nối xong rồi mới sắp + LIMIT (OFFSET 0 chặn đẩy LIMIT vào trong: không có nó Postgres chọn
       -- nested loop so từng dòng tồn với ~30k mã => ~2–8s khi không lọc)
       SELECT * FROM (
         SELECT s.hex::bigint::text AS hex, s.ma_id_sap::text AS ma_id_sap, s.ten_cong_trinh,
                COALESCE(h.ten_hang_muc, p.ten_hang_muc) AS ten_hang_muc,
                ${workshopGroupSql('COALESCE(h.xuong_chinh, p.xuong_chinh)')} AS xuong_chinh,
                COALESCE(h.phan_loai_nhom_san_pham, p.phan_loai_nhom_san_pham) AS phan_loai_nhom_san_pham,
                ${numericColQualified('ton_kho', 's', 'gia_tri')} AS gia_tri
         FROM ton_kho s
         LEFT JOIN h ON h.hex = s.hex::bigint::text
         LEFT JOIN p ON p.sap_id = s.ma_id_sap::text
         WHERE ${conds.join(' AND ')}
         OFFSET 0
       ) x
       ORDER BY gia_tri DESC NULLS LAST
       LIMIT $${params.length}`,
      params,
      { workMemMb: 32 }
    );
    const truncated = r.rows.length > STOCK_ITEMS_LIMIT;
    return { rows: r.rows.slice(0, STOCK_ITEMS_LIMIT).map(row => ({ ...row, gia_tri: Number(row.gia_tri) || 0 })), truncated };
    }, workshopGroupsVersion());
    res.json(payload);
  } catch (error) {
    console.error('Lỗi stock/items:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});


const STOCK_EXPORT_LABELS: Record<string, string> = {
  id: 'ID',
  date: 'NGÀY',
  gia_tri: 'GIÁ TRỊ TỒN KHO',
  ma_id_sap: 'MÃ ID SAP',
  hex: 'HEX',
  ten_cong_trinh: 'TÊN CÔNG TRÌNH',
  updated_at: 'CẬP NHẬT LÚC',
};

// Ô bắt đầu bằng = + - @ (hoặc tab / CR) bị Excel / LibreOffice hiểu là công thức (CSV injection): thêm dấu '
// phía trước và luôn bọc trong dấu nháy kép. Số thuần (kể cả số âm) giữ nguyên để Excel vẫn đọc là số.
const CSV_FORMULA_PREFIX = /^[=+\-@\t\r]/;
const csvEscape = (value: any): string => {
  if (value === null || value === undefined) return '';
  let str = String(value);
  const formulaLike = CSV_FORMULA_PREFIX.test(str) && !/^-?\d+(\.\d+)?$/.test(str);
  if (formulaLike) str = `'${str}`;
  return formulaLike || /[",\n\r]/.test(str) ? `"${str.replace(/"/g, '""')}"` : str;
};
const stockExportLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Xuất tồn kho quá nhiều lần, vui lòng thử lại sau' },
});

app.get('/api/stock/export/csv', stockExportLimiter, async (req: Request, res: Response) => {
  try {
    const datesParam = String(req.query.dates || '').trim();
    const allCols = REPORT_COLUMNS.ton_kho;
    const requestedCols = String(req.query.cols || '')
      .split(',').map(s => s.trim()).filter(Boolean);
    const cols = requestedCols.length > 0
      ? requestedCols.filter(c => allCols.includes(c))
      : allCols;
    if (cols.length === 0) return res.status(400).json({ error: 'Không có cột hợp lệ' });

    const selectClause = cols.map(c => `"${c}"`).join(', ');
    const params: any[] = [];
    let whereClause = '';
    let fileSuffix = 'Toan_Bo';

    if (datesParam) {
      // MỚI: validate từng ngày bằng parseSafeDate (nhất quán với các route khác),
      // và chuẩn hóa về YYYY-MM-DD trước khi dùng làm tham số SQL lẫn tên file —
      // tránh lỗi cast Postgres mơ hồ và tránh giá trị lạ lọt vào header response.
      const dates = datesParam
        .split(',')
        .map(s => parseSafeDate(s.trim()))
        .filter((d): d is Date => d !== null)
        .map(d => d.toISOString().slice(0, 10));

      if (dates.length === 0) {
        return res.status(400).json({ error: 'Danh sách ngày không hợp lệ' });
      }

      params.push(dates);
      whereClause = `WHERE date_parsed = ANY($1::date[])`;
      fileSuffix = dates.length === 1 ? `Moc_${dates[0]}` : `${dates.length}_Moc_Thoi_Gian`;
    }
    // Phạm vi trang (công trình theo view / xưởng) — trước file luôn là toàn nhà máy
    const scopeConds = stockScopeConds(parseStockFilters(req), params);
    if (scopeConds.length) whereClause = `${whereClause ? `${whereClause} AND` : 'WHERE'} ${scopeConds.join(' AND ')}`;

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="Ton_Kho_${fileSuffix}_${new Date().toISOString().slice(0, 10)}.csv"`
    );

    res.write('\uFEFF');
    res.write(cols.map(c => csvEscape(STOCK_EXPORT_LABELS[c] || c.toUpperCase())).join(',') + '\r\n');

    const BATCH_SIZE = 5000;
    let offset = 0;
    while (true) {
      const query = `
        SELECT ${selectClause} FROM ton_kho
        ${whereClause}
        ORDER BY id
        LIMIT ${BATCH_SIZE} OFFSET ${offset}
      `;
      const result = await timedQuery(query, params);
      if (result.rows.length === 0) break;

      const chunk = result.rows
        .map(row => cols.map(c => csvEscape(row[c])).join(','))
        .join('\r\n') + '\r\n';
      res.write(chunk);

      offset += BATCH_SIZE;
      if (result.rows.length < BATCH_SIZE) break;
    }

    res.end();
  } catch (error) {
    console.error('Lỗi stock/export/csv:', error);
    if (!res.headersSent) res.status(500).json({ error: 'Internal Server Error' });
    else res.end();
  }
});

app.get('/api/stock/total-count', async (req: Request, res: Response) => {
  try {
    // Có lọc công trình / xưởng / tình trạng / IPO: đếm đúng phạm vi (không cache) — trước luôn trả COUNT(*) cả bảng
    const filters = parseStockFilters(req);
    if (filters.congTrinh.length || hasProductionFilter(filters)) {
      const total = await cachedByVersions(stockQueryCache, `total-count|${JSON.stringify(filters)}`, STOCK_VERSION_KEYS, async () => {
        const params: any[] = [];
        const conds = stockScopeConds(filters, params);
        const rr = await timedQuery(`SELECT COUNT(*) AS total FROM ton_kho WHERE ${conds.join(' AND ')}`, params);
        return Number(rr.rows[0].total);
      }, workshopGroupsVersion());
      return res.json({ total });
    }
    // COUNT(*) thật — khớp đúng số dòng mà /api/stock/export/csv (scope ALL) sẽ trả về
    const demCaBang = async () => Number((await timedQuery(`SELECT COUNT(*) AS total FROM ton_kho`)).rows[0].total);
    // Phiên bản ton_kho lấy từ getVersions (đã gộp / nhớ chung mọi route) — trước MỖI request chạy riêng 1 câu
    // table_versions kể cả khi số đếm đã nhớ. Không có dòng phiên bản 'ton_kho' => không nhớ, đếm lại như cũ.
    // Số đếm cả bảng không theo người dùng / quyền, không dùng bảng tên => thêm bản dùng chung mọi instance.
    const coPhienBan = !!(await getRelevantVersions(['stock'])).stock;
    const total = coPhienBan
      ? await cachedByVersions(stockQueryCache, 'total-count|all', ['stock'], demCaBang, '', '/api/stock/total-count')
      : await demCaBang();
    res.json({ total });
  } catch (error) {
    console.error('Lỗi stock/total-count:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});
