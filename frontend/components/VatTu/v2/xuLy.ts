import type { MaV2, TongQuanV2 } from '../../../services/vtDatMuaApi';

// Hàm thuần của view 2 Đặt – Mua (test: xuLy.test.ts)
// 27/11/2026: 'choNhuCau' = chưa PO, ghi chú về theo nhu cầu SX (không phải "chưa mua thật"); CCLD không còn nằm trong dòng.
// 02/12/2026: thêm 'giaCong' (PR gia công đã có PO, chưa về đủ — hàng gia công vẫn nhập kho), CUỐI mảng như backend
export const TT_DONG = ['chuaMua', 'dungHen', 'tre', 'nhuCau', 'dongThieu', 'choNhuCau', 'giaCong'] as const;
export type TtDong = typeof TT_DONG[number];
export const TEN_TT: Record<TtDong, string> = {
  chuaMua: 'Chưa mua', dungHen: 'Chờ về, chưa quá hạn PO', tre: 'Trễ hạn PO', nhuCau: 'Giữ ở NCC theo nhu cầu SX',
  dongThieu: 'Đóng thiếu', choNhuCau: 'Chưa mua – chờ nhu cầu SX', giaCong: 'Gia công – chờ về',
};
/** Nhãn ngắn trên trang (bảng, cửa sổ); TEN_TT đủ chữ giữ cho Excel + bộ lọc */
export const TT_NGAN: Record<TtDong, string> = {
  chuaMua: 'Chưa mua', choNhuCau: 'Chờ nhu cầu SX', dungHen: 'Chờ về', tre: 'Trễ PO', nhuCau: 'Giữ ở NCC', dongThieu: 'Đóng thiếu', giaCong: 'Gia công',
};
export const tenTt = (t: string): string => (t === 'veDu' ? 'Về đủ' : TEN_TT[t as TtDong] ?? t);
/** Đã mua, đang chờ về */
export const CHO: readonly TtDong[] = ['dungHen', 'tre', 'nhuCau'];
/** Nhóm không bao giờ có mã SAP (= NHOM_KHONG_MA của mục 5): thiếu mã ở đây là thông tin, không phải lỗi */
export const NHOM_KHONG_MA: readonly string[] = ['499', '117'];
/** Tháng ít hơn số dòng này thì không vẽ % */
export const IT = 20;

export interface Dong {
  pr: string | null; pl: number | null; ma: string; ten: string; m: MaV2; nhom: string; ct: string; ncc: string; dvt: string;
  /** 'YYYY-MM-DD' hoặc null */
  ngayPr: string | null; can: string | null; han: string | null;
  sl: number; g: number; kg: boolean; mp: boolean; t: TtDong;
  /** Số ngày từ ngày PR / từ hạn / từ ngày cần tới hôm nay (âm = chưa tới) */
  tuoi: number | null; treN: number | null; canN: number | null;
}
const NGAY_MS = 864e5;
export const giai = (d: TongQuanV2): Dong[] => {
  const goc = Date.parse(d.goc), nay = Math.round((Date.parse(d.homNay) - goc) / NGAY_MS);
  const ngay = (n: number | null) => (n === null ? null : new Date(goc + n * NGAY_MS).toISOString().slice(0, 10));
  return d.dong.map((x): Dong => {
    const m = d.ma[x[3]];
    return {
      pr: x[0], pl: x[1], ngayPr: ngay(x[2]), ma: m[0], ten: m[1], m, nhom: d.nhomD[x[4]], ct: d.ct[x[5]], can: ngay(x[6]), han: ngay(x[7]),
      sl: x[8], dvt: d.dvt[x[9]], g: x[10] ?? 0, t: TT_DONG[x[11]], ncc: d.ncc[x[12]], kg: x[13] === 1, mp: x[14] === 1,
      tuoi: x[2] === null ? null : nay - x[2], treN: x[7] === null ? null : nay - x[7], canN: x[6] === null ? null : nay - x[6],
    };
  });
};

