import { describe, expect, it } from 'vitest';
import { CO, giaiDsMa, type DsMaNen, type TongQuanTon } from '../../../services/vtTonKhoApi';
import {
  chuCtGiu, docLoc4, duongTuan, gopKhac, laMuaThem, laTonLau, locTon, muaThem, soMaChiem, soMucChiem, thangNamKho, tinhTrang, tonTheoCt, tonTheoKho,
  tuoiChot, tuoiNhom,
} from './xuLyTonKho';

const d: TongQuanTon = {
  capNhat: null, homNay: '2026-11-23', coGia: true, chot: '2026-11-19', ngay: ['2026-02-26', '2026-10-29', '2026-11-12', '2026-11-19'],
  moc: { tuan: '2026-11-12', thang: '2026-10-29', nam: '2026-02-26' }, prTu: '2026-08-01', coTieuHao: true,
  tonTong: [2000, 2500, 3000, 3700], tonNgay: { 101: [1000, 1500, 2000, 2200], 106: [1000, 1000, 1000, 1500] },
  h: [['101', 'B1', 200, 2, 0], ['101', 'B5', 2000, 5, 3000], ['106', 'B2', 1100, 3, 0], ['106', 'B1', 400, 2, 0]],
  ht: [['101', 'B1', 0, 50, 1], ['101', 'B1', 4, 150, 1], ['101', 'B5', 1, 2000, 5], ['106', 'B2', 2, 1100, 3], ['106', 'B1', 3, 400, 2]],
  kho: [['KVT Gỗ', 7, 2200], ['KVT Đá', 5, 1500]],
  cy: { kd: [['101', 'B1', 2, 200]], coX: [], khongX: [], moiNhap: [], chung: [], trongCT: [], gt0: [['106', 'B2', 1, 0]] },
  thieuChot: [], khongCo: [], thTuongLai: 0,
};
describe('view 4 — số trang', () => {
  it('mọi nhóm', () => {
    const s = tinhTrang(d, docLoc4({}));
    expect([s.gt, s.ma, s.cy('gt0').n]).toEqual([3700, 12, 1]);
    expect(s.ton).toEqual(d.tonTong);
    expect(s.nhom.map(x => [x.n, x.gt, x.ma])).toEqual([['101', 2200, 7], ['106', 1500, 5]]);
  });
  it('lọc nhóm + bậc', () => {
    const l = docLoc4({ nhom: '101', bac: 'B1', ky: 'x', ma: '0100;7', ct: 'ct26-001' });
    expect(l).toMatchObject({ ky: 'nam', ma: ['100', '7'], ct: ['CT26-001'] });
    const s = tinhTrang(d, l);
    expect([s.gt, s.ma, s.ton[3]]).toEqual([200, 2, 2200]);
  });
  it('không quyền giá: xếp theo số mã; nhóm bị giấu thì không ghi tổng thiếu', () => {
    const s = tinhTrang({ ...d, coGia: false, h: [['101', 'B1', null, 2, null], ['106', 'B2', null, 3, null]] }, docLoc4({}));
    expect(s.nhom.map(x => [x.n, x.ma])).toEqual([['106', 3], ['101', 2]]);
    const an = { ...d, coGia: false, tonNgay: { 101: d.tonNgay[101] } };
    expect(tinhTrang(an, docLoc4({ nhom: '101,106' })).ton).toEqual([null, null, null, null]);
    expect(tinhTrang(an, docLoc4({ nhom: '101' })).ton[3]).toBe(2200);
    const cu = { ...d, coGia: false, tonNgay: { 101: [null, 1500, 2000, 2200], 106: [1000, 1000, 1000, 1500] } };
    expect(tinhTrang(cu, docLoc4({ nhom: '101,106' })).ton).toEqual([null, 2500, 3000, 3700]);
  });
  it('độ tươi, đường tuần chèn tuần thiếu', () => {
    expect(tuoiChot('2026-11-19', '2026-11-23')).toEqual({ ngay: 4, muc: 'tre' });
    expect(duongTuan(['2026-04-23', '2026-05-14'], [1, 2], ['2026-04-30', '2026-05-07']).map(p => p.v)).toEqual([1, null, null, 2]);
  });
  it('tồn lâu năm theo nhóm × tuổi (trên 1 năm = tuổi 3 + trước SAP)', () => {
    const t = tuoiNhom(d, docLoc4({}));
    expect([t.lau, t.lauB1, t.tong, t.tuoi[4]]).toEqual([{ gt: 550, n: 3 }, { gt: 550, n: 3 }, { gt: 3700, n: 12 }, { gt: 150, n: 1 }]);
    expect(t.nhom.find(x => x.n === '106')?.gt).toEqual([0, 0, 1100, 400, 0]);
    const b2 = tuoiNhom(d, docLoc4({ bac: 'B2' }));
    expect([b2.lau.gt, b2.tong.gt, b2.nhom.map(x => x.n)]).toEqual([0, 1100, ['106']]);
  });
});

