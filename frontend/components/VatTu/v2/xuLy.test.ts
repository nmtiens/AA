import { describe, expect, it } from 'vitest';
import type { TongQuanV2 } from '../../../services/vtDatMuaApi';
import * as X from './xuLy';

const d: TongQuanV2 = {
  capNhat: null, homNay: '2026-11-23', coGia: true, goc: '2026-11-01', soMa: 2, veToi: null, tonChot: null, thangTb3: [], xuatTuongLai: null,
  thang: ['2026-10', '2026-11'], nhomD: ['101', '115'], ct: ['', 'CT1'], dvt: ['KG'], ncc: ['', '1 - A'],
  ma: [['11', 'Gỗ', 5, 2, 'KG', 0.4], ['', 'Chưa mã', null, null, '', null]],
  dong: [
    ['1', 10, 2, 0, 0, 1, 5, null, 3, 0, 0, 0, 0, 1, 0],
    ['2', 10, 0, 0, 0, 1, 5, 7, 3, 0, 10, 2, 1, 0, 0],
    ['3', 10, 10, 1, 1, 0, 5, 17, 3, 0, 20, 3, 1, 0, 0],
    ['4', 10, 10, 1, 1, 0, 5, 27, 3, 0, null, 1, 1, 0, 1],
  ],
  pr: { '*': { '2026-11': [10, 10, 20, 9, 18] }, 101: { '2026-11': [1, 2, 3, 4, 5] }, 115: { '2026-11': [9, 8, 17, 4, 5] } },
  ve: { '*': { '2026-11': [40, 10, 40, 30] }, 101: { '2026-11': [10, 5, 10, 8] } },
  nam: {
    '*': [40, 10, 40, 18, 100, 60, 7, 40, 30, 3, 9, 2], 101: [10, 5, 10, 30, 20, 10, 2, 10, 8, 1, 4, 0], 115: [30, 5, 30, 12, 80, 50, 5, 30, 22, 2, 5, 2],
  },
  nccNam: [['1 - A', 40, 40, 30, 10, 4]],
  th: { 101: [10, 2] }, tonKhongNhom: 1,
};
const ds = X.giai(d);

