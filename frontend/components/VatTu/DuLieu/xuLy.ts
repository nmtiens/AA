import type { CongTrinh, DongKhoi, Khoi } from '../../../services/vtDuLieuApi';
import type { Mau } from '../chung/khai';
import type { LocVatTu } from '../chung/locVatTu';

// Hàm thuần của view 5 (test: xuLy.test.ts). Khoá trạng thái / cờ lỗi / bậc tuổi khớp backend/src/routes/vtDuLieu.ts.
// 27/11/2026: tách 'choNhuCau' (chưa PO, ghi chú về theo nhu cầu SX) khỏi chưa mua, 'ccld' khỏi tạm dừng; "quá hạn" chỉ còn trễ thật.
// 02/12/2026: tách 'giaCong' (gia công ngoài, đang về) khỏi 'khac' => 'khac' chỉ còn tạm dừng (giữ tên khoá cho URL cũ).
export type KhoaTt =
  'chuaMua' | 'choNhuCau' | 'dungHen' | 'tre' | 'nhuCau' | 'ccld' | 'giaCong' | 'khac' | 'dongThieu' | 'dongKhongPo' | 'veDu' | 'huy';
/** khoá lọc -> các trạng thái sqlTrangThai. Thứ tự = thứ tự chip (việc cần làm trước, về đủ / hủy cuối) */
export const TT: Record<KhoaTt, { ten: string; mau: Mau; g: string[]; gt: string }> = {
  chuaMua: { ten: 'Chưa mua', mau: 'cho', g: ['chuaMua'], gt: 'Chưa có PO, phải mua.' },
  choNhuCau: { ten: 'Chờ nhu cầu SX', mau: '#B9C1CE', g: ['choNhuCau'], gt: 'Chưa có PO, ghi chú về theo nhu cầu sản xuất / dùng trước tồn kho: cố ý chưa mua.' },
  dungHen: { ten: 'Đang về đúng hẹn', mau: 'dungHen', g: ['dungHen', 'motPhan'], gt: 'Có PO, chưa tới hạn giao (gồm về một phần).' },
  tre: { ten: 'Trễ hạn', mau: 'tre', g: ['tre'], gt: 'Có PO, đã quá hạn giao.' },
  nhuCau: { ten: 'Giữ ở NCC theo nhu cầu', mau: 'nhuCau', g: ['theoNhuCau'], gt: 'Đã quá hạn giao nhưng cố ý về theo nhu cầu SX: không tính trễ.' },
  ccld: { ten: 'CCLD', mau: '#9AA5B8', g: ['ccld'], gt: 'Nhà cung cấp lo cả lắp đặt (ghi chú CCLD / PO cung cấp lắp đặt): không chờ về kho.' },
  giaCong: { ten: 'Gia công ngoài', mau: '#8FA9C4', g: ['giaCong'], gt: 'PR gia công đã có PO, chưa về đủ.' },
  khac: { ten: 'Tạm dừng', mau: 'xam', g: ['tamDung'], gt: 'PO hủy / tạm ngưng / pending.' },
  dongThieu: { ten: 'Đóng chưa nhận đủ', mau: 'loi', g: ['dongThieu'], gt: 'SAP đã đóng dòng mà SL nhận chưa đủ: mua hàng rà lại.' },
  dongKhongPo: { ten: 'Đóng không PO', mau: '#A993DB', g: ['dongKhongPo'], gt: 'Đã đóng / nhập kho mà không có số PO.' },
  veDu: { ten: 'Về đủ', mau: 'veDu', g: ['du'], gt: 'Đã nhận đủ.' },
  huy: { ten: 'Hủy', mau: 'huy', g: ['huy'], gt: 'Dòng HỦY, chỉ hiện khi bật.' },
};
export const DS_TT = Object.keys(TT) as KhoaTt[];
/** Tên trạng thái chuẩn của 1 dòng */
export const TEN_TT: Record<string, string> = {
  chuaMua: 'Chưa mua', choNhuCau: 'Chờ nhu cầu SX', dungHen: 'Đang về đúng hẹn', motPhan: 'Đang về đúng hẹn (đã về một phần)', tre: 'Trễ hạn',
  theoNhuCau: 'Giữ ở NCC theo nhu cầu', giaCong: 'Gia công ngoài', ccld: 'CCLD', tamDung: 'Tạm dừng', du: 'Về đủ',
  dongThieu: 'Đóng chưa nhận đủ', dongKhongPo: 'Đóng không PO', huy: 'Hủy',
};
export const KHOA_CUA_TT: Record<string, KhoaTt> = Object.fromEntries(DS_TT.flatMap(k => TT[k].g.map(x => [x, k])));
/** Đang về (có PO, còn chờ) — = TT_DANG_VE của backend, dùng cho MỌI khối */
export const TT_CHO = ['dungHen', 'motPhan', 'tre', 'theoNhuCau', 'giaCong'];
/** Còn phải chờ (chưa mua + chờ nhu cầu + đang về) — = TT_CON_CHO */
export const TT_CON_CHO = ['chuaMua', 'choNhuCau', ...TT_CHO];

