// ============================================================================
// HÀM THUẦN các khối phân tích của Tiêu hao (thiết kế lại 30/11/2026, người dùng chốt) — test: phanTich.test.ts
//   Xu hướng so MỨC TĂNG CHUNG (nửa sau / nửa đầu 12 tháng đủ) · hao hụt theo nhóm / mã (cờ hạch toán > 50%) ·
//   loại sản phẩm · dự báo TB 3 tháng đủ gần nhất, dải ±25%, sai số thử lại cuộn.
// Số đo: có quyền giá = triệu đồng; không = số dòng chứng từ (máy chủ không trả tiền).
// Bộ lọc kỳ (01/12/2026): mã dạng KỲ có x[4] = [tiêu hao kỳ trước, tiêu hao kỳ] (2 phần tử) — các hàm mã dưới đây hiểu cả 2 dạng.
// ============================================================================
import type { LoaiSP, MaPT, NhomTH, PhanTichTH, TongQuanTH } from '../../../services/vtTieuHaoApi';
import { pt, so } from '../../../utils/vatTuFormat';
import { nhanNhomSP } from '../../../utils/nhanHienThi';
import { khuc, phanTramHH, tong } from './xuLy';

/** Mã đủ dữ liệu / xét hao hụt — khớp backend (laMaDu, laMaHh) */
export const SO_THANG_CO_XUAT = 9;
export const SO_THANG_Z14 = 3;
export const PT_HH_NGHI = 50;
/** Mã 'theo dự án': hơn ngần này SL 12 tháng xuất vào 1 công trình */
export const TY_PHAN_DU_AN = 0.8;
/** Nhóm / mã tăng nhanh hơn (chậm hơn) mức chung khi chênh ≥ ngần này điểm % */
export const CHENH_DANG_KE = 20;
/** Dải dự báo ±25% (người dùng chốt 30/11) */
export const DAI_DU_BAO = 0.25;
/** Số lần cắt khi thử lại dự báo */
export const SO_LAN_THU = 7;

/** Chỉ số 12 tháng đủ trong d.thang: [i0, n) — n = tháng đang chạy */
export const cua12 = (thang: string[]): { i0: number; n: number; t12: string[] } => {
  const n = thang.length - 1, i0 = Math.max(0, n - 12);
  return { i0, n, t12: thang.slice(i0, n) };
};
/** % nửa sau so nửa đầu của dãy 12 tháng (nửa đầu ≤ 0 => null) */
export const mucTang = (v12: number[]): number | null => {
  const a = khuc(v12, 0, 6), b = khuc(v12, 6, 12);
  return a > 0 ? (b / a - 1) * 100 : null;
};
/** Mặt bằng mỗi tháng 2 nửa năm */
export const matBang = (v12: number[]): { a: number; b: number } => ({ a: khuc(v12, 0, 6) / 6, b: khuc(v12, 6, 12) / 6 });
/** Tên nhóm không mã: '102' => 'Tấm/Ván…' (không có tên => mã) */
export const tenGon = (d: Pick<TongQuanTH, 'n'>, m: string): string => (d.n[m]?.ten && d.n[m].ten !== '(không có tên)' ? d.n[m].ten : m);
/** Tên loại sản phẩm bỏ số thứ tự: '08. TƯỜNG' => 'TƯỜNG'; '-' => 'Chưa xác định' */
/** Tên loại SP hiển thị kèm mã nhóm (người dùng chốt 03/12/2026): '08. TƯỜNG' => 'G08. TƯỜNG' */
export const tenLoai = (k: string): string => (k === '-' ? 'Chưa xác định' : nhanNhomSP(k));
const hoa = (s: string) => s.charAt(0).toUpperCase() + s.slice(1).toLowerCase();
/** Chữ thường đầu câu cho tên loại viết hoa toàn bộ: '06. TỦ ÁO' => 'G06. Tủ áo' */
export const tenLoaiCau = (k: string): string => {
  if (k === '-') return 'Chưa xác định';
  const m = /^(G\d{2}\.\s*)(.*)$/.exec(tenLoai(k));
  return m ? m[1] + hoa(m[2]) : hoa(tenLoai(k));
};
/** Dấu ± của %: '+55%' / '−23%' */
export const ptDau = (v: number | null | undefined, le = 0): string =>
  v === null || v === undefined || !Number.isFinite(v) ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${pt(Math.abs(v), le)}`;
/** Chênh điểm %: '+96 điểm' */
export const diemDau = (v: number | null | undefined): string =>
  v === null || v === undefined || !Number.isFinite(v) ? '—' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${so(Math.abs(v))} điểm`;

