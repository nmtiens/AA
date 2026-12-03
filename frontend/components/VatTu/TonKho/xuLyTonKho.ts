import { soNgayGiua } from '../../../utils/vatTuFormat';
import { tachLoc, type LocVatTu } from '../chung/locVatTu';
import { DS_KY, type Ky, type MaTon, type TongQuanTon } from '../../../services/vtTonKhoApi';

// Hàm thuần của view 4 Tồn kho (test: xuLyTonKho.test.ts). Số gộp lọc theo nhóm / bậc ngay ở trình duyệt.
// Thiết kế lại 30/11/2026 quanh 5 câu: tổng tồn · tồn các loại · xu hướng · dự đoán (duBaoTon.ts) · tồn lâu năm.
export const DS_B = ['B1', 'B2', 'B3', 'B4', 'B5', 'B6'];
export const LOAI_BD = [null, 'Mã mới', 'Mã tăng', 'Mã giảm', 'Mã hết'] as const;
export const DAC_BIET: Record<string, string> = { 'KHÔNG MÃ': 'Không ghi mã CT', 'DÙNG CHUNG': 'Dùng chung', 'NHIỀU MÃ': 'Ghi nhiều mã CT' };
/** Tồn lâu năm = nhập lần cuối trên 1 năm (tuổi 3) hoặc trước SAP (tuổi 4) — người dùng chốt mốc 1 năm 30/11/2026 */
export const TUOI_LAU = 3;

export interface Loc4 { nh: string[] | null; bc: string[] | null; ct: string[] | null; ma: string[] | null; ky: Ky }
export const docLoc4 = (l: LocVatTu): Loc4 => {
  const bo0 = (s: string) => s.trim().replace(/^0+(?=.)/, '');
  const ma = l.ma ? l.ma.split(/[\s,;]+/).map(bo0).filter(Boolean) : [];
  return {
    nh: tachLoc(l.nhom), bc: tachLoc(l.bac), ct: tachLoc(l.ct)?.map(c => c.toUpperCase()) ?? null, ma: ma.length ? ma : null,
    ky: DS_KY.includes(l.ky as Ky) ? (l.ky as Ky) : 'nam',
  };
};

/** Cộng các cột số (từ cột 2) của những hàng [nhóm, bậc, …] thoả điều kiện; null tính là 0 */
export const cong = (a: ReadonlyArray<readonly [string, string, ...Array<number | null>]>, f: (nhom: string, bac: string) => boolean): number[] => {
  const s = Array<number>(9).fill(0);
  for (const r of a) if (f(r[0], r[1])) for (let i = 2; i < r.length; i++) s[i - 2] += (r[i] as number | null) ?? 0;
  return s;
};

export interface NhomTon { n: string; gt: number; ma: number }
/** Số của trang theo bộ lọc nhóm + bậc */
export const tinhTrang = (d: TongQuanTon, L: Loc4) => {
  const FN = (n: string) => !L.nh || L.nh.includes(n);
  const F = (n: string, b: string) => FN(n) && (!L.bc || L.bc.includes(b));
  const H = cong(d.h, F);
  // Không có quyền giá mà lọc trúng nhóm bị giấu giá trị (máy chủ xét từng lần chốt, ô giấu = null): lần chốt đó không ghi tổng thiếu
  const thieuGia = !d.coGia && !!L.nh && d.h.some(r => FN(r[0]) && !(r[0] in d.tonNgay));
  const dsN = Object.entries(d.tonNgay).filter(([n]) => FN(n));
  const ton: Array<number | null> = thieuGia ? d.ngay.map(() => null) : L.nh
    ? d.ngay.map((_, i) => (dsN.some(([, v]) => v[i] === null) ? null : dsN.reduce((a, [, v]) => a + (v[i] ?? 0), 0)))
    : d.tonTong;
  const cy = (k: keyof TongQuanTon['cy']) => { const s = cong(d.cy[k], F); return { n: s[0], gt: s[1] }; };
  const nhom: NhomTon[] = [...new Set(d.h.filter(r => F(r[0], r[1])).map(r => r[0]))].map(n => {
    const s = cong(d.h, (x, b) => x === n && F(x, b));
    return { n, gt: s[0], ma: s[1] };
  }).filter(x => (d.coGia ? x.gt > 0 : x.ma > 0)).sort((x, y) => (d.coGia ? y.gt - x.gt : y.ma - x.ma));
  return { gt: H[0], ma: H[1], ton, cy, nhom, chuaGan: cong(d.h, (n, b) => n === '-' && F(n, b)) };
};
export type SoTrang = ReturnType<typeof tinhTrang>;

