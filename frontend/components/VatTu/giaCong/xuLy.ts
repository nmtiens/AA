import type { ChoGc, KhoGc, MuaGc, TonGc } from '../../../services/vtGiaCongApi';
import { VIZ } from '../chung/khai';

// ============================================================================
// Hàm thuần của khối "Loại gia công" (nhóm SAP 806) — 02/12/2026, người dùng: "gia công rất đặc biệt vì nó bao gồm nhiều loại vật tư
// trong đó, tui muốn phân tích sâu thêm". API: /api/vat-tu/gc/mua (view 2), /api/vat-tu/gc/kho (view 3, 4) — services/vtGiaCongApi.ts.
// Loại do máy chủ phân theo tên vật tư (13 loại, đọc từ d.loai — không gõ cứng ở đây). Tiền TRIỆU, đơn giá ĐỒNG.
// Không quyền giá: số đo = số dòng (Đặt – Mua, Tiêu hao) / số mã (Tồn). Test: xuLy.test.ts
// ============================================================================

export const NHOM_GC = '806';
/** Bộ lọc nhóm của trang có 806 => hiện khối Loại gia công */
export const coGc = (nhom: readonly string[] | null | undefined): boolean => !!nhom?.includes(NHOM_GC);
/** Chỉ lọc đúng 806 => khối "theo nhóm SAP" chỉ còn 1 thanh, thay bằng phân tích theo loại */
export const chiGc = (nhom: readonly string[] | null | undefined): boolean => !!nhom && nhom.length === 1 && nhom[0] === NHOM_GC;

/** Số lớp tô màu riêng trên cột chồng (phần còn lại gộp "Loại khác") */
export const SO_LOP = 5;
/** Màu cột chồng của loại theo thứ hạng (hạng ≥ SO_LOP => xám) */
export const mauHang = (hang: number): string => (hang >= 0 && hang < SO_LOP ? VIZ.loai6[hang] : VIZ.khac);

const cong = (a: number | null | undefined, b: number | null | undefined): number => (a ?? 0) + (b ?? 0);

// ---------------------------------------------------------------------------
// ĐẶT – MUA (gc/mua)
// ---------------------------------------------------------------------------
export interface LoaiMua {
  /** chỉ số loại trong d.loai */
  i: number;
  /** số dòng PR (có / chưa PO) trong kỳ */
  soDong: number;
  /** tiền đặt (triệu) của dòng có PO, như số "Đặt mua" của trang Đặt – Mua */
  tien: number;
  truocDong: number; truocTien: number;
  soNcc: number; soCt: number;
  /** NCC nhiều tiền nhất của loại (iNcc; 0 = chưa có NCC) */
  nccChinh: number | null; tienNccChinh: number;
}
/** Gộp số đặt theo loại; xếp theo tiền (có quyền giá) hoặc số dòng. Bỏ loại không có dòng ở cả 2 kỳ */
export const theoLoaiMua = (d: MuaGc): LoaiMua[] => {
  const m = new Map<number, LoaiMua & { ncc: Map<number, number>; ct: Set<number> }>();
  const lay = (i: number) => {
    let x = m.get(i);
    if (!x) { x = { i, soDong: 0, tien: 0, truocDong: 0, truocTien: 0, soNcc: 0, soCt: 0, nccChinh: null, tienNccChinh: 0, ncc: new Map(), ct: new Set() }; m.set(i, x); }
    return x;
  };
  for (const r of d.o) {
    const x = lay(r[0]);
    x.soDong += r[4]; x.tien = cong(x.tien, r[5]);
    if (r[2]) x.ncc.set(r[2], cong(x.ncc.get(r[2]), r[5]));
    x.ct.add(r[3]);
  }
  for (const r of d.truoc) { const x = lay(r[0]); x.truocDong += r[1]; x.truocTien = cong(x.truocTien, r[2]); }
  const ra = [...m.values()].filter(x => x.soDong > 0 || x.truocDong > 0).map(({ ncc, ct, ...x }) => {
    let dau: [number, number] | null = null;
    for (const [k, v] of ncc) if (v > 0 && (!dau || v > dau[1])) dau = [k, v];
    return { ...x, soNcc: [...ncc.values()].filter(v => v > 0).length, soCt: ct.size, nccChinh: dau?.[0] ?? null, tienNccChinh: dau?.[1] ?? 0 };
  });
  return ra.sort((a, b) => (d.coGia ? b.tien - a.tien : 0) || b.soDong - a.soDong || a.i - b.i);
};

