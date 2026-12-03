import { ngayNgan, pt, so, soGon, thangNgan, tien } from '../../../utils/vatTuFormat';
import type { ThamSo } from '../chung/apiVatTu';
import { VIZ } from '../chung/khai';
import type { CotExcel } from '../chung/xuatExcel';
import type { KhoaNhom, LenhTH, MaTH, NhomTH, TongQuanTH } from '../../../services/vtTieuHaoApi';

// ============================================================================
// Hàm thuần của view 3 Tiêu hao (test: xuLy.test.ts). Tháng cuối của dãy là tháng đang chạy, các tháng trước là tháng đủ.
// ============================================================================
export const tong = (a: Array<number | null | undefined>): number => a.reduce<number>((x, y) => x + (y || 0), 0);
export const khuc = (a: number[], i: number, j: number): number => tong(a.slice(Math.max(0, i), j));
/** % hao hụt = hao hụt ÷ (tiêu hao + hao hụt); mẫu ≤ 0 => null */
export const phanTramHH = (t: number, h: number): number | null => (t + h > 0 ? (h / (t + h)) * 100 : null);
/** Số vẽ cột: không vẽ số âm */
export const duong = (v: number | null): number | null => (v === null ? null : Math.max(0, v));

/** Cách ghi số đo: có quyền giá = tiền, không = số dòng chứng từ */
export interface SoDo {
  coGia: boolean;
  /** Ghi kèm đơn vị trong câu */
  f: (v: number) => string;
  /** Ghi trong ô bảng (cột đã có đơn vị) */
  o: (v: number | null | undefined, le?: number) => string;
  /** '(triệu)' | '(dòng)' */
  dv: string;
  /** Chữ 'giá trị xuất' | 'số dòng xuất' */
  ten: string;
  /** Ghi số đo của hình Về – Xuất: tiền hoặc số mã */
  ve: (v: number) => string;
}
export const soDo = (coGia: boolean): SoDo => coGia
  ? { coGia, f: tien, o: so, dv: '(triệu)', ten: 'giá trị xuất', ve: tien }
  : { coGia, f: v => `${so(v)} dòng`, o: v => so(v), dv: '(dòng)', ten: 'số dòng xuất', ve: v => `${so(v)} mã` };
/** Số trên đầu cột: tỷ, hoặc triệu khi cả hình dưới 1 tỷ; không quyền giá: số dòng */
export const soCot = (coGia: boolean, v: number[]): ((x: number) => string) => {
  if (!coGia) return x => so(x);
  return Math.max(0, ...v) < 1000 ? x => `${soGon(x)} tr` : x => `${so(x / 1000, 1)} tỷ`;
};

export const tenNhomTH = (d: Pick<TongQuanTH, 'n'>, n: string): string => `${n === '-' ? '' : `${n} `}${d.n[n]?.ten ?? ''}`.trim();

export interface MucGay { k: number; a: number; b: number; ro: boolean }
/** Điểm gãy mặt bằng trong các tháng ĐỦ: chia 2 đoạn (mỗi đoạn ≥ 3 tháng) tách nhau nhất; ro = 2 đoạn giải thích ≥ 60% chênh lệch */
export const timGay = (v: number[]): MucGay | null => {
  const n = v.length;
  let tot: { s: number; k: number; a: number; b: number } | null = null;
  for (let k = 3; k <= n - 3; k++) {
    const a = khuc(v, 0, k) / k, b = khuc(v, k, n) / (n - k), s = k * (n - k) * (a - b) ** 2;
    if (!tot || s > tot.s) tot = { s, k, a, b };
  }
  if (!tot) return null;
  const tb = tong(v) / n, sst = tong(v.map(x => (x - tb) ** 2));
  return { k: tot.k, a: tot.a, b: tot.b, ro: sst > 0 && tot.s / n / sst >= 0.6 };
};
/** Tiêu đề biểu đồ chính từ 13 tháng (12 tháng đủ + tháng đang chạy) */
export const tieuDeChinh = (s13: number[], t13: string[], f: (v: number) => string): { chu: string; gay: MucGay | null } => {
  const du = s13.slice(0, 12), k = timGay(du);
  if (!tong(du)) return { chu: 'Không có tiêu hao trong 12 tháng đủ', gay: null };
  const ro = k && k.ro && k.a > 0 ? k : null;
  if (ro && ro.b / ro.a >= 1.2) return { chu: `Tiêu hao lên khoảng ${f(ro.b)}/tháng từ ${thangNgan(t13[ro.k])}`, gay: ro };
  if (ro && ro.b / ro.a <= 0.8) return { chu: `Tiêu hao xuống còn khoảng ${f(ro.b)}/tháng từ ${thangNgan(t13[ro.k])}`, gay: ro };
  return { chu: `Mỗi tháng tiêu hao khoảng ${f(tong(du) / 12)}, chưa rõ tăng hay giảm`, gay: ro };
};

