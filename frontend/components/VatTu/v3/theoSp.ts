// ============================================================================
// HÀM THUẦN khối "Dùng cho sản phẩm nào" của Tiêu hao (30/11/2026) — test: theoSp.test.ts
// Số xuất thật 2025+ của 6 nhóm (Đá, Ván, Gỗ, Kim loại, Phụ kiện, Vải - Da - Mouss) theo phân loại nhóm sản phẩm của HEX,
// như file mẫu da-theo-nhom-san-pham-thuc-xuat.xlsx. Số đo = SL theo 1 ĐVT, hoặc tiền (triệu) khi dvt = 'tien'.
// ============================================================================
import type { KhoiSp, LoaiSpTH, NhomSp, TheoSpTH } from '../../../services/vtTieuHaoApi';
import { pt, so, tien } from '../../../utils/vatTuFormat';
import { tenLoaiCau } from './phanTich';
import { nhanNhomSP } from '../../../utils/nhanHienThi';

export const DS_NHOM_SP: Array<[NhomSp, string]> = [
  ['da', 'Đá'], ['van', 'Ván'], ['go', 'Gỗ'], ['kim_loai', 'Kim loại'], ['phu_kien', 'Phụ kiện'], ['vai_da_mouss', 'Vải - Da - Mouss'],
];
export const TIEN_SP = 'tien';
export const DS_KHOI: KhoiSp[] = ['BUILT', 'FITOUT', 'LOOSE'];
export const CHUA_XD = 'Chưa xác định';

export const laTien = (r: Pick<TheoSpTH, 'dvt'>): boolean => r.dvt === TIEN_SP;

/** Tab của khối "Vật tư dùng cho sản phẩm nào" (01/12/2026 gộp khối loại SP vào): 'tat' = mọi nhóm / nhóm đang lọc (tiền), còn lại 6 nhóm */
export type TabSp = 'tat' | NhomSp;
/**
 * Tab mở theo bộ lọc Nhóm SAP của trang: đúng 1 nhóm khớp 1 trong 6 nhóm thì mở tab đó (Đá 111, Gỗ 101, Kim loại 105, Phụ kiện 115;
 * Vải - Da - Mouss = tập con khác rỗng của 106 / 107 / 108). Ván không có nhóm SAP riêng nên không tự mở. Còn lại (kể cả không lọc) => 'tat'.
 */
export const tabTheoBoLoc = (nhom: readonly string[]): TabSp => {
  if (nhom.length === 1) {
    const m: Partial<Record<string, NhomSp>> = { 111: 'da', 101: 'go', 105: 'kim_loai', 115: 'phu_kien' };
    const t = m[nhom[0]];
    if (t) return t;
  }
  return nhom.length > 0 && nhom.every(x => x === '106' || x === '107' || x === '108') ? 'vai_da_mouss' : 'tat';
};
/** Nhãn năm đang chạy (không kỳ): '2026' => '2026 (tới 30/11)' khi dữ liệu chưa hết năm; năm đủ giữ nguyên */
export const nhanNam = (y: string, toi: string | null): string =>
  toi && toi.slice(0, 4) === y && toi.slice(5) !== '12-31' ? `${y} (tới ${toi.slice(8, 10)}/${toi.slice(5, 7)})` : y;
/** Số SL: từ 100 không lẻ, nhỏ hơn 1 số lẻ */
export const soSl = (v: number): string => so(v, Math.abs(v) >= 100 || v === 0 ? 0 : 1);
/** Ghi số đo kèm đơn vị: '26,545 M2' / '1.2 tỷ' */
export const fSp = (r: Pick<TheoSpTH, 'dvt' | 'donVi'>) => (v: number): string => (laTien(r) ? tien(v) : `${soSl(v)} ${r.donVi}`);
/** Ô bảng (cột đã ghi đơn vị) */
export const oSp = (r: Pick<TheoSpTH, 'dvt'>) => (v: number | null | undefined): string => (v === null || v === undefined ? '' : laTien(r) ? so(v, 1) : soSl(v));
/** '09. SÀN' => 'Sàn'; '-' => 'Chưa xác định' */
export const tenLoaiSp = (l: string): string => (l === '-' ? CHUA_XD : tenLoaiCau(l));
/** Chữ của bộ chọn năm: [] = mọi năm có dữ liệu */
export const chuNam = (r: Pick<TheoSpTH, 'nam' | 'nams'>): string =>
  r.nam.length === r.nams.length && r.nams.length > 1 ? `${r.nams[0]}–${r.nams[r.nams.length - 1]}` : r.nam.join(', ');
/** % của 1 số trong tổng (null khi tổng ≤ 0) */
export const phan = (v: number, t: number): number | null => (t > 0 ? (v / t) * 100 : null);
/** % hao hụt = hao hụt ÷ (xuất cho lệnh + hao hụt) */
export const ptHhSp = (x: Pick<LoaiSpTH, 'v' | 'hh'>): number | null => phan(x.hh, x.v);
/** Chữ % hao hụt dùng chung tiêu đề / dòng phụ / chi tiết: dưới 10% ghi 1 số lẻ, >0 mà <0,05% ghi '<0.1%' */
export const ptHh = (h: number | null): string =>
  h !== null && h > 0 && h < 0.05 ? '<0.1%' : pt(h, h !== null && h > 0 && h < 10 ? 1 : 0);

