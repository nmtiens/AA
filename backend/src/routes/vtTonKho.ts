import { timedQuery } from '../db.js';
import { createCache, cachedByVersions } from '../server/cache.js';
import {
  BAC_TON, LoiThamSo, bacTon, chayVt, dangKyVt, luiThang, sqlKhoaMa, sqlNhomTheoMa, sqlXuatRong, SL_GAN_0,
  type BacTon, type NguCanhVt,
} from '../server/vatTuChung.js';
import { BANG_TIEU_HAO, DS_SQL, KHOA_TRONG, TT_CON_CHO, congThang, sqlNguon, type Chay } from './vatTu.js';
import { laNgayHopLe, tinhChiTiet } from './tonKhoVt.js';

// ============================================================================
// VẬT TƯ · VIEW 4 — Tồn kho (trang /charts/ton-kho-vat-tu, quyền chart_stock_vt)
//   GET /api/vat-tu/v4/tong-quan                  số gộp theo (nhóm SAP, bậc, tuổi) + kho + tồn từng lần chốt (thiết kế lại 30/11/2026:
//                                                 bỏ tn / prCham / th3E của thác nước + thẻ hàng chết — dự đoán, nhóm tăng / giảm tính ở trình duyệt)
//   GET /api/vat-tu/v4/ma                         MỌI mã đang tồn + mã đã hết so với 3 mốc (mảng nén)
//   GET /api/vat-tu/v4/bien-dong?ngay=…&truoc=…   từng mã mới / tăng / giảm / hết giữa 2 lần chốt bất kỳ (bấm cột tháng)
// - 2 API đầu dựng từ MỘT bộ gốc (docGoc, vài truy vấn gộp sẵn ở SQL) cache theo phiên bản bảng + ngày. Lọc nhóm / bậc /
//   công trình / kỳ làm ở trình duyệt nên đổi bộ lọc không gọi lại máy chủ (DB không thức dậy).
// - Tồn là ảnh chụp: không bao giờ cộng các lần chốt. Tiền triệu đồng. Mã SAP bỏ số 0 đầu.
// - 02/12/2026 (người dùng): tính ĐỦ như file tồn — không còn ẩn 806 / dải 4xx / mã đầu 800 (trước: khối anDi "không tính").
//   Đo lần chốt 26/11/2026: 151.491.949.353 đ = tổng file Excel TỔNG theo kho.
// - QUYỀN GIÁ: không có MATERIAL_PRICE_PERMISSION chỉ nhận giá trị tồn gộp (nhóm × lần chốt) như trang cũ đang cho xem
//   (chart_stock_vt, tonKhoVt.ts), và chỉ với nhóm có từ NHOM_DU_LON mã Ở CHÍNH LẦN CHỐT ĐÓ (tonTheoChot); mọi tiền khác (từng mã, bậc, PR chờ về, tiêu hao,
//   công trình) = null, giao diện đổi sang số mã. Cắt bằng bản dựng riêng từ bộ gốc, khoá cache mang quyền giá.
// ============================================================================

/** Nhập kho tới ngày này là ngày chuyển dữ liệu sang SAP — không rõ tuổi */
export const NGAY_SANG_SAP = '2024-09-30';
/** Không có quyền giá: nhóm ít mã hơn ngần này không trả giá trị (gần như lộ giá trị từng mã) */
export const NHOM_DU_LON = 5;
/**
 * Không có quyền giá: các nhóm được trả giá trị. Giấu nhóm ít mã; các nhóm bị giấu cộng lại vẫn ít mã thì giấu thêm nhóm nhỏ
 * kế tiếp (không thì lấy tổng kho trừ các nhóm đã trả là ra giá trị của chúng). dem = số mã đang tồn từng nhóm.
 */
export const nhomDuocXem = (dem: Map<string, number>): Set<string> => {
  const xep = [...dem].sort((a, b) => a[1] - b[1] || (a[0] < b[0] ? -1 : 1));
  let i = 0, giau = 0;
  while (i < xep.length && (xep[i][1] < NHOM_DU_LON || (giau > 0 && giau < NHOM_DU_LON))) giau += xep[i++][1];
  return new Set(xep.slice(i).map(x => x[0]));
};
export const KY = ['tuan', 'thang', 'nam'] as const;
export type Ky = typeof KY[number];
/** PR mở = mọi trạng thái còn chờ, GỒM PR gia công (02/12/2026 người dùng: hàng gia công vẫn nhập kho) */
const TT_PR_MO = TT_CON_CHO;

// --- HÀM THUẦN (test: backend/test/vtTonKho.test.ts) ----------------------------------------------------------------
const lam = (v: number, le = 1): number => { const k = 10 ** le; return Math.round(v * k) / k; };
const so = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const chu = (v: unknown): string | null => { const s = v === null || v === undefined ? '' : String(v).trim(); return s || null; };
const boDau = (s: string): string =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/\s+/g, ' ').trim();

/**
 * Mốc so của 3 kỳ: tuần = lần chốt liền trước; tháng = lần chốt cuối của các tháng trước; từ đầu năm = lần chốt cuối năm
 * trước, DB chưa có thì lần chốt đầu tiên. ngay tăng dần, phần tử cuối = lần chốt đang xem.
 */
export const mocKy = (ngay: string[]): Record<Ky, string> => {
  const chot = ngay[ngay.length - 1], truoc = ngay.slice(0, -1);
  const cuoiTruoc = (dau: string) => truoc.filter(d => d < dau).pop() ?? ngay[0];
  return {
    tuan: truoc[truoc.length - 1] ?? chot,
    thang: cuoiTruoc(`${chot.slice(0, 7)}-01`),
    nam: cuoiTruoc(`${chot.slice(0, 4)}-01-01`),
  };
};
/** Các tuần không có lần chốt (chốt hằng tuần): 2 lần chốt liền nhau cách hơn 10 ngày => ngày + 7, + 14… */
export const chotThieu = (ngay: string[]): string[] => {
  const ra: string[] = [];
  for (let i = 1; i < ngay.length; i++) {
    const a = Date.parse(`${ngay[i - 1]}T00:00:00Z`), b = Date.parse(`${ngay[i]}T00:00:00Z`);
    for (let t = a + 7 * 864e5; b - t > 3 * 864e5; t += 7 * 864e5) ra.push(new Date(t).toISOString().slice(0, 10));
  }
  return ra;
};
/** Công trình giữ 1 mã: đúng 1 mã CT => mã đó; nhiều mã => 'NHIỀU MÃ'; ô tên ghi dùng chung => 'DÙNG CHUNG'; còn lại 'KHÔNG MÃ' */
export const ctGiu = (maCt: string | null, tenCt: string | null): { k: string; nhieu: string[] } => {
  const ds = [...new Set((maCt ?? '').toUpperCase().match(/[A-Z]{2}\d{2}-\d{3}/g) ?? [])];
  if (ds.length === 1) return { k: ds[0], nhieu: [] };
  if (ds.length > 1) return { k: 'NHIỀU MÃ', nhieu: ds };
  return { k: /^dung chung(\b|$)/.test(boDau(tenCt ?? '')) ? 'DÙNG CHUNG' : 'KHÔNG MÃ', nhieu: [] };
};
/** Dòng tồn ghi "DÙNG CHUNG" cho riêng nó (không ghép nhiều công trình) */
export const laDungChung = (tenCt: string | null): boolean => {
  const n = (tenCt ?? '').normalize('NFC').trim();
  return /^D[ÙU]NG\s+CHUNG/i.test(n) && !/[+\n]|NHIỀU CT/.test(n);
};
export type LoaiBd = 0 | 1 | 2 | 3 | 4;
/** Biến động giá trị 1 mã: 1 mới, 2 tăng, 3 giảm, 4 hết, 0 không đổi (null = không có ở lần chốt đó) */
export const loaiBienDong = (truoc: number | null, nay: number | null): LoaiBd =>
  nay === null ? (truoc === null ? 0 : 4) : truoc === null ? 1 : nay > truoc ? 2 : nay < truoc ? 3 : 0;
