// Hàm thuần của hộp "Xuất Excel" trang Tiêu hao (01/12/2026): khoảng thời gian, tham số API, chia khúc / trang, cộng loại SP,
// dựng các sheet. Không phụ thuộc React — test ở xuatTieuHao.test.ts, script Node dùng lại để thử với dữ liệu thật.
import type { DemXuat, DongXuat, LspTho, TongHopXuat } from '../../../services/vtTieuHaoApi';
import type { OExcel, SheetExcel } from './excelNhieuSheet';
import { nhanNhomSP } from '../../../utils/nhanHienThi';

export const NGUON_XUAT = 'Phiếu xuất SAP (MB51) 261/262/Z14/Z15; nhóm vật tư tra theo mã trong ZMM60; loại sản phẩm tra theo lệnh → HEX → Production Status';
/** Cùng giới hạn với máy chủ (routes/vtTieuHaoXuat.ts) */
export const SO_THANG_XUAT_TOI_DA = 24;
export const SO_THANG_KHUC_LSP = 3;
export const CHUA_PL = 'Chưa xác định';

export type ChonNhom = 'tatCa' | 'boLoc' | 'tuChon';
/** '12' = 12 tháng đủ gần nhất; 'nam:2025'; 'khoang' = từ tháng – đến tháng */
export type ChonThoiGian = string;
export const DS_NOI_DUNG = [
  ['nhomThang', 'Tổng hợp nhóm × tháng', 'Tiêu hao, hao hụt, % hao hụt, số dòng chứng từ, số mã'],
  ['ma', 'Theo mã vật tư', 'SL tiêu hao / hao hụt, tiền, % hao hụt, số tháng có xuất, loại sản phẩm chính'],
  ['loaiSp', 'Theo loại sản phẩm', '11 loại + chưa xác định × nhóm × ĐVT'],
  ['chiTiet', 'Chi tiết từng dòng xuất', 'Mỗi dòng chứng từ: ngày, số CT, mã, SL, lệnh, HEX, mã CT…'],
] as const;
export type NoiDung = typeof DS_NOI_DUNG[number][0];

export interface LuaChonXuat {
  /** [] = mọi nhóm */
  nhom: string[];
  tu: string; den: string;
  /** Gồm cả BTP / TP xuất lại vào lệnh (trang không tính — đã tính ở lệnh BTP). Mọi nhóm SAP khác luôn có đủ */
  an: boolean;
  noiDung: NoiDung[];
}

// ---------------------------------------------------------------------------
// THỜI GIAN
// ---------------------------------------------------------------------------
export const thangNganX = (t: string): string => `T${Number(t.slice(5, 7))}/${t.slice(2, 4)}`;
/** Các năm có trong dãy tháng */
export const dsNam = (thang: string[]): string[] => [...new Set(thang.map(t => t.slice(0, 4)))].sort();
/** Số tháng của [tu, den] tính cả 2 đầu */
export const soThang = (tu: string, den: string): number =>
  (Number(den.slice(0, 4)) - Number(tu.slice(0, 4))) * 12 + Number(den.slice(5, 7)) - Number(tu.slice(5, 7)) + 1;
export const congThangX = (t: string, n: number): string => {
  const m = Number(t.slice(0, 4)) * 12 + Number(t.slice(5, 7)) - 1 + n;
  return `${Math.floor(m / 12)}-${String((m % 12) + 1).padStart(2, '0')}`;
};

/**
 * Khoảng tháng của lựa chọn. thang = các tháng có dữ liệu (tháng cuối = tháng đang chạy, như TongQuanTH.thang).
 * null = lựa chọn không hợp lệ (năm không có dữ liệu, từ sau đến, quá 24 tháng).
 */
export const khoangChon = (thang: string[], chon: ChonThoiGian, tu?: string, den?: string): { tu: string; den: string; nhan: string } | null => {
  if (!thang.length) return null;
  if (chon === '12') {
    const t12 = thang.length >= 13 ? thang.slice(-13, -1) : thang.slice(0, -1);
    if (!t12.length) return null;
    return { tu: t12[0], den: t12[t12.length - 1], nhan: `12 tháng đủ gần nhất (${thangNganX(t12[0])}–${thangNganX(t12[t12.length - 1])})` };
  }
  if (chon.startsWith('nam:')) {
    const y = chon.slice(4), ds = thang.filter(t => t.startsWith(`${y}-`));
    if (!ds.length) return null;
    const dangChay = ds[ds.length - 1] === thang[thang.length - 1];
    return { tu: ds[0], den: ds[ds.length - 1], nhan: `Năm ${y} (${thangNganX(ds[0])}–${thangNganX(ds[ds.length - 1])}${dangChay ? ', tháng cuối chưa hết' : ''})` };
  }
  if (!tu || !den || tu > den || !thang.includes(tu) || !thang.includes(den) || soThang(tu, den) > SO_THANG_XUAT_TOI_DA) return null;
  return { tu, den, nhan: `${thangNganX(tu)}–${thangNganX(den)}` };
};