export interface GopNhom {
  g: NhomTH[];
  th: number[]; hh: number[]; cg: number[]; z: number[]; n22: number[];
  ma: number; g0: [number, number]; b6: [number, number]; kt: [number, number];
}
/** Gộp các nhóm đang lọc (rỗng = mọi nhóm) */
export const gopNhom = (d: TongQuanTH, nhom: string[]): GopNhom => {
  const g = nhom.length ? nhom.map(n => d.n[n]).filter(Boolean) : Object.values(d.n);
  const c = (k: 'th' | 'hh' | 'cg' | 'z') => d.thang.map((_, i) => tong(g.map(x => x[k][i])));
  const cap = (k: 'g0' | 'b6' | 'kt'): [number, number] => [tong(g.map(x => x[k][0])), tong(g.map(x => x[k][1]))];
  return {
    g, th: c('th'), hh: c('hh'), cg: c('cg'), z: c('z'), n22: [0, 1, 2, 3].map(i => tong(g.map(x => x.n22[i]))),
    ma: tong(g.map(x => x.ma)), g0: cap('g0'), b6: cap('b6'), kt: cap('kt'),
  };
};
export interface TongLenh { n: number; sd: number; gt: number; khong: number }
/** Lệnh chưa ghép theo nhóm đang lọc (1 lệnh ở 2 nhóm chỉ tính 1 khi không lọc) */
export const tongLenh = (d: Pick<TongQuanTH, 'lenhN' | 'soLenh'>, nhom: string[]): TongLenh => {
  const a = Object.entries(d.lenhN).filter(([n]) => !nhom.length || nhom.includes(n)).map(x => x[1]);
  return { n: nhom.length ? tong(a.map(x => x[0])) : d.soLenh, sd: tong(a.map(x => x[1])), gt: tong(a.map(x => x[2])), khong: tong(a.map(x => x[3])) };
};

/** % chưa ghép từng tháng + tháng thấp nhất 12 tháng đủ + cột cao bất thường (≥ 1,5 lần tháng ở giữa và hơn ≥ 5 điểm %) */
export const chuaGhep = (g: Pick<GopNhom, 'th' | 'hh' | 'cg'>) => {
  const n = g.th.length - 1;
  const p = g.th.map((t, i) => (t + g.hh[i] > 0 ? (g.cg[i] / (t + g.hh[i])) * 100 : null));
  let thap: number | null = null;
  for (let i = Math.max(0, n - 12); i < n; i++) if (p[i] !== null && (thap === null || (p[i] ?? 0) < (p[thap] ?? 0))) thap = i;
  const p13 = p.slice(-13), co = p13.filter((v): v is number => v !== null).sort((a, b) => a - b);
  const giua = co.length ? co[Math.floor((co.length - 1) / 2)] : null;
  const noi = p13.flatMap((v, i) => (v !== null && giua !== null && co.length > 2 && v >= giua * 1.5 && v >= giua + 5 ? [i] : []));
  return { p, p13, thap, giua, noi, coSo: co.length > 0 };
};

export interface CapVe { m: string; ten: string; a: number; b: number }
/**
 * Về (a) và xuất (b) 3 tháng đủ mỗi nhóm: tiền, hoặc số mã khi không có quyền giá.
 * Bỏ nhóm có ve = null (không quyền giá, chỉ có dòng về không mã SAP): không so được, không phải "về 0 mã".
 */
export const capVeXuat = (d: TongQuanTH, nhom: string[]): CapVe[] => {
  const n = d.thang.length - 1;
  return Object.entries(d.n).filter(([m, x]) => (!nhom.length || nhom.includes(m)) && x.ve !== null)
    .map(([m, x]) => ({ m, ten: tenNhomTH(d, m), a: x.ve ?? 0, b: d.coGia ? khuc(x.th, n - 3, n) : x.ma3 }));
};
/** Ngưỡng của hình Về – Xuất: nhóm đáng vẽ / nhóm xuất lớn mà về quá ít */
export const NGUONG_VE = { gia: { ve: 100, lon: 1000 }, ma: { ve: 5, lon: 20 } } as const;
export const chonCap = (ds: CapVe[], coGia: boolean, coNhom: boolean): CapVe[] => {
  const ng = (coGia ? NGUONG_VE.gia : NGUONG_VE.ma).ve;
  return ds.filter(x => coNhom || (x.m !== '-' && (x.b >= ng || x.a >= ng))).sort((a, b) => b.b - a.b).slice(0, 6);
};
export const veQuaIt = (ds: CapVe[], coGia: boolean): CapVe[] => {
  const ng = (coGia ? NGUONG_VE.gia : NGUONG_VE.ma).lon;
  return ds.filter(x => x.b >= ng && x.a < x.b * 0.1).sort((a, b) => b.b - a.b);
};
export const tieuDeVeXuat = (ta: CapVe[], coNhom: boolean, f: (v: number) => string): string => {
  const lon = ta.slice().sort((x, y) => (y.b - y.a) - (x.b - x.a))[0];
  if (!lon) return 'Không có số về và xuất';
  const ten = lon.ten.replace(/^\d+ /, '');
  return lon.b > lon.a ? `${ten}: xuất nhiều hơn về ${f(lon.b - lon.a)}`
    : lon.b === lon.a ? `${ten}: về bằng xuất trong 3 tháng`
      : coNhom ? `${ten}: về nhiều hơn xuất ${f(lon.a - lon.b)}` : `Cả ${ta.length} nhóm dùng nhiều đều về đủ bù xuất`;
};

