// ============================================================================
// PHẦN THUẦN CỦA BỘ LỌC CHỌN NHIỀU Ở MÀN VƯỚNG MẮC (VuongMacManager + app điện thoại). Test: locDanhSach.test.ts
// ============================================================================

/** Danh sách lựa chọn = nguồn (giữ thứ tự) + các giá trị đang chọn mà nguồn chưa có (để còn bỏ tick được) */
export const mocChon = (nguon: readonly string[], dangChon: readonly string[]): string[] => {
  const co = new Set(nguon);
  const them = dangChon.filter(v => v && !co.has(v));
  return [...nguon, ...new Set(them)];
};

/** Đang lọc đúng 1 giá trị v (bấm lại đúng dòng bảng nhóm => bỏ lọc) */
export const giongMot = (ds: readonly string[], v: string): boolean => ds.length === 1 && ds[0] === v;

/** Chữ ngắn cho danh sách: "A" / "A, B" / "3 <donVi>" */
export const tomTatDs = <T extends string>(ds: readonly T[], donVi: string, nhan: (v: T) => string = v => v): string => {
  if (!ds.length) return '';
  if (ds.length <= 2) return ds.map(nhan).join(', ');
  return `${ds.length} ${donVi}`;
};

/** Chip "Công trình: …" (giá trị đặc biệt `none` hiện là chữ `chuaRo`) */
export const nhanCongTrinh = (ds: readonly string[], none: string, chuaRo: string): string =>
  tomTatDs(ds, 'công trình', v => (v === none ? chuaRo : v));

/** Bật/tắt 1 giá trị trong mảng (chip chọn nhiều ở app điện thoại) */
export const batTatDs = <T extends string>(ds: readonly T[], v: T): T[] =>
  ds.includes(v) ? ds.filter(x => x !== v) : [...ds, v];

/** Đọc giá trị cũ lưu 1 chuỗi ('' = không lọc) hoặc mảng mới => mảng (tương thích bộ nhớ cũ) */
export const thanhMang = <T extends string>(v: unknown, hopLe?: readonly T[]): T[] => {
  const ds = Array.isArray(v) ? v : typeof v === 'string' && v ? [v] : [];
  const sach = ds.filter((x): x is T => typeof x === 'string' && !!x && (!hopLe || (hopLe as readonly string[]).includes(x)));
  return [...new Set(sach)];
};
