import type { FiveMCategory, VuongMacQuery, VmStatus, VmPriority } from '../../services/vuongMacService';
import { dayKey, CAT_CODE, STATUS_META } from '../VuongMac/model';
import { tomTatDs } from '../VuongMac/locDanhSach';

// ============================================================================
// Bộ lọc danh sách vướng mắc trên mobile — đặt ở màn cha để màn Tổng quan
// có thể mở danh sách với bộ lọc sẵn (vd. bấm "Quá hạn BOT").
// ============================================================================

export type DateMode = 'today' | 'yesterday' | '7d' | '30d' | 'all' | 'custom';
export const DATE_LABELS: Record<DateMode, string> = {
  today: 'Hôm nay', yesterday: 'Hôm qua', '7d': '7 ngày', '30d': '30 ngày', all: 'Mọi ngày', custom: 'Chọn ngày',
};

/** Nhóm trạng thái ở thanh chọn nhanh; notClosed (chưa đóng = chưa xong + chờ xác nhận) không có nút riêng —
 *  chỉ mở từ ô "Việc tôi đã báo" (khớp phép đếm reported), hiện thành chip bỏ được */
export type StatusTab = 'active' | 'waiting' | 'closed' | 'all' | 'notClosed';
export const STATUS_TAB_LABELS: Record<StatusTab, string> = {
  active: 'Chưa xong', waiting: 'Chờ xác nhận', closed: 'Đã đóng', all: 'Tất cả', notClosed: 'Chưa đóng',
};
export const STATUS_TAB_ST: Record<StatusTab, VmStatus[]> = {
  active: ['open', 'doing'], waiting: ['done'], closed: ['closed'], all: [], notClosed: ['open', 'doing', 'done'],
};

export type MineMode = '' | '1' | 'assignee' | 'reporter' | 'confirm';
export const MINE_LABELS: Record<MineMode, string> = {
  '': 'Tất cả', '1': 'Liên quan tôi', assignee: 'Tôi xử lý', reporter: 'Tôi báo', confirm: 'Chờ tôi xác nhận',
};

// Bộ lọc chọn nhiều: mảng rỗng = không lọc (chip "Tất cả"); bấm chip khác để thêm / bỏ
export interface ListFilters {
  tab: StatusTab;
  /** Lọc riêng một số trạng thái trong nhóm (vd. chỉ "Mới") — rỗng = cả nhóm */
  st: VmStatus[];
  cat: FiveMCategory[];
  q: string;
  mine: MineMode;
  due: Array<'overdue' | 'soon'>;
  sort: '' | 'bot' | 'oldest' | 'priority';
  priority: VmPriority[];
  xuong: string[];
  /** Lọc theo tên công trình (tham số congTrinh của API, chỉ so tên công trình — không lẫn nội dung) */
  congTrinh: string[];
  dateMode: DateMode;
  dateFrom: string;
  dateTo: string;
}

export const DEFAULT_FILTERS: ListFilters = {
  tab: 'active', st: [], cat: [], q: '', mine: '', due: [], sort: '', priority: [], xuong: [], congTrinh: [],
  // Mặc định: mọi vướng mắc chưa xong (mọi ngày) — trước chỉ hiện mục tạo trong ngày nên dễ "mất" việc cũ
  dateMode: 'all', dateFrom: '', dateTo: '',
};

/** Ngày tạo từ/đến (YYYY-MM-DD) theo chế độ */
export const dateRange = (mode: DateMode, from: string, to: string): [string, string] => {
  const n = new Date();
  const back = (k: number) => dayKey(new Date(n.getFullYear(), n.getMonth(), n.getDate() - k));
  switch (mode) {
    case 'today': return [back(0), back(0)];
    case 'yesterday': return [back(1), back(1)];
    case '7d': return [back(6), back(0)];
    case '30d': return [back(29), back(0)];
    case 'custom': return [from, to];
    default: return ['', ''];
  }
};

