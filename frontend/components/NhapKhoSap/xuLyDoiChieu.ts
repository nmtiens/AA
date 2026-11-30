// Hàm thuần dùng chung của trang Đối chiếu nhập kho SAP: tìm bỏ dấu, định dạng.

const boDau = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase();
/** Mọi từ gõ đều có trong chuỗi (bỏ dấu, không phân biệt hoa thường) */
export const khopTim = (tim: string, cot: (string | null | undefined)[]): boolean => {
  const tu = boDau(tim).split(/\s+/).filter(Boolean);
  if (!tu.length) return true;
  const s = boDau(cot.filter(Boolean).join(' '));
  return tu.every(t => s.includes(t));
};

export const fmtSl = (v: number | null | undefined): string =>
  v === null || v === undefined ? '' : v.toLocaleString('en-US', { maximumFractionDigits: 3 });
export const fmtChenh = (v: number | null): string => (v === null || v === 0 ? '' : `${v > 0 ? '+' : ''}${fmtSl(v)}`);
export const fmtThang = (t: string): string => `T${t.slice(5)}/${t.slice(0, 4)}`;
export const fmtLuc = (iso: string | null): string => {
  if (!iso) return '(không rõ)';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '(không rõ)' : d.toLocaleString('vi-VN', {
    timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric',
  });
};
