// API VIEW 2 Đặt – Mua (backend/src/routes/vtDatMua.ts): tiền triệu đồng, ngày = số ngày kể từ `goc`.
// Không có quyền giá: giá trị dòng / tiêu hao = null, ncc = ['']. Không xem được Tiêu hao: thangTb3 = [], th = {}.
type N = number | null;
/** [PR, dòng, ngày PR, iMã, iNhóm, iCT, ngày cần, hạn, SL còn, iĐVT, giá trị còn (triệu), iTrạng thái, iNCC, chưa có giá, về một phần] */
export type DongV2 = [string | null, N, N, number, number, number, N, N, number, number, N, number, number, 0 | 1, 0 | 1];
/** [mã ('' = chưa có mã), tên, tiêu hao TB 3 tháng (triệu), tồn, ĐVT tồn, đủ dùng (tháng)] */
export type MaV2 = [string, string, N, N, string, N];
export interface TongQuanV2 {
  capNhat: string | null; homNay: string; coGia: boolean; goc: string; soMa: number;
  veToi: string | null; tonChot: string | null; thangTb3: string[]; xuatTuongLai: { soDong: number; ngay: string } | null;
  thang: string[];
  nhomD: string[]; ct: string[]; dvt: string[]; ncc: string[]; ma: MaV2[]; dong: DongV2[];
  /** nhóm ('*' = toàn kho) -> tháng PR -> [hạn ≤ ngày cần, muộn 1–14, muộn > 14, trung vị báo trước, trung vị PR → hạn] */
  pr: Record<string, Record<string, [number, number, number, N, N]>>;
  /** nhóm -> tháng về -> [về đủ, kịp ngày cần, có hạn PO, về ≤ hạn PO] */
  ve: Record<string, Record<string, [number, number, number, number]>>;
  /**
   * nhóm -> năm nay [về đủ, kịp, n để tính trung vị, trung vị PR → về, PR có hạn, hạn muộn hơn ngày cần, đóng không PO (mọi năm),
   * về đủ có hạn PO, về ≤ hạn PO, tạm dừng (mọi năm), CCLD (mọi năm), về đủ không ghi ngày về (mọi năm)]
   */
  nam: Record<string, [number, number, number, N, number, number, number, number, number, number, number, number]>;
  /** NCC giao năm nay ≥ 30 dòng: [NCC, về đủ, có hạn PO, về ≤ hạn PO, kịp ngày cần, trung vị ngày trễ]. Không quyền giá: [] */
  nccNam: Array<[string, number, number, number, number, N]>;
  /** nhóm -> [tiêu hao TB 3 tháng (triệu), đủ dùng (tháng, theo giá trị)]. Không quyền giá: [null, null] (đủ dùng chia ngược ra tiền) */
  th: Record<string, [N, N]>;
  tonKhongNhom: N;
}
export interface LichSuMaV2 { ma: string; ten: string | null; soDong: number; veDu: number; veNam: number; kip: number }

