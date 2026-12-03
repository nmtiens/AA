import { createHash } from 'node:crypto';
import { createCache, cachedByVersions } from '../server/cache.js';
import { userHasPermission } from '../server/permissions.js';
import { sqlHeSoGia, sqlVatTuQuyDoi } from '../server/heSoGiaVatTu.js';
import {
  LoiThamSo, chayVt, dangKyVt, docThamSoMa, loaiMa, luiThang, sqlKhoaMa, sqlMaNhom, type PhienBanVt,
} from '../server/vatTuChung.js';
import {
  BANG_GOP_TIEU_HAO, BANG_TIEU_HAO, KHOA_TRONG, chayTungDot, congThang, docTenNhom, laThieuBangHoacCot, sqlTrangThai, type Chay,
} from './vatTu.js';
import { QUYEN_SUA, gomAnhTheoMa, tenNcc, type AnhVatTu } from './banVatTu.js';

// ============================================================================
// VẬT TƯ · VIEW 1 — Danh mục vật tư: mọi mã từng đi mua (KHÔNG nói tồn — tồn ở view 4). Bản mẫu docs/mau-vat-tu.
//   GET /api/vat-tu/danh-muc/tong         mọi mã từng mua (mảng nén), tên chưa có mã SAP, mã mới yêu cầu, số dòng theo tháng
//   GET /api/vat-tu/danh-muc/anh          ảnh đại diện từng mã + quyền duyệt ảnh (KHÔNG cache: duyệt / ẩn là thấy ngay)
//   GET /api/vat-tu/danh-muc/thuoc-tinh   thuộc tính mọi mã có trong master (cho file Excel)
//   GET /api/vat-tu/danh-muc/ho-so?ma=    hồ sơ 1 mã: ảnh, lịch sử giá, NCC, công trình, thuộc tính
//
// "Từng mua" = dòng vat_tu không HỦY (trang_thai_sap) đã nhận hàng, hoặc có PO không hủy / tạm ngưng (sqlTrangThai). Dòng của mã xếp theo (ngày PR, số PR, dòng
// PR); tên / nhóm / ĐVT / NCC lấy dòng mua CUỐI. Tiền = đơn giá (đã chia hệ số bê tông 117) × SL đặt; dòng Đóng × SL đã nhận.
// Cả danh mục (~7.800 mã) gửi 1 lần dạng mảng nén: mọi thẻ, hình, nút lọc nhanh, ô tìm của trang tính trên cùng tập đó
// nên bấm lọc không phải gọi lại DB.
// Không có quyền giá: bỏ tiền, đơn giá, NCC, các cờ so giá và thứ tự theo tiền.
// ============================================================================

// ---------------------------------------------------------------------------
// CỜ CỦA MÃ (khớp frontend/components/VatTu/DanhMuc/xuLy.ts)
// ---------------------------------------------------------------------------
export const CO = {
  /** Không có trong ZMM60 (bảng vt_master — 27/11/2026, chỉ xét mã thuộc dải đầu số có trong ZMM60; trước là "không có trong ban_vt_master" = chỉ mã đang tồn, đo sai) */
  chuaMaster: 1, thieuChungLoai: 2, thieuQuyCach: 4, thieuMau: 8,
  /** Có từ 2 PO có giá trong 12 tháng, cùng ĐVT, loại Vật tư, khác nhóm 110 */
  soDuoc: 32,
  /** Giá cao ÷ thấp trên 1,2 tới 3 lần */
  lech: 64,
  /** Giá cao ÷ thấp trên 3 lần: không tính vào hình */
  lechLon: 128,
  trungTen: 256,
  /** Đã xuất kho trước lần mua đầu */
  xuatTruoc: 512,
  /** Giá lệch trung vị hoặc cao ÷ thấp > 10 lần */
  nghiGia: 1024,
  /** Giá gần nhất lệch bình quân master > 10 lần */
  nghiMaster: 2048,
  /** Đặt rồi đóng, chưa nhận */
  dongChuaNhan: 4096,
  /** Chưa có thuộc tính MP (không có dòng ban_vt_master) — chủng loại / quy cách / màu không xét được */
  chuaMp: 8192,
} as const;
/** Cờ lộ thông tin giá — bỏ khi không có quyền giá */
export const CO_GIA = CO.soDuoc | CO.lech | CO.lechLon | CO.nghiGia | CO.nghiMaster;
/** Nhóm kính mua theo tấm: giá đổi theo kích thước nên không so giá */
export const NHOM_KINH = '110';

export const gonChu = (s: unknown): string => String(s ?? '').replace(/\s+/g, ' ').trim();
/** Tên đã bỏ dấu, hoa thường, gạch nối: hai mã cùng khoá (cùng loại) = trùng tên */
export const khoaTen = (s: unknown): string =>
  gonChu(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐÐð]/g, 'd').toLowerCase().replace(/[^a-z0-9.,+*/]+/g, ' ').trim();

/** 1 mã từng mua (kết quả SQL_THEO_MA, đã đổi kiểu) */
export interface MaMua {
  ma: string; ten: string; nhom: string; dvt: string | null; po: number; dong: number; sl: number;
  /** SL mua có giá trong 12 tháng · tiền các dòng đó (triệu): trả thêm so với giá thấp = tien12 − gl12 × sl12 / 1e6 */
  sl12: number; tien12: number;
  /** triệu */
  tien: number;
  d0: string; d1: string; soNcc: number; ncc: string;
  /** giá gần nhất / thấp / cao (đồng), 0 = chưa có giá; trungVi = phần tử giữa; soGia = số dòng có giá */
  gN: number; gl: number; gh: number; trungVi: number; soGia: number;
  /** 12 tháng gần nhất: số PO có giá, số ĐVT, giá thấp / cao */
  po12: number; dvt12: number; gl12: number; gh12: number;
  soCt: number; daNhan: number; moiDongDong: boolean; moDong: number;
}
/** Thuộc tính MP của mã (ban_vt_master) */
export interface MasterMa { dvt: string | null; gbq: number | null; coChungLoai: boolean; coQuyCach: boolean; coMau: boolean }
/** 1 mã ZMM60 (vt_master): tên / ĐVT / nhóm / giá bình quân (đồng / 1 đvt) / có màu */
export interface ZmmMa { ten: string | null; dvt: string | null; nhom: string | null; gbq: number | null; coMau: boolean }

/**
 * Cờ của 1 mã (trừ trùng tên, xét trên cả danh mục). z = dòng ZMM60 (vt_master), m = thuộc tính MP (ban_vt_master).
 * coZmm = false: chưa có bảng vt_master => "chưa có master" theo ban_vt_master như trước.
 * tienTo = tập 3 chữ số đầu có trong vt_master (27/11: chỉ 100 / 800 / 900): ZMM60 chỉ chép các dải đó, mã ngoài dải (CCDC 400, 500…)
 * không có trong ZMM60 là chuyện thường => không gắn cờ. Không truyền = xét mọi mã.
 */
export const tinhCo = (x: MaMua, m: MasterMa | undefined, xuatTruoc: boolean, z?: ZmmMa, coZmm = false, tienTo?: ReadonlySet<string>): number => {
  let f = 0;
  if (coZmm ? !z && (!tienTo || tienTo.has(x.ma.slice(0, 3))) : !m) f |= CO.chuaMaster;
  if (!m) f |= CO.chuaMp;
  else f |= (m.coChungLoai ? 0 : CO.thieuChungLoai) | (m.coQuyCach ? 0 : CO.thieuQuyCach) | (m.coMau || z?.coMau ? 0 : CO.thieuMau);
  if (xuatTruoc) f |= CO.xuatTruoc;
  if (loaiMa(x.nhom) === 'vt' && x.nhom !== NHOM_KINH) {
    if (x.po12 >= 2 && x.dvt12 === 1 && x.gl12 > 0) {
      const k = x.gh12 / x.gl12;
      f |= CO.soDuoc | (k > 3 ? CO.lechLon : k > 1.2 ? CO.lech : 0);
    }
    const lechTrungVi = x.soGia >= 3 && (x.gh > x.trungVi * 10 || x.gl < x.trungVi / 10);
    if (lechTrungVi || (x.soGia >= 2 && x.gl > 0 && x.gh / x.gl > 10)) f |= CO.nghiGia;
    const gm = z && z.gbq !== null && z.gbq > 0 ? z : m;
    if (gm && gm.gbq !== null && gm.gbq > 0 && x.gN > 0 && gm.dvt === x.dvt && (x.gN / gm.gbq > 10 || x.gN / gm.gbq < 0.1)) f |= CO.nghiMaster;
  }
  if (!(x.daNhan > 0) && x.moiDongDong) f |= CO.dongChuaNhan;
  return f;
};