/** Tham số query chung của /xuat/* */
export const thamSo = (lc: Pick<LuaChonXuat, 'nhom' | 'an'>): Record<string, string | undefined> => ({
  nhom: lc.nhom.length ? lc.nhom.join(',') : undefined, an: lc.an ? '1' : undefined,
});
/** Chia [tu, den] thành khúc ≤ n tháng (API loại SP) */
export const khucThang = (tu: string, den: string, n = SO_THANG_KHUC_LSP): Array<[string, string]> => {
  const ra: Array<[string, string]> = [];
  for (let t = tu; t <= den; t = congThangX(t, n)) {
    const c = congThangX(t, n - 1);
    ra.push([t, c < den ? c : den]);
  }
  return ra;
};
/** Danh sách trang chi tiết cần tải: mỗi tháng ceil(số dòng / cỡ trang) trang */
export const keHoachTrang = (dem: Pick<DemXuat, 'thang' | 'co'>): Array<{ thang: string; trang: number }> =>
  dem.thang.flatMap(([thang, n]) => Array.from({ length: Math.ceil(n / dem.co) }, (_, i) => ({ thang, trang: i + 1 })));

/** Tên file: tieu-hao_<nhóm|tat-ca>_<tu>_<den>.xlsx */
export const tenFileXuat = (lc: Pick<LuaChonXuat, 'nhom' | 'tu' | 'den'>): string => {
  const n = !lc.nhom.length ? 'tat-ca' : lc.nhom.length <= 4 ? lc.nhom.map(m => (m === '-' ? 'chua-gan-nhom' : m)).join('-') : `${lc.nhom.length}-nhom`;
  return `tieu-hao_${n}_${lc.tu}_${lc.den}.xlsx`;
};

// ---------------------------------------------------------------------------
// LOẠI SP (cộng các khúc của /xuat/loai-sp)
// ---------------------------------------------------------------------------
/** [0 loại SP, 1 nhóm, 2 ĐVT, 3 SL tiêu hao, 4 SL hao hụt, 5 tiêu hao (triệu) | null, 6 hao hụt (triệu) | null, 7 số dòng] */
export type LspGop = [string, string, string, number, number, number | null, number | null, number];
const lam = (v: number | null | undefined, le = 3): number | null => {
  if (v === null || v === undefined || !Number.isFinite(v)) return null;
  const n = Math.round(v * 10 ** le) / 10 ** le;
  return n === 0 ? 0 : n;
};
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
const K = '\u0001';

/**
 * Cộng các khúc: loại × nhóm × ĐVT (sheet loại SP) + loại SP chính của từng (mã, ĐVT) = loại có SL tiêu hao lớn nhất trên cả khoảng
 * ('Chưa xác định' chỉ khi mã không có loại nào khác).
 */
export const gopLoaiSp = (khuc: LspTho[][], coGia: boolean): { lsp: LspGop[]; chinh: Map<string, string> } => {
  const L = new Map<string, LspGop>(), M = new Map<string, number>();
  for (const ds of khuc) {
    for (const y of ds) {
      const k = `${y[0]}${K}${y[1]}${K}${y[3]}`;
      const e = L.get(k) ?? [y[0], y[1], y[3], 0, 0, coGia ? 0 : null, coGia ? 0 : null, 0];
      e[3] += y[4]; e[4] += y[5]; e[7] += y[8];
      if (coGia) { e[5] = (e[5] ?? 0) + (y[6] ?? 0); e[6] = (e[6] ?? 0) + (y[7] ?? 0); }
      L.set(k, e);
      if (y[0] !== '-') { const km = `${y[2]}${K}${y[3]}${K}${y[0]}`; M.set(km, (M.get(km) ?? 0) + y[4]); }
    }
  }
  const tot = new Map<string, [string, number]>();
  for (const [km, v] of M) {
    if (!(v > 0)) continue;
    const [m, d, l] = km.split(K), kk = `${m}${K}${d}`, c = tot.get(kk);
    if (!c || v > c[1] || (v === c[1] && l < c[0])) tot.set(kk, [l, v]);
  }
  const lsp = [...L.values()].map((e): LspGop => [e[0], e[1], e[2], lam(e[3]) ?? 0, lam(e[4]) ?? 0, lam(e[5]), lam(e[6]), e[7]])
    .sort((a, b) => (a[0] === '-' ? 1 : 0) - (b[0] === '-' ? 1 : 0) || cmp(a[0], b[0]) || cmp(a[1], b[1]) || b[3] - a[3] || cmp(a[2], b[2]));
  return { lsp, chinh: new Map([...tot].map(([k, v]) => [k, v[0]])) };
};
export const khoaMaDvt = (ma: string, dvt: string): string => `${ma}${K}${dvt}`;

