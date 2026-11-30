import type { DongLenh, KetQua } from '../../services/nhapKhoSapApi';
import { khopTim } from './xuLyDoiChieu';

// Hàm thuần của trang Đối chiếu nhập kho, nguồn MB51 (theo tháng, lệnh). Phân loại và chia tiền khớp / chờ / phải xử lý
// làm ở máy chủ (backend/src/server/doiChieuMb51.ts); ở đây chỉ lọc, cộng, nhãn, bảng Excel.

/** khongLenh: dòng Kho không ghép được vào lệnh nào, không tính là lệnh phải xử lý */
export type Nhom = 'khop' | 'cho' | 'kiem' | 'khongLenh';
export const NHOM_CUA: Record<KetQua, Nhom> = {
  khop: 'khop', lechThang: 'khop', boPhan: 'cho', choSap: 'cho',
  appNhieu: 'kiem', sapNhieu: 'kiem', chiSap: 'kiem', daHuy: 'kiem', khacDvt: 'kiem', khongLenh: 'khongLenh',
};
export const KET_QUA = Object.keys(NHOM_CUA) as KetQua[];
export const NHAN: Record<KetQua, string> = {
  khop: 'Khớp', lechThang: 'Khớp, khác tháng', boPhan: 'Nhập bộ phận', choSap: 'Chờ ghi nốt', appNhieu: 'Kho nhiều hơn',
  sapNhieu: 'SAP nhiều hơn', chiSap: 'Chỉ có ở SAP', daHuy: 'SAP đã hủy (102)', khacDvt: 'Khác ĐVT', khongLenh: 'Kho không ghi số lệnh',
};
export const MO_TA: Record<KetQua, string> = {
  khop: 'Số lượng trong tháng bằng nhau',
  lechThang: 'Tháng này lệch nhưng luỹ kế các tháng liền nhau đã nạp bằng nhau',
  boPhan: 'Hai bên số lượng 0, Kho đã ghi tiền',
  choSap: 'Phần nhập từ ngày cuối có số liệu trở đi, bên kia có thể chưa ghi xong',
  appNhieu: 'Phần số lượng Kho vượt SAP, gồm cả lệnh SAP chưa nhập',
  sapNhieu: 'Số lượng SAP vượt Kho',
  chiSap: 'SAP có chứng từ, Kho không có dòng nào trong tháng',
  daHuy: 'SAP thuần trong tháng không còn số lượng do hủy 102, Kho vẫn còn số lượng',
  khacDvt: 'Kho và SAP ghi hai đơn vị khác nhau, chưa so được',
  khongLenh: 'Dòng Kho trống lệnh hoặc lệnh 0, không ghép được',
};
const [XANH, VANG, DO] = ['bg-emerald-100 text-emerald-800', 'bg-amber-100 text-amber-800', 'bg-rose-100 text-rose-800'];
export const MAU: Record<KetQua, string> = {
  khop: XANH, lechThang: XANH, boPhan: 'bg-violet-100 text-violet-800', choSap: VANG,
  appNhieu: DO, sapNhieu: DO, chiSap: DO, daHuy: DO, khacDvt: DO, khongLenh: 'bg-slate-200 text-slate-700',
};
export const nhanKetQua = (d: Pick<DongLenh, 'ketQua' | 'phu'>): string =>
  d.ketQua === 'choSap' ? (d.phu === 'choApp' ? 'Chờ Kho' : 'Chờ SAP') : d.phu === 'sapChuaNhap' ? `${NHAN.appNhieu} · SAP chưa nhập` : NHAN[d.ketQua];
export const nhanDvt = (d: Pick<DongLenh, 'dvt' | 'dvtApp' | 'ketQua'>): string =>
  d.ketQua === 'khacDvt' ? `${d.dvt ?? '?'} / kho ${d.dvtApp.join(', ')}` : d.dvt ?? '';

/** Nhóm (kiem = mặc định, khopNhom = cả "khớp, khác tháng") hoặc 1 lý do */
export type Loc = 'tatCa' | 'kiem' | 'cho' | 'khopNhom' | KetQua;
export const NHOM_LOC: [Loc, Nhom | null, string][] = [['kiem', 'kiem', 'Phải xử lý'], ['cho', 'cho', 'Chờ'], ['khopNhom', 'khop', 'Khớp'], ['tatCa', null, 'Tất cả']];
export const laKetQua = (l: Loc): l is KetQua => l in NHOM_CUA;
/** Nút nhóm chứa bộ lọc đang chọn */
export const nhomLoc = (l: Loc): Loc => (laKetQua(l) ? NHOM_LOC.find(x => x[1] === NHOM_CUA[l])?.[0] ?? 'tatCa' : l);
export const hopLoc = (k: KetQua, l: Loc): boolean =>
  l === 'tatCa' || (laKetQua(l) ? k === l : NHOM_LOC.some(([x, n]) => x === l && n === NHOM_CUA[k]));

