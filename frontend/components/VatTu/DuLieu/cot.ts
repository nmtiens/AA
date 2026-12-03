// Cột của bảng dòng view 5 (khoá = COT của backend/src/routes/vtDuLieu.ts). Thứ tự = thứ tự hiện; an = mặc định ẩn.
// 27/11/2026 lần 2: mặc định còn 13 cột, thêm Tiền còn lại = SL còn lại × đơn giá; cột số đứng ngay sau Trạng thái.
export type KieuCot = 'chu' | 'so' | 'ngay' | 'tien' | 'nguyen';
export interface CotDl { k: string; ten: string; kieu: KieuCot; an?: true; gia?: true }
export const DS_COT: CotDl[] = [
  { k: 'ma', ten: 'Mã SAP', kieu: 'chu' }, { k: 'ten', ten: 'Tên vật tư', kieu: 'chu' }, { k: 'tt', ten: 'Trạng thái', kieu: 'chu' },
  // Cột trả lời câu hỏi của trang (trễ bao lâu, còn bao nhiêu, treo bao nhiêu tiền) đứng ngay sau trạng thái: 13 cột mặc định
  // với mã 10–12 chữ số không vừa khung 1.081 px, nên cột tra cứu (công trình, PR, PO, ngày) để sau, cuộn ngang mới tới.
  { k: 'tre', ten: 'Số ngày trễ', kieu: 'nguyen' }, { k: 'tuoi', ten: 'Tuổi PR', kieu: 'nguyen' },
  { k: 'yc', ten: 'SL yêu cầu', kieu: 'so', an: true }, { k: 'nhan', ten: 'Đã nhận', kieu: 'so', an: true }, { k: 'conLai', ten: 'Còn lại', kieu: 'so' },
  { k: 'dvt', ten: 'ĐVT', kieu: 'chu' },
  { k: 'donGia', ten: 'Đơn giá', kieu: 'tien', gia: true, an: true }, { k: 'thanhTien', ten: 'Thành tiền', kieu: 'tien', gia: true, an: true },
  { k: 'tienCon', ten: 'Tiền còn lại', kieu: 'tien', gia: true },
  { k: 'loi', ten: 'Lỗi dữ liệu', kieu: 'chu', an: true },
  { k: 'nhom', ten: 'Nhóm', kieu: 'chu', an: true }, { k: 'ct', ten: 'Công trình', kieu: 'chu' }, { k: 'tenCt', ten: 'Tên công trình', kieu: 'chu', an: true },
  { k: 'pr', ten: 'PR', kieu: 'chu' }, { k: 'line', ten: 'Dòng PR', kieu: 'nguyen', an: true }, { k: 'po', ten: 'PO', kieu: 'chu' },
  { k: 'ncc', ten: 'Mã NCC', kieu: 'chu', gia: true, an: true },
  { k: 'ngayPr', ten: 'Ngày PR', kieu: 'ngay' }, { k: 'ngayCan', ten: 'Ngày cần', kieu: 'ngay', an: true }, { k: 'han', ten: 'Hạn giao', kieu: 'ngay' },
  { k: 'ngayDk', ten: 'Ngày dự kiến PMH', kieu: 'ngay', an: true }, { k: 'ngayVe', ten: 'Ngày thực tế về', kieu: 'ngay', an: true },
  { k: 'ngayVeKho', ten: 'Ngày về', kieu: 'ngay', an: true },
  { k: 'khoBao', ten: 'SL kho báo về', kieu: 'so', an: true },
  { k: 'trangThai', ten: 'Trạng thái (file nguồn)', kieu: 'chu', an: true }, { k: 'trangThaiSap', ten: 'Trạng thái SAP', kieu: 'chu', an: true },
  { k: 'ttPo', ten: 'Tình trạng PO', kieu: 'chu', an: true }, { k: 'ghiChuPo', ten: 'Ghi chú tình trạng PO', kieu: 'chu', an: true },
  { k: 'itemNote', ten: 'Item note PR', kieu: 'chu', an: true }, { k: 'teamNote', ten: 'Ghi chú Team PR', kieu: 'chu', an: true },
  { k: 'nguoiYc', ten: 'Người yêu cầu', kieu: 'chu', an: true }, { k: 'nguoiTao', ten: 'Người tạo', kieu: 'chu', an: true },
  { k: 'maNm', ten: 'Mã nhà máy', kieu: 'chu', an: true }, { k: 'codeVl', ten: 'Code vật liệu', kieu: 'chu', an: true },
];
export const cotDuoc = (coGia: boolean): CotDl[] => DS_COT.filter(c => coGia || !c.gia);
export const COT_MAC_DINH = DS_COT.filter(c => !c.an).map(c => c.k);

/** Cột đang hiện từ chuỗi lưu trong trình duyệt; hỏng / trống => mặc định */
export const docCotLuu = (s: string | null): string[] => {
  try {
    const x: unknown = s ? JSON.parse(s) : null;
    const ds = Array.isArray(x) ? DS_COT.map(c => c.k).filter(k => x.includes(k)) : [];
    return ds.length ? ds : COT_MAC_DINH;
  } catch { return COT_MAC_DINH; }
};

const oXuat = (c: CotDl, v: unknown, tenTt: Record<string, string>, tenNhom: (m: string) => string, tenLoi?: (co: number) => string): string | number => {
  if (v === null || v === undefined || v === '') return '';
  if (c.k === 'loi') return tenLoi ? tenLoi(Number(v) || 0) : String(v);
  if (c.k === 'tt') return tenTt[String(v)] ?? String(v);
  if (c.k === 'nhom') return tenNhom(String(v));
  if (c.kieu === 'ngay') {
    const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v));
    return m ? `${m[3]}/${m[2]}/${m[1]}` : String(v);
  }
  const n = c.kieu === 'chu' ? NaN : Number(v);
  if (!Number.isFinite(n)) return String(v);
  return c.kieu === 'tien' ? Math.round(n * 1e6) / 1e6 : n;
};
/** Bảng xuất file: hàng tiêu đề + từng dòng. Số để dạng số, mã / PR / PO dạng chữ, ngày dd/mm/yyyy. */
export const bangXuat = (cot: CotDl[], dong: unknown[][], tenTt: Record<string, string>, tenNhom: (m: string) => string,
  tenLoi?: (co: number) => string): Array<Array<string | number>> => [
  cot.map(c => (c.kieu === 'tien' ? `${c.ten} (triệu đ)` : c.k === 'ncc' ? 'NCC' : c.ten)),
  ...dong.map(d => cot.map((c, i) => oXuat(c, d[i], tenTt, tenNhom, tenLoi))),
];
const NHAY = String.fromCharCode(39);
/** CSV chuẩn (ô có dấu phẩy / nháy / xuống dòng thì bọc nháy); chữ bắt đầu = + - @ thêm dấu nháy đơn để Excel không hiểu là công thức */
export const sangCsv = (b: Array<Array<string | number>>): string => b.map(r => r.map(v => {
  const s = typeof v === 'string' && /^[=+\-@\t]/.test(v) ? NHAY + v : String(v);
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}).join(',')).join('\r\n');
