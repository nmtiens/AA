import { describe, expect, it } from 'vitest';
import { chuHan, hanVatTu, ngayTrongGhiChu, soNgayToiVn, tinhViec } from './hoSoViec';

const nay = new Date(2026, 10, 25);
const goc = { conBot: 90, botLech: null, conLaiTy: 10, nvl: { so: 0, vt: 0, hm: 0, qua: 0 }, prQua: 0, banVe: { da: 5, tong: 5 }, chenhKho: 0, xuatKhongGia: 0,
  vuongMac: 0, coKhnk: true, ngoaiSheetKhnk: null, thieuKhThangSau: null };

describe('soNgayToiVn', () => {
  it('đọc dd/mm/yyyy và yyyy-mm-dd', () => {
    expect(soNgayToiVn('18/11/2026', nay)).toBe(-7);
    expect(soNgayToiVn('2026-12-01', nay)).toBe(6);
  });
  it('ngày sai kiểu: null, không đoán', () => {
    for (const s of ['11/30/2026', '10->15/11/2026', '', null, '31/02/2026']) expect(soNgayToiVn(s, nay)).toBeNull();
  });
  it('chuHan', () => { expect([chuHan(-7), chuHan(0), chuHan(3)]).toEqual(['trễ 7 ngày', 'hôm nay', 'còn 3 ngày']); });
});

describe('ngày hẹn trong TEAM PR NOTE', () => {
  it('đọc kiểu Mỹ khi phần sau > 12, còn lại ngày/tháng; lấy ngày muộn nhất', () => {
    expect(ngayTrongGhiChu('NCC hẹn 11/30/2026')).toBe('2026-11-30');
    expect(ngayTrongGhiChu('giao 5/12/2026, đợt 2 20/12/2026')).toBe('2026-12-20');
    expect(ngayTrongGhiChu('CCLD')).toBeNull();
    expect(ngayTrongGhiChu('31/02/2026')).toBeNull();
  });
  it('hạn vật tư: ghi chú hẹn muộn hơn thì theo ngày hẹn', () => {
    expect(hanVatTu('15/11/2026', 'hẹn lại 11/30/2026', nay)).toBe(5);
    expect(hanVatTu('15/11/2026', 'đã giao 1/11/2026', nay)).toBe(-10);
    expect(hanVatTu('', 'hẹn 1/12/2026', nay)).toBe(6);
    expect(hanVatTu('', '', nay)).toBeNull();
  });
});

describe('tinhViec', () => {
  it('không có gì cần xử lý', () => { expect(tinhViec(goc)).toEqual([]); });
  it('việc nặng lên trước; không lặp việc chưa có BOT (đã có ô BOT)', () => {
    const ds = tinhViec({ ...goc, conBot: null, banVe: { da: 1, tong: 5 }, chenhKho: 6939, xuatKhongGia: 54, nvl: { so: 14, vt: 9, hm: 9, qua: 3 } });
    expect(ds.map(x => x.nang)).toEqual([true, false, false]);
    expect(ds.some(x => /BOT/.test(x.viec))).toBe(false);
    expect(ds[0]).toMatchObject({ viec: '9 vật tư chưa về đủ (9 hạng mục)', muc_do: '3 quá hạn', phu: '14 dòng: vật tư mua gộp ghi lặp ở nhiều hạng mục' });
    expect(ds.find(x => x.muc === 'thong-tin')).toMatchObject({ viec: 'Tồn trên sổ thiếu so với nhập − xuất', muc_do: '6,94 tỷ', phu: 'Gồm 54 dòng xuất chưa có giá' });
    expect(ds.find(x => x.muc === 'concept')).toMatchObject({ viec: '4 / 5 hạng mục chưa triển khai bản vẽ', muc_do: '80%' });
  });
  it('tồn nhiều hơn nhập − xuất', () => {
    expect(tinhViec({ ...goc, chenhKho: -159.35 })[0]).toMatchObject({ viec: 'Tồn trên sổ nhiều hơn nhập − xuất', muc_do: '0,16 tỷ' });
  });
  it('BOT: số tỷ ở mức độ, không lặp số ngày; BOT lệch ghi rõ nguồn', () => {
    expect(tinhViec({ ...goc, conBot: 10, conLaiTy: 1234.5 })[0]).toMatchObject({ viec: 'Sắp tới BOT, còn hàng chưa nhập kho', muc_do: '1.234,50 tỷ', nang: false });
    expect(tinhViec({ ...goc, conBot: -3 })[0]).toMatchObject({ viec: 'Quá BOT, còn hàng chưa nhập kho', nang: true });
    expect(tinhViec({ ...goc, botLech: 'SX 30/12 · KHNK 30/11' })[0]).toMatchObject({ viec: 'BOT bảng sản xuất khác KHNK', muc_do: 'SX 30/12 · KHNK 30/11' });
  });
  it('không có KHNK: 1 việc kèm số cần nhập, không nhắc từng tháng', () => {
    const ds = tinhViec({ ...goc, conLaiTy: 79.635, coKhnk: false, ngoaiSheetKhnk: '2027', thieuKhThangSau: 'T12/26' });
    expect(ds).toEqual([{ viec: 'Chưa có kế hoạch nhập kho', muc: 'masterplan', tenMuc: 'Masterplan', muc_do: 'cần nhập 79,64 tỷ', nang: true,
      phu: 'Công trình chưa có dòng trong sheet KHNK 2027' }]);
    expect(tinhViec({ ...goc, thieuKhThangSau: 'T12/26' })[0]).toMatchObject({ viec: 'Chưa có kế hoạch nhập kho T12/26', muc_do: 'thiếu' });
  });
  it('công trình đã nhập đủ: không nhắc BOT, kế hoạch', () => {
    expect(tinhViec({ ...goc, conLaiTy: 0, conBot: -20, coKhnk: false, thieuKhThangSau: 'T12/26' })).toEqual([]);
  });
});