/** Bậc tuổi theo ngày nhập gần nhất (27/11/2026: 5 bậc, trước là 3) — khớp TUOI ở frontend/services/vtTonKhoApi.ts */
export type Tuoi = 0 | 1 | 2 | 3 | 4;
/** 0 ≤ 3 tháng · 1 3–6 tháng · 2 6–12 tháng · 3 > 12 tháng (sau khi sang SAP) · 4 nhập trước / đúng ngày sang SAP 30/09/2024 hoặc không có ngày */
export const tuoiNhap = (nhap: string | null, chot: string): Tuoi =>
  !nhap || nhap <= NGAY_SANG_SAP ? 4 : nhap > luiThang(chot, 3) ? 0 : nhap > luiThang(chot, 6) ? 1 : nhap > luiThang(chot, 12) ? 2 : 3;

/** Cờ của 1 mã (bit) */
export const CO = { kd: 1, coX: 2, khongX: 4, moiNhap: 8, chung: 16, trongCT: 32, gt0: 64 } as const;
export type TenCo = keyof typeof CO;
const DS_CO = Object.keys(CO) as TenCo[];

/** 1 mã của bộ gốc; bac null = mã đã hết ở lần chốt này */
export interface MaGoc {
  ma: string; ten: string; nhom: string; dvt: string; sl: number | null; gt: number | null; bac: BacTon | null;
  /** Kho (Sloc name) ở lần chốt đang xem; '' = đã hết */
  kho: string;
  tuoi: Tuoi; ct: string; nhieuCt: string[]; tenCt: string; nhap: string | null;
  duDung: number | null; tb3: number | null; gt3: number; co: number; gtChung: number;
  /** PR mở: giá trị chờ về mọi ngày PR; từ mốc prTu: giá trị chờ, số dòng, số dòng chưa mua */
  prCho: number; prMoi: number; prDong: number; prChuaMua: number; daMua: boolean;
  /** Ở 3 mốc tuần / tháng / đầu năm */
  slTruoc: Array<number | null>; gtTruoc: Array<number | null>;
}
export interface Goc {
  chot: string; ngay: string[]; moc: Record<Ky, string>; prTu: string; muaTu: string | null; thTuongLai: number;
  khongCo: string[]; coTieuHao: boolean; ma: MaGoc[]; nhomCua: Map<string, string>; tonNgay: Record<string, number[]>;
  /** Số mã có giá trị ≠ 0 từng nhóm × lần chốt (cùng khoá tonNgay) — luật nhomDuocXem xét riêng từng lần chốt */
  demNgay: Record<string, number[]>;
}

/** [nhóm, bậc, giá trị tồn, số mã, giá trị tiêu hao 3 tháng] */
type HangH = [string, BacTon, number | null, number, number | null];
/** [nhóm, bậc, số mã, giá trị] */
type HangCy = [string, BacTon, number, number | null];
/** [nhóm, bậc, tuổi 0–4, giá trị tồn, số mã] */
type HangHt = [string, BacTon, Tuoi, number | null, number];
/** [kho, số mã, giá trị tồn] — lần chốt đang xem */
type HangKho = [string, number, number | null];
export interface SoTongQuan {
  coGia: boolean; chot: string | null; ngay: string[]; moc: Record<Ky, string> | null; prTu: string;
  coTieuHao: boolean;
  /** Không quyền giá: tonTong[i] = tổng thật khi phần bị giấu ngày đó 0 hoặc đủ NHOM_DU_LON mã, không thì cộng các ô được trả;
   *  tonNgay[nhóm][i] = null khi nhóm ít mã ở lần chốt đó */
  tonTong: number[]; tonNgay: Record<string, Array<number | null>>; h: HangH[]; ht: HangHt[]; kho: HangKho[];
  cy: Record<TenCo, HangCy[]>;
  thieuChot: string[]; khongCo: string[]; thTuongLai: number;
}

/** Cộng dồn mảng số theo khoá "nhóm|bậc" */
const gop = () => {
  const m = new Map<string, number[]>();
  return {
    cong: (k: string, v: number[]) => {
      const a = m.get(k);
      if (a) v.forEach((x, i) => { a[i] += x; }); else m.set(k, [...v]);
    },
    hang: <T>(f: (nhom: string, bac: string, v: number[]) => T): T[] =>
      [...m].map(([k, v]) => { const i = k.lastIndexOf('|'); return f(k.slice(0, i), k.slice(i + 1), v); }),
  };
};

/**
 * Tồn từng lần chốt (cả kho + theo nhóm). Không có quyền giá: luật nhomDuocXem xét RIÊNG từng lần chốt theo số mã có giá trị ≠ 0
 * của ngày đó (nhóm nay đủ mã có thể từng chỉ 1–2 mã) — ô không đạt = null; tổng kho chỉ là tổng thật khi phần bị giấu của ngày đó
 * bằng 0 mã hoặc đủ NHOM_DU_LON mã, không thì cộng các ô được trả (lấy tổng trừ nhóm được xem không ra giá trị nhóm nhỏ).
 */
