import type React from 'react';

// Khai báo chung của 5 view Vật tư: đường dẫn, quyền, màu, bậc tồn (khớp backend/src/server/vatTuChung.ts)
export type SoView = 1 | 2 | 3 | 4 | 5;
export const VIEW_VT: Record<SoView, { ten: string; duong: string; quyen: string }> = {
  1: { ten: 'Danh mục vật tư', duong: '/ban-vat-tu', quyen: 'ban_vat_tu' },
  2: { ten: 'Đặt – Mua', duong: '/vat-tu/dat-mua', quyen: 'materials' },
  3: { ten: 'Tiêu hao', duong: '/vat-tu/tieu-hao', quyen: 'vt_tieu_hao' },
  4: { ten: 'Tồn kho', duong: '/charts/ton-kho-vat-tu', quyen: 'chart_stock_vt' },
  5: { ten: 'Dữ liệu PR/PO', duong: '/materials', quyen: 'materials' },
};
export const DS_VIEW: SoView[] = [1, 2, 3, 4, 5];
/** Quyền xem tiền / đơn giá / NCC (máy chủ cắt; giao diện dùng để đổi bố cục) */
export const QUYEN_GIA = 'materials_view_price';

export const MAU = {
  veDu: '#2E9E5B', dungHen: '#2F6FDE', cho: '#8A94A6', tre: '#D64545', nhuCau: '#E8833A', loi: '#7B5CC4', huy: '#C9CED6',
  /** Màu CỐ ĐỊNH cho 2 thước đo giao hàng ở mọi mục (27/11/2026): đúng hạn PO = xanh dương, kịp ngày cần = xanh lá */
  dungHanPo: '#2F6FDE', kipNgayCan: '#2E9E5B',
  B1: '#A32D2D', B2: '#E07070', B3: '#E8A23A', B4: '#E6D27A', B5: '#7CC08F', B6: '#2E7D4F', xam: '#94A3B8', xanh: '#5B7DB1',
} as const;
export type TenMau = keyof typeof MAU;

/**
 * BỘ MÀU BIỂU ĐỒ (27/11/2026, người dùng chê "quá nhiều màu, khó coi"). Đã chạy validate_palette (skill dataviz):
 *  - VIZ.loai: tối đa 3 màu phân loại, thứ tự cố định (xanh dương → cam → xanh ngọc), qua kiểm tra mù màu mọi cặp;
 *    phần còn lại gộp 'Khác' = VIZ.khac (xám). Xanh ngọc tương phản < 3:1 => phải có nhãn trực tiếp / chú giải.
 *  - VIZ.bac5 / VIZ.bac3: thang 1 màu (xanh dương nhạt → đậm) cho thứ tự: bậc tuổi, khoảng ngày, top 10 / chủ lực / còn lại.
 *  - Trạng thái (đỏ trễ / xanh lá đạt) chỉ dùng đúng nghĩa trạng thái, kèm chữ — không dùng làm "màu thứ 4".
 *  - Nhóm / công trình / NCC trên thanh ngang: MỘT màu (VIZ.mot) — tên đã ở nhãn, màu không mã hoá lại độ dài.
 */
export const VIZ = {
  mot: '#2a78d6',
  loai: ['#2a78d6', '#eb6834', '#1baf7a'] as const,
  /** 6 màu phân loại cho CỘT CHỒNG (chỉ xét cặp kề nhau — validate_palette adjacent: đạt; người dùng muốn 6 nhóm chính
   *  ở Tiêu hao 27/11). 3 màu sau tương phản < 3:1 với nền => luôn kèm chú giải tên nhóm. Không dùng cho biểu đồ chấm / đường. */
  loai6: ['#2a78d6', '#eb6834', '#1baf7a', '#eda100', '#e87ba4', '#008300'] as const,
  khac: '#b8b6ae',
  /** nền nhạt cho phần "còn lại / không đáng chú ý" trong thanh chồng */
  nhat: '#dcdad3',
  bac5: ['#86b6ef', '#5598e7', '#2a78d6', '#1c5cab', '#104281'] as const,
  bac3: ['#86b6ef', '#2a78d6', '#104281'] as const,
  xau: '#d03b3b',
  tot: '#0ca30c',
} as const;
/** Tên màu trong MAU hoặc mã màu CSS */
export type Mau = TenMau | (string & {});
export const maMau = (m: Mau | null | undefined, macDinh: TenMau = 'xam'): string =>
  m ? MAU[m as TenMau] ?? m : MAU[macDinh];
