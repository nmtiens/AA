import type { BuocKy, GiaMua, Giao4, MaMua, MuaV2, TongQuanV2 } from '../../../services/vtDatMuaApi';
import { thamSoKy, type KyLoc } from '../chung/kyLoc';
import { ptDu, veThang } from './xuLy';

// Hàm thuần của các khối Đặt mua 12 tháng (thiết kế lại 30/11/2026) — test: mua.test.ts
// Tiền TRIỆU, đơn giá ĐỒNG. Lọc nhóm / mã làm ở trình duyệt trên số gộp theo mã (dòng chưa có mã SAP chỉ có trong tổng theo nhóm).

export interface LocMua { nhom: string[]; ma: string[] }
export const giuMa = (r: MaMua, l: LocMua): boolean => (!l.nhom.length || l.nhom.includes(r[2])) && (!l.ma.length || l.ma.includes(r[0]));
const cong = <T,>(a: T[], f: (x: T) => number | null | undefined): number => a.reduce((s, x) => s + (f(x) || 0), 0);

export interface NhomMua { n: string; tien: number | null; soPo: number; soMa: number; soDong: number }
/** Theo nhóm SAP. Lọc mã: gộp lại từ các mã còn giữ (số PO của nhóm = tổng số PO từng mã, có thể lặp PO nhiều mã) */
export const theoNhomMua = (d: MuaV2, l: LocMua): NhomMua[] => {
  if (l.ma.length) {
    const m = new Map<string, NhomMua>();
    for (const r of d.ma.filter(x => giuMa(x, l))) {
      const x = m.get(r[2]) ?? { n: r[2], tien: d.coGia ? 0 : null, soPo: 0, soMa: 0, soDong: 0 };
      if (x.tien !== null) x.tien += r[8] ?? 0;
      x.soPo += r[4]; x.soMa += 1; x.soDong += r[5];
      m.set(r[2], x);
    }
    return [...m.values()];
  }
  return d.nhom.filter(r => !l.nhom.length || l.nhom.includes(r[0])).map(r => ({ n: r[0], tien: r[1], soPo: r[2], soMa: r[3], soDong: r[4] }));
};
export const xepNhom = (ds: NhomMua[], theo: 'tien' | 'po'): NhomMua[] =>
  [...ds].sort((a, b) => (theo === 'tien' ? (b.tien ?? 0) - (a.tien ?? 0) : 0) || b.soPo - a.soPo || a.n.localeCompare(b.n));

export interface TongMua { tien: number | null; soPo: number; soMa: number; soDong: number; soNcc: number | null; daNhan: number | null }
/** Thẻ số: không lọc = tổng máy chủ (số PO đếm không lặp); lọc nhiều nhóm thì số PO là tổng từng nhóm */
export const tongMua = (d: MuaV2, l: LocMua): TongMua => {
  if (!l.nhom.length && !l.ma.length) {
    return { ...d.tong, soNcc: d.coGia ? d.ncc.filter(x => x[3] > 0).length : null };
  }
  const nh = theoNhomMua(d, l);
  const ncc = d.coGia ? new Set(d.nccMa.filter(x => giuMa(d.ma[x[1]], l)).map(x => x[0])).size : null;
  return { tien: d.coGia ? cong(nh, x => x.tien) : null, soPo: cong(nh, x => x.soPo), soMa: cong(nh, x => x.soMa), soDong: cong(nh, x => x.soDong), soNcc: ncc, daNhan: null };
};

/** Tiền / số PO theo tháng PR (lọc theo nhóm; lọc mã không có số theo tháng => null) */
export const thangMua = (d: MuaV2, l: LocMua): Array<{ t: string; tien: number | null; soPo: number }> | null => {
  if (l.ma.length) return null;
  const ns = l.nhom.length ? l.nhom : ['*'];
  return d.thang.map(t => {
    const a = ns.map(n => d.thangNhom[n]?.[t]).filter((x): x is [number | null, number] => !!x);
    return { t, tien: d.coGia ? cong(a, x => x[0]) : null, soPo: cong(a, x => x[1]) };
  });
};

export const maCuaNhom = (d: MuaV2, n: string, theo: 'tien' | 'po', k = 30): MaMua[] =>
  d.ma.filter(r => r[2] === n).sort((a, b) => (theo === 'tien' ? (b[8] ?? 0) - (a[8] ?? 0) : 0) || b[4] - a[4]).slice(0, k);