/** 1 dòng bảng dưới (nhóm / công trình / xưởng / mã): m = 6 tháng đủ */
export interface DongBang { k: string; n: string; m: number[]; nay: number; hh: number; so: number; con: DongBang[]; x?: MaTH }
export const dongNhom = (d: TongQuanTH, nhom: string[]): DongBang[] => {
  const n = d.thang.length - 1;
  return Object.entries(d.n).filter(([m]) => !nhom.length || nhom.includes(m))
    .map(([m, x]) => ({ k: m, n: m, m: x.th.slice(n - 6, n), nay: x.th[n], hh: khuc(x.hh, n - 6, n), so: x.ma, con: [] }));
};
/** Xưởng (13 tháng) hoặc công trình (7 tháng) × nhóm => gộp theo khoá */
export const dongKhoa = (ds: KhoaNhom[], nhom: string[]): DongBang[] => {
  const M = new Map<string, DongBang>();
  for (const x of ds) {
    if (nhom.length && !nhom.includes(x[1])) continue;
    const c = x[2].length - 1;
    const r: DongBang = { k: x[0], n: x[1], m: x[2].slice(c - 6, c), nay: x[2][c], hh: khuc(x[3], c - 6, c), so: x[4], con: [] };
    const e = M.get(r.k) ?? { k: r.k, n: '', m: [0, 0, 0, 0, 0, 0], nay: 0, hh: 0, so: 0, con: [] };
    r.m.forEach((v, i) => { e.m[i] += v; });
    e.nay += r.nay; e.hh += r.hh; e.so += r.so;
    e.con.push(r);
    M.set(r.k, e);
  }
  return [...M.values()];
};
export const dongMa = (ds: MaTH[]): DongBang[] =>
  ds.map(x => ({ k: x[0], n: x[2], m: x[4].slice(6, 12), nay: x[4][12], hh: x[6], so: 1, con: [], x }));
/** Bỏ dòng không có số nào, xếp theo tổng 6 tháng giảm dần */
export const xepDong = (ds: DongBang[]): DongBang[] =>
  ds.filter(r => tong(r.m) || r.nay || r.hh).sort((a, b) => tong(b.m) - tong(a.m));

/** Mã trên URL: bỏ khoảng trắng, số 0 đầu, mã lặp */
export const tachMa = (s: string | undefined): string[] => [...new Set((s ?? '').split(/[\s,;]+/).map(x => x.trim().replace(/^0+/, '')).filter(Boolean))];
/** Nhãn các khoảng tháng */
export const nhanKhoang = (thang: string[]) => {
  const n = thang.length - 1, k = (a: number) => `${thangNgan(thang[n - a])}–${thangNgan(thang[n - 1])}`;
  return { nay: thangNgan(thang[n]), truoc: thangNgan(thang[n - 1]), k3: k(3), k6: k(6), k12: k(12) };
};
/** Tên dòng của phần không tính (02/12/2026: chỉ còn BTP / TP xuất lại vào lệnh — mọi nhóm SAP khác tính đủ) */
export const tenAn = (n: string): string => (n === 'BTP' ? 'Bán thành phẩm xuất lại' : n === 'TP' ? 'Thành phẩm xuất lại' : `Nhóm ${n}`);
/** Danh sách mã hiện trong dòng nguồn: 3 mã đầu */
export const chuMa = (ds: string[]): string => ds.slice(0, 3).join(', ') + (ds.length > 3 ? '…' : '');
export const ptHH = (t: number, h: number): string => pt(phanTramHH(t, h));

/** Mở danh sách chứng từ: tiêu đề + tham số của /api/vat-tu/v3/chung-tu */
export interface YcChungTu { tieuDe: string; loc: ThamSo }
export type Mvt = 'tieuHao' | 'z14';
/** Khoảng tháng [i, j] (chỉ số trong d.thang) */
export const khoangThang = (d: Pick<TongQuanTH, 'thang'>, i: number, j = i): { tu: string; den: string } => ({ tu: d.thang[i], den: d.thang[j] });
/** Đoạn ngày SAU ngày dữ liệu tới (toi, YYYY-MM-DD) tới cuối tháng đó — chứng từ ghi ngày tương lai (02/12/2026, chip Sức khoẻ dữ liệu).
 *  toi là ngày cuối tháng => null (không còn ngày nào trong tháng) */
