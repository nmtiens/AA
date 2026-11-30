import { describe, it, expect } from 'vitest';
import { chuanChon, docDsMa, docDsTen, ghiDsMa, ghiDsTen, laChonHet, nhanDs, TOI_DA_CHON } from './locCuaSo';

describe('locCuaSo — bộ lọc chọn nhiều của cửa sổ chi tiết', () => {
  it('mã (xưởng / ĐVT / nhóm SP): ghi "A,B" đã sắp xếp, bỏ trùng; 1 giá trị giữ nguyên như cũ', () => {
    expect(ghiDsMa(['3A', '2A', '3A', ' '])).toBe('2A,3A');
    expect(ghiDsMa(['2A'])).toBe('2A');
    expect(ghiDsMa([])).toBe('');
    expect(docDsMa('2A,3A')).toEqual(['2A', '3A']);
    expect(docDsMa('2A')).toEqual(['2A']);
    expect(docDsMa('')).toEqual([]);
    expect(docDsMa(undefined)).toEqual([]);
    // Cùng tập chọn khác thứ tự => cùng chuỗi (khoá cache trùng)
    expect(ghiDsMa(docDsMa('3A,2A'))).toBe(ghiDsMa(docDsMa('2A,3A')));
  });

  it('công trình: 1 tên giữ nguyên (kể cả có dấu phẩy), nhiều tên "A|B|"', () => {
    expect(ghiDsTen(['VILLA A, B'])).toBe('VILLA A, B');
    expect(docDsTen('VILLA A, B')).toEqual(['VILLA A, B']);
    expect(ghiDsTen(['PULL MAN', 'VILLA A, B'])).toBe('PULL MAN|VILLA A, B|');
    expect(docDsTen('PULL MAN|VILLA A, B|')).toEqual(['PULL MAN', 'VILLA A, B']);
    expect(ghiDsTen(['B', 'A'])).toBe(ghiDsTen(['A', 'B']));
    expect(ghiDsTen([])).toBe('');
    expect(docDsTen('')).toEqual([]);
  });

  it('chữ theo lựa chọn: "2A" / "2A, 3A" / "3 xưởng"', () => {
    expect(nhanDs([], 'xưởng')).toBe('');
    expect(nhanDs(['2A'], 'xưởng')).toBe('2A');
    expect(nhanDs(['2A', '3A'], 'xưởng')).toBe('2A, 3A');
    expect(nhanDs(['2A', '3A', '5A'], 'xưởng')).toBe('3 xưởng');
  });

  it('chọn hết = Tất cả (không gửi cả nghìn tên lên URL); quá giới hạn => không áp', () => {
    expect(laChonHet(['B', 'A'], ['A', 'B'])).toBe(true);
    expect(laChonHet(['A'], ['A', 'B'])).toBe(false);
    expect(laChonHet(['A'], ['A'])).toBe(false); // ô 1 mục: tick là lọc thật
    expect(chuanChon(['A', 'B'], ['A', 'B', 'C'])).toEqual(['A', 'B']);
    expect(chuanChon(['A', 'B', 'C'], ['A', 'B', 'C'])).toEqual([]);
    const nhieu = Array.from({ length: TOI_DA_CHON + 1 }, (_, i) => `CT${i}`);
    expect(chuanChon(nhieu, [...nhieu, 'KHAC'])).toBeNull();
    expect(chuanChon(nhieu, nhieu)).toEqual([]);
  });
});