// ---------------------------------------------------------------------------
// NHÀ CUNG CẤP
// ---------------------------------------------------------------------------
export interface NccDong { i: number; k: string; ten: string; tien: number; soPo: number; soMa: number; nhom: string | null; ngoai: boolean }
/** '10000096 - A.P VINA' => 'A.P VINA' */
export const tenNccNgan = (s: string): string => s.replace(/^\s*\d+\s*-\s*/, '') || s;
/** Mã NCC đầu 2… = nước ngoài */
export const laNgoai = (k: string): boolean => /^2\d{6,}$/.test(k);
/** NCC theo tiền đặt 12 tháng; lọc nhóm / mã => cộng lại từ cặp NCC × mã còn giữ */
export const theoNcc = (d: MuaV2, l: LocMua): NccDong[] => {
  const coLoc = l.nhom.length > 0 || l.ma.length > 0;
  const gop = new Map<number, { tien: number; soPo: number; soMa: number }>();
  if (coLoc) {
    for (const [i, j, po, tien] of d.nccMa) {
      if (!giuMa(d.ma[j], l)) continue;
      const x = gop.get(i) ?? { tien: 0, soPo: 0, soMa: 0 };
      x.tien += tien; x.soPo += po; x.soMa += 1;
      gop.set(i, x);
    }
  }
  return d.ncc.map((x, i): NccDong => {
    const g = coLoc ? gop.get(i) ?? { tien: 0, soPo: 0, soMa: 0 } : { tien: x[2], soPo: x[3], soMa: x[4] };
    return { i, k: x[0], ten: tenNccNgan(x[1]), ...g, nhom: x[5], ngoai: laNgoai(x[0]) };
  }).filter(x => x.soPo > 0).sort((a, b) => b.tien - a.tien || b.soPo - a.soPo);
};
/** Mức tập trung: % tiền của top 5 / top 10, số NCC đầu bảng chiếm `moc`% tiền */
export const tapTrung = (ds: NccDong[], moc = 80): { top5: number | null; top10: number | null; soMoc: number } => {
  const tong = cong(ds, x => x.tien);
  if (tong <= 0) return { top5: null, top10: null, soMoc: 0 };
  const p = (n: number) => (cong(ds.slice(0, n), x => x.tien) / tong) * 100;
  let a = 0, soMoc = 0;
  for (const x of ds) { a += x.tien; soMoc++; if (a >= (tong * moc) / 100 - 1e-9) break; }
  return { top5: p(5), top10: p(10), soMoc };
};

/** NCC tính % đúng hạn khi có từng ấy dòng về đủ trong 12 tháng */
export const NCC_DU_DONG = 30;
export interface GiaoNcc { i: number; ten: string; c: number; coHan: number; dung: number; kip: number; pDung: number | null; pKip: number | null; tre: number | null; tien: number }
export const giaoTheoNcc = (d: MuaV2, toiThieu = NCC_DU_DONG): GiaoNcc[] => d.ncc.map((x, i): GiaoNcc => ({
  i, ten: tenNccNgan(x[1]), c: x[6], coHan: x[7], dung: x[8], kip: x[9], tre: x[10], tien: x[2],
  pDung: x[7] ? (x[8] / x[7]) * 100 : null, pKip: x[6] ? (x[9] / x[6]) * 100 : null,
})).filter(x => x.c >= toiThieu).sort((a, b) => b.tien - a.tien || b.c - a.c);
export const giaoCuaNcc = (d: MuaV2, i: number): GiaoNcc | null => giaoTheoNcc(d, 1).find(x => x.i === i) ?? null;
/** Mã đã mua của 1 NCC (12 tháng), theo tiền */
export const maCuaNcc = (d: MuaV2, i: number): Array<{ r: MaMua; soPo: number; tien: number }> =>
  d.nccMa.filter(x => x[0] === i).map(x => ({ r: d.ma[x[1]], soPo: x[2], tien: x[3] })).sort((a, b) => b.tien - a.tien || b.soPo - a.soPo);