export const doanSauToi = (toi: string): { ngayTu: string; ngayDen: string } | null => {
  const [y, m, d] = toi.split('-').map(Number), cuoi = new Date(Date.UTC(y, m, 0)).getUTCDate();
  if (!y || !m || !d || d >= cuoi) return null;
  const t = toi.slice(0, 8), h = (x: number) => String(x).padStart(2, '0');
  return { ngayTu: t + h(d + 1), ngayDen: t + h(cuoi) };
};
export type TabTH = 'nhom' | 'ct' | 'xuong' | 'ma' | 'hex';
/** Bộ lọc chứng từ của 1 dòng bảng. Số của 1 mã là cả mã (không cắt theo nhóm đang lọc) */
export const locDong = (tab: TabTH, k: string, nhom: string[]): ThamSo =>
  tab === 'nhom' ? { nhom: k } : tab === 'ma' ? { ma: k } : { [tab]: k, nhom: nhom.join(',') || undefined };

const tron = (v: number, le = 2): number => { const p = 10 ** le, n = Math.round(v * p) / p; return n === 0 ? 0 : n; };
/** Cột file Excel của bảng dưới: số để nguyên, mã là chữ. con = bảng trong cửa sổ công trình / xưởng (không có cột toàn nhóm) */
export const cotExcelBang = (tab: TabTH, d: TongQuanTH, coGia: boolean, con = false): CotExcel<DongBang>[] => {
  const n = d.thang.length - 1, kh = nhanKhoang(d.thang), dv = coGia ? ' (triệu)' : ' (dòng)';
  const ten: CotExcel<DongBang>[] = tab === 'nhom' ? [{ ten: 'Nhóm SAP', f: r => r.k }, { ten: 'Tên nhóm', f: r => d.n[r.k]?.ten }]
    : tab === 'ma' ? [{ ten: 'Mã VT (SAP)', f: r => r.k }, { ten: 'Tên vật tư', f: r => r.x?.[1] }, { ten: 'Nhóm SAP', f: r => r.n }]
      : [{ ten: { ct: 'Công trình', xuong: 'Xưởng', hex: 'HEX' }[tab], f: r => (r.k === '-' ? 'Chưa ghép' : r.k) }];
  const cot: CotExcel<DongBang>[] = [
    ...ten, ...d.thang.slice(n - 6, n).map((t, i): CotExcel<DongBang> => ({ ten: thangNgan(t) + dv, f: r => tron(r.m[i]) })),
    { ten: `Tổng 6 tháng${dv}`, f: r => tron(tong(r.m)) }, { ten: `TB ${kh.k3}${dv}`, f: r => tron(khuc(r.m, 3, 6) / 3) },
    { ten: `${kh.nay} tới ${ngayNgan(d.toi)}${dv}`, f: r => tron(r.nay) }, { ten: `Hao hụt Z14 6 tháng${dv}`, f: r => tron(r.hh) },
    { ten: '% hao hụt', f: r => { const p = phanTramHH(tong(r.m), r.hh); return p === null ? null : tron(p, 1); } },
  ];
  if (tab !== 'ma') cot.push({ ten: 'Số mã', f: r => r.so });
  if (tab === 'nhom' && !con) {
    cot.push({ ten: 'Mã sắp hết', f: r => d.n[r.k]?.b6[0] }, { ten: coGia ? `Về ${kh.k3} (triệu)` : `Số mã về ${kh.k3}`, f: r => (r.k === '-' ? null : d.n[r.k]?.ve) });
  }
  if (tab === 'ma') {
    cot.push(
      { ten: 'ĐVT', f: r => r.x?.[3] }, { ten: 'SL TB 3 tháng', f: r => r.x?.[7] }, { ten: 'Tồn', f: r => r.x?.[8] }, { ten: 'ĐVT tồn', f: r => r.x?.[9] },
      { ten: 'Đủ dùng (tháng)', f: r => r.x?.[11] }, { ten: 'Bậc', f: r => r.x?.[10] }, { ten: 'Đang về (dòng)', f: r => r.x?.[12]?.[0] },
    );
    if (coGia) cot.push({ ten: 'Đang về (triệu)', f: r => r.x?.[12]?.[1] });
  }
  return cot;
};
export const toiNgay = (s: string): string => `tới ${ngayNgan(s)}`;

// ============================================================================
// THIẾT KẾ LẠI 27/11/2026 — cột chồng theo nhóm, hao hụt theo nhóm, chưa ghép theo tuổi lệnh, mã kho chung sắp hết
// ============================================================================
/** Nhóm có Z14 đáng kể (≈ 95% hao hụt) — vẽ small multiples theo thứ tự này */
export const NHOM_HAO_HUT = ['101', '111', '112', '103'] as const;
/** Số nhóm vẽ riêng màu trên cột chồng (còn lại gộp 'Khác') — người dùng chốt 27/11: 6 nhóm chính */
export const SO_NHOM_MAU = VIZ.loai6.length;
/** Màu 6 nhóm lớn + Khác (màu phân loại theo thứ tự cố định, không mang nghĩa tốt / xấu); chỉ số ≥ 6 => 'Khác' */
export const MAU_NHOM = [...VIZ.loai6, VIZ.khac] as const;
export const mauNhom = (k: number, laKhac = false): string => (laKhac ? VIZ.khac : MAU_NHOM[Math.min(k, MAU_NHOM.length - 1)]);

