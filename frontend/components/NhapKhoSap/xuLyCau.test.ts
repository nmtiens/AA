import { describe, expect, it } from 'vitest';
import type { DongLenh } from '../../services/nhapKhoSapApi';
import { cauHien, chuDau, dungCau, fmtTyDau, lamKhop, lenhLechNhat, soThang, tienXuLy, trucLech } from './xuLyCau';
import { demLoc, KET_QUA, locDong, NHOM_CUA, NHOM_LOC, tinhDem, tinhTongTien } from './xuLyTheoThang';

const dong = (x: Partial<DongLenh>): DongLenh => ({
  ketQua: 'khop', phu: null, ttKhop: 0, ttCho: 0, ttKiem: 0, khoa: '31', lenh: '31', idSap: [], hex: [], ten: 'BÀN', ct: [], tenCt: null, xuong: [],
  dvt: 'SET', dvtApp: [], sap101: 0, sap102: 0, sap: 0, app: 0, chenh: 0, sapSau: 0, appSau: 0, tt: 0, soDong: 1, soCt: 1, ttSau: 0, ttSap: 0, ttSap102: 0, ttSapSau: 0, ...x,
});
let hat = 7;
const ngau = () => { hat = (hat * 48271) % 2147483647; return hat / 2147483647; };
/** Số màn hình ghi, theo 0,01 tỷ */
const ghi = (trieu: number) => (fmtTyDau(trieu).includes('<') ? 0 : Math.round(Number(fmtTyDau(trieu).replace('−', '-').replace(/,/g, '')) * 100));

describe('lý do chênh Kho − SAP', () => {
  it('các lý do cộng đúng chênh (số thật và số ghi), số dòng = nút = bảng (dữ liệu ngẫu nhiên)', () => {
    for (let lan = 0; lan < 300; lan++) {
      const ds = Array.from({ length: Math.floor(ngau() * 60) }, (_, i) => {
        const ketQua = KET_QUA[Math.floor(ngau() * KET_QUA.length)];
        return dong({
          khoa: String(i), ketQua, tt: ngau() * 900 - 200, ttSau: ngau() < 0.2 ? ngau() * 50 : 0, ttSap: ngau() * 900 - 200,
          ...(ketQua === 'khongLenh' ? { lenh: null, ttSap: 0, tt: ngau() * 3 } : {}),
        });
      });
      const c = dungCau(ds)!, h = cauHien(c), t = tinhTongTien(ds)!, dem = tinhDem(ds);
      expect(c.buoc.reduce((s, b) => s + b.chenh, 0)).toBeCloseTo(c.app - c.sap, 6);
      expect(c.app).toBeCloseTo(t.app, 6);
      expect(c.sap).toBeCloseTo(t.sap, 6);
      expect(h.buoc.reduce((s, b) => s + ghi(b.hien), 0)).toBe(ghi(h.chenh));
      // Thẻ Phải xử lý: các lý do con ghi ra cộng đúng dòng Phải xử lý
      const kiem = h.buoc.find(b => b.khoa === 'kiem')!;
      const con = KET_QUA.filter(k => NHOM_CUA[k] === 'kiem' && dem[k]).map(k => ds.reduce((s, d) => s + (d.ketQua === k ? tienXuLy(d) : 0), 0));
      if (con.length) expect(lamKhop(con, kiem.hien).reduce((s, v) => s + ghi(v), 0)).toBe(ghi(kiem.hien));
      expect(c.buoc.reduce((s, b) => s + b.so, 0)).toBe(ds.length);
      for (const b of c.buoc) {
        expect(locDong(ds, { loc: b.khoa, xuong: [], ct: [], tim: '' })).toHaveLength(b.so);
        expect(demLoc(dem, b.khoa)).toBe(b.so);
      }
      // 3 nút nhóm + dòng Kho không có lệnh = Tất cả
      expect(NHOM_LOC.filter(x => x[1]).reduce((s, x) => s + demLoc(dem, x[0]), dem.khongLenh)).toBe(demLoc(dem, 'tatCa'));
    }
  });
  it('chênh hiện = Kho hiện − SAP hiện', () => {
    expect(cauHien(dungCau([dong({ tt: 1014, ttSap: 996 })])!).chenh).toBe(10);
    expect(cauHien(dungCau([dong({ tt: 14, ttSap: 12 })])!).chenh).toBe(2);
    expect(cauHien(dungCau([dong({ tt: 100 + 1e-9, ttSap: 100 })])!).chenh).toBe(0);
  });
  it('không có số lệnh: dòng riêng, ẩn khi tiền rất nhỏ', () => {
    const khoa = (tt: number) => cauHien(dungCau([dong({ tt: 100 }), dong({ ketQua: 'khongLenh', lenh: null, tt })])!).buoc.map(b => b.khoa);
    expect(khoa(20)).toEqual(['boPhan', 'khopNhom', 'choSap', 'kiem', 'khongLenh']);
    expect(khoa(2)).toHaveLength(4);
  });
  it('bụi làm tròn không đổi nhãn Khớp số lượng', () => {
    expect(dungCau([dong({ tt: 100 + 1e-9, ttSap: 100 })])!.buoc[1].phu).toBe('Số lượng bằng nhau, chỉ lệch giá');
    expect(dungCau([dong({ tt: 100, ttSap: 60 })])!.buoc[1].phu).toBe('Số lượng bằng nhau, Kho ghi tiền nhiều hơn');
  });
  it('trục lệch cùng thang hai bên', () => {
    expect(trucLech([60, -30, 10])).toEqual({ khong: (30 / 90) * 100, rong: 90 });
    expect(trucLech([-100, -5]).khong).toBeCloseTo(90.909, 2);
    expect(trucLech([0, 0])).toEqual({ khong: 50, rong: 1 });
  });
  it('số 1 tháng cắt ngày chốt, chưa có tiền SAP', () => {
    expect(soThang({ tt: 100, ttSau: 10, gt: 120, gtSau: 5 })).toEqual({ app: 90, sap: 115, chenh: -25, appDu: 100, sapDu: 120 });
    expect(soThang({ tt: 100, ttSau: 0, gt: null, gtSau: 0 })).toEqual({ app: 100, sap: null, chenh: null, appDu: 100, sapDu: null });
  });
  it('chưa có tiền SAP: không có lý do', () => expect(dungCau([dong({ ttSap: null })])).toBeNull());
  it('lệnh lệch nhất: chỉ phải xử lý, có lệnh, theo |chênh|', () => {
    const ds = [dong({ khoa: 'a', ketQua: 'appNhieu', tt: 5 }), dong({ khoa: 'b', ketQua: 'chiSap', ttSap: 9 }), dong({ khoa: 'c', tt: 99 }),
      dong({ khoa: 'd:1', lenh: null, ketQua: 'khongLenh', tt: 50 }), dong({ khoa: 'e', ketQua: 'daHuy' })];
    expect(lenhLechNhat(ds, 5).map(d => d.khoa)).toEqual(['b', 'a']);
    expect(lenhLechNhat([dong({ khoa: 'x', ketQua: 'appNhieu', ttSap: null, ttKiem: 3 })], 5)).toHaveLength(1);
  });
  it('số có dấu', () => {
    expect([4410, -24730, 3, -3, 0, 8.477].map(fmtTyDau)).toEqual(['+4.41', '−24.73', '+<0.01', '−<0.01', '0.00', '+0.01']);
    expect([0.04, -20.06, 3].map(v => chuDau(v, 1))).toEqual(['0.0', '−20.1', '+3.0']);
  });
});