export const tonTheoChot = (g: Pick<Goc, 'ngay' | 'tonNgay' | 'demNgay'>, coGia: boolean): Pick<SoTongQuan, 'tonTong' | 'tonNgay'> => {
  const ds = Object.entries(g.tonNgay);
  const tong = (i: number) => ds.reduce((s, [, v]) => s + (v[i] ?? 0), 0);
  // g.tonNgay giữ số THÔ: tổng cộng thô rồi mới làm tròn 0,1 tr (cộng các nhóm đã làm tròn lệch file tới ~0,1 tr — 02/12/2026)
  if (coGia) return { tonTong: g.ngay.map((_, i) => lam(tong(i))), tonNgay: Object.fromEntries(ds.map(([n, v]) => [n, v.map(x => lam(x))])) };
  const o: Record<string, Array<number | null>> = Object.fromEntries(ds.map(([n]) => [n, g.ngay.map(() => null)]));
  const tonTong = g.ngay.map((_, i) => {
    const dem = new Map(ds.map(([n]) => [n, g.demNgay[n]?.[i] ?? 0])), xem = nhomDuocXem(dem);
    let giau = 0, duoc = 0;
    for (const [n, v] of ds) if (xem.has(n)) { o[n][i] = lam(v[i]); duoc += v[i]; } else giau += dem.get(n) ?? 0;
    return lam(giau === 0 || giau >= NHOM_DU_LON ? tong(i) : duoc);
  });
  return { tonTong, tonNgay: Object.fromEntries(Object.entries(o).filter(([, v]) => v.some(x => x !== null))) };
};

/** Số gộp của trang từ bộ gốc; coGia = false thì mọi tiền = null trừ giá trị nhóm × lần chốt của nhóm đủ lớn */
export const dungTongQuan = (g: Goc, coGia: boolean): SoTongQuan => {
  const t = (v: number) => (coGia ? lam(v) : null);
  const h = gop(), ht = gop(), kho = new Map<string, [number, number, number]>();
  const cy = Object.fromEntries(DS_CO.map(k => [k, gop()])) as Record<TenCo, ReturnType<typeof gop>>;
  for (const x of g.ma) {
    if (!x.bac) continue;
    const k = `${x.nhom}|${x.bac}`;
    h.cong(k, [x.gt ?? 0, 1, x.gt3]);
    ht.cong(`${x.nhom}|${x.bac}#${x.tuoi}`, [x.gt ?? 0, 1]);
    const kk = kho.get(x.kho) ?? [0, 0, 0];
    kk[0]++; kk[1] += x.gt ?? 0; if (x.gt) kk[2]++;
    kho.set(x.kho, kk);
    for (const c of DS_CO) if (x.co & CO[c]) cy[c].cong(k, [1, c === 'chung' ? x.gtChung : x.gt ?? 0]);
  }
  // Luật giấu kho đếm mã có giá trị ≠ 0 (như nhóm): kho 1 mã có tiền + nhiều mã giá 0 không được tính là đủ mã
  const xemKho = nhomDuocXem(new Map([...kho].map(([k, v]) => [k, v[2]])));
  const ton = tonTheoChot(g, coGia);
  // Kho: không có quyền giá thì chỉ kho được xem xếp theo giá trị, kho bị giấu xuống cuối theo tên (vị trí không lộ khoảng giá trị)
  const xemK = (k: string) => coGia || xemKho.has(k);
  const dsKho = [...kho].sort((a, b) => Number(!xemK(a[0])) - Number(!xemK(b[0]))
    || (xemK(a[0]) ? b[1][1] - a[1][1] : 0) || (a[0] < b[0] ? -1 : 1));
  return {
    coGia, chot: g.chot, ngay: g.ngay, moc: g.moc, prTu: g.prTu, coTieuHao: g.coTieuHao, ...ton,
    h: h.hang<HangH>((n, b, v) => [n, b as BacTon, t(v[0]), v[1], t(v[2])]),
    ht: ht.hang<HangHt>((n, bt, v) => { const [b, tu] = bt.split('#'); return [n, b as BacTon, Number(tu) as Tuoi, t(v[0]), v[1]]; }),
    // Tồn theo kho là số gộp như nhóm: không có quyền giá vẫn xem được kho đủ nhiều mã (cùng luật nhomDuocXem)
    kho: dsKho.map(([k, v]): HangKho => [k, v[0], xemK(k) ? lam(v[1]) : null]),
    cy: Object.fromEntries(DS_CO.map(c => [c, c === 'gt0' && !coGia ? [] : cy[c].hang<HangCy>((n, b, v) => [n, b as BacTon, v[0], t(v[1])])])) as Record<TenCo, HangCy[]>,
    thieuChot: chotThieu(g.ngay), khongCo: g.khongCo, thTuongLai: g.thTuongLai,
  };
};

/** Thứ tự ô của 1 dòng v4/ma — giao diện đọc theo đúng thứ tự này (frontend/services/vtTonKhoApi.ts) */
export type DongMaNen = [
  ma: string, ten: string, nhom: number, dvt: string, sl: number | null, gt: number | null, bac: number, tuoi: number, ct: number, nhieuCt: number[] | 0,
  tenCt: string, nhap: string | null, duDung: number | null, tb3: number | null, co: number, prCho: number | null, prMoi: number | null, prDong: number,
  daMua: 0 | 1, slTruoc: Array<number | null>, gtTruoc: Array<number | null> | 0, loai: LoaiBd[], gtChung: number | null, kho: number,
];
export interface SoDsMa {
  coGia: boolean; chot: string | null; muaTu: string | null; nhom: string[]; ct: string[]; ctTen: Record<string, string>; kho: string[]; dong: DongMaNen[];
}
export const dungDsMa = (g: Goc, coGia: boolean): SoDsMa => {
  const chiSo = (ds: string[]) => { const m = new Map(ds.map((x, i) => [x, i])); return (x: string) => m.get(x) ?? -1; };
  const nhom = [...new Set(g.ma.map(x => x.nhom))].sort();
  const ct = [...new Set(g.ma.flatMap(x => (x.bac ? [x.ct, ...x.nhieuCt] : [])))].sort();
  const kho = [...new Set(g.ma.filter(x => x.bac).map(x => x.kho))].sort();
  const iN = chiSo(nhom), iC = chiSo(ct), iK = chiSo(kho), ctTen: Record<string, string> = {};
  // Giá trị giảm dần, mã đã hết xếp sau theo giá trị lần trước
  const xep = [...g.ma].sort((a, b) => Number(!a.bac) - Number(!b.bac) || (b.gt ?? 0) - (a.gt ?? 0)
    || Math.max(0, ...b.gtTruoc.map(so)) - Math.max(0, ...a.gtTruoc.map(so)) || (a.ma < b.ma ? -1 : 1));
  // Tên CT lấy từ mã giá trị lớn nhất có ghi tên
  for (const x of xep) if (x.bac && /\d$/.test(x.ct) && x.tenCt && !ctTen[x.ct]) ctTen[x.ct] = x.tenCt;
  // Không có giá: xếp theo mã — thứ tự không lộ giá trị
  if (!coGia) xep.sort((a, b) => (a.ma < b.ma ? -1 : 1));
  const n3 = (v: number | null) => (v === null ? null : lam(v, 3)), t = (v: number | null) => (coGia ? n3(v) : null);
  return {
    coGia, chot: g.chot, muaTu: g.muaTu, nhom, ct, kho, ctTen: Object.fromEntries(Object.entries(ctTen).sort(([a], [b]) => (a < b ? -1 : 1))),
    dong: xep.map(x => [
      x.ma, x.ten, iN(x.nhom), x.dvt, n3(x.sl), t(x.gt), x.bac ? BAC_TON.indexOf(x.bac) + 1 : 0, x.tuoi, x.bac ? iC(x.ct) : -1, x.nhieuCt.length ? x.nhieuCt.map(iC) : 0,
      x.tenCt, x.nhap, n3(x.duDung), n3(x.tb3), coGia ? x.co : x.co & ~CO.gt0, t(x.prCho), t(x.prMoi), x.prDong,
      x.daMua ? 1 : 0, x.slTruoc.map(n3), coGia ? x.gtTruoc.map(n3) : 0, x.gtTruoc.map(a => loaiBienDong(a, x.gt)), x.co & CO.chung ? t(x.gtChung) : null,
      x.bac ? iK(x.kho) : -1,
    ]),
  };
};