export interface CotNhom {
  /** Mã nhóm theo lớp (cuối = 'khac' khi có phần còn lại) */
  ma: string[];
  ten: string[];
  /** v[j][k]: tháng j (13 tháng cuối), lớp k */
  v: number[][];
}
/** 13 tháng × (k nhóm lớn nhất theo 6 tháng đủ + Khác). nhom = các nhóm đang lọc (rỗng = mọi nhóm) */
export const cotTheoNhom = (d: Pick<TongQuanTH, 'n' | 'thang'>, nhom: string[], k = 6): CotNhom => {
  const n = d.thang.length - 1, i0 = n - 12;
  const ds = Object.entries(d.n).filter(([m]) => !nhom.length || nhom.includes(m))
    .map(([m, x]) => ({ m, s: khuc(x.th, n - 6, n), x })).sort((a, b) => b.s - a.s);
  const lon = ds.slice(0, k), con = ds.slice(k);
  const ma = lon.map(x => x.m), ten = lon.map(x => tenNhomTH(d, x.m));
  if (con.length) { ma.push('khac'); ten.push(`Khác (${con.length} nhóm)`); }
  const v = Array.from({ length: 13 }, (_, j) => {
    const i = i0 + j, cot = lon.map(x => Math.max(0, x.x.th[i] ?? 0));
    if (con.length) cot.push(tong(con.map(x => Math.max(0, x.x.th[i] ?? 0))));
    return cot;
  });
  return { ma, ten, v };
};
/** TB 3 tháng đủ TRƯỚC mỗi tháng của 13 tháng cuối (đường tham chiếu); thiếu tháng trước => null */
export const tb3Truoc = (th: number[]): Array<number | null> => {
  const i0 = th.length - 13;
  return Array.from({ length: 13 }, (_, j) => { const i = i0 + j; return i >= 3 ? khuc(th, i - 3, i) / 3 : null; });
};

export interface DongGop { m: string; ten: string; a: number; b: number; chenh: number }
/** TB/tháng 3 tháng đủ gần nhất (b) so 3 tháng đủ liền trước (a), theo nhóm; chinh = nhóm góp nhiều nhất vào chênh cùng chiều tổng */
export const nhomDongGop = (d: Pick<TongQuanTH, 'n' | 'thang'>, nhom: string[]): { tongA: number; tongB: number; chinh: DongGop | null } => {
  const n = d.thang.length - 1;
  const ds = Object.entries(d.n).filter(([m]) => !nhom.length || nhom.includes(m)).map(([m, x]): DongGop => {
    const a = khuc(x.th, n - 6, n - 3) / 3, b = khuc(x.th, n - 3, n) / 3;
    return { m, ten: tenNhomTH(d, m), a, b, chenh: b - a };
  });
  const tongA = tong(ds.map(x => x.a)), tongB = tong(ds.map(x => x.b)), chieu = Math.sign(tongB - tongA);
  const chinh = chieu === 0 ? null : ds.filter(x => Math.sign(x.chenh) === chieu).sort((x, y) => Math.abs(y.chenh) - Math.abs(x.chenh))[0] ?? null;
  return { tongA, tongB, chinh };
};
/** Tiêu đề cột chồng: mức 3 tháng gần, % so 3 tháng trước, nhóm góp chính */
export const tieuDeCotNhom = (g: ReturnType<typeof nhomDongGop>, f: (v: number) => string): string => {
  if (!g.tongB && !g.tongA) return 'Không có tiêu hao trong 6 tháng đủ gần nhất';
  const p = g.tongA > 0 ? ((g.tongB - g.tongA) / g.tongA) * 100 : null;
  const muc = `3 tháng gần TB ${f(g.tongB)}/tháng`;
  if (p === null || Math.abs(p) < 3 || !g.chinh) return `${muc}, gần như không đổi so 3 tháng trước`;
  const ten = g.chinh.ten.replace(/^\d+ /, '');
  return `${muc}, ${p > 0 ? 'tăng' : 'giảm'} ${pt(Math.abs(p), 0)} so 3 tháng trước; ${p > 0 ? 'tăng' : 'giảm'} nhiều nhất: ${ten} (${g.chinh.chenh > 0 ? '+' : '−'}${f(Math.abs(g.chinh.chenh))}/tháng)`;
};

