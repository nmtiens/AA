import { createCache, cachedByVersions, hashKey } from '../server/cache.js';
import { LoiThamSo, boMaNhom, chayVt, dangKyVt, sqlKhoaMa, sqlMaNhom } from '../server/vatTuChung.js';
import {
  BANG_GOP_TIEU_HAO, BANG_TIEU_HAO, DS_SQL, KHOA_TRONG, NHOM_BTP, chayTungDot, docTenNhom, laThang, sqlGopTieuHao, type Chay,
} from './vatTu.js';

// ============================================================================
// VẬT TƯ · VIEW 3 — Tiêu hao · XUẤT EXCEL theo nhóm / tất cả (01/12/2026, người dùng: "thêm nút export, nhiều options theo nhóm hoặc tất cả")
//   GET /api/vat-tu/v3/xuat/tong-hop?nhom=&tu=YYYY-MM&den=YYYY-MM&an=0|1
//       nhóm × tháng + theo mã × ĐVT (bảng gộp xuat_tieu_hao_vt_gop) + tên nhóm.
//   GET /api/vat-tu/v3/xuat/loai-sp?nhom=&tu=&den=&an=     (khoảng ≤ 3 tháng) loại SP × nhóm × mã × ĐVT từ BẢNG GỐC — bảng gộp chỉ giữ
//       MAX(phân loại) theo khoá không có phân loại nên sai ở trục loại SP. Frontend gọi từng khúc 3 tháng rồi cộng (sheet loại SP + loại chính của mã).
//   GET /api/vat-tu/v3/xuat/dem?nhom=&tu=&den=&an=        số dòng chi tiết từng tháng (bảng gộp: SUM(sd), cùng điều kiện với dòng gốc)
//   GET /api/vat-tu/v3/xuat/dong?nhom=&an=&thang=YYYY-MM&trang=n   chi tiết 1 THÁNG, trang n (CO_TRANG_XUAT dòng/trang, mảng nén + từ điển tên)
//       Trang theo tháng: câu chỉ đọc 1 tháng qua chỉ mục thang, sắp ≤ ~35 nghìn dòng — không quét cả bảng gốc (~650 nghìn dòng) mỗi trang.
// - Phạm vi: tiêu hao = −(261 + 262); hao hụt = −(Z14 + Z15). Mọi nhóm / mã như dữ liệu gốc (02/12/2026: bỏ ẩn 806, 4xx, mã 800,
//   mã đối tượng chi phí 9xx). an = 0 (mặc định): như trang, không tính BTP / TP xuất lại vào lệnh (tính trùng) — CÙNG biểu thức với
//   HIEN_GOP / HIEN_GOC của vtTieuHao.ts (test so chuỗi). an = 1: gồm cả BTP / TP.
// - Không quyền giá: câu SQL không chọn cột tiền nào (gia_tri / th_gt / hh_gt), kết quả trả null; quyền giá nằm trong khoá cache.
// - Tham số kiểm chặt (nhóm 3 số / '-' / BTP / TP, tháng 'YYYY-MM', khoảng ≤ SO_THANG_XUAT_TOI_DA) => LoiThamSo (400).
// - pb = băm phiên bản bảng: frontend so ở mọi trang, khác => dữ liệu vừa nạp lại trong lúc xuất.
// ============================================================================

export const SO_THANG_XUAT_TOI_DA = 24;
/** Chi tiết quá ngần này dòng => không cho xuất phần chi tiết (frontend), các sheet tổng hợp vẫn xuất */
export const CHI_TIET_TOI_DA = 150000;
/** Dòng mỗi trang chi tiết: đo 01/12/2026 trên DB thật ~110 byte/dòng có giá => 1 trang ~1,7 MB (< 3 MB, giới hạn Vercel 4,5 MB) */
export const CO_TRANG_XUAT = 15000;
const SO_NHOM_TOI_DA = 100;