/** Bộ lọc -> tham số API (/api/vuong-mac/all) */
export const toQuery = (f: ListFilters, page: number, pageSize = 30): VuongMacQuery => {
  const [from, to] = dateRange(f.dateMode, f.dateFrom, f.dateTo);
  // Chỉ giữ trạng thái thuộc nhóm đang xem (đổi nhóm mà còn sót trạng thái nhóm khác => cả nhóm)
  const nhom = STATUS_TAB_ST[f.tab];
  const chon = nhom.length ? f.st.filter(s => nhom.includes(s)) : f.st;
  const st = chon.length ? chon : nhom;
  return {
    status: f.tab === 'all' ? 'all' : undefined,
    st: st.length ? st : '',
    category: f.cat, q: f.q.trim(), page, pageSize,
    mine: f.mine, due: f.due, sort: f.sort, priority: f.priority, xuong: f.xuong,
    congTrinh: f.congTrinh.map(c => c.trim()).filter(Boolean), from, to,
  };
};

/** Các bộ lọc "phụ" đang bật (hiện thành chip có thể bỏ) */
export const activeChips = (f: ListFilters): { key: string; label: string; clear: Partial<ListFilters> }[] => {
  const out: { key: string; label: string; clear: Partial<ListFilters> }[] = [];
  if (f.tab === 'notClosed') out.push({ key: 'tab', label: `📂 ${STATUS_TAB_LABELS.notClosed}`, clear: { tab: 'all', st: [] } });
  if (f.mine) out.push({ key: 'mine', label: `👤 ${MINE_LABELS[f.mine]}`, clear: { mine: '' } });
  // Chọn 1 => như cũ ("⏰ Quá hạn BOT"); chọn nhiều => "A, B" hoặc "3 khu vực"
  if (f.st.length) {
    const label = f.st.length === 1 ? `${STATUS_META[f.st[0]].icon} ${STATUS_META[f.st[0]].label}` : tomTatDs(f.st, 'trạng thái', s => STATUS_META[s].label);
    out.push({ key: 'st', label, clear: { st: [] } });
  }
  if (f.due.length) {
    const label = f.due.length > 1 ? '⏰ Quá hạn + sắp đến hạn' : f.due[0] === 'overdue' ? '⏰ Quá hạn BOT' : '⌛ Sắp đến hạn';
    out.push({ key: 'due', label, clear: { due: [] } });
  }
  if (f.cat.length) out.push({ key: 'cat', label: `🏷️ ${tomTatDs(f.cat, 'loại', c => CAT_CODE[c] ?? c)}`, clear: { cat: [] } });
  if (f.priority.length) {
    const label = f.priority.length === 1
      ? (f.priority[0] === 'urgent' ? '🔥 Khẩn' : f.priority[0] === 'high' ? '🔺 Ưu tiên cao' : 'Bình thường')
      : `🔥 ${tomTatDs(f.priority, 'mức', p => (p === 'urgent' ? 'Khẩn' : p === 'high' ? 'Cao' : 'Bình thường'))}`;
    out.push({ key: 'priority', label, clear: { priority: [] } });
  }
  if (f.xuong.length) out.push({ key: 'xuong', label: `🏭 ${tomTatDs(f.xuong, 'khu vực')}`, clear: { xuong: [] } });
  // `__none__` = vướng mắc không xác định được công trình => hiện "Chưa rõ"
  if (f.congTrinh.length) {
    out.push({ key: 'congTrinh', label: `🏗️ ${tomTatDs(f.congTrinh, 'công trình', c => (c === '__none__' ? 'Chưa rõ' : c))}`, clear: { congTrinh: [] } });
  }
  if (f.dateMode !== 'all') {
    const label = f.dateMode === 'custom'
      ? `📅 ${f.dateFrom || '…'} → ${f.dateTo || '…'}`
      : `📅 ${DATE_LABELS[f.dateMode]}`;
    out.push({ key: 'date', label, clear: { dateMode: 'all', dateFrom: '', dateTo: '' } });
  }
  if (f.sort) {
    const label = f.sort === 'bot' ? '↕ Hạn BOT gần nhất' : f.sort === 'oldest' ? '↕ Cũ nhất trước' : '↕ Ưu tiên trước';
    out.push({ key: 'sort', label, clear: { sort: '' } });
  }
  return out;
};
