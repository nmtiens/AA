// API khối "Loại gia công" (nhóm SAP 806) — backend/src/routes/vtGiaCong.ts (02/12/2026).
// Tiền TRIỆU đồng (riêng đơn giá trong `gia` tính bằng ĐỒNG). Mọi i* là chỉ số vào mảng từ điển cùng phản hồi.
// Không có quyền giá: coGia = false, mọi cột tiền = null, ncc = [['', '']] (mọi iNcc = 0), gia = []; số dòng / SL vẫn giữ.
type N = number | null;

/** [khoá loại, tên hiển thị] theo thứ tự ưu tiên luật (13 loại, cuối = 'khac') */
export type LoaiGc = [string, string];

// ---------------------------------------------------------------------------
// GET /api/vat-tu/gc/mua (view 2) — tham số kỳ kyTu, kyDen, truocTu, truocDen như v2/mua (themKy)
// ---------------------------------------------------------------------------
/** [iLoại, iTháng (thang), iNCC, iCT, số dòng (cả dòng chưa PO), tiền dòng có PO (triệu)] — dòng PR không HỦY, ngày PR trong [tu, den] */
export type OMuaGc = [number, number, number, number, number, N];
/** [iLoại, số dòng, tiền dòng có PO (triệu)] — kỳ trước */
export type TruocGc = [number, number, N];
/** Dòng còn chờ về ở mọi ngày PR: [iLoại, iNCC, iCT, số dòng, giá trị còn, dòng trễ (có PO, quá hạn), giá trị còn dòng trễ, dòng chưa PO, ngày PR cũ nhất] */
export type ChoGc = [number, number, number, number, N, number, N, number, string];
/** Đơn giá: [iLoại, thuộc tính ('TEAK F25', 'MINT GREEN'…), ĐVT, iNCC, tháng PR 'YYYY-MM', Σ SL, Σ tiền (ĐỒNG), số dòng, số PO] */
export type GiaGc = [number, string, string, number, string, number, number, number, number];
export interface MuaGc {
  capNhat: string | null; homNay: string; coGia: boolean; loai: LoaiGc[];
  tu: string; den: string; truocTu: string; truocDen: string;
  thang: string[];
  /** [mã NCC, tên]; phần tử 0 = ['', ''] = chưa có NCC */
  ncc: Array<[string, string]>;
  /** mã CT (CTyy-nnn từ trackingno / đuôi tên; không tách được = trackingno nguyên văn); '-' = trackingno trống, tên không có mã */
  ct: string[];
  /** song song ct: trackingno nguyên văn của các dòng thuộc CT ('' = trống => mã lấy từ tên) — để sang Dữ liệu PR/PO (lọc ct = trackingno) */
  ctTk: string[][];
  o: OMuaGc[]; truoc: TruocGc[]; cho: ChoGc[];
  /** 24 tháng tới tháng của den */
  thangGia: string[];
  /** chỉ loại 'say' và 'da'; dòng có PO, SL > 0, tiền > 0 */
  gia: GiaGc[];
  /**
   * Dòng sấy gỗ ghi SL theo dm³ trong [tu, den] mà máy chủ ĐÃ quy đổi về m³ (SL + tiền ÷ 1.000; backend server/heSoGiaVatTu.ts):
   * [số dòng (cả dòng chưa PO), tiền dòng có PO sau quy đổi (triệu; không quyền giá null)]
   */
  quyDoiDm3: [number, N];
  ky: { tu: string; den: string; truocTu: string; truocDen: string } | null;
}

// ---------------------------------------------------------------------------
// GET /api/vat-tu/gc/loai?loai=<khoá | *>&thang=YYYY-MM (view 2) — chi tiết cho cửa sổ bấm loại / ô tháng; tham số kỳ như gc/mua.
// loai '*' = mọi loại; thang: món chỉ PR trong tháng (giao kỳ), dòng chờ chỉ dòng PR trong tháng
// ---------------------------------------------------------------------------
/** Món: [mã ('' = không mã), tên mới nhất, ĐVT, số dòng PR, Σ SL, tiền dòng có PO (triệu), iNCC chính, số NCC, số CT, ngày PR gần nhất, iLoại] */
export type MonGc = [string, string, string, number, number, N, number, number, number, string, number];
/** Dòng còn chờ về: [số PR, dòng PR, số PO ('' = chưa PO), ngày PR, mã, tên, CT, iNCC, SL còn, ĐVT, giá trị còn (triệu), hạn PO, ngày cần, iLoại] */
export type DongChoGc = [string, string, string, string, string, string, string, number, number, string, N, string, string, number];
export interface LoaiGcCt {
  capNhat: string | null; homNay: string; coGia: boolean;
  /** khoá loại hoặc '*' */
  loai: string; tu: string; den: string;
  /** 'YYYY-MM' khi xem 1 tháng; null = cả kỳ */
  thang: string | null;
  ncc: Array<[string, string]>;
  /** tối đa 400 món nhiều tiền nhất; soMon = tổng */
  mon: MonGc[]; soMon: number;
  /** tối đa 1.500 dòng, trễ trước; soCho = tổng */
  cho: DongChoGc[]; soCho: number;
}

// ---------------------------------------------------------------------------
// GET /api/vat-tu/gc/kho?phan=ton|th (view 3 HOẶC 4) — ton: chỉ tồn (trang 4) · th: chỉ tiêu hao (trang 3); phần không hỏi = null
// ---------------------------------------------------------------------------
/** Mã tồn 806: [mã, tên, iLoại, ĐVT, SL, giá trị (triệu), iCT, ngày nhập gần nhất] — xếp giá trị giảm dần */
export type TonGc = [string, string, number, string, number, N, number, string | null];
/** Mã tiêu hao 806: [mã ('' = không mã), tên mới nhất, iLoại, ĐVT] */
export type MaThGc = [string, string, number, string];
/** Tiêu hao (261 + 262 đổi dấu): [iMã, iTháng (th.thang), iCT, giá trị (triệu), SL, số dòng chứng từ] */
export type ThGc = [number, number, number, N, number, number];
export interface KhoGc {
  capNhat: { ton_kho_vt: string | null; xuat_tieu_hao_vt: string | null }; homNay: string; coGia: boolean; loai: LoaiGc[];
  /** dùng chung cho tồn và tiêu hao; tồn có thêm 'KHÔNG MÃ', 'DÙNG CHUNG', 'NHIỀU MÃ'; '-' = trống */
  ct: string[];
  /** null = không có quyền view 4 */
  ton: { chot: string | null; ma: TonGc[] } | null;
  /** null = không có quyền view 3 hoặc chưa có bảng tiêu hao. thang = 24 tháng tới tháng hôm nay */
  th: { thang: string[]; ma: MaThGc[]; o: ThGc[] } | null;
}
