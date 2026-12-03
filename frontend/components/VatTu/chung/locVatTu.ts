import { DS_BAC, VIEW_VT, type Bac, type SoView } from './khai';

// Bộ lọc trên URL (hàm thuần — test locVatTu.test.ts). Cùng bộ khoá cho cả 5 view; mỗi view đọc khoá mình nhận (README.md).
export const KHOA_LOC = ['nhom', 'ma', 'tab', 'tt', 'loi', 'bac', 'ct', 'loai', 'hs', 'q', 'xem', 'ky', 'dvt', 'tu', 'kt'] as const;
export type KhoaLoc = typeof KHOA_LOC[number];
export type LocVatTu = Partial<Record<KhoaLoc, string>>;
export type DatLoc = Partial<Record<KhoaLoc, string | number | null | undefined>>;

/** dvt = '' là giá trị thật (dòng không ghi ĐVT) nên giữ; khoá khác trống thì bỏ */
const coGiaTri = (k: KhoaLoc, v: string | number | null | undefined): v is string | number =>
  v !== null && v !== undefined && (v !== '' || k === 'dvt');

export const docLoc = (q: URLSearchParams): LocVatTu => {
  const ra: LocVatTu = {};
  for (const k of KHOA_LOC) { const v = q.get(k); if (v !== null && coGiaTri(k, v)) ra[k] = v; }
  return ra;
};

export const ghiLoc = (l: DatLoc): URLSearchParams => {
  const q = new URLSearchParams();
  for (const k of KHOA_LOC) { const v = l[k]; if (coGiaTri(k, v)) q.set(k, String(v)); }
  return q;
};

/** View có bộ lọc kỳ thời gian kt (chung/kyLoc) — đi giữa các view này thì giữ kỳ */
export const VIEW_CO_KY: readonly SoView[] = [2, 3];
/** Bộ lọc khi sang view `den`: giữ nhom (trừ khi giu = false) + kỳ kt (giữa view 2 ↔ 3), ghi tu = view đang đứng; khoá `o` đè lên */
export const locKhiDi = (hienTai: LocVatTu, dang: SoView, den: SoView, o: DatLoc = {}, giu = true): DatLoc => {
  const n: DatLoc = {};
  if (giu && hienTai.nhom) n.nhom = hienTai.nhom;
  if (hienTai.kt && VIEW_CO_KY.includes(den)) n.kt = hienTai.kt;
  Object.assign(n, o);
  if (den !== dang && !('tu' in o)) n.tu = dang;
  return n;
};

/** Đường dẫn HashRouter (không có dấu #) */
export const duongView = (v: SoView, l: DatLoc = {}): string => {
  const s = ghiLoc(l).toString();
  return VIEW_VT[v].duong + (s ? `?${s}` : '');
};

/** View trước đó từ khoá tu ('1'–'5'), khác view đang đứng; không có => null */
export const viewTu = (l: LocVatTu, dang: SoView): SoView | null => {
  const n = Number(l.tu);
  return n >= 1 && n <= 5 && Number.isInteger(n) && n !== dang ? (n as SoView) : null;
};

export const tenLocMacDinh = (k: KhoaLoc, v: string): string => {
  const dau: Partial<Record<KhoaLoc, string>> = { bac: 'Bậc', ct: 'CT', tt: 'Trạng thái', ma: 'Mã', loi: 'Lỗi', dvt: 'ĐVT', q: 'Tìm' };
  return dau[k] ? `${dau[k]} ${v || '(trống)'}` : `${k}: ${v}`;
};

/** Bật / tắt 1 bậc trong chuỗi 'B1,B2' (giữ thứ tự B1→B6, bỏ khoá lạ); bỏ hết => null — chip LocBac chọn nhiều (28/11/2026) */
export const batBac = (chon: string | undefined, b: Bac): string | null => {
  const c = chon ? chon.split(',') : [];
  const moi = c.includes(b) ? c.filter(x => x !== b) : [...c, b];
  return DS_BAC.filter(x => moi.includes(x)).join(',') || null;
};

/** '101,115' => ['101','115']; trống => null */
export const tachLoc = (v: string | undefined): string[] | null => (v ? v.split(',').filter(Boolean) : null);