const nen: DsMaNen = {
  capNhat: null, homNay: '', coGia: true, chot: '2026-11-19', muaTu: null, nhom: ['101'], ct: ['CT26-001', 'CT26-002', 'KHÔNG MÃ', 'NHIỀU MÃ'], ctTen: { 'CT26-001': 'Nhà A' },
  kho: ['KVT Gỗ', 'KVT Đá'],
  dong: [
    ['1', 'a', 0, 'M', 1, 50, 1, 1, 0, 0, '', null, null, null, CO.kd, 0, 0, 0, 1, [null, 1, 1], [null, 5, 5], [1, 2, 2], null, 0],
    ['2', 'b', 0, 'M', 1, 30, 2, 0, 2, 0, 'X', null, null, null, 0, 0, 0, 0, 0, [1, 1, 1], [30, 30, 30], [0, 0, 0], null, 1],
    ['3', 'c', 0, 'M', 1, 20, 2, 2, 3, [0, 1], 'Y', null, null, null, 0, 0, 0, 0, 0, [1, 1, 1], [20, 20, 20], [0, 0, 0], null, 0],
    ['4', 'd', 0, 'M', null, null, 0, 1, -1, 0, '', null, null, null, 0, 0, 0, 0, 0, [1, null, null], [9, null, null], [4, 0, 0], null, -1],
  ],
};
describe('view 4 — danh sách mã', () => {
  const m = giaiDsMa(nen);
  it('giải nén, lọc (tuổi từ, không xuất 12 tháng, kho, công trình)', () => {
    expect([m.ton.length, m.het.length, m.het[0].gtTruoc[0]]).toEqual([3, 1, 9]);
    expect(locTon(m.ton, { ct: ['CT26-001'] }).map(x => x.ma)).toEqual(['1', '3']);
    expect(locTon(m.ton, { ctGoc: ['CT26-001'] }).map(x => x.ma)).toEqual(['1']);
    expect(locTon(m.ton, { tuoiTu: 2 }).map(x => x.ma)).toEqual(['3']);
    expect(locTon(m.ton, { b1: true }).map(x => x.ma)).toEqual(['1']);
    expect(locTon(m.ton, { kho: ['KVT Đá'] }).map(x => x.ma)).toEqual(['2']);
    expect(m.ton.map(x => chuCtGiu(x, m.ctTen))).toEqual(['CT26-001 Nhà A', 'Không mã CT: X', '2 mã CT: CT26-001, CT26-002']);
  });
  it('tồn các loại theo kho / công trình (dòng đặc biệt xám ở cuối); gộp phần còn lại', () => {
    expect(tonTheoKho(m.ton, true)).toEqual([{ k: 'KVT Gỗ', v: 70, n: 2 }, { k: 'KVT Đá', v: 30, n: 1 }]);
    expect(tonTheoKho(m.ton, false)[0].v).toBe(2);
    expect(tonTheoCt(m.ton, true)).toEqual([{ k: 'CT26-001', v: 50, n: 1 }, { k: 'KHÔNG MÃ', v: 30, n: 1, xam: true }, { k: 'NHIỀU MÃ', v: 20, n: 1, xam: true }]);
    const g = gopKhac([5, 4, 3, 2, 1].map(v => ({ k: String(v), v, n: 1 })), 2, 'nhóm');
    expect(g.map(x => [x.k, x.v, x.khac ?? null])).toEqual([['5', 5, null], ['4', 4, null], ['3 nhóm khác', 6, ['3', '2', '1']]]);
    expect(gopKhac([{ k: 'a', v: 1, n: 1 }, { k: 'b', v: 1, n: 1 }], 1, 'x').length).toBe(2); // còn đúng 1 dòng thì không gộp
    expect([soMaChiem(m.ton), soMucChiem([60, 30, 10]), soMucChiem([50, 30, 20])]).toEqual([2, 2, 2]);
  });
  it('tồn lâu + vẫn đang mua thêm (mã nhập trong 3 tháng không tính); tháng nằm kho', () => {
    expect([laTonLau({ tuoi: 2 }), laTonLau({ tuoi: 3 }), laTonLau({ tuoi: 4 })]).toEqual([false, true, true]);
    const c = [
      { bac: 'B1', tuoi: 0, prDong: 2 }, { bac: 'B2', tuoi: 1, prDong: 1 }, { bac: 'B3', tuoi: 2, prDong: 1 }, { bac: 'B4', tuoi: 3, prDong: 1 },
      { bac: 'B1', tuoi: 1, prDong: 1 }, { bac: 'B3', tuoi: 2, prDong: 0 },
    ];
    expect(c.map(laMuaThem)).toEqual([false, false, true, true, true, false]);
    const x = { ...m.ton[0], bac: 'B1', tuoi: 0, prDong: 1, prMoi: 9 }, y = { ...m.ton[0], ma: 'y', bac: 'B1', tuoi: 3, prDong: 1, prMoi: 5 };
    const r = muaThem([x, y]);
    expect([r.n, r.gt, r.ds.map(z => z.ma)]).toEqual([1, 5, ['y']]);
    expect(Math.round(thangNamKho('2026-05-19', '2026-11-19') ?? 0)).toBe(6);
  });
});