export type BoPhan = 'Mua hàng' | 'PC' | 'Kho / SAP' | 'Thông tin';
export interface ThongTinLoi { bit: number; nhan: string; ten: string; moTa: string; ai: BoPhan; gia?: true; thongTin?: true }
export const LOI: Record<string, ThongTinLoi> = {
  thieuMa: { bit: 1, nhan: 'Thiếu mã SAP', ten: 'Thiếu mã SAP (nhóm có mã)', ai: 'PC', moTa: 'Nhóm vốn có mã SAP mà dòng không ghi mã: không nối được sang tồn và tiêu hao.' },
  nhanVuot: { bit: 2, nhan: 'Nhận vượt > 5%', ten: 'Nhận vượt yêu cầu > 5%', ai: 'Kho / SAP', moTa: 'SL đã nhận lớn hơn SL yêu cầu quá 5% (dưới 5% coi là làm tròn).' },
  // Quy đổi đơn vị TẠM (backend heSoGiaVatTu.ts), 2 cờ tách 02/12/2026: bê tông lộ mức giá => chỉ người có quyền giá; sấy gỗ chia SL
  // (người không có quyền giá cũng thấy SL đã chia) => ai cũng thấy
  betong117: { bit: 8, nhan: 'Đã quy đổi giá ÷1.000', ten: 'Đã quy đổi đơn giá bê tông', ai: 'Mua hàng', moTa: 'Bê tông 117 / 499 ghi đơn giá trên 10 triệu/M3 (gấp 1.000): app đang chia tạm 1.000 đơn giá + thành tiền, giữ số lượng. Số trên trang đã là số sau quy đổi.', gia: true },
  sayDm3: { bit: 32768, nhan: 'Đã quy đổi SL dm³ → m³', ten: 'Đã quy đổi SL sấy gỗ (dm³ → m³)', ai: 'Mua hàng', moTa: 'PR gia công sấy gỗ nhóm 806 ghi số lượng theo dm³ dưới ĐVT M3: app đang chia tạm 1.000 mọi cột số lượng + thành tiền, đơn giá giữ đồng / m³ (SL hàng về thực tế của kho đã là m³, không chia). Số trên trang đã là số sau quy đổi.' },
  thieuTracking: { bit: 16, nhan: 'Thiếu mã công trình', ten: 'Thiếu TrackingNo', ai: 'PC', moTa: 'Không biết thuộc công trình nào.' },
  poTrong: { bit: 32, nhan: 'Trống tình trạng PO', ten: 'Đang về, trống tình trạng PO', ai: 'Mua hàng', moTa: 'Dòng có PO đang về mà không ghi tình trạng PO: không theo dõi được.' },
  thieuGia: { bit: 1024, nhan: 'Có PO, không đơn giá', ten: 'Có PO mà không có đơn giá', ai: 'Mua hàng', moTa: 'Giá trị dòng tính bằng 0. Không kể dòng chưa mua / đóng không PO (chưa có giá là đúng).' },
  khongMa: { bit: 2048, nhan: 'Không mã (499 / 117)', ten: 'Không mã: nhóm 499 / 117 mua ngoài', ai: 'Thông tin', thongTin: true, moTa: 'Nhóm 499 Vật tư khác và 117 VLXD mua ngoài không có mã SAP: chỉ để biết, không cần sửa.' },
  khongNgayVe: { bit: 16384, nhan: 'Về đủ không ghi ngày về', ten: 'Về đủ, không ghi ngày thực tế về', ai: 'Kho / SAP', moTa: 'Dòng đã về đủ mà trống ngày thực tế về: mục Đặt – Mua không tính được % kịp ngày cần.' },
};
/** Không đơn giá (kể cả chưa mua) */
export const BIT_KHONG_GIA = 256;
/** Cờ phụ của dòng 'dongThieu' (backend CO_DONG_THIEU): thiếu < 5% = sai số làm tròn; chưa nhận gì */
export const BIT_THIEU_NHO = 4096, BIT_CHUA_NHAN = 8192;
/** Đóng chưa nhận đủ, tách: thiếu ≥ 5% (chưa nhận gì / nhận thiếu) và thiếu < 5% (làm tròn, không cần rà) */
export const tachDongThieu = (k: Khoi, ds: DongKhoi[]) => {
  const a = theoTt(k, ds, ['dongThieu']), nho = a.filter(d => (d[I.co] & BIT_THIEU_NHO) !== 0), lon = a.filter(d => (d[I.co] & BIT_THIEU_NHO) === 0);
  const chua = lon.filter(d => (d[I.co] & BIT_CHUA_NHAN) !== 0);
  return { n: cong(lon, I.n), tien: cong(lon, I.tienCon), chuaNhan: cong(chua, I.n), nhanThieu: cong(lon, I.n) - cong(chua, I.n), nho: cong(nho, I.n), tienNho: cong(nho, I.tienCon) };
};
/** Bỏ chữ hoa đầu câu để ghép giữa câu, giữ chữ viết tắt (PO, SAP, CCLD, HỦY) */
export const thuongDau = (s: string): string => (/^\p{Lu}{2}/u.test(s) ? s : s.charAt(0).toLocaleLowerCase('vi') + s.slice(1));

