import { createCache, cachedByVersions } from '../server/cache.js';
import { chayVt, dangKyVt, docThamSoMa, docThamSoNhom, LoiThamSo, type PhienBanVt } from '../server/vatTuChung.js';
import {
  DS_SQL, TRANG_THAI, TT_CON_CHO, TT_DANG_VE, docDanhSach, khongPhanBietHoa, sqlHeSoGia, sqlNguon,
  type Chay, type TrangThaiPr,
} from './vatTu.js';

// ============================================================================
// VẬT TƯ · VIEW 5 — Dữ liệu PR/PO (bảng vat_tu, 1 dòng = 1 PR line): API /api/vat-tu/du-lieu/*
//   GET du-lieu/khoi        số gom (nhóm × ĐVT × trạng thái × cờ lỗi) theo bộ lọc NỀN (nhom, ma, ct, q, hien) + số toàn bảng.
//                           Trạng thái / lỗi / ĐVT do giao diện tự lọc trên khối gom (~1 nghìn dòng) => bấm hình không gọi lại.
//   GET du-lieu/dong        từng dòng theo ĐỦ bộ lọc (thêm tt, loi, dvt), phân trang + sắp xếp ở SQL; xuất file gọi từng
//                           trang 5.000 dòng với cot = cột cần (hàm Vercel giới hạn cỡ trả lời ~4,5 MB).
//   GET du-lieu/cong-trinh  danh sách mã CT (TrackingNo) cho ô lọc
// Bộ lọc: hien = 'huy' (bật hiện dòng HỦY; mặc định ẩn, lọc thẳng trạng thái huy thì tự hiện) · tt (khoá TT_GOM) · loi (khoá LOI, nhiều khoá cách phẩy = dòng có ÍT NHẤT 1 lỗi) · dvt (nhiều ĐVT cách phẩy; '' hoặc
// '~' = không ghi ĐVT) · q: số ≥ 10 chữ số so đúng PR / PO / mã, còn lại tìm chữ · tu / den: khoảng ngày PR 'YYYY-MM-DD' (lọc nền)
// · bac: bậc tuổi 0–4, nhiều bậc cách phẩy (BAC_TUOI; chưa mua theo tuổi PR, quá hạn theo số ngày quá hạn). Chọn nhiều 28/11/2026:
// loi / dvt / bac đọc thành mảng đã sắp xếp (khoá cache không phụ thuộc thứ tự chọn), URL cũ 1 giá trị vẫn đọc như trước. Không có quyền giá: bỏ cột tiền / NCC / cờ quy đổi giá bê tông (khoá betong117; cờ sấy dm³ sayDm3 vẫn giữ) SAU cache, không cho lọc / xếp theo chúng.
//
// 27/11/2026 thiết kế lại: bỏ cờ thieuPo (trùng 100% trạng thái 'dongKhongPo'), bỏ qua14 / qua180 (chuyển sang bậc tuổi), thiếu
// mã tách 'thieuMa' (nhóm có mã) / 'khongMa' (nhóm 499 Vật tư khác, 117 VLXD mua ngoài — thông tin), nhận vượt chỉ khi > 5%,
// poTrong chỉ dòng có PO đang về, thieuGia chỉ dòng có PO (trừ chưa mua). Khối gom thêm chiều bậc tuổi.
// 02/12/2026 (người dùng chốt "hiện đầy đủ theo file"): bỏ ẩn nhóm 806 Gia công, dải 4xx (401–422 CCDC / thiết bị) và mã đầu 800;
// chỉ còn ẩn mặc định dòng HỦY => số dòng mặc định = toàn bảng vat_tu trừ HỦY.
// ============================================================================

/** Khoá lọc trạng thái (URL tt) => trạng thái của sqlTrangThai; dangVe = mọi loại đang về.
 *  02/12/2026: tách giaCong khỏi khac (khac chỉ còn tạm dừng); thêm khoá phụ dongThieu5 (đóng thiếu ≥ 5%, xem docLocDong) và nhận
 *  cả trạng thái gốc (vd tamDung, motPhan — link từ mục khác). Khối gom trả trạng thái gốc nên không đổi cache khối. */
