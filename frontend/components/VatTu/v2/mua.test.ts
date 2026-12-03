import { describe, expect, it } from 'vitest';
import type { MuaV2, TongQuanV2 } from '../../../services/vtDatMuaApi';
import * as X from './mua';

const d: MuaV2 = {
  capNhat: null, homNay: '2026-11-30', coGia: true, tu: '2025-12-01', thang: ['2026-10', '2026-11'],
  tong: { tien: 1000, daNhan: 600, soPo: 5, soDong: 9, soMa: 3, soNcc: 2, khongMaDong: 1, khongMaTien: 10 },
  nhom: [['102', 700, 3, 2, 6], ['115', 300, 3, 1, 3]],
  thangNhom: { '*': { '2026-10': [400, 2], '2026-11': [600, 3] }, 102: { '2026-11': [500, 2] }, 115: { '2026-10': [300, 3] } },
  ma: [
    ['11', 'Ván A', '102', 'TẤM', 2, 3, 2, 1, 500, 100, 5_000_000, 0],
    ['12', 'Ván B', '102', 'TẤM', 1, 2, 1, 1, 190, 10, 19_000_000, 1],
    ['21', 'Bản lề', '115', 'CÁI', 3, 3, 3, 2, 300, 1000, 300_000, 1],
  ],
  ncc: [
    ['10000708', '10000708 - VÁN ÉP X', 690, 2, 1, '102', 40, 40, 10, 4, 12.5],
    ['20000001', '20000001 - NƯỚC NGOÀI Y', 300, 3, 2, '115', 10, 10, 9, 1, 3],
  ],
  nccMa: [[0, 0, 2, 500], [1, 1, 1, 190], [1, 2, 3, 300]],
  gia: [
    [0, 4, 4_000_000, 5_000_000, '2025-12-02', '2026-11-01', 1, 0, 3_900_000, 5_000_000],
    [1, 3, 1_000_000, 19_000_000, '2025-12-02', '2026-11-01', 1, 0, 1_000_000, 19_000_000],
    [2, 3, 310_000, 300_000, '2025-12-02', '2026-11-01', 2, 1, 300_000, 310_000],
  ],
  chiSo: {
    quy: ['2025-Q1', '2025-Q2', '2025-Q3', '2025-Q4', '2026-Q1', '2026-Q2', '2026-Q3', '2026-Q4'],
    nhom: { 102: [[90, 10, 3], null, [92, 16, 3], [95, 20, 5], [98, 30, 9], [100, 40, 9], [104.5, 50, 9], [110, 5, 2]] },
  },
};
const L0: X.LocMua = { nhom: [], ma: [] };

