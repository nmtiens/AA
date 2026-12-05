import { layMocBang } from '../server/mocBang.js';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { pool, timedQuery } from '../db.js';
import { runWithLimit, GRACE_UNTIL_HOUR, vnDayKey, vnHour } from '../server/common.js';
import { authenticateJWT, requireRole } from '../server/auth.js';
import { validateBody } from '../server/validation.js';
import { parseSafeDate, fetchTableData, TABLES, getVersions, VERSIONS_MOI_MS, refreshAllDataCache, getTablesData } from '../server/data.js';
import { createCache, cachedByVersions, hashKey } from '../server/cache.js';
import { app } from '../server/app.js';
import { userHasPermission, stripMaterialPriceColumns, MATERIAL_PRICE_PERMISSION } from '../server/permissions.js';
import { ensureProjectAliases, listProjectAliases } from '../server/projectAlias.js';
import { parseQcEntries, summarizeQc } from '../server/qc.js';
import { createGzip } from 'zlib';
import { docSnapshot, luuSnapshot, guiGzip } from '../server/snapshot.js';
import { dungGoi, tenKhoaBang } from '../server/goiBang.js';
import { kichLamNong } from '../server/lamNong.js';
import { giuHamSong } from '../server/sharedCache.js';
import { khoaFileNho } from './congTrinh.js';
import { layBanDoViTri } from '../server/xuong/viTriBop.js';
import { phuViTriMra, cotTuDuLieu, nhanTheoMa } from '@tong-quan/core';

// ============================================================================
// /api/all-data: ~150 MB JSON (12 bảng). Trước đây mỗi request đều JSON.stringify + gzip lại toàn bộ
// (3–4 giây CPU dù dữ liệu đã cache). Giờ nén 1 lần cho mỗi (phiên bản dữ liệu, bộ bảng, quyền xem giá)
// và trả thẳng buffer gzip đã nén (compression middleware bỏ qua khi đã có Content-Encoding).
// Nén theo từng bảng (stringify từng mảng rồi ghi vào luồng gzip) để không phải giữ cả chuỗi 150 MB.
// ============================================================================
const ALL_DATA_GZIP_MAX = 8;
let allDataGzipVkey = '';
const allDataGzip = new Map<string, Buffer>();
const allDataGzipInflight = new Map<string, Promise<Buffer>>();

const gzipJsonObject = (out: Record<string, unknown>): Promise<Buffer> => new Promise((resolve, reject) => {
  const gz = createGzip();
  const chunks: Buffer[] = [];
  gz.on('data', c => chunks.push(c));
  gz.on('end', () => resolve(Buffer.concat(chunks)));
  gz.on('error', reject);
  const keys = Object.keys(out);
  let i = 0;
  const next = () => {
    if (i >= keys.length) { gz.end(keys.length ? '}' : '{}'); return; }
    const k = keys[i];
    const piece = `${i === 0 ? '{' : ','}${JSON.stringify(k)}:${JSON.stringify(out[k] ?? null)}`;
    i++;
    if (gz.write(piece)) setImmediate(next); else gz.once('drain', next);
  };
  next();
});

const getAllDataGzip = (vkey: string, gzKey: string, out: Record<string, unknown>): Promise<Buffer> => {
  if (vkey !== allDataGzipVkey) { allDataGzip.clear(); allDataGzipInflight.clear(); allDataGzipVkey = vkey; }
  const hit = allDataGzip.get(gzKey);
  if (hit) return Promise.resolve(hit);
  let p = allDataGzipInflight.get(gzKey);
  if (!p) {
    p = gzipJsonObject(out).then(buf => {
      if (allDataGzipVkey === vkey) {
        allDataGzip.set(gzKey, buf);
        while (allDataGzip.size > ALL_DATA_GZIP_MAX) {
          const oldest = allDataGzip.keys().next().value;
          if (oldest === undefined) break;
          allDataGzip.delete(oldest);
        }
      }
      return buf;
    }).finally(() => { if (allDataGzipInflight.get(gzKey) === p) allDataGzipInflight.delete(gzKey); });
    allDataGzipInflight.set(gzKey, p);
  }
  return p;
};

// Ghi bản nén vào DB (vài MB) ở NỀN, không bắt người dùng chờ: luuSnapshot đã ghi bộ nhớ đồng bộ nên instance này
// trúng 'mem' ngay. An toàn vì lệnh ghi được đăng ký waitUntil; trên Vercel mà không đăng ký được thì CHỜ như cũ
// (không để lệnh ghi bị đóng băng giữa giao dịch, giữ kết nối). luuSnapshot tự bắt lỗi, không ném.
const luuNen = async (ghi: Promise<unknown>) => { if (!giuHamSong(ghi) && process.env.VERCEL) await ghi; };

app.get('/api/all-data', async (req: Request, res: Response) => {
  try {
    // ?tables=production,order: chỉ trả các bảng client cần (thường là bảng vừa đổi phiên bản),
    // tránh tải lại cả 12 bảng (~51k dòng sản xuất) khi chỉ 1 bảng thay đổi — và CHỈ NẠP các bảng đó từ DB
    // (getTablesData, cache theo phiên bản từng bảng). Không truyền => nạp / trả đủ 12 bảng như cũ.
    const requested = String(req.query.tables || '').split(',').map(s => s.trim()).filter(Boolean);
    // Bản nén sẵn (trước khi nạp bảng từ DB — phần chậm): chỉ khi client xin bộ bảng cụ thể và nhận gzip
    // Server-Timing (xem trong DevTools / đo tải): bản nén lấy từ đâu (mem | db | miss | off | err) và mất bao lâu
    const t0 = Date.now();
    const nguon = { v: 'none' };
    let tDoc = 0;
    let snap: { khoa: string; ver: string } | null = null;
    // ?fmt=cot: mỗi bảng {c: tên cột, r: mảng giá trị} (server/goiBang.ts) — trình duyệt bản mới xin, bản cũ vẫn nhận mảng dòng
    const cot = req.query.fmt === 'cot';
    // Định dạng cột + trình duyệt nhận brotli => nén brotli (nhỏ hơn gzip ~19%); bản cũ giữ gzip
    // (trình duyệt gửi "gzip, deflate, br" — chọn theo thứ tự đó sẽ luôn ra gzip, nên chỉ cần có nhận br)
    const br = cot && req.acceptsEncodings('br') === 'br';
    const enc: 'br' | 'gzip' = br ? 'br' : 'gzip';
    if (requested.length && (br || req.acceptsEncodings('gzip'))) {
      const all = await getVersions(VERSIONS_MOI_MS);
      const gia = !requested.includes('material') || await userHasPermission(req, MATERIAL_PRICE_PERMISSION);
      snap = { khoa: `${requested.map(tenKhoaBang).join(',')}|${gia ? 1 : 0}${cot ? '|cot' : ''}${br ? '|br' : ''}`, ver: JSON.stringify(requested.map(k => all[k] ?? '')) };
      const t1 = Date.now();
      const buf = await docSnapshot(snap.khoa, snap.ver, nguon);
      tDoc = Date.now() - t1;
      if (buf) return guiGzip(res, buf, `snap;desc="${nguon.v}";dur=${tDoc}, tong;dur=${Date.now() - t0}`, enc);
      // Trượt: ghép từ bản dựng sẵn của từng bảng (server/goiBang.ts) thay vì đọc lại cả bộ bảng từ DB
      const known = requested.filter(k => Object.prototype.hasOwnProperty.call(all, k));
      if (known.length === requested.length) {
        const t2 = Date.now();
        const goi = await dungGoi(requested, gia, all, cot, br);
        const tGhep = Date.now() - t2;
        const tLuu = Date.now();
        await luuNen(luuSnapshot(snap.khoa, snap.ver, goi.buf));
        return guiGzip(res, goi.buf,
          `snap;desc="${nguon.v}";dur=${tDoc}, ghep;desc="${goi.nguon}";dur=${tGhep}, luu;desc="nen";dur=${Date.now() - tLuu}, tong;dur=${Date.now() - t0}`, enc);
      }
    }
    const { payload, versions } = requested.length ? await getTablesData(requested) : await refreshAllDataCache();
    const keys = requested.length === 0 ? Object.keys(payload) : requested;
    // Vật tư: bỏ cột giá/NCC nếu user không có quyền "Xem Giá/NCC" (payload là cache dùng
    // chung -> không sửa trực tiếp, chỉ thay bản đã cắt trong object trả về).
    const canSeePrice = !keys.includes('material') || await userHasPermission(req, MATERIAL_PRICE_PERMISSION);
    const out: Record<string, unknown> = {};
    for (const key of keys) {
      if (!Object.prototype.hasOwnProperty.call(payload, key)) continue;
      out[key] = key === 'material' && !canSeePrice ? stripMaterialPriceColumns(payload[key]) : payload[key];
    }
    // Client không nhận gzip (hiếm): trả JSON thường như cũ
    if (!req.acceptsEncodings('gzip')) return res.json(out);

    const buf = await getAllDataGzip(JSON.stringify(versions), `${Object.keys(out).join(',')}|${canSeePrice ? 1 : 0}`, out);
    // Lưu bản nén theo đúng phiên bản đã dùng để nén (versions lấy cùng lượt với dữ liệu)
    const tLuu = Date.now();
    // Không lưu khi khoá là bản brotli (|br): buf ở nhánh này là GZIP dạng dòng — lưu vào thì lần sau nhánh trúng bản
    // nén gửi nó với Content-Encoding: br, trình duyệt không giải nén được (chỉ xảy ra khi có bảng không nằm trong table_versions)
    if (snap && !br) await luuNen(luuSnapshot(snap.khoa, JSON.stringify(requested.map(k => versions[k] ?? '')), buf));
    guiGzip(res, buf, `snap;desc="${nguon.v}";dur=${tDoc}, luu;desc="nen";dur=${Date.now() - tLuu}, tong;dur=${Date.now() - t0}`);
  } catch (error) {
    console.error('Lỗi khi fetch dữ liệu:', error);
    if (!res.headersSent) res.status(500).json({ error: 'Internal Server Error' });
    else res.end();
  }
});