/**
 * Tháng đầu tiên dữ liệu mua ĐỦ: từ tháng đó, 3 tháng liền có ít nhất 30% số dòng của tháng trung vị (12 tháng đủ gần nhất).
 * Trước đó chỉ lác đác nên không nói được mã nào mới. null khi chưa đủ dữ liệu.
 */
export const thangDuMua = (theoThang: Record<string, number>, thangNay: string): string | null => {
  const ds = Object.keys(theoThang).filter(t => /^\d{4}-\d{2}$/.test(t) && t < thangNay).sort();
  if (!ds.length) return null;
  const gan = ds.slice(-12).map(t => theoThang[t]).sort((a, b) => a - b);
  const nguong = gan[gan.length >> 1] * 0.3;
  return ds.find(t => [0, 1, 2].every(k => {
    const u = congThang(t, k);
    return u >= thangNay || (theoThang[u] ?? 0) >= nguong;
  })) ?? null;
};

// ---------------------------------------------------------------------------
// SQL
// ---------------------------------------------------------------------------
/**
 * Dòng không HỦY. ma NULL = dòng chưa có mã SAP; tt = trạng thái chung (sqlTrangThai, chỉ dùng để biết PO hủy / tạm ngưng —
 * nhánh đó không phụ thuộc ngày nên CURRENT_DATE theo giờ DB không làm lệch). PO hủy / tạm ngưng mà SAP còn Mở: chỉ tính
 * phần đã nhận (q = SL nhận), chưa nhận gì thì không phải lần mua. CCLD vẫn là mua thật.
 * q = SL tính tiền; mua = đã nhận hoặc có PO còn hiệu lực.
 * Nguồn = vat_tu đã quy đổi SL sấy gỗ dm³ -> m³ (sqlVatTuQuyDoi; g = đơn giá đã chia hệ số bê tông) => q × g đúng tiền.
 */
const DUNG = "s.tt IN ('tamDung', 'huy')";
const SQL_DONG = `
  SELECT v.id, CASE WHEN v.ma_vat_tu_sap IS NULL THEN NULL ELSE (v.ma_vat_tu_sap::bigint)::text END AS ma,
         v.ten_vat_tu AS ten, ${sqlMaNhom('v.nhom_vt')} AS nhom, btrim(v.dvt) AS dvt, v.trang_thai_sap AS ts, v.so_pr, v.pr_line,
         v.so_po, COALESCE(v.nha_cung_cap, '') AS ncc, upper(v.trackingno) AS ct, v.ten_cong_trinh AS ten_ct, v.ngay_pr,
         v.don_gia / ${sqlHeSoGia()} AS g, v.so_luong_da_nhan_sap AS nhan, s.tt,
         CASE WHEN v.trang_thai_sap = 'Đóng' OR ${DUNG} THEN COALESCE(v.so_luong_da_nhan_sap, 0) ELSE COALESCE(v.so_luong_yeu_cau, 0) END AS q,
         (COALESCE(v.so_luong_da_nhan_sap, 0) > 0 OR (v.so_po IS NOT NULL AND NOT ${DUNG})) AS mua
  FROM ${sqlVatTuQuyDoi('v')} CROSS JOIN LATERAL (SELECT ${sqlTrangThai('CURRENT_DATE')} AS tt) s
  WHERE v.trang_thai_sap IS DISTINCT FROM 'Hủy'`;
/**
 * Như SQL_DONG nhưng tính trạng thái 1 lần / dòng (OFFSET 0 chặn Postgres kéo LATERAL lên: không chặn thì biểu thức
 * sqlTrangThai — chục regex — chép vào cả tt, q, mua và tính 3 lần). Dùng khi lấy MỌI dòng (CTE MATERIALIZED):
 * 28 nghìn dòng 470 ms -> 150 ms (đo 01/12/2026). Câu chỉ lọc 1 phần dòng (gộp tháng, không mã) để SQL_DONG: OR ngắn mạch nên
 * phần lớn dòng không phải tính trạng thái.
 */
const SQL_DONG_RAO = SQL_DONG.replace(' AS tt) s', ' AS tt OFFSET 0) s');
const CUOI = 'ORDER BY d.ngay_pr DESC NULLS LAST, d.so_pr DESC NULLS LAST, d.pr_line DESC NULLS LAST, d.id DESC';
const mangCuoi = (cot: string, dk: string) => `(array_agg(${cot} ${CUOI}) FILTER (WHERE ${dk}))[1]`;
/** Khoá PO để đếm: các dòng đã nhận mà không ghi PO gộp thành 1 lần mua */
const PO = 'COALESCE(d.so_po::bigint, 0)';
/** PR còn mở: SAP Mở, trừ dòng hủy / tạm ngưng (PO hủy mà SAP còn Mở không phải "mã mới yêu cầu, chưa có PO" hay "PR đang mở") */
const MO = "d.ts = 'Mở' AND d.tt NOT IN ('tamDung', 'huy')";