// ---------------------------------------------------------------------------
// GIAO ĐÚNG HẸN THEO THÁNG VỀ (số của tong-quan: nhóm × tháng về)
// ---------------------------------------------------------------------------
export interface GiaoThang { t: string; c: number; coHan: number; dung: number; kip: number; pDung: number | null; pKip: number | null }
export const giaoTheoThang = (tq: TongQuanV2, nhom: string[]): GiaoThang[] => tq.thang.map(t => {
  const x = veThang(tq, nhom, t);
  return { t, ...x, pDung: ptDu(x.dung, x.coHan), pKip: ptDu(x.kip, x.c) };
});
export const giao12 = (ds: GiaoThang[]) => {
  const c = cong(ds, x => x.c), coHan = cong(ds, x => x.coHan), dung = cong(ds, x => x.dung), kip = cong(ds, x => x.kip);
  return { c, coHan, dung, kip, pDung: coHan ? (dung / coHan) * 100 : null, pKip: c ? (kip / c) * 100 : null };
};

// ---------------------------------------------------------------------------
// HAY MUA NHẤT
// ---------------------------------------------------------------------------
export const hayMua = (d: MuaV2, l: LocMua, theo: 'po' | 'tien', n = 15): MaMua[] =>
  d.ma.filter(r => giuMa(r, l)).sort((a, b) => (theo === 'tien' ? (b[8] ?? 0) - (a[8] ?? 0) || b[4] - a[4] : b[4] - a[4] || (b[8] ?? 0) - (a[8] ?? 0))).slice(0, n);

// ---------------------------------------------------------------------------
// BIẾN ĐỘNG GIÁ
// ---------------------------------------------------------------------------
/** Nhóm không so giá theo đợt (kính tính theo tấm, giá theo kích thước cắt) */
export const NHOM_BO_GIA = ['110'];
/** Giá lần cuối / lần đầu ngoài khoảng này coi là nhập sai ĐVT / giá */
export const TI_LE_GIA: readonly [number, number] = [1 / 3, 3];
/** Đổi dưới ±2% coi là giữ giá */
export const GIU_GIA = 2;
export interface GiaDong {
  i: number; r: MaMua; soDot: number; dau: number; cuoi: number; pt: number; tacDong: number; dDau: string; dCuoi: string; soNcc: number; doiNcc: boolean; lo: number; hi: number;
}
export const bienDongGia = (d: MuaV2, l: LocMua, cungNcc = false) => {
  let boKinh = 0, boTiLe = 0, boNcc = 0;
  const ds: GiaDong[] = [];
  for (const g of d.gia as GiaMua[]) {
    const r = d.ma[g[0]];
    if (!r || !giuMa(r, l)) continue;
    if (NHOM_BO_GIA.includes(r[2])) { boKinh++; continue; }
    const tl = g[3] / g[2];
    if (!(tl >= TI_LE_GIA[0] && tl <= TI_LE_GIA[1])) { boTiLe++; continue; }
    if (cungNcc && g[7]) { boNcc++; continue; }
    ds.push({
      i: g[0], r, soDot: g[1], dau: g[2], cuoi: g[3], pt: (tl - 1) * 100, tacDong: ((g[3] - g[2]) * r[9]) / 1e6,
      dDau: g[4], dCuoi: g[5], soNcc: g[6], doiNcc: g[7] === 1, lo: g[8], hi: g[9],
    });
  }
  ds.sort((a, b) => Math.abs(b.tacDong) - Math.abs(a.tacDong));
  const tang = ds.filter(x => x.pt > GIU_GIA), giam = ds.filter(x => x.pt < -GIU_GIA);
  return { ds, tang: tang.length, giam: giam.length, giu: ds.length - tang.length - giam.length, boKinh, boTiLe, boNcc, tacDong: cong(ds, x => x.tacDong) };
};

export interface TraThemDong { i: number; r: MaMua; soPo: number; lo: number; hi: number; sl: number; them: number }
/** Trả thêm so với giá thấp nhất của chính mã trong cửa sổ (12 tháng / kỳ), theo bộ lọc; bỏ nhóm kính (giá theo tấm) */
export const traThemGia = (d: MuaV2, l: LocMua) => {
  let boKinh = 0;
  const ds: TraThemDong[] = [];
  for (const t of d.traThem ?? []) {
    const r = d.ma[t[0]];
    if (!r || !giuMa(r, l)) continue;
    if (NHOM_BO_GIA.includes(r[2])) { boKinh++; continue; }
    ds.push({ i: t[0], r, soPo: t[1], lo: t[2], hi: t[3], sl: t[4], them: t[5] });
  }
  ds.sort((a, b) => b.them - a.them || (a.r[0] < b.r[0] ? -1 : 1));
  return { ds, boKinh, tong: cong(ds, x => x.them) };
};

