// ============================================================================
// ĐỐI CHIẾU NHẬP KHO THEO THÁNG, THEO LỆNH SẢN XUẤT: chứng từ 101 / 102 của SAP ở xưởng (Plant 2001–2004, bảng
// nhap_kho_mb51) với nhap_kho của app, CẢ HAI CHIỀU (người dùng chốt 24/11/2026, thay nguồn COOIS). Phân loại theo SL, tiền chia
// khớp / chờ / cần kiểm tra là của app; tiền SAP (gia_tri = Amt.in Loc.Cur., triệu, 102 âm) đứng riêng: tổng hai bên cắt cùng ngày "đến".
// App ghi tiền dần (SL 0), SAP ghi trọn giá trị khi nhập nên chênh từng tháng là bình thường.
// Mỗi tháng có ngày "đến" (cả hai bên đều đã có số liệu tới hết ngày đó); dòng sau ngày này không tính lệch mà là chờ.
// Hàm thuần phân loại + câu SQL + dựng kết quả; route ở routes/nhapKhoSap.ts.
// ============================================================================

import { notCancelledHexCond } from './data.js';

/** Sai số coi là bằng 0 (bụi dấu phẩy động khi cộng dồn) */
export const SAI_SO_0 = 1e-6;
/** Dung sai khớp SL: 0,01 (hoặc 1e-6 lần số lớn hơn): 1467,36 / 1467,369 chỉ là làm tròn số lẻ, lệch thật nhỏ nhất là 0,6 */
export const dungSai = (a: number, b: number): number => Math.max(0.01, 1e-6 * Math.max(Math.abs(a), Math.abs(b)));