/** Mọi mã SAP đã mua; mã chưa từng mua mà có PR mở cũng trả (dong = 0). $1 = mốc 12 tháng */
const SQL_THEO_MA_WITH = `
  WITH d AS MATERIALIZED (${SQL_DONG_RAO}),
  ct AS (
    SELECT d.ma, COUNT(DISTINCT x.m[1])::int AS so
    FROM d CROSS JOIN LATERAL regexp_matches(d.ct, '[A-Z]{2}[0-9]{2}-[0-9]{2,3}', 'g') AS x(m)
    WHERE d.ma IS NOT NULL AND d.mua GROUP BY d.ma
  ), g AS (
    SELECT d.ma, COALESCE(${mangCuoi('d.ten', 'd.mua')}, ${mangCuoi('d.ten', "d.ts = 'Mở'")}) AS ten,
           COALESCE(${mangCuoi('d.nhom', 'd.mua')}, ${mangCuoi('d.nhom', "d.ts = 'Mở'")}) AS nhom, ${mangCuoi('d.dvt', 'd.mua')} AS dvt,
           COUNT(DISTINCT ${PO}) FILTER (WHERE d.mua)::int AS po, COUNT(*) FILTER (WHERE d.mua)::int AS dong,
           COALESCE(SUM(d.q) FILTER (WHERE d.mua), 0)::float8 AS sl,
           COALESCE(SUM(d.q) FILTER (WHERE d.mua AND d.g > 0 AND d.ngay_pr >= $1::date), 0)::float8 AS sl12,
           (COALESCE(SUM(d.q * COALESCE(d.g, 0)) FILTER (WHERE d.mua), 0) / 1e6)::float8 AS tien,
           (COALESCE(SUM(d.q * d.g) FILTER (WHERE d.mua AND d.g > 0 AND d.ngay_pr >= $1::date), 0) / 1e6)::float8 AS tien12,
           to_char(MIN(d.ngay_pr) FILTER (WHERE d.mua), 'YYYY-MM-DD') AS d0, to_char(MAX(d.ngay_pr) FILTER (WHERE d.mua), 'YYYY-MM-DD') AS d1,
           COUNT(DISTINCT d.ncc) FILTER (WHERE d.mua)::int AS so_ncc, ${mangCuoi('d.ncc', 'd.mua')} AS ncc,
           ${mangCuoi('d.g', 'd.mua AND d.g > 0')}::float8 AS gn,
           MIN(d.g) FILTER (WHERE d.mua AND d.g > 0)::float8 AS gl, MAX(d.g) FILTER (WHERE d.mua AND d.g > 0)::float8 AS gh,
           COUNT(*) FILTER (WHERE d.mua AND d.g > 0)::int AS so_gia,
           (array_agg(d.g ORDER BY d.g) FILTER (WHERE d.mua AND d.g > 0))[(COUNT(*) FILTER (WHERE d.mua AND d.g > 0))::int / 2 + 1]::float8 AS trung_vi,
           COUNT(DISTINCT ${PO}) FILTER (WHERE d.mua AND d.g > 0 AND d.ngay_pr >= $1::date)::int AS po12,
           COUNT(DISTINCT COALESCE(d.dvt, '')) FILTER (WHERE d.mua AND d.g > 0 AND d.ngay_pr >= $1::date)::int AS dvt12,
           MIN(d.g) FILTER (WHERE d.mua AND d.g > 0 AND d.ngay_pr >= $1::date)::float8 AS gl12,
           MAX(d.g) FILTER (WHERE d.mua AND d.g > 0 AND d.ngay_pr >= $1::date)::float8 AS gh12,
           COALESCE(SUM(d.nhan) FILTER (WHERE d.mua), 0)::float8 AS da_nhan,
           COALESCE(bool_and(COALESCE(d.ts, '') = 'Đóng') FILTER (WHERE d.mua), false) AS moi_dong,
           COUNT(*) FILTER (WHERE ${MO})::int AS mo_dong,
           to_char(MAX(d.ngay_pr) FILTER (WHERE ${MO}), 'YYYY-MM-DD') AS mo_cuoi, to_char(MIN(d.ngay_pr), 'YYYY-MM-DD') AS pr_dau
    FROM d WHERE d.ma IS NOT NULL GROUP BY d.ma
  )`;
const SQL_THEO_MA_CUOI = 'FROM g LEFT JOIN ct ON ct.ma = g.ma WHERE g.dong > 0 OR g.mo_dong > 0';
export const SQL_THEO_MA = `${SQL_THEO_MA_WITH}
  SELECT g.*, COALESCE(ct.so, 0) AS so_ct ${SQL_THEO_MA_CUOI}`;
/**
 * SQL_THEO_MA + cột xt = đã xuất kho TRƯỚC ngày mua đầu (chỉ khi có bảng gộp tiêu hao — pb.coGop). Bảng gốc ~640 nghìn dòng
 * nên xét theo tháng xuất đầu ở bảng gộp; tháng xuất đầu trùng tháng mua đầu mới tra ngày ở bảng gốc (chỉ mục ma_vat_tu; mã
 * lưu có thể có 6 số 0 đầu). Tính luôn trong câu chính thay vì kéo 18 nghìn dòng (mã, tháng đầu) về máy chủ rồi tra lần 2.
 * So tháng theo byte (COLLATE "C") như so chuỗi JS trước đây. CASE giữ thứ tự xét: chỉ ~400 mã (tháng trùng) mới tra bảng gốc.
 */
const sqlXt = (g: string) => `CASE WHEN NOT (${g}.dong > 0 AND ${g}.d0 IS NOT NULL AND xd.t <> '') THEN false
              WHEN xd.t COLLATE "C" < left(${g}.d0, 7) COLLATE "C" THEN true
              WHEN xd.t = left(${g}.d0, 7) THEN EXISTS (
                SELECT 1 FROM ${BANG_TIEU_HAO} x WHERE x.ma_vat_tu IN (${g}.ma, '000000' || ${g}.ma) AND x.ngay < ${g}.d0::date)
              ELSE false END AS xt`;
const sqlXd = (g: string) => `LEFT JOIN (SELECT k_ma, MIN(thang) AS t FROM ${BANG_GOP_TIEU_HAO} WHERE k_ma IS NOT NULL GROUP BY 1) xd ON xd.k_ma = ${g}.ma`;
const SQL_THEO_MA_XT = `${SQL_THEO_MA_WITH}
  SELECT g.*, COALESCE(ct.so, 0) AS so_ct,
         ${sqlXt('g')}
  ${SQL_THEO_MA_CUOI.replace('WHERE', `${sqlXd('g')}
  WHERE`)}`;

/**
 * Ba bảng phụ của danh mục trong 1 câu (1 lượt gọi DB thay 3), mỗi bảng 1 json_agg. d KHÔNG gộp sẵn (NOT MATERIALIZED):
 * mỗi phần tự lọc trên vat_tu nên OR của `mua` ngắn mạch, không tính trạng thái mọi dòng.
 *  km = dòng mua chưa có mã SAP, gom theo nhóm + tên + ĐVT (tên gộp tiếp bằng khoaTen; thứ tự nhóm, tên, ĐVT như GroupAggregate cũ)
 *  mt = số mã có mua theo tháng PR × nhóm (mẫu số của tỉ lệ mã mới)
 *  thang = số dòng mua theo tháng PR + ngày đầu + số dòng có mã mà không có giá
 */
const SQL_PHU = `
  WITH d AS NOT MATERIALIZED (${SQL_DONG})
  SELECT
    (SELECT json_agg(k ORDER BY k.nhom, k.ten, k.dvt) FROM (
       SELECT d.nhom, d.ten, d.dvt, COUNT(*)::int AS dong, array_agg(DISTINCT ${PO}::text) AS po,
              (SUM(d.q * COALESCE(d.g, 0)) / 1e6)::float8 AS tien, to_char(MAX(d.ngay_pr), 'YYYY-MM-DD') AS cuoi
       FROM d WHERE d.ma IS NULL AND d.mua GROUP BY 1, 2, 3) k) AS km,
    (SELECT json_agg(m) FROM (
       SELECT to_char(d.ngay_pr, 'YYYY-MM') AS thang, d.nhom, COUNT(DISTINCT d.ma)::int AS n
       FROM d WHERE d.mua AND d.ma IS NOT NULL AND d.ngay_pr IS NOT NULL GROUP BY 1, 2) m) AS mt,
    (SELECT json_agg(t) FROM (
       SELECT to_char(d.ngay_pr, 'YYYY-MM') AS thang, COUNT(*)::int AS n, to_char(MIN(d.ngay_pr), 'YYYY-MM-DD') AS dau,
              COUNT(*) FILTER (WHERE d.ma IS NOT NULL AND NOT COALESCE(d.g, 0) > 0)::int AS khong_gia
       FROM d WHERE d.mua GROUP BY 1) t) AS thang`;
/** Mã SAP có dòng vat_tu (không HỦY) = mọi mã danh mục có thể tra master / ZMM60 */
const SQL_MA_CO_DONG = `SELECT (v.ma_vat_tu_sap::bigint)::text FROM vat_tu v WHERE v.ma_vat_tu_sap IS NOT NULL AND v.trang_thai_sap IS DISTINCT FROM 'Hủy'`;

const coChu = (bt: string) => `(COALESCE(btrim(${bt}), '') NOT IN ('', '-'))`;
const suy = (k: string) => coChu(`m.suy_tu_ten->>'${k}'`);
const SQL_MASTER = `
  SELECT ${sqlKhoaMa('m.ma_vat_tu')} AS ma, m.dvt, m.gia_binh_quan::float8 AS gbq, m.price_unit::float8 AS pu,
         (${coChu('m.chung_loai')} OR ${suy('chung_loai')}) AS cl, (${coChu('m.quy_cach')} OR ${suy('quy_cach')}) AS qc,
         (${coChu('m.mau')} OR ${suy('mau')} OR ${suy('ma_mau')} OR (jsonb_typeof(m.thuoc_tinh) = 'object' AND EXISTS (
           SELECT 1 FROM jsonb_each_text(m.thuoc_tinh) e WHERE e.key ~ 'MÀU|HỌA TIẾT' AND ${coChu('e.value')}))) AS mau
  FROM ban_vt_master m WHERE ${sqlKhoaMa('m.ma_vat_tu')} IN (${SQL_MA_CO_DONG})`;
