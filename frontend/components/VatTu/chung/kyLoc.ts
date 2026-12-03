// Bộ lọc KỲ thời gian dùng chung cho Đặt – Mua (view 2) và Tiêu hao (view 3) — 01/12/2026, người dùng: "thêm lọc theo ngày, tháng, quý, năm".
// Chốt: số trong kỳ, so với KỲ LIỀN TRƯỚC cùng độ dài; dự báo vẫn dùng đủ lịch sử; không chọn kỳ = cách tính cũ (12 tháng đủ).
// Khoá URL kt (giữ khi đi giữa view 2 ↔ 3, xem locKhiDi):
//   'd:2026-11-03~2026-11-20'  ngày (từ – đến)      'm:2026-10'  tháng      'q:2026-3'  quý      'y:2026'  năm
// Kỳ chưa hết (đến sau ngày có dữ liệu) => cắt tới ngày có dữ liệu; kỳ trước lấy CÙNG SỐ NGÀY tính từ đầu kỳ trước (so cùng kỳ,
// vd năm 2026 tới 30/11 so 01/01–30/11/2025; tháng 11 tới 18/11 so 01–18/10). Hàm thuần — test kyLoc.test.ts.

export type KieuKy = 'd' | 'm' | 'q' | 'y';
export const TEN_KIEU_KY: Record<KieuKy, string> = { d: 'Ngày', m: 'Tháng', q: 'Quý', y: 'Năm' };

export interface KyLoc {
  kieu: KieuKy;
  /** khoá URL đã chuẩn hoá */
  kt: string;
  /** đoạn đầy đủ của kỳ (YYYY-MM-DD, gồm 2 đầu) */
  dau: string; cuoi: string;
  /** đoạn tính số thật: [tu, den] = kỳ cắt tới ngày có dữ liệu */
  tu: string; den: string;
  /** kỳ liền trước cùng số ngày với [tu, den] */
  truocTu: string; truocDen: string;
  /** kỳ chưa hết (den < cuoi) */
  chuaHet: boolean;
  /** 'T10/2026', 'Q3/2026', 'Năm 2026', '03/11–20/11/2026' */
  nhan: string;
  /** nhãn kỳ trước: 'T9/2026', 'Q2/2026', 'Năm 2025', '…' (kỳ dở thì kèm 'cùng kỳ') */
  nhanTruoc: string;
}