export const TT_GOM: Record<string, readonly TrangThaiPr[]> = {
  ...Object.fromEntries(TRANG_THAI.map(t => [t, [t]])), // trạng thái gốc; khoá gom bên dưới đè lên (dungHen = gồm cả motPhan)
  chuaMua: ['chuaMua'], choNhuCau: ['choNhuCau'], dungHen: ['dungHen', 'motPhan'], tre: ['tre'], nhuCau: ['theoNhuCau'],
  ccld: ['ccld'], giaCong: ['giaCong'], khac: ['tamDung'],
  veDu: ['du'], dongThieu: ['dongThieu'], dongKhongPo: ['dongKhongPo'], huy: ['huy'], dangVe: TT_DANG_VE,
  dongThieu5: ['dongThieu'],
};
/** Nhóm không bao giờ có mã SAP (mua ngoài): thiếu mã ở đây là thông tin, không phải lỗi */
export const NHOM_KHONG_MA = ['499', '117'] as const;
/** Nhận vượt coi là thật khi đã nhận > yêu cầu × hệ số này (dưới đó là sai số làm tròn) */
export const NGUONG_VUOT = 1.05;
/** Lỗi dữ liệu: bit + điều kiện SQL trên dòng đã tính (bí danh b, $1 = hôm nay). Bit 4 / 64 / 128 đã bỏ (thieuPo, qua14, qua180). */
export const LOI: Record<string, { bit: number; sql: string }> = {
  thieuMa: { bit: 1, sql: `b.ma IS NULL AND b.ma_nhom NOT IN (${DS_SQL(NHOM_KHONG_MA)})` },
  khongMa: { bit: 2048, sql: `b.ma IS NULL AND b.ma_nhom IN (${DS_SQL(NHOM_KHONG_MA)})` },
  nhanVuot: { bit: 2, sql: `b.so_luong_da_nhan_sap > b.so_luong_yeu_cau * ${NGUONG_VUOT}` },
  /** Dòng đã QUY ĐỔI đơn vị (TẠM, server/heSoGiaVatTu.ts), 2 cờ tách theo quyền xem (02/12/2026):
   *  - betong117: bê tông 117 / 499 chia ĐƠN GIÁ 1.000 — lộ mức giá => chỉ người có quyền giá (BIT_GIA).
   *  - sayDm3: sấy gỗ 806 ghi SL theo dm³, chia SL + thành tiền 1.000 (cột he_so_sl của sqlNguon) — SL đã chia thì người KHÔNG có
   *    quyền giá cũng thấy => cờ này ai cũng xem / lọc được.
   *  Nhãn hiển thị ở frontend VatTu/DuLieu/xuLy.ts. */
  betong117: { bit: 8, sql: `${sqlHeSoGia('b')} <> 1` },
  sayDm3: { bit: 32768, sql: `b.he_so_sl <> 1` },
  thieuTracking: { bit: 16, sql: `NULLIF(btrim(b.trackingno), '') IS NULL` },
  poTrong: { bit: 32, sql: `b.so_po IS NOT NULL AND NULLIF(btrim(b.tinh_trang_po), '') IS NULL AND b.tt IN (${DS_SQL(TT_DANG_VE)})` },
  thieuGia: { bit: 1024, sql: `b.so_po IS NOT NULL AND b.tt NOT IN ('chuaMua','choNhuCau') AND COALESCE(b.don_gia, 0) = 0` },
  /** Về đủ mà không ghi ngày thực tế về: mục Đặt – Mua không tính được % kịp ngày cần (= du_khong_ngay của vtDatMua) — 27/11/2026 */
  khongNgayVe: { bit: 16384, sql: `b.tt = 'du' AND b.ngay_thuc_te_ve IS NULL` },
};
/** Bậc tuổi (ngày): chưa mua / chờ nhu cầu theo tuổi PR; trễ / theo nhu cầu quá hạn theo số ngày quá hạn; dòng khác = -1 */
export const BAC_TUOI = [14, 30, 90, 180] as const;
const SO_NGAY_BAC = `(CASE WHEN b.tt IN ('chuaMua','choNhuCau') THEN $1::date - b.ngay_pr WHEN b.tt IN ('tre','theoNhuCau') THEN $1::date - b.han END)`;
export const SQL_BAC = `(CASE WHEN ${SO_NGAY_BAC} IS NULL THEN -1 ${BAC_TUOI.map((n, i) => `WHEN ${SO_NGAY_BAC} <= ${n} THEN ${i}`).join(' ')} ELSE ${BAC_TUOI.length} END)`;
/** Không đơn giá, kể cả dòng chưa mua (cho câu "n dòng tính 0 đồng") */
const BIT_KHONG_GIA = 256;
/** Đóng chưa nhận đủ: phần thiếu dưới 5% coi là sai số làm tròn (cùng ngưỡng nhận vượt) */
export const NGUONG_THIEU = 0.95;
/** Cờ phụ của dòng 'dongThieu' (không phải lỗi, không lọc được): thiếu < 5% / chưa nhận gì — 27/11/2026 */
export const CO_DONG_THIEU = {
  thieuNho: { bit: 4096, sql: `b.tt = 'dongThieu' AND b.so_luong_yeu_cau > 0 AND COALESCE(b.so_luong_da_nhan_sap, 0) >= b.so_luong_yeu_cau * ${NGUONG_THIEU}` },
  chuaNhan: { bit: 8192, sql: `b.tt = 'dongThieu' AND COALESCE(b.so_luong_da_nhan_sap, 0) <= 0` },
} as const;
const SQL_MASK = [
  ...Object.values(LOI).map(x => `CASE WHEN ${x.sql} THEN ${x.bit} ELSE 0 END`),
  `CASE WHEN COALESCE(b.don_gia, 0) = 0 THEN ${BIT_KHONG_GIA} ELSE 0 END`,
  ...Object.values(CO_DONG_THIEU).map(x => `CASE WHEN ${x.sql} THEN ${x.bit} ELSE 0 END`),
].join(' + ');
/** Cờ lộ mức giá => chỉ người có quyền giá */
const BIT_GIA = LOI.betong117.bit;