/** Thứ hạng của loại (theo theoLoaiMua / tonTheoLoai…) => màu cố định giữa các khối cùng trang */
export const hangLoai = (ds: ReadonlyArray<{ i: number }>): Map<number, number> => new Map(ds.map((x, h) => [x.i, h]));

export interface CotLoai {
  /** lớp: SO_LOP loại đầu + "Loại khác" (chỉ khi có) */
  lop: Array<{ ten: string; mau: string; i: number | null }>;
  /** v[cột][lớp] */
  v: number[][];
}
/**
 * Cột chồng theo cột thời gian: giá trị của mỗi dòng [iLoại, iCột, giá trị]. Loại xếp theo `thuTu` (hạng); loại ngoài SO_LOP gộp "Loại khác".
 */
export const cotTheoLoai = (
  soCot: number, dong: Iterable<[number, number, number]>, thuTu: readonly number[], ten: (i: number) => string,
): CotLoai => {
  const chinh = thuTu.slice(0, SO_LOP), iLop = new Map(chinh.map((i, k) => [i, k]));
  const v = Array.from({ length: soCot }, () => new Array<number>(chinh.length + 1).fill(0));
  let coKhac = false;
  for (const [i, c, x] of dong) {
    if (c < 0 || c >= soCot || !x) continue;
    const k = iLop.get(i);
    if (k === undefined) { v[c][chinh.length] += x; coKhac = true; } else v[c][k] += x;
  }
  const lop = chinh.map((i, k) => ({ ten: ten(i), mau: mauHang(k), i: i as number | null }));
  if (coKhac) lop.push({ ten: 'Loại khác', mau: VIZ.khac, i: null });
  return { lop, v: coKhac ? v : v.map(c => c.slice(0, chinh.length)) };
};

/** Đặt mua theo tháng PR × loại: tỷ đồng (có quyền giá) hoặc số dòng */

/**
 * Bảng nhiệt loại × tháng (thay cột chồng — tháng vọt lên làm các tháng khác không đọc được): mọi loại có số trong kỳ theo thứ hạng,
 * v[j] = tỷ (có giá) hoặc số dòng; null khi tháng đó không có. tongThang = tổng từng tháng, max = ô lớn nhất (cho thang màu)
 */
export interface HangThang { i: number; v: Array<number | null>; tong: number }
export const maTranThang = (d: MuaGc, thuTu: readonly number[], theoTien: boolean): { hang: HangThang[]; tongThang: number[]; max: number } => {
  const n = d.thang.length, m = new Map<number, number[]>();
  for (const r of d.o) {
    const val = theoTien ? (r[5] ?? 0) / 1000 : r[4];
    if (!val || r[1] < 0 || r[1] >= n) continue;
    const a = m.get(r[0]) ?? new Array<number>(n).fill(0);
    a[r[1]] += val; m.set(r[0], a);
  }
  const tongThang = new Array<number>(n).fill(0);
  let max = 0;
  const hang: HangThang[] = [];
  for (const i of [...thuTu, ...[...m.keys()].filter(k => !thuTu.includes(k))]) {
    const a = m.get(i);
    if (!a) continue;
    const tong = a.reduce((s, x) => s + x, 0);
    if (!(tong > 0)) continue;
    a.forEach((x, j) => { tongThang[j] += x; if (x > max) max = x; });
    hang.push({ i, v: a.map(x => (x > 0 ? x : null)), tong });
  }
  return { hang, tongThang, max };
};