// ---------------------------------------------------------------------------
// SHEET
// ---------------------------------------------------------------------------
/** % hao hụt = hao hụt ÷ (tiêu hao + hao hụt) × 100, 1 số lẻ; mẫu ≤ 0 => trống */
export const ptHh = (th: number | null, hh: number | null): number | null => {
  if (th === null || hh === null) return null;
  const m = th + hh;
  return m > 0 ? lam((hh / m) * 100, 1) : null;
};
const TIEN = '(triệu đồng)';
/** Tên loại SP trong file xuất: '01. BÀN' => 'G01. BÀN' (nhãn hiển thị 03/12/2026; khoá gộp vẫn là giá trị gốc) */
export const tenLoaiX = (l: string): string => (l === '-' ? CHUA_PL : nhanNhomSP(l));
type TenNhom = Record<string, string>;
const tenN = (t: TenNhom, n: string) => t[n] ?? '';

export const sheetNhomThang = (th: TongHopXuat): SheetExcel => {
  const g = th.coGia;
  const dau: OExcel[] = ['Nhóm SAP', 'Tên nhóm', 'Tháng',
    ...(g ? [`Tiêu hao ${TIEN}`, `Hao hụt ${TIEN}`, '% hao hụt (theo tiền)'] : []),
    'Số dòng tiêu hao', 'Số dòng hao hụt', ...(g ? [] : ['% hao hụt (theo số dòng)']), 'Số mã'];
  const bang: OExcel[][] = [dau, ...th.nt.map(y => [y[1], tenN(th.tenNhom, y[1]), y[0],
    ...(g ? [y[2], y[3], ptHh(y[2], y[3])] : []), y[4], y[5], ...(g ? [] : [ptHh(y[4], y[5])]), y[6]])];
  return { ten: 'Nhóm × tháng', bang, dauBang: 0 };
};

export const sheetMa = (th: TongHopXuat, chinh: Map<string, string> | null): SheetExcel => {
  const g = th.coGia;
  const dau: OExcel[] = ['Mã vật tư', 'Tên vật tư', 'Nhóm SAP', 'Tên nhóm', 'ĐVT', 'SL tiêu hao', 'SL hao hụt', '% hao hụt (theo SL)',
    ...(g ? [`Tiêu hao ${TIEN}`, `Hao hụt ${TIEN}`] : []), 'Số tháng có xuất', ...(chinh ? ['Loại sản phẩm chính'] : []), 'Số dòng'];
  const bang: OExcel[][] = [dau, ...th.ma.map(y => [y[0] || '(không mã)', y[1], y[2], tenN(th.tenNhom, y[2]), y[3], y[4], y[5], ptHh(y[4], y[5]),
    ...(g ? [y[6], y[7]] : []), y[8], ...(chinh ? [tenLoaiX(chinh.get(khoaMaDvt(y[0], y[3])) ?? '-')] : []), y[9]])];
  return { ten: 'Theo mã', bang, dauBang: 0 };
};

export const sheetLoaiSp = (lsp: LspGop[], coGia: boolean, tenNhom: TenNhom): SheetExcel => {
  const dau: OExcel[] = ['Loại sản phẩm', 'Nhóm SAP', 'Tên nhóm', 'ĐVT', 'SL tiêu hao', 'SL hao hụt', '% hao hụt (theo SL)',
    ...(coGia ? [`Tiêu hao ${TIEN}`, `Hao hụt ${TIEN}`] : []), 'Số dòng'];
  const bang: OExcel[][] = [dau, ...lsp.map(y => [tenLoaiX(y[0]), y[1], tenN(tenNhom, y[1]), y[2], y[3], y[4], ptHh(y[3], y[4]),
    ...(coGia ? [y[5], y[6]] : []), y[7]])];
  return { ten: 'Theo loại SP', bang, dauBang: 0 };
};