const LA_NGAY = /^\d{4}-\d{2}-\d{2}$/;
const p2 = (n: number) => String(n).padStart(2, '0');
const ngay = (y: number, m: number, d: number) => `${y}-${p2(m)}-${p2(d)}`;
/** Ngày cuối tháng (m 1–12) */
const cuoiThang = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const sangUtc = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
const tuUtc = (t: number) => new Date(t).toISOString().slice(0, 10);
/** Cộng n ngày */
export const congNgay = (s: string, n: number): string => tuUtc(sangUtc(s) + n * 86400000);
/** Số ngày từ a tới b, gồm 2 đầu */
export const soNgay = (a: string, b: string): number => Math.round((sangUtc(b) - sangUtc(a)) / 86400000) + 1;
const ngayNgan = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}`;
const ngayDu = (s: string) => `${ngayNgan(s)}/${s.slice(0, 4)}`;
const hopLeNgay = (s: string) => LA_NGAY.test(s) && tuUtc(sangUtc(s)) === s;

/** Đoạn đầy đủ của 1 kỳ theo khoá; null = khoá hỏng */
const doan = (kt: string): { kieu: KieuKy; dau: string; cuoi: string; kt: string } | null => {
  const m = /^([dmqy]):(.+)$/.exec(kt.trim());
  if (!m) return null;
  const kieu = m[1] as KieuKy, v = m[2];
  if (kieu === 'd') {
    const [a = '', b = ''] = v.split('~');
    if (!hopLeNgay(a) || !hopLeNgay(b)) return null;
    const [dau, cuoi] = a <= b ? [a, b] : [b, a];
    return { kieu, dau, cuoi, kt: `d:${dau}~${cuoi}` };
  }
  if (kieu === 'm') {
    const x = /^(\d{4})-(\d{2})$/.exec(v);
    if (!x || +x[2] < 1 || +x[2] > 12) return null;
    const y = +x[1], t = +x[2];
    return { kieu, dau: ngay(y, t, 1), cuoi: ngay(y, t, cuoiThang(y, t)), kt: `m:${x[1]}-${x[2]}` };
  }
  if (kieu === 'q') {
    const x = /^(\d{4})-([1-4])$/.exec(v);
    if (!x) return null;
    const y = +x[1], q = +x[2];
    return { kieu, dau: ngay(y, q * 3 - 2, 1), cuoi: ngay(y, q * 3, cuoiThang(y, q * 3)), kt: `q:${y}-${q}` };
  }
  const x = /^(\d{4})$/.exec(v);
  return x ? { kieu, dau: `${x[1]}-01-01`, cuoi: `${x[1]}-12-31`, kt: `y:${x[1]}` } : null;
};

/** Đầu kỳ liền trước (cùng kiểu); ngày: lùi đúng số ngày của kỳ */
const dauTruoc = (kieu: KieuKy, dau: string, cuoi: string): string => {
  const y = +dau.slice(0, 4), m = +dau.slice(5, 7);
  if (kieu === 'y') return `${y - 1}-01-01`;
  if (kieu === 'q') return m <= 3 ? `${y - 1}-10-01` : ngay(y, m - 3, 1);
  if (kieu === 'm') return m === 1 ? `${y - 1}-12-01` : ngay(y, m - 1, 1);
  return congNgay(dau, -soNgay(dau, cuoi));
};

const nhanKy = (kieu: KieuKy, dau: string, cuoi: string): string => {
  const y = dau.slice(0, 4), m = +dau.slice(5, 7);
  if (kieu === 'y') return `Năm ${y}`;
  if (kieu === 'q') return `Q${Math.ceil(m / 3)}/${y}`;
  if (kieu === 'm') return `T${m}/${y}`;
  return dau.slice(0, 4) === cuoi.slice(0, 4) ? `${ngayNgan(dau)}–${ngayDu(cuoi)}` : `${ngayDu(dau)}–${ngayDu(cuoi)}`;
};

/**
 * Đọc khoá kt. denDuLieu = ngày cuối có dữ liệu (YYYY-MM-DD) để cắt kỳ dở; null/thiếu = không cắt.
 * null = không lọc kỳ (khoá trống / hỏng / kỳ nằm hẳn sau ngày có dữ liệu).
 */
export const docKyLoc = (kt: string | undefined | null, denDuLieu?: string | null): KyLoc | null => {
  if (!kt) return null;
  const d = doan(kt);
  if (!d) return null;
  const tran = denDuLieu && hopLeNgay(denDuLieu) ? denDuLieu : null;
  if (tran && d.dau > tran) return null;
  const den = tran && d.cuoi > tran ? tran : d.cuoi, tu = d.dau;
  const chuaHet = den < d.cuoi;
  const truocTu = dauTruoc(d.kieu, d.dau, d.cuoi);
  const truocDen = d.kieu === 'd' ? congNgay(tu, -1) : (() => {
    // cùng số ngày từ đầu kỳ trước, không vượt cuối kỳ trước
    const cuoiTruoc = congNgay(d.dau, -1), c = congNgay(truocTu, soNgay(tu, den) - 1);
    return chuaHet ? (c < cuoiTruoc ? c : cuoiTruoc) : cuoiTruoc;
  })();
  const nhan = nhanKy(d.kieu, d.dau, d.cuoi) + (chuaHet ? ` (tới ${ngayNgan(den)})` : '');
  const nhanTruoc = d.kieu === 'd' ? nhanKy('d', truocTu, truocDen)
    : nhanKy(d.kieu, truocTu, congNgay(d.dau, -1)) + (chuaHet ? ` cùng kỳ (tới ${ngayNgan(truocDen)})` : '');
  return { kieu: d.kieu, kt: d.kt, dau: d.dau, cuoi: d.cuoi, tu, den, truocTu, truocDen, chuaHet, nhan, nhanTruoc };
};

/** Khoá kt từ lựa chọn; giá trị hỏng => null */
export const ghiKyLoc = (kieu: KieuKy, v: string): string | null => doan(`${kieu}:${v}`)?.kt ?? null;

/** Kỳ mặc định khi đổi kiểu (theo ngày có dữ liệu): tháng / quý / năm đang chạy; ngày = 30 ngày gần nhất */
export const kyMacDinh = (kieu: KieuKy, denDuLieu: string): string => {
  const y = +denDuLieu.slice(0, 4), m = +denDuLieu.slice(5, 7);
  if (kieu === 'y') return `y:${y}`;
  if (kieu === 'q') return `q:${y}-${Math.ceil(m / 3)}`;
  if (kieu === 'm') return `m:${y}-${p2(m)}`;
  return `d:${congNgay(denDuLieu, -29)}~${denDuLieu}`;
};

/** Các tháng 'YYYY-MM' chạm đoạn [tu, den] */
export const thangCuaDoan = (tu: string, den: string): string[] => {
  const ra: string[] = [];
  let y = +tu.slice(0, 4), m = +tu.slice(5, 7);
  const yd = +den.slice(0, 4), md = +den.slice(5, 7);
  while (y < yd || (y === yd && m <= md)) { ra.push(`${y}-${p2(m)}`); m += 1; if (m > 12) { m = 1; y += 1; } }
  return ra;
};
/** Đoạn [tu, den] trùng trọn tháng (đầu tháng → cuối tháng) — dùng được bảng gộp theo tháng */
export const tronThang = (tu: string, den: string): boolean =>
  tu.slice(8) === '01' && den === ngay(+den.slice(0, 4), +den.slice(5, 7), cuoiThang(+den.slice(0, 4), +den.slice(5, 7)));

/** Tham số API: '&kyTu=…&kyDen=…&truocTu=…&truocDen=…' ('' = không lọc kỳ) */
export const thamSoKy = (k: KyLoc | null): string =>
  k ? `kyTu=${k.tu}&kyDen=${k.den}&truocTu=${k.truocTu}&truocDen=${k.truocDen}` : '';