export interface NccGc { i: number; ten: string; tien: number; soDong: number; soLoai: number; loaiChinh: number | null; soCt: number }
/** NCC theo tiền đặt (dòng có PO); iLoai = null => mọi loại; iThang = chỉ số d.thang (null = cả kỳ). Không tính "chưa có NCC" */
export const nccMua = (d: MuaGc, iLoai: number | null, iThang: number | null = null): NccGc[] => {
  const m = new Map<number, { tien: number; soDong: number; loai: Map<number, number>; ct: Set<number> }>();
  for (const r of d.o) {
    if (!r[2] || (iLoai !== null && r[0] !== iLoai) || (iThang !== null && r[1] !== iThang)) continue;
    const x = m.get(r[2]) ?? { tien: 0, soDong: 0, loai: new Map<number, number>(), ct: new Set<number>() };
    x.tien = cong(x.tien, r[5]); x.soDong += r[4]; x.loai.set(r[0], cong(x.loai.get(r[0]), r[5])); x.ct.add(r[3]);
    m.set(r[2], x);
  }
  return [...m.entries()].map(([i, x]) => {
    let dau: [number, number] | null = null;
    for (const [k, v] of x.loai) if (!dau || v > dau[1]) dau = [k, v];
    return { i, ten: d.ncc[i]?.[1] ?? '', tien: x.tien, soDong: x.soDong, soLoai: x.loai.size, loaiChinh: dau?.[0] ?? null, soCt: x.ct.size };
  }).filter(x => x.tien > 0).sort((a, b) => b.tien - a.tien || b.soDong - a.soDong);
};

export interface ChoLoai { i: number; soDong: number; gt: number; tre: number; gtTre: number; chuaPo: number; ngayCu: string }
const gopCho = <K>(ds: readonly ChoGc[], khoa: (r: ChoGc) => K) => {
  const m = new Map<K, Omit<ChoLoai, 'i'>>();
  for (const r of ds) {
    const k = khoa(r), x = m.get(k) ?? { soDong: 0, gt: 0, tre: 0, gtTre: 0, chuaPo: 0, ngayCu: '' };
    x.soDong += r[3]; x.gt = cong(x.gt, r[4]); x.tre += r[5]; x.gtTre = cong(x.gtTre, r[6]); x.chuaPo += r[7];
    if (r[8] && (!x.ngayCu || r[8] < x.ngayCu)) x.ngayCu = r[8];
    m.set(k, x);
  }
  return m;
};
/** Dòng còn chờ về theo loại (mọi ngày PR, không theo kỳ); xếp theo giá trị còn hoặc số dòng */
export const choTheoLoai = (d: MuaGc, iLoai: number | null = null): ChoLoai[] =>
  [...gopCho(d.cho.filter(r => iLoai === null || r[0] === iLoai), r => r[0]).entries()].map(([i, x]) => ({ i, ...x }))
    .sort((a, b) => (d.coGia ? b.gt - a.gt : 0) || b.soDong - a.soDong);
/** Tổng dòng chờ (đã lọc loại) */
export const tongCho = (ds: readonly ChoLoai[]): Omit<ChoLoai, 'i' | 'ngayCu'> => ds.reduce(
  (s, x) => ({ soDong: s.soDong + x.soDong, gt: s.gt + x.gt, tre: s.tre + x.tre, gtTre: s.gtTre + x.gtTre, chuaPo: s.chuaPo + x.chuaPo }),
  { soDong: 0, gt: 0, tre: 0, gtTre: 0, chuaPo: 0 });

export interface CtGc {
  i: number; ct: string; tien: number; soDong: number;
  /** [iLoại, tiền (hoặc số dòng khi không quyền giá)] xếp giảm */
  loai: Array<[number, number]>;
  choDong: number; choGt: number; tre: number; gtTre: number;
}
/**
 * Theo công trình: tiền đặt trong kỳ + dòng chờ (mọi ngày PR). '-' (không tách được mã CT) xếp cuối. iThang (chỉ số d.thang): chỉ
 * đặt trong tháng đó, KHÔNG có số chờ (d.cho không có tháng PR từng dòng — cửa sổ tháng lấy dòng chờ từ gc/loai)
 */