/** ZMM60 (bảng vt_master, ~29 nghìn mã): chỉ mã có dòng vat_tu (~8,8 nghìn) — mã khác không bao giờ được tra; cỡ + dải đầu số ở SQL_ZMM_TONG */
const SQL_ZMM = `
  SELECT ${sqlKhoaMa('z.ma_vat_tu')} AS ma, z.ten, btrim(z.dvt) AS dvt, NULLIF(btrim(z.nhom_sap), '') AS nhom,
         z.gia_binh_quan::float8 AS gbq, z.price_unit::float8 AS pu, ${coChu('z.mau')} AS mau
  FROM vt_master z WHERE ${sqlKhoaMa('z.ma_vat_tu')} IN (${SQL_MA_CO_DONG})`;
/** Số mã ZMM60 + 3 chữ số đầu có trong ZMM60 trên CẢ bảng (khoá NULL đếm là 'null' như khoá Map JS trước đây) */
const SQL_ZMM_TONG = `
  SELECT COUNT(DISTINCT k)::int AS n, array_agg(DISTINCT left(k, 3)) AS tien_to
  FROM (SELECT COALESCE(${sqlKhoaMa('z.ma_vat_tu')}, 'null') AS k FROM vt_master z) x`;

/** Đọc bảng có thể chưa tạo (thiếu bảng / cột => []) */
const docNeuCo = async (chay: Chay, sql: string, params: unknown[] = []): Promise<Array<Record<string, unknown>>> => {
  try {
    return (await chay(sql, params)).rows as Array<Record<string, unknown>>;
  } catch (e) {
    if (!laThieuBangHoacCot(e)) throw e;
    return [];
  }
};

// ---------------------------------------------------------------------------
// BẢNG TÓM TẮT DANH MỤC (01/12/2026, người dùng duyệt): vt_danh_muc_ma = kết quả SQL_THEO_MA (không cột xt) dựng sẵn,
// vt_danh_muc_meta (1 dòng) = SQL_PHU dựng sẵn + dấu phiên bản. Hai câu nặng nhất của danh-muc/tong (quét + gộp ~28 nghìn
// dòng vat_tu, chục regex trạng thái mỗi dòng) thành 1 câu đọc ~8,6 nghìn dòng có sẵn.
// - CHỈ phụ thuộc vat_tu + mốc 12 tháng ($1 của SQL_THEO_MA = luiThang(hôm nay giờ VN, 12)): trạng thái dòng chỉ dùng để biết
//   'tamDung' / 'huy' — 2 nhánh đứng TRƯỚC nhánh hạn giao trong sqlTrangThai nên không đổi theo ngày. Cột xt (xuất trước lần
//   mua đầu, phụ thuộc bảng tiêu hao) KHÔNG lưu: tính lúc đọc bằng đúng CASE của SQL_THEO_MA_XT (sqlXt / sqlXd) trên bảng tóm tắt.
// - DẤU PHIÊN BẢN (meta): moc = mốc 12 tháng lúc dựng, tv_vat_tu = table_versions 'vat_tu' lúc dựng (cùng giao dịch),
//   cong_thuc = md5 các câu dựng. Route chỉ đọc khi cả 3 khớp NGAY TRONG câu đọc (1 câu = 1 ảnh chụp: không lẫn meta mới với
//   dòng cũ); không khớp / chưa có bảng / lỗi => câu cũ (SQL_THEO_MA(_XT) + SQL_PHU) như trước. Kết quả giống hệt nên khoá cache giữ nguyên.
// - Câu dựng SQL_DUNG_TOM_TAT viết ở ĐÂY; backend/sql/2026-12-01_vt_danh_muc_ma_dung.sql + bản chép cạnh tool nạp vật tư
//   (13_MR_TIEN\04_NAP_APP\nap-du-lieu-web\dung_vt_danh_muc_ma.sql, vat_tu.py chạy trong CÙNG giao dịch nạp vat_tu) phải
//   y hệt — test/vtDanhMuc.test.ts so chuỗi. Sửa SQL_THEO_MA / SQL_PHU => cong_thuc đổi => bảng cũ tự bị bỏ qua tới khi chép lại.
// ---------------------------------------------------------------------------
export const BANG_TOM_TAT = 'vt_danh_muc_ma';
export const BANG_TOM_TAT_META = 'vt_danh_muc_meta';
/** Cột của bảng tóm tắt = cột ra của SQL_THEO_MA, đúng thứ tự */
export const COT_TOM_TAT = [
  'ma', 'ten', 'nhom', 'dvt', 'po', 'dong', 'sl', 'sl12', 'tien', 'tien12', 'd0', 'd1', 'so_ncc', 'ncc', 'gn', 'gl', 'gh', 'so_gia',
  'trung_vi', 'po12', 'dvt12', 'gl12', 'gh12', 'da_nhan', 'moi_dong', 'mo_dong', 'mo_cuoi', 'pr_dau', 'so_ct',
] as const;
/** Mốc 12 tháng tính trong DB lúc dựng = luiThang(vnDayKey(now), 12) (trừ 12 tháng giữ ngày, kẹp cuối tháng như luiThang) */
export const SQL_MOC_12 = `((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - interval '12 months')::date`;
/** Dấu công thức: đổi câu theo mã / câu phụ / cột => bảng dựng bằng câu cũ không được đọc nữa */
export const CONG_THUC_TOM_TAT = createHash('md5').update(`${SQL_THEO_MA}\n${SQL_PHU}\n${COT_TOM_TAT.join(',')}`).digest('hex').slice(0, 16);
/** Câu dựng lại TOÀN BỘ bảng tóm tắt (nhiều lệnh, không tham số) — chạy trong giao dịch, sau khi nạp vat_tu + table_versions */
export const SQL_DUNG_TOM_TAT = `-- Dựng lại bảng tóm tắt danh mục vật tư (sinh từ backend/src/routes/vtDanhMuc.ts SQL_DUNG_TOM_TAT — KHÔNG sửa tay)
DELETE FROM ${BANG_TOM_TAT};
INSERT INTO ${BANG_TOM_TAT} (${COT_TOM_TAT.join(', ')})
SELECT ${COT_TOM_TAT.join(', ')} FROM (${SQL_THEO_MA.replaceAll('$1::date', SQL_MOC_12)}) x;
INSERT INTO ${BANG_TOM_TAT_META} (id, moc, tv_vat_tu, cong_thuc, phu, so_ma, dung_luc)
SELECT 1, ${SQL_MOC_12}, (SELECT last_updated FROM table_versions WHERE table_name = 'vat_tu'), '${CONG_THUC_TOM_TAT}',
       (SELECT row_to_json(p) FROM (${SQL_PHU}) p), (SELECT COUNT(*)::int FROM ${BANG_TOM_TAT}), now()
ON CONFLICT (id) DO UPDATE SET moc = EXCLUDED.moc, tv_vat_tu = EXCLUDED.tv_vat_tu, cong_thuc = EXCLUDED.cong_thuc,
       phu = EXCLUDED.phu, so_ma = EXCLUDED.so_ma, dung_luc = EXCLUDED.dung_luc;
INSERT INTO table_versions (table_name, last_updated)
SELECT '${BANG_TOM_TAT}', v.last_updated FROM table_versions v WHERE v.table_name = 'vat_tu'
ON CONFLICT (table_name) DO UPDATE SET last_updated = EXCLUDED.last_updated;
`;
/**
 * Đọc bảng tóm tắt khi dấu khớp ($1 = mốc 12 tháng, $2 = dấu công thức): 0 dòng = không khớp => câu cũ. 1 câu (1 ảnh chụp)
 * trả cả meta lẫn dòng: dòng đầu mang thêm phu_tom_tat (json SQL_PHU); bảng rỗng vẫn có 1 dòng meta với ma NULL.
 * coXt = tính thêm cột xt như SQL_THEO_MA_XT. Dòng gửi thẳng (không json_agg: JSON lặp tên cột, nặng gấp đôi khi truyền).
 */