/** % hao hụt từng tháng của 1 nhóm (13 tháng cuối); tháng không có số => null */
export const haoHut13 = (x: Pick<NhomTH, 'th' | 'hh'>): Array<number | null> => {
  const n = x.th.length - 1;
  return Array.from({ length: 13 }, (_, j) => phanTramHH(x.th[n - 12 + j], x.hh[n - 12 + j]));
};
/**
 * Chỉ số (trong dãy 13) của tháng ĐỦ đầu tiên mà Z14 gần như không ghi: nhóm từng ≥ 5% (TB các tháng trước) rơi xuống < 1%
 * ít nhất 2 tháng đủ liên tiếp tới tháng đủ cuối. null = không có dấu hiệu. Chỉ là cờ để hỏi kế toán kho — KHÔNG kết luận.
 */
export const thangZ14GanKhong = (p: Array<number | null>): number | null => {
  const du = p.slice(0, 12);
  let j = du.length;
  while (j > 0 && du[j - 1] !== null && (du[j - 1] as number) < 1) j--;
  if (du.length - j < 2) return null;
  const truoc = du.slice(0, j).filter((v): v is number => v !== null);
  return truoc.length && tong(truoc) / truoc.length >= 5 ? j : null;
};

/** 13 tháng × [đã ghép, chưa ghép lệnh mới, chưa ghép lệnh cũ + không lệnh] (số đo tiêu hao + hao hụt) */
export const chuaGhepTuoi = (g: Pick<NhomTH, 'th' | 'hh' | 'cg' | 'cgm'>): number[][] => {
  const n = g.th.length - 1;
  return Array.from({ length: 13 }, (_, j) => {
    const i = n - 12 + j, t = Math.max(0, (g.th[i] ?? 0) + (g.hh[i] ?? 0)), cg = Math.min(t, Math.max(0, g.cg[i] ?? 0));
    const moi = Math.min(cg, Math.max(0, g.cgm?.[i] ?? 0));
    return [t - cg, moi, cg - moi];
  });
};
/** Gộp cgm của các nhóm đang lọc */
export const gopCgm = (d: Pick<TongQuanTH, 'n' | 'thang'>, nhom: string[]): number[] => {
  const g = nhom.length ? nhom.map(m => d.n[m]).filter(Boolean) : Object.values(d.n);
  return d.thang.map((_, i) => tong(g.map(x => x.cgm?.[i] ?? 0)));
};
/** Lệnh mới = lần xuất đầu (trong khoảng đang xét) cách ngày dữ liệu dưới `tuoi` ngày */
export const laLenhMoi = (tu: string, toi: string, tuoi: number): boolean =>
  !!tu && (Date.parse(toi) - Date.parse(tu)) / 86400000 < tuoi;

/** Mã KHO CHUNG sắp hết (B6, tồn DÙNG CHUNG), xếp theo số ngày còn đủ tăng dần */
export const b6KhoChung = (ds: MaTH[], nhom: string[], ma: string[] = []): MaTH[] =>
  ds.filter(x => x[13] === 1 && (!nhom.length || nhom.includes(x[2])) && (!ma.length || ma.includes(x[0])))
    .sort((a, b) => (a[11] ?? 0) - (b[11] ?? 0) || (a[0] < b[0] ? -1 : 1));
/** Số ngày còn đủ dùng = đủ dùng (tháng) × 30 */
export const soNgayCon = (x: MaTH): number | null => (x[11] === null ? null : Math.round(x[11] * 30));

// ============================================================================
// RÀ SOÁT LẦN 2 (27/11/2026 chiều)
// ============================================================================
/** Chữ số ngày còn: dưới 0,5 ngày ghi '<1' (không ghi 0 như hết hàng) */
export const chuNgayCon = (x: MaTH): string => (x[11] === null ? '—' : x[11] * 30 < 0.5 ? '<1' : so(Math.round(x[11] * 30)));
/** Số lượng: số nguyên không ghi '.0' */
export const chuSL = (v: number | null | undefined): string => (v === null || v === undefined ? '—' : so(v, Number.isInteger(v) ? 0 : 1));
/** Tên khối: bỏ tiền tố 'Plant khối' của SAP ('Plant khối OEM' => 'OEM', 'Plant khối công trình' => 'Công trình') */
export const tenKhoi = (s: string): string => {
  const t = s.replace(/^plant\s+khối\s+/i, '').trim() || s;
  return t.charAt(0).toUpperCase() + t.slice(1);
};
/** Ngày xuất đầu của cả lệnh ([7], bản máy chủ cũ: [5]) */
export const tuLenh = (x: LenhTH): string => (x[0] ? x[7] || x[5] : '');
/** Số ngày lệnh đã chạy tính tới ngày dữ liệu; không lệnh => null */
export const soNgayLenh = (x: LenhTH, toi: string): number | null => {
  const t = tuLenh(x);
  return t ? Math.round((Date.parse(toi) - Date.parse(t)) / 86400000) : null;
};
/** Gộp dòng lệnh × nhóm về 1 dòng mỗi lệnh (máy chủ đã gộp — có [8] — thì giữ nguyên) */
export const gopLenhFE = (ds: LenhTH[]): LenhTH[] => {
  if (ds.every(x => x[8] !== undefined)) return ds;
  const M = new Map<string, { r: LenhTH; dinh: number }>();
  for (const x of ds) {
    const e = M.get(x[0]), v = x[4] ?? x[3];
    if (!e) { M.set(x[0], { r: [x[0], x[1], x[2], x[3], x[4], x[5], x[6], tuLenh(x), 1], dinh: v }); continue; }
    const r = e.r;
    if (v > e.dinh) { r[1] = x[1]; r[2] = x[2]; e.dinh = v; }
    r[3] += x[3];
    r[4] = r[4] === null || x[4] === null ? null : r[4] + x[4];
    const t = tuLenh(x);
    if (t && (!r[7] || t < r[7])) r[7] = t;
    if (x[5] && (!r[5] || x[5] < r[5])) r[5] = x[5];
    r[8] = (r[8] ?? 1) + 1;
  }
  return [...M.values()].map(e => e.r).sort((a, b) => (b[4] ?? b[3]) - (a[4] ?? a[3]));
};

