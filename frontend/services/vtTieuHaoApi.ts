// Kiểu kết quả /api/vat-tu/v3/* (view 3 Tiêu hao) — khớp backend/src/routes/vtTieuHao.ts. Gọi bằng useTaiVatTu (VatTu/chung).
// Số đo: có quyền giá = triệu đồng; không có = số dòng chứng từ (ve / ma3 = số mã).
import type { DongChungTu } from './vatTuApi';

export interface NhomTH {
  ten: string;
  th: number[]; hh: number[]; cg: number[]; z: number[];
  /** Phần của cg thuộc lệnh MỚI (lần xuất đầu < tuoiLenh ngày); cg - cgm = lệnh cũ + không lệnh */
  cgm: number[];
  /** Tiêu hao từ ngày 1 tới cùng ngày: 3 tháng đủ + tháng đang chạy */
  n22: number[];
  /** ve: null = không quyền giá và nhóm chỉ có dòng về không mã SAP (mua ngoài) — không đếm được mã */
  ma: number; ve: number | null; ma3: number;
  g0: [number, number]; b6: [number, number]; kt: [number, number];
}
/**
 * [0 mã, 1 tên, 2 nhóm, 3 ĐVT, 4 số đo 13 tháng, 5 hao hụt 12 tháng, 6 hao hụt 6 tháng, 7 SL TB 3 tháng, 8 tồn, 9 ĐVT tồn, 10 bậc,
 *  11 đủ dùng (tháng), 12 đang về [dòng, giá trị, quá ngày hẹn, trong đó trễ], 13 kho chung (1 = tồn DÙNG CHUNG)]
 */
export type MaTH = [
  string, string, string, string, number[], number, number, number, number | null, string | null, string | null, number | null,
  [number, number | null, number, number] | null, (0 | 1)?,
];
/** [khoá (xưởng / công trình), nhóm, số đo từng tháng, hao hụt từng tháng, số mã] */
export type KhoaNhom = [string, string, number[], number[], number];
/**
 * [lệnh, nhóm, khối, số dòng, giá trị, từ, đến (dòng chưa ghép), ngày xuất đầu của CẢ lệnh ('' = không lệnh), số nhóm (chỉ khi theo=lenh)].
 * [7] / [8] chỉ có từ bản máy chủ 27/11 chiều — bản cũ thiếu thì dùng [5].
 */
export type LenhTH = [string, string, string, number, number | null, string, string, string?, number?];
export interface DanhSachHexTH { chuaCo: false; coGia: boolean; hex: KhoaNhom[] }
/** Dòng chứng từ của 1 ô; tongGt / tongSl = cộng của MỌI dòng, chỉ có ở trang 1 (không quyền giá: tongGt null; tongSl chỉ khi lọc 1 mã) */
export interface ChungTuTH { chuaCo: false; coGia: boolean; homNay: string; tong: number; tongGt: number | null; tongSl: number | null; dong: DongChungTu[] }
export interface TongQuanTH {
  chuaCo: false;
  coGia: boolean;
  homNay: string;
  capNhat: { vat_tu: string | null; xuat_tieu_hao_vt: string | null; ton_kho_vt: string | null };
  toi: string;
  ton: string | null;
  thang: string[];
  /** Tháng đầu thật của bảng (thang[] chỉ là cửa sổ ≤ 24 tháng); thiếu ở bản lưu cũ */
  dauBang?: string;
  n: Record<string, NhomTH>;
  xu: KhoaNhom[];
  /** B6 cả kho chung lẫn gán CT (cột 13 phân biệt); NhomTH.b6 chỉ đếm kho chung */
  b6: MaTH[];
  /** Ngưỡng tuổi lệnh mới (ngày) */
  tuoiLenh?: number;
  lenhTu: string;
  lenhN: Record<string, [number, number, number, number]>;
  soLenh: number;
  /** Phần không tính, 3 tháng đủ: [nhóm, th, hh] — 02/12/2026 chỉ còn BTP / TP xuất lại vào lệnh (mọi nhóm SAP khác tính đủ) */
  an: Array<[string, number, number]>;
  /** Nhóm chỉ có dòng không tính (BTP / TP) */
  nhomAn: string[];
  veNgoai: Array<[string, number | null]>;
  tuongLai: [number, number | null];
  dau262: string | null;
}
export interface ChuaCoTH { chuaCo: true; homNay: string }
export interface DanhSachMaTH { chuaCo: false; coGia: boolean; soMa13: number; dong: MaTH[]; tong: number; th: number[]; hh12: number; hh6: number }
export interface DanhSachCtTH { chuaCo: false; coGia: boolean; ct: KhoaNhom[] }
export interface DanhSachLenhTH { chuaCo: false; coGia: boolean; tong: number; dong: LenhTH[] }

