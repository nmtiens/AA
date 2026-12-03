import { describe, expect, it } from 'vitest';
import type { MaPT, PhanTichKyTH, TongQuanTH } from '../../../services/vtTieuHaoApi';
import { docKyLoc } from '../chung/kyLoc';
import {
  chuKy, chuO, dongCtKy, dongMaKy, dongNhomKy, gopDongNhoKy, gopKy, haiKy, locNgay, matBangKy, moiThang, nhanO, nhomHaoHutKy, nhomXuHuongKy,
  ptDoi, thamSoKyObj, tieuDeKy, xepDongKy,
} from './kyTH';
import { laMaDu, laMaHh, lspTheoNhom, maHaoHut, maXuHuong, ptHhMa } from './phanTich';

const d = { n: { '101': { ten: 'Gỗ' }, '102': { ten: 'Ván' } } } as unknown as Pick<TongQuanTH, 'n'>;
// Quý: 3 ô kỳ trước + 3 ô kỳ
const p: Pick<PhanTichKyTH, 'n' | 'o' | 'chia'> = {
  chia: 3,
  o: [['2026-04-01', '2026-04-30'], ['2026-05-01', '2026-05-31'], ['2026-06-01', '2026-06-30'], ['2026-07-01', '2026-07-31'], ['2026-08-01', '2026-08-31'], ['2026-09-01', '2026-09-30']],
  n: {
    '101': { th: [100, 100, 100, 150, 150, 150], hh: [30, 30, 30, 3, 3, 3], cg: [0, 0, 0, 10, 0, 0], so: 5 },
    '102': { th: [100, 100, 100, 100, 100, 100], hh: [0, 0, 0, 1, 1, 1], cg: [0, 0, 0, 0, 0, 0], so: 3 },
  },
};