export const theoCt = (d: MuaGc, iLoai: number | null, iThang: number | null = null): CtGc[] => {
  const m = new Map<number, CtGc & { lm: Map<number, number> }>();
  const lay = (i: number) => {
    let x = m.get(i);
    if (!x) { x = { i, ct: d.ct[i] ?? '-', tien: 0, soDong: 0, loai: [], choDong: 0, choGt: 0, tre: 0, gtTre: 0, lm: new Map() }; m.set(i, x); }
    return x;
  };
  for (const r of d.o) {
    if ((iLoai !== null && r[0] !== iLoai) || (iThang !== null && r[1] !== iThang)) continue;
    const x = lay(r[3]);
    x.tien = cong(x.tien, r[5]); x.soDong += r[4];
    x.lm.set(r[0], (x.lm.get(r[0]) ?? 0) + (d.coGia ? r[5] ?? 0 : r[4]));
  }
  for (const r of d.cho) {
    if (iThang !== null || (iLoai !== null && r[0] !== iLoai)) continue;
    const x = lay(r[2]);
    x.choDong += r[3]; x.choGt = cong(x.choGt, r[4]); x.tre += r[5]; x.gtTre = cong(x.gtTre, r[6]);
  }
  const ra = [...m.values()].map(({ lm, ...x }) => ({ ...x, loai: [...lm.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1]) }));
  const laTrong = (x: CtGc) => x.ct === '-' || x.ct === '';
  return ra.sort((a, b) => Number(laTrong(a)) - Number(laTrong(b)) || (d.coGia ? b.tien - a.tien || b.choGt - a.choGt : 0) || b.soDong - a.soDong || b.choDong - a.choDong);
};

export interface TomTatO { tien: number; soDong: number; soNcc: number; soCt: number; nccChinh: number | null; tienNccChinh: number }
/** Tóm tắt số đặt của (loại | mọi loại) × (tháng | cả kỳ) — đầu cửa sổ chi tiết; khớp ô bảng nhiệt B / thanh A. soCt = CT có mã thật */
export const tomTatO = (d: MuaGc, iLoai: number | null, iThang: number | null): TomTatO => {
  let tien = 0, soDong = 0;
  const ncc = new Map<number, number>(), ct = new Set<number>();
  for (const r of d.o) {
    if ((iLoai !== null && r[0] !== iLoai) || (iThang !== null && r[1] !== iThang)) continue;
    tien = cong(tien, r[5]); soDong += r[4];
    // chỉ CT có mã thật — khớp nhãn mục Công trình (bỏ '-' = không tách được mã)
    if ((d.ct[r[3]] ?? '-') !== '-' && d.ct[r[3]] !== '') ct.add(r[3]);
    if (r[2]) ncc.set(r[2], cong(ncc.get(r[2]), r[5]));
  }
  let dau: [number, number] | null = null;
  for (const [k, v] of ncc) if (v > 0 && (!dau || v > dau[1])) dau = [k, v];
  return { tien, soDong, soNcc: [...ncc.values()].filter(v => v > 0).length, soCt: ct.size, nccChinh: dau?.[0] ?? null, tienNccChinh: dau?.[1] ?? 0 };
};

export interface DongCtNcc { iLoai: number; iNcc: number; tien: number; soDong: number; choDong: number; choGt: number; tre: number }
/** Chi tiết 1 công trình: loại × NCC (đặt trong kỳ + chờ về). iLoai (02/12/2026): chỉ loại đang chọn — khớp số dòng CT của theoCt(d, c) */
export const chiTietCt = (d: MuaGc, iCt: number, iLoai: number | null = null): DongCtNcc[] => {
  const m = new Map<string, DongCtNcc>();
  const lay = (iLoai: number, iNcc: number) => {
    const k = `${iLoai}|${iNcc}`;
    let x = m.get(k);
    if (!x) { x = { iLoai, iNcc, tien: 0, soDong: 0, choDong: 0, choGt: 0, tre: 0 }; m.set(k, x); }
    return x;
  };
  const giu = (l: number) => iLoai === null || l === iLoai;
  for (const r of d.o) if (r[3] === iCt && giu(r[0])) { const x = lay(r[0], r[2]); x.tien = cong(x.tien, r[5]); x.soDong += r[4]; }
  for (const r of d.cho) if (r[2] === iCt && giu(r[0])) { const x = lay(r[0], r[1]); x.choDong += r[3]; x.choGt = cong(x.choGt, r[4]); x.tre += r[5]; }
  return [...m.values()].sort((a, b) => b.tien - a.tien || b.choGt - a.choGt || b.soDong - a.soDong);
};