describe('view 2 Đặt – Mua', () => {
  it('giải nén dòng, tuổi, ngày trễ', () => {
    expect(ds[1]).toMatchObject({ ma: '11', nhom: '101', ngayPr: '2026-11-01', han: '2026-11-08', tuoi: 22, treN: 15, t: 'tre', ncc: '1 - A' });
    expect(ds[0]).toMatchObject({ t: 'chuaMua', kg: true, treN: null, tuoi: 20 });
    expect(ds[3]).toMatchObject({ g: 0, mp: true, t: 'dungHen' });
  });
  it('gom mã, nhóm, xếp', () => {
    expect(X.demMa(ds)).toBe(1);
    expect(X.xepLau(ds).map(r => r.pr)).toEqual(['1', '2', '4', '3']);
    expect(X.theoMa(ds).map(r => [r.ma, r.cho, r.ds.length])).toEqual([['', 20, 2], ['11', 10, 2]]);
    const n = X.theoNhom(ds, d);
    expect(n.map(r => r.n)).toEqual(['115', '101']);
    expect(n[1]).toMatchObject({ cm: 1, cm14: 1, tre: 1, treM: 15, kip: 50, th: 10, duDung: 2 });
    expect(n[0].th).toBeNull();
  });
  it('số gộp toàn kho / 1 nhóm / nhiều nhóm', () => {
    expect(X.soNam(d, [])).toEqual({ ve: 40, kip: 10, coHan: 100, muon: 60, dongKhongPo: 7 });
    expect(X.soNam(d, ['101', '115']).muon).toBe(60);
    expect(X.hanThang(d, ['101'], '2026-11')).toMatchObject({ n: 6, muon: 5, bao: 4 });
    expect(X.hanThang(d, ['101', '115'], '2026-11')).toMatchObject({ n: 40, muon: 30, bao: null });
    expect(X.veThang(d, ['999'], '2026-11')).toEqual({ c: 0, kip: 0, coHan: 0, dung: 0 });
    expect(X.ptDu(5, 19)).toBeNull();
    expect(X.ptDu(5, 20)).toBe(25);
  });
  it('27/11: chưa mua – chờ nhu cầu, quá ngày cần, kẹt theo bậc, gấp nhất, sắp về, NCC, năm nay', () => {
    const goc = Date.parse(d.goc), nay = (Date.parse(d.homNay) - goc) / 864e5; // 22
    const x = X.giai({ ...d, dong: [
      ['5', 1, 0, 0, 0, 1, nay - 40, null, 1, 0, 0, 5, 0, 1, 0], // chờ nhu cầu, quá ngày cần 40
      ['6', 1, 0, 0, 0, 1, nay - 3, nay + 2, 1, 0, 50, 1, 1, 0, 0], // chờ về, hạn 2 ngày tới, quá ngày cần 3
      ['7', 1, 0, 0, 0, 1, nay + 1, nay + 9, 1, 0, 5, 1, 1, 0, 0], // hạn sau ngày cần, tuần +1
    ] });
    expect(x.map(r => [r.t, r.canN])).toEqual([['choNhuCau', 40], ['dungHen', 3], ['dungHen', -1]]);
    expect(X.tachDong(x).quaCan.map(r => r.pr)).toEqual(['6']);
    expect(X.tachDong(x).cm).toEqual([]);
    const k = X.ketBaoLau(x);
    expect(k.find(l => l.k === 'choNhuCau')?.v).toEqual([0, 1, 0, 0, 0]); // tuổi PR 22
    expect(k.find(l => l.k === 'quaCan')?.n).toBe(1);
    expect(X.dongGap(x, true).map(r => r.pr)).toEqual(['6']); // chờ nhu cầu SX không tính
    const g = X.giai({ ...d, dong: [
      ['8', 1, 0, 0, 0, 1, nay - 5, null, 1, 0, 0, 0, 0, 1, 0], // chưa mua, quá ngày cần 5
      ['9', 1, 0, 0, 0, 1, nay - 30, null, 1, 0, 0, 0, 0, 1, 0], // chưa mua, quá ngày cần 30
      ['10', 1, 0, 0, 0, 1, nay - 50, nay - 10, 1, 0, 500, 2, 1, 0, 0], // trễ PO, 500 × 50
      ['11', 1, 0, 0, 0, 1, nay - 100, nay - 90, 1, 0, 900, 3, 1, 0, 0], // giữ ở NCC: không tính
      ['12', 1, 0, 0, 0, 1, nay - 2, nay + 5, 1, 0, 9000, 1, 1, 0, 0], // chờ về 9000 × 2
    ] });
    expect(X.dongGap(g, true).map(r => r.pr)).toEqual(['9', '8', '10', '12']);
    expect(X.dongGap(g, true, 2).map(r => r.pr)).toEqual(['9', '10']); // chưa mua tối đa nửa bảng
    expect(X.dongGap(g, true, 3).map(r => r.pr)).toEqual(['9', '8', '10']);
    expect(X.locGap(g).length).toBe(4);
    expect(X.TT_NGAN.nhuCau).toBe('Giữ ở NCC');
    const s = X.sapVe(x);
    expect([s[0].muon.map(r => r.pr), s[1].muon.map(r => r.pr), s[0].kip]).toEqual([['6'], ['7'], []]);
    const n = X.theoNcc(d, x);
    expect(n[0]).toMatchObject({ ten: 'A', x: 75, y: 40, r: 55, tre: 0, kip: 25 });
    expect(X.namNay(d, [])).toMatchObject({ pDung: 75, pKip: 25, tam: 3, ccld: 9, duKhongNgay: 2 });
    expect(X.xuHuong(d, []).at(-1)).toMatchObject({ pDung: 75, pKip: 25 });
    expect([X.laCongTrinh('CT26-083'), X.laCongTrinh('PO26-001 A'), X.laCongTrinh('XDCB'), X.laCongTrinh('SDC XKL')]).toEqual([true, true, false, false]);
    expect(X.tenCt('XDCB')).toBe('Ngoài công trình (XDCB)');
    expect([X.bacTuoi(14), X.bacTuoi(15), X.bacTuoi(91), X.bacTuoi(181), X.bacTuoi(null)]).toEqual([0, 1, 3, 4, 0]);
    const m = X.maTranNhom(d, ds, n => n, true, 1);
    expect(m.map(h => h.n)).toEqual(['115', X.KHAC]);
    expect(m[1].v.at(-1)).toBe(50);
  });
  it('nhỏ', () => {
    expect(X.trungVi([3, null, 1, 2, 4])).toBe(2.5);
    expect(X.trungVi([])).toBeNull();
    expect(X.tenNcc('10000096 - A.P VINA')).toBe('A.P VINA');
    expect(X.tenTb3(['2026-08', '2026-09', '2026-10'])).toBe('T8–T10/26');
    expect(X.chuanMa('00100')).toBe('100');
    expect(X.tenTt('veDu')).toBe('Về đủ');
  });
});