// ---- /api/vat-tu/v3/phan-tich (thiết kế lại 30/11/2026) — 12 tháng ĐỦ, khớp backend PhanTichTH ----
/**
 * [0 mã, 1 tên, 2 nhóm, 3 ĐVT, 4 tiêu hao 12 tháng đủ, 5 hao hụt 12 tháng, 6 hao hụt nửa đầu, 7 hao hụt nửa sau,
 *  8 SL tiêu hao nửa đầu, 9 SL nửa sau, 10 số tháng có Z14, 11 tỷ phần SL vào công trình lớn nhất (0–1), 12 công trình lớn nhất]
 */
export type MaPT = [string, string, string, string, number[], number, number, number, number, number, number, number | null, string | null];
/** Loại sản phẩm ('-' = Chưa phân loại). nhom: [nhóm, tiêu hao, hao hụt]; ma: [mã, tên, nhóm, ĐVT, tiêu hao, SL] */
export interface LoaiSP {
  k: string; th: number; hh: number; th1: number; th2: number;
  /** [nhóm, tiêu hao, hao hụt, tiêu hao nửa đầu (máy chủ từ 01/12; thiếu = bản cũ chỉ 8 nhóm đầu)] */
  nhom: Array<[string, number, number, number?]>;
  /** máy chủ từ 01/12: 10 mã lớn nhất MỖI nhóm của loại — dùng lspTheoNhom */
  ma: Array<[string, string, string, string, number, number]>;
}
export interface PhanTichTH {
  chuaCo: false; coGia: boolean; homNay: string;
  t12: string[];
  soMa: number;
  /** Ngưỡng mã 12 tháng: triệu (có giá) hoặc số dòng */
  nguong: number;
  /** Ngưỡng nhỏ của mã thêm theo nhóm (bản máy chủ 30/11 chiều; thiếu = nguong ÷ 10) */
  nguongNhom?: number;
  /** Mã đủ dữ liệu / xét hao hụt + tối đa 30 mã lớn nhất mỗi nhóm SAP từ nguongNhom (kể cả mã không xuất đều) */
  ma: MaPT[];
  lsp: LoaiSP[];
}