/** Quý có ít đợt hơn số này thì không vẽ chỉ số */
export const QUY_TOI_THIEU = 15;
/** 'YYYY-Qn' => 'Qn/yy' */
export const tenQuy = (q: string): string => `Q${q.slice(6)}/${q.slice(2, 4)}`;
export const quyCua = (ngay: string): string => `${ngay.slice(0, 4)}-Q${Math.floor((Number(ngay.slice(5, 7)) - 1) / 3) + 1}`;
export interface ChiSoNhom { n: string; v: Array<number | null>; c: number[]; doi: number | null }
/**
 * Chỉ số giá theo quý (quý đang chạy là điểm dở). doi = % đổi của quý đủ cuối so với cùng quý năm trước (4 quý trước), cần đủ cả hai điểm.
 */
export const chiSoQuy = (d: MuaV2, homNay: string | null): { quy: string[]; iDo: number; nhom: ChiSoNhom[] } | null => {
  if (!d.chiSo) return null;
  const { quy } = d.chiSo, iDo = homNay ? quy.indexOf(quyCua(homNay)) : -1;
  const nhom = Object.entries(d.chiSo.nhom).map(([n, a]): ChiSoNhom => {
    const v = a.map(x => (x && x[1] >= QUY_TOI_THIEU ? x[0] : null)), c = a.map(x => x?.[1] ?? 0);
    const j = (iDo >= 0 ? iDo : quy.length) - 1, a1 = v[j], a0 = j - 4 >= 0 ? v[j - 4] : null;
    return { n, v, c, doi: a1 !== null && a0 !== null && a0 !== undefined && a1 !== undefined ? (a1 / a0 - 1) * 100 : null };
  });
  return { quy, iDo, nhom };
};
/** Ngày cuối quý chứa ngày 'YYYY-MM-DD' */
export const cuoiQuy = (ngay: string): string => {
  const y = Number(ngay.slice(0, 4)), m = (Math.floor((Number(ngay.slice(5, 7)) - 1) / 3) + 1) * 3;
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
};
/**
 * Ngày cắt của chỉ số giá theo quý: quý chứa ngày này là điểm dở (nét đứt, không làm "quý đủ cuối"); null = không có quý dở.
 * Không lọc kỳ: hôm nay (như cũ). Lọc kỳ: máy chủ cắt PO ở ngày cuối kỳ (d <= kyDen) nên quý của kyDen là dở
 * trừ khi kyDen là ngày cuối quý và đã qua (vd kỳ T7 => Q3 chỉ có PO tháng 7 => dở; kỳ Q3 hoặc T9 đã qua => Q3 đủ).
 */
export const ngayCatChiSo = (d: MuaV2): string | null => {
  const den = d.ky?.den;
  if (!den) return d.homNay;
  return den === cuoiQuy(den) && den < d.homNay ? null : den;
};

// ---------------------------------------------------------------------------
// LỌC KỲ (01/12/2026) — số của /v2/mua khi gửi tham số kỳ (d.ky). Không lọc kỳ: các hàm trên giữ nguyên.
// ---------------------------------------------------------------------------
/** Ngày đầu có dữ liệu PR (MIN(ngay_pr) của vat_tu đo 01/12/2026: 04/10/2024) — giới hạn ô chọn năm / ngày */
export const TU_DU_LIEU_PR = '2024-10-01';
/** Hôm nay theo giờ VN 'YYYY-MM-DD' (máy chủ cũng chốt homNay theo giờ VN) */
export const homNayVN = (luc: Date = new Date()): string =>
  new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(luc);