// Danh sách các route đơn lẻ
const apiRoutes = [
  { path: '/api/production', table: 'production_status_app' },
  { path: '/api/material', table: 'vat_tu' },
  { path: '/api/khsx', table: 'khsx' },
  { path: '/api/order', table: 'dht' },
  { path: '/api/inventory', table: 'nhap_kho' },
  { path: '/api/tkbv', table: 'tkbv_full' },
  { path: '/api/pthsp', table: 'pthsp_full' },
  { path: '/api/analysis', table: 'phan_tich_kh_th' },
  { path: '/api/yearly-plan', table: 'khsx_nam' },
  { path: '/api/export', table: 'xuat_kho' },
  { path: '/api/attendance', table: 'diem_danh' },
  { path: '/api/stock', table: 'ton_kho' }
];

apiRoutes.forEach(({ path, table }) => {
  app.get(path, async (req: Request, res: Response) => {
    const { updated_after } = req.query;
    const data = await fetchTableData(table, updated_after as string);
    if (table === 'vat_tu' && !(await userHasPermission(req, MATERIAL_PRICE_PERMISSION))) {
      return res.json(stripMaterialPriceColumns(data));
    }
    res.json(data);
  });
});

// /api/production/full (SELECT * ~256 MB) đã bỏ: frontend không gọi — dữ liệu sản xuất lấy qua /api/all-data,
// /api/production (cột đã cắt), /api/production/notes, /api/production/hex/:hex.

const NOTE_COLUMNS = [
  'tong_hop_ghi_chu_nhap_kho', 'tong_hop_thong_tin_qc', 'tong_hop_ghi_chu_xuat_kho',
  'ghi_chu_don_hang_tong', 'ghi_chu_phieu',
];
const NOTE_PREVIEW_CHARS = 101; // 100 ký tự + 1 để client biết có bị cắt để thêm "..."

// Lấy ghi chú theo danh sách hex. full=false: chỉ 101 ký tự đầu (cho bảng); full=true: nguyên văn (cho xuất CSV)
// Cùng trang HEX mở lại / lật trang qua lại => trả ghi chú đã lấy khi bảng sản xuất chưa đổi phiên bản
const notesCache = createCache<unknown>(30);

