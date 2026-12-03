// Nhóm sản phẩm (phan_loai_nhom_san_pham, vd "08. TƯỜNG") hiển thị dạng group: "G08. TƯỜNG" — người dùng 03/12/2026
// (thay dạng "G.08.Tường" 19/11/2026).
import { nhanNhomSP } from '../../../utils/nhanHienThi';

// Chỉ đổi chữ hiển thị; mã gốc giữ nguyên để lọc / tra chi tiết.
const MA_GROUP = /^\s*(\d+)\s*[.\-)]\s*(.+?)\s*$/;

/** "08. TƯỜNG" -> "G08. TƯỜNG" (cú pháp chuẩn người dùng chốt 03/12/2026 — dùng chung nhanNhomSP);
 *  không có số group (vd "Chưa xác định") giữ nguyên */
export const tenGroup = (ten: string): string => nhanNhomSP(ten ?? '');

/** Số group để sắp (không có số => cuối) */
const soGroup = (ten: string): number => {
  const m = MA_GROUP.exec(String(ten ?? ''));
  return m ? Number(m[1]) : Number.POSITIVE_INFINITY;
};

/** Sắp theo số group tăng dần, nhóm không có số xếp cuối (theo tên) */
export const soSanhGroup = (a: string, b: string): number =>
  soGroup(a) - soGroup(b) || String(a).localeCompare(String(b), 'vi', { numeric: true });
