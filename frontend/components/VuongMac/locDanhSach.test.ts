import { describe, it, expect } from 'vitest';
import { mocChon, giongMot, tomTatDs, nhanCongTrinh, batTatDs, thanhMang } from './locDanhSach';
import { toQuery, activeChips, DEFAULT_FILTERS } from '../Mobile/listFilters';
import { vuongMacQs } from '../../services/vuongMacService';

describe('locDanhSach (vướng mắc)', () => {
  it('mocChon giữ thứ tự nguồn + thêm giá trị đang chọn còn thiếu', () => {
    expect(mocChon(['2A', '3A'], ['3A', 'X', 'X'])).toEqual(['2A', '3A', 'X']);
    expect(mocChon([], [])).toEqual([]);
  });
  it('giongMot', () => {
    expect(giongMot(['a'], 'a')).toBe(true);
    expect(giongMot(['a', 'b'], 'a')).toBe(false);
    expect(giongMot([], 'a')).toBe(false);
  });
  it('tomTatDs: 1–2 tên, nhiều => số + đơn vị', () => {
    expect(tomTatDs([], 'xưởng')).toBe('');
    expect(tomTatDs(['2A'], 'xưởng')).toBe('2A');
    expect(tomTatDs(['2A', '3A'], 'xưởng')).toBe('2A, 3A');
    expect(tomTatDs(['2A', '3A', '4A'], 'xưởng')).toBe('3 xưởng');
    expect(nhanCongTrinh(['__none__', 'VILLA'], '__none__', 'Chưa rõ')).toBe('Chưa rõ, VILLA');
  });
  it('batTatDs + thanhMang (đọc giá trị cũ 1 chuỗi)', () => {
    expect(batTatDs(['a'], 'b')).toEqual(['a', 'b']);
    expect(batTatDs(['a', 'b'], 'a')).toEqual(['b']);
    expect(thanhMang('')).toEqual([]);
    expect(thanhMang('x')).toEqual(['x']);
    expect(thanhMang(['x', 'x', 'y', 3])).toEqual(['x', 'y']);
    expect(thanhMang(['a', 'z'], ['a', 'b'] as const)).toEqual(['a']);
  });
});

describe('listFilters (app điện thoại)', () => {
  it('mặc định không gửi bộ lọc nào ngoài nhóm trạng thái', () => {
    const q = toQuery(DEFAULT_FILTERS, 1);
    expect(q.st).toEqual(['open', 'doing']);
    expect(vuongMacQs(q).toString()).toBe('st=open%2Cdoing&page=1&pageSize=30');
  });
  it('chọn nhiều => nối phẩy; công trình nối "|"', () => {
    const q = toQuery({ ...DEFAULT_FILTERS, st: ['open'], cat: ['man', 'money'], due: ['overdue', 'soon'], xuong: ['2A', '3A'], congTrinh: ['A, B', 'C'] }, 2);
    const qs = vuongMacQs(q);
    expect(qs.get('st')).toBe('open');
    expect(qs.get('category')).toBe('man,money');
    expect(qs.get('due')).toBe('overdue,soon');
    expect(qs.get('xuong')).toBe('2A,3A');
    expect(qs.get('congTrinh')).toBe('A, B|C|');
  });
  it('trạng thái không thuộc nhóm đang xem bị bỏ', () => {
    expect(toQuery({ ...DEFAULT_FILTERS, tab: 'waiting', st: ['open'] }, 1).st).toEqual(['done']);
  });
  it('chip: chọn 1 như cũ, chọn nhiều thì tóm tắt', () => {
    expect(activeChips({ ...DEFAULT_FILTERS, due: ['overdue'] }).map(c => c.label)).toEqual(['⏰ Quá hạn BOT']);
    expect(activeChips({ ...DEFAULT_FILTERS, xuong: ['2A'] })[0].label).toBe('🏭 2A');
    expect(activeChips({ ...DEFAULT_FILTERS, xuong: ['2A', '3A', '4A'] })[0].label).toBe('🏭 3 khu vực');
    expect(activeChips({ ...DEFAULT_FILTERS, xuong: ['2A', '3A'] })[0].clear).toEqual({ xuong: [] });
  });
});

describe('vuongMacQs (máy tính)', () => {
  it('chuỗi 1 giá trị kiểu cũ gửi nguyên; mảng rỗng không gửi', () => {
    const qs = vuongMacQs({ handler: 'Nguyễn A', congTrinh: [], category: [], stage: ['P001', 'Chưa rõ'] });
    expect(qs.get('handler')).toBe('Nguyễn A');
    expect(qs.has('congTrinh')).toBe(false);
    expect(qs.has('category')).toBe(false);
    expect(qs.get('stage')).toBe('P001,Chưa rõ');
  });
  it('người xử lý nhiều => "|"', () => {
    expect(vuongMacQs({ handler: ['__none__', 'B'] }).get('handler')).toBe('__none__|B|');
  });
});
