// ============================================================================
// Bộ lọc chọn nhiều của cửa sổ chi tiết (TrendFilterContext / SharedDateFilterBar)
// Context giữ giá trị ở đúng dạng gửi lên API (chuỗi) để mọi biểu đồ đang `params.set('xuong', xuong)` chạy tiếp:
//   - xuong / dvt / phanLoai: 'A,B' (máy chủ tách dấu phẩy — trend.ts docDsLoc)
//   - congTrinh: 1 tên => đúng tên đó như cũ (tên có thể chứa dấu phẩy); nhiều tên => 'A|B|' (noiTen)
// Danh sách luôn được sắp xếp => cùng tập chọn ra cùng 1 chuỗi => khoá cache (máy khách + máy chủ) trùng nhau.
// ============================================================================
import { noiPhay, noiTen, tachDanhSach } from '../../../shared/danhSachLoc';

const sapXep = (ds: readonly string[]) =>
  [...new Set(ds.map(v => String(v ?? '').trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'vi'));

/** Danh sách mã (xưởng / ĐVT / nhóm SP) -> 'A,B' đã sắp xếp; rỗng => '' */
export const ghiDsMa = (ds: readonly string[]): string => noiPhay(sapXep(ds));
/** 'A,B' (hoặc 'A|B|', hoặc 1 giá trị cũ) -> danh sách */
export const docDsMa = (s: string | null | undefined): string[] => tachDanhSach(s ?? '');

/** Danh sách tên công trình -> 1 tên giữ nguyên (như trước), nhiều tên 'A|B|' đã sắp xếp */
export const ghiDsTen = (ds: readonly string[]): string => {
  const s = sapXep(ds);
  return s.length <= 1 ? (s[0] ?? '') : noiTen(s);
};
/** Chuỗi công trình -> danh sách: không có '|' là 1 tên (KHÔNG tách dấu phẩy — tên có thể chứa dấu phẩy) */
export const docDsTen = (s: string | null | undefined): string[] => {
  const v = String(s ?? '').trim();
  if (!v) return [];
  return v.includes('|') ? tachDanhSach(v) : [v];
};

/** Chữ hiện theo lựa chọn: 1–2 mục => 'A, B'; nhiều hơn => '3 xưởng' */
export const nhanDs = (ds: readonly string[], donVi: string, toiDa = 2): string =>
  ds.length === 0 ? '' : ds.length <= toiDa ? ds.join(', ') : `${ds.length} ${donVi}`;


/** Đã tick mọi mục của ô (ô có > 1 mục) — coi như "Tất cả" */
export const laChonHet = (ds: readonly string[], cacMa: readonly string[]): boolean => {
  if (cacMa.length <= 1) return false;
  const chon = new Set(ds);
  return cacMa.every(m => chon.has(m));
};

/** Tối đa số mục gửi lên 1 tham số lọc: máy chủ chỉ đọc 300 (trendLoc.ts TOI_DA_LOC) và URL dài quá ~14 KB
 *  bị từ chối (431) — 200 tên công trình ≈ 9 KB. */
export const TOI_DA_CHON = 200;

/**
 * Chuẩn hoá lựa chọn của 1 ô trước khi ghi vào context:
 *  - chọn hết mọi mục (ô có > 1 mục) => [] = "Tất cả" (không lọc). Ô Công trình có ~2.000 tên: "Chọn tất cả"
 *    mà gửi nguyên danh sách thì URL > 100 KB => máy chủ trả 431, biểu đồ trống.
 *  - quá TOI_DA_CHON mục (vd. tìm "CT" rồi "Chọn mục khớp") => null (không áp, nơi gọi báo người dùng)
 */
export const chuanChon = (ds: readonly string[], cacMa: readonly string[]): string[] | null => {
  if (laChonHet(ds, cacMa)) return [];
  if (new Set(ds).size > TOI_DA_CHON) return null;
  return [...ds];
};
