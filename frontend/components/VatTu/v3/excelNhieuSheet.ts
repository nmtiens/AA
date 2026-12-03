// Tải file .xlsx NHIỀU sheet (chung/xuatBang chỉ 1 sheet) — SheetJS tải động, không kéo vào gói chính.
// Dùng chung cho khối "Dùng cho sản phẩm nào" (TheoSanPham) và hộp Xuất Excel của Tiêu hao (CuaSoXuat).
import type * as XLSXNS from 'xlsx';

/** Ô: số giữ dạng số, Date ghi thành ô ngày (dd/mm/yyyy) */
export type OExcel = string | number | Date | null;
/** 1 sheet: bảng có dòng tiêu đề ở chỉ số dauBang (bộ lọc + độ rộng cột tính từ dòng đó) */
export interface SheetExcel { ten: string; bang: OExcel[][]; dauBang: number }

/** Tên sheet hợp lệ của Excel: bỏ ký tự cấm, tối đa 31 ký tự */
export const tenSheet = (t: string): string => t.replace(/[\\/?*[\]:]/g, ' ').slice(0, 31);

const doDai = (v: OExcel): number => (v instanceof Date ? 10 : String(v ?? '').length);
/** Số ngày Excel đúng nửa đêm theo NGÀY của Date (aoa_to_sheet tự đổi Date theo giờ máy => lệch vài giây ở múi giờ VN: 01/11 00:00:04) */
export const soNgayExcel = (d: Date): number => (Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) - Date.UTC(1899, 11, 30)) / 86400000;
const DINH_NGAY = 'dd/mm/yyyy';

/** Dựng workbook từ các sheet (hàm cũng dùng được ở Node với thư viện xlsx truyền vào) */
export const dungWorkbook = (XLSX: typeof XLSXNS, ds: SheetExcel[]): XLSXNS.WorkBook => {
  const wb = XLSX.utils.book_new();
  for (const s of ds) {
    const ws = XLSX.utils.aoa_to_sheet(s.bang, { dateNF: DINH_NGAY });
    // Ô ngày: ghi lại thành số ngày nguyên (không kèm giây lệch) + định dạng ngày
    s.bang.forEach((h, r) => h.forEach((v, c) => {
      if (v instanceof Date) ws[XLSX.utils.encode_cell({ r, c })] = { t: 'n', v: soNgayExcel(v), z: DINH_NGAY };
    }));
    const dau = s.bang[s.dauBang] ?? [];
    ws['!cols'] = dau.map((_, i) => ({ wch: Math.min(48, s.bang.slice(s.dauBang, s.dauBang + 300).reduce((m, h) => Math.max(m, doDai(h[i] ?? null)), 6) + 2) }));
    if (s.bang.length > s.dauBang + 1 && dau.length) {
      // Bộ lọc chỉ trên phần bảng liền dưới dòng tiêu đề (bảng Tổng hợp có phần đối soát phía dưới)
      let cuoi = s.dauBang;
      while (cuoi + 1 < s.bang.length && (s.bang[cuoi + 1]?.length ?? 0) > 0 && s.bang[cuoi + 1][0] !== 'TỔNG') cuoi += 1;
      ws['!autofilter'] = { ref: XLSX.utils.encode_range({ r: s.dauBang, c: 0 }, { r: cuoi, c: dau.length - 1 }) };
    }
    XLSX.utils.book_append_sheet(wb, ws, tenSheet(s.ten));
  }
  return wb;
};

export const xuatNhieuSheet = async (tenFile: string, ds: SheetExcel[]): Promise<void> => {
  const XLSX = await import('xlsx');
  XLSX.writeFile(dungWorkbook(XLSX, ds), tenFile, { compression: true });
};
