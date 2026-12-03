// ============================================================================
// Định dạng số / tiền / ngày của 5 view Vật tư. Tiền vào là TRIỆU đồng. Dấu số theo en-US như cả app (utils/format.ts,
// utils/money.ts: 12,751 / 1,942.9). Ngày là chuỗi 'YYYY-MM-DD' — cắt chuỗi, KHÔNG new Date(chuỗi).
// ============================================================================
import { fmtThang } from './format';

const VO_NGHIA = '—';
const chuan = (n: number | null | undefined): n is number => n !== null && n !== undefined && Number.isFinite(n);

/** Số có đúng `le` số lẻ; null / NaN => '—' */
export const so = (n: number | null | undefined, le = 0): string =>
  chuan(n) ? n.toLocaleString('en-US', { minimumFractionDigits: le, maximumFractionDigits: le }) : VO_NGHIA;
/** Số gọn trên biểu đồ: < 10 thì 1 số lẻ, còn lại số nguyên */
export const soGon = (v: number): string => so(v, v && Math.abs(v) < 10 ? 1 : 0);
/** Số lượng: nguyên thì không lẻ, có lẻ thì tối đa 2 số lẻ */
export const soLuong = (v: number | null | undefined): string => (chuan(v) ? so(v, Number.isInteger(v) ? 0 : 2) : '');
/** Triệu => tỷ (không kèm chữ 'tỷ') */
export const ty = (trieu: number | null | undefined, le = 1): string => (chuan(trieu) ? so(trieu / 1000, le) : VO_NGHIA);
/** Phần trăm */
export const pt = (x: number | null | undefined, le = 1): string => (chuan(x) ? `${so(x, le)}%` : VO_NGHIA);
/** a / b × 100; mẫu ≤ 0 => null */
export const tiLe = (a: number, b: number): number | null => (b > 0 ? (a / b) * 100 : null);
/** Tiền có đơn vị: từ ~1 tỷ ghi tỷ, nhỏ hơn ghi triệu; null (không có quyền giá) => '—' */
export const tien = (trieu: number | null | undefined): string =>
  !chuan(trieu) ? VO_NGHIA : Math.abs(trieu) >= 999.5 ? `${ty(trieu)} tỷ` : `${soGon(trieu)} triệu`;
/** Chênh lệch tiền có dấu: +1.2 tỷ / −300 triệu / không đổi */
export const tienDau = (trieu: number | null | undefined): string =>
  !chuan(trieu) ? VO_NGHIA : Math.abs(trieu) < 0.5 ? 'không đổi' : `${trieu > 0 ? '+' : '−'}${tien(Math.abs(trieu))}`;
/** Số lẻ nên dùng khi vẽ tỷ, theo giá trị lớn nhất (triệu) của hình */
export const soLeTy = (trieu: number): number => (trieu < 100 ? 3 : trieu < 1000 ? 2 : 1);

const RE_NGAY = /^(\d{4})-(\d{2})-(\d{2})/;
/** '2026-11-19' => '19/11' */
export const ngayNgan = (s: string | null | undefined): string => {
  const m = RE_NGAY.exec(s ?? '');
  return m ? `${m[3]}/${m[2]}` : VO_NGHIA;
};
/** '2026-11-19' => '19/11/26' */
export const ngayNam = (s: string | null | undefined): string => {
  const m = RE_NGAY.exec(s ?? '');
  return m ? `${m[3]}/${m[2]}/${m[1].slice(2)}` : VO_NGHIA;
};
/** '2026-08' => 'T8/26' */
export const thangNgan = (t: string | null | undefined): string => fmtThang(t).replace(/\/\d{2}(\d{2})$/, '/$1');
/** Số ngày từ a tới b (chuỗi ngày) */
export const soNgayGiua = (a: string, b: string): number => Math.round((Date.parse(`${b.slice(0, 10)}T00:00:00Z`) - Date.parse(`${a.slice(0, 10)}T00:00:00Z`)) / 86_400_000);

const VN = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});
/** Thời điểm ISO => 'YYYY-MM-DD HH:mm' giờ VN; sai => null */
export const gioVN = (iso: string | null | undefined): string | null => {
  const d = iso ? new Date(iso) : null;
  if (!d || Number.isNaN(d.getTime())) return null;
  const p = Object.fromEntries(VN.formatToParts(d).map(x => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
};
/** Thời điểm ISO => '21/11 18:12' giờ VN */
export const lucNgan = (iso: string | null | undefined): string => {
  const g = gioVN(iso);
  return g ? `${ngayNgan(g)} ${g.slice(11)}` : VO_NGHIA;
};

export type MucTuoi = 'moi' | 'cu' | 'tre';
/** Số giờ từ lần nạp tới giờ; sai => null */
export const soGioCu = (iso: string | null | undefined, luc = Date.now()): number | null => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? Math.max(0, (luc - t) / 3_600_000) : null;
};
/** Độ tươi: < 12 giờ mới · ≤ 48 giờ cũ · còn lại trễ (không biết = trễ) */
export const mucTuoi = (iso: string | null | undefined, luc = Date.now()): MucTuoi => {
  const h = soGioCu(iso, luc);
  return h === null ? 'tre' : h < 12 ? 'moi' : h <= 48 ? 'cu' : 'tre';
};

/** Cắt chữ dài: 'abcdef', 4 => 'abc…' */
/** Số tháng đủ dùng: > 60 tháng ghi '> 5 năm', ≥ 24 tháng ghi năm, còn lại 'n tháng' (dùng chung mọi mục, 27/11/2026) */
export const duDung = (thang: number | null | undefined): string =>
  !chuan(thang) ? VO_NGHIA : thang > 60 ? '> 5 năm' : thang >= 24 ? `${so(thang / 12, 1)} năm` : `${so(thang, thang < 10 ? 1 : 0)} tháng`;

export const catChu = (s: string, n: number): string => (s.length > n ? `${s.slice(0, Math.max(1, n - 1))}…` : s);