export const sqlDocTomTat = (coXt: boolean): string => `
  SELECT CASE WHEN r.n_tom_tat = 1 THEN m.phu END AS phu_tom_tat, r.*
  FROM ${BANG_TOM_TAT_META} m LEFT JOIN LATERAL (
    SELECT row_number() OVER () AS n_tom_tat, t.*${coXt ? `,
         ${sqlXt('t')}` : ''}
    FROM ${BANG_TOM_TAT} t${coXt ? `
    ${sqlXd('t')}` : ''}) r ON true
  WHERE m.id = 1 AND m.moc = $1::date AND m.cong_thuc = $2
    AND m.tv_vat_tu = (SELECT last_updated FROM table_versions WHERE table_name = 'vat_tu')`;
/** Bảng tóm tắt dùng được => { dòng theo mã, dòng phụ }; không khớp dấu / thiếu bảng / lỗi => null (đi câu cũ) */
const docTomTat = async (chay: Chay, moc: string, coXt: boolean): Promise<{ ma: Array<Record<string, unknown>>; phu: Record<string, unknown> } | null> => {
  try {
    const rows = (await chay(sqlDocTomTat(coXt), [moc, CONG_THUC_TOM_TAT])).rows as Array<Record<string, unknown>>;
    if (!rows.length) return null;
    const phu = (rows[0].phu_tom_tat ?? {}) as Record<string, unknown>;
    const ma = rows.filter(x => x.ma !== null && x.ma !== undefined);
    for (const x of ma) { delete x.phu_tom_tat; delete x.n_tom_tat; }
    return { ma, phu };
  } catch (e) {
    if (!laThieuBangHoacCot(e)) console.error('Bảng tóm tắt danh mục lỗi, đọc câu cũ:', e);
    return null;
  }
};

/** Ngày đầu tiên của dữ liệu xuất kho (chỉ quét tháng nhỏ nhất, chỉ mục thang) */
const SQL_XUAT_TU = `SELECT to_char(MIN(ngay), 'YYYY-MM-DD') AS d FROM ${BANG_TIEU_HAO} WHERE thang = (SELECT MIN(thang) FROM ${BANG_TIEU_HAO})`;
/**
 * Mã đã xuất kho TRƯỚC ngày mua đầu khi CHƯA có bảng gộp tiêu hao (có bảng gộp thì tính trong SQL_THEO_MA_XT): ngày xuất đầu
 * từng mã ở bảng gốc. mua = [mã, ngày mua đầu].
 */
const docXuatTruocBangGoc = async (chay: Chay, mua: Array<[string, string]>): Promise<Set<string>> => {
  const ma = new Set<string>();
  const dongDau = await docNeuCo(chay, `SELECT ${sqlKhoaMa('x.ma_vat_tu')} AS ma, to_char(MIN(x.ngay), 'YYYY-MM-DD') AS d FROM ${BANG_TIEU_HAO} x GROUP BY 1`);
  const dau = new Map(dongDau.map(x => [String(x.ma), x.d ? String(x.d) : '']));
  for (const [m, d0] of mua) {
    const d = dau.get(m);
    if (d && d < d0) ma.add(m);
  }
  return ma;
};

/**
 * Chạy các việc tối đa n cái cùng lúc, cửa sổ trượt: xong 1 câu là câu kế chạy ngay (chayTungDot chờ cả đợt nên câu nhẹ
 * phải đợi câu nặng cùng đợt). Thứ tự bắt đầu = thứ tự gọi.
 */
export const gioiHan = (n: number) => {
  let dang = 0;
  const cho: Array<() => void> = [];
  return async <T>(f: () => Promise<T>): Promise<T> => {
    if (dang < n) dang++;
    else await new Promise<void>(r => cho.push(r)); // chỗ được nhường lại, không tăng `dang`
    try {
      return await f();
    } finally {
      const tiep = cho.shift();
      if (tiep) tiep(); else dang--;
    }
  };
};

// ---------------------------------------------------------------------------
// KẾT QUẢ TỔNG (mảng nén)
// ---------------------------------------------------------------------------
/**
 * 1 mã: [mã, tên, chỉ số nhóm, chỉ số ĐVT, số PO, số dòng − số PO, SL, tiền (triệu), ngày mua đầu, ngày mua cuối − đầu, số NCC,
 * chỉ số NCC cuối, giá cuối, giá thấp (0 = giá cuối), giá cao (0 = giá cuối), số CT, cờ, số dòng PR mở, giá thấp 12 tháng,
 * giá cao 12 tháng, SL có giá 12 tháng, tiền các dòng có giá 12 tháng (triệu)]; bỏ số 0 cuối.
 * Ngày = số ngày từ `goc`. Không có quyền giá: tiền, NCC, giá = 0.
 */
export type DongNen = Array<string | number>;
export interface TongDanhMuc {
  capNhat: string | null; homNay: string; coGia: boolean;
  /** Ngày gốc của các số ngày = ngày PR đầu tiên có mua */
  goc: string;
  /** Tháng đầu dữ liệu mua đủ ('YYYY-MM') */
  du: string | null;
  /** Ngày đầu tiên của dữ liệu xuất kho */
  xuTu: string | null;
  khongGia: number;
  nhom: string[]; tenNhom: Record<string, string>; dvt: string[]; ncc: string[];
  r: DongNen[];
  /** Tên mua chưa có mã SAP: [nhóm, tên, ĐVT, số PO, tiền, ngày cuối, số dòng] */
  km: Array<[string, string, string | null, number, number, number, number]>;
  /** Mã mới yêu cầu, chưa có PO: [mã, tên, nhóm, ngày PR gần nhất, số dòng, ngày PR đầu] */
  yc: Array<[string, string, string, number, number, number]>;
  /** Số mã có mua theo tháng × nhóm: [tháng 'YYYY-MM', nhóm, số mã] */
  mt: Array<[string, string, number]>;
  /** Có bảng vt_master (ZMM60 đủ): cờ chuaMaster = không có trong ZMM60; false = theo ban_vt_master như cũ */
  coZmm: boolean;
  /** Số mã ZMM60 trong vt_master */
  soZmm: number;
  /** 3 chữ số đầu của các mã có trong ZMM60: chỉ mã thuộc các dải này mới xét "không có trong ZMM60" */
  tzm: string[];
}

const soNgay = (s: string | null, goc: string): number => (s ? Math.round((Date.parse(s) - Date.parse(goc)) / 86_400_000) : 0);
const lam = (v: number, le: number) => Number(v.toFixed(le));
const lamGia = (v: number) => (v >= 100 ? Math.round(v) : lam(v, 2));
const n0 = (v: unknown): number => {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
};
const chu = (v: unknown): string | null => (v === null || v === undefined ? null : String(v));

