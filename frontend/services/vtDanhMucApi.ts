import type { AnhNoiBo } from './banVatTuApi';

// ============================================================================
// API VẬT TƯ · VIEW 1 Danh mục (backend/src/routes/vtDanhMuc.ts). Gọi bằng useTaiVatTu(urlVatTu(DUONG_DM.…)).
// Tiền: triệu đồng; đơn giá: đồng; không có quyền giá thì máy chủ trả 0 / null (tiền, đơn giá, NCC).
// ============================================================================
export const DUONG_DM = { tong: 'danh-muc/tong', anh: 'danh-muc/anh', thuocTinh: 'danh-muc/thuoc-tinh', hoSo: 'danh-muc/ho-so' } as const;

/**
 * 1 mã nén: [mã, tên, chỉ số nhóm, chỉ số ĐVT, số PO, số dòng − số PO, SL, tiền, ngày mua đầu, ngày mua cuối − đầu, số NCC,
 * chỉ số NCC cuối, giá cuối, giá thấp (0 = giá cuối), giá cao (0 = giá cuối), số CT, cờ, số dòng PR mở, giá thấp 12 tháng,
 * giá cao 12 tháng, SL có giá 12 tháng, tiền các dòng có giá 12 tháng (triệu; máy chủ cũ không gửi)]; bỏ số 0 cuối.
 */
export type DongNen = Array<string | number>;
/** Tên mua chưa có mã SAP: [nhóm, tên, ĐVT, số PO, tiền, ngày cuối, số dòng] */
export type DongKhongMa = [string, string, string | null, number, number, number, number];
/** Mã mới yêu cầu, chưa có PO: [mã, tên, nhóm, ngày PR gần nhất, số dòng, ngày PR đầu] */
export type DongYeuCau = [string, string, string, number, number, number];
export interface TongDanhMuc {
  capNhat: string | null; homNay: string; coGia: boolean;
  /** Ngày gốc của các số ngày */
  goc: string;
  /** Tháng đầu dữ liệu mua đủ 'YYYY-MM' */
  du: string | null;
  xuTu: string | null;
  khongGia: number;
  nhom: string[]; tenNhom: Record<string, string>; dvt: string[]; ncc: string[];
  r: DongNen[]; km: DongKhongMa[]; yc: DongYeuCau[];
  /** Số mã có mua theo tháng × nhóm: [tháng 'YYYY-MM', nhóm, số mã] (máy chủ cũ không gửi) */
  mt?: Array<[string, string, number]>;
  /** Có bảng ZMM60 đủ (vt_master): cờ chuaMaster = không có trong ZMM60 */
  coZmm?: boolean;
  soZmm?: number;
  /** 3 chữ số đầu của các mã có trong ZMM60: chỉ mã thuộc các dải này mới xét "không có trong ZMM60" (máy chủ cũ không gửi) */
  tzm?: string[];
}
/** mã => [id ảnh đại diện, 1 = chắc đúng mã] */
export type BangAnh = Record<string, [number, 0 | 1]>;
export interface AnhDanhMuc { coSua: boolean; anh: BangAnh }
/** Thuộc tính mọi mã trong master: mã => [giá trị theo `ten`, …, bit i = giá trị i suy từ tên] */
export interface ThuocTinhDanhMuc { ten: string[]; tt: Record<string, Array<string | number | null>> }
export interface HoSoMa {
  ma: string; coGia: boolean;
  /** Dòng mua có giá 12 tháng (máy chủ cũ: 8 dòng gần nhất), cũ trước: [ngày PR, giá đồng] */
  gia: Array<[string, number]> | null;
  ncc: Array<[string, number, number]> | null;
  ct: Array<[string, string | null, number]>;
  thuocTinh: Array<{ ten: string; gt: string | null; suy: boolean }> | null;
  anh: AnhNoiBo[];
  coSua: boolean;
}
