// ============================================================================
// HÀM THUẦN bộ lọc KỲ của Tiêu hao (01/12/2026, người dùng: "thêm lọc theo ngày, tháng, quý, năm") — test: kyTH.test.ts
//   Chọn kỳ => mọi số / bảng / hình phân tích tính TRONG KỲ, so KỲ LIỀN TRƯỚC cùng độ dài (chung/kyLoc). Dự báo vẫn dùng đủ lịch sử.
//   Payload kỳ (/api/vat-tu/v3/ky): nhóm × ô thời gian, ô = ngày (kỳ ≤ 31 ngày) / tuần (≤ 62 ngày) / tháng — kỳ ngắn theo tháng
//   chỉ còn 1–2 cột nên không đọc được xu hướng. Ô của kỳ trước đứng trước, `chia` = ô đầu của kỳ.
// ============================================================================
import type { BuocKy, KhoaNhom, MaKyTH, PhanTichKyTH, TongQuanTH } from '../../../services/vtTieuHaoApi';
import { pt, thangNgan } from '../../../utils/vatTuFormat';
import type { ThamSo } from '../chung/apiVatTu';
import { soNgay, thamSoKy, type KyLoc } from '../chung/kyLoc';
import { CHENH_DANG_KE, tenGon, type NhomHH, type NhomXH } from './phanTich';
import { khuc, phanTramHH, tenNhomTH, tong } from './xuLy';

/** Tham số kỳ cho urlVatTu ({} = không lọc kỳ — URL giữ nguyên như cũ) */
export const thamSoKyObj = (k: KyLoc | null): ThamSo => Object.fromEntries(new URLSearchParams(thamSoKy(k)));
/** Tham số chứng từ của 1 đoạn ngày: tháng (chỉ mục) + ngày */
export const locNgay = (tu: string, den: string): ThamSo => ({ tu: tu.slice(0, 7), den: den.slice(0, 7), ngayTu: tu, ngayDen: den });