const docMa = (r: Record<string, unknown>): MaMua => ({
  ma: String(r.ma), ten: gonChu(r.ten), nhom: String(r.nhom ?? KHOA_TRONG), dvt: chu(r.dvt), po: n0(r.po), dong: n0(r.dong), sl: n0(r.sl), sl12: n0(r.sl12), tien12: n0(r.tien12),
  tien: n0(r.tien), d0: chu(r.d0) ?? '', d1: chu(r.d1) ?? '', soNcc: n0(r.so_ncc), ncc: gonChu(tenNcc(r.ncc)), gN: n0(r.gn), gl: n0(r.gl), gh: n0(r.gh),
  trungVi: n0(r.trung_vi), soGia: n0(r.so_gia), po12: n0(r.po12), dvt12: n0(r.dvt12), gl12: n0(r.gl12), gh12: n0(r.gh12),
  soCt: n0(r.so_ct), daNhan: n0(r.da_nhan), moiDongDong: r.moi_dong === true, moDong: n0(r.mo_dong),
});

/** Đánh số chuỗi: hàm trả chỉ số trong ds, chưa có thì thêm cuối */
const danhSo = (ds: string[]) => {
  const i = new Map<string, number>();
  return (v: string): number => {
    let k = i.get(v);
    if (k === undefined) { k = ds.length; i.set(v, k); ds.push(v); }
    return k;
  };
};

export const tinhTong = async (pb: PhienBanVt, homNay: string, chay: Chay = chayVt): Promise<TongDanhMuc> => {
  // Mọi câu độc lập nhau => bắn cùng lúc, tối đa 2 câu = số kết nối pool trên Vercel (câu thứ 3 sẽ chờ trong pg-pool với
  // bộ đếm connectionTimeoutMillis 15 s riêng); câu chính nặng nhất đi đầu.
  // Trước 01/12/2026: 6 câu chia 3 đợt + tên nhóm + 2 đợt xuất trước = 6 lượt nối đuôi, quét vat_tu 4 lần.
  let coXt = pb.coTieuHao && pb.coGop;
  const lan = gioiHan(2);
  const docTheoMa = async () => {
    const p = [luiThang(homNay, 12)];
    if (coXt) {
      try {
        return (await chay(SQL_THEO_MA_XT, p)).rows as Array<Record<string, unknown>>;
      } catch (e) {
        if (!laThieuBangHoacCot(e)) throw e;
        coXt = false; // bảng tiêu hao / bảng gộp thiếu cột: chỉ mất cờ xuất trước như trước, không làm rỗng cả danh mục
      }
    }
    return docNeuCo(chay, SQL_THEO_MA, p);
  };
  // Bảng tóm tắt (vt_danh_muc_ma) đi đầu; dấu không khớp => 2 câu cũ xếp hàng như các câu khác
  const tomTat = lan(() => docTomTat(chay, luiThang(homNay, 12), coXt));
  const [dongMa, [phu], dongMaster, dongZmm, [zmmTong], tenNhom, [dongTu]] = await Promise.all([
    tomTat.then(t => (t ? t.ma : lan(docTheoMa))),
    tomTat.then(t => (t ? [t.phu] : lan(() => docNeuCo(chay, SQL_PHU)))),
    lan(() => docNeuCo(chay, SQL_MASTER)),
    lan(() => docNeuCo(chay, SQL_ZMM)),
    lan(() => docNeuCo(chay, SQL_ZMM_TONG)),
    lan(() => docTenNhom(chay)),
    lan(async () => (pb.coTieuHao ? docNeuCo(chay, SQL_XUAT_TU) : [])),
  ]);
  const mang = (v: unknown) => (Array.isArray(v) ? v : []) as Array<Record<string, unknown>>;
  const dongKm = mang(phu?.km), dongThang = mang(phu?.thang), dongMt = mang(phu?.mt);
  const zmm = new Map<string, ZmmMa>();
  for (const x of dongZmm) {
    zmm.set(String(x.ma), {
      ten: gonChu(x.ten) || null, dvt: chu(x.dvt), nhom: chu(x.nhom),
      gbq: x.gbq === null || x.gbq === undefined ? null : n0(x.gbq) / (n0(x.pu) > 0 ? n0(x.pu) : 1), coMau: x.mau === true,
    });
  }
  const soZmm = n0(zmmTong?.n);
  const coZmm = soZmm > 0;
  const tienTo = new Set(mang(zmmTong?.tien_to).map(String));
  // Tên + nhóm SAP ưu tiên ZMM60 (danh mục chuẩn); ĐVT giữ theo dòng mua vì SL / giá của dòng mua tính theo ĐVT đó
  const theoZmm = <T extends { ma: unknown; ten: unknown; nhom: unknown }>(x: T): T => {
    const z = zmm.get(String(x.ma));
    return z ? { ...x, ten: z.ten || x.ten, nhom: z.nhom || x.nhom } : x;
  };
  const ds = dongMa.filter(x => n0(x.dong) > 0).map(docMa).map(theoZmm);
  const xuat = {
    ma: coXt ? new Set(dongMa.filter(x => x.xt === true).map(x => String(x.ma)))
      : pb.coTieuHao ? await docXuatTruocBangGoc(chay, ds.filter(x => x.d0).map(x => [x.ma, x.d0])) : new Set<string>(),
    tu: dongTu?.d ? String(dongTu.d) : null,
  };

  const thang: Record<string, number> = {};
  let goc = homNay, khongGia = 0;
  for (const x of dongThang) {
    khongGia += n0(x.khong_gia);
    if (!x.thang) continue;
    thang[String(x.thang)] = n0(x.n);
    if (String(x.dau) < goc) goc = String(x.dau);
  }
  const master = new Map<string, MasterMa>();
  for (const x of dongMaster) {
    const gbq = x.gbq === null || x.gbq === undefined ? null : n0(x.gbq) / (n0(x.pu) > 0 ? n0(x.pu) : 1);
    master.set(String(x.ma), { dvt: chu(x.dvt), gbq, coChungLoai: x.cl === true, coQuyCach: x.qc === true, coMau: x.mau === true });
  }
  const khoaTrung = (x: MaMua) => `${loaiMa(x.nhom)}|${khoaTen(x.ten)}`;
  const trung = new Map<string, number>();
  for (const x of ds) trung.set(khoaTrung(x), (trung.get(khoaTrung(x)) ?? 0) + 1);
  ds.sort((x, y) => y.tien - x.tien || (x.ma < y.ma ? -1 : 1));

  const nhom: string[] = [], dvt: string[] = [], ncc: string[] = [];
  const iNhom = danhSo(nhom), iDvt = danhSo(dvt), iNcc = danhSo(ncc);
  const r = ds.map((x): DongNen => {
    const f = tinhCo(x, master.get(x.ma), xuat.ma.has(x.ma), zmm.get(x.ma), coZmm, tienTo) | ((trung.get(khoaTrung(x)) ?? 0) > 1 ? CO.trungTen : 0);
    const d0 = soNgay(x.d0 || goc, goc);
    const s: DongNen = [
      x.ma, x.ten, iNhom(x.nhom), iDvt(x.dvt ?? ''), x.po, x.dong - x.po, lam(x.sl, x.sl < 1 ? 3 : x.sl < 100 ? 1 : 0),
      lam(x.tien, x.tien < 1 ? 2 : x.tien < 1000 ? 1 : 0), d0, soNgay(x.d1 || goc, goc) - d0, x.soNcc, iNcc(x.ncc),
      lamGia(x.gN), x.gl === x.gN ? 0 : lamGia(x.gl), x.gh === x.gN ? 0 : lamGia(x.gh), x.soCt, f, x.moDong,
      // SL 12 tháng giữ 3 số lẻ: trả thêm = tien12 − gl12 × sl12, làm tròn SL về số nguyên lệch tới 0,5 × giá (mã giá chục triệu lệch vài triệu)
      lamGia(x.gl12), lamGia(x.gh12), lam(x.sl12, 3), lam(x.tien12, 3),
    ];
    while (s[s.length - 1] === 0) s.pop();
    return s;
  });

  const gomKm = new Map<string, { nhom: string; ten: string; dvt: string | null; po: Set<string>; tien: number; cuoi: string; dong: number }>();
  for (const x of dongKm) {
    const k = `${x.nhom}|${khoaTen(x.ten)}|${x.dvt ?? ''}`;
    const y = gomKm.get(k) ?? { nhom: String(x.nhom), ten: gonChu(x.ten), dvt: chu(x.dvt), po: new Set<string>(), tien: 0, cuoi: '', dong: 0 };
    for (const p of x.po as string[]) y.po.add(p);
    y.tien += n0(x.tien);
    y.dong += n0(x.dong);
    if (x.cuoi && String(x.cuoi) > y.cuoi) y.cuoi = String(x.cuoi);
    gomKm.set(k, y);
  }
  return {
    capNhat: pb.capNhat.vat_tu, homNay, coGia: true, goc, du: thangDuMua(thang, homNay.slice(0, 7)), xuTu: xuat.tu, khongGia, nhom,
    tenNhom: Object.fromEntries(Object.entries(tenNhom).map(([k, v]) => [k, (v.startsWith(`${k} - `) ? v.slice(k.length + 3) : v).trim()])),
    dvt, ncc, r,
    km: [...gomKm.values()].sort((x, y) => y.tien - x.tien || (x.nhom + x.ten + x.dvt < y.nhom + y.ten + y.dvt ? -1 : 1))
      .map(y => [y.nhom, y.ten, y.dvt, y.po.size, lam(y.tien, 3), soNgay(y.cuoi || goc, goc), y.dong]),
    mt: dongMt.map((x): TongDanhMuc['mt'][number] => [String(x.thang), String(x.nhom ?? KHOA_TRONG), n0(x.n)])
      .sort((a, b) => (a[0] + a[1] < b[0] + b[1] ? -1 : 1)),
    coZmm, soZmm, tzm: [...tienTo].sort(),
    yc: dongMa.filter(x => n0(x.dong) === 0).map(x => theoZmm(x as Record<string, unknown> & { ma: unknown; ten: unknown; nhom: unknown }))
      .map((x): TongDanhMuc['yc'][number] => [
        String(x.ma), gonChu(x.ten).slice(0, 80), String(x.nhom ?? KHOA_TRONG), soNgay(chu(x.mo_cuoi) ?? goc, goc), n0(x.mo_dong), soNgay(chu(x.pr_dau) ?? goc, goc),
      ])
      .sort((x, y) => y[3] - x[3] || (x[0] < y[0] ? -1 : 1)),
  };
};