export interface GayNhom { k: number; a: number; b: number; chinh: { ten: string; chenh: number } | null }
/**
 * Điểm gãy của 12 tháng đủ (rõ: 2 đoạn giải thích ≥ 60% và chênh ≥ 20%): k = chỉ số (trong 13 tháng cuối) tháng đầu đoạn sau,
 * a / b = TB/tháng 2 đoạn, chinh = nhóm góp nhiều nhất vào chênh cùng chiều. null = không có điểm gãy rõ.
 */
export const gayNhom = (d: Pick<TongQuanTH, 'n' | 'thang'>, nhom: string[]): GayNhom | null => {
  const n = d.thang.length - 1, i0 = n - 12;
  const ds = Object.entries(d.n).filter(([m]) => !nhom.length || nhom.includes(m));
  const v = Array.from({ length: 12 }, (_, j) => tong(ds.map(([, x]) => x.th[i0 + j])));
  const g = timGay(v);
  if (!g || !g.ro || !(g.a > 0) || (g.b / g.a < 1.2 && g.b / g.a > 0.8)) return null;
  const chieu = Math.sign(g.b - g.a);
  const ung = ds.map(([m, x]) => {
    const a = khuc(x.th, i0, i0 + g.k) / g.k, b = khuc(x.th, i0 + g.k, n) / (12 - g.k);
    return { ten: tenNhomTH(d, m), chenh: b - a };
  }).filter(x => Math.sign(x.chenh) === chieu).sort((x, y) => Math.abs(y.chenh) - Math.abs(x.chenh));
  return { k: g.k, a: g.a, b: g.b, chinh: ds.length > 1 ? ung[0] ?? null : null };
};
/** Tiêu đề hình chính theo điểm gãy */
export const tieuDeGay = (g: GayNhom, t13: string[], f: (v: number) => string): string => {
  const r = g.b / g.a, ten = g.chinh ? g.chinh.ten.replace(/^\d+ /, '') : '';
  const them = g.chinh ? `; ${r > 1 ? 'tăng' : 'giảm'} nhiều nhất: ${ten} ${g.chinh.chenh > 0 ? '+' : '−'}${f(Math.abs(g.chinh.chenh))}/tháng` : '';
  return r > 1
    ? `Từ ${thangNgan(t13[g.k])} xưởng dùng ~${f(g.b)}/tháng, gấp ${so(r, 1)} lần trước đó (~${f(g.a)})${them}`
    : `Từ ${thangNgan(t13[g.k])} xưởng dùng còn ~${f(g.b)}/tháng, giảm ${pt((1 - r) * 100, 0)} so trước đó (~${f(g.a)})${them}`;
};
/** Đường mặt bằng 2 đoạn trên 13 cột (tháng dở: null) */
export const mucGay = (g: GayNhom): Array<number | null> => Array.from({ length: 13 }, (_, j) => (j === 12 ? null : j < g.k ? g.a : g.b));

/**
 * Hao hụt giảm mạnh: trong 12 tháng đủ, chọn mốc k (mỗi đoạn ≥ 3 tháng) có % hao hụt đoạn sau ÷ đoạn trước thấp nhất;
 * báo khi đoạn trước ≥ 3% và đoạn sau < 1/3 đoạn trước. % tính trên tổng (hao hụt ÷ (tiêu hao + hao hụt)), không TB các %.
 * k = chỉ số trong 13 tháng cuối. Chỉ là cờ để hỏi kế toán kho — KHÔNG kết luận.
 */