/** Phần bật hiện được: chỉ còn dòng HỦY (02/12/2026) */
export const HIEN = ['huy'] as const;
/** Khoá cũ (trước 02/12/2026: 806 / 4xx / 800, '401' trước 27/11) — giao diện cũ còn mở có thể gửi: nhận rồi bỏ qua vì nay luôn hiện */
const HIEN_CU = ['806', '4xx', '800', '401'];
export interface LocNen { nhom: string[]; ma: string[]; ct: string[]; so: string[]; chu: string[]; hien: string[]; tu: string | null; den: string | null }
/** loi / bac: [] = không lọc; dvt: null = không lọc, '' trong mảng = dòng không ghi ĐVT */
export interface LocDong extends LocNen {
  tt: TrangThaiPr[]; loi: string[]; dvt: string[] | null; bac: number[];
  /** tt có dongThieu5 mà không khoá nào khác lấy cả dòng đóng thiếu: bỏ dòng thiếu < 5% (cờ thieuNho) — 02/12/2026. Chỉ có khi true
   *  (khoá cache / so bộ lọc mặc định không đổi) */
  thieuLon?: true;
}
/** Ký hiệu "không ghi ĐVT" trong danh sách nhiều ĐVT (dvt=M,~) — 1 mình '' vẫn nhận như URL cũ */
export const DVT_TRONG = '~';
/** dvt của URL => danh sách ĐVT đã sắp xếp; undefined = không lọc; null = sai */
export const docDvt = (v: unknown): string[] | null | undefined => {
  if (v === undefined) return undefined;
  const ds = Array.isArray(v) ? v : [v];
  const ra = new Set<string>();
  for (const x of ds) {
    if (typeof x !== 'string' || x.length > 420) return null;
    for (const p of x.split(',')) {
      const t = p.trim();
      if (t.length > 20) return null;
      ra.add(t === DVT_TRONG ? '' : t);
    }
  }
  return ra.size > 20 ? null : [...ra].sort();
};
const laNgay = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));

const SO_TU = 800;
/** Ô tìm: số ≥ 10 chữ số (PR / PO / mã / mã nhà máy) so đúng, bỏ số 0 đầu và '.0' đuôi khi dán từ Excel; còn lại tìm chữ (NFC) */
export const tachTim = (q: string): { so: string[]; chu: string[] } | null => {
  const so = new Set<string>(), chu = new Set<string>();
  const tu = q.split(/[\s,;]+/).filter(Boolean);
  if (tu.length > SO_TU) return null;
  for (const t of tu) {
    const m = /^0*(\d{10,15})(?:\.0+)?$/.exec(t);
    if (m) so.add(m[1]); else chu.add(t.normalize('NFC'));
  }
  return chu.size > 12 ? null : { so: [...so].sort(), chu: [...chu].sort() };
};

type Query = Record<string, unknown>;
export const docLocNen = (q: Query): LocNen => {
  const nhom = docThamSoNhom(q.nhom), ma = docThamSoMa(q.ma), ct = docDanhSach(q.ct, 100, 100), hien = docDanhSach(q.hien, 4, 5);
  if (!nhom) throw new LoiThamSo('Nhóm SAP không hợp lệ');
  if (!ma) throw new LoiThamSo('Danh sách mã SAP không hợp lệ (tối đa 500 mã)');
  if (!ct) throw new LoiThamSo('Danh sách công trình không hợp lệ');
  if (!hien || hien.some(h => !(HIEN as readonly string[]).includes(h) && !HIEN_CU.includes(h))) throw new LoiThamSo('Phần hiện thêm không hợp lệ');
  let tim: { so: string[]; chu: string[] } | null = { so: [], chu: [] };
  if (q.q !== undefined && q.q !== '') {
    tim = typeof q.q === 'string' && q.q.length <= 12000 ? tachTim(q.q) : null;
    if (!tim) throw new LoiThamSo(`Ô tìm quá dài (tối đa ${SO_TU} số PR / PO / mã, 12 từ chữ)`);
  }
  const ngay = (v: unknown, ten: string) => {
    if (v === undefined || v === '') return null;
    if (!laNgay(v)) throw new LoiThamSo(`Ngày ${ten} không hợp lệ`);
    return v;
  };
  const tu = ngay(q.tu, 'từ'), den = ngay(q.den, 'đến');
  if (tu && den && tu > den) throw new LoiThamSo('Ngày "từ" sau ngày "đến"');
  return { nhom, ma, ct, hien: hien.filter(h => !HIEN_CU.includes(h)), ...tim, tu, den };
};
export const docLocDong = (q: Query, coGia: boolean): LocDong => {
  const khoa = docDanhSach(q.tt, 20, 20);
  if (!khoa || khoa.some(k => !Object.hasOwn(TT_GOM, k))) throw new LoiThamSo('Trạng thái không hợp lệ');
  const loi = docDanhSach(q.loi, 20, 20);
  if (!loi || loi.some(k => !Object.hasOwn(LOI, k))) throw new LoiThamSo('Lỗi dữ liệu không hợp lệ');
  if (loi.includes('betong117') && !coGia) throw new LoiThamSo('Bạn chưa có quyền xem giá để lọc lỗi này');
  const dvt = docDvt(q.dvt);
  if (dvt === null) throw new LoiThamSo('ĐVT không hợp lệ');
  const bacChu = docDanhSach(q.bac, 10, 5), bac = (bacChu ?? []).map(Number);
  if (!bacChu || bac.some(b => !(Number.isInteger(b) && b >= 0 && b <= BAC_TUOI.length))) throw new LoiThamSo('Bậc tuổi không hợp lệ');
  const thieuLon = khoa.includes('dongThieu5') && !khoa.filter(k => k !== 'dongThieu5').some(k => TT_GOM[k].includes('dongThieu'));
  return {
    ...docLocNen(q), tt: [...new Set(khoa.flatMap(k => TT_GOM[k]))].sort(), loi: [...loi].sort(), dvt: dvt ?? null,
    bac: [...new Set(bac)].sort((a, b) => a - b), ...(thieuLon ? { thieuLon: true as const } : {}),
  };
};