/** "Dòng lỗi" của bảng nhóm: mọi cờ lỗi trừ khongMa (thông tin) */
export const BIT_DONG_LOI = Object.values(LOI).filter(x => !x.thongTin).reduce((a, x) => a | x.bit, 0);
/** Nhãn chữ của mặt nạ cờ (cột Lỗi, xuất file) */
export const nhanLoi = (co: number, coGia = true): string =>
  Object.values(LOI).filter(x => (co & x.bit) !== 0 && (coGia || !x.gia)).map(x => x.nhan).join('; ');

// ---- Bậc tuổi (backend BAC_TUOI): chưa mua / chờ nhu cầu theo tuổi PR; trễ / theo nhu cầu theo số ngày quá hạn ----
export const BAC_TUOI = ['0–14', '15–30', '31–90', '91–180', '> 180'] as const;
export const docBac = (b: string | undefined): number | undefined => {
  const n = b === undefined || b === '' ? NaN : Number(b);
  return Number.isInteger(n) && n >= 0 && n < BAC_TUOI.length ? n : undefined;
};
/** Nhãn bậc theo trạng thái đang lọc: trễ / giữ theo nhu cầu = số ngày quá hạn; chưa mua / chờ nhu cầu = tuổi PR; lẫn / không lọc = cả hai */
export const nhanBac = (bac: number, khoaTt: string[]): string => {
  const qh = ['tre', 'nhuCau'], cm = ['chuaMua', 'choNhuCau'];
  const loai = khoaTt.length && khoaTt.every(k => qh.includes(k)) ? 'quá hạn'
    : khoaTt.length && khoaTt.every(k => cm.includes(k)) ? 'tuổi PR' : 'tuổi PR / quá hạn';
  return `${loai} ${BAC_TUOI[bac]} ngày`;
};
/** Nhiều bậc (URL bac=3,4 — chọn nhiều 28/11/2026): hợp lệ, bỏ trùng, tăng dần; '' / không có => [] */
export const docDsBac = (b: string | undefined): number[] =>
  [...new Set((b ?? '').split(',').map(x => docBac(x.trim())).filter((n): n is number => n !== undefined))].sort((x, y) => x - y);
