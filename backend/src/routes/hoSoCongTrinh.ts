import type { Request, Response } from 'express';
import { timedQuery } from '../db.js';
import { createCache, cachedByVersions } from '../server/cache.js';
import { app } from '../server/app.js';
import { userHasPermission, MATERIAL_PRICE_PERMISSION } from '../server/permissions.js';
import { numericCol, numericColQualified, getRelevantVersions } from '../server/data.js';
import { sqlHeSoGia, sqlVatTuQuyDoi } from '../server/heSoGiaVatTu.js';

// ============================================================================
// HỒ SƠ CÔNG TRÌNH (người dùng 20/11/2026): 1 công trình theo cây mục
//   1 Thông tin dự án (giá trị / số lượng / PM / PC) · 2 Concept · 3 Danh mục vật liệu · 4 Masterplan
//   5 BOP-BOM-BOT · 6 Biên bản họp · 7 Rủi ro – vướng mắc
// Khoá theo MÃ CT (ma_cong_trinh, vd CT26-116) — không theo tên (tên có nhiều cách viết).
// Tiền: production_status_app / khsx / nhap_kho / xuat_kho / ton_kho / ton_kho_vt = TRIỆU ĐỒNG; vat_tu.thanh_tien = ĐỒNG.
// Concept / Biên bản họp: chưa có trong DB (chỉ ở Drive) — trả null, giao diện ghi rõ.
// ============================================================================

// Mã CT dạng CTxx-xxx, cả mã đơn OEM / xuất khẩu dài (EM24-1035028, DM26-3010000290, NB26-55)
const MA = /^[A-Z]{2,3}\d{2}-[0-9A-Z]{1,12}$/;
const HUY = `(UPPER(COALESCE(tinh_trang_ipo, '')) LIKE '%HỦY%' OR UPPER(COALESCE(tinh_trang_ipo, '')) LIKE '%HUỶ%')`;
// Hạng mục tính tiến độ bản vẽ: bỏ HỦY theo FILE công trình, HEX không có trong file thì theo bảng sản xuất — cùng cách với
// hangMuc (mục 5) nên số hạng mục khớp tab Tổng quan (người dùng 25/11/2026). Bí danh p; $1 = mã CT.
const TU_BAN_VE = `production_status_app p
        LEFT JOIN (SELECT DISTINCT ON (hex) hex, tinh_trang_ipo FROM cong_trinh_hang_muc WHERE UPPER(TRIM(ma_cong_trinh)) = $1
                    ORDER BY hex, (COALESCE(tinh_trang_ipo, '') LIKE '04%'), nguon DESC, stt) c ON c.hex = p.hex::text
       WHERE UPPER(TRIM(p.ma_cong_trinh)) = $1 AND NOT ${HUY.replace(/tinh_trang_ipo/g, "COALESCE(NULLIF(TRIM(c.tinh_trang_ipo), ''), p.tinh_trang_ipo)")}`;
// 500 dòng PR của công trình (vat_tu, khớp trackingno = mã CT) — route /pr trả đủ cột, route chính chỉ tóm tắt trên cùng các dòng này
const PR_COT = `trang_thai, so_pr, pr_line, ma_vat_tu_sap, ten_vat_tu, nhom_vt, dvt, so_luong_yeu_cau, so_luong_con_lai, so_po, nha_cung_cap,
                         to_char(ngay_pr, 'YYYY-MM-DD') AS ngay_pr, to_char(ngay_can_vat_tu, 'YYYY-MM-DD') AS ngay_can,
                         to_char(ngay_du_kien_giao_hang_pmh_nhap, 'YYYY-MM-DD') AS ngay_du_kien, to_char(ngay_thuc_te_ve, 'YYYY-MM-DD') AS ngay_ve,
                         code_vat_lieu, team_pr_note, thanh_tien`;
/** vat_tu của 1 CT đã QUY ĐỔI như mọi trang Vật tư (02/12/2026): sấy gỗ 806 ghi SL dm³ dưới ĐVT M3 chia 1.000 SL + thành tiền
 *  (sqlVatTuQuyDoi), bê tông 117/499 giá gấp 1.000 chia thành tiền (sqlHeSoGia). Trước đó CT23-042 dư ~460 tỷ, SDC ~469 tỷ. */
const VT_CT = `(SELECT q.*, q.thanh_tien / ${sqlHeSoGia('q')} AS thanh_tien_qd
                 FROM ${sqlVatTuQuyDoi('q', true, 'UPPER(TRIM(v0.trackingno)) = $1')}) vat_tu`;
const PR_TOP = `SELECT ${PR_COT.replace(/thanh_tien$/, 'thanh_tien_qd AS thanh_tien')} FROM ${VT_CT} ORDER BY trang_thai, ngay_pr DESC NULLS LAST, so_pr, pr_line LIMIT 500`;
// Tài liệu thư mục dự án (cong_trinh_tai_lieu): dòng giao diện dùng (gốc + file + thư mục tới cấp 3)
const TL_DIEU_KIEN = `ma_ct = $1 AND (duong_dan = '' OR NOT la_thu_muc OR array_length(string_to_array(duong_dan, '/'), 1) <= 3)`;
/** Nhóm thư mục dự án => mục hồ sơ: CÙNG biểu thức với NHOM_TL ở frontend HoSoCongTrinh.tsx (so không phân biệt hoa thường) */
const TL_NHOM: [string, string][] = [
  ['concept', '01_HỒ SƠ ĐẦU VÀO/02_CONCEPT'], ['khoi-cong', '01_HỒ SƠ ĐẦU VÀO/01_'], ['boq', '01_HỒ SƠ ĐẦU VÀO/03_BOQ'],
  ['masterplan', '02_MASTERPLAN'], ['ban-ve', '04_BẢN VẼ PM'], ['thay-doi', '07_HỒ SƠ QUẢN LÝ SỰ THAY ĐỔI'],
];
/** File rác (như fileRac ở frontend core/fileDrive.ts): đuôi khoá CAD / tạm / lối tắt, hoặc tên bắt đầu '~$' */
const TL_RAC = `(COALESCE(lower(substring(ten from '\\.([A-Za-z0-9]+)$')), '') IN ('bak', 'dwl', 'dwl2', 'tmp', 'log', 'lnk', 'crdownload', 'ini', 'db') OR ten LIKE '~$%')`;
type NhoTam = { vkey: string; luc: number; payload: unknown };
/** Nhớ kết quả route phụ (giống hsCache): khớp khoá phiên bản và chưa quá 10 phút; tối đa 30 mục */
const nhoPhu = (m: Map<string, NhoTam>, khoa: string, vkey: string) => {
  const x = m.get(khoa);
  return x && x.vkey === vkey && Date.now() - x.luc < HS_TTL ? x.payload : undefined;
};
const ghiPhu = (m: Map<string, NhoTam>, khoa: string, vkey: string, payload: unknown) => {
  m.set(khoa, { vkey, luc: Date.now(), payload });
  if (m.size > 30) m.delete(m.keys().next().value as string);
};
// Câu chỉ đọc, tham số là mã CT / danh sách mã => ghép thành hằng, 1 lượt đi-về thay vì 3 (DB ở Mỹ)
const doc = (text: string, params?: unknown[]) => timedQuery(text, params, { gopThamSo: true });
/** Bảng chưa tạo (42P01) => null */
const neuCoBang = async <T>(viec: () => Promise<T>): Promise<T | null> => {
  try {
    return await viec();
  } catch (e) {
    if ((e as { code?: string }).code === '42P01') return null;
    throw e;
  }
};
const so = (v: unknown) => (v == null ? 0 : Number(v) || 0);

