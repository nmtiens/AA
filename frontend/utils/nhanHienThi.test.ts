import { describe, it, expect } from 'vitest';
import { nhanNhomSP, laCotNhomSP, laCotXuongChinh, doiNhanXuongChinh } from './nhanHienThi';

describe('nhanNhomSP', () => {
  it('đổi "01. BÀN" -> "G01. BÀN"', () => {
    expect(nhanNhomSP('01. BÀN')).toBe('G01. BÀN');
    expect(nhanNhomSP('10. CỬA')).toBe('G10. CỬA');
    expect(nhanNhomSP('1. BÀN')).toBe('G01. BÀN');
    expect(nhanNhomSP('02.GHẾ')).toBe('G02. GHẾ');
    expect(nhanNhomSP('11. KHÁC')).toBe('G11. KHÁC');
  });
  it('giữ nguyên giá trị đã chuẩn / không có số đầu', () => {
    expect(nhanNhomSP('G03. TỦ')).toBe('G03. TỦ');
    expect(nhanNhomSP('(Chưa có)')).toBe('(Chưa có)');
    expect(nhanNhomSP('Khác')).toBe('Khác');
    expect(nhanNhomSP('')).toBe('');
    expect(nhanNhomSP(null)).toBe('');
  });
});

describe('cột', () => {
  it('nhận đúng cột', () => {
    expect(laCotNhomSP('phan_loai_nhom_san_pham')).toBe(true);
    expect(laCotNhomSP('PHÂN LOẠI NHÓM SẢN PHẨM')).toBe(true);
    expect(laCotXuongChinh('xuong_chinh')).toBe(true);
    expect(laCotXuongChinh('XƯỞNG CHÍNH')).toBe(true);
    expect(laCotXuongChinh('xuong_phu')).toBe(false);
  });
  it('đổi nhãn xưởng chính', () => {
    expect(doiNhanXuongChinh('XƯỞNG CHÍNH')).toBe('KHU VỰC SẢN XUẤT');
    expect(doiNhanXuongChinh('Xưởng chính')).toBe('Khu vực sản xuất');
    expect(doiNhanXuongChinh('Theo xưởng chính')).toBe('Theo khu vực sản xuất');
  });
});