/** Nhãn nhiều bậc: 1 bậc như nhanBac; nhiều bậc "quá hạn 91–180, > 180 ngày" */
export const nhanDsBac = (bacs: number[], khoaTt: string[]): string =>
  bacs.length === 1 ? nhanBac(bacs[0], khoaTt) : nhanBac(0, khoaTt).replace(BAC_TUOI[0], bacs.map(b => BAC_TUOI[b]).join(', '));

// ---- ĐVT nhiều giá trị (URL dvt): '' 1 mình = dòng không ghi ĐVT (như cũ); trong danh sách dòng trống ghi '~' (khớp backend DVT_TRONG) ----
export const DVT_TRONG = '~';
/** undefined => null (không lọc) */
export const docDsDvt = (dvt: string | undefined): string[] | null =>
  dvt === undefined ? null : [...new Set(dvt.split(',').map(x => x.trim()).map(x => (x === DVT_TRONG ? '' : x)))];
export const ghiDsDvt = (ds: string[]): string | null =>
  !ds.length ? null : ds.length === 1 && ds[0] === '' ? '' : ds.map(x => x || DVT_TRONG).join(',');

// ---- Khoảng ngày PR (khoá URL ky = 'YYYY-MM-DD~YYYY-MM-DD'; một đầu có thể trống) ----
const LA_NGAY = /^\d{4}-\d{2}-\d{2}$/;
export const docKy = (ky: string | undefined): { tu: string | null; den: string | null } => {
  const [a = '', b = ''] = (ky ?? '').split('~');
  const tu = LA_NGAY.test(a) ? a : null, den = LA_NGAY.test(b) ? b : null;
  return tu && den && tu > den ? { tu: den, den: tu } : { tu, den };
};
export const ghiKy = (tu: string | null, den: string | null): string | null => (tu || den ? `${tu ?? ''}~${den ?? ''}` : null);

const coKhoa = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
/** Khoá lọc phụ (không có chip riêng) — 02/12/2026: dongThieu5 = đóng chưa nhận đủ mà thiếu ≥ 5% (bỏ dòng có BIT_THIEU_NHO),
 *  khớp thẻ "Đóng mà còn thiếu ≥ 5%" và backend TT_PHU */
export const TT_PHU: Record<string, { ten: string; g: string[] }> = {
  dongThieu5: { ten: 'Đóng thiếu ≥ 5%', g: ['dongThieu'] },
};
/** Khoá tt của URL hợp lệ, bỏ trùng. 02/12/2026: nhận thêm khoá phụ (TT_PHU) và trạng thái gốc (vd tamDung — link mục Đặt – Mua);
 *  trạng thái gốc trùng đúng 1 khoá chip (tamDung = khac) đổi về khoá đó để chip sáng đúng */
export const tachTt = (tt: string | undefined): string[] => [...new Set((tt ? tt.split(',') : []).flatMap(k => {
  if (k === 'dangVe' || coKhoa(TT, k) || coKhoa(TT_PHU, k)) return [k];
  if (!coKhoa(KHOA_CUA_TT, k)) return [];
  const kt = KHOA_CUA_TT[k];
  return [TT[kt].g.length === 1 ? kt : k];
}))];
/** Trạng thái gốc của 1 khoá lọc (đã qua tachTt) */
const ttCuaKhoa = (k: string): string[] =>
  k === 'dangVe' ? TT_CHO : coKhoa(TT, k) ? TT[k as KhoaTt].g : coKhoa(TT_PHU, k) ? TT_PHU[k].g : [k];