// --- ĐỌC BỘ GỐC -----------------------------------------------------------------------------------------------------
type Dong = Record<string, unknown>;
const K_TON = sqlKhoaMa('t.ma_vat_tu');
const CHAM = `UPPER(TRIM(t.cham_luan_chuyen_tren_3_thang)) = 'X'`;

/** Ghép các dòng SQL thành danh sách mã (thuần). rNay = dòng của lần chốt mới nhất, rLs = 1 dòng / mã từng có, rPr = PR theo mã */
export const ghepGoc = (
  m: { chot: string; soChot: number }, rNay: Dong[], rLs: Dong[], rPr: Dong[],
): Pick<Goc, 'ma'> => {
  interface Nay { ten: string; dvt: string; kho: string; sl: number; gt: number; x: boolean; nhap: string; maCt: string; maCt2: string; tenCt: string; chung: number | null }
  const nay = new Map<string, Nay>();
  const lon = (a: string, b: unknown) => { const s = chu(b) ?? ''; return s > a ? s : a; };
  for (const r of rNay) {
    const k = String(r.ma);
    const a: Nay = nay.get(k) ?? { ten: '', dvt: '', kho: '', sl: 0, gt: 0, x: false, nhap: '', maCt: '', maCt2: '', tenCt: '', chung: null };
    a.ten = lon(a.ten, r.ten);
    a.kho = lon(a.kho, r.kho);
    a.dvt = lon(a.dvt, r.dvt);
    a.maCt = lon(a.maCt, r.ma_ct);
    a.maCt2 = lon(a.maCt2, r.ma_ct_2);
    a.tenCt = lon(a.tenCt, r.ten_ct);
    a.nhap = lon(a.nhap, r.nhap);
    a.sl += so(r.sl);
    a.gt += so(r.gt);
    a.x = a.x || r.x === true;
    if (laDungChung(chu(r.ten_ct))) a.chung = (a.chung ?? 0) + so(r.gt);
    nay.set(k, a);
  }
  const pr = new Map(rPr.map(r => [String(r.ma), r]));
  const tu3 = luiThang(m.chot, 3);
  const ra: MaGoc[] = [];
  const baMoc = (r: Dong, c: string) => [0, 1, 2].map(i => { const v = r[`${c}${i}`]; return v === null || v === undefined ? null : so(v); });
  for (const r of rLs) {
    const ma = String(r.ma), nhom = String(r.nhom), x = nay.get(ma);
    const sl3 = so(r.sl3), sl12 = so(r.sl12), gt3 = so(r.gt3), dung = sl3 > SL_GAN_0;
    const slTruoc = baMoc(r, 'sl'), gtTruoc = baMoc(r, 'gt');
    if (!x && gtTruoc.every(v => v === null)) continue;
    const p = pr.get(ma);
    const chung = {
      ma, nhom, slTruoc, gtTruoc, prCho: so(p?.cho), prMoi: so(p?.moi), prDong: so(p?.dong), prChuaMua: so(p?.chua), daMua: p?.mua === true,
      tb3: dung ? sl3 / 3 : null,
    };
    if (!x) {
      ra.push({
        ...chung, ten: chu(r.ten) ?? '', dvt: chu(r.dvt) ?? '', kho: '', sl: null, gt: null, bac: null, tuoi: 1, ct: '', nhieuCt: [], tenCt: '', nhap: null,
        duDung: null, gt3: 0, co: 0, gtChung: 0,
      });
      continue;
    }
    const bac = bacTon(x.sl, sl3, sl12), cham = bac === 'B1' || bac === 'B2', ct = ctGiu(x.maCt || x.maCt2, x.tenCt);
    let co = 0;
    if (so(r.n) === m.soChot && r.deu === true) co |= CO.kd;
    if (x.x && dung) co |= CO.coX;
    if (!x.x && !dung) co |= CO.khongX;
    if (bac === 'B1' && x.nhap > tu3) co |= CO.moiNhap;
    if (cham && x.chung !== null) co |= CO.chung;
    // Chỉ mã thật sự không ghi công trình; ghi "Dùng chung" / nhiều mã CT là hợp lệ
    if (ct.k === 'KHÔNG MÃ') co |= CO.trongCT;
    if (x.gt === 0) co |= CO.gt0;
    ra.push({
      ...chung, ten: x.ten, dvt: x.dvt, kho: x.kho || '(trống)', sl: x.sl, gt: x.gt, bac, tuoi: tuoiNhap(x.nhap || null, m.chot), ct: ct.k, nhieuCt: ct.nhieu,
      tenCt: x.tenCt.replace(/\s+/g, ' '), nhap: x.nhap || null, duDung: dung ? x.sl / (sl3 / 3) : null, gt3, co, gtChung: x.chung ?? 0,
    });
  }
  return { ma: ra };
};

/** Điều kiện các lần chốt trong 13 tháng (đủ cho cột tháng + mốc đầu năm) — dùng chung cho docGoc và docNhomNhe */
const DK_13_THANG = `t."date" >= (SELECT date_trunc('month', MAX(y."date")) - interval '12 months' FROM ton_kho_vt y)`;