const thoatRe = (s: string) => s.replace(/[\\^$.|?*+()[\]{}]/g, m => `\\${m}`);
/**
 * Điều kiện trên dòng đã tính (bí danh b; $1 = hôm nay, tham số thêm đẩy vào params), tách 2 phần (01/12/2026, tối ưu tốc độ):
 *   truoc = chỉ dùng cột rẻ (nhóm, mã, CT, ngày PR, ô tìm, ĐVT) => đẩy xuống lúc quét vat_tu, dòng bị loại khỏi phải tính trạng thái;
 *   sau   = dùng trạng thái tt / hạn (HỦY, tt, lỗi, bậc tuổi) => chạy trên dòng đã tính tt MỘT lần (xem sqlNguonTinh).
 */
export const dieuKienTach = (l: LocNen & Partial<LocDong>, params: unknown[]): { truoc: string[]; sau: string[] } => {
  const p = (v: unknown) => `$${params.push(v)}`;
  const dk: string[] = [], sau: string[] = [];
  if (l.nhom.length) dk.push(`b.ma_nhom = ANY(${p(l.nhom)}::text[])`);
  if (l.ma.length) dk.push(`b.ma = ANY(${p(l.ma)}::text[])`);
  if (l.ct.length) dk.push(`COALESCE(NULLIF(btrim(b.trackingno), ''), '-') = ANY(${p(l.ct)}::text[])`);
  if (l.tu) dk.push(`b.ngay_pr >= ${p(l.tu)}::date`);
  if (l.den) dk.push(`b.ngay_pr <= ${p(l.den)}::date`);
  // Tên vật tư có ô dạng NFD (~200 dòng) nên chuẩn NFC trước khi so.
  // Các số nối OR; các từ chữ nối AND; hai loại nối OR. Chữ so bằng lớp hoa / thường (DB locale C, ILIKE không biết chữ có dấu)
  const tim: string[] = [];
  if (l.so.length) {
    const x = p(l.so);
    // Mã nhà máy cũng là số 13 chữ số (một ô có thể ghi nhiều mã)
    tim.push(`b.so_pr_txt = ANY(${x}::text[]) OR b.so_po_txt = ANY(${x}::text[]) OR b.ma = ANY(${x}::text[])
      OR (b.ma_nha_may IS NOT NULL AND regexp_split_to_array(b.ma_nha_may, '[^0-9]+') && ${x}::text[])`);
  }
  if (l.chu.length) {
    tim.push(l.chu.map(c => {
      const x = p(khongPhanBietHoa(thoatRe(c)));
      // Số ngắn (kích thước '10', '18') chỉ tìm trong tên / code; còn lại tìm cả mã nhà máy và một phần PR / PO / mã
      const cot = ['normalize(b.ten_vat_tu, NFC)', 'b.code_vat_lieu', ...(/^\d{1,4}$/.test(c) ? [] : ['b.ma_nha_may', 'b.so_pr_txt', 'b.so_po_txt', 'b.ma'])];
      return `(${cot.map(k => `${k} ~ ${x}`).join(' OR ')})`;
    }).join(' AND '));
  }
  if (tim.length) dk.push(`(${tim.map(t => `(${t})`).join(' OR ')})`);
  if (l.dvt) dk.push(`COALESCE(btrim(b.dvt), '') = ANY(${p(l.dvt)}::text[])`);
  if (!l.hien.includes('huy') && !l.tt?.includes('huy')) sau.push(`b.tt <> 'huy'`);
  if (l.tt?.length) sau.push(`b.tt = ANY(${p(l.tt)}::text[])`);
  // Đóng thiếu ≥ 5% (khoá dongThieu5): bỏ dòng thiếu < 5% — cùng điều kiện cờ thieuNho của mặt nạ (NULL = không phải thiếu nhỏ)
  if (l.thieuLon) sau.push(`NOT COALESCE(${CO_DONG_THIEU.thieuNho.sql}, false)`);
  // Nhiều lỗi: dòng có ít nhất 1 lỗi đã chọn (OR) — khớp locKhoi phía giao diện (mặt nạ cờ)
  if (l.loi?.length) sau.push(`(${l.loi.map(k => `(${LOI[k].sql})`).join(' OR ')})`);
  if (l.bac?.length) sau.push(`${SQL_BAC} = ANY(${p(l.bac)}::int[])`);
  return { truoc: dk, sau };
};
const where = (dk: string[]) => (dk.length ? `WHERE ${dk.join(' AND ')}` : '');
/** Cả 2 phần điều kiện trong 1 WHERE (đọc / test; câu chạy dùng sqlNguonTinh) */
export const dieuKien = (l: LocNen & Partial<LocDong>, params: unknown[]): string => {
  const { truoc, sau } = dieuKienTach(l, params);
  return where([...truoc, ...sau]);
};
/**
 * Nguồn đã tính + lọc (bí danh b) — 01/12/2026. sqlNguon dùng như CTE thường thì Postgres chép nguyên biểu thức trạng thái
 * (hàng chục regex) vào MỖI chỗ dùng b.tt / b.han: mặt nạ lỗi, bậc tuổi, bộ lọc… => 1 dòng tính tt ~20 lần (khối gom mặc
 * định đo 3–17 s, có lúc quá trần 15 s => 500). OFFSET 0 chặn gộp truy vấn con => tt / han tính đúng 1 lần cho mỗi dòng đã
 * qua lọc rẻ; lọc theo tt chạy ở ngoài. Kết quả y hệt (chỉ đổi chỗ tính).
 */