const K_MVT = 'upper(btrim(x.mvt::text))';
const LA_TH = `${K_MVT} IN ('261','262')`;
/** Nhóm của 1 dòng gốc x (BTP / TP là nhóm riêng) — cùng biểu thức K_NHOM của vtTieuHao.ts */
export const K_NHOM_X = `(CASE WHEN btrim(x.nguon_nhom) IN ('BTP','TP') THEN btrim(x.nguon_nhom) ELSE ${sqlMaNhom('x.nhom_sap')} END)`;
const NHOM_BTP_SQL = DS_SQL(NHOM_BTP);
/** Dòng gộp b trong phạm vi trang (trừ BTP / TP) — bằng HIEN_GOP của vtTieuHao.ts */
export const HIEN_B = `(b.k_nhom NOT IN (${NHOM_BTP_SQL}))`;
/** Dòng gốc x trong phạm vi trang (trừ BTP / TP) — bằng HIEN_GOC của vtTieuHao.ts */
export const HIEN_X = `(${K_MVT} IN ('261','262','Z14','Z15') AND ${K_NHOM_X} NOT IN (${NHOM_BTP_SQL}))`;

type Dong = Record<string, unknown>;
const soHuu = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const lam = (v: unknown, le = 3): number => { const p = 10 ** le, n = Math.round(soHuu(v) * p) / p; return n === 0 ? 0 : n; };
const chu = (v: unknown): string => (v === null || v === undefined ? '' : String(v));
const chuHoacNull = (v: unknown): string | null => { const s = chu(v).trim(); return s ? s : null; };
const doc = async (chay: Chay, sql: string, params: unknown[] = []): Promise<Dong[]> => (await chay(sql, params)).rows as Dong[];

// ---------------------------------------------------------------------------
// THAM SỐ
// ---------------------------------------------------------------------------
export interface ThamSoXuat { nhom: string[]; an: boolean }
export interface ThamSoKhoang extends ThamSoXuat { tu: string; den: string }
export interface ThamSoTrang extends ThamSoXuat { thang: string; trang: number }

/** Số tháng của khoảng [tu, den] tính cả 2 đầu */
export const soThang = (tu: string, den: string): number =>
  (Number(den.slice(0, 4)) - Number(tu.slice(0, 4))) * 12 + Number(den.slice(5, 7)) - Number(tu.slice(5, 7)) + 1;

const docNhomAn = (q: Dong): ThamSoXuat => {
  const v = q.nhom === undefined ? '' : q.nhom;
  if (typeof v !== 'string' || v.length > 800) throw new LoiThamSo('Danh sách nhóm không hợp lệ');
  const nhom = [...new Set(v.split(',').map(x => x.trim().toUpperCase()).filter(Boolean))].sort();
  if (nhom.length > SO_NHOM_TOI_DA || nhom.some(n => n !== KHOA_TRONG && !NHOM_BTP.includes(n) && !/^\d{3}$/.test(n))) {
    throw new LoiThamSo('Danh sách nhóm không hợp lệ (mã nhóm SAP 3 số, cách dấu phẩy)');
  }
  const an = q.an === undefined || q.an === '' ? '0' : q.an;
  if (an !== '0' && an !== '1') throw new LoiThamSo('Tham số an chỉ nhận 0 hoặc 1');
  return { nhom, an: an === '1' };
};
export const docThamSoKhoang = (q: Dong, toiDa = SO_THANG_XUAT_TOI_DA): ThamSoKhoang => {
  const x = docNhomAn(q);
  const { tu, den } = q;
  if (!laThang(tu) || !laThang(den)) throw new LoiThamSo('Tháng phải có dạng YYYY-MM');
  if (tu > den) throw new LoiThamSo('Tháng "từ" sau tháng "đến"');
  if (soThang(tu, den) > toiDa) throw new LoiThamSo(`Khoảng tháng tối đa ${toiDa} tháng`);
  return { ...x, tu, den };
};
export const docThamSoTrang = (q: Dong): ThamSoTrang => {
  const x = docNhomAn(q);
  if (!laThang(q.thang)) throw new LoiThamSo('Tháng phải có dạng YYYY-MM');
  const t = typeof q.trang === 'string' && /^\d{1,3}$/.test(q.trang) ? Number(q.trang) : q.trang === undefined ? 1 : NaN;
  if (!Number.isInteger(t) || t < 1 || t > 100) throw new LoiThamSo('Trang không hợp lệ');
  return { ...x, thang: q.thang, trang: t };
};