// --- BẢNG GỘP ton_kho_vt_ma (01/12/2026, người dùng duyệt) -------------------------------------------------------------
// 1 dòng = (lần chốt, mã bỏ số 0 đầu) của ton_kho_vt, cộng sẵn ĐÚNG như bước t0 của các câu docGoc (cùng khoá sqlKhoaMa,
// cùng SUM numeric => số y hệt, không lệch thứ tự cộng). ~185 nghìn dòng gốc => docGoc không phải gộp lại mỗi lần dựng.
// DẤU PHIÊN BẢN: dòng table_versions 'ton_kho_vt_ma' mang ĐÚNG last_updated của 'ton_kho_vt' lúc dựng (SQL_DAU_TON_KHO_MA).
//   docGoc chỉ đọc bảng gộp khi 2 giá trị bằng nhau (SQL_KHOP_TON_KHO_MA); nạp ton_kho_vt bằng tool chưa dựng lại bảng gộp
//   => dấu lệch => tự quay về câu cũ trên ton_kho_vt (chậm nhưng đúng). Lỗi khi đọc bảng gộp cũng quay về câu cũ.
// NGUỒN DUY NHẤT của câu dựng: 2 hằng dưới. Bản chép: backend/sql/2026-12-01_ton_kho_vt_ma.sql (nạp lần đầu, test so khớp)
//   và tool 13_MR_TIEN\04_NAP_APP\nap-ton-kho-vat-tu\ton_kho_vt.py + nap-csv-chay-tay\ton_kho_vt.py (dựng lại trong CÙNG
//   giao dịch nạp, sau khi cập nhật table_versions 'ton_kho_vt'). Sửa câu thì sửa ở đây rồi chép sang 3 nơi đó.
export const BANG_GOP_TON = 'ton_kho_vt_ma';
/** Dựng toàn bộ bảng gộp từ ton_kho_vt (chạy sau DELETE FROM ton_kho_vt_ma, trong cùng giao dịch) */
export const SQL_GOP_TON_KHO_MA = `INSERT INTO ton_kho_vt_ma ("date", ma, sl, gt, ten, dvt, co_gt, so_x)
SELECT t."date", NULLIF(ltrim(btrim(t.ma_vat_tu::text), '0'), '') AS ma,
       SUM(COALESCE(t.so_luong, 0)) AS sl, SUM(COALESCE(t.gia_tri, 0)) AS gt,
       MAX(t.ten_vat_tu) AS ten, MAX(btrim(t.dvt)) AS dvt,
       BOOL_OR(COALESCE(t.gia_tri, 0) <> 0) AS co_gt,
       (COUNT(*) FILTER (WHERE UPPER(TRIM(t.cham_luan_chuyen_tren_3_thang)) = 'X'))::int AS so_x
  FROM ton_kho_vt t
 GROUP BY 1, 2`;
/** Ghi dấu: phiên bản bảng gộp = phiên bản ton_kho_vt đang thấy trong giao dịch dựng */
export const SQL_DAU_TON_KHO_MA = `INSERT INTO table_versions (table_name, last_updated)
SELECT 'ton_kho_vt_ma', v.last_updated FROM table_versions v WHERE v.table_name = 'ton_kho_vt'
ON CONFLICT (table_name) DO UPDATE SET last_updated = EXCLUDED.last_updated`;
/** Bảng gộp có và dấu khớp phiên bản ton_kho_vt hiện tại */
export const SQL_KHOP_TON_KHO_MA = `SELECT to_regclass('ton_kho_vt_ma') IS NOT NULL AND EXISTS (
  SELECT 1 FROM table_versions g JOIN table_versions n ON n.last_updated = g.last_updated
   WHERE g.table_name = 'ton_kho_vt_ma' AND n.table_name = 'ton_kho_vt') AS khop`;
const DK_13_THANG_GOP = `t."date" >= (SELECT date_trunc('month', MAX(y."date")) - interval '12 months' FROM ton_kho_vt_ma y)`;
/** Bảng gộp dùng được? Lỗi (bảng / quyền / mạng) => false = đi đường cũ */
const coBangGopTon = async (chay: Chay): Promise<boolean> => {
  try { return ((await chay(SQL_KHOP_TON_KHO_MA, [])).rows as Dong[])[0]?.khop === true; } catch { return false; }
};
/** Dấu lỗi phát ra từ chính câu đọc ton_kho_vt_ma (gắn ở docTon) */
const LOI_BANG_GOP = Symbol('loiBangGop');
/**
 * Chỉ quay về đường cũ khi lỗi do CHÍNH bảng gộp: câu đọc ton_kho_vt_ma lỗi mã SQLSTATE lớp 42 (thiếu bảng / cột 42P01 / 42703,
 * thiếu quyền 42501). Hết giờ (57014), mất kết nối, lỗi câu PR / câu dòng lần chốt mới nhất… thì ném luôn: chạy lại câu cũ
 * (chậm hơn, trần 40 s) sau 1 câu đã hết giờ sẽ vượt trần hàm Vercel 60 s và đè thêm lên DB đang bận.
 */
export const laLoiBangGop = (e: unknown): boolean => {
  if (!e || typeof e !== 'object' || !(e as Record<symbol, unknown>)[LOI_BANG_GOP]) return false;
  const code = (e as { code?: unknown }).code;
  return typeof code === 'string' && code.startsWith('42');
};
/**
 * Trần riêng của câu nặng nhất (quét mọi lần chốt 13 tháng ~185 nghìn dòng + nhóm SAP + xuất ròng): đo 01/12/2026 chạy riêng
 * 3–7 s nhưng lúc DB bận (nhiều trang cùng truy vấn) lên 10–30 s => vượt trần chung 15 s của chayVt, trang nhận 500 và vì lỗi
 * không vào cache nên mỗi lần mở lại tính lại từ đầu. Vẫn dưới trần hàm Vercel 60 s (như các câu 60 s ở congTrinh / botCongDoan).
 */
export const TIMEOUT_GOC_MS = 40_000;
const chayGocNang: Chay = (text, params) => timedQuery(text, params as unknown[] as never[], { timeoutMs: TIMEOUT_GOC_MS, workMemMb: 32 });

/**
 * Đọc bộ gốc: 5 câu SQL, 2 lượt song song (trước: 6 câu, 4 lượt nối đuôi; đo 01/12/2026 trên DB thật từ máy ~6–12 s lúc DB rảnh, 17 s + 500 lúc bận).
 *   1. lần chốt 13 tháng (+ số dòng tiêu hao ngày tương lai)  ┐ song song: câu PR + câu tồn nhóm không cần kết quả câu lần chốt
 *      PR mở theo mã                                          │
 *      tồn nhóm × lần chốt (tự tính nhóm; trước là câu chạy sau cùng, gửi lại ~6 nghìn mã + nhóm) ┘
 *   2. mỗi mã từng có       ┐ song song
 *      dòng lần chốt mới nhất ┘
 * Câu mã GIỮ NGUYÊN văn bản cũ: thử gộp tồn nhóm vào nó (01/12) làm đổi kế hoạch chạy => tổng số thực xuất ròng (sqlXuatRong)
 * cộng khác thứ tự, lệch chữ số cuối, có mã nhảy bậc (coGop = false), thứ tự dòng khác khi coTieuHao = false.
 * chay: chạy câu nhẹ; chayNang: câu mã nặng (mặc định trần 40 s khi chay là chayVt; script / test truyền 1 hàm cho cả hai).
 * 01/12/2026: câu PR chạy cùng câu kiểm dấu bảng gộp (SQL_KHOP_TON_KHO_MA); dấu khớp => câu lần chốt, tồn nhóm, mã đọc
 * ton_kho_vt_ma thay vì gộp lại ~185 nghìn dòng ton_kho_vt (câu dòng lần chốt mới nhất vẫn đọc ton_kho_vt: cần từng dòng).
 * Nhánh gop = false (docTon) giữ NGUYÊN văn bản câu cũ làm đường dự phòng.
 */
