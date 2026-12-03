import type { AnhNoiBo } from '../../../services/banVatTuApi';
import type { BangAnh, DongKhongMa, DongYeuCau, TongDanhMuc } from '../../../services/vtDanhMucApi';
import { so } from '../../../utils/vatTuFormat';
import type { LocVatTu } from '../chung';

// Xử lý thuần của view 1 Danh mục (test: xuLy.test.ts). Cờ khớp backend/src/routes/vtDanhMuc.ts
export const CO = {
  /** Không có trong ZMM60 (vt_master) */
  chuaMaster: 1, thieuChungLoai: 2, thieuQuyCach: 4, thieuMau: 8, soDuoc: 32, lech: 64, lechLon: 128, trungTen: 256, xuatTruoc: 512,
  nghiGia: 1024, nghiMaster: 2048, dongChuaNhan: 4096,
  /** Chưa có thuộc tính MP (không có trong ban_vt_master) */
  chuaMp: 8192,
} as const;
/** Thiếu 1 trong 3 thuộc tính bắt buộc */
export const CO_THIEU = CO.thieuChungLoai | CO.thieuQuyCach | CO.thieuMau;
export const CO_NGHI = CO.nghiGia | CO.nghiMaster;
export const THUOC_TINH: Array<[number, string]> = [[CO.thieuChungLoai, 'chủng loại'], [CO.thieuQuyCach, 'quy cách'], [CO.thieuMau, 'màu']];
/** Thuộc tính bắt buộc của nhóm: nhóm có từ ngần này mã trong master… */
export const MA_TOI_THIEU = 10;
/** …và ít nhất phần này số mã có thuộc tính đó (người dùng 23/11/2026) */
export const TI_LE_BAT_BUOC = 0.5;
/** Bỏ 3 tháng đầu của dữ liệu đủ khi đếm mã mua lần đầu (mã cũ mua lại dễ bị tính nhầm là mới) */
export const THANG_BO = 3;

export type Loai = 'vt' | 'ccdc' | 'gc';
export type LocLoai = Loai | 'tat';
export const LOAI: Record<LocLoai, string> = { vt: 'Vật tư', ccdc: 'CCDC', gc: 'Gia công', tat: 'Tất cả' };
export const DS_LOAI = Object.keys(LOAI) as LocLoai[];
/** Cả 3 loại (= 'Tất cả') — khoá URL loai nhận nhiều loại cách phẩy từ 28/11/2026 ('vt,gc'); 'tat' cũ vẫn đọc */
export const TAT_LOAI: Loai[] = ['vt', 'ccdc', 'gc'];
/** Ghi khoá loai: đủ 3 loại hoặc rỗng => 'tat' */
export const ghiLoai = (ds: readonly Loai[]): string => {
  const c = TAT_LOAI.filter(x => ds.includes(x));
  return c.length && c.length < TAT_LOAI.length ? c.join(',') : 'tat';
};
/** Tên loại đang xem: 'Tất cả' / 'Vật tư' / 'Vật tư, Gia công' */
export const tenLoai = (ds: readonly Loai[]): string => (ds.length >= TAT_LOAI.length ? LOAI.tat : ds.map(x => LOAI[x]).join(', '));
/** 806 = gia công, cả dải 4xx trừ 499 Vật tư khác = CCDC / thiết bị (27/11/2026, khớp loaiMa ở backend/src/server/vatTuChung.ts) */
export const loaiNhom = (n: string): Loai => (n === '806' ? 'gc' : /^4\d\d$/.test(n) && n !== '499' ? 'ccdc' : 'vt');

/** Kiểu dùng của mã (27/11/2026): mua đều ≥ 3 PO và không gắn đúng 1 CT · theo công trình = mọi lần mua thuộc 1 CT · lẻ khác */
export type Kieu = 'deu' | 'ct' | 'le';
export const KIEU: Record<Kieu, string> = { deu: 'Mua đều', ct: 'Theo công trình', le: 'Mua lẻ' };
export const DS_KIEU = Object.keys(KIEU) as Kieu[];
/** Số PO tối thiểu của mã "mua đều" */
export const PO_DEU = 3;
export const kieuCua = (x: { po: number; soCt: number }): Kieu => (x.soCt === 1 ? 'ct' : x.po >= PO_DEU ? 'deu' : 'le');