/** Điều kiện trên dòng gộp b (không có chữ WHERE) */
export const dkGop = (x: ThamSoXuat & { tu: string; den: string }): string => [
  `b.thang >= '${x.tu}' AND b.thang <= '${x.den}'`,
  ...(x.nhom.length ? [`b.k_nhom IN (${DS_SQL(x.nhom)})`] : []),
  ...(x.an ? [] : [HIEN_B]),
].join(' AND ');
/** Điều kiện trên dòng gốc x (không có chữ WHERE); tháng: 1 tháng hoặc khoảng — luôn qua cột thang (chỉ mục) */
export const dkGoc = (x: ThamSoXuat & { tu: string; den: string }): string => [
  x.tu === x.den ? `x.thang = '${x.tu}'` : `x.thang >= '${x.tu}' AND x.thang <= '${x.den}'`,
  `${K_MVT} IN ('261','262','Z14','Z15')`,
  ...(x.nhom.length ? [`${K_NHOM_X} IN (${DS_SQL(x.nhom)})`] : []),
  ...(x.an ? [] : [HIEN_X]),
].join(' AND ');

/** Nguồn dòng gộp của khoảng: bảng gộp, hoặc gộp tại chỗ từ bảng gốc khi bảng gộp chưa có / cũ hơn */
const nguonGop = (coGop: boolean, tu: string, den: string): string => coGop
  ? `(SELECT g.* FROM ${BANG_GOP_TIEU_HAO} g WHERE g.thang >= '${tu}' AND g.thang <= '${den}')`
  : `(${sqlGopTieuHao({ where: `x.thang >= '${tu}' AND x.thang <= '${den}'` })})`;

// ---------------------------------------------------------------------------
// TỔNG HỢP (bảng gộp): nhóm × tháng + theo mã × ĐVT
// ---------------------------------------------------------------------------
/** [0 tháng, 1 nhóm, 2 tiêu hao (triệu) | null, 3 hao hụt (triệu) | null, 4 số dòng tiêu hao, 5 số dòng hao hụt, 6 số mã] */
export type NtXuat = [string, string, number | null, number | null, number, number, number];
/**
 * [0 mã ('' = dòng không mã), 1 tên, 2 nhóm, 3 ĐVT, 4 SL tiêu hao, 5 SL hao hụt, 6 tiêu hao (triệu) | null, 7 hao hụt (triệu) | null,
 *  8 số tháng có xuất tiêu hao, 9 số dòng]. Loại SP chính: frontend ghép từ /xuat/loai-sp (bảng gốc).
 */
export type MaXuat = [string, string, string, string, number, number, number | null, number | null, number, number];
export interface TongHopXuat {
  chuaCo: false; coGia: boolean; homNay: string; pb: string;
  tu: string; den: string; nhom: string[]; an: boolean;
  /** Tên nhóm (không kèm mã) của mọi nhóm SAP đã biết + '-', BTP, TP */
  tenNhom: Record<string, string>;
  nt: NtXuat[]; ma: MaXuat[];
  /** Tổng số dòng chứng từ (= số dòng của sheet chi tiết) */
  sd: number;
}

export const sqlNtXuat = (x: ThamSoKhoang, coGop: boolean, coGia: boolean): string => `
  SELECT b.thang, b.k_nhom AS n, ${coGia ? 'SUM(b.th_gt)::float8 AS th, SUM(b.hh_gt)::float8 AS hh,' : ''}
         SUM(b.sd_th)::int AS sd_th, SUM(b.sd - b.sd_th)::int AS sd_hh, COUNT(DISTINCT b.k_ma)::int AS so_ma
    FROM ${nguonGop(coGop, x.tu, x.den)} b WHERE ${dkGop(x)} GROUP BY 1, 2`;

