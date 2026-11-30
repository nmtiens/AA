// ============================================================================
// PHẦN THUẦN CỦA BỘ LỌC CHỌN NHIỀU Ở MỤC XƯỞNG (lọc ở máy). Test: locChonNhieu.test.ts
//   Theo dõi triển khai (trạng thái hạng mục), Nhân sự + In nhãn QR (tổ), Cần xem (cờ), Điểm danh (lọc nhanh)
// Quy ước: danh sách rỗng = không lọc; nhiều giá trị = khớp BẤT KỲ giá trị nào (OR).
// ============================================================================

/** Khớp nếu chưa chọn gì, hoặc khớp ít nhất 1 giá trị đã chọn */
export const khopBatKy = <K>(chon: readonly K[], thu: (k: K) => boolean): boolean => !chon.length || chon.some(thu);

/** Thay phần thuộc `nhom` trong danh sách đang chọn bằng `moi` (ô "Lọc thêm" chỉ quản các mục của nó) */
export const thayNhom = <K>(chon: readonly K[], nhom: readonly K[], moi: readonly K[]): K[] =>
  [...chon.filter(k => !nhom.includes(k)), ...moi.filter(k => nhom.includes(k))];

/** Bật/tắt 1 giá trị */
export const batTat = <K>(chon: readonly K[], k: K): K[] => (chon.includes(k) ? chon.filter(x => x !== k) : [...chon, k]);

/** Tổ: giá trị chọn là String(toId) hoặc mã "chưa xếp tổ" */
export const khopTo = (chon: readonly string[], toId: number | null, maChua: string): boolean =>
  khopBatKy(chon, v => (v === maChua ? toId === null : String(toId) === v));

/** Chữ tóm tắt: "A" / "A, B" / "3 tổ" */
export const tomTat = (chon: readonly string[], donVi: string, nhan: (v: string) => string = v => v): string =>
  !chon.length ? '' : chon.length <= 2 ? chon.map(nhan).join(', ') : `${chon.length} ${donVi}`;