const hopChon = (chon: string[], co: string[]) => !chon.length || co.some(x => chon.includes(x));
export interface BoLoc { loc: Loc; xuong: string[]; ct: string[]; tim: string }
/** Tiền bên lớn hơn: xếp khi chênh bằng nhau hoặc tháng chưa có tiền SAP */
const tienXep = (d: DongLenh): number => Math.max(Math.abs(d.tt), Math.abs(d.ttSap ?? 0));
/** |Chênh tiền|; bụi làm tròn (dưới 0,05 triệu) coi là 0 */
const lech = (d: DongLenh): number => {
  const v = Math.abs(chenhTien(d) ?? 0);
  return v < 0.05 ? 0 : v;
};
/** Lọc + xếp theo |chênh tiền| giảm dần, rồi tiền */
export const locDong = (dong: DongLenh[], l: BoLoc): DongLenh[] =>
  dong
    .filter(d => hopLoc(d.ketQua, l.loc) && hopChon(l.xuong, d.xuong) && hopChon(l.ct, d.ct)
      && khopTim(l.tim, [d.lenh, ...d.idSap, ...d.hex, d.ten, ...d.ct, d.tenCt]))
    .sort((a, b) => lech(b) - lech(a) || tienXep(b) - tienXep(a) || Math.abs(b.chenh ?? 0) - Math.abs(a.chenh ?? 0) || a.khoa.localeCompare(b.khoa));

export type Dem = Record<KetQua, number>;
export const tinhDem = (dong: Pick<DongLenh, 'ketQua'>[]): Dem => {
  const t = Object.fromEntries(KET_QUA.map(k => [k, 0])) as Dem;
  for (const d of dong) t[d.ketQua]++;
  return t;
};
export const demLoc = (t: Dem, l: Loc): number => KET_QUA.reduce((s, k) => s + (hopLoc(k, l) ? t[k] : 0), 0);

/** Tiền Kho tới ngày "den" (cùng mốc với ttSap) */
export const ttApp = (d: Pick<DongLenh, 'tt' | 'ttSau'>): number => d.tt - d.ttSau;
/** Kho − SAP (triệu); null: tháng chưa có giá trị SAP */
export const chenhTien = (d: Pick<DongLenh, 'tt' | 'ttSau' | 'ttSap'>): number | null => (d.ttSap === null ? null : ttApp(d) - d.ttSap);
export interface TongTien { app: number; sap: number; chenh: number; pt: number | null; appSau: number; sapSau: number }
/** Tổng hai bên của các dòng đã lọc; null: tháng chưa có giá trị SAP */
export const tinhTongTien = (dong: DongLenh[]): TongTien | null => {
  if (dong.some(d => d.ttSap === null)) return null;
  const c = (f: (d: DongLenh) => number) => dong.reduce((s, d) => s + f(d), 0);
  const app = c(ttApp), sap = c(d => d.ttSap ?? 0), hieu = app - sap;
  // Bụi làm tròn (dưới 0,05 triệu / 0,05%) là 0, không để màn hình ghi "<0.01" hay "-0.0%"
  const chenh = Math.abs(hieu) < 0.05 ? 0 : hieu, pt = app > 0 ? (chenh / app) * 100 : null;
  return { app, sap, chenh, pt: pt !== null && Math.abs(pt) < 0.05 ? 0 : pt, appSau: c(d => d.ttSau), sapSau: c(d => d.ttSapSau ?? 0) };
};

/** Cửa sổ lệnh: dòng thuộc tháng đang xem (bảng chỉ so tháng này; tháng khác in mờ, không cộng) */
export const laTrongThang = (ngay: string | null, thang: string): boolean => !!ngay && ngay.slice(0, 7) === thang;

type O = string | number | null;
export const bangExcel = (dong: DongLenh[]): O[][] => [
  ['Lệnh', 'HEX', 'ID SAP', 'Tên hạng mục', 'Mã CT', 'Công trình', 'Xưởng', 'ĐVT', 'ĐVT kho', 'SAP 101', 'SAP 102', 'SAP thuần', 'Kho', 'Chênh (Kho − SAP)',
    'SAP sau ngày chốt', 'Kho sau ngày chốt', 'Tiền Kho (triệu)', 'Tiền SAP (triệu)', 'Chênh tiền (Kho − SAP)', 'Tiền Kho sau ngày chốt', 'Tiền SAP sau ngày chốt', 'Tiền khớp', 'Tiền chờ', 'Tiền phải xử lý', 'Kết quả'],
  ...dong.map((d): O[] => [
    d.lenh, d.hex.join(', '), d.idSap.join(', '), d.ten, d.ct.join(', '), d.tenCt, d.xuong.join(', '), d.dvt, d.dvtApp.join(', '), d.sap101, d.sap102, d.sap,
    d.app, d.chenh, d.sapSau, d.appSau, ttApp(d), d.ttSap, chenhTien(d), d.ttSau, d.ttSapSau, d.ttKhop, d.ttCho, d.ttKiem, nhanKetQua(d),
  ]),
];
