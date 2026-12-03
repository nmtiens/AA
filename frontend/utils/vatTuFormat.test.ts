import { describe, expect, it } from 'vitest';
import { catChu, gioVN, lucNgan, mucTuoi, ngayNam, ngayNgan, pt, so, soGon, soLuong, soNgayGiua, thangNgan, tiLe, tien, tienDau, ty } from './vatTuFormat';

describe('số, tiền', () => {
  it('số và tỷ lệ', () => {
    expect(so(12751)).toBe('12,751');
    expect(so(null)).toBe('—');
    expect(so(NaN)).toBe('—');
    expect(soGon(3.14)).toBe('3.1');
    expect(soGon(0)).toBe('0');
    expect(soLuong(2.5)).toBe('2.50');
    expect(pt(45.26)).toBe('45.3%');
    expect(tiLe(1, 0)).toBeNull();
    expect(tiLe(1, 4)).toBe(25);
  });
  it('tiền triệu: từ 999.5 triệu ghi tỷ', () => {
    expect(ty(126300)).toBe('126.3');
    expect(tien(999.4)).toBe('999 triệu');
    expect(tien(999.5)).toBe('1.0 tỷ');
    expect(tien(4.25)).toBe('4.3 triệu');
    expect(tien(null)).toBe('—');
    expect(tienDau(0.4)).toBe('không đổi');
    expect(tienDau(-300)).toBe('−300 triệu');
    expect(tienDau(1200)).toBe('+1.2 tỷ');
  });
});

describe('ngày', () => {
  it('cắt chuỗi, không lệch múi giờ', () => {
    expect(ngayNgan('2026-11-19')).toBe('19/11');
    expect(ngayNam('2026-11-19')).toBe('19/11/26');
    expect(ngayNgan(null)).toBe('—');
    expect(thangNgan('2026-08')).toBe('T8/26');
    expect(soNgayGiua('2026-10-30', '2026-11-02')).toBe(3);
  });
  it('giờ VN và độ tươi', () => {
    expect(gioVN('2026-11-21T18:30:00Z')).toBe('2026-11-22 01:30');
    expect(lucNgan('2026-11-21T11:12:25.149Z')).toBe('21/11 18:12');
    expect(gioVN('sai')).toBeNull();
    const luc = Date.parse('2026-11-23T00:00:00Z');
    expect(mucTuoi('2026-11-22T13:00:00Z', luc)).toBe('moi');
    expect(mucTuoi('2026-11-21T00:00:00Z', luc)).toBe('cu');
    expect(mucTuoi('2026-11-20T23:00:00Z', luc)).toBe('tre');
    expect(mucTuoi(null, luc)).toBe('tre');
  });
  it('cắt chữ', () => {
    expect(catChu('abcdef', 4)).toBe('abc…');
    expect(catChu('abc', 4)).toBe('abc');
  });
});