// ---------------------------------------------------------------------------
// XU HƯỚNG THEO NHÓM
// ---------------------------------------------------------------------------
export interface NhomXH { m: string; ten: string; t12: number; h1: number; h2: number; p: number | null; chenh: number | null }
/**
 * Nhóm có tiêu hao 12 tháng ≥ ngưỡng (mặc định 0,15% tổng — nhóm nhỏ % rất lớn, vd ×27 với 0,1 tỷ, không lên đầu thanh).
 * Xếp theo chênh so mức chung giảm dần.
 */
export const nhomXuHuong = (d: Pick<TongQuanTH, 'n' | 'thang'>, chung: number | null, nhom: string[] = [], tyLeNguong = 0.0015): NhomXH[] => {
  const { i0, n } = cua12(d.thang);
  const ds = Object.entries(d.n).filter(([m]) => !nhom.length || nhom.includes(m)).map(([m, x]) => {
    const v = x.th.slice(i0, n), p = mucTang(v);
    return { m, ten: tenGon(d, m), t12: tong(v), h1: khuc(v, 0, 6), h2: khuc(v, 6, 12), p, chenh: p === null || chung === null ? null : p - chung };
  });
  const T = tong(Object.values(d.n).map(x => khuc(x.th, i0, n)));
  return ds.filter(x => x.t12 > 0 && x.t12 >= T * tyLeNguong && x.p !== null)
    .sort((a, b) => (b.chenh ?? 0) - (a.chenh ?? 0) || b.t12 - a.t12);
};
/** 'Da (+275%) và Vải (+151%) tăng nhanh hơn hẳn mức chung +55%; Kính (−68%), Mây tre (−23%) giảm' */
export const tieuDeXuHuong = (ds: NhomXH[], chung: number | null): string => {
  if (!ds.length || chung === null) return 'Chưa đủ số để so xu hướng theo nhóm';
  const nhanh = ds.filter(x => (x.chenh ?? 0) >= CHENH_DANG_KE).slice(0, 2);
  const giam = ds.filter(x => (x.p ?? 0) < 0).sort((a, b) => (a.p ?? 0) - (b.p ?? 0)).slice(0, 2);
  const c = ptDau(chung);
  const a = nhanh.length
    ? `${nhanh.map(x => `${x.ten} (${ptDau(x.p)})`).join(' và ')} tăng nhanh hơn hẳn mức chung ${c}`
    : `Không nhóm nào tăng nhanh hơn hẳn mức chung ${c}`;
  return giam.length ? `${a}; ${giam.map(x => `${x.ten} (${ptDau(x.p)})`).join(', ')} giảm` : a;
};

// ---------------------------------------------------------------------------
// XU HƯỚNG THEO MÃ (đủ dữ liệu) — so SL theo ĐVT riêng của mã
// ---------------------------------------------------------------------------
/** Mã dạng KỲ (bộ lọc kỳ 01/12/2026): x[4] = [tiêu hao kỳ trước, tiêu hao kỳ] — đủ dữ liệu = có xuất ở cả 2 đoạn, mỗi đoạn ≥ 5% ngưỡng */
export const laKyMa = (x: MaPT): boolean => x[4].length === 2;
/** Khớp backend TY_DOAN_MA_DU */
export const TY_DOAN_MA_DU = 0.05;
export const laMaDu = (x: MaPT, nguong: number): boolean => (laKyMa(x)
  ? x[4][0] > 0 && Math.min(x[4][0], x[4][1]) >= nguong * TY_DOAN_MA_DU
  : x[4].filter(v => v > 0).length >= SO_THANG_CO_XUAT) && tong(x[4]) >= nguong;