export interface DieuKienTon {
  nh?: string[] | null; bc?: string[] | null; ct?: string[] | null; ma?: string[] | null; kho?: string[] | null;
  /** chỉ 1 bậc tuổi */ tuoi?: number | null;
  /** chỉ tuổi từ bậc này trở lên */ tuoiTu?: number | null;
  /** chỉ mã không xuất 12 tháng (B1) */ b1?: boolean;
  /** chỉ mã ghi đúng 1 công trình trong danh sách (không tính mã ghi nhiều mã CT) */ ctGoc?: string[] | null;
}
export const locTon = (ds: MaTon[], o: DieuKienTon): MaTon[] => ds.filter(x =>
  (!o.nh || o.nh.includes(x.nhom)) && (!o.bc || (x.bac !== null && o.bc.includes(x.bac))) && (!o.ma || o.ma.includes(x.ma))
  && (!o.ct || o.ct.includes(x.ct) || x.nhieuCt.some(c => o.ct?.includes(c)))
  && (!o.kho || o.kho.includes(x.kho)) && (o.tuoi === undefined || o.tuoi === null || x.tuoi === o.tuoi)
  && (o.tuoiTu === undefined || o.tuoiTu === null || x.tuoi >= o.tuoiTu) && (!o.b1 || x.bac === 'B1')
  && (!o.ctGoc || o.ctGoc.includes(x.ct)));

/** Tồn lâu năm: nhập lần cuối trên 1 năm hoặc trước SAP */
export const laTonLau = (x: Pick<MaTon, 'tuoi'>): boolean => x.tuoi >= TUOI_LAU;
/**
 * "Vẫn đang mua thêm cho mã tồn lâu" = có PR mở (từ mốc PR) mà mã đã nhập trên 1 năm, hoặc không xuất 12 tháng (B1),
 * hoặc đủ dùng trên 12 tháng (B3). Mã vừa nhập trong 3 tháng (tuổi 0) không tính: thường là mua theo công trình chưa tới lúc dùng.
 */
export const laMuaThem = (x: Pick<MaTon, 'bac' | 'tuoi' | 'prDong'>): boolean =>
  x.prDong > 0 && x.tuoi > 0 && (x.tuoi >= TUOI_LAU || x.bac === 'B1' || x.bac === 'B3');
export const muaThem = (ds: MaTon[]) => {
  const co = ds.filter(laMuaThem);
  return { ds: co, n: co.length, gt: co.reduce((s, x) => s + (x.prMoi ?? 0), 0) };
};
/** Số tháng nằm kho: từ ngày nhập gần nhất tới ngày chốt */
export const thangNamKho = (nhap: string | null, chot: string): number | null => (nhap ? Math.max(0, soNgayGiua(nhap, chot)) / 30.44 : null);
export const tongGt = (ds: MaTon[]): number => ds.reduce((s, x) => s + (x.gt ?? 0), 0);

/** Độ tươi theo ngày chốt tồn (chốt hằng tuần) */
export const tuoiChot = (chot: string, homNay: string): { ngay: number; muc: 'moi' | 'cu' | 'tre' } => {
  const n = soNgayGiua(chot, homNay);
  return { ngay: n, muc: n < 1 ? 'moi' : n <= 2 ? 'cu' : 'tre' };
};

/** Chữ ô "Công trình giữ" */
export const chuCtGiu = (x: MaTon, ctTen: Record<string, string>): string =>
  x.ct === 'KHÔNG MÃ' ? `Không mã CT: ${x.tenCt || '(trống)'}`
    : x.ct === 'NHIỀU MÃ' ? `${x.nhieuCt.length} mã CT: ${x.nhieuCt.slice(0, 2).join(', ')}${x.nhieuCt.length > 2 ? '…' : ''}`
      : x.ct === 'DÙNG CHUNG' ? x.tenCt || x.ct : `${x.ct} ${x.tenCt || ctTen[x.ct] || ''}`.trim();

/** Đường tồn theo tuần: chèn tuần thiếu chốt (giá trị null => đường đứt) và sắp theo ngày */
export const duongTuan = (ngay: string[], ton: Array<number | null>, thieu: string[]): Array<{ ngay: string; v: number | null }> =>
  [...ngay.map((g, i) => ({ ngay: g, v: ton[i] ?? null })), ...thieu.filter(t => !ngay.includes(t)).map(t => ({ ngay: t, v: null }))]
    .sort((a, b) => (a.ngay < b.ngay ? -1 : 1));

/** Số mã đầu (đã xếp giảm theo giá trị) chiếm `pt`% giá trị */
export const soMaChiem = (ds: MaTon[], pt = 80): number => {
  const v = ds.map(x => x.gt ?? 0).filter(x => x > 0).sort((a, b) => b - a), t = v.reduce((a, b) => a + b, 0);
  let s = 0;
  for (let i = 0; i < v.length; i++) { s += v[i]; if (s >= (t * pt) / 100) return i + 1; }
  return v.length;
};
/** Số mục đầu (giá trị đã xếp giảm) chiếm `pt`% tổng */
export const soMucChiem = (v: number[], pt = 80): number => {
  const t = v.reduce((a, b) => a + Math.max(0, b), 0);
  let s = 0;
  for (let i = 0; i < v.length; i++) { s += Math.max(0, v[i]); if (s >= (t * pt) / 100 - 1e-9) return i + 1; }
  return v.length;
};

