import { describe, expect, it } from 'vitest';
import { coNgay, gopNgay, ngayDen, trongTien } from './xuLyTheoNgay';

const NGAY = { a: [[1, 10, 4], [3, -2, 6, -1], [23, 5]], b: [[3, 0, 8]], 'd:1': [[2, 1.5]], c: [[4]] };
const D = [{ khoa: 'a' }, { khoa: 'b' }, { khoa: 'd:1' }, { khoa: 'c' }, { khoa: 'khongCo' }];
const ds = gopNgay(D, NGAY, '2026-11', '2026-11-22');

describe('Kho so với SAP theo ngày', () => {
  it('đủ ngày của tháng, ngày chốt', () => {
    expect(ds.map(x => x.ngay)).toEqual(Array.from({ length: 30 }, (_, i) => i + 1));
    expect(gopNgay([], {}, '2028-02', '2028-02-29')).toHaveLength(29);
    expect([ngayDen('2026-11', '2026-11-22'), ngayDen('2026-11', '2026-10-31'), ngayDen('2026-10', '2026-11-03')]).toEqual([22, 0, 31]);
  });
  it('cộng theo ngày, Kho âm, 102, luỹ kế tới ngày chốt và cả tháng', () => {
    expect([ds[2].app, ds[2].sap, ds[2].huy]).toEqual([-2, 14, -1]);
    expect([ds[21].lkApp, ds[21].lkSap, ds[29].lkApp, ds[29].lkSap]).toEqual([9.5, 18, 14.5, 18]);
  });
  it('sau ngày chốt: nét đứt chỉ ở bên có số, nối từ ngày chốt', () => {
    expect([ds[21].duongApp, ds[22].duongApp, ds[21].duongAppSau, ds[22].duongAppSau, ds[23].duongAppSau]).toEqual([9.5, null, 9.5, 14.5, null]);
    expect(ds.every(x => x.duongSapSau === null)).toBe(true);
    expect([ds[21].sau, ds[22].sau]).toEqual([false, true]);
  });
  it('theo dòng đã lọc; ngày không tiền vẫn là có phát sinh; trống', () => {
    expect(gopNgay([{ khoa: 'b' }], NGAY, '2026-11', '2026-11-22')[29].lkSap).toBe(8);
    expect([coNgay(NGAY, 'c', 4), coNgay(NGAY, 'a', 4), coNgay(undefined, 'a', 1)]).toEqual([true, false, false]);
    expect([ds, gopNgay([{ khoa: 'c' }], NGAY, '2026-11', '2026-11-22'), gopNgay(D, undefined, '2026-11', '2026-11-22')].map(trongTien)).toEqual([false, true, true]);
  });
});