export const docGoc = async (
  homNay: string, o: { coTieuHao: boolean; coGop: boolean }, chay: Chay = chayVt, chayNang: Chay = chay === chayVt ? chayGocNang : chay,
): Promise<Goc | null> => {
  // homNay / tháng nối thẳng vào câu lần chốt (1 lượt đi-về, không tham số) nên chỉ nhận ngày hợp lệ
  if (!laNgayHopLe(homNay)) throw new Error('Ngày hôm nay không hợp lệ');
  const doc = async (s: string, p: unknown[], ch: Chay = chay) => (await ch(s, p)).rows as Dong[];
  const thangNay = homNay.slice(0, 7), prTu = `${congThang(thangNay, -3)}-01`;
  // PR mở (trạng thái dòng: không hủy, gồm cả gia công — TT_PR_MO; mọi nhóm SAP) + đã từng mua (có PO hoặc đã nhận), theo mã — không phụ thuộc lần chốt nên chạy ngay
  const pPr = doc(
    `WITH b AS MATERIALIZED (${sqlNguon('$1::date')}),
     c AS (SELECT b.ma, b.tt, b.ngay_pr, GREATEST(COALESCE(b.so_luong_con_lai, 0), 0) * COALESCE(b.don_gia_dc, 0) / 1e6 AS cho,
                  b.tt IN (${DS_SQL(TT_PR_MO)}) AS mo,
                  b.tt <> 'huy' AND (b.so_po IS NOT NULL OR COALESCE(b.so_luong_da_nhan_sap, 0) > 0) AS mua
             FROM b WHERE b.ma IS NOT NULL)
     SELECT c.ma, COALESCE(SUM(c.cho) FILTER (WHERE c.mo), 0)::float8 AS cho,
            COALESCE(SUM(c.cho) FILTER (WHERE c.mo AND c.ngay_pr >= $2::date), 0)::float8 AS moi,
            (COUNT(*) FILTER (WHERE c.mo AND c.ngay_pr >= $2::date))::int AS dong,
            (COUNT(*) FILTER (WHERE c.mo AND c.tt = 'chuaMua' AND c.ngay_pr >= $2::date))::int AS chua,
            BOOL_OR(c.mua) AS mua, to_char(MIN(c.ngay_pr) FILTER (WHERE c.mua), 'YYYY-MM-DD') AS tu
       FROM c GROUP BY c.ma`, [homNay, prTu]);
  pPr.catch(() => {}); // lỗi vẫn ném ở Promise.all dưới; tránh "unhandled rejection" khi câu lần chốt lỗi trước
  // Bảng gộp ton_kho_vt_ma (dấu khớp phiên bản) => 3 câu đọc tồn dùng nó; không thì / lỗi => câu cũ trên ton_kho_vt
  if (await coBangGopTon(chay)) {
    try {
      return await docTon(true);
    } catch (e) {
      if (!laLoiBangGop(e)) throw e; // hết giờ / mất kết nối / lỗi câu khác: không chạy lại câu cũ
      console.error('vat-tu/v4: đọc bảng gộp ton_kho_vt_ma lỗi, quay về ton_kho_vt:', e);
    }
  }
  return docTon(false);

  async function docTon(gop: boolean): Promise<Goc | null> {
  // Câu đọc bảng gộp: gắn dấu vào lỗi để biết lỗi đến từ ton_kho_vt_ma (laLoiBangGop)
  const docG = gop ? async (s: string, p: unknown[], ch: Chay = chay) => {
    try { return await doc(s, p, ch); } catch (e) {
      if (e && typeof e === 'object') (e as Record<symbol, unknown>)[LOI_BANG_GOP] = true;
      throw e;
    }
  } : doc;
  // Giá trị + số mã có giá trị ≠ 0 theo lần chốt × nhóm (mọi mã, đủ như file) — cùng tập lần chốt (DK_13_THANG) và cùng nhóm
  // (sqlNhomTheoMa, trống => '-') như câu mã, nên không cần chờ câu lần chốt
  const pTn = gop ? docG(
    `WITH t0 AS (SELECT t.ma, t."date" AS d, t.gt, t.co_gt FROM ${BANG_GOP_TON} t WHERE ${DK_13_THANG_GOP}),
     l AS (SELECT t0.*, COALESCE(n.nhom, '${KHOA_TRONG}') AS nhom FROM t0 LEFT JOIN (${sqlNhomTheoMa(o.coGop)}) n ON n.ma = t0.ma WHERE t0.ma IS NOT NULL)
     SELECT to_char(l.d, 'YYYY-MM-DD') AS d, l.nhom AS n, SUM(l.gt)::float8 AS gt, (COUNT(*) FILTER (WHERE l.co_gt))::int AS m
       FROM l GROUP BY l.d, l.nhom ORDER BY l.d, l.nhom`, []) : doc(
    `WITH t0 AS (
       SELECT ${K_TON} AS ma, t."date" AS d, SUM(COALESCE(t.gia_tri, 0)) AS gt, BOOL_OR(COALESCE(t.gia_tri, 0) <> 0) AS co_gt
         FROM ton_kho_vt t WHERE ${DK_13_THANG} GROUP BY 1, 2),
     l AS (SELECT t0.*, COALESCE(n.nhom, '${KHOA_TRONG}') AS nhom FROM t0 LEFT JOIN (${sqlNhomTheoMa(o.coGop)}) n ON n.ma = t0.ma WHERE t0.ma IS NOT NULL)
     SELECT to_char(l.d, 'YYYY-MM-DD') AS d, l.nhom AS n, SUM(l.gt)::float8 AS gt, (COUNT(*) FILTER (WHERE l.co_gt))::int AS m
       FROM l GROUP BY l.d, l.nhom ORDER BY l.d, l.nhom`, []);
  pTn.catch(() => {});
  // Các lần chốt trong 13 tháng + số dòng tiêu hao ghi ngày sau hôm nay (trước là câu riêng)
  const tl = o.coTieuHao ? `, (SELECT COUNT(*) FROM ${BANG_TIEU_HAO} WHERE thang >= '${thangNay}' AND ngay > '${homNay}'::date)::int AS tl` : '';
  const rNgay = await docG(gop
    ? `SELECT to_char(t."date", 'YYYY-MM-DD') AS d, SUM(t.so_x)::int AS x${tl}
         FROM ${BANG_GOP_TON} t WHERE ${DK_13_THANG_GOP} GROUP BY t."date" ORDER BY t."date"`
    : `SELECT to_char(t."date", 'YYYY-MM-DD') AS d, (COUNT(*) FILTER (WHERE ${CHAM}))::int AS x${tl}
       FROM ton_kho_vt t WHERE ${DK_13_THANG} GROUP BY t."date" ORDER BY t."date"`, []);
  if (!rNgay.length) { await Promise.all([pPr.catch(() => {}), pTn.catch(() => {})]); return null; }
  const ngay = rNgay.map(r => String(r.d)), chot = ngay[ngay.length - 1], moc = mocKy(ngay);

  const [rLs, rNay, rPr, rTn] = await Promise.all([
    // Mỗi mã từng có: nhóm SAP, xuất ròng 3 / 12 tháng, tồn ở 3 mốc, số lần chốt + SL có đều không (văn bản câu như cũ, xem trên)
    docG(
      `WITH t0 AS (${gop
        ? `SELECT t.ma, t."date" AS d, t.sl, t.gt, t.ten, t.dvt FROM ${BANG_GOP_TON} t WHERE t."date" = ANY($1::date[])`
        : `
         SELECT ${K_TON} AS ma, t."date" AS d, SUM(COALESCE(t.so_luong, 0)) AS sl, SUM(COALESCE(t.gia_tri, 0)) AS gt, MAX(t.ten_vat_tu) AS ten, MAX(btrim(t.dvt)) AS dvt
           FROM ton_kho_vt t WHERE t."date" = ANY($1::date[]) GROUP BY 1, 2`}),
       g AS (
         SELECT ma, COUNT(*)::int AS n, MIN(sl) = MAX(sl) AS deu, MAX(ten) AS ten, MAX(dvt) AS dvt,
                ${[2, 3, 4].map((p, i) => `(SUM(sl) FILTER (WHERE d = $${p}::date))::float8 AS sl${i}, (SUM(gt) FILTER (WHERE d = $${p}::date))::float8 AS gt${i}`).join(', ')}
           FROM t0 WHERE ma IS NOT NULL GROUP BY ma)
       SELECT g.*, COALESCE(n.nhom, '${KHOA_TRONG}') AS nhom, ${o.coTieuHao ? 'x.sl3, x.sl12, x.gt3' : '0 AS sl3, 0 AS sl12, 0 AS gt3'}
         FROM g LEFT JOIN (${sqlNhomTheoMa(o.coGop)}) n ON n.ma = g.ma${o.coTieuHao ? ` LEFT JOIN (${sqlXuatRong(chot, o.coGop)}) x ON x.ma = g.ma` : ''}`,
      [ngay, moc.tuan, moc.thang, moc.nam], chayNang),
    // Dòng của lần chốt mới nhất (mã CT trống thì lấy ở ban_vt_ton)
    doc(
      `WITH v AS (SELECT DISTINCT ON (1) ${sqlKhoaMa('b.ma_vat_tu')} AS ma, NULLIF(btrim(b.ma_cong_trinh), '') AS ct
                    FROM ban_vt_ton b ORDER BY 1, b.gia_tri DESC NULLS LAST)
       SELECT ${K_TON} AS ma, t.ten_vat_tu AS ten, btrim(t.dvt) AS dvt, btrim(t.nhom_vat_tu) AS kho, COALESCE(t.so_luong, 0)::float8 AS sl, COALESCE(t.gia_tri, 0)::float8 AS gt,
              COALESCE(${CHAM}, FALSE) AS x, to_char(t.ngay_nhap_kho_gan_nhat, 'YYYY-MM-DD') AS nhap, t.ma_cong_trinh AS ma_ct, v.ct AS ma_ct_2, t.ten_cong_trinh AS ten_ct
         FROM ton_kho_vt t LEFT JOIN v ON v.ma = ${K_TON} WHERE t."date" = $1::date AND ${K_TON} IS NOT NULL`, [chot]),
    pPr,
    pTn,
  ]);

  const nhomCua = new Map(rLs.map(r => [String(r.ma), String(r.nhom)]));
  const { tonNgay, demNgay } = tonNhomTheoChot(ngay, rTn);
  return {
    ...ghepGoc({ chot, soChot: ngay.length }, rNay, rLs, rPr),
    chot, ngay, moc, prTu, nhomCua, tonNgay, demNgay, coTieuHao: o.coTieuHao, thTuongLai: so(rNgay[0]?.tl),
    muaTu: rPr.reduce<string | null>((m, r) => (r.tu && (!m || String(r.tu) < m) ? String(r.tu) : m), null),
    khongCo: rNgay.filter(r => !so(r.x)).map(r => String(r.d)),
  };
  }
};