export const tong = <T,>(a: T[], f: (x: T) => number | null | undefined): number => a.reduce((s, x) => s + (f(x) || 0), 0);
export const tongGt = (a: Dong[]): number => tong(a, r => r.g);
export const trungVi = (a: Array<number | null>): number | null => {
  const b = a.filter((x): x is number => x !== null).sort((x, y) => x - y), n = b.length;
  return n ? (b[(n - 1) >> 1] + b[n >> 1]) / 2 : null;
};
/** Số mã (dòng chưa có mã không tính là 1 mã) */
export const demMa = (ds: Dong[]): number => new Set(ds.filter(r => r.ma).map(r => r.ma)).size;
export const gom = <T,>(ds: T[], k: (r: T) => string): Array<[string, T[]]> => {
  const m = new Map<string, T[]>();
  for (const r of ds) { const x = k(r), a = m.get(x); if (a) a.push(r); else m.set(x, [r]); }
  return [...m].sort((a, b) => b[1].length - a[1].length);
};
export const quaHan = (r: Dong): boolean => r.t === 'tre' || r.t === 'nhuCau';
/** Số ngày để xếp "lâu nhất": dòng quá hạn xét ngày trễ, còn lại xét tuổi PR */
export const doLau = (r: Dong): number => (quaHan(r) ? r.treN : r.tuoi) ?? 0;
export const xepLau = (ds: Dong[]): Dong[] => [...ds].sort((a, b) => doLau(b) - doLau(a) || b.g - a.g);

export interface DongMaV2 { khoa: string; ma: string; ten: string; m: MaV2; ds: Dong[]; n: Partial<Record<TtDong, number>>; cho: number }
export const theoMa = (ds: Dong[]): DongMaV2[] => gom(ds, r => `${r.ma}|${r.ten}`).map(([khoa, a]) => {
  const n: DongMaV2['n'] = {};
  for (const r of a) n[r.t] = (n[r.t] ?? 0) + 1;
  return { khoa, ma: a[0].ma, ten: a[0].ten, m: a[0].m, ds: a, n, cho: tongGt(a.filter(r => CHO.includes(r.t))) };
}).sort((a, b) => b.cho - a.cho || b.ds.length - a.ds.length);

export interface DongNhomV2 {
  n: string; ds: Dong[]; soMa: number; cm: number; cm14: number; dh: number; tre: number; treM: number | null; nc: number; dt: number;
  /** Chưa mua – chờ nhu cầu; chờ về đã qua ngày cần (chưa trễ PO) */
  cn: number; quaCan: number;
  /** % kịp ngày cần của cả nhóm */
  kip: number | null; g: number; th: number | null; duDung: number | null;
}
export const theoNhom = (ds: Dong[], d: TongQuanV2): DongNhomV2[] => gom(ds.filter(r => r.t !== 'dongThieu'), r => r.nhom).map(([n, a]): DongNhomV2 => {
  const c = (t: TtDong) => a.filter(r => r.t === t), tre = c('tre'), cm = c('chuaMua'), nam = d.nam[n], th = d.th[n];
  return {
    n, ds: a, soMa: demMa(a), cm: cm.length, cm14: cm.filter(r => (r.tuoi ?? 0) > 14).length, dh: c('dungHen').length, tre: tre.length, treM: trungVi(tre.map(r => r.treN)),
    nc: c('nhuCau').length, dt: 0, cn: c('choNhuCau').length, quaCan: c('dungHen').filter(laQuaCan).length, kip: nam?.[0] ? (nam[1] / nam[0]) * 100 : null,
    g: tongGt(a.filter(r => CHO.includes(r.t))), th: th?.[0] ?? null, duDung: th?.[1] ?? null,
  };
}).sort((a, b) => b.g - a.g || b.ds.length - a.ds.length);