// ---- Bộ lọc kỳ (01/12/2026) — /api/vat-tu/v3/ky, /v3/ky-lsp; /v3/ma, /v3/ct nhận thêm kyTu / kyDen / truocTu / truocDen ----
export type BuocKy = 'ngay' | 'tuan' | 'thang';
export interface KyApiTH { tu: string; den: string; truocTu: string; truocDen: string }
export interface PhanTichKyTH {
  chuaCo: false; coGia: boolean; homNay: string;
  ky: KyApiTH; buoc: BuocKy;
  /** Ô thời gian [từ, đến]: của kỳ trước trước, rồi của kỳ; chia = chỉ số ô đầu của kỳ */
  o: Array<[string, string]>; chia: number;
  /** nhóm => số đo từng ô + số mã có tiêu hao trong kỳ */
  n: Record<string, { th: number[]; hh: number[]; cg: number[]; so: number }>;
  soMa: number;
  /** nguong: 2 đoạn cộng lại (khối xu hướng); nguongHh: tiêu hao + hao hụt TRONG KỲ (khối hao hụt) */
  nguong: number; nguongNhom: number; nguongHh: number;
  /** Mã xét hao hụt có Z14 ở ít nhất bấy nhiêu ô của kỳ */
  zCan: number;
  /**
   * MaPT dạng KỲ: [4] = [tiêu hao kỳ trước, tiêu hao kỳ], [5] hao hụt TRONG KỲ, [6] hao hụt kỳ trước, [7] hao hụt kỳ, [8] SL kỳ trước,
   * [9] SL kỳ, [10] số ô có Z14 trong kỳ, [11] / [12] công trình lớn nhất trong kỳ
   */
  ma: MaPT[];
}
export interface LspKyTH { chuaCo: false; coGia: boolean; ky: KyApiTH; lsp: LoaiSP[] }
/**
 * [0 mã, 1 tên, 2 nhóm, 3 ĐVT, 4 tiêu hao kỳ trước, 5 tiêu hao kỳ, 6 hao hụt kỳ trước, 7 hao hụt kỳ, 8 SL kỳ trước, 9 SL kỳ,
 *  10 tồn | null, 11 ĐVT tồn, 12 bậc, 13 đủ dùng (tháng), 14 đang về | null, 15 kho chung] — tồn / bậc / đang về là HIỆN TẠI
 */
export type MaKyTH = [string, string, string, string, number, number, number, number, number, number, number | null, string | null,
  string | null, number | null, [number, number | null, number, number] | null, 0 | 1];
export interface DanhSachMaKyTH {
  chuaCo: false; coGia: boolean; ky: KyApiTH; buoc: BuocKy; o: Array<[string, string]>; chia: number;
  dong: MaKyTH[]; tong: number; th: [number, number]; hh: [number, number];
  /** Tiêu hao từng ô của các mã đang lọc (chỉ khi lọc mã) */
  seri: number[] | null;
}
/** Công trình × nhóm của kỳ: KhoaNhom với số đo [kỳ trước, kỳ], hao hụt [kỳ trước, kỳ], số mã trong kỳ */
export interface DanhSachCtKyTH { chuaCo: false; coGia: boolean; ky: KyApiTH; ct: KhoaNhom[] }

// ---- /api/vat-tu/v3/theo-sp (30/11/2026) — "Dùng cho sản phẩm nào", 6 nhóm, số xuất thật 2025+; khớp backend routes/vtTieuHaoSp.ts ----
export type NhomSp = 'da' | 'van' | 'go' | 'kim_loai' | 'phu_kien' | 'vai_da_mouss';
export type KhoiSp = 'BUILT' | 'FITOUT' | 'LOOSE';
export interface LoaiSpTH {
  /** phân loại nhóm SP ('-' = chưa xác định) */
  l: string; khoi: KhoiSp | null;
  /** số đo từng năm của nams (mọi năm) */
  nam: number[];
  /** các năm đang chọn: tổng, xuất cho lệnh (261 − 262), hao hụt (Z14 − Z15) */
  v: number; th: number; hh: number;
  /** tiền (triệu); null = không quyền giá */
  gt: number | null;
  sd: number;
  /** [mã, tên, số đo] — 3 mã dùng nhiều nhất */
  top: Array<[string, string, number]>;
}
/**
 * [0 mã, 1 tên, 2 ĐVT của mã, 3 số đo từng năm, 4 số đo các năm chọn, 5 loại dùng nhiều nhất, 6 tỷ phần loại 1 (0–1), 7 loại thứ 2,
 *  8 tỷ phần loại 2, 9 [BUILT, FITOUT, LOOSE, chưa xác định], 10 số đo theo dsLoai, 11 hao hụt]
 */
