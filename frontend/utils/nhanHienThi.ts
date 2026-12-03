// ============================================================================
// NHÃN HIỂN THỊ CHUẨN (người dùng chốt 03/12/2026) — CHỈ đổi chữ hiện trên giao diện / file xuất; giá trị dữ liệu,
// bộ lọc, tham số API giữ nguyên ("01. BÀN", xuong_chinh) để không lệch với DB và file nguồn.
//   1) Phân loại nhóm sản phẩm: "01. BÀN" -> "G01. BÀN" … "10. CỬA" -> "G10. CỬA" (G + 2 số).
//   2) Cột XƯỞNG CHÍNH -> "KHU VỰC SẢN XUẤT".
// ============================================================================

/** Nhãn cột xưởng chính (xuong_chinh) */
export const NHAN_KHU_VUC_SX = 'Khu vực sản xuất';
export const NHAN_KHU_VUC_SX_HOA = 'KHU VỰC SẢN XUẤT';

const NHOM_SP = /^\s*G?0*(\d{1,2})\s*[.)-]\s*(\S.*)$/i;

/**
 * Tên nhóm sản phẩm để HIỂN THỊ: "01. BÀN" / "1. BÀN" / "01.BÀN" -> "G01. BÀN"; đã có "G01." thì giữ (chuẩn hoá
 * hoa + 2 số); giá trị khác (trống, "(Chưa có)", "Khác", chữ không có số đầu) trả nguyên.
 */
export function nhanNhomSP(v: unknown): string {
  if (v === null || v === undefined) return '';
  const s = String(v);
  const m = NHOM_SP.exec(s);
  if (!m) return s;
  return `G${m[1].padStart(2, '0')}. ${m[2].trim()}`;
}

/** Có phải tên cột phân loại nhóm sản phẩm (khoá hoặc nhãn) không — dùng khi hiện ô của bảng dữ liệu chung */
export const laCotNhomSP = (key: string): boolean =>
  /phan_loai_nhom_san_pham|phân loại nhóm sản phẩm|phan loai nhom san pham/i.test(key);

/** Có phải cột xưởng chính không (khoá hoặc nhãn) */
export const laCotXuongChinh = (key: string): boolean => /^(xuong_chinh|xưởng chính|xuong chinh)$/i.test(key.trim());

/** Đổi nhãn "XƯỞNG CHÍNH"/"Xưởng chính" trong một chuỗi tiêu đề sang "KHU VỰC SẢN XUẤT"/"Khu vực sản xuất" */
export const doiNhanXuongChinh = (s: string): string =>
  s.replace(/XƯỞNG\s+CHÍNH/g, NHAN_KHU_VUC_SX_HOA).replace(/[Xx]ưởng\s+chính/g, m => (m[0] === 'X' ? NHAN_KHU_VUC_SX : NHAN_KHU_VUC_SX.toLowerCase()));