// --- số gộp theo nhóm đang lọc (rỗng = toàn kho; nhiều nhóm = cộng, trung vị thì không cộng được => null) ---
const chon = <T,>(o: Record<string, T>, nhom: string[]): T[] => (nhom.length ? nhom : ['*']).map(n => o[n]).filter((x): x is T => x !== undefined);
/** [về đủ, kịp, có hạn, hạn muộn, đóng không PO] năm nay */
export const soNam = (d: TongQuanV2, nhom: string[]) => {
  const a = chon(d.nam, nhom);
  return { ve: tong(a, x => x[0]), kip: tong(a, x => x[1]), coHan: tong(a, x => x[4]), muon: tong(a, x => x[5]), dongKhongPo: tong(a, x => x[6]) };
};
export const veThang = (d: TongQuanV2, nhom: string[], t: string): { c: number; kip: number; coHan: number; dung: number } => {
  const a = chon(d.ve, nhom).map(x => x[t]).filter(Boolean);
  return { c: tong(a, x => x[0]), kip: tong(a, x => x[1]), coHan: tong(a, x => x[2]), dung: tong(a, x => x[3]) };
};
export const hanThang = (d: TongQuanV2, nhom: string[], t: string) => {
  const a = chon(d.pr, nhom).map(x => x[t]).filter(Boolean);
  const du = tong(a, x => x[0]), m1 = tong(a, x => x[1]), m2 = tong(a, x => x[2]);
  return { du, m1, m2, muon: m1 + m2, n: du + m1 + m2, bao: a.length === 1 ? a[0][3] : null, giao: a.length === 1 ? a[0][4] : null };
};
/** % chỉ tính khi đủ IT dòng */
export const ptDu = (a: number, n: number): number | null => (n >= IT ? (a / n) * 100 : null);

/** Tách khoá URL 'a,b' thành danh sách; trống => [] */
export const tach = (v: string | undefined): string[] => (v ? v.split(/[,;\s]+/).filter(Boolean) : []);
export const chuanMa = (m: string): string => m.replace(/^0+(?=.)/, '');
/** '10000096 - A.P VINA' => 'A.P VINA' */
export const tenNcc = (s: string): string => s.replace(/^\d+\s*-\s*/, '') || 'Chưa ghi NCC';
/** ['2026-08','2026-09','2026-10'] => 'T8–T10/26' */
export const tenTb3 = (t: string[]): string => (t.length ? `T${Number(t[0].slice(5))}–T${Number(t[t.length - 1].slice(5))}/${t[t.length - 1].slice(2, 4)}` : '');

/** Tách dòng theo trạng thái + mốc 14 / 180 ngày cho thẻ số và Cần chú ý */
export const tachDong = (f0: Dong[]) => {
  const theo = (t: TtDong) => f0.filter(r => r.t === t), cm = theo('chuaMua'), dh = theo('dungHen');
  return {
    cm, cn: theo('choNhuCau'), dh, tr: theo('tre'), nc: theo('nhuCau'), dt: theo('dongThieu'), choVe: f0.filter(r => CHO.includes(r.t)),
    q14: cm.filter(r => (r.tuoi ?? 0) > 14), q30: cm.filter(r => (r.tuoi ?? 0) > 30), q180: cm.filter(r => (r.tuoi ?? 0) > 180),
    /** Chờ về, chưa quá hạn PO nhưng đã qua ngày cần */
    quaCan: dh.filter(laQuaCan),
  };
};

// ---------------------------------------------------------------------------
// Đợt thiết kế lại 27/11/2026
// ---------------------------------------------------------------------------
/** Đã qua ngày cần (ngày cần < hôm nay) */
export const laQuaCan = (r: Dong): boolean => r.canN !== null && r.canN > 0;
/** Còn phải chờ: chưa mua (2 loại) + đang về */
export const CON_CHO: readonly TtDong[] = ['chuaMua', 'choNhuCau', 'dungHen', 'tre', 'nhuCau'];