export const sqlMaXuat = (x: ThamSoKhoang, coGop: boolean, coGia: boolean): string => `
  SELECT b.k_ma AS ma, b.k_dvt AS dvt, (ARRAY_AGG(b.k_nhom ORDER BY b.thang DESC, b.k_nhom DESC))[1] AS n,
         ${coGop ? '(ARRAY_AGG(b.ten_vat_tu ORDER BY b.ngay_ten DESC NULLS LAST, b.ten_vat_tu DESC NULLS LAST))[1]' : 'NULL::text'} AS ten,
         SUM(b.th_sl)::float8 AS sl_th, SUM(b.hh_sl)::float8 AS sl_hh, ${coGia ? 'SUM(b.th_gt)::float8 AS th, SUM(b.hh_gt)::float8 AS hh,' : ''}
         (COUNT(DISTINCT b.thang) FILTER (WHERE b.k_loai = 'TH'))::int AS so_thang, SUM(b.sd)::int AS sd
    FROM ${nguonGop(coGop, x.tu, x.den)} b WHERE ${dkGop(x)} GROUP BY 1, 2`;

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
export const tenNhomXuat = (ten: Record<string, string>): Record<string, string> => {
  const ra: Record<string, string> = { [KHOA_TRONG]: 'Chưa gắn nhóm', BTP: 'Bán thành phẩm xuất lại vào lệnh', TP: 'Thành phẩm xuất lại vào lệnh' };
  for (const [m, t] of Object.entries(ten)) if (/^\d{3}$/.test(m)) ra[m] = boMaNhom(m, t);
  return ra;
};

/** Ghép kết quả 2 câu (hàm thuần — test) */
export const dungTongHop = (
  x: ThamSoKhoang, r: { nt: Dong[]; ma: Dong[]; ten: Record<string, string>; tenMa?: Map<string, string> },
  o: { coGia: boolean; homNay: string; pb: string },
): TongHopXuat => {
  const g = (v: unknown) => (o.coGia ? lam(v) : null);
  const nt = r.nt.map((y): NtXuat => [chu(y.thang), chu(y.n), g(y.th), g(y.hh), soHuu(y.sd_th), soHuu(y.sd_hh), soHuu(y.so_ma)])
    .sort((a, b) => cmp(a[1], b[1]) || cmp(a[0], b[0]));
  const ma = r.ma.map((y): MaXuat => {
    const m = chu(y.ma);
    return [m, (chu(y.ten) || r.tenMa?.get(m) || '').trim(), chu(y.n), chu(y.dvt), lam(y.sl_th), lam(y.sl_hh), g(y.th), g(y.hh), soHuu(y.so_thang), soHuu(y.sd)];
  }).sort((a, b) => (b[6] ?? 0) - (a[6] ?? 0) || b[9] - a[9] || cmp(a[0], b[0]) || cmp(a[3], b[3]));
  return {
    chuaCo: false, coGia: o.coGia, homNay: o.homNay, pb: o.pb, tu: x.tu, den: x.den, nhom: x.nhom, an: x.an, tenNhom: tenNhomXuat(r.ten), nt, ma,
    sd: nt.reduce((a, y) => a + y[4] + y[5], 0),
  };
};