/** Loại đã có phân loại, lớn trước; 'Chưa xác định' cuối */
export const xepLoaiSp = (ds: LoaiSpTH[]): LoaiSpTH[] =>
  [...ds.filter(x => x.l !== '-').sort((a, b) => b.v - a.v), ...ds.filter(x => x.l === '-')];

/** 'Đá: 74,744 M2 — Sàn 36%, Tường 26%, Tủ 18%; hao hụt 21%' */
export const tieuDeSp = (r: TheoSpTH): string => {
  const f = fSp(r);
  if (!(r.tong.v > 0)) return `${r.ten}: không có xuất trong ${chuNam(r) || 'khoảng đang chọn'}`;
  const top = xepLoaiSp(r.loai).filter(x => x.l !== '-' && x.v > 0).slice(0, 3)
    .map(x => `${tenLoaiSp(x.l)} ${pt(phan(x.v, r.tong.v), 0)}`);
  return `${r.ten}: ${f(r.tong.v)}${top.length ? ` — ${top.join(', ')}` : ''}; hao hụt ${ptHh(ptHhSp(r.tong))}`;
};

/** Tổng theo khối: [BUILT, FITOUT, LOOSE, chưa xác định] */
export const khoiTong = (r: Pick<TheoSpTH, 'loai'>): [number, number, number, number] => {
  const k: [number, number, number, number] = [0, 0, 0, 0];
  for (const x of r.loai) k[x.khoi ? DS_KHOI.indexOf(x.khoi) : 3] += x.v;
  return k;
};

/** Mã dùng vào 1 loại (cột theo dsLoai), lớn trước — dùng khi bấm loại */
export const maCuaLoai = (r: Pick<TheoSpTH, 'ma' | 'dsLoai'>, l: string | null): TheoSpTH['ma'] => {
  const i = l === null ? -1 : r.dsLoai.indexOf(l);
  if (i < 0) return r.ma;
  return r.ma.filter(m => (m[10][i] ?? 0) > 0).sort((a, b) => b[10][i] - a[10][i] || (a[0] < b[0] ? -1 : 1));
};

// ---------------------------------------------------------------------------
// Excel: 3 sheet như file mẫu (Tổng hợp · <nhóm> theo nhóm SP · Chưa xác định)
// ---------------------------------------------------------------------------
export type O = string | number | null;
export interface SheetSp { ten: string; bang: O[][]; dauBang: number }
const lam = (v: number | null | undefined, le = 3): number | null => (v === null || v === undefined ? null : Math.round(v * 10 ** le) / 10 ** le);
const tyLe = (v: number, t: number): number | null => (t > 0 ? lam(v / t, 4) : null);

