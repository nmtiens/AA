// ============================================================================
// BỘ LỌC CHỌN NHIỀU CỦA DANH SÁCH VƯỚNG MẮC (/api/vuong-mac/all)
// Phần thuần (không đụng DB) để test bằng node --test (test/vuongMacLoc.test.ts).
//   category / loaiTien / priority / due / stage : mã, ngăn bằng dấu phẩy   ?category=man,money
//   handler / congTrinh                            : tên, ngăn bằng "|" (client luôn thêm "|" cuối)
//                                                    — không có "|" => cả chuỗi là 1 tên (client cũ gửi 1 giá trị,
//                                                    tên có dấu phẩy vẫn đúng)
//   Giá trị đặc biệt: handler=__none__ (chưa giao), congTrinh=__none__ (không rõ công trình),
//                     stage=Chưa rõ | __none__, loaiTien=none (M6 chưa phân loại)
// Câu SQL dùng = ANY($n::text[]) có tham số, không nối chuỗi giá trị người dùng.
// ============================================================================
import { docDanhSach } from './locNhieu.js';

export const VM_NONE = '__none__';
export const VM_STAGE_UNKNOWN = 'CHƯA RÕ';

export interface VmLocDanhSach {
  category: string[];
  loaiTien: string[];
  priority: string[];
  due: Array<'overdue' | 'soon'>;
  stage: string[];
  stageChuaRo: boolean;
  handler: string[];
  handlerNone: boolean;
  congTrinh: string[];
  congTrinhNone: boolean;
}

export interface VmLocHopLe {
  categories: readonly string[];
  loaiTien: readonly string[];
  priorities: readonly string[];
}

const MA = { ngan: ',' as const, toiDa: 50 };
const TEN = { ngan: '|' as const, toiDa: 100 };

/** Đọc các bộ lọc chọn nhiều từ req.query; bỏ giá trị không hợp lệ (như bản 1 giá trị cũ) */
export const docLocVuongMac = (q: Record<string, unknown>, hop: VmLocHopLe): VmLocDanhSach => {
  const trongDs = (ds: readonly string[]) => (v: string) => ds.includes(v);
  const category = docDanhSach(q.category, MA).filter(trongDs(hop.categories));
  const loaiTien = docDanhSach(q.loaiTien, MA).filter(v => v === 'none' || hop.loaiTien.includes(v));
  const priority = docDanhSach(q.priority, MA).filter(trongDs(hop.priorities));
  const due = docDanhSach(q.due, MA).filter((v): v is 'overdue' | 'soon' => v === 'overdue' || v === 'soon');
  const stageAll = docDanhSach(q.stage, { ...MA, chuanHoa: v => v.trim().toUpperCase() });
  const stageChuaRo = stageAll.some(v => v === VM_STAGE_UNKNOWN || v === VM_NONE.toUpperCase());
  const stage = stageAll.filter(v => v !== VM_STAGE_UNKNOWN && v !== VM_NONE.toUpperCase());
  const handlerAll = docDanhSach(q.handler, TEN);
  const handlerNone = handlerAll.includes(VM_NONE);
  const handler = [...new Set(handlerAll.filter(v => v !== VM_NONE).map(v => v.toLowerCase()))];
  const ctAll = docDanhSach(q.congTrinh, TEN);
  const congTrinhNone = ctAll.includes(VM_NONE);
  const congTrinh = ctAll.filter(v => v !== VM_NONE);
  return { category, loaiTien, priority, due, stage, stageChuaRo, handler, handlerNone, congTrinh, congTrinhNone };
};

/** Gộp các vế bằng OR; 0 vế => null, 1 vế => chính nó */
export const hoac = (ve: string[]): string | null =>
  !ve.length ? null : ve.length === 1 ? ve[0] : `(${ve.join(' OR ')})`;

/** Loại 6M */
export const dkLoai = (ds: string[], params: unknown[]): string | null => {
  if (!ds.length) return null;
  params.push(ds);
  return `b.category = ANY($${params.length}::text[])`;
};

/**
 * Loại vấn đề tiền (chỉ tác động dòng M6): chỉ áp khi danh sách loại 6M có 'money' (như bản cũ chỉ khi category=money).
 * Chọn M6 + loại khác => dòng loại khác giữ hết, dòng M6 lọc theo loại tiền.
 */
export const dkLoaiTien = (category: string[], loaiTien: string[], params: unknown[]): string | null => {
  if (!category.includes('money') || !loaiTien.length) return null;
  const ve: string[] = [];
  if (loaiTien.includes('none')) ve.push(`(b.chi_tiet IS NULL OR b.chi_tiet->>'loai' IS NULL)`);
  const co = loaiTien.filter(v => v !== 'none');
  if (co.length) { params.push(co); ve.push(`b.chi_tiet->>'loai' = ANY($${params.length}::text[])`); }
  const dk = hoac(ve)!;
  return category.length > 1 ? `(b.category <> 'money' OR ${dk})` : dk;
};

/** Người xử lý (so không phân biệt hoa thường, đã trim) + "Chưa giao" */
export const dkNguoiXuLy = (ds: string[], none: boolean, params: unknown[]): string | null => {
  const ve: string[] = [];
  if (none) ve.push(`COALESCE(TRIM(b.handler), '') = ''`);
  if (ds.length) { params.push(ds); ve.push(`LOWER(TRIM(b.handler)) = ANY($${params.length}::text[])`); }
  return hoac(ve);
};

/** Công đoạn (biểu thức stageExpr do route đưa) + "Chưa rõ" */
export const dkCongDoan = (stageExpr: string, ds: string[], chuaRo: boolean, params: unknown[]): string | null => {
  const ve: string[] = [];
  if (chuaRo) ve.push(`${stageExpr} IS NULL`);
  if (ds.length) { params.push(ds); ve.push(`${stageExpr} = ANY($${params.length}::text[])`); }
  return hoac(ve);
};

/** Mức ưu tiên */
export const dkUuTien = (ds: string[], params: unknown[]): string | null => {
  if (!ds.length) return null;
  params.push(ds);
  return `b.priority = ANY($${params.length}::text[])`;
};
