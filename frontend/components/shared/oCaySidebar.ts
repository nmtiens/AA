import { useSyncExternalStore } from 'react';

// Chỗ trong menu chính (dưới mục "Hồ sơ công trình") để trang Hồ sơ công trình gắn cây mục vào bằng portal,
// thay cho cột cây riêng trong trang (người dùng chọn phương án B, 26/11/2026). Menu thu nhỏ / máy tính bảng không có chỗ => trang tự hiện cây như cũ.
let oHienTai: HTMLElement | null = null;
const nghe = new Set<() => void>();

/** Gắn vào ref của khung trong menu chính; null khi khung bị gỡ */
export const datOCay = (el: HTMLElement | null) => {
  if (el === oHienTai) return;
  oHienTai = el;
  nghe.forEach(f => f());
};

/** Khung trong menu chính đang có (hoặc null) */
export const useOCay = () => useSyncExternalStore(
  f => { nghe.add(f); return () => { nghe.delete(f); }; },
  () => oHienTai,
  () => null,
);