const cacheDs = createCache<{ ds: Record<string, unknown>[] }>(1);
// Nhớ kết quả hồ sơ 1 công trình (người dùng 28/11/2026 "sao truy xuất lâu vậy": câu SQL chạy < 2 ms nhưng ~800 KB dữ liệu
// đi từ DB về máy chủ chậm, máy ở VN ~20 KB/s => ~40 s). Hợp lệ khi phiên bản các bảng có theo dõi không đổi VÀ chưa quá
// 10 phút (nhiều bảng của trang — tài liệu, biên bản, BOP-M2, KHNK sheet — không có trong table_versions).
const HS_TTL = 10 * 60 * 1000;
const hsCache = new Map<string, { vkey: string; luc: number; payload: unknown }>();
const hsDangTinh = new Map<string, Promise<void>>();
const khoaHs = async () => JSON.stringify(await getRelevantVersions(['production', 'material', 'stock', 'inventory', 'export', 'khsx']));
// GET /api/ho-so-cong-trinh/danh-sach => [{ ma, ten, pm, pcs, soHex, giaTri }] — ô chọn công trình + danh sách công trình theo PC
app.get('/api/ho-so-cong-trinh/danh-sach', async (_req: Request, res: Response) => {
  try {
    res.json(await cachedByVersions(cacheDs, 'ds', ['production'], async () => {
    const r = await timedQuery(`
      SELECT x.ma, (array_agg(ten ORDER BY n DESC))[1] AS ten, MAX(pc.pcs) AS pcs, (array_agg(pm ORDER BY npm DESC) FILTER (WHERE pm IS NOT NULL))[1] AS pm,
             SUM(n)::int AS so_hex, SUM(gt)::float8 AS gia_tri, MAX(bot)::text AS bot
        FROM (
          SELECT UPPER(TRIM(ma_cong_trinh)) AS ma, ten_cong_trinh AS ten, NULLIF(TRIM(ten_pm), '') AS pm,
                 count(*) AS n, count(*) AS npm,
                 SUM(CASE WHEN ${HUY} THEN 0 ELSE COALESCE(tri_gia_don_hang_tong, 0) END) AS gt, MAX(bot_du_an) AS bot
            FROM production_status_app
           WHERE UPPER(TRIM(ma_cong_trinh)) ~ '^[A-Z]{2,3}[0-9]{2}-[0-9A-Z]{1,12}$'
           GROUP BY 1, 2, 3) x
        LEFT JOIN (SELECT UPPER(TRIM(ma_cong_trinh)) AS ma, string_agg(DISTINCT TRIM(ten_pc), '|') AS pcs
                     FROM production_status_app WHERE COALESCE(TRIM(ten_pc), '') <> '' GROUP BY 1) pc ON pc.ma = x.ma
       GROUP BY x.ma ORDER BY x.ma DESC`);
    return { ds: r.rows.map(x => ({ ma: x.ma, ten: x.ten, pm: x.pm, pcs: x.pcs ? String(x.pcs).split('|') : [], soHex: x.so_hex, giaTri: so(x.gia_tri), bot: x.bot })) };
    }, '', 'ho-so-ct/danh-sach', false));
  } catch (e) {
    console.error('[ho-so-cong-trinh/danh-sach]', e);
    res.status(500).json({ error: 'Không đọc được danh sách công trình' });
  }
});

// GET /api/ho-so-cong-trinh/:ma/ban-ve => { rows: [{ hex, ten, tt, ngay, nguoi, ipo, xuong, bop, tri_gia }], mucLuc } — từng hạng mục của
// thanh "Đã triển khai bản vẽ" (tab Concept, 25/11/2026), cùng điều kiện với masterplan.tkbv nên số dòng = số trên thanh.
app.get('/api/ho-so-cong-trinh/:ma/ban-ve', async (req: Request, res: Response) => {
  const ma = String(req.params.ma ?? '').trim().toUpperCase();
  if (!MA.test(ma)) { res.status(400).json({ error: 'Sai mã công trình (vd CT26-116)' }); return; }
  try {
    // mucLuc: trang nào của PDF nào ghi HEX / mã món (tool muc_luc_ban_ve.py); chưa tạo bảng => null
    const [r, ml] = await Promise.all([doc(`SELECT p.hex::text AS hex, ten_hang_muc AS ten, COALESCE(NULLIF(TRIM(tinh_trang_trien_khai_ban_ve), ''), '(trống)') AS tt,
             to_char(ngay_trien_khai_ban_ve, 'YYYY-MM-DD') AS ngay, NULLIF(TRIM(nguoi_trien_khai_ban_ve), '') AS nguoi, COALESCE(NULLIF(TRIM(c.tinh_trang_ipo), ''), p.tinh_trang_ipo) AS ipo,
             NULLIF(TRIM(xuong_chinh), '') AS xuong, NULLIF(TRIM(bop), '') AS bop, COALESCE(tri_gia_don_hang_tong, 0)::float8 AS tri_gia
        FROM ${TU_BAN_VE}
       ORDER BY tri_gia_don_hang_tong DESC NULLS LAST`, [ma]),
      neuCoBang(() => doc(`SELECT drive_id AS "driveId", trang, hex, ma_mon AS ma FROM ban_ve_muc_luc WHERE ma_ct = $1 AND trang > 0 ORDER BY drive_id, trang`, [ma]))]);
    res.json({ rows: r.rows, mucLuc: ml ? ml.rows : null });
  } catch (e) {
    console.error('[ho-so-cong-trinh/ban-ve]', e);
    res.status(500).json({ error: 'Không đọc được danh sách bản vẽ' });
  }
});