// ---------------------------------------------------------------------------
// ĐƠN GIÁ (sấy gỗ theo m³, đá theo m² / chiếc) — đơn giá = Σ tiền ÷ Σ SL (đồng / ĐVT)
// ---------------------------------------------------------------------------
export interface GiaNcc { i: number; sl: number; tien: number; soPo: number; gia: number | null; thangCuoi: string }
export interface DongGia {
  tt: string; dvt: string; sl: number; tien: number; soDong: number; soPo: number; gia: number | null;
  ncc: GiaNcc[];
  /** NCC rẻ nhất / đắt nhất (chỉ khi ≥ 2 NCC); chenh = % đắt hơn rẻ nhất */
  re: GiaNcc | null; dat: GiaNcc | null; chenh: number | null;
  /** đơn giá 12 tháng gần (nửa sau thangGia) và 12 tháng trước đó; doi = % đổi */
  giaNay: number | null; giaTruoc: number | null; doi: number | null;
}
const chia = (a: number, b: number): number | null => (b > 0 ? a / b : null);
/** Bảng đơn giá của 1 loại ('say' / 'da') theo thuộc tính + ĐVT; xếp theo tiền giảm dần */
export const bangGia = (d: MuaGc, khoaLoai: string): DongGia[] => {
  const iL = d.loai.findIndex(x => x[0] === khoaLoai);
  if (iL < 0) return [];
  const nua = d.thangGia[Math.floor(d.thangGia.length / 2)] ?? '';
  const m = new Map<string, { tt: string; dvt: string; sl: number; tien: number; soDong: number; soPo: number; nay: [number, number]; truoc: [number, number]; ncc: Map<number, GiaNcc> }>();
  for (const r of d.gia) {
    if (r[0] !== iL) continue;
    const k = `${r[1]}|${r[2]}`;
    const x = m.get(k) ?? { tt: r[1], dvt: r[2], sl: 0, tien: 0, soDong: 0, soPo: 0, nay: [0, 0] as [number, number], truoc: [0, 0] as [number, number], ncc: new Map<number, GiaNcc>() };
    x.sl += r[5]; x.tien += r[6]; x.soDong += r[7]; x.soPo += r[8];
    const p = r[4] >= nua ? x.nay : x.truoc;
    p[0] += r[6]; p[1] += r[5];
    const n = x.ncc.get(r[3]) ?? { i: r[3], sl: 0, tien: 0, soPo: 0, gia: null, thangCuoi: '' };
    n.sl += r[5]; n.tien += r[6]; n.soPo += r[8];
    if (r[4] > n.thangCuoi) n.thangCuoi = r[4];
    x.ncc.set(r[3], n); m.set(k, x);
  }
  return [...m.values()].map((x): DongGia => {
    const ncc = [...x.ncc.values()].map(n => ({ ...n, gia: chia(n.tien, n.sl) })).sort((a, b) => b.tien - a.tien);
    const coGia = ncc.filter(n => n.gia !== null);
    const re = coGia.length > 1 ? coGia.reduce((a, b) => ((b.gia as number) < (a.gia as number) ? b : a)) : null;
    const dat = coGia.length > 1 ? coGia.reduce((a, b) => ((b.gia as number) > (a.gia as number) ? b : a)) : null;
    const giaNay = chia(x.nay[0], x.nay[1]), giaTruoc = chia(x.truoc[0], x.truoc[1]);
    return {
      tt: x.tt, dvt: x.dvt, sl: x.sl, tien: x.tien, soDong: x.soDong, soPo: x.soPo, gia: chia(x.tien, x.sl), ncc, re, dat,
      chenh: re && dat && (re.gia as number) > 0 ? ((dat.gia as number) / (re.gia as number) - 1) * 100 : null,
      giaNay, giaTruoc, doi: giaNay !== null && giaTruoc !== null && giaTruoc > 0 ? (giaNay / giaTruoc - 1) * 100 : null,
    };
  }).sort((a, b) => b.tien - a.tien);
};

/** 'YYYY-MM' => 'YYYY-Qn' */
export const quyThang = (t: string): string => `${t.slice(0, 4)}-Q${Math.floor((Number(t.slice(5, 7)) - 1) / 3) + 1}`;
export const nhanQuy = (q: string): string => `Q${q.slice(6)}/${q.slice(2, 4)}`;
export interface ChuoiGia { i: number | null; ten: string; v: Array<number | null>; tien: number }
/**
 * Đơn giá theo quý của 1 thuộc tính + ĐVT: chuỗi "Chung" (mọi NCC) + tối đa `soNcc` NCC nhiều tiền nhất.
 * Quý lấy từ thangGia (24 tháng => 8–9 quý); quý không mua = null (đường đứt quãng).
 */
