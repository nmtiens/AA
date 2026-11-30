import { fmtTy } from '../../utils/format';
import { fmtTrieu } from '../VatTu/xuLyDatMua';

// Hàm thuần của khối cột Kho so với SAP. Chỉ cộng TIỀN app trong tháng (triệu); SL khác đơn vị không bao giờ cộng qua lệnh.

/** Tiền có đơn vị: từ 1 tỷ ghi tỷ, nhỏ hơn ghi triệu */
export const fmtTien = (trieu: number): string =>
  Math.abs(trieu) >= 1000 ? `${fmtTy(trieu)} tỷ` : `${fmtTrieu(trieu) || '0'} triệu`;

// Màu theo thẻ Nhập kho (người dùng 26/11/2026): Kho = xanh ngọc như thẻ, SAP = xám đậm làm mốc so
export const MAU_APP = '#2dd4bf', XANH = '#a1aebf';

export type Theo = 'xuong' | 'ct';

// Nhãn tháng tiếng Anh (người dùng 26/11/2026)
export const THANG_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export interface NhomSoSanh { khoa: string; ten: string; app: number; sap: number; chenh: number; pt: number | null; huy: number }
const TRONG = '(chưa ghi)';
const khoaNhom = (ds: string[]): string => (ds.length ? ds.join(' + ') : TRONG);
const dungNhom = (khoa: string, ten: string, app: number, sap: number, huy: number): NhomSoSanh =>
  ({ khoa, ten, app, sap, huy, chenh: app - sap, pt: app > 0 ? (sap / app) * 100 : null });

export interface MucGop { xuong: string[]; ct: string[]; tenCt: string | null; app: number; sap: number; huy: number }
/**
 * Lệnh nhập ở nhiều xưởng / công trình không tách được tiền => nhóm riêng 'A + B', không tính 2 lần.
 * Xếp theo |chênh|. huy = phần 102 (âm) trong sap. Theo công trình: 10 nhóm đầu + "Khác".
 */
export const gopNhom = (muc: MucGop[], theo: Theo, toiDa = 10): NhomSoSanh[] => {
  const m = new Map<string, { app: number; sap: number; huy: number; ten: string }>();
  const cong = (khoa: string, { app, sap, huy }: MucGop, tenCt: string | null) => {
    const n = m.get(khoa) ?? { app: 0, sap: 0, huy: 0, ten: '' };
    n.app += app;
    n.sap += sap;
    n.huy += huy;
    n.ten ||= tenCt ?? '';
    m.set(khoa, n);
  };
  for (const d of muc) {
    const ds = theo === 'xuong' ? d.xuong : d.ct;
    cong(khoaNhom(ds), d, ds.length === 1 ? d.tenCt : null);
  }
  const ds = [...m].filter(([, n]) => Math.abs(n.app) > 1e-6 || Math.abs(n.sap) > 1e-6)
    .map(([khoa, n]) => dungNhom(khoa, theo === 'ct' && n.ten ? `${khoa} · ${n.ten}` : khoa, n.app, n.sap, n.huy));
  const theoKhoa = (a: NhomSoSanh, b: NhomSoSanh) => a.khoa.localeCompare(b.khoa, 'vi', { numeric: true });
  ds.sort((a, b) => Math.abs(b.chenh) - Math.abs(a.chenh) || theoKhoa(a, b));
  if (theo === 'xuong') return ds;
  const con = ds.slice(toiDa);
  if (con.length < 2) return ds;
  return [...ds.slice(0, toiDa), dungNhom('__khac', `Khác (${con.length} công trình)`,
    con.reduce((s, n) => s + n.app, 0), con.reduce((s, n) => s + n.sap, 0), con.reduce((s, n) => s + n.huy, 0))];
};