/** Ngưỡng nhỏ của mã khi lọc 1 nhóm (máy chủ cũ chưa gửi nguongNhom => nguong ÷ 10) */
export const nguongNho = (p: Pick<PhanTichTH, 'nguong' | 'nguongNhom'>): number => p.nguongNhom ?? p.nguong / 10;
/**
 * nhanh / cham: so % đổi SL với mức chung (± CHENH_DANG_KE điểm); moi: SL nửa đầu = 0, chỉ xuất ở nửa sau (mã mới / theo dự án);
 * het: nửa sau = 0 (ngừng xuất); null = đổi sát mức chung
 */
export type LoaiXH = 'nhanh' | 'cham' | 'moi' | 'het';
export const LOAI_XH: LoaiXH[] = ['nhanh', 'cham', 'moi', 'het'];
export interface MaXH {
  x: MaPT; t12: number; pSl: number | null; chenh: number | null; duAn: boolean;
  /** Tiêu hao nửa đầu / nửa sau (số đo: triệu hoặc số dòng) */
  d1: number; d2: number;
  loai: LoaiXH | null;
}
export interface KqXH {
  /** true = đang lọc ĐÚNG 1 nhóm: xét mọi mã lớn của nhóm (không cần xuất đều tháng) */
  noi: boolean;
  /** Ngưỡng tiêu hao 12 tháng của mã được xét */
  nguongXet: number;
  /** Máy chủ bản cũ (chưa gửi nguongNhom / mã lớn mỗi nhóm) */
  banCu: boolean;
  /** Mã đủ dữ liệu (luật cũ, toàn nhà máy) */
  du: MaXH[];
  /** Mọi mã được xét (noi: mã của nhóm từ nguongXet; không: du + mã mới / ngừng xuất từ ngưỡng lớn) */
  xet: MaXH[];
  nhanh: MaXH[]; cham: MaXH[]; moi: MaXH[]; het: MaXH[];
}
const dungMaXH = (x: MaPT, chung: number | null): MaXH => {
  const pSl = x[8] > 0 ? (x[9] / x[8] - 1) * 100 : null, chenh = pSl === null || chung === null ? null : pSl - chung;
  const loai: LoaiXH | null = x[8] <= 0 ? (x[9] > 0 ? 'moi' : null) : x[9] <= 0 ? 'het'
    : chenh === null ? null : chenh >= CHENH_DANG_KE ? 'nhanh' : chenh <= -CHENH_DANG_KE ? 'cham' : null;
  // 2 nửa của x[4]: 12 tháng => 6 + 6; mã dạng kỳ => [kỳ trước] + [kỳ]
  const h = Math.floor(x[4].length / 2);
  return { x, t12: tong(x[4]), pSl, chenh, duAn: (x[11] ?? 0) > TY_PHAN_DU_AN, d1: khuc(x[4], 0, h), d2: khuc(x[4], h, 2 * h), loai };
};
/**
 * Không lọc nhóm (hoặc lọc nhiều nhóm): luật cũ — mã đủ dữ liệu (≥ 9/12 tháng, ≥ ngưỡng) tách nhanh / chậm; thêm mã mới / ngừng xuất
 * từ ngưỡng lớn. Lọc ĐÚNG 1 nhóm: nới — mọi mã của nhóm có trong payload từ ngưỡng nhỏ, kể cả mã không xuất đều tháng.
 */