export const laThang = (v: unknown): v is string => typeof v === 'string' && /^20\d{2}-(0[1-9]|1[0-2])$/.test(v);
/** Khoảng ngày của tháng: [đầu, đầu tháng sau) */
export const khoangThang = (t: string): [string, string] => {
  const y = Number(t.slice(0, 4)), m = Number(t.slice(5, 7));
  return [`${t}-01`, m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`];
};
export type Chay = (text: string, params: unknown[]) => Promise<{ rows: unknown[] }>;

export const KET_QUA = ['khop', 'lechThang', 'boPhan', 'choSap', 'appNhieu', 'sapNhieu', 'chiSap', 'daHuy', 'khacDvt', 'khongLenh'] as const;
export type KetQua = typeof KET_QUA[number];

/** SAP ghi ĐVT không dấu, 3 ký tự (TAM, THU, GOI): bỏ dấu, từ 3 ký tự trở lên thì so phần đầu (THUNG = THU) */
const khongDau = (v: string | null): string => {
  const s = String(v ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'D').replace(/\s+/g, '').toUpperCase();
  return s === 'PC' ? 'PCS' : s;
};
const cungDvt = (sap: string, app: string): boolean => sap === app || (sap.length >= 3 && app.startsWith(sap));
/** Bên nào trống thì không kết luận */
export const khacDonVi = (dvtSap: (string | null)[], dvtApp: (string | null)[]): boolean => {
  const sap = dvtSap.map(khongDau).filter(Boolean);
  return dvtApp.map(khongDau).some(a => !!a && sap.some(s => !cungDvt(s, a)));
};

/** 1 lệnh trong 1 tháng. *Sau = phần sau ngày "đến"; appNgayDo = SL app đúng ngày SAP xuất file dở ngày, sapNgayDo = SL SAP đúng ngày cuối của app (0 nếu ngày đó đã trọn) */
export interface SoLenh {
  /** SAP thuần = 101 + 102 (102 âm) */
  sap: number; sapSau: number;
  /** Phần 102 (âm) trong sap / sapSau */
  huy: number; huySau: number;
  app: number; appSau: number; appNgayDo: number; sapNgayDo: number;
  /** Luỹ kế app của lệnh (mọi tháng) tới ngày "đến"; chỉ có ở lệnh SAP huỷ */
  appLk: number;
  tt: number; ttSau: number;
  /** Giá trị SAP (triệu) cả tháng, phần sau ngày "đến", phần 102 tới ngày "đến" */
  gt: number; gtSau: number; gtHuy: number;
  dvtSap: string[]; dvtApp: string[];
  /** Số dòng app / chứng từ SAP trong tháng */
  soDong: number; soCt: number;
}
/** Luỹ kế cả chuỗi tháng LIỀN NHAU đã nạp có chứa tháng đang xét, phần tới ngày "đến"; null: chuỗi chỉ 1 tháng, không kết luận được */
export interface LuyKe { sap: number; app: number; khacDvt: boolean }
export interface KetLuan {
  ketQua: KetQua;
  /** appNhieu: SAP chưa có chứng từ nào (cả sau ngày "đến"); choSap: phần chờ là của App */
  phu: 'sapChuaNhap' | 'choApp' | null;
  /** SL SAP ghi sau ngày "đến" bù cho phần App đã ghi tới ngày đó: tính là SAP đã nhập */
  bu: number;
  ttKhop: number; ttCho: number; ttKiem: number;
}

const co = (v: number): boolean => Math.abs(v) > SAI_SO_0;
/** Bỏ bụi dấu phẩy động */
const gon = (v: number): number => Math.round(v * 1e6) / 1e6;
/** Làm tròn hiệu trước khi so: lệch đúng 0,01 (27,07 và 27,06) không phụ thuộc bụi dấu phẩy động */
const bang = (a: number, b: number): boolean => gon(Math.abs(a - b)) <= dungSai(a, b);
/** Phần tiền app được SL SAP xác nhận (0..1): SAP đủ / nhiều hơn thì cả phần tiền, app nhiều hơn thì theo tỷ lệ SL */
export const tyLeKhop = (sap: number, app: number): number => (app <= SAI_SO_0 ? 0 : Math.max(0, Math.min(1, sap / app)));

/** Phần SAP nhập sau ngày "đến" bù cho SL app vượt SAP */
export const buSau = (sap: number, app: number, sapSau: number): number => {
  if (sapSau <= SAI_SO_0 || app <= sap || bang(sap, app)) return 0;
  return bang(sap + sapSau, app) ? sapSau : gon(Math.min(sapSau, app - sap));
};

/** NƠI DUY NHẤT phân loại 1 lệnh trong 1 tháng và chia tiền app thành khớp / chờ / cần kiểm tra (cộng lại đúng tiền tháng) */
export const phanLoai = (o: SoLenh, lk: LuyKe | null): KetLuan => {
  const app = gon(o.app - o.appSau), huy = gon(o.huy - o.huySau), tt = o.tt - o.ttSau;
  const bu = buSau(gon(o.sap - o.sapSau), app, o.sapSau), sap = gon(o.sap - o.sapSau + bu), sapSau = gon(o.sapSau - bu);
  const coSau = co(sapSau) || co(o.appSau) || co(o.ttSau);
  const choApp: KetLuan['phu'] = co(sapSau) && !co(o.appSau) && !co(o.ttSau) ? 'choApp' : null;
  const ra = (ketQua: KetQua, khop: number, cho: number, phu: KetLuan['phu'] = ketQua === 'choSap' ? choApp : null): KetLuan =>
    ({ ketQua, phu, bu, ttKhop: khop, ttCho: cho + o.ttSau, ttKiem: tt - khop - cho });
  // Tới ngày "đến" chưa bên nào có gì
  if (!co(sap) && !co(app) && !co(tt) && coSau) return ra('choSap', 0, 0);
  if (khacDonVi(o.dvtSap, o.dvtApp)) return ra('khacDvt', 0, 0);
  if (bang(sap, app)) {
    // SL 0 hai bên mà app có tiền: nhập từng bộ phận
    if (!co(sap) && !co(app)) return coSau ? ra('choSap', 0, tt) : co(tt) ? ra('boPhan', 0, tt) : ra('khop', 0, 0);
    return ra(coSau ? 'choSap' : 'khop', tt, 0);
  }
  if (lk && !lk.khacDvt && bang(lk.sap, lk.app)) return ra('lechThang', tt, 0);
  // SAP hủy (102) mà app còn số: trong tháng, hoặc hủy đủ số app đã nhập từ tháng trước (hủy một phần thì chưa kết luận)
  const huyDu = o.appLk > SAI_SO_0 && (-sap >= o.appLk || bang(-sap, o.appLk));
  if (huy < -SAI_SO_0 && sap <= SAI_SO_0 && sap < app && (app > SAI_SO_0 || huyDu)) return ra('daHuy', 0, 0);
  const khop = tt * tyLeKhop(sap, app);
  // SAP vượt App không quá phần ghi đúng ngày cuối của app (App có thể chưa ghi xong ngày đó)
  if (sap > app && o.sapNgayDo > SAI_SO_0 && sap - app <= o.sapNgayDo + dungSai(sap, app)) {
    const k = app > SAI_SO_0 ? tt : 0;
    return ra('choSap', k, tt - k, 'choApp');
  }
  // Cả chứng từ hủy (102) âm mà app không có dòng nào
  if (o.soDong === 0) return ra('chiSap', khop, 0);
  if (app > sap) {
    const doNgay = o.appNgayDo > SAI_SO_0 && app - sap <= o.appNgayDo + dungSai(sap, app);
    return doNgay ? ra('choSap', khop, tt - khop) : ra('appNhieu', khop, 0, co(sap) || co(huy) ? null : 'sapChuaNhap');
  }
  return ra('sapNhieu', khop, 0);
};

// --- Ngày "đến" --------------------------------------------------------------------
export interface FileThang { thang: string; ngayCuoi: string; ngayChot: string }
export interface MocThang { thang: string; den: string; dangDo: boolean; appDo: boolean }
/**
 * ngayCuoi = ngày nhập cuối từ lệnh (không lấy ngày cuối của cả file: MB51 có chứng từ khác ghi ngày tương lai). File lưu sau khi hết tháng VÀ chứng từ tới sát cuối tháng => SAP trọn tháng;
 * không thì tới ngày chứng từ cuối (giờ lưu không phải giờ xuất: file còn dở lưu lại sau vẫn là dở). App chưa tới ngày đó
 * thì lấy ngày cuối của app. dangDo = tháng chưa trọn: ngày cuối của SAP có thể chưa đủ (SAP thường ghi trễ 1 – 2 ngày).
 * appDo = "đến" là ngày cuối của app, ngày đó app có thể chưa ghi xong.
 */
export const mocThang = (f: FileThang, ngayApp: string): MocThang => {
  const sau = khoangThang(f.thang)[1];
  const lui = (n: number) => new Date(Date.parse(`${sau}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);
  const tron = f.ngayChot >= sau && f.ngayCuoi >= lui(3);
  const sap = tron ? lui(1) : f.ngayCuoi < f.ngayChot ? f.ngayCuoi : f.ngayChot;
  return { thang: f.thang, den: ngayApp < sap ? ngayApp : sap, dangDo: !tron && ngayApp >= sap, appDo: ngayApp <= sap };
};