// GET /api/ho-so-cong-trinh/:ma/pr => { prDong } — dòng PR của bảng Mua hàng (mục 3), tải sau khi mở mục (28/11/2026: tách khỏi
// route chính cho nhẹ). Cùng PR_TOP với phần tóm tắt route chính => số "PR quá ngày về" khớp. Thành tiền / NCC chỉ khi có quyền giá.
const prCache = new Map<string, NhoTam>();
app.get('/api/ho-so-cong-trinh/:ma/pr', async (req: Request, res: Response) => {
  const ma = String(req.params.ma ?? '').trim().toUpperCase();
  if (!MA.test(ma)) { res.status(400).json({ error: 'Sai mã công trình (vd CT26-116)' }); return; }
  try {
    const coGia = await userHasPermission(req, MATERIAL_PRICE_PERMISSION);
    const khoa = `${ma}|${coGia ? 1 : 0}`, vkey = JSON.stringify(await getRelevantVersions(['material']));
    const daNho = req.query.moi === undefined ? nhoPhu(prCache, khoa, vkey) : undefined;
    if (daNho) { res.json(daNho); return; }
    const r = await doc(PR_TOP, [ma]);
    const payload = { prDong: r.rows.map(x => ({ ...x, thanh_tien: coGia ? so(x.thanh_tien) : null, nha_cung_cap: coGia ? x.nha_cung_cap : null })) };
    ghiPhu(prCache, khoa, vkey, payload);
    res.json(payload);
  } catch (e) {
    console.error('[ho-so-cong-trinh/pr]', e);
    res.status(500).json({ error: 'Không đọc được danh sách PR' });
  }
});

// GET /api/ho-so-cong-trinh/:ma/tai-lieu => { thuMuc, driveId, quetLuc, files } (null = chưa tạo bảng) — danh sách file thư mục dự án,
// tải sau khi mở mục Concept / trình duyệt thư mục / xem file. Bảng không có trong table_versions => nhớ theo lần quét (?q=quetLuc
// route chính trả) + 10 phút.
const tlCache = new Map<string, NhoTam>();
app.get('/api/ho-so-cong-trinh/:ma/tai-lieu', async (req: Request, res: Response) => {
  const ma = String(req.params.ma ?? '').trim().toUpperCase();
  if (!MA.test(ma)) { res.status(400).json({ error: 'Sai mã công trình (vd CT26-116)' }); return; }
  try {
    const vkey = String(req.query.q ?? '');
    const daNho = req.query.moi === undefined && vkey ? nhoPhu(tlCache, ma, vkey) : undefined;
    if (daNho !== undefined) { res.json(daNho); return; }
    const tl = await neuCoBang(() => doc(`SELECT thu_muc_ct, duong_dan, nhom, ten, la_thu_muc, drive_id, mime, kich_thuoc,
                                          to_char(sua_luc, 'YYYY-MM-DD') AS sua, to_char(quet_luc, 'YYYY-MM-DD HH24:MI') AS quet
                                     FROM cong_trinh_tai_lieu WHERE ${TL_DIEU_KIEN}
                                    ORDER BY duong_dan`, [ma]));
    let taiLieu: { thuMuc: string | null; driveId: string | null; quetLuc: string | null; files: Record<string, unknown>[] } | null = null;
    if (tl) {
      const goc = tl.rows.find(x => x.duong_dan === '');
      taiLieu = {
        thuMuc: goc?.thu_muc_ct ?? null, driveId: goc?.drive_id ?? null, quetLuc: tl.rows[0]?.quet ?? null,
        files: tl.rows.filter(x => x.duong_dan !== '').map(x => ({ duongDan: x.duong_dan, nhom: x.nhom, ten: x.ten, laThuMuc: x.la_thu_muc,
          driveId: x.drive_id, mime: x.mime, kichThuoc: x.kich_thuoc == null ? null : Number(x.kich_thuoc), sua: x.sua })),
      };
    }
    ghiPhu(tlCache, ma, taiLieu?.quetLuc ?? '', taiLieu);
    res.json(taiLieu);
  } catch (e) {
    console.error('[ho-so-cong-trinh/tai-lieu]', e);
    res.status(500).json({ error: 'Không đọc được danh sách file' });
  }
});

// GET /api/ho-so-cong-trinh/:ma => toàn bộ 7 mục của 1 công trình
// GET /api/ho-so-cong-trinh/anh-vl/:hash => bytes ảnh mẫu vật liệu (bảng ct_vl_anh — tool nap_danh_muc_vl.py)
app.get('/api/ho-so-cong-trinh/anh-vl/:hash', async (req: Request, res: Response) => {
  const h = String(req.params.hash ?? '');
  if (!/^[0-9a-f]{40}$/.test(h)) { res.status(400).json({ error: 'Sai mã ảnh' }); return; }
  try {
    const r = await timedQuery(`SELECT data FROM ct_vl_anh WHERE hash = $1`, [h]);
    const d = r.rows[0]?.data;
    if (!Buffer.isBuffer(d)) { res.status(404).json({ error: 'Không có ảnh' }); return; }
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');   // hash = nội dung => không đổi
    res.send(d);
  } catch (e) {
    if ((e as { code?: string }).code === '42P01') { res.status(404).json({ error: 'Không có ảnh' }); return; }
    console.error('[ho-so-cong-trinh/anh-vl]', e);
    res.status(500).json({ error: 'Không đọc được ảnh' });
  }
});