export type MaSpTH = [string, string, string, number[], number, string, number, string | null, number | null, [number, number, number, number], number[], number];
/** [order ('' = không có), mã, tên, ĐVT, số đo, số dòng, lý do] */
export type CxdTH = [string, string, string, string, number, number, string];
export interface TheoSpTH {
  chuaCo: false; coGia: boolean; homNay: string; toi: string | null;
  nhom: NhomSp; ten: string; moTa: string;
  nams: string[]; nam: string[];
  /** [ĐVT, SL, số dòng, tiền | null] */
  dvts: Array<[string, number, number, number | null]>;
  /** 'tien' = tiền (triệu đồng) mọi ĐVT */
  dvt: string; donVi: string;
  sdDvt: number; sdNhom: number;
  tong: { v: number; th: number; hh: number; gt: number | null; sd: number; soMa: number; nam: number[] };
  dsLoai: string[];
  loai: LoaiSpTH[];
  ma: MaSpTH[];
  cxd: CxdTH[]; soCxd: number;
  doiSoat: { vKhongHex: number; vHexKhongPl: number; vKhongOrder: number; tyPl: number };
}

// ---- /api/vat-tu/v3/xuat/* (01/12/2026) — Xuất Excel theo nhóm / tất cả; khớp backend routes/vtTieuHaoXuat.ts ----
/** [0 tháng, 1 nhóm, 2 tiêu hao (triệu) | null, 3 hao hụt (triệu) | null, 4 số dòng tiêu hao, 5 số dòng hao hụt, 6 số mã] */
export type NtXuat = [string, string, number | null, number | null, number, number, number];
/** [0 mã, 1 tên, 2 nhóm, 3 ĐVT, 4 SL tiêu hao, 5 SL hao hụt, 6 tiêu hao (triệu) | null, 7 hao hụt (triệu) | null, 8 số tháng có xuất, 9 số dòng] */
export type MaXuat = [string, string, string, string, number, number, number | null, number | null, number, number];
export interface TongHopXuat {
  chuaCo: false; coGia: boolean; homNay: string; pb: string;
  /** an = gồm cả BTP / TP xuất lại vào lệnh */
  tu: string; den: string; nhom: string[]; an: boolean;
  /** Tên nhóm không kèm mã, mọi nhóm SAP đã biết + '-', BTP, TP */
  tenNhom: Record<string, string>;
  nt: NtXuat[]; ma: MaXuat[];
  /** Tổng số dòng chứng từ */
  sd: number;
}
/** [0 loại SP ('-' = chưa phân loại), 1 nhóm, 2 mã, 3 ĐVT, 4 SL tiêu hao, 5 SL hao hụt, 6 tiêu hao (triệu) | null, 7 hao hụt (triệu) | null, 8 số dòng] */
export type LspTho = [string, string, string, string, number, number, number | null, number | null, number];
/** Loại SP × nhóm × mã × ĐVT của 1 khúc ≤ 3 tháng (bảng gốc) */
export interface LoaiSpXuat { chuaCo: false; pb: string; tu: string; den: string; dong: LspTho[] }
export interface DemXuat {
  chuaCo: false; pb: string; tu: string; den: string;
  /** [tháng, số dòng chi tiết], chỉ tháng có dòng */
  thang: Array<[string, number]>;
  tong: number;
  /** Chi tiết quá ngần này dòng => không xuất phần chi tiết */
  toiDa: number;
  /** Số dòng mỗi trang của /xuat/dong */
  co: number;
}
/**
 * [0 ngày 'YYYY-MM-DD', 1 số chứng từ, 2 dòng, 3 mã, 4 MvT, 5 SL (261 / Z14 dương, 262 / Z15 âm), 6 ĐVT, 7 tiền (triệu) | null,
 *  8 plant, 9 xưởng, 10 order, 11 HEX, 12 mã CT, 13 phân loại SP, 14 nhóm SAP, 15 nguồn nhóm]
 */
export type DongXuat = [string | null, string | null, number | null, string | null, string, number, string | null, number | null,
  string | null, string | null, string | null, string | null, string | null, string | null, string, string | null];
export interface TrangXuat { chuaCo: false; pb: string; thang: string; trang: number; co: number; dong: DongXuat[]; ten: Record<string, string> }