// --- SQL -----------------------------------------------------------------------
/** Bỏ dòng nhập kho của hạng mục HỦY (người dùng 05/12/2026: "không tính hủy" — khớp thẻ Đã nhập kho ở Tổng quan) */
const KHONG_HUY = notCancelledHexCond('n.hex');
/** lenh_san_xuat là double; trống / 0 => không ghép được ('') */
const LENH = `CASE WHEN n.lenh_san_xuat > 0 THEN n.lenh_san_xuat::bigint::text ELSE '' END`;

/**
 * Mọi tháng đã nạp, mỗi lệnh mỗi tháng 1 dòng (lenh '' = các dòng app không có lệnh). $1 tháng[], $2 ngày đến[], $3 – $4 khoảng ngày.
 * coGia: bảng đã có cột gia_tri; gt_trong: tháng còn dòng chưa có giá trị => không có tổng SAP
 */
export const sqlMaTran = (coGia: boolean): string => `
WITH c AS (SELECT * FROM unnest($1::text[], $2::date[]) AS c(thang, den)
), a AS (
  SELECT c.thang, ${LENH} AS lenh, n.date_parsed > c.den AS sau, n.date_parsed = c.den AS dung,
         COALESCE(n.so_luong_nhap_kho, 0) AS sl, COALESCE(n.thanh_tien_nhap_kho, 0) AS tt, NULLIF(btrim(n.dvt), '') AS dvt
  FROM nhap_kho n JOIN c ON c.thang = to_char(n.date_parsed, 'YYYY-MM')
  WHERE n.date_parsed >= $3::date AND n.date_parsed < $4::date AND ${KHONG_HUY}
), ag AS (
  SELECT a.thang, a.lenh, SUM(a.sl) AS app, SUM(a.sl) FILTER (WHERE a.sau) AS app_sau, SUM(a.sl) FILTER (WHERE a.dung) AS app_dung,
         SUM(a.tt) AS tt, SUM(a.tt) FILTER (WHERE a.sau) AS tt_sau, COUNT(*)::int AS so_dong,
         array_agg(DISTINCT a.dvt) FILTER (WHERE a.dvt IS NOT NULL AND a.sl <> 0) AS dvt_app
  FROM a GROUP BY a.thang, a.lenh
), sg AS (
  SELECT c.thang, c.den, m.lenh, SUM(m.so_luong) AS sap, SUM(m.so_luong) FILTER (WHERE m.ngay > c.den) AS sap_sau, COUNT(*)::int AS so_ct,
         SUM(m.so_luong) FILTER (WHERE m.ngay = c.den) AS sap_dung,
         SUM(m.so_luong) FILTER (WHERE m.mvt = '102') AS huy, SUM(m.so_luong) FILTER (WHERE m.mvt = '102' AND m.ngay > c.den) AS huy_sau,
${coGia ? `         SUM(m.gia_tri) AS gt, SUM(m.gia_tri) FILTER (WHERE m.ngay > c.den) AS gt_sau,
         SUM(m.gia_tri) FILTER (WHERE m.mvt = '102' AND m.ngay <= c.den) AS gt_huy, bool_or(m.gia_tri IS NULL) AS gt_trong,