/** Bậc tuổi 0–14 / 15–30 / 31–90 / 91–180 / > 180 ngày */
export const BAC_TUOI = ['0–14 ngày', '15–30 ngày', '31–90 ngày', '91–180 ngày', 'Trên 180 ngày'] as const;
export const bacTuoi = (n: number | null): number => { const x = n ?? 0; return x <= 14 ? 0 : x <= 30 ? 1 : x <= 90 ? 2 : x <= 180 ? 3 : 4; };
/** Mỗi trạng thái 1 thước đo: chưa mua → tuổi PR; trễ / nhu cầu → số ngày quá hạn PO; chờ về đã qua ngày cần → số ngày quá ngày cần */
export const LOAI_KET: Array<{ k: string; ten: string; do: string; loc: (r: Dong) => boolean; ngay: (r: Dong) => number | null }> = [
  { k: 'chuaMua', ten: 'Chưa mua', do: 'tuổi PR', loc: r => r.t === 'chuaMua', ngay: r => r.tuoi },
  { k: 'choNhuCau', ten: 'Chờ nhu cầu SX', do: 'tuổi PR', loc: r => r.t === 'choNhuCau', ngay: r => r.tuoi },
  { k: 'tre', ten: 'Trễ hạn PO', do: 'ngày quá hạn PO', loc: r => r.t === 'tre', ngay: r => r.treN },
  { k: 'quaCan', ten: 'Quá ngày cần', do: 'ngày quá ngày cần', loc: r => r.t === 'dungHen' && laQuaCan(r), ngay: r => r.canN },
  { k: 'nhuCau', ten: 'Giữ ở NCC', do: 'ngày quá hạn PO', loc: r => r.t === 'nhuCau', ngay: r => r.treN },
];
export const ketBaoLau = (ds: Dong[]) => LOAI_KET.map(l => {
  const a = ds.filter(l.loc), o: Dong[][] = BAC_TUOI.map(() => []);
  for (const r of a) o[bacTuoi(l.ngay(r))].push(r);
  return { ...l, o, v: o.map(x => x.length), n: a.length, tv: trungVi(a.map(l.ngay)) };
});

/**
 * Dòng gấp nhất (27/11 lần 2): chỉ dòng sản xuất đã cần mà chưa về VÀ còn là việc phải làm — chưa mua, chờ về, trễ hạn PO.
 * Bỏ "giữ ở NCC theo nhu cầu SX" (trung tính) và "chưa mua – chờ nhu cầu SX". Chưa mua lên trước (xếp theo số ngày quá ngày cần,
 * tối đa nửa bảng khi còn dòng đã mua); dòng đã có PO xếp theo tiền × số ngày quá ngày cần (không có giá: số ngày).
 */
export const TT_GAP: readonly TtDong[] = ['chuaMua', 'tre', 'dungHen'];
export const diemGap = (r: Dong, coGia: boolean): number => (laQuaCan(r) ? (coGia ? Math.max(r.g, 0.01) : 1) * (r.canN as number) : 0);
export const locGap = (ds: Dong[]): Dong[] => ds.filter(r => TT_GAP.includes(r.t) && laQuaCan(r));
export const dongGap = (ds: Dong[], coGia: boolean, n = 15): Dong[] => {
  const a = locGap(ds), cm = a.filter(r => r.t === 'chuaMua').sort((x, y) => (y.canN ?? 0) - (x.canN ?? 0));
  const po = a.filter(r => r.t !== 'chuaMua').sort((x, y) => diemGap(y, coGia) - diemGap(x, coGia) || (y.canN ?? 0) - (x.canN ?? 0));
  // Chưa mua lên trước nhưng tối đa nửa bảng khi còn dòng đã mua (bảng toàn "chưa có PO" thì cột NCC / tiền trống)
  const k = Math.min(cm.length, Math.max(Math.ceil(n / 2), n - po.length));
  return [...cm.slice(0, k), ...po.slice(0, n - k)];
};

/** Tuần theo hạn PO từ hôm nay: 0 = 0–6 ngày tới, 1, 2, 3, 4 = từ 28 ngày; hạn đã qua / không có hạn => null */
export const TUAN_VE = ['7 ngày tới', 'Tuần +1', 'Tuần +2', 'Tuần +3', 'Sau 4 tuần'] as const;
export const tuanVe = (r: Dong): number | null => {
  if (r.treN === null || r.treN > 0) return null;
  const toi = -r.treN;
  return toi < 7 ? 0 : toi < 14 ? 1 : toi < 21 ? 2 : toi < 28 ? 3 : 4;
};
/** Dòng hạn PO sau ngày cần (về muộn so với sản xuất dù NCC đúng hẹn) */
export const hanSauCan = (r: Dong): boolean => !!r.han && !!r.can && r.han > r.can;
export const sapVe = (ds: Dong[]) => {
  const o = TUAN_VE.map(() => ({ kip: [] as Dong[], muon: [] as Dong[] }));
  for (const r of ds) {
    if (r.t !== 'dungHen') continue;
    const k = tuanVe(r);
    if (k !== null) (hanSauCan(r) ? o[k].muon : o[k].kip).push(r);
  }
  return o;
};

