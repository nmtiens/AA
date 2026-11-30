// ============================================================================
// Bộ lọc CHỌN NHIỀU của mục Công trình (người dùng 28/11/2026: "rà lại tất cả bộ lọc, cho chọn nhiều").
// Phần thuần (không React) để test bằng vitest — locChon.test.ts.
// Quy ước: danh sách rỗng = không lọc ("Tất cả"); dòng khớp khi giá trị của nó nằm trong danh sách (HOẶC).
// Thành phần chọn dùng chung: shared/LocNhieu.tsx (xem shared/LOC_NHIEU.md).
// ============================================================================
import { batTat, tomTatChon } from '../../shared/danhSachLoc';

/** Rỗng = khớp hết; còn lại giá trị phải nằm trong danh sách */
export const khopLoc = (chon: readonly string[] | undefined, v: string): boolean => !chon?.length || chon.includes(v);

/** Chip / nút trong dòng bảng: bấm lần nữa thì bỏ, bấm cái khác thì thêm (không thay) */
export const batTatLoc = (dang: readonly string[] | undefined, v: string): string[] => batTat(dang ?? [], v);

/**
 * Đọc giá trị lọc cũ (1 chuỗi — bản trước 28/11/2026) hoặc mới (mảng) về mảng.
 * '' / null / tatCa (vd '(All)') = không lọc. Chuỗi KHÔNG tách theo dấu phẩy (tên công trình có thể chứa dấu phẩy).
 */
export const docLocCu = (raw: unknown, tatCa?: string): string[] => {
  const ds = Array.isArray(raw) ? raw : raw == null ? [] : [raw];
  const ra: string[] = [];
  for (const x of ds) {
    if (typeof x !== 'string' && typeof x !== 'number') continue;
    const s = String(x).trim();
    if (s && s !== tatCa && !ra.includes(s)) ra.push(s);
  }
  return ra;
};

/** Ô lọc pivot có mặc định (vd TÌNH TRẠNG IPO = Đang sản xuất): null = chưa chọn => mặc định nếu có trong ds */
export const locMacDinh = (chon: readonly string[] | null, ds: readonly string[], macDinh: string): string[] =>
  chon ? [...chon] : ds.includes(macDinh) ? [macDinh] : [];

/** Chữ mô tả lựa chọn cho chip / tiêu đề: "A", "A, B, C", quá toiDa thì "A, B và 3 mục khác" */
export const tomTatLoc = (chon: readonly string[], nhanCua: (v: string) => string = v => v, toiDa = 3): string => {
  if (chon.length <= toiDa) return tomTatChon(chon, nhanCua, '', toiDa);
  const dau = chon.slice(0, toiDa - 1).map(nhanCua).join(', ');
  return `${dau} và ${chon.length - (toiDa - 1)} mục khác`;
};

/** Khoá ổn định của 1 lựa chọn (đã sắp xếp) — dùng làm khoá nhớ tạm / so sánh, không phụ thuộc thứ tự bấm */
export const khoaLoc = (chon: readonly string[]): string => [...new Set(chon)].sort().join('\u0001');