/** Các trạng thái của khoá lọc tt; null = không lọc */
export const ttCuaLoc = (tt: string | undefined): string[] | null => {
  const ks = tachTt(tt);
  return ks.length ? [...new Set(ks.flatMap(ttCuaKhoa))] : null;
};
/** Đang lọc "đóng thiếu ≥ 5%" mà không khoá nào khác lấy cả dòng đóng thiếu => bỏ dòng thiếu < 5% (khớp backend thieuLon) */
export const boThieuNho = (tt: string | undefined): boolean => {
  const ks = tachTt(tt);
  return ks.includes('dongThieu5') && !ks.filter(k => k !== 'dongThieu5').flatMap(ttCuaKhoa).includes('dongThieu');
};
/** Tên khoá lọc tt (chip bỏ lọc, tiêu đề bảng) */
export const tenKhoaTt = (k: string): string =>
  k === 'dangVe' ? 'Đang về (mọi loại)' : coKhoa(TT, k) ? TT[k as KhoaTt].ten : coKhoa(TT_PHU, k) ? TT_PHU[k].ten : TEN_TT[k] ?? k;
/** Ô Trạng thái chọn nhiều: 'dangVe' (mọi loại đang về) không đi cùng khoá khác — vừa tick riêng nó thì chỉ còn nó, còn lại bỏ nó */
export const chonTtNhieu = (dang: string[], v: string[]): string[] => {
  const moi = v.filter(k => !dang.includes(k));
  if (moi.length === 1 && moi[0] === 'dangVe') return ['dangVe'];
  return v.length > 1 ? v.filter(k => k !== 'dangVe') : v;
};
/** Lỗi đang lọc (bỏ khoá lạ / đã bỏ và lỗi lộ giá khi không có quyền giá) */
export const loiHopLe = (loi: string | undefined, coGia: boolean): string | undefined =>
  loi && coKhoa(LOI, loi) && (coGia || !LOI[loi].gia) ? loi : undefined;
/** Nhiều lỗi (URL loi=thieuMa,nhanVuot): từng khoá qua loiHopLe, bỏ trùng, giữ thứ tự chọn */
export const dsLoiHopLe = (loi: string | undefined, coGia: boolean): string[] =>
  [...new Set((loi ?? '').split(',').map(k => loiHopLe(k.trim(), coGia)).filter((k): k is string => !!k))];

// Hiện dòng HỦY (khoá URL `xem=huy`; đang lọc trạng thái Hủy thì tự hiện). 02/12/2026: bỏ ẩn 806 / 4xx / 800 => chỉ còn HỦY ẩn
// mặc định; URL cũ có xem=806,4xx,800 bỏ qua các khoá đó.
export const docXemHuy = (xem: string | undefined, tt?: string): boolean =>
  (xem ?? '').split(',').includes('huy') || tachTt(tt).includes('huy');
/** Ô dán nhiều mã / PR / PO: gọn khoảng trắng, xuống dòng thành 1 dấu cách */
export const gonDan = (s: string): string => s.trim().replace(/[\s,;]+/g, ' ');

/** Ô công trình: dán nhiều mã cách phẩy / chấm phẩy / xuống dòng. Khớp đúng mã, không có thì mã / tên chứa chữ gõ và CHỈ 1 công trình;
 *  chưa tải được danh sách thì lấy nguyên chữ. Không nhận ra => bỏ qua mục đó. */
