import type { DongLenh, TongThang } from '../../services/nhapKhoSapApi';
import { chenhTien, NHOM_CUA, ttApp } from './xuLyTheoThang';

// Hàm thuần của các thẻ chênh Kho − SAP (tiền triệu, tới ngày chốt). Mỗi dòng thuộc đúng 1 lý do theo NHOM_CUA
// (riêng nhóm Chờ tách Nhập bộ phận / Chờ ghi nốt) nên các lý do cộng đúng bằng chênh.

/** Cũng là bộ lọc bảng khi bấm lý do */
export type KhoaBuoc = 'boPhan' | 'khopNhom' | 'choSap' | 'kiem' | 'khongLenh';
export interface Buoc { khoa: KhoaBuoc; nhan: string; phu: string; so: number; app: number; sap: number; /** Kho − SAP */ chenh: number }
export interface Cau { app: number; sap: number; chenh: number; buoc: Buoc[] }

const THU_TU: KhoaBuoc[] = ['boPhan', 'khopNhom', 'choSap', 'kiem', 'khongLenh'];
const buocCua = (d: Pick<DongLenh, 'ketQua'>): KhoaBuoc => {
  const n = NHOM_CUA[d.ketQua];
  return n === 'cho' ? (d.ketQua === 'boPhan' ? 'boPhan' : 'choSap') : n === 'khop' ? 'khopNhom' : n;
};
const NHAN_BUOC: Record<KhoaBuoc, [string, string]> = {
  boPhan: ['Nhập bộ phận', 'SAP chưa nhập, Kho đã ghi tiền'],
  khopNhom: ['Khớp số lượng', 'Số lượng bằng nhau, chỉ lệch giá'],
  choSap: ['Chờ ghi nốt', 'Lệch do ngày cuối, chưa kết luận'],
  kiem: ['Phải xử lý', 'Lệch số lượng, cần kiểm'],
  khongLenh: ['Kho không ghi số lệnh', 'Dòng Kho trống số lệnh'],
};
/** Định nghĩa đầy đủ (rê chuột lên lý do) — người dùng 26/11/2026 */
export const DINH_NGHIA: Record<KhoaBuoc, string> = {
  boPhan: 'Số lượng nhập của Kho và SAP đều bằng 0 nhưng Kho đã ghi tiền: Kho nhập kho từng bộ phận và ghi tiền theo phần, SAP chưa nhập thành phẩm. Chênh thường dương.',
  khopNhom: 'Số lượng nhập trong tháng của Kho bằng SAP (hoặc tháng này lệch nhưng lũy kế các tháng liền nhau bằng nhau). Tiền còn chênh là do giá: SAP ghi theo giá chứng từ cho cả số lượng, Kho có thể đã ghi một phần tiền từ trước.',
  choSap: 'Hai bên lệch đúng bằng phần ghi vào ngày cuối có số liệu (bên kia có thể chưa ghi xong ngày đó), hoặc chênh chỉ do chứng từ ghi sau ngày "so tới". Chưa phải sai, tháng sau tự hết.',
  kiem: 'Lệch số lượng không giải thích được bằng các lý do trên: Kho nhiều hơn, SAP nhiều hơn, chỉ có ở SAP, SAP đã hủy (102) mà Kho còn số lượng, hoặc hai bên ghi khác đơn vị tính.',
  khongLenh: 'Dòng nhập kho của Kho để trống số lệnh (hoặc lệnh 0) nên không ghép được với SAP. Đếm theo dòng, không tính vào Phải xử lý.',
};
const nhanBuoc = (k: KhoaBuoc, chenh: number): [string, string] =>
  (k === 'khopNhom' && chenh >= 0.05 ? [NHAN_BUOC[k][0], 'Số lượng bằng nhau, Kho ghi tiền nhiều hơn'] : NHAN_BUOC[k]);

/** null: tháng chưa có giá trị SAP */
export const dungCau = (dong: DongLenh[]): Cau | null => {
  if (dong.some(d => d.ttSap === null)) return null;
  const gop = new Map(THU_TU.map(k => [k, { so: 0, app: 0, sap: 0 }]));
  for (const d of dong) {
    const g = gop.get(buocCua(d))!;
    g.so++;
    g.app += ttApp(d);
    g.sap += d.ttSap ?? 0;
  }
  const buoc = THU_TU.map((khoa): Buoc => {
    const g = gop.get(khoa)!, chenh = g.app - g.sap, [nhan, phu] = nhanBuoc(khoa, chenh);
    return { khoa, nhan, phu, ...g, chenh };
  });
  const app = buoc.reduce((s, b) => s + b.app, 0), sap = buoc.reduce((s, b) => s + b.sap, 0);
  return { app, sap, chenh: app - sap, buoc };
};