/** Gắn tham số kỳ vào URL API ('' khi không lọc kỳ => URL y như cũ, cùng khoá cache) */
export const themKy = (url: string, k: KyLoc | null): string => {
  const q = thamSoKy(k);
  return q ? `${url}${url.includes('?') ? '&' : '?'}${q}` : url;
};
/** Nhãn cột: tuần 'dd/MM'; ngày 'dd' (cột đầu + ngày 01 ghi 'dd/MM' — 31 cột trong nửa trang không đủ chỗ cho 'dd/MM'); tháng 'T10/26' */
export const nhanCot = (t: string, buoc: BuocKy | undefined, i = 0): string => {
  if (buoc === 'd') return i === 0 || t.slice(8, 10) === '01' ? `${t.slice(8, 10)}/${t.slice(5, 7)}` : t.slice(8, 10);
  if (buoc === 'w' || /^\d{4}-\d{2}-\d{2}$/.test(t)) return `${t.slice(8, 10)}/${t.slice(5, 7)}`;
  return `T${Number(t.slice(5, 7))}/${t.slice(2, 4)}`;
};
/** Tên bước cho câu chữ */
export const TEN_BUOC: Record<BuocKy, string> = { d: 'ngày', w: 'tuần', m: 'tháng' };
/** Cột cuối chưa hết (nét đứt) khi kỳ đang chạy; -1 = không có */
export const cotDo = (soCot: number, chuaHet: boolean): number => (chuaHet && soCot > 0 ? soCot - 1 : -1);
/** % đổi so kỳ trước; null khi kỳ trước không có số */
export const soVoi = (nay: number | null | undefined, truoc: number | null | undefined): number | null =>
  nay === null || nay === undefined || !truoc ? null : ((nay - truoc) / Math.abs(truoc)) * 100;

/** Số kỳ trước theo cùng cách tính với tongMua (lọc mã: cộng mã kỳ trước; số NCC chỉ khi không lọc) */
export const tongTruoc = (d: MuaV2, l: LocMua): TongMua | null => {
  const k = d.ky;
  if (!k) return null;
  if (!l.nhom.length && !l.ma.length) return { ...k.tongTruoc, soNcc: d.coGia ? k.tongTruoc.soNcc : null };
  if (l.ma.length) {
    const a = k.maTruoc.filter(r => (!l.nhom.length || l.nhom.includes(r[1])) && l.ma.includes(r[0]));
    return { tien: d.coGia ? cong(a, r => r[3]) : null, soPo: cong(a, r => r[2]), soMa: a.length, soDong: 0, soNcc: null, daNhan: null };
  }
  const a = k.nhomTruoc.filter(r => l.nhom.includes(r[0]));
  return { tien: d.coGia ? cong(a, r => r[1]) : null, soPo: cong(a, r => r[2]), soMa: cong(a, r => r[3]), soDong: cong(a, r => r[4]), soNcc: null, daNhan: null };
};
/** Mã -> [số PO, tiền] kỳ trước (cột "kỳ trước" của Hay mua) */
export const maKyTruoc = (d: MuaV2): Map<string, [number, number | null]> => new Map((d.ky?.maTruoc ?? []).map(r => [r[0], [r[2], r[3]]]));

const cong4 = (a: Giao4[]): Giao4 => a.reduce((s, x) => [s[0] + x[0], s[1] + x[1], s[2] + x[2], s[3] + x[3]], [0, 0, 0, 0] as Giao4);
const raGiao = (t: string, x: Giao4): GiaoThang =>
  ({ t, c: x[0], kip: x[1], coHan: x[2], dung: x[3], pDung: ptDu(x[3], x[2]), pKip: ptDu(x[1], x[0]) });
/** Giao hàng theo cột (tuần / tháng về) trong kỳ; nhóm rỗng = '*' */
export const giaoTheoCot = (d: MuaV2, nhom: string[]): GiaoThang[] => {
  const k = d.ky;
  if (!k) return [];
  const ns = nhom.length ? nhom : ['*'];
  return k.cotGiao.map(t => raGiao(t, cong4(ns.map(n => k.giao[n]?.[t]).filter((x): x is Giao4 => !!x))));
};
/** Tổng giao trong kỳ và kỳ trước (theo ngày về) */
export const giaoHaiKy = (d: MuaV2, nhom: string[]) => {
  const k = d.ky;
  if (!k) return null;
  const ns = nhom.length ? nhom : ['*'];
  const a = ns.map(n => k.giaoTong[n]).filter((x): x is [Giao4, Giao4] => !!x);
  return { nay: giao12([raGiao('', cong4(a.map(x => x[0])))]), truoc: giao12([raGiao('', cong4(a.map(x => x[1])))]) };
};
/** % đúng hạn PO kỳ trước của 1 NCC (null khi lọc mặc định / dưới 1 dòng) */
export const dungHanTruoc = (d: MuaV2, i: number): number | null => {
  const x = d.ncc[i];
  return x && x.length > 11 && x[13] ? ((x[14] as number) / (x[13] as number)) * 100 : null;
};
