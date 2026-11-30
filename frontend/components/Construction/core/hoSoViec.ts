// Hồ sơ công trình: danh sách "Cần xử lý" + đổi ngày kiểu Việt. Thuần tính toán (có test), không đụng giao diện.

export type MucHoSo = 'thong-tin' | 'concept' | 'vat-lieu' | 'masterplan' | 'bop-bom-bot' | 'bien-ban' | 'rui-ro';
export interface ViecCanXuLy { viec: string; muc: MucHoSo; tenMuc: string; muc_do: string; nang: boolean;
  /** dòng chữ nhỏ dưới câu việc (nguyên nhân) */ phu?: string; /** chữ khi rê chuột */ ghi?: string }

/** 'dd/mm/yyyy' hoặc 'yyyy-mm-dd' => số ngày tới (âm = đã qua); không đọc được => null (vd '11/30/2026', '10->15/11/2026') */
export const soNgayToiVn = (s: string | null | undefined, homNay: Date): number | null => {
  const t = (s ?? '').trim();
  const a = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t), b = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  const [y, m, d] = a ? [Number(a[3]), Number(a[2]), Number(a[1])] : b ? [Number(b[1]), Number(b[2]), Number(b[3])] : [0, 0, 0];
  if (!y || m < 1 || m > 12 || d < 1 || d > 31) return null;
  const x = new Date(y, m - 1, d);
  if (x.getMonth() !== m - 1) return null;
  return Math.round((x.getTime() - new Date(homNay.getFullYear(), homNay.getMonth(), homNay.getDate()).getTime()) / 86_400_000);
};

export const chuHan = (n: number): string => (n < 0 ? `trễ ${-n} ngày` : n === 0 ? 'hôm nay' : `còn ${n} ngày`);

/** Ngày ghi trong TEAM PR NOTE (vd 'giao 11/30/2026', 'hẹn 5/12/2026') => 'yyyy-mm-dd' muộn nhất; không có => null.
 *  Phần sau > 12 => tháng/ngày (kiểu Mỹ, như '11/30/2026'); còn lại đọc ngày/tháng. */