/** Số 0,01 tỷ như fmtTy / fmtTyDau ghi trên màn hình */
const xu = (trieu: number): number => Math.sign(trieu) * Math.round(Math.abs(trieu) / 10);
/** Làm tròn 0,01 tỷ sao cho các số HIỆN cộng đúng tổng hiện; số sát 0 giữ nguyên để ghi "<0.01" */
export const lamKhop = (so: number[], tong: number): number[] => {
  const r = so.map(xu);
  let du = xu(tong) - r.reduce((s, v) => s + v, 0);
  const s = Math.sign(du);
  // Bù vào số bị làm tròn ngược chiều nhiều nhất, không đụng số nhỏ khi còn số lớn
  const lon = (i: number) => (Math.abs(so[i]) >= 50 ? 1 : 0), lech = (i: number) => (so[i] / 10 - xu(so[i])) * s;
  const thuTu = so.map((_, i) => i).sort((a, b) => lon(b) - lon(a) || lech(b) - lech(a));
  for (let k = 0; du !== 0 && thuTu.length; k++) { r[thuTu[k % thuTu.length]] += s; du -= s; }
  return r.map((v, i) => (v === 0 && Math.abs(so[i]) < 5 ? so[i] : v * 10));
};

export interface CauHien extends Omit<Cau, 'buoc'> { buoc: (Buoc & { /** Số ghi trên màn hình */ hien: number })[] }
/** Chênh hiện = Kho hiện − SAP hiện, các dòng hiện cộng đúng chênh. Dòng không có số lệnh ẩn khi tiền dưới 0,005 tỷ */
export const cauHien = (c: Cau): CauHien => {
  const buoc = c.buoc.filter(b => b.khoa !== 'khongLenh' || Math.abs(b.chenh) >= 5);
  const x = (xu(c.app) - xu(c.sap)) * 10;
  const chenh = x !== 0 ? x : Math.abs(c.chenh) < 5 && Math.abs(c.chenh) >= 0.05 ? c.chenh : 0;
  const hien = lamKhop(buoc.map(b => b.chenh), chenh);
  return { ...c, chenh, buoc: buoc.map((b, i) => ({ ...b, hien: hien[i] })) };
};

/** Trục lệch: vị trí vạch 0 (%) và tiền ứng với cả bề ngang; hai bên cùng thang, mỗi bên chừa tối thiểu 10% bên kia */
export const trucLech = (ds: number[]): { khong: number; rong: number } => {
  const am = Math.max(0, ...ds.map(v => -v)), duong = Math.max(0, ...ds), le = Math.max(am, duong) * 0.1;
  const trai = Math.max(am, le), rong = trai + Math.max(duong, le);
  return rong > 0 ? { khong: (trai / rong) * 100, rong } : { khong: 50, rong: 1 };
};

/** 1 tháng của dải tháng, cắt ngày chốt; sap null: chưa có tiền SAP */
/** Tiền tháng tới ngày "den" (triệu). SAP chỉ tính nhà máy (chứng từ có Order), không gia công (người dùng 30/11/2026) */
export const soThang = (t: Pick<TongThang, 'tt' | 'ttSau' | 'gt' | 'gtSau'>): {
  app: number; sap: number | null; chenh: number | null;
  /** Số hiện tại (cả phần sau ngày so): Kho tới ngày kho cuối, SAP tới chứng từ cuối (người dùng 30/11/2026) */ appDu: number; sapDu: number | null;
} => {
  const app = t.tt - t.ttSau, sap = t.gt === null ? null : t.gt - t.gtSau;
  return { app, sap, chenh: sap === null ? null : app - sap, appDu: t.tt, sapDu: t.gt };
};

/** Chênh tiền Kho − SAP; tháng chưa có tiền SAP thì phần tiền Kho phải xử lý */
export const tienXuLy = (d: DongLenh): number => chenhTien(d) ?? d.ttKiem;
export const lenhLechNhat = (dong: DongLenh[], so: number): DongLenh[] =>
  dong.filter(d => d.lenh && NHOM_CUA[d.ketQua] === 'kiem' && Math.abs(tienXuLy(d)) >= 0.05)
    .sort((a, b) => Math.abs(tienXuLy(b)) - Math.abs(tienXuLy(a)) || a.khoa.localeCompare(b.khoa)).slice(0, so);

/** Số có dấu + / − với đúng số chữ số lẻ; tròn về 0 thì không dấu */
export const chuDau = (v: number, le: number): string => {
  const s = Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: le, maximumFractionDigits: le });
  return Number(s.replace(/,/g, '')) === 0 ? s : `${v > 0 ? '+' : '−'}${s}`;
};
/** Tỷ 2 số lẻ có dấu; khác 0 mà nhỏ hơn 0.005 tỷ ghi "+<0.01" / "−<0.01" */
export const fmtTyDau = (trieu: number): string => {
  const a = Math.abs(trieu) / 1000;
  return a >= 0.00005 && a < 0.005 ? `${trieu > 0 ? '+' : '−'}<0.01` : chuDau(trieu / 1000, 2);
};