export const giaTheoQuy = (d: MuaGc, khoaLoai: string, tt: string, dvt: string, soNcc = 3): { quy: string[]; chuoi: ChuoiGia[] } => {
  const iL = d.loai.findIndex(x => x[0] === khoaLoai);
  const quy = [...new Set(d.thangGia.map(quyThang))];
  const iQ = new Map(quy.map((q, i) => [q, i]));
  const chung = quy.map(() => [0, 0]);
  const ncc = new Map<number, { tien: number; q: number[][] }>();
  for (const r of d.gia) {
    if (r[0] !== iL || r[1] !== tt || r[2] !== dvt) continue;
    const q = iQ.get(quyThang(r[4]));
    if (q === undefined) continue;
    chung[q][0] += r[6]; chung[q][1] += r[5];
    const n = ncc.get(r[3]) ?? { tien: 0, q: quy.map(() => [0, 0]) };
    n.tien += r[6]; n.q[q][0] += r[6]; n.q[q][1] += r[5];
    ncc.set(r[3], n);
  }
  const dsNcc = [...ncc.entries()].sort((a, b) => b[1].tien - a[1].tien);
  const chuoi: ChuoiGia[] = [{ i: null, ten: 'Mọi NCC', v: chung.map(([a, b]) => chia(a, b)), tien: chung.reduce((s, x) => s + x[0], 0) }];
  if (dsNcc.length > 1) {
    for (const [i, n] of dsNcc.slice(0, soNcc)) chuoi.push({ i, ten: d.ncc[i]?.[1] ?? '', v: n.q.map(([a, b]) => chia(a, b)), tien: n.tien });
  }
  return { quy, chuoi };
};

// ---------------------------------------------------------------------------
// TỒN + TIÊU HAO (gc/kho)
// ---------------------------------------------------------------------------
export interface LoaiTon { i: number; soMa: number; gt: number; ma: TonGc[] }
/** Tồn lần chốt mới nhất theo loại; xếp theo giá trị (có quyền giá) hoặc số mã. giu = chỉ các mã này (lọc bậc của trang) */
export const tonTheoLoai = (k: KhoGc, giu: ReadonlySet<string> | null = null): LoaiTon[] => {
  const m = new Map<number, LoaiTon>();
  for (const r of k.ton?.ma ?? []) {
    if (giu && !giu.has(r[0])) continue;
    const x = m.get(r[2]) ?? { i: r[2], soMa: 0, gt: 0, ma: [] };
    x.soMa += 1; x.gt = cong(x.gt, r[5]); x.ma.push(r);
    m.set(r[2], x);
  }
  return [...m.values()].sort((a, b) => (k.coGia ? b.gt - a.gt : 0) || b.soMa - a.soMa);
};

/** Đoạn tháng tiêu hao [iTu, iDen] (chỉ số trong th.thang, gồm 2 đầu) + tháng đang chạy (iDo, -1 = không có trong đoạn) */
export interface DoanTh { iTu: number; iDen: number; iDo: number }
/**
 * moc = ngày cuối có dữ liệu xuất (d.toi của trang Tiêu hao), KHÔNG phải hôm nay: tháng của moc là tháng đang chạy (cột nét đứt,
 * không cộng vào tổng), 12 tháng đủ là 12 tháng trước nó — đúng như trang (dữ liệu trễ sang tháng mới thì vẫn khớp trang).
 * Có kỳ (tháng 'YYYY-MM' tu / den): cắt theo tháng — API chỉ chia theo tháng.
 */
export const doanTh = (thang: readonly string[], moc: string, ky?: { tu: string; den: string } | null): DoanTh => {
  const nay = thang.indexOf(moc.slice(0, 7));
  if (ky) {
    const a = ky.tu.slice(0, 7), b = ky.den.slice(0, 7);
    const iTu = thang.findIndex(t => t >= a);
    let iDen = -1;
    for (let i = thang.length - 1; i >= 0; i--) if (thang[i] <= b) { iDen = i; break; }
    return iTu < 0 || iDen < iTu ? { iTu: 0, iDen: -1, iDo: -1 } : { iTu, iDen, iDo: nay >= iTu && nay <= iDen ? nay : -1 };
  }
  const cuoi = nay >= 0 ? nay : thang.length - 1;
  return { iTu: Math.max(0, cuoi - 12), iDen: cuoi, iDo: nay >= 0 ? nay : -1 };
};