` : ''}         array_agg(DISTINCT m.dvt) FILTER (WHERE m.dvt IS NOT NULL) AS dvt_sap
  FROM nhap_kho_mb51 m JOIN c ON c.thang = m.thang GROUP BY c.thang, c.den, m.lenh
), hl AS (
  SELECT sg.thang, sg.lenh, SUM(n.so_luong_nhap_kho) AS app_lk
  FROM sg JOIN nhap_kho n ON n.lenh_san_xuat = sg.lenh::double precision AND n.date_parsed <= sg.den
  WHERE sg.huy < 0 AND ${KHONG_HUY} GROUP BY sg.thang, sg.lenh
)
SELECT COALESCE(ag.thang, sg.thang) AS thang, COALESCE(ag.lenh, sg.lenh) AS lenh, ag.app, ag.app_sau, ag.app_dung, ag.tt, ag.tt_sau,
       ag.so_dong, ag.dvt_app, sg.sap, sg.sap_sau, sg.sap_dung, sg.huy, sg.huy_sau, sg.so_ct, sg.dvt_sap, hl.app_lk${coGia ? ', sg.gt, sg.gt_sau, sg.gt_huy, sg.gt_trong' : ''}
FROM ag FULL JOIN sg ON sg.thang = ag.thang AND sg.lenh = ag.lenh
LEFT JOIN hl ON hl.thang = sg.thang AND hl.lenh = sg.lenh`;

const COT_APP = `
       array_agg(DISTINCT x.hex) FILTER (WHERE x.hex IS NOT NULL) AS hex, array_agg(DISTINCT x.ct) FILTER (WHERE x.ct IS NOT NULL) AS ct,
       array_agg(DISTINCT x.xuong) FILTER (WHERE x.xuong IS NOT NULL) AS xuong, array_agg(DISTINCT x.dvt) FILTER (WHERE x.dvt IS NOT NULL) AS dvt,
       array_agg(DISTINCT x.id_sap) FILTER (WHERE x.id_sap IS NOT NULL) AS id_sap,
       (array_agg(x.ten_ct ORDER BY x.ngay DESC, x.id DESC) FILTER (WHERE x.ten_ct IS NOT NULL))[1] AS ten_ct,
       (array_agg(x.ten ORDER BY x.ngay DESC, x.id DESC) FILTER (WHERE x.ten IS NOT NULL))[1] AS ten`;
const DONG_APP = `n.id, n.date_parsed AS ngay, NULLIF(NULLIF(btrim(n.id_sap), ''), '0') AS id_sap,
         CASE WHEN n.hex <> 0 THEN n.hex::bigint::text END AS hex, NULLIF(btrim(n.ma_cong_trinh), '') AS ct, NULLIF(btrim(n.xuong_chinh), '') AS xuong,
         NULLIF(btrim(n.dvt), '') AS dvt, NULLIF(btrim(n.ten_cong_trinh), '') AS ten_ct, NULLIF(btrim(n.ten_hang_muc), '') AS ten,
         COALESCE(n.so_luong_nhap_kho, 0) AS sl, COALESCE(n.thanh_tien_nhap_kho, 0) AS tt`;