app.get('/api/ho-so-cong-trinh/:ma', async (req: Request, res: Response) => {
  const ma = String(req.params.ma ?? '').trim().toUpperCase();
  if (!MA.test(ma)) { res.status(400).json({ error: 'Sai mã công trình (vd CT26-116)' }); return; }
  try {
    const coGia = await userHasPermission(req, MATERIAL_PRICE_PERMISSION);
    const khoa = `${ma}|${coGia ? 1 : 0}`, vkey = await khoaHs();
    const daNho = hsCache.get(khoa);
    if (daNho && daNho.vkey === vkey && Date.now() - daNho.luc < HS_TTL && req.query.moi === undefined) { res.json(daNho.payload); return; }
    // Nhiều lượt mở cùng công trình cùng lúc => chờ lượt đang tính rồi trả bản vừa nhớ
    const dang = hsDangTinh.get(khoa);
    if (dang) { await dang.catch(() => undefined); const x = hsCache.get(khoa); if (x && x.vkey === vkey) { res.json(x.payload); return; } }
    let xong: () => void = () => undefined;
    hsDangTinh.set(khoa, new Promise<void>(ok => { xong = ok; }));
    res.on('finish', () => { hsDangTinh.delete(khoa); xong(); });
    const W = `UPPER(TRIM(ma_cong_trinh)) = $1`;
    const [dau, nguoi, ipo, bop, kho, khsx, nhapThang, tkbv, botTh, botCd, khnk, pr, prTomR, tonVt, bopM2, nvl, vm, khsxDong, danhMucVl, bienBan, hm, tl] = await Promise.all([
      // 1. Thông tin chung (mode các cột lặp theo HEX)
      doc(`SELECT
          (SELECT ten_cong_trinh FROM production_status_app WHERE ${W} GROUP BY 1 ORDER BY count(*) DESC LIMIT 1) AS ten,
          (SELECT khach_hang FROM production_status_app WHERE ${W} AND COALESCE(TRIM(khach_hang), '') <> '' GROUP BY 1 ORDER BY count(*) DESC LIMIT 1) AS khach_hang,
          (SELECT khu_vuc_du_an FROM production_status_app WHERE ${W} AND COALESCE(TRIM(khu_vuc_du_an), '') <> '' GROUP BY 1 ORDER BY count(*) DESC LIMIT 1) AS khu_vuc,
          (SELECT nhom_ct FROM production_status_app WHERE ${W} AND COALESCE(TRIM(nhom_ct), '') <> '' GROUP BY 1 ORDER BY count(*) DESC LIMIT 1) AS nhom_ct,
          (SELECT tinh_trang_du_an FROM production_status_app WHERE ${W} AND COALESCE(TRIM(tinh_trang_du_an), '') <> '' GROUP BY 1 ORDER BY count(*) DESC LIMIT 1) AS tinh_trang_du_an,
          (SELECT to_char(MAX(bot_du_an), 'YYYY-MM-DD') FROM production_status_app WHERE ${W}) AS bot_du_an,
          (SELECT to_char(MIN(ngay_nhan_tu_pm), 'YYYY-MM-DD') FROM production_status_app WHERE ${W}) AS nhan_tu_pm,
          (SELECT to_char(MAX(ngay_nhan_tu_pm), 'YYYY-MM-DD') FROM production_status_app WHERE ${W}) AS nhan_tu_pm_cuoi,
          (SELECT count(*) FROM production_status_app WHERE ${W})::int AS so_hex,
          (SELECT COALESCE(SUM(CASE WHEN ${HUY} THEN 0 ELSE tri_gia_don_hang_tong END), 0) FROM production_status_app WHERE ${W})::float8 AS gia_tri,
          (SELECT COALESCE(SUM(CASE WHEN ${HUY} THEN 0 ELSE LEAST(GREATEST(COALESCE(thanh_tien_nhap_kho_luy_ke, 0), 0), GREATEST(COALESCE(tri_gia_don_hang_tong, 0), 0)) END), 0)
             FROM production_status_app WHERE ${W})::float8 AS da_nhap_hm,
          (SELECT COALESCE(SUM(CASE WHEN ${HUY} THEN 0 ELSE thanh_tien_tinh_phieu END), 0) FROM production_status_app WHERE ${W})::float8 AS tinh_phieu`, [ma]),
      // PM / PC (mọi cách ghi + số hạng mục)
      doc(`SELECT 'pm' AS vai, TRIM(ten_pm) AS ten, count(*)::int AS n FROM production_status_app WHERE ${W} AND COALESCE(TRIM(ten_pm), '') <> '' GROUP BY 2
                  UNION ALL
                  SELECT 'pc', TRIM(ten_pc), count(*)::int FROM production_status_app WHERE ${W} AND COALESCE(TRIM(ten_pc), '') <> '' GROUP BY 2
                  ORDER BY 1, 3 DESC`, [ma]),
      // Theo tình trạng IPO: số HEX, giá trị, số lượng (đơn vị khác nhau => chỉ để tham khảo theo ĐVT)
      doc(`SELECT COALESCE(NULLIF(TRIM(tinh_trang_ipo), ''), '(trống)') AS ipo, count(*)::int AS so_hex,
                         COALESCE(SUM(tri_gia_don_hang_tong), 0)::float8 AS gia_tri
                    FROM production_status_app WHERE ${W} GROUP BY 1 ORDER BY 1`, [ma]),
      // 5. BOP: công đoạn hiện tại của hạng mục (bỏ HỦY), giá trị còn lại
      doc(`SELECT COALESCE(NULLIF(TRIM(bop), ''), '(trống)') AS bop, count(*)::int AS so_hex,
                         COALESCE(SUM(tri_gia_don_hang_tong), 0)::float8 AS gia_tri,
                         COALESCE(SUM(GREATEST(COALESCE(tri_gia_don_hang_tong, 0) - LEAST(GREATEST(COALESCE(thanh_tien_nhap_kho_luy_ke, 0), 0), GREATEST(COALESCE(tri_gia_don_hang_tong, 0), 0)), 0)), 0)::float8 AS con_lai
                    FROM production_status_app WHERE ${W} AND NOT ${HUY} GROUP BY 1 ORDER BY 1`, [ma]),
      // Nhập / xuất / tồn theo 3 bảng kho (như Bảng KHNK)
      doc(`SELECT
          (SELECT COALESCE(SUM(thanh_tien_nhap_kho), 0) FROM nhap_kho WHERE ${W})::float8 AS nhap,
          (SELECT COALESCE(SUM(thanh_tien_xuat_kho), 0) FROM xuat_kho WHERE ${W})::float8 AS xuat,
          (SELECT COALESCE(SUM(gia_tri_num), 0) FROM ton_kho WHERE ${W} AND date_parsed = (SELECT max(date_parsed) FROM ton_kho))::float8 AS ton,
          (SELECT max(date_parsed)::text FROM ton_kho) AS ngay_ton,
          -- Dòng có SL mà thành tiền 0 (vd phiếu "ĐIỀU CHỈNH TEM" dời tem từ HEX công trình khác, xuất "GIAO TRƯỚC" chưa có giá):
          -- số tiền nhập/xuất không có nhưng hàng có => giải thích phần lệch nhập − xuất − tồn (rà soát 28/11/2026 CT26-143)
          (SELECT count(*) FROM xuat_kho WHERE ${W} AND COALESCE(${numericCol('xuat_kho', 'so_luong_xuat_kho')}, 0) <> 0
             AND abs(COALESCE(${numericCol('xuat_kho', 'thanh_tien_xuat_kho')}, 0)) < 0.0005)::int AS xuat_khong_gia,
          (SELECT json_build_object('so', count(*), 'hex', COALESCE(json_agg(DISTINCT hex::bigint::text) FILTER (WHERE hex IS NOT NULL), '[]'::json),
                    'uoc', COALESCE((SELECT SUM(t.gia_tri_num) FROM ton_kho t WHERE UPPER(TRIM(t.ma_cong_trinh)) = $1
                                      AND t.date_parsed = (SELECT max(date_parsed) FROM ton_kho)
                                      AND t.hex::bigint::text IN (SELECT n2.hex::bigint::text FROM nhap_kho n2 WHERE UPPER(TRIM(n2.ma_cong_trinh)) = $1 AND n2.hex IS NOT NULL
                                        AND COALESCE(${numericColQualified('nhap_kho', 'n2', 'so_luong_nhap_kho')}, 0) <> 0
                                        AND abs(COALESCE(${numericColQualified('nhap_kho', 'n2', 'thanh_tien_nhap_kho')}, 0)) < 0.0005)), 0))
             FROM nhap_kho WHERE ${W} AND COALESCE(${numericCol('nhap_kho', 'so_luong_nhap_kho')}, 0) <> 0
              AND abs(COALESCE(${numericCol('nhap_kho', 'thanh_tien_nhap_kho')}, 0)) < 0.0005) AS nhap_khong_gia`, [ma]),
      // 4. Masterplan: KH sản xuất tháng / tuần
      doc(`SELECT UPPER(TRIM(phan_loai_kh)) AS loai, nam::int AS nam, thang::int AS thang, tuan::int AS tuan,
                         count(DISTINCT hex)::int AS so_hex, COALESCE(SUM(thanh_tien_ke_hoach_num), 0)::float8 AS gia_tri
                    FROM khsx k WHERE UPPER(TRIM(k.ma_cong_trinh)) = $1
                     AND NOT EXISTS (SELECT 1 FROM production_status_app p WHERE p.hex = k.hex AND ${HUY.replace(/tinh_trang_ipo/g, 'p.tinh_trang_ipo')})
                   GROUP BY 1, 2, 3, 4 ORDER BY 2, 3, 4`, [ma]),
      doc(`SELECT to_char(date_parsed, 'YYYY-MM') AS thang, COALESCE(SUM(thanh_tien_nhap_kho), 0)::float8 AS gia_tri, count(DISTINCT hex)::int AS so_hex
                    FROM nhap_kho WHERE ${W} AND date_parsed IS NOT NULL GROUP BY 1 ORDER BY 1`, [ma]),
      // 2/4. Triển khai bản vẽ
      doc(`SELECT COALESCE(NULLIF(TRIM(tinh_trang_trien_khai_ban_ve), ''), '(trống)') AS tt, count(*)::int AS so_hex,
                         to_char(MIN(ngay_trien_khai_ban_ve), 'YYYY-MM-DD') AS tu, to_char(MAX(ngay_trien_khai_ban_ve), 'YYYY-MM-DD') AS den
                    FROM ${TU_BAN_VE} GROUP BY 1 ORDER BY 2 DESC`, [ma]),
      // 5. BOT: ngày cần giao (file tổng hợp BOT)
      doc(`SELECT to_char(MIN(ngay_can_giao), 'YYYY-MM-DD') AS tu, to_char(MAX(ngay_can_giao), 'YYYY-MM-DD') AS den, count(*)::int AS so_hex,
                         COALESCE(SUM(tt_con_lai), 0)::float8 AS con_lai
                    FROM bot_tong_hop WHERE UPPER(TRIM(ma_ct)) = $1
                     AND UPPER(COALESCE(ipo, '')) NOT LIKE '%HỦY%' AND UPPER(COALESCE(ipo, '')) NOT LIKE '%HUỶ%'`, [ma]),
      // BOT công đoạn (BOT nhập theo công đoạn)
      doc(`SELECT b.cong_doan, count(DISTINCT b.hex)::int AS so_hex, to_char(MIN(b.ngay), 'YYYY-MM-DD') AS tu, to_char(MAX(b.ngay), 'YYYY-MM-DD') AS den
                    FROM bot_cong_doan b JOIN (SELECT DISTINCT hex::text AS hex FROM production_status_app WHERE ${W} AND NOT ${HUY}) p ON p.hex = b.hex::text
                   GROUP BY 1 ORDER BY 1`, [ma]),
      // KHNK theo tháng (sheet năm của PRODUCTION STATUS.xlsx)
      doc(`SELECT sheet, tieu_de, dong FROM khnk_sheet ORDER BY nap_luc DESC LIMIT 1`),
      // 3. Danh mục vật liệu: PR / PO (vat_tu, khớp trackingno = mã CT)
      doc(`SELECT COALESCE(NULLIF(TRIM(trang_thai), ''), '(trống)') AS tt, count(*)::int AS so_dong, count(DISTINCT so_pr)::int AS so_pr,
                         COALESCE(SUM(thanh_tien_qd), 0)::float8 AS thanh_tien, count(*) FILTER (WHERE COALESCE(thanh_tien_qd, 0) > 0)::int AS co_gia
                    FROM ${VT_CT} GROUP BY 1 ORDER BY 1`, [ma]),
      // Dòng PR đầy đủ tải sau ở GET /:ma/pr (28/11/2026: 499 dòng CT26-041 = 211 KB, đường DB chậm). Ở đây chỉ tóm tắt trên ĐÚNG
      // 500 dòng route /pr trả: số dòng, dòng còn lại > 0 theo trạng thái + ngày dự kiến về (giao diện tính "PR quá ngày về"), mã SAP (ảnh)
      doc(`WITH d AS (${PR_TOP})
           SELECT (SELECT count(*) FROM d)::int AS so,
                  (SELECT COALESCE(json_agg(json_build_object('tt', tt, 'ngay', ngay, 'n', n)), '[]'::json)
                     FROM (SELECT trang_thai AS tt, ngay_du_kien AS ngay, count(*)::int AS n FROM d
                            WHERE so_luong_con_lai > 0 AND so_luong_con_lai <> 'NaN'::float8 GROUP BY 1, 2) g) AS mo,
                  (SELECT COALESCE(json_agg(DISTINCT ma_vat_tu_sap), '[]'::json) FROM d WHERE ma_vat_tu_sap IS NOT NULL) AS ma`, [ma]),
      doc(`SELECT to_char(date, 'YYYY-MM-DD') AS ngay, ma_vat_tu, ten_vat_tu, nhom_vat_tu, so_luong::float8 AS so_luong, dvt, gia_tri::float8 AS gia_tri
                    FROM ton_kho_vt WHERE ${W} AND date = (SELECT max(date) FROM ton_kho_vt)
                   ORDER BY ${coGia ? 'gia_tri' : 'so_luong'} DESC NULLS LAST LIMIT 300`, [ma]),
      doc(`SELECT (SELECT count(*) FROM bop_m2_vat_lieu WHERE UPPER(TRIM(ma_ct)) = $1)::int AS vat_lieu,
                         (SELECT count(*) FROM bop_m2_hex WHERE UPPER(TRIM(ma_ct)) = $1)::int AS hex,
                         (SELECT to_char(max(nap_luc), 'YYYY-MM-DD') FROM bop_m2_file WHERE UPPER(TRIM(ma_ct)) = $1 AND loi IS NULL) AS nap_luc`, [ma]),
      // 7. Rủi ro: tình trạng NVL theo hạng mục (giao diện tách dòng bằng nvlParse)
      doc(`SELECT hex::text AS hex, ten_hang_muc, bop, tinh_trang_nvl_khac_item_by_item, tinh_trang_nvl_kinh_da_item_by_item,
                         tinh_trang_nvl_sofa_item_by_item, tinh_trang_gcn_chua_ve
                    FROM production_status_app WHERE ${W} AND NOT ${HUY}
                     AND (COALESCE(tinh_trang_nvl_khac_item_by_item, '') <> '' OR COALESCE(tinh_trang_nvl_kinh_da_item_by_item, '') <> ''
                       OR COALESCE(tinh_trang_nvl_sofa_item_by_item, '') <> '' OR COALESCE(tinh_trang_gcn_chua_ve, '') <> '')`, [ma]),
      doc(`SELECT v.id, v.hex, v.category, v.content, v.status, v.priority, v.stage, v.handler, v.bot, v.ten_hang_muc,
                         to_char(v.created_at, 'YYYY-MM-DD') AS ngay, v.is_resolved
                    FROM vuong_mac v
                   WHERE UPPER(TRIM(v.ma_cong_trinh)) = $1
                      OR v.hex IN (SELECT hex::text FROM production_status_app WHERE ${W})
                   ORDER BY v.is_resolved, v.created_at DESC LIMIT 200`, [ma]),
      // 4. Chi tiết KH sản xuất (tháng + tuần) — bấm số ở Masterplan
      doc(`SELECT UPPER(TRIM(phan_loai_kh)) AS loai, nam::int AS nam, thang::int AS thang, tuan::int AS tuan, ngay::text AS ngay,
                         hex::text AS hex, ten_hang_muc, NULLIF(TRIM(xuong_chinh), '') AS xuong, dvt, so_luong_kh::text AS sl,
                         COALESCE(thanh_tien_ke_hoach_num, 0)::float8 AS gia_tri
                    FROM khsx k WHERE UPPER(TRIM(k.ma_cong_trinh)) = $1
                     AND NOT EXISTS (SELECT 1 FROM production_status_app p WHERE p.hex = k.hex AND ${HUY.replace(/tinh_trang_ipo/g, 'p.tinh_trang_ipo')})
                   ORDER BY nam, thang, tuan NULLS FIRST, ngay, hex LIMIT 5000`, [ma]),
      // 3. Danh mục vật liệu (sheet 03_MATERIALS + ảnh mẫu — tool nap_danh_muc_vl.py). Chưa tạo bảng => null
      neuCoBang(async () => {
        const [vl, f] = await Promise.all([
          doc(`SELECT v.dong, v.nhom, v.code, v.mo_ta, v.tt_mau, v.ngay_duyet, v.nhu_cau, v.vi_tri, v.dvt_qs, v.sl_qs, v.ma_sap, v.ten_vt,
                             v.tt_pr, v.tt_vat_tu, v.bop_m2,
                             COALESCE((SELECT array_agg(a.hash ORDER BY a.thu_tu) FROM ct_vl_anh_dong a WHERE a.ma_ct = v.ma_ct AND a.dong = v.dong), '{}') AS anh
                        FROM ct_vl v WHERE v.ma_ct = $1 ORDER BY v.dong`, [ma]),
          doc(`SELECT ten_file, to_char(mtime, 'YYYY-MM-DD HH24:MI') AS sua_luc, to_char(nap_luc, 'YYYY-MM-DD HH24:MI') AS nap_luc, loi
                        FROM ct_vl_file WHERE ma_ct = $1`, [ma]),
        ]);
        return { rows: vl.rows as Record<string, unknown>[], file: (f.rows[0] ?? null) as Record<string, unknown> | null };
      }),
      // 6. Biên bản họp (bảng bien_ban_hop — tool nap_bien_ban_hop.py). Chưa tạo bảng => null
      neuCoBang(async () => (await doc(`SELECT loai, to_char(ngay, 'YYYY-MM-DD') AS ngay, ten_file, drive_id, y_id, chu_de, noi_dung, de_xuat, nguoi, han, khop
                                     FROM bien_ban_hop WHERE ma_ct = $1 ORDER BY ngay DESC NULLS LAST, ten_file, y_id LIMIT 2000`, [ma])).rows as Record<string, unknown>[]),
      // 5. BOP-BOM-BOT dạng pivot như file PRODUCTION STATUS (người dùng 20/11/2026): mỗi HEX 1 dòng — IPO / BOP / phân loại /
      // ĐVT / BOP-M2 / ngày cần giao PC đề xuất lấy theo FILE công trình (cong_trinh_hang_muc, như trang Tổng quan công trình),
      // thiếu thì theo bảng sản xuất; tình trạng phiếu theo bảng sản xuất
      doc(`
      SELECT p.hex::text AS hex,
             COALESCE(NULLIF(TRIM(c.tinh_trang_ipo), ''), NULLIF(TRIM(p.tinh_trang_ipo), ''), '(trống)') AS ipo,
             -- IPO theo bảng sản xuất (PRODUCTION STATUS) để báo lệch với file công trình (người dùng chọn 27/11/2026)
             COALESCE(NULLIF(TRIM(p.tinh_trang_ipo), ''), '(trống)') AS ipo_ps,
             COALESCE(NULLIF(TRIM(c.bop), ''), NULLIF(TRIM(p.bop), ''), '(trống)') AS bop,
             COALESCE(NULLIF(TRIM(c.phan_loai_nhom_san_pham), ''), NULLIF(TRIM(p.phan_loai_nhom_san_pham), ''), '(trống)') AS pl,
             COALESCE(NULLIF(TRIM(c.dvt), ''), NULLIF(TRIM(p.dvt), ''), '(trống)') AS dvt,
             COALESCE(NULLIF(TRIM(p.tinh_trang_phieu), ''), '(trống)') AS phieu,
             COALESCE(NULLIF(TRIM(c.tinh_trang_bop_m2), ''), '(blank)') AS bom,
             to_char(c.ngay_can_giao_pc, 'YYYY-MM-DD') AS ngay_giao,
             p.ten_hang_muc AS ten, NULLIF(TRIM(p.ten_pc), '') AS pc, NULLIF(TRIM(p.xuong_chinh), '') AS xuong,
             COALESCE(p.tri_gia_don_hang_tong, 0)::float8 AS tri_gia, COALESCE(p.thanh_tien_nhap_kho_luy_ke, 0)::float8 AS da_nhap,
             COALESCE(p.thanh_tien_tinh_phieu, 0)::float8 AS tinh_phieu,
             -- BOP-M2 theo từng nhóm vật liệu (9 cột "BOP-M2 <nhóm>" ở 02_DATA, nạp bằng nap_bop_m2.py) — người dùng 28/11/2026
             b.m2 AS bom_nhom
        FROM production_status_app p
        LEFT JOIN (SELECT DISTINCT ON (hex) hex, m2 FROM bop_m2_hex WHERE UPPER(TRIM(ma_ct)) = $1 ORDER BY hex) b ON b.hex = p.hex::text
        LEFT JOIN (SELECT DISTINCT ON (hex) hex, tinh_trang_ipo, bop, phan_loai_nhom_san_pham, dvt, tinh_trang_bop_m2, ngay_can_giao_pc
                     FROM cong_trinh_hang_muc WHERE UPPER(TRIM(ma_cong_trinh)) = $1
                    ORDER BY hex, (COALESCE(tinh_trang_ipo, '') LIKE '04%'), nguon DESC, stt) c ON c.hex = p.hex::text
       WHERE UPPER(TRIM(p.ma_cong_trinh)) = $1`, [ma]),
      // Tài liệu thư mục dự án trên Drive (bảng cong_trinh_tai_lieu): chỉ gốc + số file từng nhóm mục hồ sơ; danh sách file tải sau
      // ở GET /:ma/tai-lieu (525 file CT26-041 = 202 KB). Chưa tạo bảng => null
      neuCoBang(() => doc(`SELECT (SELECT thu_muc_ct FROM cong_trinh_tai_lieu WHERE ma_ct = $1 AND duong_dan = '' LIMIT 1) AS thu_muc_ct,
                                          (SELECT drive_id FROM cong_trinh_tai_lieu WHERE ma_ct = $1 AND duong_dan = '' LIMIT 1) AS drive_id,
                                          (SELECT to_char(quet_luc, 'YYYY-MM-DD HH24:MI') FROM cong_trinh_tai_lieu WHERE ${TL_DIEU_KIEN} ORDER BY duong_dan LIMIT 1) AS quet,
                                          count(*)::int AS so_dong,
                                          ${TL_NHOM.map(([, re], i) => `count(*) FILTER (WHERE NOT la_thu_muc AND NOT ${TL_RAC} AND duong_dan ~* '${re.replace(/'/g, "''")}')::int AS n${i}`).join(',\n                                          ')}
                                     FROM cong_trinh_tai_lieu WHERE ${TL_DIEU_KIEN}`, [ma])),
    ]);
    const d = dau.rows[0] ?? {};
    if (!d.so_hex) { res.status(404).json({ error: `Không có hạng mục nào của ${ma} trong bảng sản xuất` }); return; }
    // KHNK: dòng của mã trong sheet năm
    const ks = khnk.rows[0];
    let khnkDong: { nhan: string; v: number }[] = [];
    let khnkBot: string | null = null;
    let coDongKhnk = false;
    if (ks) {
      const td = (typeof ks.tieu_de === 'string' ? JSON.parse(ks.tieu_de) : ks.tieu_de) as { nhan: string; an: boolean; kieu: string }[];
      // Dòng GHI CHÚ "BỎ" (tool nạp kèm cờ bo từ 04/12/2026 để app cộng đúng dòng TỔNG của file) không phải dòng KHNK của mã
      const dong = ((typeof ks.dong === 'string' ? JSON.parse(ks.dong) : ks.dong) as { o: unknown[]; bo?: boolean }[]).filter(x => !x.bo);
      const iMa = td.findIndex(t => String(t.nhan).trim().toUpperCase() === 'MÃ CT');
      const iBot = td.findIndex(t => String(t.nhan).trim().toUpperCase() === 'BOT DỰ ÁN');
      const row = iMa >= 0 ? dong.find(x => String(x.o[iMa] ?? '').trim().toUpperCase() === ma) : undefined;
      coDongKhnk = !!row;
      if (row) {
        khnkBot = iBot >= 0 && typeof row.o[iBot] === 'string' ? String(row.o[iBot]).slice(0, 10) : null;
        khnkDong = td.map((t, i) => ({ t, i }))
          .filter(({ t }) => !t.an && t.kieu === 'so' && /^(KHNK\s*T\s*\d{1,2}|\d{2}-\d{2})$/i.test(String(t.nhan).trim()))
          .map(({ t, i }) => ({ nhan: String(t.nhan).trim(), v: so(row.o[i]) }));
      }
    }
    const k = kho.rows[0] ?? {};
    const prTom = (prTomR.rows[0] ?? {}) as { so?: unknown; mo?: unknown; ma?: unknown };
    for (const f of ['mo', 'ma'] as const) if (typeof prTom[f] === 'string') prTom[f] = JSON.parse(prTom[f] as string);
    prTom.mo ??= []; prTom.ma ??= [];
    const nkg = (typeof k.nhap_khong_gia === 'string' ? JSON.parse(k.nhap_khong_gia) : k.nhap_khong_gia ?? {}) as { so?: unknown; hex?: unknown; uoc?: unknown };
    // 3. Ảnh vật liệu (bảng ban_vt_anh — ảnh mẫu sheet 03_MATERIALS các công trình, nạp bằng nap_anh_vat_tu.py):
    // theo mã SAP của dòng PR / tồn kho vật tư; ưu tiên ảnh của chính công trình, đã duyệt, chắc chắn, mới nhất. Tối đa 6 ảnh / mã.
    // Theo code vật liệu: chỉ ảnh của chính công trình (code VL là mã nội bộ từng công trình). Chưa có bảng => {}.
    const anhTheoMa: Record<string, unknown[]> = {}, anhTheoCode: Record<string, unknown[]> = {};
    try {
      const dsMa = [...new Set([...(prTom.ma as unknown[]), ...tonVt.rows.map(x => x.ma_vat_tu)]
        .filter(x => x != null && String(x).trim() !== '').map(x => String(x).trim()))];
      const an = await doc(`
        SELECT id::text AS id, ma_vat_tu, cong_trinh, code_vat_lieu, chac_chan, trang_thai, (UPPER(TRIM(cong_trinh)) = $1) AS cung_ct
          FROM ban_vt_anh
         WHERE trang_thai <> 'an' AND (ma_vat_tu = ANY($2::text[]) OR (UPPER(TRIM(cong_trinh)) = $1 AND COALESCE(TRIM(code_vat_lieu), '') <> ''))
         ORDER BY cung_ct DESC, (trang_thai = 'da_duyet') DESC, chac_chan DESC, created_at DESC, id DESC`, [ma, dsMa]);
      for (const a of an.rows) {
        const anh = { id: Number(a.id), chacChan: !!a.chac_chan, trangThai: a.trang_thai === 'da_duyet' ? 'da_duyet' : 'tu_dong',
          congTrinh: a.cong_trinh ?? null, codeVatLieu: a.code_vat_lieu ?? null, congKhai: false };
        if (a.ma_vat_tu && dsMa.includes(a.ma_vat_tu)) { const l = (anhTheoMa[a.ma_vat_tu] ??= []); if (l.length < 6) l.push(anh); }
        if (a.cung_ct && a.code_vat_lieu) {
          const c = String(a.code_vat_lieu).trim().toUpperCase(); const l = (anhTheoCode[c] ??= []); if (l.length < 6 && !l.some(z => (z as { id: number }).id === anh.id)) l.push(anh);
        }
      }
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code !== '42P01' && code !== '42703') throw e;
    }
    // Tài liệu thư mục dự án trên Drive (bảng cong_trinh_tai_lieu — tool quet_tai_lieu_ct.py). Chưa tạo bảng => null.
    // Có bảng mà chưa quét công trình này => vẫn là object (như trước: files rỗng), soFile toàn 0
    let taiLieu: { thuMuc: string | null; driveId: string | null; quetLuc: string | null; soFile: Record<string, number> } | null = null;
    const tlx = tl?.rows[0];
    if (tlx) {
      taiLieu = { thuMuc: tlx.thu_muc_ct ?? null, driveId: tlx.drive_id ?? null, quetLuc: tlx.quet ?? null,
        soFile: Object.fromEntries(TL_NHOM.map(([k], i) => [k, so(tlx[`n${i}`])])) };
    }
    const payload = {
      ma,
      thongTin: {
        ten: d.ten, khachHang: d.khach_hang, khuVuc: d.khu_vuc, nhomCt: d.nhom_ct, tinhTrangDuAn: d.tinh_trang_du_an,
        botDuAn: d.bot_du_an, botDuAnKhnk: khnkBot, nhanTuPm: d.nhan_tu_pm, nhanTuPmCuoi: d.nhan_tu_pm_cuoi,
        soHex: d.so_hex, giaTri: so(d.gia_tri), daNhapHm: so(d.da_nhap_hm), tinhPhieu: so(d.tinh_phieu),
        pm: nguoi.rows.filter(x => x.vai === 'pm').map(x => ({ ten: x.ten, n: x.n })),
        pc: nguoi.rows.filter(x => x.vai === 'pc').map(x => ({ ten: x.ten, n: x.n })),
        ipo: ipo.rows.map(x => ({ ipo: x.ipo, soHex: x.so_hex, giaTri: so(x.gia_tri) })),
        kho: { nhap: so(k.nhap), xuat: so(k.xuat), ton: so(k.ton), ngayTon: k.ngay_ton ?? null, xuatKhongGia: so(k.xuat_khong_gia),
          nhapKhongGia: { so: so(nkg.so), hex: Array.isArray(nkg.hex) ? nkg.hex.map(String) : [], uoc: so(nkg.uoc) } },
      },
      masterplan: {
        khsx: khsx.rows.map(x => ({ loai: x.loai, nam: x.nam, thang: x.thang, tuan: x.tuan, soHex: x.so_hex, giaTri: so(x.gia_tri) })),
        khsxDong: khsxDong.rows.map(x => ({ ...x, gia_tri: so(x.gia_tri) })),
        nhapTheoThang: nhapThang.rows.map(x => ({ thang: x.thang, giaTri: so(x.gia_tri), soHex: x.so_hex })),
        khnk: khnkDong,
        // công trình có dòng trong sheet KHNK đang nạp không (không có => mọi tháng đều không có KHNK)
        coDongKhnk, sheetKhnk: ks?.sheet ?? null,
        tkbv: tkbv.rows.map(x => ({ tt: x.tt, soHex: x.so_hex, tu: x.tu, den: x.den })),
      },
      bopBomBot: {
        bop: bop.rows.map(x => ({ bop: x.bop, soHex: x.so_hex, giaTri: so(x.gia_tri), conLai: so(x.con_lai) })),
        bom: { vatLieu: so(bopM2.rows[0]?.vat_lieu), hex: so(bopM2.rows[0]?.hex), napLuc: bopM2.rows[0]?.nap_luc ?? null },
        bot: { canGiaoTu: botTh.rows[0]?.tu ?? null, canGiaoDen: botTh.rows[0]?.den ?? null, soHex: so(botTh.rows[0]?.so_hex), conLai: so(botTh.rows[0]?.con_lai) },
        botCongDoan: botCd.rows.map(x => ({ congDoan: x.cong_doan, soHex: x.so_hex, tu: x.tu, den: x.den })),
      },
      vatLieu: {
        coGia,
        pr: pr.rows.map(x => ({ tt: x.tt, soDong: x.so_dong, soPr: x.so_pr, coGia: x.co_gia, thanhTien: coGia ? so(x.thanh_tien) : null })),
        prTong: pr.rows.reduce((s, x) => s + Number(x.so_dong || 0), 0),
        // số dòng PR route /pr trả (tối đa 500) + dòng còn lại > 0 gộp theo trạng thái / ngày dự kiến về (tính "PR quá ngày về")
        prSoTai: so(prTom.so), prMo: prTom.mo as { tt: string | null; ngay: string | null; n: number }[],
        tonKhoVt: tonVt.rows.map(x => ({ ...x, gia_tri: coGia ? so(x.gia_tri) : null })),
        anhTheoMa, anhTheoCode,
        danhMuc: danhMucVl,
      },
      ruiRo: { nvl: nvl.rows, vuongMac: vm.rows },
      taiLieu,
      hangMuc: hm.rows,
      bienBanHop: bienBan,
    };
    hsCache.set(khoa, { vkey, luc: Date.now(), payload });
    if (hsCache.size > 30) hsCache.delete(hsCache.keys().next().value as string);
    res.json(payload);
  } catch (e) {
    console.error('[ho-so-cong-trinh]', e);
    res.status(500).json({ error: 'Không đọc được hồ sơ công trình' });
  }
});