/** Dòng câu tồn nhóm ({d: lần chốt, n: nhóm, gt: giá trị, m: số mã có giá trị ≠ 0}) => tonNgay (số THÔ — làm tròn ở tonTheoChot) / demNgay theo thứ tự ngay (thuần) */
export const tonNhomTheoChot = (ngay: string[], rTn: Dong[]): Pick<Goc, 'tonNgay' | 'demNgay'> => {
  const iNgay = new Map(ngay.map((d, i) => [d, i]));
  const tonNgay: Record<string, number[]> = {}, demNgay: Record<string, number[]> = {};
  for (const r of rTn) {
    const n = String(r.n), i = iNgay.get(String(r.d)) ?? 0;
    (tonNgay[n] ??= ngay.map(() => 0))[i] = so(r.gt);
    (demNgay[n] ??= ngay.map(() => 0))[i] = so(r.m);
  }
  return { tonNgay, demNgay };
};

/**
 * Phần v4/bien-dong cần (lần chốt + nhóm SAP từng mã) khi máy chủ chưa có bộ gốc: 2 câu nhẹ song song thay vì dựng cả bộ gốc
 * (~6 câu, có câu 3–30 s). Cùng tập mã (mọi mã có ở các lần chốt 13 tháng) và cùng nhóm (sqlNhomTheoMa, trống => '-') như bộ gốc.
 */
export const docNhomNhe = async (coGop: boolean, chay: Chay = chayVt): Promise<NhomTonKho | null> => {
  const [rNgay, rNhom] = await Promise.all([
    chay(`SELECT DISTINCT to_char(t."date", 'YYYY-MM-DD') AS d FROM ton_kho_vt t WHERE ${DK_13_THANG} ORDER BY 1`, []),
    chay(`SELECT m.ma, COALESCE(n.nhom, '${KHOA_TRONG}') AS nhom
            FROM (SELECT DISTINCT ${K_TON} AS ma FROM ton_kho_vt t WHERE ${DK_13_THANG}) m
            LEFT JOIN (${sqlNhomTheoMa(coGop)}) n ON n.ma = m.ma WHERE m.ma IS NOT NULL`, []),
  ]);
  if (!rNgay.rows.length) return null;
  return {
    ngay: (rNgay.rows as Dong[]).map(r => String(r.d)),
    nhom: Object.fromEntries((rNhom.rows as Dong[]).map(r => [String(r.ma), String(r.nhom)])),
  };
};