export const HS = {
  moi: 'Mới 3 tháng', lau: 'Lâu không mua lại > 6 tháng', deu: 'Mua đều', ct: 'Theo công trình', le: 'Mua lẻ', thieu: 'Thiếu thuộc tính',
  chuaMaster: 'Không có trong ZMM60', trung: 'Trùng tên', lech: 'Lệch giá > 20%', anh: 'Có ảnh', khongAnh: 'Chưa có ảnh',
} as const;
export type KhoaHs = keyof typeof HS;
/** Nút lọc nhanh cần quyền giá */
export const HS_CAN_GIA: KhoaHs[] = ['lech'];
export const laHs = (k: string | undefined): k is KhoaHs => !!k && Object.keys(HS).includes(k);
/** Khoá hs nhiều điều kiện ('moi,thieu' — 28/11/2026): bỏ khoá lạ, bỏ trùng, giữ thứ tự chọn */
export const dsHs = (s: string | undefined): KhoaHs[] => [...new Set((s ?? '').split(',').map(x => x.trim()).filter(laHs))];
/** Bật / tắt 1 khoá hs; bỏ hết => null */
export const batHs = (ds: readonly KhoaHs[], k: KhoaHs): string | null => (ds.includes(k) ? ds.filter(x => x !== k) : [...ds, k]).join(',') || null;
/** Khoá loại trừ nhau gom 1 nhóm (OR trong nhóm): kiểu dùng (mua đều / theo CT / lẻ), có ảnh / chưa có ảnh, mới 3 tháng / lâu không
 *  mua lại > 6 tháng (một mã không thể vừa mới vừa lâu — AND luôn ra 0 mã); khoá khác mỗi khoá 1 nhóm */
const NHOM_HS: Partial<Record<KhoaHs, string>> = { deu: 'kieu', ct: 'kieu', le: 'kieu', anh: 'anh', khongAnh: 'anh', moi: 'tuoi', lau: 'tuoi' };
/** Thêm khoá hs, giữ các lọc đang chọn; bỏ khoá cùng nhóm loại trừ (NHOM_HS) để không ra OR (02/12/2026) */
export const themHs = (ds: readonly KhoaHs[], k: KhoaHs): string => {
  const g = NHOM_HS[k] ?? k;
  return [...ds.filter(x => (NHOM_HS[x] ?? x) !== g), k].join(',');
};
/** Gom khoá hs theo nhóm (giữ thứ tự chọn) */
const gomHs = (ks: readonly KhoaHs[]): KhoaHs[][] => {
  const m = new Map<string, KhoaHs[]>();
  for (const k of ks) { const g = NHOM_HS[k] ?? k; m.set(g, [...(m.get(g) ?? []), k]); }
  return [...m.values()];
};
/** Tên nhiều khoá hs cho tiêu đề bảng: "Mua đều hoặc Mua lẻ + Thiếu thuộc tính" (hoặc = trong nhóm, + = giữa nhóm) */
export const tenDsHs = (ks: readonly KhoaHs[]): string => gomHs(ks).map(g => g.map(k => HS[k]).join(' hoặc ')).join(' + ');

export interface MaDm {
  ma: string; ten: string; nhom: string; loai: Loai; dvt: string; po: number; dong: number; sl: number; tien: number;
  d0: string; d1: string; soNcc: number; ncc: string; gN: number; gl: number; gh: number; soCt: number; f: number; prMo: number;
  /** Giá thấp / cao 12 tháng (đồng), SL có giá 12 tháng, tiền các dòng đó (triệu; máy chủ cũ không gửi => 0) */
  gl12: number; gh12: number; sl12: number; tien12: number;
  kieu: Kieu;
  /** Tháng mua lần đầu; '' = không xét (trước mốc dữ liệu đủ hoặc đã xuất kho trước đó) */
  thangMoi: string;
  moi3: boolean;
  tim: string;
}
export interface KhoDm {
  du: TongDanhMuc; R: MaDm[]; theoMa: Map<string, MaDm>;
  thangNay: string;
  /** 3 tháng đủ gần nhất · 3 tháng trước đó */
  t3: string[]; t6: string[];
  /** Ngày cách hôm nay 6 tháng */
  moc6: string;
  /** Tháng đầu được xét mã mua lần đầu */
  dau: string;
  /** Các tháng vẽ (tối đa 12, tháng cuối chưa hết) */
  thang: string[];
  /** Cờ thuộc tính bắt buộc theo nhóm */
  batBuoc: Record<string, number>;
}