export const hhGiamManh = (x: Pick<NhomTH, 'th' | 'hh'>): { k: number; truoc: number; sau: number } | null => {
  const n = x.th.length - 1, i0 = n - 12;
  let tot: { k: number; truoc: number; sau: number } | null = null;
  for (let k = 3; k <= 9; k++) {
    const a = phanTramHH(khuc(x.th, i0, i0 + k), khuc(x.hh, i0, i0 + k)), b = phanTramHH(khuc(x.th, i0 + k, n), khuc(x.hh, i0 + k, n));
    if (a === null || b === null || a < 3 || b >= a / 3) continue;
    if (!tot || b / a < tot.sau / tot.truoc) tot = { k, truoc: a, sau: b };
  }
  return tot;
};
/**
 * Tiêu đề khối hao hụt: TB/tháng 4 tháng đủ đầu so 3 tháng đủ gần (hao hụt dao động nhiều, điểm gãy dễ rơi vào 1 tháng thấp lẻ)
 * + nhóm % cao nhất 3 tháng gần
 */
export const tieuDeHaoHut = (hh: number[], t13: string[], f: (v: number) => string, cao: { ten: string; p: number | null } | null): string => {
  const du = hh.slice(0, 12), a = khuc(du, 0, 4) / 4, b = khuc(du, 9, 12) / 3;
  const sau = cao && cao.p !== null ? `; ${cao.ten.replace(/^\d+ /, '')} cao nhất ${pt(cao.p, 0)}` : '';
  if (!tong(du)) return 'Không có hao hụt trong 12 tháng đủ';
  const k = (i: number, j: number) => `${thangNgan(t13[i])}–${thangNgan(t13[j])}`;
  if (a > 0 && (b / a <= 0.8 || b / a >= 1.2)) {
    return `Hao hụt ${b < a ? 'giảm' : 'tăng'} từ ~${f(a)}/tháng (${k(0, 3)}) ${b < a ? 'còn' : 'lên'} ~${f(b)} (${k(9, 11)})${sau}`;
  }
  return `Hao hụt ~${f(tong(du) / 12)}/tháng${sau}`;
};

/** 13 tháng × [chưa ghép lệnh mới, chưa ghép lệnh cũ + không lệnh] + tổng xuất (tiêu hao + hao hụt) mỗi tháng */
export const chuaGhepHai = (g: Pick<NhomTH, 'th' | 'hh' | 'cg' | 'cgm'>): { v: number[][]; xuat: number[] } => {
  const a = chuaGhepTuoi(g);
  return { v: a.map(([, moi, cu]) => [moi, cu]), xuat: a.map(c => c[0] + c[1] + c[2]) };
};
/** Tháng đầu (trong 13) có số ghép: chưa ghép ≥ 2% xuất; trước đó coi như bảng ghép chưa phủ. Không có => 0 */
export const dauCoGhep = (v: number[][], xuat: number[]): number => {
  const j = v.findIndex((c, i) => xuat[i] > 0 && (c[0] + c[1]) / xuat[i] >= 0.02);
  return j < 0 ? 0 : j;
};
/** Tiêu đề hình chưa ghép: mặt bằng đầu → tháng đủ cuối; lệnh cũ còn treo từ tháng đầu có số */
export const tieuDeGhep = (v: number[][], t13: string[], j0: number, f: (x: number) => string): string => {
  const cg = v.map(c => c[0] + c[1]), du = cg.slice(j0, 12), cu = khuc(v.map(c => c[1]), j0, 13);
  if (!tong(cg)) return 'Mọi lần xuất đã ghép công trình';
  const g = du.length >= 6 ? timGay(du) : null, cuoi = cg[11];
  const treo = cu > 0 ? `; lệnh cũ còn treo ~${f(cu)} từ ${thangNgan(t13[j0])}` : '';
  if (g && g.ro && g.a > 0 && cuoi >= g.a * 1.5) {
    return `Chưa ghép công trình tăng từ ~${f(g.a)}/tháng (${thangNgan(t13[j0])}–${thangNgan(t13[j0 + g.k - 1])}) lên ${f(cuoi)} ở ${thangNgan(t13[11])}${treo}`;
  }
  return `Chưa ghép công trình ~${f(tong(du) / Math.max(du.length, 1))}/tháng${treo}`;
};

export interface DongKhac extends DongBang { khac?: number }
/** Gộp các dòng có tổng 6 tháng dưới ngưỡng thành 1 dòng 'Khác (n nhóm)' ở cuối (≥ 2 dòng nhỏ mới gộp) */
export const gopDongNho = (ds: DongBang[], nguong: number): DongKhac[] => {
  const nho = ds.filter(r => tong(r.m) < nguong), lon = ds.filter(r => tong(r.m) >= nguong);
  if (nho.length < 2) return ds;
  const k: DongKhac = { k: 'khac', n: '', m: [0, 0, 0, 0, 0, 0], nay: 0, hh: 0, so: 0, con: nho, khac: nho.length };
  for (const r of nho) { r.m.forEach((v, i) => { k.m[i] += v; }); k.nay += r.nay; k.hh += r.hh; k.so += r.so; }
  return [...lon, k];
};