export const tinhTongHop = async (x: ThamSoKhoang, coGop: boolean, coGia: boolean, o: { homNay: string; pb: string }, chay: Chay): Promise<TongHopXuat> => {
  const [nt, ma, tenD] = await chayTungDot<Dong[]>([
    () => doc(chay, sqlNtXuat(x, coGop, coGia)), () => doc(chay, sqlMaXuat(x, coGop, coGia)),
    async () => Object.entries(await docTenNhom(chay)).map(([m, ten]) => ({ m, ten })),
  ]);
  let tenMa: Map<string, string> | undefined;
  if (!coGop) {
    // Đường dự phòng (chưa có bảng gộp): tên riêng, 1 tên mỗi mã
    tenMa = new Map((await doc(chay, `SELECT ${sqlKhoaMa('x.ma_vat_tu')} AS ma, MAX(x.ten_vat_tu) AS ten
      FROM ${BANG_TIEU_HAO} x WHERE x.thang >= '${x.tu}' AND x.thang <= '${x.den}' GROUP BY 1`)).map(y => [chu(y.ma), chu(y.ten)]));
  }
  return dungTongHop(x, { nt, ma, ten: Object.fromEntries(tenD.map(y => [chu(y.m), chu(y.ten)])), tenMa }, { coGia, ...o });
};

// ---------------------------------------------------------------------------
// LOẠI SẢN PHẨM (bảng gốc) — theo khúc ≤ SO_THANG_LSP_TOI_DA tháng
//   Bảng gộp sai ở trục loại SP nên phải đọc bảng gốc. Cả 12 tháng 1 câu: ~9 giây lạnh (đo 01/12/2026), 12 tháng gồm cả BTP / TP ~16 giây
//   (quá trần 15 giây) => frontend gọi từng khúc 3 tháng (~2–5 giây / khúc, ~6–7 nghìn dòng, ~450 KB) rồi cộng dồn (v3/xuatTieuHao.ts).
// ---------------------------------------------------------------------------
export const SO_THANG_LSP_TOI_DA = 3;
/** [0 loại SP ('-' = chưa phân loại), 1 nhóm, 2 mã ('' = không mã), 3 ĐVT, 4 SL tiêu hao, 5 SL hao hụt, 6 tiêu hao (triệu) | null, 7 hao hụt (triệu) | null, 8 số dòng] */
export type LspTho = [string, string, string, string, number, number, number | null, number | null, number];
export interface LoaiSpXuat { chuaCo: false; pb: string; tu: string; den: string; dong: LspTho[] }

/**
 * r gộp theo CỘT THÔ trước (điều kiện tháng / nhóm / phạm vi trên dòng gốc), rồi mới tính khoá trên r (bí danh x, cùng tên cột =>
 * dùng lại K_NHOM_X) — như sqlLoaiSP của vtTieuHao.ts. Không quyền giá: không chọn gia_tri.
 */
export const sqlLspXuat = (x: ThamSoKhoang, coGia: boolean): string => `WITH r AS MATERIALIZED (
    SELECT x.phan_loai_nhom_sp, x.nguon_nhom, x.nhom_sap, x.ma_vat_tu, ${K_MVT} AS mvt, NULLIF(upper(btrim(x.dvt)), '') AS dvt,
           SUM(-COALESCE(x.so_luong, 0))::float8 AS sl, ${coGia ? 'SUM(-COALESCE(x.gia_tri, 0))::float8 AS gt,' : ''} COUNT(*)::int AS sd
      FROM ${BANG_TIEU_HAO} x WHERE ${dkGoc(x)}
     GROUP BY 1, 2, 3, 4, 5, 6)
  SELECT COALESCE(NULLIF(btrim(x.phan_loai_nhom_sp), ''), '${KHOA_TRONG}') AS l, ${K_NHOM_X} AS n, ${sqlKhoaMa('x.ma_vat_tu')} AS m, x.dvt AS d,
         COALESCE(SUM(x.sl) FILTER (WHERE ${LA_TH}), 0)::float8 AS sl_th, COALESCE(SUM(x.sl) FILTER (WHERE NOT ${LA_TH}), 0)::float8 AS sl_hh,
         ${coGia ? `COALESCE(SUM(x.gt) FILTER (WHERE ${LA_TH}), 0)::float8 AS th, COALESCE(SUM(x.gt) FILTER (WHERE NOT ${LA_TH}), 0)::float8 AS hh,` : ''}
         SUM(x.sd)::int AS sd
    FROM r x GROUP BY 1, 2, 3, 4`;