export const timCt = (s: string, ds: CongTrinh[] | null): string[] => {
  const thuong = (x: string) => x.normalize('NFC').toLocaleLowerCase('vi');
  const ra = s.split(/[,;\n\t]+/).map(x => x.trim()).filter(Boolean).flatMap(x => {
    if (!ds) return [x];
    const t = thuong(x), dung = ds.find(c => thuong(c.ct) === t);
    if (dung) return [dung.ct];
    const gan = ds.filter(c => c.ct !== '-' && (thuong(c.ct).includes(t) || thuong(c.ten ?? '').includes(t)));
    return gan.length === 1 ? [gan[0].ct] : [];
  });
  return [...new Set(ra)];
};

// ---- Khối gom ----
/** Vị trí số trong 1 dòng khối: [nhóm, ĐVT, tt, cờ, bậc, n, yc, nhận, còn, tiền PR?, tiền nhận?, tiền còn?] */
export const I = { co: 3, bac: 4, n: 5, yc: 6, nhan: 7, con: 8, tien: 9, tienNhan: 10, tienCon: 11 } as const;
export type LocKhoi = Pick<LocVatTu, 'tt' | 'loi' | 'dvt' | 'bac'>;
/** Lọc trạng thái / lỗi / ĐVT / bậc tuổi trên khối gom; bo = khoá bỏ qua. Mỗi khoá nhận nhiều giá trị cách phẩy (OR trong khoá,
 *  AND giữa các khoá; nhiều lỗi = dòng có ít nhất 1 lỗi) — khớp dieuKien của backend vtDuLieu.ts */
export const locKhoi = (k: Khoi, l: LocKhoi, bo: Partial<Record<keyof LocKhoi, true>> = {}): DongKhoi[] => {
  const tt = bo.tt ? null : ttCuaLoc(l.tt), boNho = !bo.tt && boThieuNho(l.tt);
  const bit = bo.loi ? 0 : dsLoiHopLe(l.loi, true).reduce((a, x) => a | LOI[x].bit, 0);
  const dvt = bo.dvt ? null : docDsDvt(l.dvt), bac = bo.bac ? [] : docDsBac(l.bac);
  return k.dong.filter(d => (!tt || tt.includes(k.tt[d[2]])) && !(boNho && (d[I.co] & BIT_THIEU_NHO) !== 0)
    && (!bit || (d[I.co] & bit) !== 0)
    && (!dvt || dvt.includes(k.dvt[d[1]])) && (!bac.length || bac.includes(d[I.bac])));
};
export const cong = (ds: DongKhoi[], i: number): number => ds.reduce((s, d) => s + (d[i] ?? 0), 0);
export const theoTt = (k: Khoi, ds: DongKhoi[], tt: string[]): DongKhoi[] => ds.filter(d => tt.includes(k.tt[d[2]]));

/** Chip trạng thái: số dòng + tiền còn lại (triệu) mỗi khoá; bỏ khoá 0 dòng (trừ khoá đang lọc) */
export const demChip = (k: Khoi, ds: DongKhoi[], dang: string[] = []): Array<{ k: KhoaTt; n: number; tien: number }> =>
  DS_TT.map(kt => { const a = theoTt(k, ds, TT[kt].g); return { k: kt, n: cong(a, I.n), tien: cong(a, I.tienCon) }; })
    .filter(x => x.n > 0 || dang.includes(x.k));

/** Bậc tuổi: v[bậc] = [lớp 1, lớp 2] số dòng. chuaMua: [chưa mua, chờ nhu cầu]; quaHan: [trễ, giữ theo nhu cầu] */
export const theoBac = (k: Khoi, ds: DongKhoi[]): { chuaMua: number[][]; quaHan: number[][] } => {
  const rong = () => BAC_TUOI.map(() => [0, 0]);
  const ra = { chuaMua: rong(), quaHan: rong() };
  for (const d of ds) {
    const b = d[I.bac], t = k.tt[d[2]];
    if (b < 0 || b >= BAC_TUOI.length) continue;
    if (t === 'chuaMua') ra.chuaMua[b][0] += d[I.n];
    else if (t === 'choNhuCau') ra.chuaMua[b][1] += d[I.n];
    else if (t === 'tre') ra.quaHan[b][0] += d[I.n];
    else if (t === 'theoNhuCau') ra.quaHan[b][1] += d[I.n];
  }
  return ra;
};