export const sqlNguonTinh = (l: LocNen & Partial<LocDong>, params: unknown[]): string => {
  const { truoc, sau } = dieuKienTach(l, params);
  return `SELECT * FROM (SELECT * FROM (${sqlNguon('$1::date')}) b ${where(truoc)} OFFSET 0) b ${where(sau)}`;
};

// ---------------------------------------------------------------------------
// KHỐI GOM
// ---------------------------------------------------------------------------
/** [nhóm, ĐVT, trạng thái (chỉ số), cờ lỗi, bậc tuổi (-1..4), số dòng, SL yêu cầu, đã nhận, còn lại ≥ 0, | tiền PR, tiền đã nhận,
 *  tiền còn lại] (triệu) */
export type DongKhoi = number[];
export const SO_COT_KHONG_TIEN = 9;
export interface Khoi {
  nhom: string[]; dvt: string[]; tt: string[]; dong: DongKhoi[];
  /** Tiền còn lại (triệu) của 10 dòng đang về lớn nhất theo bộ lọc nền — chỉ người có quyền giá */
  top10?: number | null;
}
export interface ToanBang {
  tong: number; huy: number;
  /** Dòng trống trong file: không ngày PR, không mã, không ĐVT */
  dongRac: number;
  /** Dòng có PO đang về (TT_DANG_VE) và số trong đó trống tình trạng PO */
  dangVe: number; poTrong: number;
  prTu: string | null; prDen: string | null;
}
const so = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const tron = (v: unknown, le: number): number => Math.round(so(v) * 10 ** le) / 10 ** le;

