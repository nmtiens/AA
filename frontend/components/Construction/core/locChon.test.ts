import { describe, expect, it } from 'vitest';
import { batTatLoc, docLocCu, khoaLoc, khopLoc, locMacDinh, tomTatLoc } from './locChon';

describe('locChon — bộ lọc chọn nhiều mục Công trình', () => {
  it('khopLoc: rỗng = tất cả, còn lại theo danh sách', () => {
    expect(khopLoc([], 'A')).toBe(true);
    expect(khopLoc(undefined, 'A')).toBe(true);
    expect(khopLoc(['A', 'B'], 'B')).toBe(true);
    expect(khopLoc(['A', 'B'], 'C')).toBe(false);
  });

  it('batTatLoc: thêm / bỏ, chọn 1 rồi bấm lại = bỏ như cũ', () => {
    expect(batTatLoc(undefined, 'A')).toEqual(['A']);
    expect(batTatLoc(['A'], 'A')).toEqual([]);
    expect(batTatLoc(['A'], 'B')).toEqual(['A', 'B']);
  });

  it('docLocCu: đọc được giá trị 1 chuỗi bản cũ, mảng bản mới, bỏ "(All)" / rỗng / trùng', () => {
    expect(docLocCu('CT A, B')).toEqual(['CT A, B']);   // không tách dấu phẩy trong tên
    expect(docLocCu('(All)', '(All)')).toEqual([]);
    expect(docLocCu('')).toEqual([]);
    expect(docLocCu(null)).toEqual([]);
    expect(docLocCu(['A', 'A', ' B ', '', 3, {}])).toEqual(['A', 'B', '3']);
  });

  it('locMacDinh: null => mặc định khi có trong danh sách, đã chọn thì giữ (kể cả rỗng = tất cả)', () => {
    expect(locMacDinh(null, ['01. ĐANG SX', '02. HOÀN THÀNH'], '01. ĐANG SX')).toEqual(['01. ĐANG SX']);
    expect(locMacDinh(null, ['02. HOÀN THÀNH'], '01. ĐANG SX')).toEqual([]);
    expect(locMacDinh([], ['01. ĐANG SX'], '01. ĐANG SX')).toEqual([]);
    expect(locMacDinh(['02. HOÀN THÀNH'], ['01. ĐANG SX', '02. HOÀN THÀNH'], '01. ĐANG SX')).toEqual(['02. HOÀN THÀNH']);
  });

  it('tomTatLoc: theo số mục chọn', () => {
    expect(tomTatLoc(['2A'])).toBe('2A');
    expect(tomTatLoc(['2A', '3A'])).toBe('2A, 3A');
    expect(tomTatLoc(['2A', '3A', '4A'])).toBe('2A, 3A, 4A');
    expect(tomTatLoc(['2A', '3A', '4A', '5A', '6A'])).toBe('2A, 3A và 3 mục khác');
    expect(tomTatLoc(['2026-11'], v => `T${v.slice(5)}`)).toBe('T11');
  });

  it('khoaLoc: không phụ thuộc thứ tự bấm', () => {
    expect(khoaLoc(['B', 'A'])).toBe(khoaLoc(['A', 'B', 'A']));
    expect(khoaLoc([])).toBe('');
  });
});
