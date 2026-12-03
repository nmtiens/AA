// ============================================================================
// API VẬT TƯ · VIEW 4 TỒN KHO (backend/src/routes/vtTonKho.ts) — quyền chart_stock_vt. Tiền triệu đồng; không có quyền giá
// => mọi tiền null, trừ giá trị tồn gộp theo nhóm × lần chốt (như trang cũ). Ngày là chuỗi 'YYYY-MM-DD'.
// ============================================================================
export type Ky = 'tuan' | 'thang' | 'nam';
export const DS_KY: Ky[] = ['tuan', 'thang', 'nam'];
/** Cờ của mã (khớp CO ở vtTonKho.ts) */
export const CO = { kd: 1, coX: 2, khongX: 4, moiNhap: 8, chung: 16, trongCT: 32, gt0: 64 } as const;
export type TenCo = keyof typeof CO;
type N = number | null;
/** Bậc tuổi theo ngày nhập gần nhất (khớp tuoiNhap ở vtTonKho.ts). Bậc 3 = trên 1 năm sau khi sang SAP (gồm cả phần nhỏ trên 2 năm) */
export const TUOI = ['Dưới 3 tháng', '3–6 tháng', '6–12 tháng', 'Trên 1 năm', 'Trước SAP'] as const;
export interface TongQuanTon {
  capNhat: string | null; homNay: string; coGia: boolean; chot: string | null; ngay: string[]; moc: Record<Ky, string> | null;
  /** PR mở tính từ ngày này ("vẫn đang mua thêm cho mã tồn lâu") */
  prTu: string;
  coTieuHao: boolean;
  /** Giá trị tồn từng lần chốt: cả kho / theo nhóm. Không có quyền giá: ô nhóm ít mã Ở LẦN CHỐT ĐÓ = null (nhóm giấu mọi lần chốt
   *  thì không có khoá); tonTong khi đó có thể chỉ cộng các ô được trả */
  tonTong: number[]; tonNgay: Record<string, N[]>;
  /** [nhóm, bậc, giá trị, số mã, giá trị tiêu hao 3 tháng] */
  h: Array<[string, string, N, number, N]>;
  /** [nhóm, bậc, tuổi 0–4, giá trị, số mã] */
  ht: Array<[string, string, number, N, number]>;
  /** [kho, số mã, giá trị] lần chốt đang xem (đủ như file tồn); giá trị null = không có quyền giá và kho ít mã */
  kho: Array<[string, number, N]>;
  /** [nhóm, bậc, số mã, giá trị] */
  cy: Record<TenCo, Array<[string, string, number, N]>>;
  thieuChot: string[]; khongCo: string[]; thTuongLai: number;
}

type LoaiBd = 0 | 1 | 2 | 3 | 4;
type DongMaNen = [
  string, string, number, string, N, N, number, number, number, number[] | 0, string, string | null, N, N, number, N, N, number, 0 | 1, N[], N[] | 0, LoaiBd[], N, number,
];
export interface DsMaNen {
  capNhat: string | null; homNay: string; coGia: boolean; chot: string | null; muaTu: string | null;
  nhom: string[]; ct: string[]; ctTen: Record<string, string>; kho: string[]; dong: DongMaNen[];
}
/** 1 mã đang tồn (bac 'B1'…'B6') hoặc đã hết (bac null) */
export interface MaTon {
  ma: string; ten: string; nhom: string; dvt: string; sl: N; gt: N; bac: string | null;
  /** Chỉ số TUOI: 0 ≤ 3 tháng … 4 nhập trước 30/09/2024 — ngày chuyển sang SAP (không rõ ngày thật) */
  tuoi: number;
  /** Kho (Sloc name) */
  kho: string;
  ct: string; nhieuCt: string[]; tenCt: string; nhap: string | null; duDung: N; tb3: N; co: number;
  prCho: N; prMoi: N; prDong: number; daMua: boolean; gtChung: N;
  /** Ở mốc tuần / tháng / đầu năm */
  slTruoc: N[]; gtTruoc: N[];
  /** Biến động so 3 mốc: 1 mới, 2 tăng, 3 giảm, 4 hết */
  loai: LoaiBd[];
}
export interface DsMaTon { coGia: boolean; muaTu: string | null; ctTen: Record<string, string>; kho: string[]; ton: MaTon[]; het: MaTon[] }

export const giaiDsMa = (x: DsMaNen): DsMaTon => {
  const tat: MaTon[] = x.dong.map(d => ({
    ma: d[0], ten: d[1], nhom: x.nhom[d[2]] ?? '-', dvt: d[3], sl: d[4], gt: d[5], bac: d[6] ? `B${d[6]}` : null, tuoi: d[7],
    ct: x.ct[d[8]] ?? '', nhieuCt: d[9] ? d[9].map(i => x.ct[i]) : [], tenCt: d[10], nhap: d[11], duDung: d[12], tb3: d[13], co: d[14],
    prCho: d[15], prMoi: d[16], prDong: d[17], daMua: d[18] === 1, slTruoc: d[19], gtTruoc: d[20] || [null, null, null], loai: d[21], gtChung: d[22], kho: x.kho?.[d[23]] ?? '',
  }));
  return { coGia: x.coGia, muaTu: x.muaTu, ctTen: x.ctTen, kho: x.kho ?? [], ton: tat.filter(m => m.bac), het: tat.filter(m => !m.bac) };
};

export interface DongBienDong { ma: string; ten: string; nhom: string; dvt: string; sl: N; slTruoc: N; gt: N; gtTruoc: N; loai: LoaiBd; ct: string }
export interface BienDong { coGia: boolean; ngay: string; truoc: string; dong: DongBienDong[] }