/** Màu chữ ghi TRÊN một mảnh màu: nền sáng (độ sáng tương đối > 0,45) chữ sẫm, nền tối chữ trắng */
export const chuTren = (nen: Mau | null | undefined): string => {
  const h = maMau(nen).replace('#', '');
  if (!/^[0-9a-fA-F]{6}/.test(h)) return '#fff';
  const [r, g, b] = [0, 2, 4].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(c => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45 ? '#0b0b0b' : '#fff';
};

export const BAC = {
  B1: 'Không xuất 12 tháng', B2: 'Không xuất 3 tháng', B3: 'Đủ dùng > 12 tháng', B4: 'Đủ dùng 3–12 tháng',
  B5: 'Đủ dùng 1–3 tháng', B6: 'Sắp hết (< 1 tháng)',
} as const;
export type Bac = keyof typeof BAC;
export const DS_BAC = Object.keys(BAC) as Bac[];

/** Bề rộng khối trên lưới 12 cột (điện thoại / iPad dọc: cả hàng; thẻ số: 2 thẻ / hàng) */
export type Rong = 'c12' | 'c8' | 'c6' | 'c4' | 'c3';
export const LOP_RONG: Record<Rong, string> = {
  c12: 'col-span-12', c8: 'col-span-12 lg:col-span-8', c6: 'col-span-12 lg:col-span-6', c4: 'col-span-12 lg:col-span-4',
  c3: 'col-span-12 sm:col-span-6 lg:col-span-3',
};
export const THE = 'min-w-0 rounded-xl border border-slate-200 bg-white px-4 py-3.5 sm:px-[18px]';
/** Vùng chạm tối thiểu 40px trên màn cảm ứng (điện thoại + iPad); máy tính giữ cỡ của bản mẫu */
export const CHAM = '[@media(pointer:coarse)]:min-h-[40px]';
/** Nút trong ô bảng trên màn cảm ứng: vùng chạm 40 × 40px */
export const CHAM_O = '[@media(pointer:coarse)]:inline-flex [@media(pointer:coarse)]:min-h-[40px] [@media(pointer:coarse)]:min-w-[40px] [@media(pointer:coarse)]:items-center';
export const CHIP = 'inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-[3px] text-xs font-semibold text-slate-700 hover:border-slate-400 [@media(pointer:coarse)]:min-h-[40px]';
export const CHIP_LOC = 'inline-flex items-center gap-1 rounded-full border border-indigo-200 bg-indigo-50 px-2.5 py-[3px] text-xs font-semibold text-indigo-800 hover:border-indigo-400 [@media(pointer:coarse)]:min-h-[40px]';
export const NUT_CHU = 'underline decoration-slate-300 decoration-dotted underline-offset-2 hover:text-blue-700';

/** Gắn chữ giải thích khi rê chuột / chạm / focus (hiện bằng <MeoChuot/> của KhungVatTu) */
export const meo = (chu: string | null | undefined) => (chu ? { 'data-meo': chu } : {});

const laNutCon = (e: React.MouseEvent) => {
  const n = (e.target as Element).closest('button, a, input, select, [role="button"]');
  return !!n && n !== e.currentTarget && e.currentTarget.contains(n);
};
/** Thuộc tính cho phần tử không phải <button> mà bấm được (chuột, chạm, Enter / Cách); bấm nút con thì bỏ qua */
export const bamDuoc = (f: (() => void) | null | undefined, vai: 'button' | null = 'button') => !f ? {} : {
  ...(vai ? { role: vai } : {}),
  tabIndex: 0,
  onClick: (e: React.MouseEvent) => { if (!laNutCon(e)) f(); },
  onKeyDown: (e: React.KeyboardEvent) => {
    if ((e.key === 'Enter' || e.key === ' ') && e.target === e.currentTarget) { e.preventDefault(); f(); }
  },
};