/** Câu khối gom (params: $1 = hôm nay, tham số lọc nối tiếp) */
export const sqlKhoi = (l: LocNen, params: unknown[]): string => {
  const conLai = 'GREATEST(COALESCE(b.so_luong_con_lai, 0), 0)';
  return `WITH f AS MATERIALIZED (SELECT b.*, ${SQL_MASK} AS co, ${SQL_BAC} AS bac, ${conLai} * b.don_gia_dc / 1e6 AS gt_con FROM (${sqlNguonTinh(l, params)}) b)
     SELECT b.ma_nhom, COALESCE(btrim(b.dvt), '') AS dvt, b.tt, b.co, b.bac, COUNT(*) AS n, SUM(b.so_luong_yeu_cau) AS yc,
            SUM(b.so_luong_da_nhan_sap) AS nhan, SUM(${conLai}) AS con, SUM(b.thanh_tien_dc) / 1e6 AS tien,
            SUM(b.so_luong_da_nhan_sap * b.don_gia_dc) / 1e6 AS tien_nhan, SUM(b.gt_con) AS tien_con,
            (SELECT SUM(gt_con) FROM (SELECT gt_con FROM f WHERE tt IN (${DS_SQL(TT_DANG_VE)}) AND gt_con > 0 ORDER BY gt_con DESC LIMIT 10) t) AS top10
     FROM f b GROUP BY 1, 2, 3, 4, 5 ORDER BY 1, 2, 3, 4, 5`;
};
export const tinhKhoi = async (l: LocNen, homNay: string, chay: Chay = chayVt): Promise<Khoi> => {
  const params: unknown[] = [homNay];
  const r = await chay(sqlKhoi(l, params), params);
  const ra: Khoi = { nhom: [], dvt: [], tt: [...TRANG_THAI], dong: [], top10: null };
  const cho = (ds: string[], bd: Map<string, number>, v: string) => {
    let i = bd.get(v);
    if (i === undefined) { i = ds.push(v) - 1; bd.set(v, i); }
    return i;
  };
  const bn = new Map<string, number>(), bd = new Map<string, number>();
  for (const x of r.rows as Array<Record<string, unknown>>) {
    if (ra.top10 === null && x.top10 !== null && x.top10 !== undefined) ra.top10 = tron(x.top10, 3);
    ra.dong.push([
      cho(ra.nhom, bn, String(x.ma_nhom)), cho(ra.dvt, bd, String(x.dvt)), ra.tt.indexOf(String(x.tt)), so(x.co), so(x.bac), so(x.n),
      tron(x.yc, 3), tron(x.nhan, 3), tron(x.con, 3), tron(x.tien, 3), tron(x.tien_nhan, 3), tron(x.tien_con, 3),
    ]);
  }
  return ra;
};
/** Bỏ 3 cột tiền + cờ bê tông (bản mới, không sửa cache) */
export const boTienKhoi = (k: Khoi): Khoi => ({
  ...k, top10: null, dong: k.dong.map(d => d.slice(0, SO_COT_KHONG_TIEN).map((v, i) => (i === 3 ? v & ~BIT_GIA : v))),
});
/** Số toàn bảng (kể cả HỦY); trống tình trạng PO đo đúng định nghĩa cờ poTrong (dòng có PO đang về) */
export const SQL_TOAN_BANG = () => `WITH b AS (SELECT * FROM (${sqlNguon('$1::date')}) b OFFSET 0)
     SELECT COUNT(*) AS tong, COUNT(*) FILTER (WHERE b.tt = 'huy') AS huy,
            COUNT(*) FILTER (WHERE b.ngay_pr IS NULL AND b.ma IS NULL AND NULLIF(btrim(b.dvt), '') IS NULL) AS rac,
            COUNT(*) FILTER (WHERE b.so_po IS NOT NULL AND b.tt IN (${DS_SQL(TT_DANG_VE)})) AS dang_ve,
            COUNT(*) FILTER (WHERE ${LOI.poTrong.sql}) AS po_trong,
            to_char(MIN(b.ngay_pr), 'YYYY-MM-DD') AS tu, to_char(MAX(b.ngay_pr), 'YYYY-MM-DD') AS den
     FROM b`;
export const tinhToanBang = async (homNay: string, chay: Chay = chayVt): Promise<ToanBang> => {
  const r = await chay(SQL_TOAN_BANG(), [homNay]);
  const x = (r.rows[0] ?? {}) as Record<string, unknown>;
  return {
    tong: so(x.tong), huy: so(x.huy), dongRac: so(x.rac),
    dangVe: so(x.dang_ve), poTrong: so(x.po_trong), prTu: (x.tu as string) ?? null, prDen: (x.den as string) ?? null,
  };
};

// ---------------------------------------------------------------------------
// DÒNG
// ---------------------------------------------------------------------------
const chuTrong = (c: string) => `NULLIF(btrim(b.${c}), '')`;
const ngay = (c: string) => `to_char(${c}, 'YYYY-MM-DD')`;
const TUOI = `CASE WHEN b.tt IN (${DS_SQL(TT_CON_CHO)}) THEN $1::date - b.ngay_pr END`;
const TRE = `CASE WHEN b.tt IN ('tre','theoNhuCau') THEN $1::date - b.han END`;
/** Tiền còn lại (triệu) = SL còn lại ≥ 0 × đơn giá — cùng cách tính tiền còn của khối gom */
const TIEN_CON = 'GREATEST(COALESCE(b.so_luong_con_lai, 0), 0) * b.don_gia_dc / 1e6';
/** Cột trả về: sql, biểu thức xếp (mặc định = sql), gia = chỉ người có quyền giá. Khoá khớp frontend VatTu/DuLieu/cot.ts */
export const COT: Record<string, { sql: string; xep?: string; gia?: true }> = {
  id: { sql: 'b.id' }, ma: { sql: 'b.ma' }, ten: { sql: 'b.ten_vat_tu' }, tt: { sql: 'b.tt' }, nhom: { sql: 'b.ma_nhom' },
  ct: { sql: chuTrong('trackingno') }, tenCt: { sql: chuTrong('ten_cong_trinh') },
  pr: { sql: 'b.so_pr_txt', xep: 'b.so_pr' }, line: { sql: 'b.pr_line' }, po: { sql: 'b.so_po_txt', xep: 'b.so_po' },
  ncc: { sql: chuTrong('nha_cung_cap'), gia: true },
  ngayPr: { sql: ngay('b.ngay_pr'), xep: 'b.ngay_pr' }, ngayCan: { sql: ngay('b.ngay_can_vat_tu'), xep: 'b.ngay_can_vat_tu' },
  han: { sql: ngay('b.han'), xep: 'b.han' }, ngayDk: { sql: ngay('b.ngay_du_kien_giao_hang_pmh_nhap'), xep: 'b.ngay_du_kien_giao_hang_pmh_nhap' },
  ngayVe: { sql: ngay('b.ngay_thuc_te_ve'), xep: 'b.ngay_thuc_te_ve' }, ngayVeKho: { sql: ngay('b.ngay_ve'), xep: 'b.ngay_ve' },
  tuoi: { sql: TUOI }, tre: { sql: TRE }, dvt: { sql: "COALESCE(btrim(b.dvt), '')" },
  yc: { sql: 'b.so_luong_yeu_cau' }, nhan: { sql: 'b.so_luong_da_nhan_sap' }, conLai: { sql: 'b.so_luong_con_lai' },
  khoBao: { sql: chuTrong('sl_hang_ve_thuc_te') },
  donGia: { sql: 'b.don_gia_dc / 1e6', gia: true }, thanhTien: { sql: 'b.thanh_tien_dc / 1e6', gia: true },
  tienCon: { sql: TIEN_CON, gia: true },
  trangThai: { sql: chuTrong('trang_thai') }, trangThaiSap: { sql: chuTrong('trang_thai_sap') }, ttPo: { sql: chuTrong('tinh_trang_po') },
  ghiChuPo: { sql: chuTrong('ghi_chu_tinh_trang_po') }, itemNote: { sql: chuTrong('item_note_pr') }, teamNote: { sql: chuTrong('team_pr_note') },
  nguoiYc: { sql: chuTrong('nguoi_yeu_cau') }, nguoiTao: { sql: chuTrong('nguoi_tao') }, maNm: { sql: chuTrong('ma_nha_may') },
  codeVl: { sql: chuTrong('code_vat_lieu') }, co: { sql: SQL_MASK },
  /** Cột "Lỗi" để hiện / xuất: cùng mặt nạ cờ, giao diện đổi ra nhãn chữ */
  loi: { sql: SQL_MASK },
};
export const DS_COT = Object.keys(COT);
const CO_TRANG_CACHE = 200, CO_TRANG_MAX = 5000;