export const dungLoaiSp = (x: ThamSoKhoang, rows: Dong[], coGia: boolean, pb: string): LoaiSpXuat => ({
  chuaCo: false, pb, tu: x.tu, den: x.den,
  dong: rows.map((y): LspTho => [chu(y.l) || KHOA_TRONG, chu(y.n), chu(y.m), chu(y.d), lam(y.sl_th, 6), lam(y.sl_hh, 6),
    coGia ? lam(y.th, 6) : null, coGia ? lam(y.hh, 6) : null, soHuu(y.sd)]),
});

// ---------------------------------------------------------------------------
// ĐẾM + CHI TIẾT
// ---------------------------------------------------------------------------
export interface DemXuat {
  chuaCo: false; pb: string; tu: string; den: string;
  /** [tháng, số dòng] — chỉ tháng có dòng, tăng dần */
  thang: Array<[string, number]>;
  tong: number; toiDa: number; co: number;
}
export const sqlDem = (x: ThamSoKhoang, coGop: boolean): string => (coGop
  ? `SELECT b.thang, SUM(b.sd)::int AS sd FROM ${nguonGop(true, x.tu, x.den)} b WHERE ${dkGop(x)} GROUP BY 1 ORDER BY 1`
  : `SELECT x.thang, COUNT(*)::int AS sd FROM ${BANG_TIEU_HAO} x WHERE ${dkGoc(x)} GROUP BY 1 ORDER BY 1`);
export const dungDem = (x: ThamSoKhoang, rows: Dong[], pb: string): DemXuat => {
  const thang = rows.map((y): [string, number] => [chu(y.thang), soHuu(y.sd)]).filter(y => y[1] > 0).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  return { chuaCo: false, pb, tu: x.tu, den: x.den, thang, tong: thang.reduce((a, y) => a + y[1], 0), toiDa: CHI_TIET_TOI_DA, co: CO_TRANG_XUAT };
};

/**
 * [0 ngày 'YYYY-MM-DD', 1 số chứng từ, 2 dòng, 3 mã, 4 MvT, 5 SL (= −so_luong: 261 / Z14 dương, 262 / Z15 âm), 6 ĐVT,
 *  7 tiền (triệu, = −gia_tri) | null, 8 plant, 9 xưởng, 10 order, 11 HEX, 12 mã CT, 13 phân loại SP, 14 nhóm SAP, 15 nguồn nhóm]
 */
export type DongXuat = [string | null, string | null, number | null, string | null, string, number, string | null, number | null,
  string | null, string | null, string | null, string | null, string | null, string | null, string, string | null];
export interface TrangXuat {
  chuaCo: false; pb: string; thang: string; trang: number; co: number;
  dong: DongXuat[];
  /** Tên vật tư theo mã của các dòng trong trang (mỗi mã 1 lần — không lặp tên trên từng dòng) */
  ten: Record<string, string>;
}
export const sqlTrang = (x: ThamSoTrang, coGia: boolean): string => `
  SELECT to_char(x.ngay, 'YYYY-MM-DD') AS ngay, x.so_ct, x.dong, ${sqlKhoaMa('x.ma_vat_tu')} AS ma, x.ten_vat_tu AS ten, ${K_MVT} AS mvt,
         (-COALESCE(x.so_luong, 0))::float8 AS sl, NULLIF(upper(btrim(x.dvt)), '') AS dvt, ${coGia ? '(-COALESCE(x.gia_tri, 0))::float8 AS gt,' : ''}
         x.plant::text AS plant, x.xuong, x.order_sx::text AS order_sx, x.hex, x.ma_ct, x.phan_loai_nhom_sp AS pl, ${K_NHOM_X} AS n, x.nguon_nhom AS nn
    FROM ${BANG_TIEU_HAO} x
   WHERE ${dkGoc({ ...x, tu: x.thang, den: x.thang })}
   ORDER BY x.ngay, x.so_ct, x.dong, x.nam
   OFFSET ${(x.trang - 1) * CO_TRANG_XUAT} LIMIT ${CO_TRANG_XUAT}`;
