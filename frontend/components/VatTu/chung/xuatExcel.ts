/** 1 cột của file Excel: tên + giá trị ô (null = ô trống) */
export interface CotExcel<R> { ten: string; f: (r: R) => string | number | null | undefined }
export type BangExcel = Array<Array<string | number | null>>;

/** Tải 1 sheet .xlsx từ bảng có dòng tiêu đề (SheetJS tải động — không kéo vào gói chính) */
export async function xuatBang(tenFile: string, sheet: string, bang: BangExcel): Promise<void> {
  const XLSX = await import('xlsx');
  const ws = XLSX.utils.aoa_to_sheet(bang);
  ws['!cols'] = bang[0].map((_, i) => ({ wch: Math.min(50, bang.slice(0, 300).reduce((m, h) => Math.max(m, String(h[i] ?? '').length), 6) + 2) }));
  if (bang.length > 1) ws['!autofilter'] = { ref: XLSX.utils.encode_range({ r: 0, c: 0 }, { r: bang.length - 1, c: bang[0].length - 1 }) };
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, sheet);
  XLSX.writeFile(wb, tenFile, { compression: true });
}
/** Tải danh sách theo cột khai */
export const xuatExcel = <R>(tenFile: string, cot: CotExcel<R>[], dong: R[], sheet = 'Tồn kho'): Promise<void> =>
  xuatBang(tenFile, sheet, [cot.map(c => c.ten), ...dong.map(r => cot.map(c => c.f(r) ?? null))]);