export const ngayTrongGhiChu = (note: string | null | undefined): string | null => {
  let max: string | null = null;
  for (const m of (note ?? '').matchAll(/(?<![\d/])(\d{1,2})\/(\d{1,2})\/(\d{4})(?![\d/])/g)) {
    const a = Number(m[1]), b = Number(m[2]), y = Number(m[3]);
    const [d, t] = b > 12 ? [b, a] : [a, b];
    if (t < 1 || t > 12 || d < 1 || d > 31) continue;
    const x = new Date(y, t - 1, d);
    if (x.getMonth() !== t - 1) continue;
    const s = `${y}-${String(t).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    if (!max || s > max) max = s;
  }
  return max;
};
/** Số ngày tới hạn vật tư: ngày dự kiến PMH, nhưng TEAM PR NOTE đã hẹn ngày muộn hơn thì theo ngày hẹn mới */
export const hanVatTu = (due: string | null | undefined, note: string | null | undefined, homNay: Date): number | null => {
  const a = soNgayToiVn(due, homNay), n = ngayTrongGhiChu(note);
  const b = n ? soNgayToiVn(n, homNay) : null;
  return b !== null && (a === null || b > a) ? b : a;
};

interface DauVao {
  conBot: number | null;
  /** BOT bảng sản xuất khác BOT KHNK, đã ghi sẵn 'SX 30/12 · KHNK 30/11'; null = khớp / thiếu 1 bên */ botLech: string | null;
  /** tỷ chưa nhập kho */ conLaiTy: number;
  /** so: dòng chờ; vt: vật tư khác nhau (tên|ngày|SL — 1 vật tư mua gộp chép ở nhiều HEX); hm: số HEX; qua: vật tư quá hạn */
  nvl: { so: number; vt: number; hm: number; qua: number };
  prQua: number;
  banVe: { da: number; tong: number };
  /** triệu: nhập − xuất − tồn, đã trừ phần giải thích được (phiếu nhập điều chỉnh tem chưa có giá) */ chenhKho: number;
  /** số dòng xuất có SL mà thành tiền 0 */ xuatKhongGia: number;
  vuongMac: number;
  /** công trình có tháng nào có KHNK không */ coKhnk: boolean;
  /** công trình không có dòng trong sheet KHNK: tên sheet (vd '2027'); null = có dòng / không rõ */ ngoaiSheetKhnk: string | null;
  /** tháng sau chưa có KHNK (chỉ xét khi coKhnk); null = đủ / đã xong */ thieuKhThangSau: string | null;
}
/** Số tỷ kiểu Việt: 2 số lẻ, dấu phẩy thập phân (6,94; 1.234,50) */
const soVn = (n: number) => n.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Việc cần xử lý, nặng lên trước. Ngày BOT / số tồn đã có ô riêng trên dải số => không lặp số ở đây (rà soát 28/11/2026) */
export const tinhViec = (v: DauVao): ViecCanXuLy[] => {
  const ds: ViecCanXuLy[] = [];
  const them = (x: ViecCanXuLy) => ds.push(x);
  const con = v.conLaiTy > 0.005;
  const ty = `${soVn(v.conLaiTy)} tỷ`;
  if (con && !v.coKhnk) {
    them({ viec: 'Chưa có kế hoạch nhập kho', muc: 'masterplan', tenMuc: 'Masterplan', muc_do: `cần nhập ${ty}`, nang: true,
      phu: v.ngoaiSheetKhnk ? `Công trình chưa có dòng trong sheet KHNK ${v.ngoaiSheetKhnk}` : undefined });
  }
  if (con && v.conBot !== null && v.conBot <= 30) {
    them({ viec: v.conBot < 0 ? 'Quá BOT, còn hàng chưa nhập kho' : 'Sắp tới BOT, còn hàng chưa nhập kho', muc: 'masterplan', tenMuc: 'Masterplan', muc_do: ty, nang: v.conBot < 0 });
  }
  if (v.botLech) them({ viec: 'BOT bảng sản xuất khác KHNK', muc: 'masterplan', tenMuc: 'Masterplan', muc_do: v.botLech, nang: false });
  if (v.nvl.so) {
    them({ viec: `${v.nvl.vt} vật tư chưa về đủ (${v.nvl.hm} hạng mục)`, muc: 'rui-ro', tenMuc: 'Rủi ro', muc_do: v.nvl.qua ? `${v.nvl.qua} quá hạn` : 'đang chờ', nang: v.nvl.qua > 0,
      phu: v.nvl.so > v.nvl.vt ? `${v.nvl.so} dòng: vật tư mua gộp ghi lặp ở nhiều hạng mục` : undefined,
      ghi: 'Quá hạn theo ngày dự kiến PMH; TEAM PR NOTE đã hẹn ngày muộn hơn thì theo ngày hẹn mới' });
  }
  if (v.prQua) them({ viec: `${v.prQua} dòng PR quá ngày dự kiến về`, muc: 'vat-lieu', tenMuc: 'Vật liệu', muc_do: 'quá hạn', nang: true });
  if (v.vuongMac) them({ viec: `${v.vuongMac} vướng mắc 6M chưa xử lý`, muc: 'rui-ro', tenMuc: 'Rủi ro', muc_do: 'đang mở', nang: true });
  if (Math.abs(v.chenhKho) >= 10) {
    const thieu = v.chenhKho > 0;
    them({ viec: thieu ? 'Tồn trên sổ thiếu so với nhập − xuất' : 'Tồn trên sổ nhiều hơn nhập − xuất', muc: 'thong-tin', tenMuc: 'Kho', muc_do: `${soVn(Math.abs(v.chenhKho) / 1000)} tỷ`, nang: false,
      phu: thieu && v.xuatKhongGia ? `Gồm ${v.xuatKhongGia} dòng xuất chưa có giá` : undefined,
      ghi: thieu ? 'Hàng đã nhập mà không thấy ở xuất hay tồn (hoặc xuất chưa có giá)' : 'Có thể phiếu nhập chưa gắn mã công trình' });
  }
  if (v.banVe.tong > v.banVe.da) {
    them({ viec: `${v.banVe.tong - v.banVe.da} / ${v.banVe.tong} hạng mục chưa triển khai bản vẽ`, muc: 'concept', tenMuc: 'Concept',
      muc_do: `${Math.round(((v.banVe.tong - v.banVe.da) / v.banVe.tong) * 100)}%`, nang: false });
  }
  if (con && v.coKhnk && v.thieuKhThangSau) them({ viec: `Chưa có kế hoạch nhập kho ${v.thieuKhThangSau}`, muc: 'masterplan', tenMuc: 'Masterplan', muc_do: 'thiếu', nang: false });
  return ds.sort((a, b) => Number(b.nang) - Number(a.nang));
};