/** Thông tin app của từng lệnh trong tháng; dòng không có lệnh tách riêng từng dòng (khoa 'd:' + id); nd / nt: ngày và tiền từng dòng. $1 – $2 khoảng tháng */
export const SQL_APP_THANG = `
SELECT x.khoa, ${COT_APP}, SUM(x.sl) AS sl, SUM(x.tt) AS tt, MAX(x.ngay)::text AS ngay,
       array_agg(EXTRACT(DAY FROM x.ngay)::int) AS nd, array_agg(x.tt::double precision) AS nt
FROM (
  SELECT CASE WHEN n.lenh_san_xuat > 0 THEN n.lenh_san_xuat::bigint::text ELSE 'd:' || n.id::text END AS khoa, ${DONG_APP}
  FROM nhap_kho n WHERE n.date_parsed >= $1::date AND n.date_parsed < $2::date AND ${KHONG_HUY}
) x GROUP BY x.khoa`;

/** Tên, mã theo SAP; lệnh app không có dòng trong tháng thì lấy HEX, công trình, xưởng từ các tháng khác;
 *  app chưa từng có lệnh thì lấy xưởng hay nhập mã này nhất (xuong_id); nd / nh / nt: ngày, có phải 102, giá trị từng chứng từ. $1 tháng, $2 – $3 khoảng tháng */
// xm MATERIALIZED: để trống thì Postgres chép xm vào truy vấn con của từng lệnh, quét lại nhap_kho ~1.200 lượt (đo 25/11/2026: 3,7 s -> 0,4 s)
export const sqlSapThang = (coGia: boolean): string => `
WITH s AS (
  SELECT m.lenh, MAX(m.ten) AS ten, array_agg(DISTINCT m.id_sap) AS id_sap, array_agg(DISTINCT m.plant) AS plant,
         array_agg(EXTRACT(DAY FROM m.ngay)::int) AS nd, array_agg(m.mvt = '102') AS nh${coGia ? ', array_agg(m.gia_tri::double precision) AS nt' : ''}
  FROM nhap_kho_mb51 m WHERE m.thang = $1 GROUP BY m.lenh
), k AS (
  SELECT s.lenh FROM s EXCEPT
  SELECT n.lenh_san_xuat::bigint::text FROM nhap_kho n WHERE n.date_parsed >= $2::date AND n.date_parsed < $3::date AND n.lenh_san_xuat > 0 AND ${KHONG_HUY}
), a AS (
  SELECT x.lenh, ${COT_APP}
  FROM (SELECT k.lenh, ${DONG_APP} FROM k JOIN nhap_kho n ON n.lenh_san_xuat = k.lenh::double precision WHERE ${KHONG_HUY}) x GROUP BY x.lenh
), ma AS MATERIALIZED (
  SELECT DISTINCT m.id_sap FROM nhap_kho_mb51 m JOIN k ON k.lenh = m.lenh LEFT JOIN a ON a.lenh = m.lenh WHERE m.thang = $1 AND a.lenh IS NULL
), xm AS MATERIALIZED (
  SELECT ma.id_sap, mode() WITHIN GROUP (ORDER BY btrim(n.xuong_chinh)) AS xuong
  FROM nhap_kho n JOIN ma ON ma.id_sap = btrim(n.id_sap) WHERE btrim(n.xuong_chinh) <> '' GROUP BY ma.id_sap
)
SELECT s.lenh, s.ten AS ten_sap, s.id_sap AS id_sap_sap, s.plant, s.nd, s.nh${coGia ? ', s.nt' : ''}, (SELECT MIN(xm.xuong) FROM xm WHERE xm.id_sap = ANY(s.id_sap)) AS xuong_id, a.hex, a.ct, a.xuong, a.dvt, a.ten_ct, a.ten
FROM s LEFT JOIN a ON a.lenh = s.lenh`;


/** Mọi dòng app / chứng từ SAP của 1 lệnh ($1) */
export const SQL_LENH_APP = `
SELECT n.id::text AS id, n.date_parsed AS ngay, n.hex::bigint::text AS hex, btrim(n.ma_cong_trinh) AS ct, n.ten_hang_muc AS ten,
       n.ten_chi_tiet, n.dvt, n.so_luong_nhap_kho AS sl, n.thanh_tien_nhap_kho AS tt, btrim(n.xuong_chinh) AS xuong, n.ghi_chu
FROM nhap_kho n WHERE n.lenh_san_xuat = $1::double precision AND ${KHONG_HUY}
ORDER BY n.date_parsed, n.id`;
export const SQL_LENH_SAP = `
SELECT m.nam_ct, m.so_ct, m.dong, m.ngay, m.mvt, m.mvt_ten, m.plant, m.sloc, m.dvt, m.so_luong AS sl,
       (to_jsonb(m)->>'gia_tri')::double precision AS tt
FROM nhap_kho_mb51 m WHERE m.lenh = $1
ORDER BY m.ngay, m.nam_ct, m.so_ct, m.dong`;