export interface ThamSoDong { sap: string; giam: boolean; trang: number; co: number; cot: string[] }
export const docThamSoDong = (q: Query, coGia: boolean): ThamSoDong => {
  // Mặc định: dòng treo nhiều tiền nhất (có quyền giá), không thì dòng trễ lâu nhất (rồi PR cũ nhất)
  const sap = q.sap === undefined || q.sap === '' ? (coGia ? 'tienCon' : 'tre') : String(q.sap);
  // co / id không phải cột hiện (xếp theo cờ làm lộ cờ bê tông với người không có quyền giá)
  if (!Object.hasOwn(COT, sap) || sap === 'co' || sap === 'loi' || sap === 'id' || (COT[sap].gia && !coGia)) throw new LoiThamSo('Cột sắp xếp không hợp lệ');
  const trang = q.trang === undefined ? 1 : Number(q.trang), co = q.co === undefined ? 100 : Number(q.co);
  if (!Number.isInteger(trang) || trang < 1 || trang > 100000) throw new LoiThamSo('Số trang không hợp lệ');
  if (!Number.isInteger(co) || co < 1 || co > CO_TRANG_MAX) throw new LoiThamSo('Cỡ trang không hợp lệ');
  const xin = docDanhSach(q.cot, 60, 20);
  if (!xin || xin.some(c => !Object.hasOwn(COT, c))) throw new LoiThamSo('Cột không hợp lệ');
  return { sap, giam: q.chieu !== 'tang', trang, co, cot: xin.length ? xin : DS_COT };
};
export interface KetQuaDong { tong: number; soMa: number; cot: string[]; dong: unknown[][] }

export const sqlDong = (l: LocDong, t: ThamSoDong, params: unknown[]): string => {
  const nguon = sqlNguonTinh(l, params);
  const x = COT[t.sap].xep ?? COT[t.sap].sql;
  // json_build_array tối đa 100 đối số; xếp thêm id cho thứ tự cố định giữa các trang
  return `WITH f AS MATERIALIZED (${nguon})
    SELECT (SELECT COUNT(*) FROM f) AS tong, (SELECT COUNT(DISTINCT ma) FROM f) AS so_ma,
           COALESCE((SELECT json_agg(d) FROM (
             SELECT json_build_array(${t.cot.map(c => COT[c].sql).join(', ')}) AS d FROM f b
             ORDER BY ${x} ${t.giam ? 'DESC' : 'ASC'} NULLS LAST,${t.sap === 'tre' ? ` ${TUOI} DESC NULLS LAST,` : ''} b.ngay_pr DESC NULLS LAST, b.id DESC
             LIMIT $${params.push(t.co)} OFFSET $${params.push((t.trang - 1) * t.co)}) p), '[]'::json) AS dong`;
};
export const tinhDong = async (l: LocDong, t: ThamSoDong, homNay: string, chay: Chay = chayVt): Promise<KetQuaDong> => {
  const params: unknown[] = [homNay];
  const r = await chay(sqlDong(l, t, params), params);
  const x = r.rows[0] as { tong: unknown; so_ma: unknown; dong: unknown[][] };
  return { tong: so(x.tong), soMa: so(x.so_ma), cot: t.cot, dong: x.dong };
};
/** Bỏ cột tiền / NCC + cờ bê tông (bản mới, không sửa cache) */
export const boGiaDong = (k: KetQuaDong): KetQuaDong => {
  const giu = k.cot.map((c, i) => (COT[c].gia ? -1 : i)).filter(i => i >= 0);
  const co = new Set([k.cot.indexOf('co'), k.cot.indexOf('loi')].filter(i => i >= 0));
  return { ...k, cot: giu.map(i => k.cot[i]), dong: k.dong.map(d => giu.map(i => (co.has(i) ? so(d[i]) & ~BIT_GIA : d[i]))) };
};

