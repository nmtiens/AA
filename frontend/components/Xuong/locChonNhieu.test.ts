import { describe, it, expect } from 'vitest';
import { khopBatKy, thayNhom, batTat, khopTo, tomTat } from './locChonNhieu';

describe('locChonNhieu (mục Xưởng)', () => {
  it('khopBatKy: rỗng = không lọc, nhiều = OR', () => {
    expect(khopBatKy([], () => false)).toBe(true);
    expect(khopBatKy(['a', 'b'], k => k === 'b')).toBe(true);
    expect(khopBatKy(['a'], k => k === 'b')).toBe(false);
  });
  it('thayNhom chỉ thay mục thuộc nhóm', () => {
    expect(thayNhom(['can_xu_ly', 'chua_tk'], ['dang_chay', 'chua_tk', 'ngoai_kh'], ['ngoai_kh'])).toEqual(['can_xu_ly', 'ngoai_kh']);
    expect(thayNhom(['x'], ['y'], ['z'])).toEqual(['x']);
  });
  it('batTat', () => {
    expect(batTat(['vang'], 'tre_ve')).toEqual(['vang', 'tre_ve']);
    expect(batTat(['vang', 'tre_ve'], 'vang')).toEqual(['tre_ve']);
  });
  it('khopTo: nhiều tổ + chưa xếp tổ', () => {
    expect(khopTo([], 5, 'chua')).toBe(true);
    expect(khopTo(['5', '7'], 7, 'chua')).toBe(true);
    expect(khopTo(['5'], 7, 'chua')).toBe(false);
    expect(khopTo(['chua'], null, 'chua')).toBe(true);
    expect(khopTo(['5'], null, 'chua')).toBe(false);
  });
  it('tomTat', () => {
    expect(tomTat(['2A', '3A'], 'tổ')).toBe('2A, 3A');
    expect(tomTat(['a', 'b', 'c'], 'tổ')).toBe('3 tổ');
  });
});
