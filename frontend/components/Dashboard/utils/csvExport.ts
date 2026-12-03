import { DataRow, ColumnDefinition} from '../../../types';
import { parseNumber } from './numberParsers';
import { laCotNhomSP, laCotXuongChinh, nhanNhomSP, NHAN_KHU_VUC_SX_HOA } from '../../../utils/nhanHienThi';

export const rowsToCsvString = (rows: Record<string, any>[]): string => {
  if (!rows || rows.length === 0) return '';
  const headers = Object.keys(rows[0]);
  // Ô bắt đầu bằng = + - @ (hoặc tab / CR) bị Excel / LibreOffice hiểu là công thức (CSV injection): thêm dấu '
  // phía trước và luôn bọc trong dấu nháy kép. Số thuần (kể cả số âm) giữ nguyên để Excel vẫn đọc là số.
  // Cùng quy tắc với csvEscape ở backend/src/routes/stock.ts.
  const escapeCell = (val: any): string => {
    if (val === null || val === undefined) return '';
    let s = String(val);
    const formulaLike = /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s);
    if (formulaLike) s = `'${s}`;
    if (formulaLike || s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };
  const headerLine = headers.map(escapeCell).join(',');
  const dataLines = rows.map(row => headers.map(h => escapeCell(row[h])).join(','));
  return '\uFEFF' + [headerLine, ...dataLines].join('\r\n');
};

// Map DataRow[] (dùng key nội bộ) -> đổi thành label cột hiển thị, đủ tất cả các cột
export const mapRowsToLabeledCsvRows = (data: DataRow[], columns: ColumnDefinition[]): Record<string, any>[] => {
  return data.map(row => {
    const newRow: Record<string, any> = {};
    columns.forEach(col => {
      const v = row[col.key] !== undefined && row[col.key] !== null ? row[col.key] : '';
      // Nhóm SP trong file: "01. BÀN" -> "G01. BÀN" (nhãn cột lấy từ col.label — bảng tên cột chung)
      newRow[col.label || col.key] = laCotNhomSP(col.key) ? nhanNhomSP(v) : v;
    });
    return newRow;
  });
};

export const computeSourceStats = (data: DataRow[], valueKey: string | undefined): { count: number; value: number } => {
  if (!data || data.length === 0) return { count: 0, value: 0 };
  const value = valueKey ? data.reduce((sum, row) => sum + parseNumber(row[valueKey]), 0) : 0;
  return { count: data.length, value };
};

/** Tải 1 chuỗi CSV (đã có BOM) về máy */
export const downloadCsvFile = (fileName: string, csv: string) => {
  const safeName = fileName.replace(/[\\/:*?"<>|\s]+/g, '_');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName.toLowerCase().endsWith('.csv') ? safeName : `${safeName}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};

/**
 * Xuất đúng các dòng/cột đang có trong popup chi tiết (/api/detail).
 * Dùng `columns` để giữ đúng thứ tự cột, vì rowsToCsvString lấy header từ Object.keys(rows[0]).
 * Header đặt giống popup: IN HOA, "_" -> khoảng trắng.
 */
export const exportDetailRowsToCsv = (
  fileName: string,
  columns: string[],
  rows: Record<string, any>[],
) => {
  if (!rows || rows.length === 0 || columns.length === 0) return;
  const labeledRows = rows.map(row => {
    const out: Record<string, any> = {};
    columns.forEach(col => {
      // Nhãn chuẩn 03/12/2026: cột xuong_chinh -> "KHU VỰC SẢN XUẤT"; nhóm SP "01. BÀN" -> "G01. BÀN" (chỉ chữ trong file)
      const tieuDe = laCotXuongChinh(col) ? NHAN_KHU_VUC_SX_HOA : col.toUpperCase().replace(/_/g, ' ');
      out[tieuDe] = laCotNhomSP(col) ? nhanNhomSP(row[col] ?? '') : (row[col] ?? '');
    });
    return out;
  });
  downloadCsvFile(fileName, rowsToCsvString(labeledRows));
};