export const sheetsSp = (r: TheoSpTH): SheetSp[] => {
  const tienDo = laTien(r), dv = r.donVi, nk = chuNam(r);
  const coTien = r.coGia && !tienDo;
  const ds = xepLoaiSp(r.loai);
  // ---- Tổng hợp ----
  const dau1: O[] = ['PHÂN LOẠI NHÓM SP', 'KHỐI', ...r.nams.map(y => `${y} (${dv})`), `TỔNG ${nk} (${dv})`, '% TỔNG', `XUẤT CHO LỆNH (261 − 262)`,
    'XUẤT HAO HỤT (Z14 − Z15)', '% HAO HỤT', ...(coTien ? ['TIỀN (triệu đồng)'] : []), 'SỐ DÒNG',
    ...[1, 2, 3].flatMap(i => [`MÃ THỨ ${i}`, `TÊN MÃ THỨ ${i}`, `${dv}`])];
  const dongL = ds.map((x): O[] => [
    x.l === '-' ? CHUA_XD : nhanNhomSP(x.l), x.khoi ?? CHUA_XD, ...x.nam.map(v => lam(v)), lam(x.v), tyLe(x.v, r.tong.v), lam(x.th), lam(x.hh), tyLe(x.hh, x.v),
    ...(coTien ? [lam(x.gt, 1)] : []), x.sd, ...[0, 1, 2].flatMap(i => (x.top[i] ? [x.top[i][0], x.top[i][1], lam(x.top[i][2])] : [null, null, null])),
  ]);
  const tongD: O[] = ['TỔNG', '', ...r.tong.nam.map(v => lam(v)), lam(r.tong.v), r.tong.v > 0 ? 1 : null, lam(r.tong.th), lam(r.tong.hh),
    tyLe(r.tong.hh, r.tong.v), ...(coTien ? [lam(r.tong.gt, 1)] : []), r.tong.sd];
  const k = khoiTong(r);
  const doiSoat: O[][] = [
    [], ['Đối soát'],
    [`Số dòng xuất ${nk} (${tienDo ? 'mọi ĐVT' : dv})`, r.sdDvt], ...(tienDo ? [] : [[`Số dòng xuất ${nk} mọi ĐVT của nhóm`, r.sdNhom]]),
    [`Số mã`, r.tong.soMa],
    ...DS_KHOI.map((t, i): O[] => [`${t} (${dv})`, lam(k[i])]), [`${CHUA_XD} (${dv})`, lam(k[3])],
    [`Chưa xác định: order chưa nối được HEX (${dv})`, r.doiSoat.vKhongHex],
    [`Chưa xác định: HEX chưa có phân loại (${dv})`, r.doiSoat.vHexKhongPl],
    [`Chưa xác định: không có order (${dv})`, r.doiSoat.vKhongOrder],
    ['Tỷ phần đã có phân loại', r.doiSoat.tyPl],
    [], ['Cách đọc'],
    ['Số xuất thật theo từng dòng chứng từ SAP, không chia ước tính. Xuất cho lệnh = 261 trừ hoàn 262; hao hụt = Z14 trừ Z15.'],
    ['Phân loại nhóm SP lấy theo HEX của lệnh sản xuất (Production Status). Khối: G01–G04 LOOSE · G05, G06, G10, G11 BUILT · G07–G09 FITOUT.'],
    [r.moTa],
    ...(r.dvts.length > 1 ? [[`ĐVT của nhóm: ${r.dvts.map(d => `${d[0]} ${so(d[2])} dòng`).join(' · ')}. ${tienDo ? 'Đang cộng TIỀN mọi ĐVT.' : `Chỉ tính ĐVT ${dv}.`}`]] : []),
  ];
  const tongHop: O[][] = [
    [`${r.ten.toUpperCase()} ${nk} DÙNG CHO SẢN PHẨM NÀO: THEO SỐ XUẤT THẬT (${dv})`],
    [`Số liệu SAP xuất kho tới ${r.toi ?? r.homNay}; tải ngày ${r.homNay}.`], [], dau1, ...dongL, tongD, ...doiSoat,
  ];
  // ---- theo mã ----
  const loaiCot = r.dsLoai.map(l => (l === '-' ? CHUA_XD : nhanNhomSP(l)));
  const dau2: O[] = ['MÃ SAP', 'TÊN VẬT TƯ', 'ĐVT', ...r.nams.map(y => `${y} (${dv})`), `TỔNG ${nk} (${dv})`, 'NHÓM DÙNG NHIỀU NHẤT', 'KHỐI 1', '% NHÓM 1',
    'NHÓM THỨ 2', 'KHỐI 2', '% NHÓM 2', ...DS_KHOI, 'KHỐI CHƯA XÁC ĐỊNH', ...loaiCot, `HAO HỤT (${dv})`, '% HAO HỤT'];
  const khoi = (l: string | null) => (l === null ? null : khoiTheoLoai(l) ?? CHUA_XD);
  const dongM = r.ma.map((m): O[] => [
    m[0], m[1], m[2], ...m[3].map(v => lam(v)), lam(m[4]), m[5] === '-' ? CHUA_XD : nhanNhomSP(m[5]), khoi(m[5]), lam(m[6], 4),
    m[7] === null ? null : nhanNhomSP(m[7]), khoi(m[7]), lam(m[8], 4), ...m[9].map(v => lam(v)), ...m[10].map(v => lam(v)), lam(m[11]), tyLe(m[11], m[4]),
  ]);
  const theoMa: O[][] = [
    [`THỰC XUẤT ${r.ten.toUpperCase()} ${nk} THEO MÃ VÀ NHÓM SẢN PHẨM (${dv})`], [`${so(r.ma.length)} mã, lớn trước.`], [], dau2, ...dongM,
  ];
  // ---- chưa xác định ----
  const cxd: O[][] = [
    [`${r.ten.toUpperCase()} ${nk}: PHẦN CHƯA XÁC ĐỊNH NHÓM SẢN PHẨM (${dv})`],
    [r.soCxd > r.cxd.length ? `${so(r.cxd.length)} / ${so(r.soCxd)} dòng (order × mã) lớn nhất.` : `${so(r.soCxd)} dòng (order × mã).`], [],
    ['ORDER', 'MÃ SAP', 'TÊN VẬT TƯ', 'ĐVT', dv, 'SỐ DÒNG', 'LÝ DO'],
    ...r.cxd.map((c): O[] => [c[0] || null, c[1], c[2], c[3], lam(c[4]), c[5], c[6]]),
  ];
  return [
    { ten: 'Tổng hợp', bang: tongHop, dauBang: 3 },
    { ten: `${r.ten} theo nhóm SP`.slice(0, 31), bang: theoMa, dauBang: 3 },
    { ten: CHUA_XD, bang: cxd, dauBang: 3 },
  ];
};
/** Khối theo số đầu phân loại — khớp backend khoiCua */
export const khoiTheoLoai = (l: string): KhoiSp | null => {
  const m = /^\s*(\d{1,2})\s*\./.exec(l);
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 1 && n <= 4 ? 'LOOSE' : n >= 7 && n <= 9 ? 'FITOUT' : [5, 6, 10, 11].includes(n) ? 'BUILT' : null;
};