// ---------------------------------------------------------------------------
// /api/vat-tu/v2/mua — đặt mua 12 tháng lăn theo ngày PR (dòng có PO). Tiền TRIỆU, đơn giá ĐỒNG.
// Không quyền giá: tiền / đơn giá / số NCC = null; ncc, nccMa, gia = []; chiSo = null.
// ---------------------------------------------------------------------------
/** [mã, tên, nhóm, ĐVT, số PO, số dòng, số CT, số NCC, tiền (triệu), SL, đơn giá đợt cuối (đồng), iNCC chính] */
export type MaMua = [string, string, string, string, number, number, number, N, N, number, N, N];
/** [khoá NCC, tên, tiền đặt (triệu), số PO, số mã, nhóm chính, dòng về đủ 12 tháng, có hạn PO, về ≤ hạn PO, về ≤ ngày cần, trung vị ngày trễ] */
export type NccMua = [string, string, number, number, number, string | null, number, number, number, number, N, ...NccTruoc];
/** Chỉ khi lọc kỳ: [tiền đặt kỳ trước (triệu), dòng về đủ kỳ trước, có hạn PO, về ≤ hạn PO]; mặc định không có */
export type NccTruoc = [] | [number, number, number, number];
/** [về đủ, kịp ngày cần, có hạn PO, về ≤ hạn PO] */
export type Giao4 = [number, number, number, number];
/** Cột biểu đồ khi lọc kỳ: 'd' ngày 'YYYY-MM-DD' · 'w' tuần (khoá = ngày đầu tuần, thứ Hai; tuần đầu = ngày đầu kỳ) · 'm' tháng 'YYYY-MM' */
export type BuocKy = 'd' | 'w' | 'm';
/** Phần thêm khi gửi tham số kỳ (chung/kyLoc thamSoKy); mặc định không có */
export interface KyMua {
  tu: string; den: string; truocTu: string; truocDen: string;
  buoc: BuocKy; buocGiao: Exclude<BuocKy, 'd'>; cotGiao: string[];
  tongTruoc: MuaV2['tong']; nhomTruoc: Array<[string, N, number, number, number]>;
  /** [mã, nhóm, số PO, tiền (triệu)] kỳ trước */
  maTruoc: Array<[string, string, number, N]>;
  /** nhóm ('*' = mọi nhóm) -> [kỳ, kỳ trước], theo ngày về */
  giaoTong: Record<string, [Giao4, Giao4]>;
  /** nhóm -> cột (cotGiao) -> 4 số, theo ngày về trong kỳ */
  giao: Record<string, Record<string, Giao4>>;
}
/** [iMã, số đợt (PO), giá đợt đầu, giá đợt cuối (đồng), ngày PR đầu, ngày PR cuối, số NCC, đổi NCC, giá thấp nhất, cao nhất] */
export type GiaMua = [number, number, number, number, string, string, number, 0 | 1, number, number];
/** [iMã, số PO, giá thấp nhất, giá cao nhất (đồng), SL, trả thêm (triệu) = Σ tiền − giá thấp nhất × Σ SL]; mã ≥ 2 PO, cao/thấp 1,2–3 lần */
export type TraThem = [number, number, number, number, number, number];
export interface MuaV2 {
  capNhat: string | null; homNay: string; coGia: boolean; tu: string; thang: string[];
  tong: { tien: N; daNhan: N; soPo: number; soDong: number; soMa: number; soNcc: N; khongMaDong: number; khongMaTien: N };
  /** [nhóm, tiền (triệu), số PO, số mã, số dòng] */
  nhom: Array<[string, N, number, number, number]>;
  /** nhóm ('*' = mọi nhóm) -> tháng PR -> [tiền (triệu), số PO] */
  thangNhom: Record<string, Record<string, [N, number]>>;
  ma: MaMua[];
  ncc: NccMua[];
  /** [iNCC, iMã, số PO, tiền (triệu)] */
  nccMa: Array<[number, number, number, number]>;
  gia: GiaMua[];
  /** Thiếu ở bản cũ trong bộ nhớ đệm => coi như [] */
  traThem?: TraThem[];
  /** 8 quý; nhóm -> mỗi quý [chỉ số, số đợt, số mã] */
  chiSo: { quy: string[]; nhom: Record<string, Array<[number, number, number] | null>> } | null;
  /** Chỉ khi lọc kỳ: thang = cột theo ky.buoc, tu = ngày đầu kỳ, mọi số = trong kỳ; giá theo mã = bình quân kỳ so kỳ trước */
  ky?: KyMua;
}
/** [ngày PR, số PO, NCC, SL, đơn giá bình quân (đồng), ngày về, hạn PO, số dòng, công trình] */
export type PoMa = [string, string, string | null, number, N, string | null, string | null, number, string];
export interface MaPoV2 {
  ma: string; ten: string | null; dvt: string; tu: string; coGia: boolean; po: PoMa[];
  /** Chỉ khi lọc kỳ: PO tới `den`; ky = đoạn kỳ để tô PO trong kỳ / kỳ trước */
  den?: string; ky?: { tu: string; den: string; truocTu: string; truocDen: string };
}