/** 'YYYY-MM-DD' => Date giờ máy (ô ngày Excel không lệch múi giờ) */
export const ngayExcel = (s: string | null): Date | null => {
  const m = s ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(s) : null;
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : null;
};
export const DAU_CHI_TIET = (coGia: boolean): string[] => [
  'Ngày', 'Số chứng từ', 'Dòng', 'Mã vật tư', 'Tên vật tư', 'MvT', 'Số lượng', 'ĐVT', ...(coGia ? [`Giá trị ${TIEN}`] : []), 'Plant', 'Xưởng',
  'Lệnh SX (order)', 'HEX', 'Mã CT', 'Phân loại SP', 'Nhóm SAP', 'Tên nhóm', 'Nguồn nhóm',
];
/** Dòng chi tiết (các trang đã tải, theo thứ tự) => bảng */
export const sheetChiTiet = (trang: Array<{ dong: DongXuat[]; ten: Record<string, string> }>, coGia: boolean, tenNhom: TenNhom): SheetExcel => {
  const ten: Record<string, string> = {};
  for (const t of trang) for (const [m, v] of Object.entries(t.ten)) ten[m] ??= v;
  const bang: OExcel[][] = [DAU_CHI_TIET(coGia)];
  for (const t of trang) {
    for (const y of t.dong) {
      bang.push([ngayExcel(y[0]), y[1], y[2], y[3], y[3] ? ten[y[3]] ?? '' : '', y[4], y[5], y[6], ...(coGia ? [y[7]] : []), y[8], y[9],
        y[10], y[11], y[12], y[13] === null ? null : nhanNhomSP(y[13]), y[14], tenN(tenNhom, y[14]), y[15]]);
    }
  }
  return { ten: 'Chi tiết', bang, dauBang: 0 };
};

export interface ThongTinXuat {
  nhanNhom: string; nhanThoiGian: string; coGia: boolean; luc: Date; toi: string | null;
  /** Sheet chi tiết bị bỏ vì quá giới hạn: [số dòng, giới hạn] */
  boChiTiet?: [number, number] | null;
  soDong?: Partial<Record<NoiDung, number>>;
}
const dinhLuc = (d: Date) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
export const sheetBoLoc = (lc: LuaChonXuat, o: ThongTinXuat): SheetExcel => {
  const tenNd = (k: NoiDung) => DS_NOI_DUNG.find(x => x[0] === k)?.[1] ?? k;
  const bang: OExcel[][] = [
    ['Mục', 'Giá trị'],
    ['Nhóm SAP', o.nhanNhom],
    ['Thời gian', `${o.nhanThoiGian} · tháng ${lc.tu} đến ${lc.den}`],
    ['BTP / TP xuất lại vào lệnh', lc.an ? 'Có gồm' : 'Không gồm (như trang: đã tính ở lệnh BTP)'],
    ['Nội dung', lc.noiDung.map(k => `${tenNd(k)}${o.soDong?.[k] !== undefined ? ` (${o.soDong[k]} dòng)` : ''}`).join('; ')],
    ...(o.boChiTiet ? [['Chi tiết', `Không xuất: ${o.boChiTiet[0]} dòng, quá giới hạn ${o.boChiTiet[1]} dòng — thu hẹp nhóm hoặc tháng`]] : []),
    ['Xuất lúc', dinhLuc(o.luc)],
    ['Số liệu xuất kho tới', o.toi ?? ''],
    ['Nguồn dữ liệu', NGUON_XUAT],
    ['Cách tính', 'Tiêu hao = −(261 + 262): xuất cho lệnh trừ hoàn trả. Hao hụt = −(Z14 + Z15). % hao hụt = hao hụt ÷ (tiêu hao + hao hụt). Số âm ở chi tiết = hoàn trả.'],
    ['Đơn vị', o.coGia ? 'Tiền: triệu đồng. SL theo ĐVT của SAP (mỗi dòng 1 ĐVT).' : 'Không có quyền xem giá: file không có cột tiền; % hao hụt ở sheet nhóm tính theo số dòng chứng từ.'],
  ];
  return { ten: 'Bộ lọc', bang, dauBang: 0 };
};

/** Số dòng dữ liệu (bỏ dòng tiêu đề) của 1 sheet */
export const soDongSheet = (s: SheetExcel): number => s.bang.length - s.dauBang - 1;