// --- Kết quả -------------------------------------------------------------------
type Dong = Record<string, unknown>;
const so = (v: unknown): number => { const n = Number(v ?? 0); return Number.isFinite(n) ? n : 0; };
const chu = (v: unknown): string | null => { const s = String(v ?? '').trim(); return s || null; };
const mang = (v: unknown): string[] => (Array.isArray(v) ? v.map(x => String(x)) : []);
const tong = <T>(ds: T[], f: (x: T) => number): number => gon(ds.reduce((t, x) => t + f(x), 0));

export interface SoLenhThang extends SoLenh, KetLuan { thang: string; lenh: string }
export interface TongThang {
  thang: string; tt: number; ttKhop: number; ttCho: number; ttKiem: number;
  dem: Record<KetQua, number>;
  /** Phần tiền app sau ngày "đến" */
  ttSau: number;
  /** Giá trị SAP cả tháng / sau ngày "đến" / 102 tới ngày "đến"; null: chưa có cột gia_tri hoặc tháng chưa nạp lại */
  gt: number | null; gtSau: number; gtHuy: number;
  /** Ngày chứng từ SAP cuối của tháng (yyyy-mm-dd) */
  ngaySap?: string | null;
}
export interface MaTran { cacThang: TongThang[]; theoThang: Map<string, Map<string, SoLenhThang>> }

const demTrong = (): Record<KetQua, number> => Object.fromEntries(KET_QUA.map(k => [k, 0])) as Record<KetQua, number>;

/** Chia các tháng thành chuỗi liền nhau: tháng => [số thứ tự chuỗi, số tháng của chuỗi] */
export const chuoiThang = (thang: string[]): Map<string, [number, number]> => {
  const chuoi: string[][] = [];
  for (const t of [...thang].sort()) {
    const c = chuoi.at(-1);
    if (c && khoangThang(c.at(-1)!)[1] === `${t}-01`) c.push(t); else chuoi.push([t]);
  }
  return new Map(chuoi.flatMap((c, i) => c.map((t): [string, [number, number]] => [t, [i, c.length]])));
};