/** Bản không có quyền giá: bỏ tiền, giá, NCC, cờ so giá; xếp theo số lần mua rồi mã, đánh lại số nhóm / ĐVT (thứ tự không lộ tiền) */
export const catGia = (t: TongDanhMuc): TongDanhMuc => {
  const nhom = [...t.nhom].sort(), dvt = [...t.dvt].sort();
  const doiN = t.nhom.map(v => nhom.indexOf(v)), doiD = t.dvt.map(v => dvt.indexOf(v));
  const r = t.r.map((x): DongNen => {
    const s = x.slice();
    s[2] = doiN[n0(x[2])];
    s[3] = doiD[n0(x[3])];
    for (const i of [7, 10, 11, 12, 13, 14, 18, 19, 21]) if (s.length > i) s[i] = 0;
    if (s.length > 16) s[16] = n0(s[16]) & ~CO_GIA;
    while (s.length && s[s.length - 1] === 0) s.pop();
    return s;
  });
  r.sort((x, y) => n0(y[4]) - n0(x[4]) || (x[0] < y[0] ? -1 : 1));
  return {
    ...t, coGia: false, khongGia: 0, nhom, dvt, ncc: [], r,
    km: t.km.map((y): TongDanhMuc['km'][number] => [y[0], y[1], y[2], y[3], 0, y[5], y[6]]).sort((x, y) => y[6] - x[6] || (x[1] < y[1] ? -1 : 1)),
  };
};

const cacheTong = createCache<TongDanhMuc>(2);
/** Bản lưu chung trong DB (api_result_cache) cho máy chủ vừa mở; đổi số cuối khi đổi dạng / công thức kết quả */
const KHOA_CHUNG = 'vat-tu/danh-muc/tong/5'; // 5 = 02/12/2026 quy đổi SL sấy gỗ dm³
const khoaPb = (pb: PhienBanVt, homNay: string) =>
  `${pb.capNhat.vat_tu}|${pb.capNhat.ban_vt}|${pb.capNhat.vt_master}|${pb.capNhat.xuat_tieu_hao_vt}|${pb.capNhat.xuat_tieu_hao_vt_gop}|${pb.coTieuHao}|${pb.coGop}|${homNay}`;

dangKyVt('danh-muc/tong', [1], async ({ pb, homNay, coGia }) => {
  const khoa = khoaPb(pb, homNay);
  const day = () => cachedByVersions(cacheTong, 'du', [], () => tinhTong(pb, homNay), khoa, KHOA_CHUNG, false);
  return coGia ? day() : cachedByVersions(cacheTong, 'khong-gia', [], async () => catGia(await day()), khoa, '', false);
});

// ---------------------------------------------------------------------------
// ẢNH: ban_vt_anh, bỏ ảnh đã ẩn, thứ tự như Danh mục cũ (gomAnhTheoMa). Duyệt / ẩn: PUT /api/ban-vat-tu/anh/:id có sẵn
// ---------------------------------------------------------------------------
const SQL_ANH = `
  SELECT a.id, ${sqlKhoaMa('a.ma_vat_tu')} AS ma_vat_tu, a.chac_chan, a.trang_thai, a.cong_trinh, a.code_vat_lieu,
         to_char(a.created_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US') AS tao_luc
  FROM ban_vt_anh a WHERE a.trang_thai IN ('tu_dong', 'da_duyet')`;
/** Ảnh chắc đúng mã: người đã duyệt hoặc dòng sheet 03 chỉ có 1 mã */
export const anhChac = (a: Pick<AnhVatTu, 'chacChan' | 'trangThai'>): boolean => a.chacChan || a.trangThai === 'da_duyet';

dangKyVt('danh-muc/anh', [1], async ({ req }) => {
  const [rows, coSua] = await Promise.all([docNeuCo(chayVt, SQL_ANH), userHasPermission(req, QUYEN_SUA)]);
  // mã => [id ảnh đại diện, 1 = chắc đúng mã]
  const anh: Record<string, [number, 0 | 1]> = {};
  for (const [ma, ds] of gomAnhTheoMa(rows)) anh[ma] = [ds[0].id, anhChac(ds[0]) ? 1 : 0];
  return { coSua, anh };
});

// ---------------------------------------------------------------------------
// HỒ SƠ 1 MÃ
// ---------------------------------------------------------------------------
/** Lịch sử giá: mọi dòng có giá từ mốc 12 tháng, tối đa ngần này dòng gần nhất */
const SO_GIA_HO_SO = 400, SO_NCC_HO_SO = 6, SO_CT_HO_SO = 12;
export interface ThuocTinhMa { ten: string; gt: string | null; suy: boolean }
export interface HoSoMa {
  ma: string; coGia: boolean;
  /** Dòng mua có giá trong 12 tháng (tối đa 400 dòng gần nhất), cũ trước: [ngày PR, giá (đồng)]; null = không có quyền giá */
  gia: Array<[string, number]> | null;
  /** NCC theo tiền giảm dần (tối đa 6): [tên, số dòng, tiền triệu]; null = không có quyền giá */
  ncc: Array<[string, number, number]> | null;
  /** Công trình theo số dòng (tối đa 12): [mã CT, tên, số dòng] */
  ct: Array<[string, string | null, number]>;
  /** null = chưa có trong danh mục master */
  thuocTinh: ThuocTinhMa[] | null;
}
/** Mã công trình trong ô TrackingNo ('CT26-001, PO26-002' => 2 mã) */
export const maCongTrinh = (s: unknown): string[] => [...new Set(String(s ?? '').toUpperCase().match(/[A-Z]{2}\d{2}-\d{2,3}/g) ?? [])];

