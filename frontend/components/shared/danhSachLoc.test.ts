import { describe, expect, it } from 'vitest';
import {
  batTat, boChonDangHien, boDau, chonHetDangHien, chuanLuaChon, cuaSoAo, docThamSo, docThamSoHash,
  ghiThamSo, hashCoThamSo, locTheoTu, noiPhay, noiTen, tachDanhSach, tomTatChon,
} from './danhSachLoc';

const ds = chuanLuaChon(['CÔNG TRÌNH ĐÀ LẠT', 'Xưởng 1', { code: 'X2', name: 'Xưởng hai' }, { value: 'bo', label: 'Bộ' }]);

describe('chuẩn hoá + tìm', () => {
  it('nhận chuỗi / {code,name} / {value,label}', () => {
    expect(ds.map(o => o.value)).toEqual(['CÔNG TRÌNH ĐÀ LẠT', 'Xưởng 1', 'X2', 'bo']);
    expect(ds[2].label).toBe('Xưởng hai');
  });
  it('tìm không dấu, nhiều từ, theo cả mã', () => {
    expect(boDau('Đà Lạt')).toBe('da lat');
    expect(locTheoTu(ds, 'cong lat').map(o => o.value)).toEqual(['CÔNG TRÌNH ĐÀ LẠT']);
    expect(locTheoTu(ds, 'x2').map(o => o.value)).toEqual(['X2']);
    expect(locTheoTu(ds, '  ')).toBe(ds);
  });
});

describe('chọn', () => {
  it('bật/tắt nhiều và chọn một', () => {
    expect(batTat(['a'], 'b')).toEqual(['a', 'b']);
    expect(batTat(['a', 'b'], 'a')).toEqual(['b']);
    expect(batTat(['a'], 'b', true)).toEqual(['b']);
    expect(batTat(['a'], 'a', true)).toEqual([]);
  });
  it('chọn tất cả / bỏ chọn theo danh sách đang hiện', () => {
    const hien = chuanLuaChon(['b', 'c']);
    expect(chonHetDangHien(['a', 'b'], hien)).toEqual(['a', 'b', 'c']);
    expect(boChonDangHien(['a', 'b', 'c'], hien, true)).toEqual(['a']);
    expect(boChonDangHien(['a', 'b'], hien, false)).toEqual([]);
  });
  it('tóm tắt chữ trên nút', () => {
    const nhan = (v: string) => v.toUpperCase();
    expect(tomTatChon([], nhan)).toBe('Tất cả');
    expect(tomTatChon([], nhan, 'Mọi xưởng')).toBe('Mọi xưởng');
    expect(tomTatChon(['a', 'b'], nhan)).toBe('A, B');
    expect(tomTatChon(['a', 'b', 'c'], nhan)).toBe('3 đã chọn');
  });
  it('cửa sổ ảo', () => {
    expect(cuaSoAo(0, 300, 36, 5000)).toEqual({ dau: 0, cuoi: 17 });
    expect(cuaSoAo(3600, 300, 36, 5000)).toEqual({ dau: 92, cuoi: 117 });
    expect(cuaSoAo(0, 300, 36, 3)).toEqual({ dau: 0, cuoi: 3 });
  });
});

describe('tham số API / URL', () => {
  it('noiPhay / noiTen bỏ rỗng + trùng; tên luôn có "|" cuối', () => {
    expect(noiPhay([' X1', 'X2', 'X1', ''])).toBe('X1,X2');
    expect(noiTen(['A, B', 'C'])).toBe('A, B|C|');
    expect(noiTen(['A, B'])).toBe('A, B|');
    expect(noiTen([])).toBe('');
  });
  it('tách lại đúng cả 2 kiểu + lặp tham số', () => {
    expect(tachDanhSach(noiTen(['A, B', 'C']))).toEqual(['A, B', 'C']);
    expect(tachDanhSach('X1,X2')).toEqual(['X1', 'X2']);
    expect(tachDanhSach(['X1', 'X2,X3'])).toEqual(['X1', 'X2', 'X3']);
    expect(tachDanhSach(null)).toEqual([]);
  });
  it('URLSearchParams: ghi, đọc, rỗng thì xoá', () => {
    const q = new URLSearchParams('a=1');
    ghiThamSo(q, 'ct', ['VILLA A, B', 'C'], 'ten');
    expect(docThamSo(q, 'ct')).toEqual(['VILLA A, B', 'C']);
    ghiThamSo(q, 'ct', []);
    expect(q.has('ct')).toBe(false);
    expect(q.get('a')).toBe('1');
  });
  it('hash của HashRouter', () => {
    const h = hashCoThamSo('#/tong-quan?tab=1', 'xuong', ['X1', 'X2']);
    expect(h).toBe('#/tong-quan?tab=1&xuong=X1%2CX2');
    expect(docThamSoHash(h, 'xuong')).toEqual(['X1', 'X2']);
    expect(hashCoThamSo(h, 'xuong', [])).toBe('#/tong-quan?tab=1');
    expect(hashCoThamSo('', 'x', ['a'])).toBe('#?x=a');
  });
});