/** Phân loại mọi lệnh của mọi tháng đã nạp */
export const dungMaTran = (moc: MocThang[], rows: Dong[], coGia = false): MaTran => {
  const ds = [...moc].sort((a, b) => a.thang.localeCompare(b.thang));
  const tra = new Map(ds.map(m => [m.thang, m]));
  const chuoi = chuoiThang(ds.map(m => m.thang));
  const theoThang = new Map(ds.map(m => [m.thang, new Map<string, SoLenhThang>()]));
  const tongThang = new Map(ds.map((m): [string, TongThang] => [m.thang, { thang: m.thang, tt: 0, ttKhop: 0, ttCho: 0, ttKiem: 0, dem: demTrong(), ttSau: 0, gt: coGia ? 0 : null, gtSau: 0, gtHuy: 0 }]));
  const cong = (thang: string, k: Omit<KetLuan, 'phu' | 'bu'>, n = 1) => {
    const t = tongThang.get(thang)!;
    t.dem[k.ketQua] += n;
    t.ttKhop += k.ttKhop;
    t.ttCho += k.ttCho;
    t.ttKiem += k.ttKiem;
    t.tt += k.ttKhop + k.ttCho + k.ttKiem;
  };
  /** Các tháng của 1 lệnh trong cùng 1 chuỗi */
  const nhom = new Map<string, (SoLenh & { thang: string; lenh: string })[]>();
  for (const r of rows) {
    const thang = String(r.thang), lenh = String(r.lenh ?? ''), m = tra.get(thang);
    if (!m) continue;
    const t = tongThang.get(thang)!;
    t.ttSau += so(r.tt_sau);
    if (r.gt_trong === true) t.gt = null;
    if (t.gt !== null) { t.gt += so(r.gt); t.gtSau += so(r.gt_sau); t.gtHuy += so(r.gt_huy); }
    if (!lenh) { cong(thang, { ketQua: 'khongLenh', ttKhop: 0, ttCho: 0, ttKiem: so(r.tt) }, so(r.so_dong)); continue; }
    const o = {
      thang, lenh, sap: gon(so(r.sap)), sapSau: gon(so(r.sap_sau)), huy: gon(so(r.huy)), huySau: gon(so(r.huy_sau)),
      app: gon(so(r.app)), appSau: gon(so(r.app_sau)), appNgayDo: m.dangDo ? gon(so(r.app_dung)) : 0,
      sapNgayDo: m.appDo ? gon(so(r.sap_dung)) : 0, appLk: gon(so(r.app_lk)),
      tt: so(r.tt), ttSau: so(r.tt_sau), gt: so(r.gt), gtSau: so(r.gt_sau), gtHuy: so(r.gt_huy), dvtSap: mang(r.dvt_sap), dvtApp: mang(r.dvt_app), soDong: so(r.so_dong), soCt: so(r.so_ct),
    };
    const khoa = `${chuoi.get(thang)![0]}|${lenh}`, l = nhom.get(khoa);
    if (l) l.push(o); else nhom.set(khoa, [o]);
  }
  for (const l of nhom.values()) {
    const sapLk = tong(l, o => o.sap - o.sapSau), appLk = tong(l, o => o.app - o.appSau);
    const lk: LuyKe | null = chuoi.get(l[0].thang)![1] < 2 ? null : {
      sap: gon(sapLk + buSau(sapLk, appLk, tong(l, o => o.sapSau))), app: appLk,
      khacDvt: khacDonVi(l.flatMap(o => o.dvtSap), l.flatMap(o => o.dvtApp)),
    };
    for (const o of l) {
      const k = phanLoai(o, lk);
      theoThang.get(o.thang)!.set(o.lenh, { ...o, ...k });
      cong(o.thang, k);
    }
  }
  for (const t of tongThang.values()) if (t.gt === null) { t.gtSau = 0; t.gtHuy = 0; }
  return { cacThang: ds.map(m => tongThang.get(m.thang)!), theoThang };
};

export interface DongLenh extends Omit<KetLuan, 'bu'> {
  khoa: string; lenh: string | null; idSap: string[]; hex: string[]; ten: string | null; ct: string[]; tenCt: string | null; xuong: string[];
  dvt: string | null; dvtApp: string[];
  /** SAP: 101, 102 (âm), thuần = cộng hai số */
  sap101: number; sap102: number; sap: number; app: number;
  /** App − SAP thuần phần tới ngày "đến" (SAP gồm cả phần ghi sau bù cho App); null: khác ĐVT / không có lệnh */
  chenh: number | null;
  /** Phần sau ngày "đến" không tính vào so sánh */
  sapSau: number; appSau: number;
  tt: number; soDong: number; soCt: number;
  /** Phần tiền app sau ngày "đến" */
  ttSau: number;
  /** Giá trị SAP tới ngày "đến", trong đó 102 (âm), và phần sau ngày "đến"; null: tháng chưa có giá trị SAP */
  ttSap: number | null; ttSap102: number | null; ttSapSau: number | null;
}
export const dungDongThang = (
  lenh: Map<string, SoLenhThang>, app: Dong[], sap: Dong[], gopXuong: (x: string) => string = x => x, coGt = false, den = '9999-12-31',
): DongLenh[] => {
  const ttSap = new Map(sap.map(r => [String(r.lenh), r])), ttApp = new Map(app.map(r => [String(r.khoa), r]));
  const chung = (r: Dong | undefined) => ({
    hex: mang(r?.hex), ct: mang(r?.ct), tenCt: chu(r?.ten_ct), xuong: [...new Set(mang(r?.xuong).map(gopXuong))].sort(),
  });
  const ra: DongLenh[] = [];
  for (const o of lenh.values()) {
    const a = ttApp.get(o.lenh), s = ttSap.get(o.lenh), idSap = mang(s?.id_sap_sap), c = chung(a ?? s);
    // Lệnh chỉ có ở SAP: xưởng theo mã, không có thì theo plant
    if (!a && !c.xuong.length) {
      const x = chu(s?.xuong_id);
      c.xuong = x ? [gopXuong(x)] : mang(s?.plant).map(p => `Plant ${p}`);
    }
    ra.push({
      khoa: o.lenh, lenh: o.lenh, idSap: idSap.length ? idSap : mang(a?.id_sap), ...c, ten: chu(a?.ten) ?? chu(s?.ten) ?? chu(s?.ten_sap),
      dvt: (o.dvtSap.length ? o.dvtSap : mang(a?.dvt)).join(', ') || null, dvtApp: o.dvtApp,
      sap101: gon(o.sap - o.huy), sap102: o.huy, sap: o.sap, app: o.app,
      chenh: o.ketQua === 'khacDvt' ? null : gon(o.app - o.appSau - o.sap + o.sapSau - o.bu),
      sapSau: gon(o.sapSau - o.bu), appSau: o.appSau, tt: o.tt, soDong: o.soDong, soCt: o.soCt,
      ketQua: o.ketQua, phu: o.phu, ttKhop: o.ttKhop, ttCho: o.ttCho, ttKiem: o.ttKiem, ttSau: o.ttSau,
      ttSap: coGt ? o.gt - o.gtSau : null, ttSap102: coGt ? o.gtHuy : null, ttSapSau: coGt ? o.gtSau : null,
    });
  }
  for (const r of app) {
    const khoa = String(r.khoa);
    if (!khoa.startsWith('d:')) continue;
    const tt = so(r.tt);
    ra.push({
      khoa, lenh: null, idSap: mang(r.id_sap), ...chung(r), ten: chu(r.ten), dvt: mang(r.dvt).join(', ') || null, dvtApp: mang(r.dvt),
      sap101: 0, sap102: 0, sap: 0, app: gon(so(r.sl)), chenh: null, sapSau: 0, appSau: 0, tt, soDong: 1, soCt: 0,
      ketQua: 'khongLenh', phu: null, ttKhop: 0, ttCho: 0, ttKiem: tt, ttSau: String(r.ngay ?? '') > den ? tt : 0,
      ttSap: coGt ? 0 : null, ttSap102: coGt ? 0 : null, ttSapSau: coGt ? 0 : null,
    });
  }
  return ra;
};