const co = (v: unknown): string | null => {
  const s = gonChu(v);
  return s && s !== '-' ? s : null;
};
const vat = (v: unknown) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {}) as Record<string, unknown>;
/** 5 thuộc tính của hồ sơ từ dòng master; ưu tiên master, thiếu thì lấy phần suy từ tên */
export const dungThuocTinh = (m: Record<string, unknown>): ThuocTinhMa[] => {
  const st = vat(m.suy_tu_ten), tt = vat(m.thuoc_tinh);
  const lay = (ten: string, cot: string): ThuocTinhMa => {
    const a = co(m[cot]);
    return a ? { ten, gt: a, suy: false } : { ten, gt: co(st[cot]), suy: co(st[cot]) !== null };
  };
  const mau = lay('Màu', 'mau');
  if (!mau.gt) {
    const khoa = Object.keys(tt).find(k => /MÀU|HỌA TIẾT/.test(k) && co(tt[k]));
    if (khoa) mau.gt = `mã ${co(tt[khoa])}`;
    else if (co(st.ma_mau)) { mau.gt = `mã ${co(st.ma_mau)}`; mau.suy = true; }
  }
  return [lay('Chủng loại', 'chung_loai'), lay('Quy cách', 'quy_cach'), mau, lay('Thương hiệu', 'thuong_hieu'), lay('Chất liệu', 'chat_lieu')];
};

/** Thuộc tính của file Excel: 5 thuộc tính hồ sơ + mã màu (MP16, thiếu thì suy từ tên) + xuất xứ, đúng cột file cũ */
const thuocTinhExcel = (m: Record<string, unknown>): ThuocTinhMa[] => {
  const tt = vat(m.thuoc_tinh), a = co(tt[Object.keys(tt).find(k => /^MP16(\s|$)/i.test(k.trim())) ?? '']), b = co(vat(m.suy_tu_ten).ma_mau);
  const ds = dungThuocTinh(m);
  ds.splice(3, 0, { ten: 'Mã màu', gt: a ?? b, suy: !a && !!b });
  return [...ds, { ten: 'Xuất xứ', gt: co(m.xuat_xu), suy: false }];
};
/** Thuộc tính mọi mã trong master: mã => [giá trị theo `ten`, …, bit i = giá trị i suy từ tên]; mã không có thuộc tính nào vẫn có dòng */
export interface ThuocTinhDanhMuc { ten: string[]; tt: Record<string, Array<string | number | null>> }
export const dungThuocTinhDanhMuc = (rows: Array<Record<string, unknown>>): ThuocTinhDanhMuc => {
  const tt: ThuocTinhDanhMuc['tt'] = {};
  for (const m of rows) {
    const ds = thuocTinhExcel(m);
    tt[String(m.ma)] = [...ds.map(x => x.gt), ds.reduce((t, x, i) => t | (x.suy ? 1 << i : 0), 0)];
  }
  return { ten: thuocTinhExcel({}).map(x => x.ten), tt };
};

/** Dòng mua của 1 mã (cũ trước) + dòng master => hồ sơ đủ; moc = ngày đầu của lịch sử giá ('' = mọi dòng) */
export const dungHoSo = (ma: string, rows: Array<Record<string, unknown>>, master: Record<string, unknown> | undefined, moc = ''): HoSoMa => {
  const ncc = new Map<string, [string, number, number]>(), ct = new Map<string, [string, string | null, number]>();
  for (const r of rows) {
    const ten = gonChu(tenNcc(r.ncc)) || 'Không ghi NCC', x = ncc.get(ten) ?? [ten, 0, 0];
    x[1]++;
    x[2] += n0(r.tien);
    ncc.set(ten, x);
    const ds = maCongTrinh(r.ct);
    for (const c of ds) {
      const y = ct.get(c) ?? [c, null, 0];
      y[2]++;
      // Tên CT chỉ chắc khi ô TrackingNo có đúng 1 mã; dòng mới hơn đè dòng cũ
      const tenCt = gonChu(r.ten_ct).replace(/[_\s-]+[A-Z]{2}\d{2}-\d{2,3}$/, '');
      if (ds.length === 1 && tenCt) y[1] = tenCt;
      ct.set(c, y);
    }
  }
  return {
    ma, coGia: true,
    gia: rows.filter(r => n0(r.g) > 0 && r.ngay && String(r.ngay) >= moc).slice(-SO_GIA_HO_SO).map(r => [String(r.ngay), lamGia(n0(r.g))]),
    ncc: [...ncc.values()].sort((a, b) => b[2] - a[2] || b[1] - a[1]).slice(0, SO_NCC_HO_SO).map(([t, n, v]) => [t, n, lam(v, 1)]),
    ct: [...ct.values()].sort((a, b) => b[2] - a[2] || (a[0] < b[0] ? -1 : 1)).slice(0, SO_CT_HO_SO),
    thuocTinh: master ? dungThuocTinh(master) : null,
  };
};
export const catGiaHoSo = (h: HoSoMa): HoSoMa => ({ ...h, coGia: false, gia: null, ncc: null });

const cacheHoSo = createCache<HoSoMa>(300);
const SQL_HO_SO = `
  SELECT to_char(d.ngay_pr, 'YYYY-MM-DD') AS ngay, d.g::float8 AS g, (d.q * COALESCE(d.g, 0) / 1e6)::float8 AS tien, d.ncc, d.ct, d.ten_ct
  FROM (${SQL_DONG} AND v.ma_vat_tu_sap = $1::double precision) d
  WHERE d.mua ORDER BY d.ngay_pr NULLS FIRST, d.so_pr, d.pr_line, d.id`;
const SQL_MASTER_1 = `
  SELECT chung_loai, quy_cach, mau, thuong_hieu, chat_lieu, thuoc_tinh, suy_tu_ten FROM ban_vt_master
  WHERE ma_vat_tu IN ($1, '000000' || $1) LIMIT 1`;

const cacheThuocTinh = createCache<ThuocTinhDanhMuc>(1);
const SQL_THUOC_TINH = `
  SELECT ${sqlKhoaMa('ma_vat_tu')} AS ma, chung_loai, quy_cach, mau, thuong_hieu, chat_lieu, xuat_xu, thuoc_tinh, suy_tu_ten FROM ban_vt_master`;
dangKyVt('danh-muc/thuoc-tinh', [1], async ({ pb }) =>
  cachedByVersions(cacheThuocTinh, 'du', [], async () => dungThuocTinhDanhMuc(await docNeuCo(chayVt, SQL_THUOC_TINH)), String(pb.capNhat.ban_vt), '', false));

dangKyVt('danh-muc/ho-so', [1], async ({ query, req, pb, coGia, homNay }) => {
  const ds = docThamSoMa(query.ma, 1);
  if (!ds || ds.length !== 1 || !/^[1-9]\d{0,14}$/.test(ds[0])) throw new LoiThamSo('Mã vật tư không hợp lệ');
  const ma = ds[0];
  const hoSo = await cachedByVersions(cacheHoSo, ma, [], async () => {
    const [rows, ms] = await chayTungDot([() => docNeuCo(chayVt, SQL_HO_SO, [ma]), () => docNeuCo(chayVt, SQL_MASTER_1, [ma])]);
    return dungHoSo(ma, rows, ms[0], luiThang(homNay, 12));
  }, `${pb.capNhat.vat_tu}|${pb.capNhat.ban_vt}|${homNay}`, '', false);
  const [anh, coSua] = await Promise.all([
    docNeuCo(chayVt, `${SQL_ANH} AND a.ma_vat_tu IN ($1, '000000' || $1)`, [ma]),
    userHasPermission(req, QUYEN_SUA),
  ]);
  return { ...(coGia ? hoSo : catGiaHoSo(hoSo)), anh: gomAnhTheoMa(anh).get(ma) ?? [], coSua };
});