export const TEN_BUOC: Record<BuocKy, string> = { ngay: 'ngày', tuan: 'tuần', thang: 'tháng' };
const dm = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}`;
const dmy = (s: string) => `${dm(s)}/${s.slice(0, 4)}`;
/** Nhãn trục của ô: tháng 'T5/26'; ngày / tuần 'dd/MM' (ngày đầu ô) */
export const nhanO = (o: [string, string], buoc: BuocKy): string => (buoc === 'thang' ? thangNgan(o[0].slice(0, 7)) : dm(o[0]));
/** Chữ đầy đủ của ô: '03/11/2026', '27/10–02/11/2026', 'T5/2026', 'T11/2026 (01–28/11)' */
export const chuO = (o: [string, string], buoc: BuocKy): string => {
  const [a, b] = o;
  if (buoc === 'thang') {
    const t = `T${+a.slice(5, 7)}/${a.slice(0, 4)}`, cuoi = new Date(Date.UTC(+a.slice(0, 4), +a.slice(5, 7), 0)).getUTCDate();
    return a.slice(8) === '01' && +b.slice(8) === cuoi ? t : `${t} (${a.slice(8)}–${dm(b)})`;
  }
  return a === b ? dmy(a) : a.slice(0, 4) === b.slice(0, 4) ? `${dm(a)}–${dmy(b)}` : `${dmy(a)}–${dmy(b)}`;
};

/** % b so a (a ≤ 0 => null) */
export const ptDoi = (a: number, b: number): number | null => (a > 0 ? (b / a - 1) * 100 : null);
/** Tổng kỳ trước (a) và trong kỳ (b) của 1 dãy ô */
export const haiKy = (v: number[], chia: number): { a: number; b: number } => ({ a: khuc(v, 0, chia), b: khuc(v, chia, v.length) });

export interface GopKy { th: number[]; hh: number[]; cg: number[] }
/** Cộng các nhóm đang lọc (rỗng = mọi nhóm) theo ô */
export const gopKy = (p: Pick<PhanTichKyTH, 'n' | 'o'>, nhom: string[]): GopKy => {
  const g = (nhom.length ? nhom.map(m => p.n[m]) : Object.values(p.n)).filter(Boolean);
  const c = (k: keyof GopKy) => p.o.map((_, i) => tong(g.map(x => x[k][i])));
  return { th: c('th'), hh: c('hh'), cg: c('cg') };
};
/** Mặt bằng mỗi ô của 2 đoạn (đường đứt): a = TB/ô kỳ trước, b = TB/ô trong kỳ */
export const matBangKy = (v: number[], chia: number): { a: number; b: number; duong: number[] } => {
  const nK = v.length - chia, a = chia ? khuc(v, 0, chia) / chia : 0, b = nK ? khuc(v, chia, v.length) / nK : 0;
  return { a, b, duong: v.map((_, i) => (i < chia ? a : b)) };
};
/** Quy về mỗi tháng (30,4 ngày) theo số ngày của đoạn — so được với dự báo / tháng */
export const moiThang = (v: number, tu: string, den: string): number => (v / soNgay(tu, den)) * 30.4;

/** Xu hướng nhóm của kỳ: h1 = kỳ trước, h2 = trong kỳ, t12 = trong kỳ (cùng dạng NhomXH để dùng lại thanh phân kỳ) */
export const nhomXuHuongKy = (
  p: Pick<PhanTichKyTH, 'n' | 'chia'>, d: Pick<TongQuanTH, 'n'>, chung: number | null, nhom: string[] = [], tyLeNguong = 0.0015,
): NhomXH[] => {
  const ds = Object.entries(p.n).filter(([m]) => !nhom.length || nhom.includes(m)).map(([m, x]) => {
    const { a, b } = haiKy(x.th, p.chia), q = ptDoi(a, b);
    return { m, ten: tenGon(d, m), t12: b, h1: a, h2: b, p: q, chenh: q === null || chung === null ? null : q - chung };
  });
  const T = tong(Object.values(p.n).map(x => haiKy(x.th, p.chia).b));
  return ds.filter(x => x.t12 > 0 && x.t12 >= T * tyLeNguong && x.p !== null)
    .sort((a, b) => (b.chenh ?? 0) - (a.chenh ?? 0) || b.t12 - a.t12);
};
/** Hao hụt nhóm của kỳ: p = trong kỳ, p1 = kỳ trước, p2 = trong kỳ; t12 / hh = trong kỳ */
export const nhomHaoHutKy = (p: Pick<PhanTichKyTH, 'n' | 'chia'>, d: Pick<TongQuanTH, 'n'>, nguongTh: number, nhom: string[] = []): NhomHH[] =>
  Object.entries(p.n).filter(([m]) => !nhom.length || nhom.includes(m)).map(([m, x]) => {
    const t = haiKy(x.th, p.chia), h = haiKy(x.hh, p.chia);
    const p1 = phanTramHH(t.a, h.a), p2 = phanTramHH(t.b, h.b);
    return { m, ten: tenGon(d, m), t12: t.b, hh: h.b, p: p2, p1, p2, giamManh: p1 !== null && p2 !== null && p1 >= 5 && p2 < p1 / 3 };
  }).filter(x => x.t12 >= nguongTh && x.t12 > 0).sort((a, b) => (b.p ?? 0) - (a.p ?? 0));

/**
 * Đổi chữ "12 tháng / nửa đầu / nửa sau" của các câu tiêu đề dùng chung (phanTich) sang chữ của kỳ.
 * Thứ tự thay quan trọng (cụm dài trước).
 */
export const chuKy = (s: string, k: Pick<KyLoc, 'nhan' | 'nhanTruoc'>): string => s
  .replace(/\(xuất ≥ 9\/12 tháng\)/g, '(có xuất ở cả 2 kỳ)')
  .replace(/chỉ xuất ở nửa sau/g, `chỉ xuất trong ${k.nhan}`)
  .replace(/ở nửa sau/g, `trong ${k.nhan}`)
  .replace(/trong 12 tháng/g, 'trong 2 kỳ')
  .replace(/ 12 tháng/g, ` ${k.nhan}`);

/** 1 dòng bảng dưới khi lọc kỳ: s = số đo từng ô TRONG KỲ (nhóm), t = trong kỳ, t0 = kỳ trước, hh = hao hụt trong kỳ */
export interface DongKy { k: string; n: string; s: number[]; t: number; t0: number; hh: number; so: number; con: DongKy[]; x?: MaKyTH; khac?: number }
export const dongNhomKy = (p: Pick<PhanTichKyTH, 'n' | 'chia'>, nhom: string[]): DongKy[] =>
  Object.entries(p.n).filter(([m]) => !nhom.length || nhom.includes(m)).map(([m, x]) => {
    const t = haiKy(x.th, p.chia);
    return { k: m, n: m, s: x.th.slice(p.chia), t: t.b, t0: t.a, hh: haiKy(x.hh, p.chia).b, so: x.so, con: [] };
  });
/** Công trình × nhóm của kỳ (KhoaNhom: số đo [trước, kỳ]) => gộp theo công trình */
export const dongCtKy = (ds: KhoaNhom[], nhom: string[]): DongKy[] => {
  const M = new Map<string, DongKy>();
  for (const x of ds) {
    if (nhom.length && !nhom.includes(x[1])) continue;
    const r: DongKy = { k: x[0], n: x[1], s: [], t: x[2][1] ?? 0, t0: x[2][0] ?? 0, hh: x[3][1] ?? 0, so: x[4], con: [] };
    const e = M.get(r.k) ?? { k: r.k, n: '', s: [], t: 0, t0: 0, hh: 0, so: 0, con: [] };
    e.t += r.t; e.t0 += r.t0; e.hh += r.hh; e.so += r.so;
    e.con.push(r);
    M.set(r.k, e);
  }
  return [...M.values()];
};
export const dongMaKy = (ds: MaKyTH[]): DongKy[] =>
  ds.map(x => ({ k: x[0], n: x[2], s: [], t: x[5], t0: x[4], hh: x[7], so: 1, con: [], x }));
/** Bỏ dòng không có số nào, xếp theo số trong kỳ giảm dần (rồi kỳ trước) */
export const xepDongKy = (ds: DongKy[]): DongKy[] =>
  ds.filter(r => r.t || r.t0 || r.hh).sort((a, b) => b.t - a.t || b.t0 - a.t0);
/** Gộp dòng có số trong kỳ VÀ kỳ trước dưới ngưỡng thành 1 dòng 'Khác (n nhóm)' cuối (≥ 2 dòng nhỏ mới gộp) */
export const gopDongNhoKy = (ds: DongKy[], nguong: number): DongKy[] => {
  const nho = ds.filter(r => Math.max(r.t, r.t0) < nguong), lon = ds.filter(r => Math.max(r.t, r.t0) >= nguong);
  if (nho.length < 2) return ds;
  const n = Math.max(0, ...nho.map(r => r.s.length));
  const k: DongKy = { k: 'khac', n: '', s: new Array<number>(n).fill(0), t: 0, t0: 0, hh: 0, so: 0, con: nho, khac: nho.length };
  for (const r of nho) { r.s.forEach((v, i) => { k.s[i] += v; }); k.t += r.t; k.t0 += r.t0; k.hh += r.hh; k.so += r.so; }
  return [...lon, k];
};

/** Tiêu đề hình chính của kỳ: 'Tiêu hao Q3/2026 12,5 tỷ, tăng +18% so Q2/2026 (10,6 tỷ)' */
export const tieuDeKy = (T: number, T0: number, k: Pick<KyLoc, 'nhan' | 'nhanTruoc'>, f: (v: number) => string): string => {
  if (!(T > 0) && !(T0 > 0)) return `Không có tiêu hao trong ${k.nhan} lẫn ${k.nhanTruoc}`;
  const p = ptDoi(T0, T);
  if (p === null) return `Tiêu hao ${k.nhan} ${f(T)}; ${k.nhanTruoc} không có tiêu hao để so`;
  const muc = Math.abs(p) < 3 ? 'gần như không đổi' : `${p > 0 ? 'tăng' : 'giảm'} ${p > 0 ? '+' : '−'}${pt(Math.abs(p), 0)}`;
  return `Tiêu hao ${k.nhan} ${f(T)}, ${muc} so ${k.nhanTruoc} (${f(T0)})`;
};
/** Nhóm có chênh so mức chung đáng kể (≥ CHENH_DANG_KE điểm) — dùng ghi chú */
export const soNhomLech = (ds: NhomXH[]): number => ds.filter(x => Math.abs(x.chenh ?? 0) >= CHENH_DANG_KE).length;
/** Tên nhóm đủ ('101 Gỗ') cho tiêu đề cửa sổ / file */
export const tenNhomDu = (d: Pick<TongQuanTH, 'n'>, m: string): string => tenNhomTH(d, m) || m;