export const maXuHuong = (p: Pick<PhanTichTH, 'ma' | 'nguong' | 'nguongNhom'>, chung: number | null, nhom: string[] = []): KqXH => {
  const noi = nhom.length === 1, nguongXet = noi ? nguongNho(p) : p.nguong;
  const trong = p.ma.filter(x => !nhom.length || nhom.includes(x[2]));
  const du = trong.filter(x => laMaDu(x, p.nguong)).map(x => dungMaXH(x, chung));
  const xet = noi
    ? trong.filter(x => tong(x[4]) >= nguongXet).map(x => dungMaXH(x, chung))
    : [...du, ...trong.filter(x => !laMaDu(x, p.nguong) && tong(x[4]) >= nguongXet).map(x => dungMaXH(x, chung)).filter(m => m.loai === 'moi' || m.loai === 'het')];
  const theo = (l: LoaiXH) => xet.filter(m => m.loai === l);
  return {
    noi, nguongXet, banCu: p.nguongNhom === undefined, du, xet,
    nhanh: theo('nhanh').sort((a, b) => (b.chenh ?? 0) - (a.chenh ?? 0)),
    cham: theo('cham').sort((a, b) => (a.pSl ?? 0) - (b.pSl ?? 0)),
    moi: theo('moi').sort((a, b) => b.d2 - a.d2),
    het: theo('het').sort((a, b) => b.d1 - a.d1),
  };
};
/** Số mã + phần đổi (nửa sau − nửa đầu) của mỗi loại */
export type DongGop = Record<LoaiXH, { n: number; doi: number }> & {
  /** Đổi của cả nhóm / phạm vi (nửa sau − nửa đầu) */
  tang: number;
  /** Phần đổi của mã ngoài danh sách xét (mã nhỏ) + mã đổi sát mức chung */
  khac: number;
};
/** Đóng góp vào mức đổi của nhóm: mã mới vs mã cũ (nhanh / chậm) vs ngừng xuất. h1 / h2 = tiêu hao 2 nửa của cả nhóm */
export const dongGop = (kq: Pick<KqXH, 'xet'>, h1: number, h2: number): DongGop => {
  const o = { tang: h2 - h1, khac: 0 } as DongGop;
  for (const l of LOAI_XH) o[l] = { n: 0, doi: 0 };
  let daTinh = 0;
  for (const m of kq.xet) {
    if (!m.loai) continue;
    o[m.loai].n += 1;
    o[m.loai].doi += m.d2 - m.d1;
    daTinh += m.d2 - m.d1;
  }
  o.khac = o.tang - daTinh;
  return o;
};
/** Tab mặc định = loại có nhiều phần đổi nhất (trị tuyệt đối); không loại nào có mã => 'nhanh' */
export const tabMacDinh = (kq: KqXH): LoaiXH => {
  let tot: LoaiXH = 'nhanh', max = -1;
  for (const l of LOAI_XH) {
    const ds = kq[l], v = tong(ds.map(m => Math.abs(m.d2 - m.d1)));
    if (ds.length && v > max) { max = v; tot = l; }
  }
  return tot;
};
const CHU_LOAI: Record<LoaiXH, (n: string) => string> = {
  moi: n => `${n} mã mới`,
  het: n => `${n} mã ngừng xuất`,
  nhanh: n => `${n} mã cũ tăng nhanh hơn mức chung`,
  cham: n => `${n} mã cũ chậm hơn hoặc giảm`,
};
/**
 * Tiêu đề bảng mã tăng / giảm. Lọc 1 nhóm (ten): 'Da tăng +275% chủ yếu do 18 mã mới (+9,1 tỷ); 5 mã cũ tăng nhanh hơn mức chung'.
 * Không bao giờ ra '0 mã … 0 mã …' khi nhóm đổi lớn — không có mã nào thì nói lý do. f = ghi số đo kèm đơn vị.
 */
