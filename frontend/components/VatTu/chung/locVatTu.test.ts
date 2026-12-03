import { describe, expect, it } from 'vitest';
import { batBac, docLoc, duongView, ghiLoc, locKhiDi, tachLoc, viewTu } from './locVatTu';
import { maMau } from './khai';

describe('bộ lọc trên URL', () => {
  it('đọc / ghi: bỏ khoá lạ và khoá trống, giữ dvt trống', () => {
    expect(docLoc(new URLSearchParams('nhom=101&la=1&tt=&dvt='))).toEqual({ nhom: '101', dvt: '' });
    expect(ghiLoc({ nhom: '-', tt: null, ma: '', tu: 2 }).toString()).toBe('nhom=-&tu=2');
  });
  it('sang view khác: giữ nhóm, ghi tu; đè / bỏ được', () => {
    const l = { nhom: '101', tab: 've', tt: 'tre' };
    expect(locKhiDi(l, 2, 3, { tab: 'ma' })).toEqual({ nhom: '101', tab: 'ma', tu: 2 });
    expect(locKhiDi(l, 2, 1, { ma: '5' }, false)).toEqual({ ma: '5', tu: 2 });
    expect(locKhiDi(l, 2, 2, { nhom: null })).toEqual({ nhom: null });
    expect(locKhiDi(l, 2, 4, { tu: null })).toEqual({ nhom: '101', tu: null });
  });
  it('đường dẫn, view trước', () => {
    expect(duongView(4, { bac: 'B6' })).toBe('/charts/ton-kho-vat-tu?bac=B6');
    expect(duongView(1)).toBe('/ban-vat-tu');
    expect(viewTu({ tu: '2' }, 3)).toBe(2);
    expect(viewTu({ tu: '3' }, 3)).toBeNull();
    expect(viewTu({ tu: 'x' }, 3)).toBeNull();
    expect(tachLoc('101,115')).toEqual(['101', '115']);
    expect(tachLoc(undefined)).toBeNull();
  });
  it('màu: tên trong bảng màu hoặc mã CSS', () => {
    expect(maMau('tre')).toBe('#D64545');
    expect(maMau('#334155')).toBe('#334155');
    expect(maMau(null)).toBe('#94A3B8');
  });
});

describe('chip bậc chọn nhiều (28/11/2026)', () => {
  it('bật / tắt từng bậc, giữ thứ tự B1→B6', () => {
    expect(batBac(undefined, 'B2')).toBe('B2');
    expect(batBac('B2', 'B1')).toBe('B1,B2');
    expect(batBac('B1,B2', 'B1')).toBe('B2');
    expect(batBac('B2', 'B2')).toBeNull();
    expect(batBac('B9,B3', 'B1')).toBe('B1,B3'); // bỏ khoá lạ
  });
});