/** Mã công trình thật: CTxx-xxx / POxx-xxx; còn lại (XDCB, SDC XKL, trống…) = ngoài công trình */
export const laCongTrinh = (ct: string): boolean => /^(CT|PO)\d{2}-\d{3}/i.test(ct.trim());
export const tenCt = (ct: string): string => (laCongTrinh(ct) ? ct : ct ? `Ngoài công trình (${ct})` : 'Chưa ghi công trình');

/** % (null khi mẫu < IT) theo tháng: đúng hạn PO, kịp ngày cần (theo tháng về), hạn muộn hơn ngày cần (theo tháng PR) */
export const xuHuong = (d: TongQuanV2, nhom: string[]) => d.thang.map(t => {
  const v = veThang(d, nhom, t), h = hanThang(d, nhom, t);
  return { t, ...v, pDung: ptDu(v.dung, v.coHan), pKip: ptDu(v.kip, v.c), pMuon: ptDu(h.muon, h.n), h };
});
/** Năm nay: % đúng hạn PO và % kịp ngày cần + số đếm sức khoẻ */
export const namNay = (d: TongQuanV2, nhom: string[]) => {
  const a = chon(d.nam, nhom), ve = tong(a, x => x[0]), kip = tong(a, x => x[1]), coHan = tong(a, x => x[7]), dung = tong(a, x => x[8]);
  return {
    ve, kip, coHan, dung, pKip: ve ? (kip / ve) * 100 : null, pDung: coHan ? (dung / coHan) * 100 : null,
    tam: tong(a, x => x[9]), ccld: tong(a, x => x[10]), duKhongNgay: tong(a, x => x[11]), dongKhongPo: tong(a, x => x[6]),
  };
};

export interface NccDiem { ten: string; k: string; x: number; y: number; coHan: number; dung: number; r: number; tre: number; gtTre: number; kip: number | null; tv: number | null; ds: Dong[] }
/** NCC đã giao năm nay (máy chủ: ≥ 30 dòng) ghép với dòng đang chờ của NCC đó */
export const theoNcc = (d: TongQuanV2, ds: Dong[]): NccDiem[] => {
  const cho = new Map<string, Dong[]>();
  for (const r of ds) if (CHO.includes(r.t) && r.ncc) { const a = cho.get(r.ncc); if (a) a.push(r); else cho.set(r.ncc, [r]); }
  return d.nccNam.filter(x => x[2] > 0).map(([k, ve, coHan, dung, kip, tv]): NccDiem => {
    const a = cho.get(k) ?? [], tre = a.filter(r => r.t === 'tre');
    return { k, ten: tenNcc(k), x: (dung / coHan) * 100, y: ve, coHan, dung, r: tongGt(a), tre: tre.length, gtTre: tongGt(tre), kip: ve ? (kip / ve) * 100 : null, tv, ds: a };
  });
};

/** Hàng ma trận nhiệt: top n nhóm theo giá trị (không giá: số dòng) còn chờ + 'Khác' gộp phần còn lại; ô = % kịp ngày cần tháng đó */
export interface HangNhom { n: string; ten: string; nhom: string[]; v: Array<number | null>; c: number[]; kip: number[]; ds: Dong[] }
export const KHAC = '__khac';
export const maTranNhom = (d: TongQuanV2, ds: Dong[], ten: (n: string) => string, coGia: boolean, n = 12): HangNhom[] => {
  const g = gom(ds.filter(r => CON_CHO.includes(r.t)), r => r.nhom)
    .map(([k, a]) => ({ k, a, w: coGia ? tongGt(a.filter(r => CHO.includes(r.t))) : a.length })).sort((x, y) => y.w - x.w);
  const dau = g.slice(0, n), con = g.slice(n);
  const hang = (k: string, nhom: string[], tenH: string, a: Dong[]): HangNhom => {
    const v = d.thang.map(t => veThang(d, nhom, t));
    return { n: k, ten: tenH, nhom, c: v.map(x => x.c), kip: v.map(x => x.kip), v: v.map(x => (x.c ? (x.kip / x.c) * 100 : null)), ds: a };
  };
  const ra = dau.map(x => hang(x.k, [x.k], ten(x.k), x.a));
  if (con.length) ra.push(hang(KHAC, con.map(x => x.k), `Khác (${con.length} nhóm)`, con.flatMap(x => x.a)));
  return ra;
};