/** Bảng "Việc sửa dữ liệu": mỗi lỗi — dòng còn chờ (TT_CON_CHO) và tổng (trừ HỦY) */
export const viecSua = (k: Khoi, ds: DongKhoi[], coGia: boolean): Array<{ k: string; cho: number; tong: number }> =>
  Object.keys(LOI).filter(x => coGia || !LOI[x].gia).map(x => {
    const a = ds.filter(d => (d[I.co] & LOI[x].bit) !== 0 && k.tt[d[2]] !== 'huy');
    return { k: x, cho: cong(a.filter(d => TT_CON_CHO.includes(k.tt[d[2]])), I.n), tong: cong(a, I.n) };
  }).filter(x => x.tong > 0).sort((a, b) => Number(!!LOI[a.k].thongTin) - Number(!!LOI[b.k].thongTin) || b.cho - a.cho || b.tong - a.tong);

export interface DongNhomGom { ma: string; n: number; choN: number; tre: number; cho: number; loi: number; tt: Partial<Record<KhoaTt, number>> }
/** Gom theo nhóm SAP; xếp theo tiền chờ về (có quyền giá) hoặc số dòng còn chờ */
export const gomNhom = (k: Khoi, ds: DongKhoi[], theoTien = false): DongNhomGom[] => {
  const m = new Map<string, DongNhomGom>();
  for (const d of ds) {
    const ma = k.nhom[d[0]], t = k.tt[d[2]], kt = KHOA_CUA_TT[t];
    let x = m.get(ma);
    if (!x) { x = { ma, n: 0, choN: 0, tre: 0, cho: 0, loi: 0, tt: {} }; m.set(ma, x); }
    x.n += d[I.n];
    if (kt) x.tt[kt] = (x.tt[kt] ?? 0) + d[I.n];
    if (TT_CON_CHO.includes(t)) x.choN += d[I.n];
    if (t === 'tre') x.tre += d[I.n];
    if (TT_CHO.includes(t)) x.cho += d[I.tienCon] ?? 0;
    if (d[I.co] & BIT_DONG_LOI) x.loi += d[I.n];
  }
  return [...m.values()].sort((a, b) => (theoTien ? b.cho - a.cho : 0) || b.choN - a.choN || b.n - a.n || a.ma.localeCompare(b.ma));
};
/** Số dòng theo ĐVT, nhiều nhất trước (bỏ ĐVT trống trừ khi đang chọn); các ĐVT đang lọc (khoá URL dvt) luôn có mặt */
export const demDvt = (k: Khoi, ds: DongKhoi[], dang?: string): Array<[string, number]> => {
  const m = new Map<string, number>(), chon = docDsDvt(dang) ?? [];
  for (const d of ds) m.set(k.dvt[d[1]], (m.get(k.dvt[d[1]]) ?? 0) + d[I.n]);
  for (const x of chon) if (!m.has(x)) m.set(x, 0);
  return [...m].filter(([x]) => x || chon.includes(x)).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
};
/** Tiêu đề trang theo chip: trễ thật trước, rồi chưa mua */
export const cauTomTat = (n: number, tre: number, chuaMua: number, so: (x: number) => string): string => {
  if (!n) return 'Không có dòng PR nào theo bộ lọc';
  if (tre) return `${so(tre)} dòng trễ hạn giao${chuaMua ? `, ${so(chuaMua)} dòng chưa mua` : ''}`;
  return chuaMua ? `${so(chuaMua)} dòng chưa mua, không dòng nào trễ hạn` : `${so(n)} dòng PR, không dòng nào trễ hay chưa mua`;
};
