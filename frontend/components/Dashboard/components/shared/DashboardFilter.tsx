import { LocNhieu } from '../../../shared/LocNhieu';

// Giữ tên + props cũ cho các nơi đang dùng; giao diện / hành vi nằm ở components/shared/LocNhieu.tsx
// (ô tìm không dấu, Chọn tất cả / Bỏ chọn, "A, B" / "n đã chọn", Esc, phím, màn chạm, danh sách dài).
interface DashboardFilterProps {
  label: string;
  options: string[];
  selectedValues: string[];
  onChange: (values: string[]) => void;
  singleSelect?: boolean;
  /** Chữ khi chưa chọn gì (mặc định "Tất cả") */
  emptyLabel?: string;
  /** Gọi khi bấm "Bỏ chọn" (không tìm) thay cho onChange([]) */
  onClearAll?: () => void;
  /** Hộp chọn bám mép phải nút (khi nút nằm sát mép phải màn hình) */
  canhPhai?: boolean;
}

export const DashboardFilter = (props: DashboardFilterProps) => <LocNhieu {...props} />;