/** [ngày trong tháng, tiền App, tiền SAP, phần 102 của SAP]; số 0 ở cuối bỏ cho gọn */
export type MucNgay = number[];
/** Tiền từng ngày của từng lệnh / dòng (khoá như DongLenh.khoa), gồm cả phần sau ngày "đến"; coGt = false: không có tiền SAP */
export const dungNgay = (app: Dong[], sap: Dong[], coGt = false): Record<string, MucNgay[]> => {
  const m = new Map<string, Map<number, [number, number, number]>>();
  const o = (khoa: string, ngay: unknown) => {
    const l = m.get(khoa) ?? new Map<number, [number, number, number]>(), n = so(ngay), v = l.get(n) ?? [0, 0, 0];
    m.set(khoa, l.set(n, v));
    return v;
  };
  const ds = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
  for (const r of app) ds(r.nd).forEach((n, i) => { o(String(r.khoa), n)[0] += so(ds(r.nt)[i]); });
  for (const r of sap) {
    ds(r.nd).forEach((n, i) => {
      const v = o(String(r.lenh), n), t = coGt ? so(ds(r.nt)[i]) : 0;
      v[1] += t;
      if (ds(r.nh)[i] === true) v[2] += t;
    });
  }
  return Object.fromEntries([...m].map(([khoa, l]) => [khoa, [...l].sort((a, b) => a[0] - b[0]).map(([n, v]) => {
    const muc = [n, ...v.map(x => gon(x) || 0)];
    while (muc.length > 1 && muc.at(-1) === 0) muc.pop();
    return muc;
  })]));
};

export const tinhMaTran = async (moc: MocThang[], chay: Chay, coGia = false): Promise<MaTran> => {
  const t = moc.map(m => m.thang).sort();
  const p = [moc.map(m => m.thang), moc.map(m => m.den), khoangThang(t[0])[0], khoangThang(t.at(-1)!)[1]];
  return dungMaTran(moc, (await chay(sqlMaTran(coGia), p)).rows as Dong[], coGia);
};

/** Nối tiếp 2 câu (ma trận chạy song song ở nơi gọi => cùng lúc tối đa 2 truy vấn) */
export const taiDongThang = async (thang: string, chay: Chay, coGia = false): Promise<{ app: Dong[]; sap: Dong[] }> => {
  const k = khoangThang(thang);
  const app = (await chay(SQL_APP_THANG, k)).rows as Dong[];
  return { app, sap: (await chay(sqlSapThang(coGia), [thang, ...k])).rows as Dong[] };
};
