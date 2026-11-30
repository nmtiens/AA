import { describe, expect, it } from 'vitest';
import { fmtChenh, fmtThang, khopTim } from './xuLyDoiChieu';

describe('đối chiếu nhập kho SAP', () => {
  it('tìm bỏ dấu', () => {
    expect(khopTim('đá', ['BÀN DA'])).toBe(true);
    expect(khopTim('kinh', ['BÀN ĐÁ', null])).toBe(false);
  });
  it('định dạng', () => {
    expect([fmtChenh(0), fmtChenh(3.3), fmtChenh(-2), fmtThang('2026-11')]).toEqual(['', '+3.3', '-2', 'T11/2026']);
  });
});