export const tieuDeMaXh = (
  kq: KqXH, chung: number | null, f: (v: number) => string, nhom?: { ten: string; h1: number; h2: number },
): string => {
  const fd = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${f(Math.abs(v))}`;
  const c = ptDau(chung);
  if (!nhom || !kq.noi) {
    const moi = kq.moi.length ? `; ${so(kq.moi.length)} mã mới xuất hiện ở nửa sau` : '';
    const het = kq.het.length ? `${moi ? ',' : ';'} ${so(kq.het.length)} mã ngừng xuất` : '';
    if (!kq.nhanh.length && !kq.cham.length) {
      return `${kq.du.length ? `Không mã đủ dữ liệu nào lệch mức chung ${c} từ ${CHENH_DANG_KE} điểm` : 'Không có mã đủ dữ liệu (xuất ≥ 9/12 tháng)'}${moi}${het}`;
    }
    return `${so(kq.nhanh.length)} mã tăng nhanh hơn mức chung ${c}, ${so(kq.cham.length)} mã chậm hơn hoặc giảm${moi}${het}`;
  }
  const p = nhom.h1 > 0 ? (nhom.h2 / nhom.h1 - 1) * 100 : null;
  const dau = p === null ? `${nhom.ten} chỉ xuất ở nửa sau` : `${nhom.ten} ${p >= 0 ? 'tăng' : 'giảm'} ${ptDau(p)}`;
  if (!kq.xet.length) {
    return kq.banCu
      ? `${dau}: máy chủ bản cũ chỉ gửi mã xuất đều tháng, nhóm này không có mã nào như vậy — cần cập nhật máy chủ để xem mã mới / theo dự án`
      : `${dau}: không mã nào của nhóm từ ${f(kq.nguongXet)} trong 12 tháng — số đổi nằm ở các mã nhỏ`;
  }
  const g = dongGop(kq, nhom.h1, nhom.h2);
  const co = LOAI_XH.filter(l => g[l].n > 0);
  if (!co.length) return `${dau}: ${so(kq.xet.length)} mã lớn của nhóm đổi số lượng sát mức chung ${c} (trong ±${CHENH_DANG_KE} điểm)`;
  // Loại dẫn: loại cùng chiều với nhóm (tăng: mới / nhanh hơn; giảm: ngừng / chậm hơn), phần đổi cùng chiều lớn nhất
  const chieu = g.tang >= 0 ? 1 : -1, hop: LoaiXH[] = chieu > 0 ? ['moi', 'nhanh'] : ['het', 'cham'];
  const cung = co.filter(l => hop.includes(l) && g[l].doi * chieu > 0).sort((a, b) => Math.abs(g[b].doi) - Math.abs(g[a].doi));
  const dan = cung[0] ?? null;
  const phan = dan && g.tang !== 0 ? (g[dan].doi / g.tang) * 100 : null;
  const a = dan
    ? `${dau} ${phan === null || phan >= 50 ? 'chủ yếu do' : `— ${pt(phan, 0)} phần ${chieu > 0 ? 'tăng' : 'giảm'} do`} ${CHU_LOAI[dan](so(g[dan].n))} (${fd(g[dan].doi)})`
    : dau;
  const con = co.filter(l => l !== dan).map(l => CHU_LOAI[l](so(g[l].n)));
  return con.length ? `${a}; ${con.join(', ')}` : a;
};

// ---------------------------------------------------------------------------
// HAO HỤT
// ---------------------------------------------------------------------------
export interface NhomHH { m: string; ten: string; t12: number; hh: number; p: number | null; p1: number | null; p2: number | null; giamManh: boolean }
/** Nhóm có tiêu hao 12 tháng ≥ nguongTh; xếp % hao hụt giảm dần. giamManh: nửa đầu ≥ 5% mà nửa sau < 1/3 nửa đầu */
export const nhomHaoHut = (d: Pick<TongQuanTH, 'n' | 'thang'>, nguongTh: number, nhom: string[] = []): NhomHH[] => {
  const { i0, n } = cua12(d.thang);
  return Object.entries(d.n).filter(([m]) => !nhom.length || nhom.includes(m)).map(([m, x]: [string, NhomTH]) => {
    const th = x.th.slice(i0, n), hh = x.hh.slice(i0, n);
    const p1 = phanTramHH(khuc(th, 0, 6), khuc(hh, 0, 6)), p2 = phanTramHH(khuc(th, 6, 12), khuc(hh, 6, 12));
    return { m, ten: tenGon(d, m), t12: tong(th), hh: tong(hh), p: phanTramHH(tong(th), tong(hh)), p1, p2, giamManh: p1 !== null && p2 !== null && p1 >= 5 && p2 < p1 / 3 };
  }).filter(x => x.t12 >= nguongTh && x.t12 > 0).sort((a, b) => (b.p ?? 0) - (a.p ?? 0));
};
/** Nhóm % hao hụt dưới mốc gộp thành 1 dòng 'còn lại' */
export const MOC_HH_CON_LAI = 1.5;
/** 'Đá (19,7%) và Gỗ (11,4%) hao hụt cao nhất; Đá, Gỗ, Sơn giữ 88% tiền hao hụt' — chỉ xét nhóm giữ ≥ 5% tiền hao hụt */
export const tieuDeHaoHutNhom = (ds: NhomHH[], tenSo = 'tiền hao hụt'): string => {
  const H = tong(ds.map(x => x.hh));
  if (!(H > 0)) return 'Không có hao hụt đáng kể trong 12 tháng';
  const lon = ds.filter(x => x.hh >= H * 0.05);
  const cao = lon.slice(0, 2), top3 = ds.slice().sort((a, b) => b.hh - a.hh).slice(0, 3);
  const p3 = (tong(top3.map(x => x.hh)) / H) * 100;
  const dau = cao.length ? `${cao.map(x => `${x.ten} (${pt(x.p)})`).join(' và ')} hao hụt cao nhất; ` : '';
  return `${dau}${top3.map(x => x.ten).join(', ')} giữ ${pt(p3, 0)} ${tenSo} 12 tháng`;
};
/** Tiêu hao làm mẫu % hao hụt của mã: 12 tháng; mã dạng kỳ: tiêu hao TRONG KỲ (x[5] là hao hụt trong kỳ) */
export const thHh = (x: MaPT): number => (laKyMa(x) ? x[4][1] : tong(x[4]));
export const ptHhMa = (x: MaPT): number | null => { const t = thHh(x) + x[5]; return t > 0 ? (x[5] / t) * 100 : null; };
/** zCan: số tháng (mã dạng kỳ: số ô của kỳ) có Z14 tối thiểu */
export const laMaHh = (x: MaPT, nguong: number, zCan = SO_THANG_Z14): boolean =>
  x[5] > 0 && thHh(x) + x[5] >= nguong && (x[10] >= zCan || (ptHhMa(x) ?? 0) > PT_HH_NGHI);
/** Mã hao hụt: thường (≤ 50%, xếp % giảm dần) + cờ 'cần xem cách hạch toán' (> 50% hoặc chỉ có Z14) để riêng. Kỳ: ngưỡng nguongHh, zCan */
export const maHaoHut = (
  p: Pick<PhanTichTH, 'ma' | 'nguong'> & { nguongHh?: number; zCan?: number }, nhom: string[] = [],
): { thuong: MaPT[]; co: MaPT[] } => {
  const ds = p.ma.filter(x => laMaHh(x, p.nguongHh ?? p.nguong, p.zCan) && (!nhom.length || nhom.includes(x[2])));
  const nghi = (x: MaPT) => thHh(x) <= 0 || (ptHhMa(x) ?? 0) > PT_HH_NGHI;
  return {
    thuong: ds.filter(x => !nghi(x)).sort((a, b) => (ptHhMa(b) ?? 0) - (ptHhMa(a) ?? 0) || b[5] - a[5]),
    co: ds.filter(nghi).sort((a, b) => b[5] - a[5]),
  };
};

// ---------------------------------------------------------------------------
// LOẠI SẢN PHẨM
// ---------------------------------------------------------------------------
/** Số nhóm / mã hiện cho 1 loại */
export const SO_NHOM_LOAI = 8, SO_MA_LOAI = 10;
/**
 * Loại sản phẩm theo bộ lọc Nhóm SAP (01/12/2026, người dùng: "biểu đồ này không ăn theo bộ lọc hả").
 * Máy chủ gửi đủ mọi nhóm của loại (kèm tiêu hao nửa đầu) + 10 mã lớn nhất MỖI nhóm => lọc rồi cộng lại; 10 mã đầu của phần lọc
 * luôn nằm trong hợp các top 10 từng nhóm nên đúng. Không lọc: cắt như cũ (8 nhóm, 10 mã).
 * Bản máy chủ cũ (nhóm thiếu tiêu hao nửa đầu) khi lọc: th1 = 0 => trang không nói được nửa sau so nửa đầu.
 * ky = true (payload /v3/ky-lsp): th = trong kỳ, th1 = kỳ trước => th2 = th.
 */
export const lspTheoNhom = (ds: LoaiSP[], nhom: string[] = [], ky = false): LoaiSP[] => {
  const tron = (x: LoaiSP): LoaiSP => ({ ...x, nhom: x.nhom.slice(0, SO_NHOM_LOAI), ma: [...x.ma].sort((a, b) => b[4] - a[4]).slice(0, SO_MA_LOAI) });
  if (!nhom.length) return ds.map(tron);
  const co = new Set(nhom);
  return ds.map(x => {
    const n = x.nhom.filter(y => co.has(y[0]));
    const th = tong(n.map(y => y[1])), th1 = n.every(y => y[3] !== undefined) ? tong(n.map(y => y[3] ?? 0)) : 0;
    return tron({ ...x, th, hh: tong(n.map(y => y[2])), th1, th2: ky ? th : th - th1, nhom: n, ma: x.ma.filter(m => co.has(m[2])) });
  }).filter(x => x.th > 0).sort((a, b) => b.th - a.th);
};
/** Loại đã phân loại (xếp tiền giảm dần) + dòng Chưa xác định cuối */
export const xepLoai = (ds: LoaiSP[]): LoaiSP[] => [...ds.filter(x => x.k !== '-').sort((a, b) => b.th - a.th), ...ds.filter(x => x.k === '-')];
/** Nhóm dẫn đầu của 1 loại: [nhóm, % trong loại] */
export const nhomDau = (x: LoaiSP): [string, number] | null => (x.nhom[0] && x.th > 0 ? [x.nhom[0][0], (x.nhom[0][1] / x.th) * 100] : null);
/**
 * 'Tường và Tủ dùng 37% vật tư 12 tháng (41% phần đã phân loại); Tấm/Ván dẫn đầu 5/11 loại, Sàn chủ yếu Đá (54%)'
 */
export const tieuDeLoai = (ds: LoaiSP[], ten: (m: string) => string): string => {
  const co = ds.filter(x => x.k !== '-').sort((a, b) => b.th - a.th), T = tong(ds.map(x => x.th)), Tc = tong(co.map(x => x.th));
  if (co.length < 2 || !(T > 0)) return 'Chưa đủ số theo loại sản phẩm';
  const [a, b] = co, ab = a.th + b.th;
  const dem = new Map<string, number>();
  for (const x of co) { const d = nhomDau(x); if (d) dem.set(d[0], (dem.get(d[0]) ?? 0) + 1); }
  const [nd, sl] = [...dem].sort((x, y) => y[1] - x[1])[0] ?? ['', 0];
  const ngoai = co.filter(x => x.th >= T * 0.05 && nhomDau(x) && (nhomDau(x) as [string, number])[0] !== nd)
    .sort((x, y) => (nhomDau(y) as [string, number])[1] - (nhomDau(x) as [string, number])[1])[0];
  const dn = ngoai ? nhomDau(ngoai) : null;
  const sau = nd && new Set(co.flatMap(x => x.nhom.map(y => y[0]))).size > 1 ? `; ${ten(nd)} dẫn đầu ${so(sl)}/${so(co.length)} loại${ngoai && dn ? `, ${tenLoaiCau(ngoai.k)} chủ yếu ${ten(dn[0])} (${pt(dn[1], 0)})` : ''}` : '';
  return `${tenLoaiCau(a.k)} và ${tenLoaiCau(b.k)} dùng ${pt((ab / T) * 100, 0)} vật tư 12 tháng (${pt((ab / Tc) * 100, 0)} phần đã phân loại)${sau}`;
};

// ---------------------------------------------------------------------------
// DỰ BÁO — TB 3 tháng đủ gần nhất, dải ±25%, sai số thử lại cuộn
// ---------------------------------------------------------------------------
/**
 * 3 tháng dùng tính TB (chỉ số trong dãy tháng đủ v). Tháng đầu có 262 (dau262) nằm trong 3 tháng đó mà lệch > 25% so TB 3 tháng
 * liền trước thì coi là gãy chuỗi (đổi cách tính ròng / có thể nạp thiếu) => bỏ, lấy 3 tháng trước nó.
 */
export const chonTb3 = (v: number[], thang: string[], dau262: string | null): { chi: number[]; boGay: string | null } => {
  const n = v.length, chi = [n - 3, n - 2, n - 1].filter(i => i >= 0);
  const j = dau262 ? thang.indexOf(dau262) : -1;
  if (j >= n - 3 && j >= 3) {
    const truoc = khuc(v, j - 3, j) / 3;
    if (truoc > 0 && Math.abs(v[j] / truoc - 1) > DAI_DU_BAO) return { chi: [j - 3, j - 2, j - 1], boGay: thang[j] };
  }
  return { chi, boGay: null };
};
export const tb = (v: number[], chi: number[]): number => (chi.length ? tong(chi.map(i => v[i])) / chi.length : 0);
/**
 * Sai số thử lại (MAPE, %) của TB 3 tháng: cắt ở SO_LAN_THU vị trí gần nhất, mỗi lần đoán 3 tháng kế tiếp bằng TB 3 tháng trước
 * vị trí cắt, so số thật. null = chưa đủ tháng (cần ≥ 3 + 3 + SO_LAN_THU − 1).
 */
export const saiSoThuLai = (v: number[], soLan = SO_LAN_THU): number | null => {
  const n = v.length, ss: number[] = [];
  if (n - 3 - soLan + 1 < 3) return null;
  for (let c = n - 3 - soLan + 1; c <= n - 3; c++) {
    const du = khuc(v, c - 3, c) / 3;
    for (let k = c; k < c + 3; k++) if (v[k] > 0) ss.push(Math.abs(du - v[k]) / v[k]);
  }
  return ss.length ? (tong(ss) / ss.length) * 100 : null;
};
/** '2026-11' + k tháng */
export const congThang = (t: string, k: number): string => {
  const y = Number(t.slice(0, 4)), m = Number(t.slice(5, 7)) - 1 + k;
  return `${y + Math.floor(m / 12)}-${String((((m % 12) + 12) % 12) + 1).padStart(2, '0')}`;
};
export interface DuBao { tb3: number; thap: number; cao: number; chi: number[]; boGay: string | null; saiSo: number | null; thang: string[] }
/** Dự báo 3 tháng SAU tháng đang chạy (thangNay) từ dãy tháng đủ v / thang */
export const duBao = (v: number[], thang: string[], thangNay: string, dau262: string | null): DuBao => {
  const { chi, boGay } = chonTb3(v, thang, dau262), t3 = tb(v, chi);
  return { tb3: t3, thap: t3 * (1 - DAI_DU_BAO), cao: t3 * (1 + DAI_DU_BAO), chi, boGay, saiSo: saiSoThuLai(v), thang: [1, 2, 3].map(k => congThang(thangNay, k)) };
};
/** Dãy tháng ĐỦ của 1 chuỗi theo d.thang (bỏ tháng đang chạy) */
export const dayDu = (d: Pick<TongQuanTH, 'thang'>, v: number[]): { v: number[]; thang: string[] } => ({ v: v.slice(0, d.thang.length - 1), thang: d.thang.slice(0, -1) });