describe('đặt mua 12 tháng', () => {
  it('không lọc: thẻ số lấy tổng máy chủ, số NCC = NCC có PO', () => {
    expect(X.tongMua(d, L0)).toMatchObject({ tien: 1000, soPo: 5, soMa: 3, soNcc: 2 });
  });
  it('lọc nhóm: cộng theo nhóm, NCC theo cặp NCC × mã', () => {
    const t = X.tongMua(d, { nhom: ['102'], ma: [] });
    expect(t).toMatchObject({ tien: 700, soPo: 3, soMa: 2, soNcc: 2 });
    expect(X.thangMua(d, { nhom: ['102'], ma: [] })?.map(x => x.tien)).toEqual([0, 500]);
    expect(X.thangMua(d, { nhom: [], ma: ['11'] })).toBeNull();
  });
  it('lọc mã: nhóm gộp lại từ mã', () => {
    expect(X.theoNhomMua(d, { nhom: [], ma: ['11', '21'] })).toEqual([
      { n: '102', tien: 500, soPo: 2, soMa: 1, soDong: 3 }, { n: '115', tien: 300, soPo: 3, soMa: 1, soDong: 3 },
    ]);
  });
  it('xếp nhóm theo tiền / số PO', () => {
    expect(X.xepNhom(X.theoNhomMua(d, L0), 'tien').map(x => x.n)).toEqual(['102', '115']);
    expect(X.xepNhom([{ n: 'a', tien: 9, soPo: 1, soMa: 1, soDong: 1 }, { n: 'b', tien: 1, soPo: 5, soMa: 1, soDong: 1 }], 'po').map(x => x.n)).toEqual(['b', 'a']);
  });
  it('NCC: tên ngắn, nước ngoài, mức tập trung', () => {
    const n = X.theoNcc(d, L0);
    expect(n.map(x => [x.ten, x.ngoai])).toEqual([['VÁN ÉP X', false], ['NƯỚC NGOÀI Y', true]]);
    expect(X.tapTrung(n)).toEqual({ top5: 100, top10: 100, soMoc: 2 });
    expect(X.tapTrung([{ ...n[0], tien: 80 }, { ...n[1], tien: 20 }]).soMoc).toBe(1);
    // lọc nhóm 115: NCC 0 không có mã nhóm 115 => bỏ
    expect(X.theoNcc(d, { nhom: ['115'], ma: [] }).map(x => [x.i, x.tien])).toEqual([[1, 300]]);
  });
  it('giao theo NCC: chỉ NCC đủ dòng, % đúng hạn theo dòng có hạn', () => {
    expect(X.giaoTheoNcc(d).map(x => [x.ten, x.pDung, x.pKip, x.tre])).toEqual([['VÁN ÉP X', 25, 10, 12.5]]);
    expect(X.giaoCuaNcc(d, 1)?.pDung).toBe(90);
    expect(X.maCuaNcc(d, 1).map(x => x.r[0])).toEqual(['21', '12']);
  });
  it('hay mua: mặc định số PO, đổi sang tiền', () => {
    expect(X.hayMua(d, L0, 'po').map(r => r[0])).toEqual(['21', '11', '12']);
    expect(X.hayMua(d, L0, 'tien').map(r => r[0])).toEqual(['11', '21', '12']);
  });
  it('biến động giá: bỏ tỉ lệ ngoài [1/3, 3], tác động = đổi giá × SL, cùng NCC bỏ mã đổi NCC', () => {
    const g = X.bienDongGia(d, L0);
    expect(g.boTiLe).toBe(1);
    expect(g.ds.map(x => x.r[0])).toEqual(['11', '21']);
    expect(g.ds[0].tacDong).toBe(100);
    expect(g.ds[0].pt).toBe(25);
    expect([g.tang, g.giam]).toEqual([1, 1]);
    expect(X.bienDongGia(d, L0, true)).toMatchObject({ boNcc: 1, tang: 1, giam: 0 });
    const kinh = { ...d, ma: d.ma.map(r => (r[0] === '21' ? [...r.slice(0, 2), '110', ...r.slice(3)] as typeof r : r)) };
    expect(X.bienDongGia(kinh, L0).boKinh).toBe(1);
  });
  it('trả thêm so với giá thấp nhất: theo lọc, bỏ kính, xếp theo tiền; bản cũ không có traThem => rỗng', () => {
    const t = { ...d, traThem: [[2, 3, 300_000, 310_000, 1000, 5], [0, 2, 4_000_000, 5_000_000, 100, 50]] as MuaV2['traThem'] };
    expect(X.traThemGia(t, L0)).toMatchObject({ tong: 55, boKinh: 0 });
    expect(X.traThemGia(t, L0).ds.map(x => x.r[0])).toEqual(['11', '21']);
    expect(X.traThemGia(t, { nhom: ['115'], ma: [] }).ds.map(x => x.them)).toEqual([5]);
    const kinh = { ...t, ma: t.ma.map(r => (r[0] === '21' ? [...r.slice(0, 2), '110', ...r.slice(3)] as typeof r : r)) };
    expect(X.traThemGia(kinh, L0)).toMatchObject({ tong: 50, boKinh: 1 });
    expect(X.traThemGia(d, L0).ds).toEqual([]);
  });
  it('chỉ số quý: bỏ quý ít đợt, quý đang chạy không tính vào đổi 1 năm', () => {
    const c = X.chiSoQuy(d, '2026-11-30');
    expect(c?.iDo).toBe(7);
    const n = c!.nhom[0];
    expect(n.v).toEqual([null, null, 92, 95, 98, 100, 104.5, null]);
    expect(n.doi).toBeCloseTo((104.5 / 92 - 1) * 100, 6);
    expect(X.tenQuy('2026-Q3')).toBe('Q3/26');
    expect(X.chiSoQuy({ ...d, chiSo: null }, '2026-11-30')).toBeNull();
  });
  it('chỉ số quý khi lọc kỳ: quý của ngày cuối kỳ là dở trừ khi kỳ kết thúc đúng cuối quý đã qua', () => {
    expect(X.cuoiQuy('2026-07-31')).toBe('2026-09-30');
    expect(X.cuoiQuy('2024-02-10')).toBe('2024-03-31');
    expect(X.cuoiQuy('2026-12-01')).toBe('2026-12-31');
    const k = (den: string) => ({ ...d, ky: { den } as NonNullable<typeof d.ky> });
    expect(X.ngayCatChiSo(d)).toBe('2026-11-30'); // không kỳ: như cũ
    expect(X.ngayCatChiSo(k('2026-07-31'))).toBe('2026-07-31'); // T7 => Q3 bị cắt
    expect(X.ngayCatChiSo(k('2026-09-30'))).toBeNull(); // Q3 đủ
    expect(X.ngayCatChiSo(k('2026-11-30'))).toBe('2026-11-30'); // kỳ tới hôm nay
    // dãy 8 quý kết thúc ở Q4/26: kỳ cắt giữa Q4 => Q4 dở; cắt đúng cuối quý => không quý dở, Q4 là quý đủ cuối
    expect(X.chiSoQuy(d, '2026-10-31')?.iDo).toBe(7);
    const du = X.chiSoQuy(d, null)!;
    expect(du.iDo).toBe(-1);
    expect(du.nhom[0].doi).toBeNull(); // Q4 (null) so Q4 năm trước
  });
  it('giao theo tháng về từ tong-quan', () => {
    const tq = { thang: ['2026-10', '2026-11'], ve: { '*': { '2026-10': [40, 10, 40, 20], '2026-11': [10, 1, 10, 5] } } } as unknown as TongQuanV2;
    const t = X.giaoTheoThang(tq, []);
    expect(t.map(x => x.pDung)).toEqual([50, null]);
    expect(X.giao12(t)).toMatchObject({ c: 50, pDung: 50, pKip: 22 });
  });
});