// --- ROUTE ----------------------------------------------------------------------------------------------------------
const cacheGoc = createCache<Goc | null>(1);
const cacheTq = createCache<SoTongQuan>(2);
const cacheMa = createCache<SoDsMa>(2);
const cacheNhom = createCache<NhomTonKho | null>(1);
/** Bản lưu chung trong DB (api_result_cache) cho máy chủ vừa mở, khoá mang quyền giá; đổi số khi đổi dạng / công thức kết quả */
const khoaChung = (ten: string, coGia: boolean) => `vat-tu/v4/${ten}/9:${coGia ? 'gia' : 'ma'}`; // 9 = 02/12/2026 PR mở: SL sấy gỗ dm³ quy đổi; 8 = 02/12/2026 PR mở gồm PR gia công; 7 = 02/12/2026 tổng tồn cộng thô rồi làm tròn; 6 = 02/12/2026 bỏ ẩn 806 / 4xx / mã 800 + khối anDi; 5 = 30/11/2026 bỏ tn / prCham / th3E; 4 = luật giấu kho chỉ đếm mã giá trị ≠ 0; 3 = 27/11/2026 chiều: luật giấu nhóm theo từng lần chốt, thứ tự kho (2: tuổi 5 bậc, kho, ht)
const khoaPb = (c: NguCanhVt) => `${c.pb.khoa}|${c.homNay}`; // trạng thái PR + mốc PR phụ thuộc ngày
/** Bộ gốc dựng gần nhất của máy chủ này kèm khoá phiên bản — v4/bien-dong lấy lần chốt + nhóm từ đây khi còn đúng phiên bản */
let gocGan: { khoa: string; g: Goc | null } | null = null;
const layGoc = (c: NguCanhVt) => cachedByVersions(cacheGoc, 'goc', [], async () => {
  const g = await docGoc(c.homNay, c.pb);
  gocGan = { khoa: khoaPb(c), g };
  return g;
}, khoaPb(c), '', false);
/** Lần chốt + nhóm SAP từng mã: phần v4/bien-dong cần, nhỏ hơn bộ gốc nên máy chủ vừa mở đọc bản lưu chung */
interface NhomTonKho { ngay: string[]; nhom: Record<string, string> }
const layNhom = (c: NguCanhVt) => cachedByVersions(cacheNhom, 'nhom', [], async (): Promise<NhomTonKho | null> => {
  // Máy chủ đã có bộ gốc đúng phiên bản (vừa mở trang) => dùng luôn; chưa có thì 2 câu nhẹ, KHÔNG dựng cả bộ gốc (trước: 6–12 s)
  if (gocGan?.khoa === khoaPb(c)) { const g = gocGan.g; return g && { ngay: g.ngay, nhom: Object.fromEntries(g.nhomCua) }; }
  return docNhomNhe(c.pb.coGop);
}, khoaPb(c), 'vat-tu/v4/nhom/1', false);
const kem = <T extends object>(c: NguCanhVt, kq: T) => ({ capNhat: c.pb.capNhat.ton_kho_vt, homNay: c.homNay, ...kq });
/** Chưa có dữ liệu tồn */
const gocRong = (c: NguCanhVt): Goc => ({
  chot: '', ngay: [], moc: { tuan: '', thang: '', nam: '' }, prTu: '', muaTu: null, thTuongLai: 0, khongCo: [], coTieuHao: c.pb.coTieuHao,
  ma: [], nhomCua: new Map(), tonNgay: {}, demNgay: {},
});

dangKyVt('v4/tong-quan', [4], async c => kem(c, await cachedByVersions(cacheTq, `tq|${c.coGia ? 1 : 0}`, [],
  async () => { const g = await layGoc(c); return g ? dungTongQuan(g, c.coGia) : { ...dungTongQuan(gocRong(c), c.coGia), chot: null, moc: null }; },
  khoaPb(c), khoaChung('tq', c.coGia), false)));

dangKyVt('v4/ma', [4], async c => kem(c, await cachedByVersions(cacheMa, `ma|${c.coGia ? 1 : 0}`, [],
  async () => { const g = await layGoc(c); return g ? dungDsMa(g, c.coGia) : { ...dungDsMa(gocRong(c), c.coGia), chot: null }; },
  khoaPb(c), khoaChung('ds-ma', c.coGia), false)));

export interface DongBienDong {
  ma: string; ten: string; nhom: string; dvt: string; sl: number | null; slTruoc: number | null; gt: number | null; gtTruoc: number | null; loai: LoaiBd; ct: string;
}
export interface BienDong { ngay: string; truoc: string; dong: DongBienDong[] }
const cacheBd = createCache<BienDong>(4);
/** Khoá bộ nhớ biến động: đổi khi đổi công thức (2 = 02/12/2026 không còn bỏ mã ẩn) */
const PB_BD = 2;
/** Bỏ tiền của danh sách biến động (không quyền giá), xếp theo mã để thứ tự không lộ giá trị */
export const boGiaBienDong = (b: BienDong): BienDong => ({
  ...b, dong: b.dong.map(d => ({ ...d, gt: null, gtTruoc: null })).sort((x, y) => (x.ma < y.ma ? -1 : 1)),
});

dangKyVt('v4/bien-dong', [4], async c => {
  const { ngay, truoc } = c.query;
  if (!laNgayHopLe(ngay) || !laNgayHopLe(truoc) || truoc >= ngay) throw new LoiThamSo('Lần chốt không hợp lệ');
  const g = await layNhom(c);
  if (!g || !g.ngay.includes(ngay) || !g.ngay.includes(truoc)) throw new LoiThamSo('Không có lần chốt tồn này');
  const kq = await cachedByVersions(cacheBd, `${PB_BD}|${ngay}|${truoc}`, [], async () => {
    const chiTiet = await tinhChiTiet(ngay, '', true, truoc);
    const dong: DongBienDong[] = [];
    for (const d of chiTiet.dong) {
      const ma = d.ma.trim().replace(/^0+/, ''), nhom = g.nhom[ma] ?? KHOA_TRONG, loai = loaiBienDong(d.giaTriTruoc, d.giaTri);
      if (!ma || !loai) continue;
      dong.push({
        ma, ten: d.ten ?? '', nhom, dvt: d.dvt ?? '', sl: d.soLuong, slTruoc: d.soLuongTruoc, gt: d.giaTri, gtTruoc: d.giaTriTruoc, loai,
        ct: (d.congTrinh ?? '').replace(/\s+/g, ' '),
      });
    }
    return { ngay, truoc, dong };
  }, khoaPb(c), '', false);
  return kem(c, { coGia: c.coGia, ...(c.coGia ? kq : boGiaBienDong(kq)) });
});
