// Masterplan: so kế hoạch tháng / kế hoạch tuần / thực nhập của 1 tháng theo từng HEX (người dùng 25/11/2026 "sao lệch số":
// CT26-041 T11 kế hoạch tháng 10.00, tuần 2.91, thực nhập 10.24 — hạng mục khác nhau chứ không phải cùng hạng mục lệch tiền).

export interface DongKeHoach { loai: string; nam: number; thang: number; hex: string; ten_hang_muc: string | null; gia_tri: number }
export interface DongNhap { ngay: string | null; hex: string | null; hang_muc: string | null; gia_tri: number | null }
export type NhomSo = 'ngoai' | 'chua' | 'thieu' | 'dat';
export interface HangSo { hex: string; hangMuc: string; thang: number; tuan: number; nhap: number; nhom: NhomSo }
export const TEN_NHOM_SO: Record<NhomSo, string> = {
  chua: 'Có kế hoạch tháng, chưa nhập', thieu: 'Nhập ít hơn kế hoạch tháng', dat: 'Đạt kế hoạch tháng', ngoai: 'Ngoài kế hoạch tháng',
};
/** triệu đồng; nhỏ hơn coi như 0 (phiếu ghi giá tượng trưng) */
const NGUONG = 0.5;

/** ym = 'yyyy-mm'; hạng mục không có tiền ở cả 3 nguồn bỏ qua; dòng nhập không HEX gom '(không HEX)' để tổng khớp biểu đồ */
export const soSanhThang = (kh: DongKeHoach[], nhap: DongNhap[], ym: string): HangSo[] => {
  const [nam, thang] = ym.split('-').map(Number);
  const m = new Map<string, Omit<HangSo, 'nhom'>>();
  const o = (hex: string, ten: string | null) => {
    let d = m.get(hex);
    if (!d) m.set(hex, d = { hex, hangMuc: '', thang: 0, tuan: 0, nhap: 0 });
    if (!d.hangMuc && ten) d.hangMuc = ten;
    return d;
  };
  for (const d of kh) if (d.nam === nam && d.thang === thang) o(d.hex, d.ten_hang_muc)[d.loai.toUpperCase().includes('TUẦN') ? 'tuan' : 'thang'] += d.gia_tri || 0;
  for (const d of nhap) if ((d.ngay ?? '').startsWith(ym)) o(d.hex ?? '(không HEX)', d.hang_muc).nhap += d.gia_tri || 0;
  return [...m.values()].filter(d => Math.max(d.thang, d.tuan, Math.abs(d.nhap)) >= NGUONG)
    .map(d => ({ ...d, nhom: (d.thang < NGUONG ? 'ngoai' : d.nhap < NGUONG ? 'chua' : d.nhap < d.thang - NGUONG ? 'thieu' : 'dat') as NhomSo }))
    .sort((a, b) => Math.max(b.thang, b.tuan, b.nhap) - Math.max(a.thang, a.tuan, a.nhap));
};

/** Thứ 2 của tuần chứa ngày d (0 giờ) */
export const dauTuan = (d: Date): Date => new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
/** Kế hoạch nạp lần cuối trước tuần này => chắc chắn chưa phải bản của tuần này */
export const keHoachCu = (napLuc: Date | null, homNay: Date): boolean => napLuc !== null && napLuc.getTime() < dauTuan(homNay).getTime();
/** last_updated của table_versions: số ms, chuỗi số hoặc chuỗi ngày; không đọc được => null */
export const docMoc = (v: unknown): Date | null => {
  if (v == null || v === '') return null;
  const d = new Date(typeof v === 'number' || /^\d+$/.test(String(v)) ? Number(v) : String(v));
  return Number.isNaN(d.getTime()) || d.getFullYear() < 2020 ? null : d;
};