app.post('/api/production/notes', async (req: Request, res: Response) => {
  try {
    const hexes: string[] = Array.isArray(req.body?.hexes)
      ? req.body.hexes.map((h: unknown) => String(h)).filter(Boolean)
      : [];
    if (hexes.length === 0) return res.json({});
    if (hexes.length > 2000) return res.status(400).json({ error: 'Too many hexes' });
    const full = req.body?.full === true;

    const out = await cachedByVersions(notesCache, `${full ? 'full' : 'preview'}|${hashKey([...new Set(hexes)].sort())}`, ['production'], async () => {
      const selectCols = NOTE_COLUMNS
        .map(c => full ? `"${c}"` : `LEFT("${c}"::text, ${NOTE_PREVIEW_CHARS}) AS "${c}"`)
        .join(', ');

      const r = await timedQuery(
        `SELECT DISTINCT ON (hex::text) hex::text AS hex, ${selectCols}
         FROM production_status_app
         WHERE hex::text = ANY($1::text[])
         ORDER BY hex::text, updated_at DESC NULLS LAST`,
        [hexes],
        { timeoutMs: 20000 }
      );

      const map: Record<string, Record<string, string | null>> = {};
      r.rows.forEach(row => {
        const { hex, ...rest } = row;
        map[hex] = rest;
      });
      return map;
    });
    res.json(out);
  } catch (error) {
    console.error('Lỗi /api/production/notes:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// ============================================================================
// Thông tin thêm theo HEX cho cửa sổ Tổng quan công trình (BOP / BOT / BOM): số lượng đã giao theo
// công đoạn sản xuất, tóm tắt QC (parse từ cột tổng hợp QC), gia công ngoài, mốc ngày triển khai / phiếu.
// Không đưa vào /api/all-data vì cột QC nặng (nhiều link ảnh) và các cột này chỉ cần khi mở 1 công trình.
// ============================================================================
const HEX_EXTRA_COLUMNS = [
  'ngay_nhan_tu_pm', 'ngay_trien_khai_ban_ve', 'tinh_trang_trien_khai_ban_ve',
  'ngay_tinh_phieu', 'ngay_duyet_phieu', 'tinh_trang_phieu', 'so_luong_tinh_phieu',
  'so_luong_cong_doan_cts_da_giao', 'so_luong_cong_doan_may_da_giao', 'so_luong_cong_doan_moc_da_giao',
  'so_luong_cong_doan_kim_loai_da_giao', 'so_luong_cong_doan_vecni_da_giao', 'so_luong_cong_doan_sofa_da_giao',
  'so_luong_cong_doan_da_da_giao', 'so_luong_cong_doan_kinh_da_giao', 'so_luong_cong_doan_fitting_da_giao',
  'so_luong_cong_doan_bao_bi_da_giao',
  'co_vecni', 'co_sofa', 'co_kim_loai', 'co_kinh_da',
  'co_gia_cong_ngoai', 'tinh_trang_gcn', 'ngay_du_kien_ve_gcn', 'trang_thai_gcn', 'xuong_yeu_cau_gcn',
  'so_luong_xuat_kho_luy_ke', 'so_luong_ton_kho_hien_tai',
  'tong_hop_thong_tin_qc',
];

const hexExtraCache = createCache<unknown>(30);
const numOr0 = (v: unknown) => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const yes = (v: unknown) => String(v ?? '').trim().toLowerCase() === 'yes';

app.post('/api/production/by-hex-extra', async (req: Request, res: Response) => {
  try {
    const hexes: string[] = Array.isArray(req.body?.hexes)
      ? req.body.hexes.map((h: unknown) => String(h).trim()).filter(Boolean)
      : [];
    if (hexes.length === 0) return res.json({});
    if (hexes.length > 4000) return res.status(400).json({ error: 'Too many hexes' });
    const uniq = [...new Set(hexes)].sort();

    const out = await cachedByVersions(hexExtraCache, hashKey(uniq), ['production'], async () => {
      const cols = HEX_EXTRA_COLUMNS.map(c => `"${c}"`).join(', ');
      const r = await timedQuery(
        `SELECT DISTINCT ON (hex::text) hex::text AS hex, ${cols}
         FROM production_status_app
         WHERE hex::text = ANY($1::text[])
         ORDER BY hex::text, updated_at DESC NULLS LAST`,
        [uniq],
        { timeoutMs: 30000 }
      );
      const map: Record<string, unknown> = {};
      for (const row of r.rows) {
        map[row.hex] = {
          pm: row.ngay_nhan_tu_pm ?? null,
          bv: row.ngay_trien_khai_ban_ve ?? null, bvSt: row.tinh_trang_trien_khai_ban_ve ?? null,
          ph: row.ngay_tinh_phieu ?? null, dp: row.ngay_duyet_phieu ?? null, phSt: row.tinh_trang_phieu ?? null,
          qtyTicket: numOr0(row.so_luong_tinh_phieu),
          qtyOut: numOr0(row.so_luong_xuat_kho_luy_ke), qtyStock: numOr0(row.so_luong_ton_kho_hien_tai),
          steps: {
            cts: numOr0(row.so_luong_cong_doan_cts_da_giao), may: numOr0(row.so_luong_cong_doan_may_da_giao),
            moc: numOr0(row.so_luong_cong_doan_moc_da_giao), kl: numOr0(row.so_luong_cong_doan_kim_loai_da_giao),
            vecni: numOr0(row.so_luong_cong_doan_vecni_da_giao), sofa: numOr0(row.so_luong_cong_doan_sofa_da_giao),
            da: numOr0(row.so_luong_cong_doan_da_da_giao), kinh: numOr0(row.so_luong_cong_doan_kinh_da_giao),
            fit: numOr0(row.so_luong_cong_doan_fitting_da_giao), bb: numOr0(row.so_luong_cong_doan_bao_bi_da_giao),
          },
          flags: { vecni: yes(row.co_vecni), sofa: yes(row.co_sofa), kl: yes(row.co_kim_loai), kinhDa: yes(row.co_kinh_da) },
          gcn: yes(row.co_gia_cong_ngoai)
            ? { st: String(row.tinh_trang_gcn ?? '').trim() || null, due: String(row.ngay_du_kien_ve_gcn ?? '').trim() || null,
                note: String(row.trang_thai_gcn ?? '').trim() || null, xuong: String(row.xuong_yeu_cau_gcn ?? '').trim() || null }
            : null,
          qc: summarizeQc(parseQcEntries(row.tong_hop_thong_tin_qc)),
        };
      }
      return map;
    });
    res.json(out);
  } catch (error) {
    console.error('Lỗi /api/production/by-hex-extra:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// Chi tiết 1 hạng mục (HEX) cho cửa sổ "Chi tiết hạng mục" (BOP × BOT): các mốc ngày, số lượng
// theo công đoạn, lịch sử nhập kho, QC, ghi chú phiếu. Chỉ các cột cần hiển thị (không gồm đơn giá).
const HEX_DETAIL_COLUMNS = [
  'hex', 'ma_cong_trinh', 'ten_cong_trinh', 'ten_hang_muc', 'mo_ta_san_pham', 'ma_nha_may', 'ma_hang_muc_boq',
  'phan_loai_nhom_san_pham', 'khu_vuc', 'xuong_chinh', 'xuong_phu_tro', 'ten_pm', 'ten_pc', 'dvt', 'nhom_ct',
  'tinh_trang_ipo', 'tinh_trang', 'bop', 'so_ngay_cd_hien_tai',
  'ngay_nhan_tu_pm', 'tinh_trang_trien_khai_ban_ve', 'ngay_trien_khai_ban_ve',
  'tinh_trang_phieu', 'ngay_tinh_phieu', 'ngay_duyet_phieu', 'ghi_chu_phieu',
  'ngay_khnk_tuan', 'sl_khnk_tuan', 'ngay_khnk_thang', 'sl_khnk_thang', 'ngay_can', 'ngay_can_giao', 'bot_du_an',
  'so_luong_don_hang_tong', 'tri_gia_don_hang_tong', 'so_luong_tinh_phieu', 'thanh_tien_tinh_phieu',
  'so_luong_nhap_kho_luy_ke', 'thanh_tien_nhap_kho_luy_ke', 'so_luong_xuat_kho_luy_ke', 'so_luong_ton_kho_hien_tai',
  'so_luong_cong_doan_cts_da_giao', 'so_luong_cong_doan_may_da_giao', 'so_luong_cong_doan_moc_da_giao',
  'so_luong_cong_doan_vecni_da_giao', 'so_luong_cong_doan_fitting_da_giao', 'so_luong_cong_doan_kim_loai_da_giao',
  'so_luong_cong_doan_sofa_da_giao', 'so_luong_cong_doan_da_da_giao', 'so_luong_cong_doan_kinh_da_giao',
  'so_luong_cong_doan_bao_bi_da_giao',
  'co_vecni', 'co_sofa', 'co_kim_loai', 'co_kinh_da', 'co_gia_cong_ngoai', 'tinh_trang_gcn', 'ngay_du_kien_ve_gcn',
  'tong_hop_ghi_chu_nhap_kho', 'tong_hop_thong_tin_qc', 'tong_hop_ghi_chu_xuat_kho', 'ghi_chu_don_hang_tong',
  // Định mức + tình trạng NVL theo hạng mục (bảng sản xuất) — xem PRODUCTION_NVL_COLUMNS
  'nvl_go_tam_veneer_khac', 'nvl_kinh_da', 'nvl_sofa', 'nvl_vecni', 'nvl_kim_loai',
  'tinh_trang_nvl_khac_item_by_item', 'tinh_trang_nvl_kinh_da_item_by_item', 'tinh_trang_nvl_sofa_item_by_item',
  'tinh_trang_gcn_chua_ve', 'xuong_yeu_cau_gcn', 'trang_thai_gcn',
  'updated_at',
];

// Nhãn BOP theo mã do routes/tongQuan.ts tính (nhanDangCo) — đăng ký ngược vào đây để không import vòng
type NhanBop = ReturnType<typeof nhanTheoMa>;
let nhanBopHienCo: () => NhanBop | undefined = () => undefined;
export const dangKyNhanBop = (f: () => NhanBop | undefined) => { nhanBopHienCo = f; };

// Instance chưa tính Tổng quan (nhanBopHienCo() = undefined): lấy chuỗi bop phổ biến nhất mỗi công đoạn bằng 1 lệnh
// GROUP BY (sắp theo số dòng giảm dần => nhanTheoMa chọn chuỗi đứng đầu), nhớ 1 giờ. Không có lệnh này thì phủ 1 dòng
// rơi về NHAN_DU_PHONG, chuỗi khác bảng / phễu. Lỗi => undefined (dùng bảng dự phòng).
let nhanHex: { luc: number; nhan: NhanBop } | null = null;
const NHAN_HEX_MS = 3_600_000;
async function nhanBopChoHex(): Promise<NhanBop | undefined> {
  const co = nhanBopHienCo();
  if (co) return co;
  if (nhanHex && Date.now() - nhanHex.luc < NHAN_HEX_MS) return nhanHex.nhan;
  try {
    const r = await timedQuery(
      `SELECT bop, count(*)::int AS n FROM production_status_app WHERE bop IS NOT NULL AND btrim(bop) <> '' GROUP BY bop ORDER BY n DESC`,
      [], { timeoutMs: 8000 });
    nhanHex = { luc: Date.now(), nhan: nhanTheoMa(r.rows, 'bop') };
    return nhanHex.nhan;
  } catch (e) {
    console.warn('[production/hex] không lấy được nhãn BOP, dùng nhãn dự phòng', e);
    return undefined;
  }
}

app.get('/api/production/hex/:hex', async (req: Request, res: Response) => {
  try {
    const hex = String(req.params.hex || '').trim();
    if (!/^\d{1,20}$/.test(hex)) return res.status(400).json({ error: 'Invalid hex' });
    const cols = HEX_DETAIL_COLUMNS.map(c => (c === 'hex' ? 'hex::text AS hex' : `"${c}"`)).join(', ');
    const r = await timedQuery(
      `SELECT ${cols} FROM production_status_app WHERE hex::text = $1 ORDER BY updated_at DESC NULLS LAST LIMIT 1`,
      [hex],
      { timeoutMs: 15000 }
    );
    if (!r.rows[0]) return res.status(404).json({ error: 'Not found' });
    let row: Record<string, unknown> = r.rows[0];
    // Phủ vị trí MRA như Tổng quan (bop / so_ngay_cd_hien_tai, giữ bop_pc / so_ngay_pc); MRA lỗi => theo PC
    const ban = await layBanDoViTri().catch(() => null);
    if (ban && ban.ver !== 'off' && ban.map[String(row.hex ?? '').trim()]) {
      row = phuViTriMra([row], cotTuDuLieu([row]), ban, Date.now(), await nhanBopChoHex()).rows[0];
    }
    res.json(row);
  } catch (error) {
    console.error('Lỗi /api/production/hex:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// KH nhập kho của kỳ đã ĐẠT: số lượng nhập kho TRONG kỳ của kế hoạch (tuần chứa ngày KH tuần /
// tháng chứa ngày KH tháng) ≥ số lượng KH. KH kỳ đã đạt thì không tính trễ theo KH đó — hạn chuyển sang
// nguồn tiếp theo (utils/productionMetrics.deadlineOf). Không dùng lũy kế (gồm cả lần nhập trước kỳ).
// Hạng mục nhập kho theo giá trị (SL nhập = 0) không xét được => coi như chưa đạt.
// Cache theo phiên bản bảng sản xuất + nhập kho (trước giữ 10 phút cố định => sau ETL vẫn trả số cũ)
const planMetCache = createCache<{ tuan: string[]; thang: string[] }>(1);
// Tên phụ -> tên chuẩn công trình (xem server/projectAlias.listProjectAliases)
// Instance mới: chờ nạp bảng tên tối đa 3 giây (thường chỉ đọc 1 dòng cache dùng chung — server/sharedCache.ts) rồi
// trả; quá hạn thì trả bảng đang có, giao diện tự hỏi lại sau 20 giây khi nhận rỗng (App.tsx loadProjectAliases).
// Trả ngay không chờ thì instance bị đóng băng giữa chừng lúc đang nạp => giữ kết nối DB, lần hỏi lại vẫn rỗng.
const PROJECT_ALIAS_ROUTE_WAIT_MS = 3000;
app.get('/api/project-aliases', async (_req: Request, res: Response) => {
  await Promise.race([
    ensureProjectAliases().catch(() => { /* giữ bảng cũ */ }),
    new Promise(resolve => setTimeout(resolve, PROJECT_ALIAS_ROUTE_WAIT_MS)),
  ]);
  res.json(listProjectAliases());
});

/** HEX đã đạt SL KH nhập kho tuần / tháng trong kỳ (cache theo phiên bản sản xuất + nhập kho) — dùng chung cho
 *  /api/production/plan-met và máy chủ tính sẵn Tổng quan công trình */
export const layPlanMet = (): Promise<{ tuan: string[]; thang: string[] }> =>
  cachedByVersions(planMetCache, 'plan-met', ['production', 'inventory'], async () => {
    // Nối p với n theo hex rồi gộp 1 lần (hash join). Trước dùng 2 subquery tương quan `(SELECT SUM(sl)
    // FROM n WHERE n.hex = p.hex AND ...)` cho TỪNG hạng mục => quét lại CTE n hàng nghìn lần.
    const r = await timedQuery(
      `WITH p AS (
         SELECT DISTINCT ON (hex::text) hex::text AS hex,
           CASE WHEN ngay_khnk_tuan ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' THEN LEFT(ngay_khnk_tuan, 10)::date END AS kt,
           sl_khnk_tuan AS st, ngay_khnk_thang AS kth, sl_khnk_thang AS sth
         FROM production_status_app
         WHERE hex IS NOT NULL AND (COALESCE(sl_khnk_tuan, 0) > 0 OR COALESCE(sl_khnk_thang, 0) > 0)
         ORDER BY hex::text, updated_at DESC NULLS LAST, id DESC
       ), n AS (
         SELECT x.hex::text AS hex, x.date, SUM(COALESCE(x.so_luong_nhap_kho, 0)) AS sl
         FROM nhap_kho x JOIN p ON p.hex = x.hex::text GROUP BY 1, 2
       )
       SELECT p.hex,
         -- Tuần ISO (T2–CN) cắt trong năm dương lịch của ngày KH — khớp inPlanWeek ở frontend
         -- (useUnifiedTimeFilters): tuần 1 không lấy 29–31/12 năm trước, tuần cuối không tràn sang năm sau
         (p.kt IS NOT NULL AND p.st > 0 AND COALESCE(SUM(n.sl) FILTER (WHERE
            n.date >= GREATEST(DATE_TRUNC('week', p.kt)::date, DATE_TRUNC('year', p.kt)::date)
            AND n.date < LEAST(DATE_TRUNC('week', p.kt)::date + 7, (DATE_TRUNC('year', p.kt) + INTERVAL '1 year')::date)), 0) >= p.st) AS tuan_met,
         (p.kth IS NOT NULL AND p.sth > 0 AND COALESCE(SUM(n.sl) FILTER (WHERE
            n.date >= DATE_TRUNC('month', p.kth)::date AND n.date < (DATE_TRUNC('month', p.kth) + INTERVAL '1 month')::date), 0) >= p.sth) AS thang_met
       FROM p LEFT JOIN n ON n.hex = p.hex
       GROUP BY p.hex, p.kt, p.st, p.kth, p.sth`,
      [],
      { timeoutMs: 30000 }
    );
    const rows = r.rows as { hex: string; tuan_met: boolean; thang_met: boolean }[];
    return { tuan: rows.filter(x => x.tuan_met).map(x => x.hex), thang: rows.filter(x => x.thang_met).map(x => x.hex) };
  });

app.get('/api/production/plan-met', async (_req: Request, res: Response) => {
  try {
    const data = await layPlanMet();
    res.json(data);
  } catch (error) {
    console.error('Lỗi /api/production/plan-met:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// Vật tư theo danh sách hex. Bảng vat_tu không có cột hex: mã nhà máy = 4 số đầu + hex
// (vd 1002250607396 -> hex 250607396). 1 ô ma_nha_may có thể chứa NHIỀU mã, cách nhau
// bằng dấu cách/phẩy, có khi kèm chữ ("1007260102622, HỦY ĐIỀU CHỈNH...") hoặc ghi thẳng
// hex 9 số. Nên tách mọi dãy số: dãy 13 số -> bỏ 4 số đầu; dãy 9 số -> chính là hex.
// Ô nhiều mã = 1 vật tư mua gộp cho nhiều hạng mục. Mỗi dòng vật tư trả về 1 lần, kèm
// các hex + mã nhà máy KHỚP danh sách hỏi (matched_codes) và tổng số mã trong ô gộp (total_codes).
// Nếu ô ma_nha_may KHÔNG có mã thì lấy mã 13 số ghi trong item_note_pr (nhiều dòng chỉ ghi mã ở
// đó, vd "1005260612414_Nhôm tấm 3*1200*3000"); code_source cho biết mã lấy từ cột nào.
// Hex không khớp được vật tư nào: lấy vật tư CHƯA có mã nhà máy chỉ định (cả 2 cột đều không
// có mã) của cùng công trình (production.ma_cong_trinh = vat_tu.trackingno).
// body.mode: 'matched' (mặc định) -> { rows } | 'unassigned' -> { rows } | 'unassigned-count' -> { lines, prs }
//            | 'hex-counts' -> { [hex]: số dòng vật tư khớp theo mã nhà máy }
// Cột định mức / tình trạng NVL theo hạng mục ở bảng sản xuất
const PRODUCTION_NVL_COLUMNS = [
  'nvl_go_tam_veneer_khac', 'nvl_kinh_da', 'nvl_sofa', 'nvl_vecni', 'nvl_kim_loai',
  'tinh_trang_nvl_khac_item_by_item', 'tinh_trang_nvl_kinh_da_item_by_item', 'tinh_trang_nvl_sofa_item_by_item',
  'co_gia_cong_ngoai', 'tinh_trang_gcn', 'ngay_du_kien_ve_gcn', 'tinh_trang_gcn_chua_ve',
];

const MATERIAL_BY_HEX_COLUMNS = [
  'ma_nha_may', 'trang_thai', 'trang_thai_sap', 'tinh_trang_pr', 'nguoi_yeu_cau',
  'so_pr', 'pr_line', 'ngay_pr', 'ma_vat_tu_sap', 'ten_vat_tu', 'nhom_vt', 'dvt',
  'so_luong_yeu_cau', 'so_luong_da_nhan_sap', 'so_luong_con_lai',
  'ngay_can_vat_tu', 'so_po', 'tinh_trang_po', 'ghi_chu_tinh_trang_po',
  'ngay_du_kien_giao_hang_pmh_nhap', 'ngay_thuc_te_ve', 'ngay_ve', 'sl_hang_ve_thuc_te',
  'team_pr_note', 'item_note_pr', 'ghi_chu_kho',
];

// Ô ma_nha_may có mã: có dãy đúng 9 hoặc 13 số. Item note PR: chỉ nhận dãy đúng 13 số
// (dãy 9 số trong ghi chú dễ là số khác, không phải hex).
const RE_FACTORY_CODE = `'(^|[^0-9])([0-9]{9}|[0-9]{13})([^0-9]|$)'`;
const RE_NOTE_CODE = `'(^|[^0-9])[0-9]{13}([^0-9]|$)'`;

// Tách mọi mã của dòng vật tư thành (id, mã, hex, nguồn). extraWhere: điều kiện thêm trên v.
// Dùng chung: routes/vuongMac.ts (M6 — tổng tiền vật tư theo HEX)
export const materialCodesCte = (extraWhere = '') => `m AS (
  SELECT v.id, t AS code, CASE WHEN LENGTH(t) = 13 THEN SUBSTRING(t FROM 5) ELSE t END AS hex, src.source
  FROM vat_tu v
  CROSS JOIN LATERAL (
    SELECT CASE
      WHEN v.ma_nha_may ~ ${RE_FACTORY_CODE} THEN 'ma_nha_may'
      WHEN v.item_note_pr ~ ${RE_NOTE_CODE} THEN 'item_note_pr'
    END AS source
  ) src
  CROSS JOIN LATERAL REGEXP_SPLIT_TO_TABLE(
    CASE src.source WHEN 'ma_nha_may' THEN v.ma_nha_may ELSE v.item_note_pr END, '[^0-9]+'
  ) AS t
  WHERE src.source IS NOT NULL ${extraWhere}
    AND (LENGTH(t) = 13 OR (src.source = 'ma_nha_may' AND LENGTH(t) = 9))
)`;
const MATERIAL_CODES_CTE = materialCodesCte();

// Vật tư chưa có mã nhà máy, thuộc công trình của các hex KHÔNG khớp được vật tư nào (còn hiệu lực: hex chỉ có
// dòng PR đã HỦY tính như không có vật tư — khớp hex-counts / tab BOM)
// Mã công trình để khớp vat_tu.trackingno: mã đầy đủ, VÀ số SO sau dấu "-" cuối của hàng xuất khẩu (bảng sản
// xuất ghi "EM25-3290000003" / "DM26-3010000258", vat_tu chỉ ghi "3290000003")
const prjCodesSql = (codeExpr: string) => `UNNEST(ARRAY[${codeExpr}, SUBSTRING(${codeExpr} FROM '-([0-9]{7,})$')])`;

const UNASSIGNED_CTE = `${MATERIAL_CODES_CTE}, prj AS (
  SELECT DISTINCT c AS code
  FROM production_status_app p
  CROSS JOIN LATERAL ${prjCodesSql('UPPER(TRIM(p.ma_cong_trinh))')} AS c
  WHERE p.hex::text = ANY($1::text[])
    AND COALESCE(TRIM(p.ma_cong_trinh), '') <> ''
    AND NOT EXISTS (SELECT 1 FROM m JOIN vat_tu vv ON vv.id = m.id WHERE m.hex = p.hex::text
                    AND UPPER(COALESCE(vv.trang_thai, '') || ' ' || COALESCE(vv.trang_thai_sap, '')) NOT LIKE '%HỦY%')
    AND c IS NOT NULL
), u AS (
  SELECT v.*
  FROM vat_tu v JOIN prj ON UPPER(TRIM(v.trackingno)) = prj.code
  WHERE NOT COALESCE(v.ma_nha_may ~ ${RE_FACTORY_CODE}, FALSE)
    AND NOT COALESCE(v.item_note_pr ~ ${RE_NOTE_CODE}, FALSE)
)`;

// Cùng danh sách HEX (vd. mở lại tổng quan 1 công trình, đổi tab) => trả kết quả đã tính khi vật tư /
// sản xuất chưa đổi phiên bản. Khoá = mode + sha1(danh sách hex đã sắp).
const materialByHexCache = createCache<unknown>(24);

app.post('/api/material/by-hex', async (req: Request, res: Response) => {
  try {
    const hexes: string[] = Array.isArray(req.body?.hexes)
      ? req.body.hexes.map((h: unknown) => String(h).trim()).filter(Boolean)
      : [];
    const mode = String(req.body?.mode || 'matched');
    // Đủ cho toàn bộ bảng sản xuất (~52k hex) — trước giới hạn 5000 nên mở danh sách HEX lớn từ dashboard thì
    // API trả 400, giao diện im lặng hiện 0 vật tư
    if (hexes.length > 60000) return res.status(400).json({ error: 'Too many hexes' });
    if (hexes.length === 0) {
      return res.json(mode === 'unassigned-count' ? { lines: 0, prs: 0 } : mode === 'hex-counts' ? {} : { rows: [] });
    }
    const cacheKey = `${mode}|${hashKey([...new Set(hexes)].sort())}`;
    const result = await cachedByVersions(materialByHexCache, cacheKey, ['material', 'production'], () => computeMaterialByHex(hexes, mode));
    res.json(result);
  } catch (error) {
    console.error('Lỗi /api/material/by-hex:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

const computeMaterialByHex = async (hexes: string[], mode: string): Promise<unknown> => {
  {
    // Định mức + tình trạng NVL theo hạng mục từ bảng sản xuất (kế hoạch cập nhật): dùng cho hạng mục
    // không có PR ghi mã (vật tư mua gộp theo công trình) — vẫn biết hạng mục cần vật tư gì.
    if (mode === 'nvl') {
      const c = await timedQuery(
        `SELECT DISTINCT ON (hex::text) hex::text AS hex, ${PRODUCTION_NVL_COLUMNS.map(x => `"${x}"`).join(', ')}
         FROM production_status_app WHERE hex::text = ANY($1::text[])
         ORDER BY hex::text, updated_at DESC NULLS LAST, id DESC`,
        [hexes],
        { timeoutMs: 20000 }
      );
      const out: Record<string, Record<string, unknown>> = {};
      c.rows.forEach((row: Record<string, unknown>) => {
        const { hex, ...rest } = row;
        // Bỏ cột rỗng cho gọn
        const v = Object.fromEntries(Object.entries(rest).filter(([, x]) => x !== null && String(x).trim() !== ''));
        if (Object.keys(v).length) out[String(hex)] = v;
      });
      return out;
    }

    if (mode === 'hex-counts') {
      // Không đếm dòng PR đã HỦY (cột trạng thái chung / trạng thái SAP) — khớp tab BOM
      // (utils/productionMetrics.materialLineState: 'cancelled')
      const c = await timedQuery(
        `WITH ${MATERIAL_CODES_CTE}
         SELECT m.hex, COUNT(DISTINCT m.id)::int AS n
         FROM m JOIN vat_tu v ON v.id = m.id
         WHERE m.hex = ANY($1::text[])
           AND UPPER(COALESCE(v.trang_thai, '') || ' ' || COALESCE(v.trang_thai_sap, '')) NOT LIKE '%HỦY%'
         GROUP BY m.hex`,
        [hexes],
        { timeoutMs: 20000 }
      );
      const out: Record<string, number> = {};
      c.rows.forEach((row: { hex: string; n: number }) => { out[row.hex] = row.n; });
      return out;
    }

    if (mode === 'unassigned-count') {
      const c = await timedQuery(
        `WITH ${UNASSIGNED_CTE}
         SELECT COUNT(*)::int AS lines, COUNT(DISTINCT so_pr)::int AS prs FROM u`,
        [hexes],
        { timeoutMs: 20000 }
      );
      return c.rows[0] ?? { lines: 0, prs: 0 };
    }

    const selectCols = MATERIAL_BY_HEX_COLUMNS.map(c => `v."${c}"`).join(', ');

    // Vật tư chung của công trình: mọi dòng của các công trình (trackingno = mã công trình của các hex
    // đang xem) mà KHÔNG gắn được hạng mục:
    //   kind = 'uncoded' : không có mã nhà máy (cả ma_nha_may lẫn item_note_pr)
    //   kind = 'badCode' : có ghi mã nhưng sai — dãy số 10–12 / 14 số (thiếu / thừa số) hoặc mã đúng
    //                      dạng mà HEX không có trong bảng sản xuất (bad_reason ghi rõ)
    if (mode === 'project-uncoded') {
      const u = await timedQuery(
        `WITH prj AS (
           SELECT DISTINCT c AS code FROM production_status_app
           CROSS JOIN LATERAL ${prjCodesSql('UPPER(TRIM(ma_cong_trinh))')} AS c
           WHERE hex::text = ANY($1::text[]) AND COALESCE(TRIM(ma_cong_trinh), '') <> '' AND c IS NOT NULL
         ), base AS (
           SELECT v.id FROM vat_tu v JOIN prj ON UPPER(TRIM(v.trackingno)) = prj.code
         ), ${materialCodesCte('AND v.id IN (SELECT id FROM base)')},
         known AS (
           SELECT DISTINCT m.id FROM m JOIN production_status_app p ON p.hex::text = m.hex
         ), x AS (
           SELECT v.id,
             CASE
               WHEN NOT COALESCE(v.ma_nha_may ~ ${RE_FACTORY_CODE}, FALSE)
                AND NOT COALESCE(v.item_note_pr ~ ${RE_NOTE_CODE}, FALSE)
                AND NOT COALESCE(v.ma_nha_may ~ '(^|[^0-9])([0-9]{10,12}|[0-9]{14,})([^0-9]|$)', FALSE) THEN 'uncoded'
               ELSE 'badCode'
             END AS kind,
             CASE
               -- Dãy sai độ dài chỉ tính là lỗi khi dòng KHÔNG có mã hợp lệ nào (ô dài bị cắt ~1.023 ký tự để lại
               -- 1 mã cụt ở cuối, các mã trước vẫn khớp hạng mục)
               WHEN COALESCE(v.ma_nha_may ~ '(^|[^0-9])([0-9]{10,12}|[0-9]{14,})([^0-9]|$)', FALSE)
                AND v.id NOT IN (SELECT id FROM known)
                 THEN 'Mã nhà máy sai độ dài (phải 13 số, hoặc HEX 9 số)'
               WHEN v.id IN (SELECT id FROM m) AND v.id NOT IN (SELECT id FROM known)
                 THEN CASE WHEN COALESCE(v.ma_nha_may ~ ${RE_FACTORY_CODE}, FALSE)
                   THEN 'Mã nhà máy không khớp HEX nào trong bảng sản xuất'
                   ELSE 'Mã 13 số ở Item note PR không khớp HEX nào trong bảng sản xuất' END
             END AS bad_reason
           FROM vat_tu v WHERE v.id IN (SELECT id FROM base)
         )
         SELECT x.kind, x.bad_reason, v.trackingno, v.ten_cong_trinh, ${selectCols}
         FROM x JOIN vat_tu v ON v.id = x.id
         WHERE x.kind = 'uncoded' OR x.bad_reason IS NOT NULL
         ORDER BY v.trackingno, v.so_pr NULLS LAST, v.pr_line NULLS LAST
         LIMIT 20000`,
        [hexes],
        { timeoutMs: 30000, workMemMb: 32 }
      );
      return { rows: u.rows };
    }

    if (mode === 'unassigned') {
      const u = await timedQuery(
        `WITH ${UNASSIGNED_CTE}
         SELECT v.trackingno, v.ten_cong_trinh, ${selectCols}
         FROM u AS v
         ORDER BY v.trackingno, v.so_pr NULLS LAST, v.pr_line NULLS LAST
         LIMIT 20000`,
        [hexes],
        { timeoutMs: 20000 }
      );
      return { rows: u.rows };
    }

    // matched: chỉ gộp các dòng vật tư CÓ mã khớp (hit_ids) và chỉ đếm tổng PR của các PR liên quan —
    // trước GROUP BY toàn bộ bảng mã rồi mới lọc bằng HAVING, và đếm tổng cho MỌI PR trong bảng
    const r = await timedQuery(
      `WITH ${MATERIAL_CODES_CTE}, hit_ids AS (
         SELECT DISTINCT id FROM m WHERE hex = ANY($1::text[])
       ), hit AS (
         SELECT m.id,
                ARRAY_AGG(DISTINCT m.hex ORDER BY m.hex) FILTER (WHERE m.hex = ANY($1::text[])) AS hexes,
                ARRAY_AGG(DISTINCT m.code ORDER BY m.code) FILTER (WHERE m.hex = ANY($1::text[])) AS matched_codes,
                COUNT(DISTINCT m.code)::int AS total_codes,
                MAX(m.source) AS code_source
         FROM m JOIN hit_ids h ON h.id = m.id
         GROUP BY m.id
       ), hit_prs AS (
         SELECT DISTINCT v3.so_pr FROM vat_tu v3 JOIN hit_ids h ON h.id = v3.id WHERE v3.so_pr IS NOT NULL
       ), pr AS (
         -- Tổng số hex / dòng của mỗi PR trên TOÀN BỘ vật tư (không chỉ các hex đang xem)
         SELECT v2.so_pr, COUNT(DISTINCT m.hex)::int AS pr_total_hexes, COUNT(DISTINCT m.id)::int AS pr_total_lines
         FROM m JOIN vat_tu v2 ON v2.id = m.id
         WHERE v2.so_pr IN (SELECT so_pr FROM hit_prs)
         GROUP BY v2.so_pr
       )
       SELECT hit.hexes, hit.matched_codes, hit.total_codes, hit.code_source,
              pr.pr_total_hexes, pr.pr_total_lines, ${selectCols}
       FROM hit JOIN vat_tu v ON v.id = hit.id
       LEFT JOIN pr ON pr.so_pr = v.so_pr
       ORDER BY hit.hexes[1], v.so_pr NULLS LAST, v.pr_line NULLS LAST`,
      [hexes],
      { timeoutMs: 20000, workMemMb: 32 }
    );
    return { rows: r.rows };
  }
};

// Chi tiết 1 PR: PR đó mua cho những hex nào (trên toàn bộ dữ liệu), mỗi hex thuộc
// hạng mục / công trình / PC nào. Mỗi dòng = 1 cặp (dòng vật tư của PR, hex).
// body.inFilterHexes (tuỳ chọn): các hex trong bộ lọc của trang đang mở -> trả thêm
// filterValues = tập giá trị các thuộc tính của những hex đó, để client giải thích vì sao
// 1 hex của PR nằm NGOÀI bộ lọc (vd Tình trạng IPO / PC / công trình khác).
const PR_REASON_COLUMNS: Record<string, string> = {
  tinh_trang_ipo: 'tinh_trang_ipo',
  ten_pc: 'ten_pc',
  ten_pm: 'ten_pm',
  khu_vuc_du_an: 'khu_vuc_du_an',
  ten_cong_trinh: 'ten_cong_trinh',
  // Tháng hạn theo quy tắc chung: CHỈ KH nhập kho tuần → KH nhập kho tháng
  // (utils/productionMetrics.deadlineOf; phần "KH kỳ đã đạt" chỉ áp ở giao diện)
  thang_can_giao: `COALESCE(TO_CHAR(COALESCE(
    CASE WHEN ngay_khnk_tuan ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' THEN LEFT(ngay_khnk_tuan, 10)::date END,
    ngay_khnk_thang), 'MM/YYYY'), '')`,
};

app.post('/api/material/pr-hexes', async (req: Request, res: Response) => {
  try {
    const pr = Number(req.body?.pr);
    if (!Number.isFinite(pr) || pr <= 0) return res.status(400).json({ error: 'Invalid PR' });
    const inFilterHexes: string[] = Array.isArray(req.body?.inFilterHexes)
      ? req.body.inFilterHexes.map((h: unknown) => String(h).trim()).filter(Boolean)
      : [];
    if (inFilterHexes.length > 60000) return res.status(400).json({ error: 'Too many hexes' });

    const reasonSelect = Object.entries(PR_REASON_COLUMNS).map(([k, expr]) => `${expr} AS ${k}`).join(', ');
    const r = await timedQuery(
      `WITH ${materialCodesCte('AND v.so_pr = $1')}, p AS (
         SELECT DISTINCT ON (hex::text) hex::text AS hex, ten_hang_muc, ma_cong_trinh, ${reasonSelect}
         FROM production_status_app
         WHERE hex::text IN (SELECT hex FROM m)
       )
       SELECT DISTINCT ON (v.pr_line, m.hex)
              v.pr_line, v.ten_vat_tu, v.trang_thai, v.dvt, v.so_luong_yeu_cau, v.so_luong_con_lai,
              m.hex, m.code AS ma_nha_may, m.source AS code_source, (p.hex IS NOT NULL) AS in_production,
              p.ten_hang_muc, p.ma_cong_trinh, ${Object.keys(PR_REASON_COLUMNS).map(k => `p.${k}`).join(', ')}
       FROM vat_tu v
       JOIN m ON m.id = v.id
       LEFT JOIN p ON p.hex = m.hex
       WHERE v.so_pr = $1
       ORDER BY v.pr_line, m.hex`,
      [pr],
      { timeoutMs: 20000 }
    );

    const filterValues: Record<string, string[]> = {};
    if (inFilterHexes.length > 0) {
      const f = await timedQuery(
        `SELECT ${Object.entries(PR_REASON_COLUMNS)
          .map(([k, expr]) => `ARRAY_AGG(DISTINCT COALESCE(${expr}, '')) AS ${k}`).join(', ')}
         FROM production_status_app
         WHERE hex::text = ANY($1::text[])`,
        [inFilterHexes],
        { timeoutMs: 20000 }
      );
      Object.keys(PR_REASON_COLUMNS).forEach(k => { filterValues[k] = f.rows[0]?.[k] ?? []; });
    }
    res.json({ rows: r.rows, filterValues });
  } catch (error) {
    console.error('Lỗi /api/material/pr-hexes:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// --- API KIỂM TRA PHIÊN BẢN ---
app.get('/api/check-versions', async (_req: Request, res: Response) => {
  try {
    // _moc: mốc các bảng ngoài table_versions (server/mocBang.ts) — trình duyệt tự làm mới trang đang xem khi đổi
    const [versions, moc] = await Promise.all([getVersions(VERSIONS_MOI_MS), layMocBang()]);
    res.json({ ...versions, _moc: moc });
    // Dữ liệu vừa đổi (ETL) hoặc file công trình vừa nạp (tool trên Drive) => dựng sẵn ở nền cho người mở web sau
    // (server/lamNong.ts). Mốc file chỉ dùng để kích, không gửi về trình duyệt.
    // Đã trả lời rồi: câu hỏi mốc file (tối đa 1 lần / 30 giây) phải được đăng ký waitUntil NGAY (đồng bộ, như
    // kichLamNong trước đây) — không thì Vercel có thể đóng băng hàm giữa truy vấn, và việc làm nóng không được kích.
    giuHamSong(khoaFileNho()
      .then(fileCongTrinh => kichLamNong({ ...versions, fileCongTrinh }))
      .catch(e => console.error('[lam-nong] kích lỗi', e)));
  } catch (error) {
    console.error('Lỗi check version:', error);
    if (!res.headersSent) res.status(500).json({ error: 'Internal Server Error' });
  }
});


// --- NHẬT KÝ CẬP NHẬT DỮ LIỆU: dùng cho trang "Logs" hiển thị màu theo trạng thái ---
// Tên nguồn hiển thị ở Nhật ký cập nhật — thống nhất "Dữ liệu <tên>" (người dùng 05/12/2026). Bảng gộp / tóm tắt do tool dựng
// từ bảng gốc ghi "– bảng gộp …" để biết chúng đi theo nguồn nào. Bảng hệ thống luôn lấy tên ở đây (bỏ qua display_label cũ).
const TABLE_DISPLAY_NAMES: Record<string, string> = {
  dht: 'Dữ liệu Đơn hàng tổng',
  tkbv_full: 'Dữ liệu TKBV',
  pthsp_full: 'Dữ liệu PTHSP',
  nhap_kho: 'Dữ liệu Nhập kho',
  xuat_kho: 'Dữ liệu Xuất kho',
  ton_kho: 'Dữ liệu Tồn kho',
  production_status_app: 'Dữ liệu Sản xuất',
  khsx: 'Dữ liệu Kế hoạch SX',
  khsx_nam: 'Dữ liệu Kế hoạch năm',
  phan_tich_kh_th: 'Dữ liệu Phân tích KH – TH',
  nhap_kho_mb51: 'Dữ liệu Nhập kho SAP (MB51)',
  vat_tu: 'Dữ liệu Vật tư (PR / PO)',
  vat_tu_nhan_ls: 'Dữ liệu Vật tư – lịch sử nhận hàng',
  vt_danh_muc_ma: 'Dữ liệu Vật tư – bảng gộp danh mục mã',
  vt_master: 'Dữ liệu Master vật tư (ZMM60)',
  ton_kho_vt: 'Dữ liệu Tồn kho vật tư',
  ton_kho_vt_ma: 'Dữ liệu Tồn kho vật tư – bảng gộp theo mã',
  xuat_tieu_hao_vt: 'Dữ liệu Tiêu hao vật tư (MB51)',
  xuat_tieu_hao_vt_gop: 'Dữ liệu Tiêu hao vật tư – bảng gộp tháng',
  xuat_tieu_hao_vt_lsp: 'Dữ liệu Tiêu hao vật tư – bảng gộp loại SP',
  xuat_tieu_hao_vt_sp: 'Dữ liệu Tiêu hao vật tư – bảng gộp sản phẩm',
  gcvt: 'Dữ liệu Gia công vệ tinh',
  ban_vt: 'Dữ liệu Bán vật tư tồn kho',
  diem_danh: 'Dữ liệu Điểm danh',
  users: 'Dữ liệu Người dùng',
};

// Bảng gộp / tóm tắt do tool dựng lại từ bảng gốc (luôn cùng lượt với bảng gốc) — không hiện ở Nhật ký (người dùng 05/12/2026)
const BANG_GOP_AN = new Set(['vt_danh_muc_ma', 'ton_kho_vt_ma', 'xuat_tieu_hao_vt_gop', 'xuat_tieu_hao_vt_lsp', 'xuat_tieu_hao_vt_sp']);

// Thứ tự hiển thị mong muốn — khớp với thứ tự 6 card P001→Tồn kho ở "Tổng quan Đơn hàng",
// các bảng còn lại xếp tiếp theo sau (nhóm Vật tư liền nhau). Index nhỏ hơn = ưu tiên hiển thị trước (khi cùng trạng thái).
const TABLE_DISPLAY_ORDER: string[] = [
  'dht', 'tkbv_full', 'pthsp_full', 'nhap_kho', 'xuat_kho', 'ton_kho', 'production_status_app', 'khsx', 'khsx_nam',
  'phan_tich_kh_th', 'nhap_kho_mb51',
  'vat_tu', 'vat_tu_nhan_ls', 'vt_master', 'vt_danh_muc_ma', 'ton_kho_vt', 'ton_kho_vt_ma',
  'xuat_tieu_hao_vt', 'xuat_tieu_hao_vt_gop', 'xuat_tieu_hao_vt_lsp', 'xuat_tieu_hao_vt_sp', 'gcvt', 'ban_vt',
  'diem_danh', 'users',
];

// ============================================================================
// [MỚI] MỞ RỘNG BẢNG table_versions CHO NHẬT KÝ CẬP NHẬT DỮ LIỆU
// Chạy 1 lần trên DB (migration thủ công, KHÔNG tự chạy từ code):
//
//   ALTER TABLE table_versions
//     ADD COLUMN IF NOT EXISTS display_label TEXT,
//     ADD COLUMN IF NOT EXISTS source_note TEXT,
//     ADD COLUMN IF NOT EXISTS note TEXT,
//     ADD COLUMN IF NOT EXISTS is_manual BOOLEAN NOT NULL DEFAULT FALSE,
//     ADD COLUMN IF NOT EXISTS manual_data_as_of_date DATE,
//     ADD COLUMN IF NOT EXISTS notes_updated_by TEXT,
//     ADD COLUMN IF NOT EXISTS notes_updated_at TIMESTAMPTZ;
//
// - display_label / manual_data_as_of_date: chỉ có ý nghĩa với dòng is_manual = TRUE
//   (nguồn dữ liệu tạo thủ công qua API bên dưới, không gắn với ETL/sync thật).
// - source_note, note: nhập tay cho MỌI dòng (kể cả 12 bảng hệ thống) — lưu
//   CHUNG bảng table_versions với nhật ký, đúng yêu cầu, không tạo bảng riêng.
// ============================================================================

// "Dữ liệu cập nhật đến ngày": ngày nghiệp vụ MỚI NHẤT có trong dữ liệu — khác
// last_updated (là thời điểm ETL/sync chạy). Chỉ tính tự động được cho các bảng
// có cột ngày nghiệp vụ rõ ràng, khớp đúng dateCol dùng ở ANALYSIS_TABLES /
// STOCK_TREND_CONFIG bên dưới (khai báo lại ở đây vì 2 map đó định nghĩa sau).
const DATA_AS_OF_DATE_COLUMN: Record<string, string> = {
  dht: 'ngay_nhan_tu_pm',
  tkbv_full: 'ngay_nhan',
  pthsp_full: 'ngay_hoan_thanh',
  nhap_kho: 'date',
  xuat_kho: 'date',
  ton_kho: 'date_parsed',
  // Tồn kho vật tư (routes/tonKhoVt.ts): ngày chốt tồn hằng tuần
  ton_kho_vt: 'date',
};

// Bảng chụp nhanh tình trạng hiện tại (sản xuất, vật tư): "dữ liệu đến ngày" = ngày chạy cập nhật (giờ VN)
const SNAPSHOT_TABLES = new Set(['production_status_app', 'vat_tu']);

// Nhớ kết quả theo phiên bản các bảng (table_versions.last_updated): bảng không đổi thì ngày MAX không đổi => bỏ 7 câu
// MAX quét bảng ở mỗi lần mở app / mỗi lần đồng bộ. Hạn tối đa 10 phút cho bảng không có dòng trong table_versions.
let ngayDenNho: { khoa: string; luc: number; kq: Record<string, string | null> } | null = null;
let ngayDenDangTinh: { khoa: string; p: Promise<Record<string, string | null>> } | null = null;
const NGAY_DEN_NHO_MS = 10 * 60_000;
const layDataAsOfDates = (khoa: string): Promise<Record<string, string | null>> => {
  if (ngayDenNho && ngayDenNho.khoa === khoa && Date.now() - ngayDenNho.luc < NGAY_DEN_NHO_MS) return Promise.resolve(ngayDenNho.kq);
  if (ngayDenDangTinh?.khoa === khoa) return ngayDenDangTinh.p;
  let coLoi = false;
  const p = fetchDataAsOfDates(() => { coLoi = true; })
    .then(kq => {
      // Có bảng lỗi (truy vấn hỏng / quá hạn => null) thì KHÔNG nhớ: lần hỏi sau tính lại như trước khi có bộ nhớ
      // (không để ngày trống kẹt tới 10 phút)
      if (!coLoi) ngayDenNho = { khoa, luc: Date.now(), kq };
      return kq;
    })
    .finally(() => { if (ngayDenDangTinh?.p === p) ngayDenDangTinh = null; });
  ngayDenDangTinh = { khoa, p };
  return p;
};

const fetchDataAsOfDates = async (baoLoi?: () => void): Promise<Record<string, string | null>> => {
  const entries = Object.entries(DATA_AS_OF_DATE_COLUMN);
  const results = await runWithLimit(
    entries.map(([table, col]) => async (): Promise<readonly [string, string | null]> => {
      try {
        // ::text — cột DATE đổi sang Date của JS rồi toISOString() lùi 1 ngày khi máy chủ chạy giờ +7
        const r = await timedQuery(`SELECT MAX("${col}")::text AS max_date FROM ${table}`);
        const maxDate: string | null = r.rows[0]?.max_date ?? null;
        return [table, maxDate ? maxDate.slice(0, 10) : null] as const;
      } catch (error) {
        console.error(`Lỗi lấy "dữ liệu cập nhật đến ngày" cho ${table}:`, error);
        baoLoi?.();
        return [table, null] as const;
      }
    }),
    3
  );
  return Object.fromEntries(results);
};

const createLogEntrySchema = z.object({
  tableName: z.string().min(2).max(64).regex(/^[a-z][a-z0-9_]*$/, 'Chỉ gồm chữ thường, số, dấu gạch dưới, bắt đầu bằng chữ'),
  label: z.string().min(1).max(128),
  sourceNote: z.string().max(500).optional().nullable(),
  note: z.string().max(1000).optional().nullable(),
  dataAsOfDate: z.string().optional().nullable(),
});
const updateLogEntrySchema = z.object({
  sourceNote: z.string().max(500).optional().nullable(),
  note: z.string().max(1000).optional().nullable(),
  label: z.string().min(1).max(128).optional(), // chỉ áp dụng cho dòng is_manual
  dataAsOfDate: z.string().optional().nullable(), // chỉ áp dụng cho dòng is_manual
});

app.get('/api/data-update-log', async (_req: Request, res: Response) => {
  try {
    // Đọc table_versions trước (1 câu nhẹ), ngày MAX của từng bảng lấy theo phiên bản đó (layDataAsOfDates có nhớ)
    const versionsResult = await timedQuery(`
        SELECT table_name, last_updated, display_label, source_note, note,
               is_manual, manual_data_as_of_date
        FROM table_versions
        ORDER BY table_name
      `);
    const asOfDates = await layDataAsOfDates(
      versionsResult.rows.map(r => `${r.table_name}:${r.last_updated instanceof Date ? r.last_updated.toISOString() : r.last_updated}`).join(','));

    const nowDate = new Date();
    const now = nowDate.getTime();

    // Các ngày (theo giờ VN) được coi là "đã cập nhật"
    const okDayKeys = new Set<string>([vnDayKey(nowDate)]);
    if (vnHour(nowDate) < GRACE_UNTIL_HOUR) {
      okDayKeys.add(vnDayKey(new Date(now - 24 * 60 * 60 * 1000)));
    }

    const rows = versionsResult.rows.filter(row => !BANG_GOP_AN.has(row.table_name)).map(row => {
      const lastUpdated = row.last_updated ? new Date(row.last_updated) : null;
      const hoursAgo = lastUpdated ? (now - lastUpdated.getTime()) / (1000 * 60 * 60) : Infinity;
      const dataAsOfDate = row.is_manual
        ? (row.manual_data_as_of_date ? new Date(row.manual_data_as_of_date).toISOString().slice(0, 10) : null)
        // Bảng chụp nhanh (không có cột ngày nghiệp vụ): số liệu là tình trạng tại lúc chạy cập nhật
        : (asOfDates[row.table_name] ?? (SNAPSHOT_TABLES.has(row.table_name) && lastUpdated ? vnDayKey(lastUpdated) : null));

      return {
        table: row.table_name,
        // Nguồn thêm tay: tên người dùng đặt; bảng hệ thống: tên chuẩn ở TABLE_DISPLAY_NAMES (đồng bộ 05/12/2026)
        label: (row.is_manual ? row.display_label : TABLE_DISPLAY_NAMES[row.table_name]) || row.display_label || TABLE_DISPLAY_NAMES[row.table_name] || row.table_name,
        lastUpdated: row.last_updated,
        // SỬA: theo ngày lịch giờ VN thay vì cửa sổ 24h
        isFresh: lastUpdated ? okDayKeys.has(vnDayKey(lastUpdated)) : false,
        hoursAgo: Number.isFinite(hoursAgo) ? Number(hoursAgo.toFixed(1)) : null,
        dataAsOfDate,
        sourceNote: row.source_note || '',
        note: row.note || '',
        isManual: !!row.is_manual,
      };
    });

    // Sắp xếp: các bảng ĐÃ cập nhật lên trước (theo thứ tự nghiệp vụ cố định),
    // các bảng CHƯA cập nhật đẩy xuống cuối (cũng theo thứ tự nghiệp vụ đó).
    // Nguồn thêm thủ công (is_manual, không nằm trong TABLE_DISPLAY_ORDER) xếp
    // cuối mỗi nhóm.
    rows.sort((a, b) => {
      if (a.isFresh !== b.isFresh) return a.isFresh ? -1 : 1;
      const ai = TABLE_DISPLAY_ORDER.indexOf(a.table);
      const bi = TABLE_DISPLAY_ORDER.indexOf(b.table);
      return (ai === -1 ? 999 : ai) - (bi === -1 ? 999 : bi);
    });

    res.json(rows);
  } catch (error) {
    console.error('Lỗi /api/data-update-log:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// --- THÊM 1 NGUỒN DỮ LIỆU THỦ CÔNG (không gắn với bảng ETL thật) ---
app.post(
  '/api/data-update-log',
  authenticateJWT,
  requireRole('ADMIN'),
  validateBody(createLogEntrySchema),
  async (req: Request, res: Response) => {
    try {
      const { tableName, label, sourceNote, note, dataAsOfDate } = req.body;

      if (TABLES.includes(tableName)) {
        return res.status(409).json({ success: false, message: 'Trùng tên với bảng dữ liệu hệ thống' });
      }
      const existing = await pool.query('SELECT table_name FROM table_versions WHERE table_name = $1', [tableName]);
      if (existing.rows.length > 0) {
        return res.status(409).json({ success: false, message: 'Nguồn dữ liệu này đã tồn tại' });
      }

      const parsedDate = parseSafeDate(dataAsOfDate);
      await pool.query(
        `INSERT INTO table_versions
           (table_name, last_updated, display_label, source_note, note,
            is_manual, manual_data_as_of_date, notes_updated_by, notes_updated_at)
         VALUES ($1, now(), $2, $3, $4, TRUE, $5, $6, now())`,
        [
          tableName, label, sourceNote || null, note || null,
          parsedDate ? parsedDate.toISOString().slice(0, 10) : null,
          req.user!.username,
        ]
      );

      res.json({ success: true, message: 'Đã thêm nguồn dữ liệu' });
    } catch (error) {
      console.error('Lỗi thêm data-update-log:', error);
      res.status(500).json({ success: false, message: 'Lỗi hệ thống' });
    }
  }
);

// --- SỬA GHI CHÚ / NGUỒN DỮ LIỆU TỪ (áp dụng cho MỌI dòng) — và label / ngày
// dữ liệu (chỉ áp dụng cho dòng thủ công, vì dòng hệ thống lấy tự động) ---
app.put(
  '/api/data-update-log/:table',
  authenticateJWT,
  requireRole('ADMIN'),
  validateBody(updateLogEntrySchema),
  async (req: Request, res: Response) => {
    try {
      const { table } = req.params;
      const existing = await pool.query('SELECT is_manual FROM table_versions WHERE table_name = $1', [table]);
      if (existing.rows.length === 0) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy nguồn dữ liệu' });
      }
      const isManual = !!existing.rows[0].is_manual;

      const fields: string[] = ['notes_updated_by = $1', 'notes_updated_at = now()'];
      const values: any[] = [req.user!.username];
      let idx = 2;
      const push = (col: string, val: any) => { fields.push(`${col} = $${idx}`); values.push(val); idx++; };

      if (req.body.sourceNote !== undefined) push('source_note', req.body.sourceNote || null);
      if (req.body.note !== undefined) push('note', req.body.note || null);

      if (isManual) {
        if (req.body.label !== undefined) push('display_label', req.body.label);
        if (req.body.dataAsOfDate !== undefined) {
          const parsedDate = parseSafeDate(req.body.dataAsOfDate);
          push('manual_data_as_of_date', parsedDate ? parsedDate.toISOString().slice(0, 10) : null);
        }
      }

      if (fields.length === 2) {
        return res.status(400).json({ success: false, message: 'Không có dữ liệu để cập nhật' });
      }

      values.push(table);
      await pool.query(`UPDATE table_versions SET ${fields.join(', ')} WHERE table_name = $${idx}`, values);

      res.json({ success: true, message: 'Đã lưu' });
    } catch (error) {
      console.error('Lỗi sửa data-update-log:', error);
      res.status(500).json({ success: false, message: 'Lỗi hệ thống' });
    }
  }
);

// --- XÓA 1 NGUỒN DỮ LIỆU THỦ CÔNG — không cho xóa 12 bảng hệ thống, vì
// table_versions của chúng gắn liền với cơ chế cache/ETL đang chạy ---
app.delete(
  '/api/data-update-log/:table',
  authenticateJWT,
  requireRole('ADMIN'),
  async (req: Request, res: Response) => {
    try {
      const { table } = req.params;
      const existing = await pool.query('SELECT is_manual FROM table_versions WHERE table_name = $1', [table]);
      if (existing.rows.length === 0) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy nguồn dữ liệu' });
      }
      if (!existing.rows[0].is_manual) {
        return res.status(403).json({ success: false, message: 'Không thể xóa nguồn dữ liệu hệ thống' });
      }
      await pool.query('DELETE FROM table_versions WHERE table_name = $1', [table]);
      res.json({ success: true, message: 'Đã xóa nguồn dữ liệu' });
    } catch (error) {
      console.error('Lỗi xóa data-update-log:', error);
      res.status(500).json({ success: false, message: 'Lỗi hệ thống' });
    }
  }
);
