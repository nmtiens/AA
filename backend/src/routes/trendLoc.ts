// Phần thuần của bộ lọc chọn nhiều cho routes/trend.ts (/api/trend, trend-by-*, /api/detail) — tách riêng để test
// không phải nạp route / DB (test/trendLoc.test.ts).
import { normNameSql, expandProjectNames } from '../server/projectAlias.js';
import { docDanhSach } from '../server/locNhieu.js';

// ----------------------------------------------------------------------------
// Bộ lọc chọn nhiều (người dùng 28/11/2026) — xưởng / ĐVT / nhóm SP: 'A,B' (hoặc 'A|B|', hoặc lặp tham số);
// 1 giá trị gửi như cũ vẫn chạy. Công trình: có '|' là nhiều tên ('A|B|'); không có '|' là ĐÚNG 1 tên
// (không tách dấu phẩy — tên công trình có thể chứa ',' và client cũ / liên kết cũ gửi 1 tên).
// Mọi giá trị đi vào SQL qua tham số mảng (= ANY($n::text[])), không nối chuỗi.
// ----------------------------------------------------------------------------
const TOI_DA_LOC = 300;
export const docDsLoc = (raw: unknown): string[] => docDanhSach(raw, { toiDa: TOI_DA_LOC });
export const docDsCongTrinh = (raw: unknown): string[] => {
  const nguon = Array.isArray(raw) ? raw : raw == null ? [] : [raw];
  // Phần tử không có '|' là 1 tên nguyên => thêm '|' để docDanhSach không tách theo dấu phẩy
  return docDanhSach(nguon.map(v => (typeof v === 'string' && !v.includes('|') ? `${v}|` : v)), { ngan: '|', toiDa: TOI_DA_LOC });
};
// Giữ tên cũ: xưởng gửi chung 1 tham số
export const tachXuong = (raw: unknown) => docDsLoc(raw);
/** Công trình thuộc danh sách (gom mọi cách viết của cùng mã như projectNameCondition) */
export const dkCongTrinh = (colExpr: string, raw: unknown, params: unknown[]): string => {
  const ds = docDsCongTrinh(raw);
  if (!ds.length) return 'TRUE';
  params.push(expandProjectNames(ds));
  return `${normNameSql(colExpr)} = ANY($${params.length}::text[])`;
};
/** ĐVT thuộc danh sách — so như eqNormalized cũ (UPPER(TRIM) cả 2 phía, làm trong SQL để 1 giá trị khớp hệt như trước) */
export const dkDvt = (colExpr: string, raw: unknown, params: unknown[]): string => {
  const ds = docDsLoc(raw);
  if (!ds.length) return 'TRUE';
  params.push(ds);
  return `UPPER(TRIM(${colExpr})) = ANY(SELECT UPPER(TRIM(x)) FROM unnest($${params.length}::text[]) x)`;
};
/** Nhóm sản phẩm thuộc danh sách (so đúng như '= $n' cũ) */
export const dkPhanLoai = (raw: unknown, params: unknown[]): string => {
  const ds = docDsLoc(raw);
  if (!ds.length) return 'TRUE';
  params.push(ds);
  return `p.phan_loai_nhom_san_pham = ANY($${params.length}::text[])`;
};
/** Khoá cache: danh sách lọc đã sắp xếp => cùng tập chọn (khác thứ tự / khác cách ngăn) dùng chung 1 bản */
export const khoaQueryLoc = (query: Record<string, unknown>): Record<string, unknown> => {
  const o: Record<string, unknown> = { ...query };
  // Xưởng / ĐVT so không phân biệt hoa thường (workshopCondition, dkDvt) => viết hoa trong khoá được;
  // nhóm SP so ĐÚNG chữ (dkPhanLoai) => giữ nguyên, kẻo 'abc' / 'ABC' dùng chung 1 bản cache mà SQL ra khác
  for (const k of ['xuong', 'dvt', 'phanLoai'] as const) {
    if (o[k] != null) o[k] = docDsLoc(o[k]).map(v => (k === 'phanLoai' ? v : v.toUpperCase())).sort().join(',');
  }
  if (o.congTrinh != null) o.congTrinh = docDsCongTrinh(o.congTrinh).sort().join('|');
  return o;
};
