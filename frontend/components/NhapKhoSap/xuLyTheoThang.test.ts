import { describe, expect, it } from 'vitest';
import type { DongLenh } from '../../services/nhapKhoSapApi';
import { gopNhom } from './xuLyBieuDo';
import { bangExcel, demLoc, KET_QUA, laTrongThang, locDong, nhanKetQua, nhomLoc, NHOM_LOC, tinhDem, tinhTongTien, ttApp } from './xuLyTheoThang';

const dong = (x: Partial<DongLenh>): DongLenh => ({
  ketQua: 'khop', phu: null, ttKhop: 0, ttCho: 0, ttKiem: 0, khoa: '31', lenh: '31', idSap: ['300001'], hex: ['26'], ten: 'BÀN', ct: ['CT1'], tenCt: 'TÀU', xuong: ['2A'],
  dvt: 'SET', dvtApp: ['SET'], sap101: 1, sap102: 0, sap: 1, app: 1, chenh: 0, sapSau: 0, appSau: 0, tt: 0, soDong: 1, soCt: 1, ttSau: 0, ttSap: 0, ttSap102: 0, ttSapSau: 0, ...x,
});
const MAU = [
  dong({ tt: 100, ttKhop: 100 }), dong({ khoa: '32', ketQua: 'lechThang', tt: 10, ttKhop: 10 }),
  dong({ khoa: '33', ketQua: 'appNhieu', tt: 50, ttKhop: 30, ttCho: 5, ttKiem: 15, xuong: ['3A'] }),
  dong({ khoa: '34', ketQua: 'boPhan', tt: 20, ttCho: 20 }), dong({ khoa: '35', ketQua: 'choSap', tt: 8, ttKhop: 5, ttCho: 3 }),
  dong({ khoa: '36', ketQua: 'chiSap', ten: 'TỦ ĐẦU GIƯỜNG', xuong: [], ct: [], soDong: 0, chenh: -1 }),
  dong({ khoa: 'd:1', lenh: null, ketQua: 'khongLenh', tt: 4, ttKiem: 4, chenh: null }),
];

describe('đối chiếu theo tháng, lệnh', () => {
  it('số đếm từng nút lọc và lý do = số dòng bảng; dòng không có lệnh không thuộc Phải xử lý', () => {
    const t = tinhDem(MAU);
    for (const k of [...NHOM_LOC.map(x => x[0]), ...KET_QUA]) expect(locDong(MAU, { loc: k, xuong: [], ct: [], tim: '' })).toHaveLength(demLoc(t, k));
    expect((['kiem', 'cho', 'khopNhom', 'tatCa'] as const).map(k => demLoc(t, k))).toEqual([2, 2, 2, 7]);
    expect(locDong(MAU, { loc: 'kiem', xuong: [], ct: [], tim: '' }).some(d => !d.lenh)).toBe(false);
    expect([nhomLoc('lechThang'), nhomLoc('boPhan'), nhomLoc('chiSap'), nhomLoc('khongLenh'), nhomLoc('tatCa')]).toEqual(['khopNhom', 'cho', 'kiem', 'tatCa', 'tatCa']);
  });
  it('lọc xưởng, tìm bỏ dấu, xếp theo |chênh tiền|', () => {
    const l = (x: Partial<Parameters<typeof locDong>[1]>) => locDong(MAU, { loc: 'tatCa', xuong: [], ct: [], tim: '', ...x }).map(d => d.khoa);
    expect(l({ xuong: ['3A'] })).toEqual(['33']);
    expect(l({ tim: 'tu dau giuong' })).toEqual(['36']);
    expect(l({}).slice(0, 2)).toEqual(['31', '33']);
    expect(locDong([dong({ khoa: 'a', tt: 900, ttSap: 900.01 }), dong({ khoa: 'b', tt: 1, ttSap: 5 }), dong({ khoa: 'c', tt: 9 })], { loc: 'tatCa', xuong: [], ct: [], tim: '' }).map(d => d.khoa)).toEqual(['c', 'b', 'a']);
    expect(locDong([...MAU, dong({ khoa: '40', ketQua: 'chiSap', ttSap: 500 })], { loc: 'kiem', xuong: [], ct: [], tim: '' })[0].khoa).toBe('40');
  });
  it('chênh là bụi làm tròn thì bằng 0', () => {
    const t = tinhTongTien([dong({ tt: 961.77857769, ttSap: 961.778577 })])!;
    expect([t.chenh, t.pt]).toEqual([0, 0]);
  });
  it('cột Kho / SAP cộng đúng Tổng Kho, Tổng SAP (gồm lệnh chỉ có ở SAP, cắt cùng ngày)', () => {
    const l = [dong({ tt: 100, ttSau: 10, ttSap: 120, ttSap102: -5, ttSapSau: 7 }), dong({ khoa: '2', xuong: ['Plant 2004'], ttSap: 30 })];
    const t = tinhTongTien(l)!;
    expect([t.app, t.sap, t.chenh, t.appSau, t.sapSau]).toEqual([90, 150, -60, 10, 7]);
    for (const theo of ['xuong', 'ct'] as const) {
      const ds = gopNhom(l.map(d => ({ xuong: d.xuong, ct: d.ct, tenCt: d.tenCt, app: ttApp(d), sap: d.ttSap ?? 0, huy: d.ttSap102 ?? 0 })), theo);
      expect([ds.reduce((s, x) => s + x.app, 0), ds.reduce((s, x) => s + x.sap, 0), ds.reduce((s, x) => s + x.huy, 0)]).toEqual([90, 150, -5]);
    }
    expect(tinhTongTien([...l, dong({ ttSap: null })])).toBeNull();
  });
  it('nhãn', () => {
    const n = (x: Partial<DongLenh>) => nhanKetQua(dong(x));
    expect(n({ ketQua: 'choSap', phu: 'choApp' })).toBe('Chờ Kho');
    expect(n({ ketQua: 'choSap', appSau: 1 })).toBe('Chờ SAP');
    expect(n({ ketQua: 'appNhieu', phu: 'sapChuaNhap' })).toBe('Kho nhiều hơn · SAP chưa nhập');
    expect(n({ ketQua: 'daHuy' })).toBe('SAP đã hủy (102)');
  });
  it('cửa sổ lệnh chỉ cộng dòng của tháng đang xem', () => {
    const ds = [{ ngay: '2026-10-31', sl: 52 }, { ngay: '2026-11-01', sl: 16 }, { ngay: null, sl: 1 }];
    expect(ds.filter(x => laTrongThang(x.ngay, '2026-11')).reduce((s, x) => s + x.sl, 0)).toBe(16);
  });
  it('bảng Excel đủ cột', () => {
    const b = bangExcel(MAU);
    expect(b.every(r => r.length === b[0].length)).toBe(true);
  });
});