// ---------------------------------------------------------------------------
// TỒN CÁC LOẠI — nhóm / kho / công trình
// ---------------------------------------------------------------------------
export type Truc = 'nhom' | 'kho' | 'ct';
export interface DongLoai { k: string; v: number; n: number; xam?: boolean; khac?: string[] }
/** Gộp phần sau `top` thành 1 dòng "… khác" (giữ danh sách khoá để bấm mở) */
export const gopKhac = (ds: DongLoai[], top: number, ten: string): DongLoai[] => {
  if (ds.length <= top + 1) return ds;
  const con = ds.slice(top);
  return [...ds.slice(0, top), { k: `${con.length} ${ten} khác`, v: con.reduce((a, x) => a + x.v, 0), n: con.reduce((a, x) => a + x.n, 0), khac: con.map(x => x.k) }];
};
/** Theo kho từ danh sách mã (đã lọc); v = triệu hoặc số mã khi không có giá */
export const tonTheoKho = (ds: MaTon[], coGia: boolean): DongLoai[] => {
  const m = new Map<string, DongLoai>();
  for (const x of ds) { const e = m.get(x.kho) ?? { k: x.kho, v: 0, n: 0 }; e.v += coGia ? x.gt ?? 0 : 1; e.n++; m.set(x.kho, e); }
  return [...m.values()].sort((a, b) => b.v - a.v);
};
/** Theo công trình: top CT thật 1 màu + "… CT khác"; Dùng chung / Không mã / Nhiều CT là dòng riêng màu xám ở cuối */
export const tonTheoCt = (ds: MaTon[], coGia: boolean, top = 10): DongLoai[] => {
  const m = new Map<string, DongLoai>();
  for (const x of ds) { const e = m.get(x.ct) ?? { k: x.ct, v: 0, n: 0 }; e.v += coGia ? x.gt ?? 0 : 1; e.n++; m.set(x.ct, e); }
  const tat = [...m.values()].filter(x => x.n > 0).sort((a, b) => b.v - a.v || b.n - a.n);
  const thuong = tat.filter(x => !DAC_BIET[x.k]);
  const dac = ['DÙNG CHUNG', 'KHÔNG MÃ', 'NHIỀU MÃ'].flatMap(k => tat.filter(x => x.k === k).map(x => ({ ...x, xam: true })));
  return [...gopKhac(thuong, top, 'công trình'), ...dac];
};

// ---------------------------------------------------------------------------
// TỒN LÂU NĂM — nhóm × 5 bậc tuổi nhập lần cuối
// ---------------------------------------------------------------------------
export interface TuoiNhom {
  n: string;
  /** theo tuổi 0…4 */ gt: number[]; sm: number[];
  /** trên 1 năm (tuổi 3 + 4): giá trị, số mã; trong đó không xuất 12 tháng (B1) */
  lau: { gt: number; n: number }; lauB1: { gt: number; n: number };
}
export const tuoiNhom = (d: Pick<TongQuanTon, 'ht'>, L: Pick<Loc4, 'nh' | 'bc'>) => {
  const F = (n: string, b: string) => (!L.nh || L.nh.includes(n)) && (!L.bc || L.bc.includes(b));
  const m = new Map<string, TuoiNhom>();
  for (const [nh, b, t, gt, sm] of d.ht) {
    if (!F(nh, b)) continue;
    const e = m.get(nh) ?? { n: nh, gt: [0, 0, 0, 0, 0], sm: [0, 0, 0, 0, 0], lau: { gt: 0, n: 0 }, lauB1: { gt: 0, n: 0 } };
    e.gt[t] += gt ?? 0; e.sm[t] += sm;
    if (t >= TUOI_LAU) {
      e.lau.gt += gt ?? 0; e.lau.n += sm;
      if (b === 'B1') { e.lauB1.gt += gt ?? 0; e.lauB1.n += sm; }
    }
    m.set(nh, e);
  }
  const nhom = [...m.values()];
  const cg = (f: (x: TuoiNhom) => number) => nhom.reduce((a, x) => a + f(x), 0);
  return {
    nhom,
    tuoi: [0, 1, 2, 3, 4].map(t => ({ gt: cg(x => x.gt[t]), n: cg(x => x.sm[t]) })),
    lau: { gt: cg(x => x.lau.gt), n: cg(x => x.lau.n) }, lauB1: { gt: cg(x => x.lauB1.gt), n: cg(x => x.lauB1.n) },
    tong: { gt: cg(x => x.gt.reduce((a, b) => a + b, 0)), n: cg(x => x.sm.reduce((a, b) => a + b, 0)) },
  };
};