// ---------------------------------------------------------------------------
// ROUTE
// ---------------------------------------------------------------------------
const cacheKhoi = createCache<Khoi>(30), cacheToanBang = createCache<ToanBang>(1), cacheDong = createCache<KetQuaDong>(60);
export interface CongTrinhDl { ct: string; ten: string | null; n: number }
const cacheCt = createCache<CongTrinhDl[]>(1);
const pbVatTu = (pb: PhienBanVt) => pb.capNhat.vat_tu ?? '';
/**
 * Cache chung trong DB (api_result_cache, mọi instance Vercel) — 01/12/2026: CHỈ cho bộ lọc mặc định lúc mở trang (khoá
 * là hằng + cột xếp thuộc danh sách COT => số dòng cache có hạn, tham số tuỳ ý không đẻ thêm dòng). Kết quả lưu là bản
 * ĐỦ cột tiền; cắt theo quyền giá sau cache như cũ. Phiên bản = lần nạp vat_tu + hôm nay (trạng thái / tuổi theo ngày).
 */
/** /2 (02/12/2026): bỏ ẩn 806 / 4xx / 800 — số khối / dòng / toàn bảng đổi */
/** /3 (02/12/2026): sấy gỗ 806 ghi SL theo dm³ chia 1.000 SL + tiền. /4: cờ sấy tách riêng (sayDm3, bit 32768) khỏi betong117 */
const KHOA_CHUNG = 'vat-tu/du-lieu/4';
const NEN_MAC_DINH = JSON.stringify(docLocNen({}));
/** Cỡ trang bảng dòng của giao diện (BangDong CO_TRANG) */
const CO_TRANG_GIAO_DIEN = 100;

dangKyVt('du-lieu/khoi', [5], async ({ query, homNay, coGia, pb }) => {
  const l = docLocNen(query), v = `${pbVatTu(pb)}|${homNay}`, khoa = JSON.stringify(l);
  // 2 câu độc lập: chạy song song (trước nối đuôi)
  const [khoi, toanBang] = await Promise.all([
    cachedByVersions(cacheKhoi, khoa, [], () => tinhKhoi(l, homNay), v, khoa === NEN_MAC_DINH ? `${KHOA_CHUNG}/khoi` : '', false),
    cachedByVersions(cacheToanBang, 'tb', [], () => tinhToanBang(homNay), v, `${KHOA_CHUNG}/toan-bang`, false),
  ]);
  return { capNhat: pb.capNhat.vat_tu, homNay, coGia, toanBang, khoi: coGia ? khoi : boTienKhoi(khoi) };
});

dangKyVt('du-lieu/dong', [5], async ({ query, homNay, coGia, pb }) => {
  const l = docLocDong(query, coGia), t = docThamSoDong(query, coGia);
  const tinh = () => tinhDong(l, t, homNay);
  // Trang 1 của bộ lọc mặc định (mở trang): thêm cache chung, khoá theo cột xếp (thuộc COT) + chiều
  const macDinh = t.trang === 1 && t.co === CO_TRANG_GIAO_DIEN && t.cot === DS_COT && JSON.stringify(l) === JSON.stringify(docLocDong({}, coGia));
  // Trang lớn (xuất file) không giữ trong bộ nhớ
  const kq = t.co > CO_TRANG_CACHE ? await tinh()
    : await cachedByVersions(cacheDong, JSON.stringify([l, t]), [], tinh, `${pbVatTu(pb)}|${homNay}`,
      macDinh ? `${KHOA_CHUNG}/dong/${t.sap}/${t.giam ? 'giam' : 'tang'}` : '', false);
  return { capNhat: pb.capNhat.vat_tu, homNay, coGia, trang: t.trang, co: t.co, ...(coGia ? kq : boGiaDong(kq)) };
});

export const tinhCongTrinh = async (chay: Chay = chayVt): Promise<CongTrinhDl[]> => {
  const r = await chay(
    `SELECT COALESCE(NULLIF(btrim(trackingno), ''), '-') AS ct, MAX(btrim(ten_cong_trinh)) AS ten, COUNT(*) AS n FROM vat_tu GROUP BY 1 ORDER BY 1`, []);
  return (r.rows as Array<Record<string, unknown>>).map(x => ({ ct: String(x.ct), ten: (x.ten as string) || null, n: so(x.n) }));
};
dangKyVt('du-lieu/cong-trinh', [5], async ({ pb }) => ({
  ct: await cachedByVersions(cacheCt, 'ct', [], () => tinhCongTrinh(), pbVatTu(pb), `${KHOA_CHUNG}/cong-trinh`, false),
}));
