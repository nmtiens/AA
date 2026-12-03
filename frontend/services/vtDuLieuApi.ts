import { LoiVatTu } from './vatTuApi';
import { goiVatTu, type ThamSo } from '../components/VatTu/chung/apiVatTu';

// API Vật tư · view 5 Dữ liệu PR/PO (backend/src/routes/vtDuLieu.ts). Tiền: TRIỆU đồng. Không có quyền giá: máy chủ không trả
// cột ncc / donGia / thanhTien và 3 cột tiền của khối gom.
/** [nhóm, ĐVT, trạng thái (chỉ số), cờ lỗi, bậc tuổi (-1..4), số dòng, SL yêu cầu, đã nhận, còn lại ≥ 0, tiền PR?, tiền đã nhận?,
 *  tiền còn lại?] */
export type DongKhoi = number[];
export interface Khoi {
  nhom: string[]; dvt: string[]; tt: string[]; dong: DongKhoi[];
  /** Tiền còn lại của 10 dòng đang về lớn nhất (triệu) — null khi không có quyền giá */
  top10?: number | null;
}
export interface ToanBang {
  tong: number; huy: number;
  /** Dòng trống trong file (không ngày PR, mã, ĐVT) */
  dongRac: number;
  /** Dòng có PO đang về / trong đó trống tình trạng PO */
  dangVe: number; poTrong: number;
  prTu: string | null; prDen: string | null;
}
export interface KetQuaKhoi { capNhat: string | null; homNay: string; coGia: boolean; toanBang: ToanBang; khoi: Khoi }
export interface KetQuaDong { capNhat: string | null; homNay: string; coGia: boolean; trang: number; co: number; tong: number; soMa: number; cot: string[]; dong: unknown[][] }
export interface CongTrinh { ct: string; ten: string | null; n: number }

const CO_XUAT = 4000;
/** Lấy hết dòng theo bộ lọc (từng trang 4.000 dòng), chỉ các cột cần — cho xuất file */
export const layHetDong = async (q: ThamSo, cot: string[], tienDo?: (xong: number, tong: number) => void): Promise<unknown[][]> => {
  const ra: unknown[][] = [];
  let ban: string | null | undefined;
  for (let trang = 1; ; trang++) {
    const r = await goiVatTu<KetQuaDong>('du-lieu/dong', { ...q, cot: cot.join(','), co: CO_XUAT, trang });
    // Bảng được nạp lại giữa chừng: ghép trang cũ với trang mới sẽ trùng / thiếu dòng
    if (ban !== undefined && ban !== r.capNhat) throw new LoiVatTu('Dữ liệu vừa được nạp lại, hãy xuất lại', 409);
    ban = r.capNhat;
    const viTri = cot.map(c => r.cot.indexOf(c));
    for (const d of r.dong) ra.push(viTri.map(i => (i < 0 ? null : d[i])));
    tienDo?.(ra.length, r.tong);
    if (r.dong.length < CO_XUAT || ra.length >= r.tong) return ra;
  }
};
let ctNho: Promise<CongTrinh[]> | null = null;
/** Danh sách mã CT gợi ý: tải 1 lần mỗi phiên mở app (bấm lại ô / mở lại trang không gọi lại; lỗi thì lần sau thử lại) — 01/12/2026 */
export const layCongTrinh = (): Promise<CongTrinh[]> => {
  ctNho ??= goiVatTu<{ ct: CongTrinh[] }>('du-lieu/cong-trinh').then(x => x.ct).catch(e => { ctNho = null; throw e; });
  return ctNho;
};