describe('đặt mua theo kỳ (01/12/2026)', () => {
  const ky = {
    tu: '2026-11-03', den: '2026-11-20', truocTu: '2026-10-16', truocDen: '2026-11-02', buoc: 'd' as const, buocGiao: 'w' as const,
    cotGiao: ['2026-11-03', '2026-11-09', '2026-11-16'],
    tongTruoc: { tien: 800, daNhan: 100, soPo: 4, soDong: 6, soMa: 2, soNcc: 3, khongMaDong: 0, khongMaTien: 0 },
    nhomTruoc: [['102', 500, 2, 1, 3], ['115', 300, 2, 1, 3]] as Array<[string, number, number, number, number]>,
    maTruoc: [['11', '102', 2, 500], ['21', '115', 2, 300]] as Array<[string, string, number, number]>,
    giaoTong: { '*': [[40, 10, 40, 20], [30, 6, 30, 24]], 102: [[25, 5, 25, 10], [0, 0, 0, 0]] } as NonNullable<MuaV2['ky']>['giaoTong'],
    giao: { '*': { '2026-11-03': [20, 5, 20, 10], '2026-11-16': [5, 1, 5, 5] }, 102: { '2026-11-03': [21, 1, 21, 7] } } as NonNullable<MuaV2['ky']>['giao'],
  };
  const dk: MuaV2 = {
    ...d, tu: '2026-11-03', thang: ['2026-11-03', '2026-11-04'], ky,
    ncc: [['10000708', '10000708 - VÁN ÉP X', 690, 2, 1, '102', 40, 40, 10, 4, 12.5, 100, 20, 20, 15], d.ncc[1]],
  };
  it('URL: không kỳ giữ nguyên; có kỳ thêm 4 tham số đúng dấu nối', () => {
    expect(X.themKy('/api/vat-tu/v2/mua', null)).toBe('/api/vat-tu/v2/mua');
    const k = { tu: '2026-10-01', den: '2026-10-31', truocTu: '2026-09-01', truocDen: '2026-09-30' } as Parameters<typeof X.themKy>[1];
    expect(X.themKy('/api/vat-tu/v2/mua', k)).toBe('/api/vat-tu/v2/mua?kyTu=2026-10-01&kyDen=2026-10-31&truocTu=2026-09-01&truocDen=2026-09-30');
    expect(X.themKy('/api/vat-tu/v2/ma-po?ma=11', k)).toBe('/api/vat-tu/v2/ma-po?ma=11&kyTu=2026-10-01&kyDen=2026-10-31&truocTu=2026-09-01&truocDen=2026-09-30');
  });
  it('nhãn cột, cột dở, % so kỳ trước, hôm nay giờ VN', () => {
    expect(X.nhanCot('2026-11-09', 'w')).toBe('09/11');
    expect(['2026-11-30', '2026-12-01', '2026-12-02'].map((t, i) => X.nhanCot(t, 'd', i))).toEqual(['30/11', '01/12', '02']);
    expect(X.nhanCot('2026-11', 'm')).toBe('T11/26');
    expect(X.cotDo(18, true)).toBe(17);
    expect(X.cotDo(18, false)).toBe(-1);
    expect(X.soVoi(120, 100)).toBe(20);
    expect(X.soVoi(5, 0)).toBeNull();
    expect(X.homNayVN(new Date('2026-11-30T17:30:00Z'))).toBe('2026-12-01');
  });
  it('kỳ trước: không lọc = tổng máy chủ; lọc nhóm / mã cộng lại; mặc định null', () => {
    expect(X.tongTruoc(d, L0)).toBeNull();
    expect(X.tongTruoc(dk, L0)).toMatchObject({ tien: 800, soPo: 4, soNcc: 3 });
    expect(X.tongTruoc(dk, { nhom: ['102'], ma: [] })).toMatchObject({ tien: 500, soPo: 2, soMa: 1, soNcc: null });
    expect(X.tongTruoc(dk, { nhom: [], ma: ['21', '99'] })).toMatchObject({ tien: 300, soPo: 2, soMa: 1 });
    expect(X.tongTruoc({ ...dk, coGia: false }, L0)?.soNcc).toBeNull();
    expect(X.maKyTruoc(dk).get('11')).toEqual([2, 500]);
  });
  it('giao theo tuần về trong kỳ + 2 kỳ; % NCC kỳ trước', () => {
    const t = X.giaoTheoCot(dk, []);
    expect(t.map(x => x.t)).toEqual(ky.cotGiao);
    expect(t.map(x => x.pDung)).toEqual([50, null, null]);
    expect(X.giaoTheoCot(dk, ['102'])[0]).toMatchObject({ c: 21, dung: 7 });
    const h = X.giaoHaiKy(dk, []);
    expect([h?.nay.pDung, h?.truoc.pDung]).toEqual([50, 80]);
    expect(X.giaoHaiKy(dk, ['102', '999'])?.truoc.pDung).toBeNull();
    expect(X.giaoHaiKy(d, [])).toBeNull();
    expect(X.dungHanTruoc(dk, 0)).toBe(75);
    expect(X.dungHanTruoc(dk, 1)).toBeNull();
    expect(X.dungHanTruoc(d, 0)).toBeNull();
  });
});