export const boDau = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐÐð]/g, 'd').toLowerCase();
/** Tên đã bỏ dấu, hoa thường, gạch nối (như khoaTen ở máy chủ) */
export const khoaTen = (s: string): string => boDau(s).replace(/[^a-z0-9.,+*/]+/g, ' ').trim();
export const luiThang = (ym: string, k: number): string => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 - k, 1)).toISOString().slice(0, 7);
};
/** Số ngày từ gốc => 'YYYY-MM-DD' */
export const ngayTu = (goc: string, n: number): string => new Date(Date.parse(`${goc}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const dem = <T,>(a: T[], f: (x: T) => unknown): number => a.reduce((t, x) => t + (f(x) ? 1 : 0), 0);
export const tongTien = (a: MaDm[]): number => a.reduce((t, x) => t + x.tien, 0);
export const tongDong = (a: MaDm[]): number => a.reduce((t, x) => t + x.dong, 0);
export const gia = (v: number): string => (v > 0 ? so(v, v < 100 ? 2 : 0) : '—');
export const trieu = (v: number): string => so(v, v > 0 && v < 10 ? 1 : 0);
export const khoangGia = (x: MaDm): string => (x.gl === x.gh ? gia(x.gh) : `${gia(x.gl)} – ${gia(x.gh)}`);

/** Giải nén kết quả máy chủ + tính thuộc tính bắt buộc + mã mua lần đầu */
export const giaiNen = (du: TongDanhMuc): KhoDm => {
  const thangNay = du.homNay.slice(0, 7);
  const t3 = [3, 2, 1].map(k => luiThang(thangNay, k)), t6 = [6, 5, 4].map(k => luiThang(thangNay, k));
  const dau = luiThang(du.du ?? du.goc.slice(0, 7), -THANG_BO);
  const thang = [11, 10, 9, 8, 7, 6, 5, 4, 3, 2, 1, 0].map(k => luiThang(thangNay, k)).filter(t => t >= dau);
  const R = du.r.map((a): MaDm => {
    const v = (i: number) => Number(a[i] ?? 0);
    const ma = String(a[0]), ten = String(a[1]), nhom = du.nhom[v(2)] ?? '-', d0 = ngayTu(du.goc, v(8)), f = v(16), gN = v(12);
    const thangMoi = d0.slice(0, 7) >= dau && !(f & CO.xuatTruoc) ? d0.slice(0, 7) : '';
    return {
      ma, ten, nhom, loai: loaiNhom(nhom), dvt: du.dvt[v(3)] ?? '', po: v(4), dong: v(4) + v(5), sl: v(6), tien: v(7), d0, d1: ngayTu(du.goc, v(8) + v(9)),
      soNcc: v(10), ncc: du.ncc[v(11)] ?? '', gN, gl: v(13) || gN, gh: v(14) || gN, soCt: v(15), f, prMo: v(17), gl12: v(18), gh12: v(19), sl12: v(20), tien12: v(21),
      kieu: kieuCua({ po: v(4), soCt: v(15) }), thangMoi, moi3: t3.includes(thangMoi), tim: `${ma} ${boDau(ten)}`,
    };
  });
  const batBuoc = tinhBatBuoc(R);
  for (const x of R) x.f = (x.f & ~CO_THIEU) | (x.f & CO_THIEU & (batBuoc[x.nhom] ?? 0));
  return { du, R, theoMa: new Map(R.map(x => [x.ma, x])), thangNay, t3, t6, moc6: luiThang(thangNay, 6) + du.homNay.slice(7), dau, thang, batBuoc };
};

/** Thuộc tính BẮT BUỘC của từng nhóm theo dữ liệu hiện có: nhóm ≥ 10 mã có thuộc tính MP và ≥ 50% mã đó có thuộc tính */
export const tinhBatBuoc = (R: Array<Pick<MaDm, 'nhom' | 'f'>>): Record<string, number> => {
  const theo = new Map<string, number[]>();
  for (const x of R) {
    if (x.f & CO.chuaMp) continue;
    const a = theo.get(x.nhom);
    if (a) a.push(x.f); else theo.set(x.nhom, [x.f]);
  }
  const ra: Record<string, number> = {};
  for (const [n, fs] of theo) {
    ra[n] = fs.length < MA_TOI_THIEU ? 0 : THUOC_TINH.reduce((t, [b]) => t | (dem(fs, f => !(f & b)) >= fs.length * TI_LE_BAT_BUOC ? b : 0), 0);
  }
  return ra;
};

export const tenNhomDm = (du: Pick<TongDanhMuc, 'tenNhom'>, n: string): string => (n === '-' ? 'Chưa gắn nhóm' : du.tenNhom[n] || `Nhóm ${n}`);
export const nhomDay = (du: Pick<TongDanhMuc, 'tenNhom'>, n: string): string => (n === '-' ? tenNhomDm(du, n) : `${n} ${tenNhomDm(du, n)}`);
/** Ảnh đại diện (mảng nén) => dạng ảnh nội bộ */
export const anhDaiDien = (a: BangAnh[string]): AnhNoiBo => ({ id: a[0], chacChan: !!a[1], trangThai: 'tu_dong', congTrinh: null, codeVatLieu: null });
export const thieuGi = (x: Pick<MaDm, 'f'>): string[] => [
  ...(x.f & CO.chuaMaster ? ['không có trong ZMM60'] : []),
  ...(x.f & CO.chuaMp ? ['chưa có thuộc tính MP'] : THUOC_TINH.filter(([b]) => x.f & b).map(([, t]) => `thiếu ${t}`)),
];

// ---------------------------------------------------------------------------
// BỘ LỌC
// ---------------------------------------------------------------------------
export const tachMa = (s: string | undefined): string[] | null => {
  const a = (s ?? '').split(/[\s,;]+/).map(x => x.replace(/^0+/, '')).filter(Boolean);
  return a.length ? a : null;
};
const dsNhom = (l: LocVatTu): string[] => (l.nhom ? l.nhom.split(',').filter(Boolean) : []);
/** Loại chọn tay trên URL (loai = 'vt' | 'vt,gc' | 'tat'); không có / toàn khoá lạ => null */
const loaiChon = (l: LocVatTu): Loai[] | null => {
  const ks = (l.loai ?? '').split(',').map(x => x.trim());
  if (ks.includes('tat')) return TAT_LOAI;
  const c = TAT_LOAI.filter(x => ks.includes(x));
  return c.length ? c : null;
};
/** Các loại đang xem: chọn tay (bỏ qua khi trái hẳn nhóm đang lọc); lọc theo mã => tất cả; lọc nhóm 806 / 401 => đúng loại của
 *  các nhóm đó; mặc định Tất cả (02/12/2026). Đủ 3 loại = 'Tất cả' */
export const loaiCua = (l: LocVatTu): Loai[] => {
  const n = TAT_LOAI.filter(x => dsNhom(l).some(m => loaiNhom(m) === x));
  const k = loaiChon(l);
  // Đang xem Gia công rồi chọn nhóm 115 ở ô Nhóm SAP: theo nhóm, không ra trang trống
  if (k && (!n.length || n.some(x => k.includes(x)))) return k;
  if (l.ma) return TAT_LOAI;
  return n.length ? n : TAT_LOAI; // 02/12/2026: mặc định Tất cả (trước: Vật tư)
};
export const trongNhom = (l: LocVatTu): ((n: string) => boolean) => {
  const lo = loaiCua(l), ds = dsNhom(l);
  return n => lo.includes(loaiNhom(n)) && (!ds.length || ds.includes(n));
};
/** Nhóm giữ lại khi đổi sang các loại k (nhóm khác loại thì bỏ) */
export const nhomKhiDoiLoai = (l: LocVatTu, k: readonly Loai[]): string | null => {
  const ds = dsNhom(l).filter(n => k.includes(loaiNhom(n)));
  return ds.length ? ds.join(',') : null;
};
/** Mã chỉ mua 1 lần mà lần đó đã quá 6 tháng (moc6 = ngày cách hôm nay 6 tháng): mã mới mua gần đây chưa tính */
export const lauKhongMua = (x: Pick<MaDm, 'po' | 'd1'>, moc6: string): boolean => x.po === 1 && x.d1 < moc6;
export const locHs = (k: KhoaHs, anh: BangAnh, moc6 = ''): ((x: MaDm) => boolean) => ({
  moi: (x: MaDm) => x.moi3, lau: (x: MaDm) => lauKhongMua(x, moc6), deu: (x: MaDm) => x.kieu === 'deu', ct: (x: MaDm) => x.kieu === 'ct',
  le: (x: MaDm) => x.kieu === 'le', thieu: (x: MaDm) => !!(x.f & CO_THIEU), trung: (x: MaDm) => !!(x.f & CO.trungTen),
  lech: (x: MaDm) => !!(x.f & CO.lech), chuaMaster: (x: MaDm) => !!(x.f & CO.chuaMaster), anh: (x: MaDm) => !!anh[x.ma], khongAnh: (x: MaDm) => !anh[x.ma],
})[k];
/** Nhiều khoá hs: OR trong nhóm loại trừ nhau (NHOM_HS), AND giữa các nhóm; [] => null (không lọc) */
export const locDsHs = (ks: readonly KhoaHs[], anh: BangAnh, moc6 = ''): ((x: MaDm) => boolean) | null => {
  if (!ks.length) return null;
  const ds = gomHs(ks).map(g => g.map(k => locHs(k, anh, moc6)));
  return x => ds.every(a => a.some(f => f(x)));
};
/** Ô tìm: mọi từ (bỏ dấu) đều có trong mã + tên */
export const locTim = (q: string): ((x: MaDm) => boolean) => {
  const tu = boDau(q).trim().split(/\s+/).filter(Boolean);
  return x => tu.every(w => x.tim.includes(w));
};

// ---------------------------------------------------------------------------
// GỘP
// ---------------------------------------------------------------------------
/** Số đo của mã khi gộp: tiền (triệu) khi có quyền giá, không thì số dòng mua */
export const doMa = (x: Pick<MaDm, 'tien' | 'dong'>, coGia: boolean): number => (coGia ? x.tien : x.dong);

export interface NhomKieu {
  nhom: string | null; ten: string;
  /** số đo (tiền hoặc dòng) theo kiểu */
  v: Record<Kieu, number>;
  /** số mã theo kiểu */
  n: Record<Kieu, number>;
}
const rongKieu = (): Record<Kieu, number> => ({ deu: 0, ct: 0, le: 0 });
export const tongKieu = (x: Record<Kieu, number>): number => x.deu + x.ct + x.le;
/** Số dòng tối đa của hình kiểu dùng (gồm dòng "Còn lại: n nhóm") */
export const SO_NHOM_KIEU = 11;
/** Số đo dùng để gộp tiền: mã nghi gõ sai giá (lệch > 10 lần) không tính tiền, vẫn đếm mã */
export const doGop = (x: Pick<MaDm, 'tien' | 'dong' | 'f'>, coGia: boolean): number => (coGia && x.f & CO_NGHI ? 0 : doMa(x, coGia));
/** Mỗi nhóm: số đo chia theo kiểu dùng, xếp theo tổng số đo, tối đa 11 dòng (10 + Còn lại); mã nghi giá sai không tính tiền */
export const gopKieu = (R: MaDm[], du: Pick<TongDanhMuc, 'tenNhom' | 'coGia'>): { tat: NhomKieu[]; ve: NhomKieu[]; tong: NhomKieu } => {
  const g = new Map<string, NhomKieu>();
  const tong: NhomKieu = { nhom: null, ten: 'Tất cả', v: rongKieu(), n: rongKieu() };
  for (const x of R) {
    const y = g.get(x.nhom) ?? { nhom: x.nhom, ten: tenNhomDm(du, x.nhom), v: rongKieu(), n: rongKieu() };
    const d = doGop(x, du.coGia);
    y.v[x.kieu] += d; y.n[x.kieu]++;
    tong.v[x.kieu] += d; tong.n[x.kieu]++;
    g.set(x.nhom, y);
  }
  const tat = [...g.values()].sort((a, b) => tongKieu(b.v) - tongKieu(a.v) || tongKieu(b.n) - tongKieu(a.n));
  const ve = tat.slice(0, tat.length > SO_NHOM_KIEU ? SO_NHOM_KIEU - 1 : SO_NHOM_KIEU), con = tat.slice(ve.length);
  if (con.length) {
    const k: NhomKieu = { nhom: null, ten: `Còn lại: ${so(con.length)} nhóm`, v: rongKieu(), n: rongKieu() };
    for (const x of con) for (const t of DS_KIEU) { k.v[t] += x.v[t]; k.n[t] += x.n[t]; }
    ve.push(k);
  }
  return { tat, ve, tong };
};

/** Các mã có số đo > 0 (bỏ mã nghi giá sai khi có quyền giá), xếp số đo giảm: mẫu số của "mã chủ lực" */
export const maCoDo = (R: MaDm[], coGia: boolean): MaDm[] => R.filter(x => doGop(x, coGia) > 0).sort((a, b) => doGop(b, coGia) - doGop(a, coGia));
/** Mã chủ lực: các mã đầu (xếp theo số đo giảm, bỏ mã nghi giá sai) cộng dồn tới `moc`% tổng số đo */
export const maChuLuc = (R: MaDm[], coGia: boolean, moc = 80): MaDm[] => {
  const s = maCoDo(R, coGia);
  const tong = s.reduce((t, x) => t + doGop(x, coGia), 0), ra: MaDm[] = [];
  let luy = 0;
  for (const x of s) { if (luy >= (tong * moc) / 100) break; ra.push(x); luy += doGop(x, coGia); }
  return ra;
};

/** Nhóm thường mua không cần mã SAP (dịch vụ / VLXD / vật tư khác): 117 VLXD, 499 vật tư khác, dải 8xx */
export const nhomMuaKhongMa = (n: string): boolean => n === '117' || n === '499' || /^8\d\d$/.test(n);

/** Tỉ lệ mã mua lần đầu / số mã có mua trong tháng (%), theo các tháng `thang`; mt thiếu => null */
export const tiLeMoi = (R: MaDm[], mt: TongDanhMuc['mt'], thang: string[], trong: (n: string) => boolean): Array<number | null> => {
  if (!mt?.length) return thang.map(() => null);
  const mau = new Map<string, number>();
  for (const [t, n, k] of mt) if (trong(n)) mau.set(t, (mau.get(t) ?? 0) + k);
  return thang.map(t => {
    const m = mau.get(t) ?? 0;
    return m ? (dem(R, x => x.thangMoi === t) / m) * 100 : null;
  });
};

/** Các bộ mã trùng tên có ít nhất 1 mã trong phạm vi R (đủ cả mã ngoài phạm vi), bộ tiền lớn trước */
export const gopTrung = (R0: MaDm[], R: MaDm[]): MaDm[][] => {
  const khoa = (x: MaDm) => `${x.loai}|${khoaTen(x.ten)}`;
  const can = new Set(R.filter(x => x.f & CO.trungTen).map(khoa)), g = new Map<string, MaDm[]>();
  if (!can.size) return [];
  for (const x of R0) {
    if (!(x.f & CO.trungTen)) continue;
    const k = khoa(x);
    if (can.has(k)) g.set(k, [...(g.get(k) ?? []), x]);
  }
  return [...g.values()].filter(a => a.length > 1).sort((a, b) => tongTien(b) - tongTien(a) || tongDong(b) - tongDong(a));
};

export interface YeuCau { ma: string; ten: string; nhom: string; gan: string; dong: number; dau: string }
export const docYeuCau = (y: DongYeuCau, goc: string): YeuCau => ({ ma: y[0], ten: y[1], nhom: y[2], gan: ngayTu(goc, y[3]), dong: y[4], dau: ngayTu(goc, y[5]) });
export interface KhongMa { nhom: string; ten: string; dvt: string; po: number; tien: number; cuoi: string; dong: number }
export const docKhongMa = (y: DongKhongMa, goc: string): KhongMa => ({ nhom: y[0], ten: y[1], dvt: y[2] ?? '', po: y[3], tien: y[4], cuoi: ngayTu(goc, y[5]), dong: y[6] });
/** Tiêu đề lịch sử giá 12 tháng (giá cũ trước): lần đầu so với lần cuối */
export const tieuDeGia = (g: number[]): string => {
  if (!g.length) return 'Chưa có dòng mua nào có giá';
  if (g.length === 1) return 'Mới có 1 dòng mua có giá';
  const a = g[0], b = g[g.length - 1], ph = a ? Math.round(Math.abs(b / a - 1) * 100) : 0;
  return `Giá ${!ph ? 'gần như không đổi' : `${b > a ? 'tăng' : 'giảm'} ${so(ph)}%`} qua ${so(g.length)} dòng mua trong 12 tháng`;
};

/** Các mức giá trong lịch sử giá (gom theo giá đúng), nhiều dòng trước; `thap` = mức thấp nhất — hàm thuần */
export interface MucGia { gia: number; n: number; d0: string; d1: string; thap: boolean }
export const mucGia = (g: Array<[string, number]>): MucGia[] => {
  const m = new Map<number, MucGia>();
  for (const [d, v] of g) {
    const c = m.get(v);
    if (c) { c.n++; if (d < c.d0) c.d0 = d; if (d > c.d1) c.d1 = d; } else m.set(v, { gia: v, n: 1, d0: d, d1: d, thap: false });
  }
  const ds = [...m.values()];
  const lo = Math.min(...ds.map(x => x.gia));
  for (const x of ds) x.thap = x.gia === lo;
  return ds.sort((a, b) => b.n - a.n || a.gia - b.gia);
};