describe('bộ lọc kỳ Tiêu hao', () => {
  it('tham số API theo kỳ; không kỳ => {} (URL như cũ)', () => {
    const k = docKyLoc('q:2026-3', '2026-11-30');
    expect(thamSoKyObj(k)).toEqual({ kyTu: '2026-07-01', kyDen: '2026-09-30', truocTu: '2026-04-01', truocDen: '2026-06-30' });
    expect(thamSoKyObj(null)).toEqual({});
    expect(locNgay('2026-10-16', '2026-11-02')).toEqual({ tu: '2026-10', den: '2026-11', ngayTu: '2026-10-16', ngayDen: '2026-11-02' });
  });

  it('nhãn ô ngày / tuần / tháng', () => {
    expect(nhanO(['2026-11-03', '2026-11-03'], 'ngay')).toBe('03/11');
    expect(nhanO(['2026-07-01', '2026-07-31'], 'thang')).toBe('T7/26');
    expect(chuO(['2026-10-27', '2026-11-02'], 'tuan')).toBe('27/10–02/11/2026');
    expect(chuO(['2026-11-01', '2026-11-28'], 'thang')).toBe('T11/2026 (01–28/11)');
    expect(chuO(['2026-07-01', '2026-07-31'], 'thang')).toBe('T7/2026');
  });

  it('cộng nhóm theo ô, 2 kỳ, mặt bằng, quy đổi tháng', () => {
    const g = gopKy(p, ['101']);
    expect(haiKy(g.th, 3)).toEqual({ a: 300, b: 450 });
    expect(gopKy(p, []).th).toEqual([200, 200, 200, 250, 250, 250]);
    expect(matBangKy(g.th, 3).duong).toEqual([100, 100, 100, 150, 150, 150]);
    expect(ptDoi(300, 450)).toBe(50);
    expect(ptDoi(0, 5)).toBeNull();
    expect(Math.round(moiThang(92, '2026-07-01', '2026-09-30'))).toBe(30);
  });

  it('nhóm tăng / giảm so mức chung + hao hụt nhóm trong kỳ (dòng phụ: kỳ trước → kỳ)', () => {
    const chung = ptDoi(600, 750); // +25%
    const xh = nhomXuHuongKy(p, d, chung);
    expect(xh.map(x => [x.m, x.ten, x.h1, x.h2, x.p, x.chenh])).toEqual([['101', 'Gỗ', 300, 450, 50, 25], ['102', 'Ván', 300, 300, 0, -25]]);
    const hh = nhomHaoHutKy(p, d, 0);
    expect(hh[0]).toMatchObject({ m: '101', t12: 450, hh: 9, giamManh: true });
    expect(Math.round(hh[0].p1 ?? 0)).toBe(23);
  });

  it('bảng: nhóm / công trình / mã của kỳ, gộp nhóm nhỏ, xếp theo số trong kỳ', () => {
    const nh = xepDongKy(dongNhomKy(p, []));
    expect(nh.map(r => [r.k, r.t, r.t0, r.hh, r.so, r.s.length])).toEqual([['101', 450, 300, 9, 5, 3], ['102', 300, 300, 3, 3, 3]]);
    const ct = dongCtKy([['CT1', '101', [10, 20], [0, 2], 4], ['CT1', '102', [5, 0], [0, 0], 1], ['-', '101', [1, 1], [0, 0], 1]], ['101']);
    expect(ct.map(r => [r.k, r.t, r.t0, r.hh, r.so])).toEqual([['CT1', 20, 10, 2, 4], ['-', 1, 1, 0, 1]]);
    const ma = dongMaKy([['9', 'A', '101', 'M3', 4, 6, 0, 1, 2, 3, null, null, null, null, null, 0]]);
    expect([ma[0].t, ma[0].t0, ma[0].hh]).toEqual([6, 4, 1]);
    const gop = gopDongNhoKy([...nh, { k: '103', n: '103', s: [1, 1, 1], t: 3, t0: 2, hh: 0, so: 1, con: [] }, { k: '104', n: '104', s: [0, 1, 0], t: 1, t0: 0, hh: 0, so: 1, con: [] }], 10);
    expect(gop.at(-1)).toMatchObject({ k: 'khac', khac: 2, t: 4, t0: 2, s: [1, 2, 1] });
  });

  it('chữ tiêu đề: đổi "12 tháng / nửa sau" sang kỳ; tiêu đề hình chính', () => {
    const k = { nhan: 'Q3/2026', nhanTruoc: 'Q2/2026' };
    expect(chuKy('3 mã tăng nhanh; 2 mã mới xuất hiện ở nửa sau', k)).toBe('3 mã tăng nhanh; 2 mã mới xuất hiện trong Q3/2026');
    expect(chuKy('Đá giữ 88% tiền hao hụt 12 tháng', k)).toBe('Đá giữ 88% tiền hao hụt Q3/2026');
    expect(chuKy('Không có mã đủ dữ liệu (xuất ≥ 9/12 tháng)', k)).toBe('Không có mã đủ dữ liệu (có xuất ở cả 2 kỳ)');
    const f = (v: number) => `${v} tr`;
    expect(tieuDeKy(118, 100, k, f)).toBe('Tiêu hao Q3/2026 118 tr, tăng +18% so Q2/2026 (100 tr)');
    expect(tieuDeKy(101, 100, k, f)).toBe('Tiêu hao Q3/2026 101 tr, gần như không đổi so Q2/2026 (100 tr)');
    expect(tieuDeKy(5, 0, k, f)).toMatch(/không có tiêu hao để so/);
  });

  it('mã dạng kỳ ([trước, kỳ]): đủ dữ liệu = có ở cả 2 kỳ; hao hụt tính trên tiêu hao TRONG KỲ; 12 tháng không đổi', () => {
    const ky = (th: [number, number], hh: number, z: number, sl: [number, number]): MaPT => ['1', 'A', '101', 'KG', th, hh, 0, hh, sl[0], sl[1], z, null, null];
    const a = ky([60, 80], 30, 2, [6, 9]);
    expect(laMaDu(a, 100)).toBe(true);
    expect(laMaDu(ky([0, 140], 0, 0, [0, 9]), 100)).toBe(false);
    expect(laMaDu(ky([2, 140], 0, 0, [1, 900]), 100)).toBe(false); // kỳ trước dưới 5% ngưỡng: mã theo công trình, không phải xu hướng
    expect(Math.round(ptHhMa(a) ?? 0)).toBe(27); // 30 ÷ (80 + 30), không cộng kỳ trước
    expect(laMaHh(a, 50, 2)).toBe(true);
    expect(laMaHh(a, 50, 3)).toBe(false);
    const kq = maXuHuong({ ma: [a], nguong: 100, nguongNhom: 10 }, 25);
    expect(kq.du[0]).toMatchObject({ d1: 60, d2: 80, t12: 140, pSl: 50, chenh: 25, loai: 'nhanh' });
    expect(maHaoHut({ ma: [a], nguong: 999, nguongHh: 50, zCan: 2 }).thuong.length).toBe(1);
    // Dạng 12 tháng giữ luật cũ (9/12 tháng)
    const t12: MaPT = ['2', 'B', '101', 'KG', [...new Array(9).fill(30), 0, 0, 0], 0, 0, 0, 10, 20, 0, null, null];
    expect(laMaDu(t12, 200)).toBe(true);
  });

  it('loại SP của kỳ: lọc nhóm thì th2 = th (trong kỳ), th1 = kỳ trước', () => {
    const ds = lspTheoNhom([{ k: '08. TƯỜNG', th: 600, hh: 5, th1: 260, th2: 600, nhom: [['102', 500, 5, 200], ['101', 100, 0, 60]], ma: [] }], ['102'], true);
    expect([ds[0].th, ds[0].th1, ds[0].th2]).toEqual([500, 200, 500]);
    expect(lspTheoNhom([{ k: 'x', th: 600, hh: 5, th1: 260, th2: 340, nhom: [['102', 500, 5, 200]], ma: [] }], ['102'])[0].th2).toBe(300); // không kỳ: như cũ
  });
});