export interface LoaiTh { i: number; gt: number; soDong: number; soMa: number }
/** Tiêu hao theo loại trong đoạn (bỏ tháng đang chạy iDo nếu boDo); số đo chính: giá trị hoặc số dòng */
export const thTheoLoai = (k: KhoGc, dt: DoanTh, boDo = true): LoaiTh[] => {
  const th = k.th;
  if (!th) return [];
  const m = new Map<number, { gt: number; soDong: number; ma: Set<number> }>();
  for (const r of th.o) {
    if (r[1] < dt.iTu || r[1] > dt.iDen || (boDo && r[1] === dt.iDo)) continue;
    const i = th.ma[r[0]]?.[2] ?? k.loai.length - 1;
    const x = m.get(i) ?? { gt: 0, soDong: 0, ma: new Set<number>() };
    x.gt = cong(x.gt, r[3]); x.soDong += r[5]; x.ma.add(r[0]);
    m.set(i, x);
  }
  return [...m.entries()].map(([i, x]) => ({ i, gt: x.gt, soDong: x.soDong, soMa: x.ma.size }))
    .sort((a, b) => (k.coGia ? b.gt - a.gt : 0) || b.soDong - a.soDong);
};
/** Tiêu hao theo tháng × loại trong đoạn (gồm tháng đang chạy): tỷ đồng hoặc số dòng */
export const thTheoThang = (k: KhoGc, dt: DoanTh, thuTu: readonly number[]): CotLoai => {
  const th = k.th;
  if (!th || dt.iDen < dt.iTu) return { lop: [], v: [] };
  const dong: Array<[number, number, number]> = [];
  for (const r of th.o) {
    if (r[1] < dt.iTu || r[1] > dt.iDen) continue;
    dong.push([th.ma[r[0]]?.[2] ?? k.loai.length - 1, r[1] - dt.iTu, k.coGia ? (r[3] ?? 0) / 1000 : r[5]]);
  }
  return cotTheoLoai(dt.iDen - dt.iTu + 1, dong, thuTu, i => k.loai[i]?.[1] ?? '?');
};
export interface MaTh { ma: string; ten: string; dvt: string; iLoai: number; gt: number; sl: number; soDong: number; ct: string[] }
/** Mã tiêu hao của 1 loại (null = mọi loại) trong đoạn, bỏ tháng đang chạy; xếp theo giá trị / số dòng */
export const maTh = (k: KhoGc, dt: DoanTh, iLoai: number | null, boDo = true): MaTh[] => {
  const th = k.th;
  if (!th) return [];
  const m = new Map<number, MaTh & { cs: Map<string, number> }>();
  for (const r of th.o) {
    if (r[1] < dt.iTu || r[1] > dt.iDen || (boDo && r[1] === dt.iDo)) continue;
    const x0 = th.ma[r[0]];
    if (!x0 || (iLoai !== null && x0[2] !== iLoai)) continue;
    const x = m.get(r[0]) ?? { ma: x0[0], ten: x0[1], dvt: x0[3], iLoai: x0[2], gt: 0, sl: 0, soDong: 0, ct: [], cs: new Map<string, number>() };
    x.gt = cong(x.gt, r[3]); x.sl += r[4]; x.soDong += r[5];
    const c = k.ct[r[2]] ?? '-';
    x.cs.set(c, (x.cs.get(c) ?? 0) + (k.coGia ? r[3] ?? 0 : r[5]));
    m.set(r[0], x);
  }
  return [...m.values()].map(({ cs, ...x }) => ({ ...x, ct: [...cs.entries()].filter(([c]) => c !== '-').sort((a, b) => b[1] - a[1]).map(([c]) => c) }))
    .sort((a, b) => (k.coGia ? b.gt - a.gt : 0) || b.soDong - a.soDong);
};

/** % đổi a so b (b ≤ 0 => null) */
export const doiPt = (a: number, b: number): number | null => (b > 0 ? (a / b - 1) * 100 : null);