export const dungTrang = (x: ThamSoTrang, rows: Dong[], coGia: boolean, pb: string): TrangXuat => {
  const ten: Record<string, string> = {};
  const dong = rows.map((y): DongXuat => {
    const ma = chuHoacNull(y.ma), t = chuHoacNull(y.ten);
    if (ma && t && !ten[ma]) ten[ma] = t;
    const so = y.dong === null || y.dong === undefined ? null : soHuu(y.dong);
    return [chuHoacNull(y.ngay), chuHoacNull(y.so_ct), so, ma, chu(y.mvt), lam(y.sl, 6), chuHoacNull(y.dvt), coGia ? lam(y.gt, 6) : null,
      chuHoacNull(y.plant), chuHoacNull(y.xuong), chuHoacNull(y.order_sx), chuHoacNull(y.hex), chuHoacNull(y.ma_ct), chuHoacNull(y.pl), chu(y.n), chuHoacNull(y.nn)];
  });
  return { chuaCo: false, pb, thang: x.thang, trang: x.trang, co: CO_TRANG_XUAT, dong, ten };
};

// ---------------------------------------------------------------------------
// CACHE + ROUTE (view 3)
// ---------------------------------------------------------------------------
const cacheTongHop = createCache<TongHopXuat>(6);
const cacheDem = createCache<DemXuat>(20);
const khoaThamSo = (coGia: boolean, x: ThamSoXuat & Partial<ThamSoKhoang>) => `${coGia ? 'gia' : 'dong'}|${x.tu ?? ''}|${x.den ?? ''}|${x.an ? 1 : 0}|${x.nhom.join(',')}`;
/** Băm ngắn phiên bản bảng (frontend so giữa các trang) */
export const bamPb = (khoa: string): string => hashKey(khoa).slice(0, 12);
const CHUA_CO = (homNay: string) => ({ chuaCo: true as const, homNay });

dangKyVt('v3/xuat/tong-hop', [3], async ({ query, homNay, coGia, pb }) => {
  const x = docThamSoKhoang(query);
  if (!pb.coTieuHao) return CHUA_CO(homNay);
  return cachedByVersions(cacheTongHop, khoaThamSo(coGia, x), [], () => tinhTongHop(x, pb.coGop, coGia, { homNay, pb: bamPb(pb.khoa) }, chayVt),
    pb.khoa, '', false);
});

dangKyVt('v3/xuat/dem', [3], async ({ query, homNay, pb }) => {
  const x = docThamSoKhoang(query);
  if (!pb.coTieuHao) return CHUA_CO(homNay);
  // Không phụ thuộc quyền giá (chỉ đếm dòng)
  return cachedByVersions(cacheDem, khoaThamSo(false, x), [], async () => dungDem(x, await doc(chayVt, sqlDem(x, pb.coGop)), bamPb(pb.khoa)),
    pb.khoa, '', false);
});

const cacheLsp = createCache<LoaiSpXuat>(24);
dangKyVt('v3/xuat/loai-sp', [3], async ({ query, homNay, coGia, pb }) => {
  const x = docThamSoKhoang(query, SO_THANG_LSP_TOI_DA);
  if (!pb.coTieuHao) return CHUA_CO(homNay);
  return cachedByVersions(cacheLsp, khoaThamSo(coGia, x), [], async () => dungLoaiSp(x, await doc(chayVt, sqlLspXuat(x, coGia)), coGia, bamPb(pb.khoa)),
    pb.khoa, '', false);
});

dangKyVt('v3/xuat/dong', [3], async ({ query, homNay, coGia, pb }) => {
  const x = docThamSoTrang(query);
  if (!pb.coTieuHao) return CHUA_CO(homNay);
  return dungTrang(x, await doc(chayVt, sqlTrang(x, coGia)), coGia, bamPb(pb.khoa));
});
