import { describe, expect, it } from 'vitest';
import { dauTuan, docMoc, keHoachCu, soSanhThang } from './soSanhThang';

const k = (loai: string, hex: string, gia_tri: number, thang = 11) => ({ loai, nam: 2026, thang, hex, ten_hang_muc: `HM ${hex}`, gia_tri });
const n = (hex: string | null, gia_tri: number, ngay = '2026-11-20') => ({ ngay, hex, hang_muc: 'x', gia_tri });

describe('soSanhThang', () => {
  it('gom theo HEX, tách tháng / tuần / nhập, xếp nhóm', () => {
    const kq = soSanhThang([k('THÁNG', 'A', 8000), k('THÁNG', 'B', 500), k('TUẦN', 'C', 1300), k('THÁNG', 'D', 100), k('THÁNG', 'A', 30)],
      [n('C', 5195), n('B', 200), n('D', 100), n('B', 50, '2026-10-30')], '2026-11');
    expect(kq.map(x => [x.hex, x.thang, x.tuan, x.nhap, x.nhom])).toEqual([
      ['A', 8030, 0, 0, 'chua'], ['C', 0, 1300, 5195, 'ngoai'], ['B', 500, 0, 200, 'thieu'], ['D', 100, 0, 100, 'dat']]);
  });
  it('bỏ hạng mục 0 đồng; dòng nhập không HEX vẫn tính', () => {
    const kq = soSanhThang([k('THÁNG', 'A', 0)], [n(null, 7)], '2026-11');
    expect(kq).toHaveLength(1);
    expect(kq[0].hex).toBe('(không HEX)');
  });
});
describe('keHoachCu', () => {
  const nay = new Date(2026, 10, 25, 9);   // thứ 4
  it('đầu tuần là thứ 2', () => {
    expect(dauTuan(nay)).toEqual(new Date(2026, 10, 23));
    expect(dauTuan(new Date(2026, 10, 29))).toEqual(new Date(2026, 10, 23));
  });
  it('nạp trước thứ 2 tuần này là cũ', () => {
    expect(keHoachCu(new Date(2026, 10, 18, 9, 54), nay)).toBe(true);
    expect(keHoachCu(new Date(2026, 10, 23, 8), nay)).toBe(false);
    expect(keHoachCu(null, nay)).toBe(false);
  });
  it('docMoc đọc ms, chuỗi ms, chuỗi ngày', () => {
    expect(docMoc(1795000000000)?.getFullYear()).toBe(2026);
    expect(docMoc('1795000000000')?.getFullYear()).toBe(2026);
    expect(docMoc('2026-11-18T02:54:57.873Z')?.getUTCDate()).toBe(18);
    expect([docMoc(null), docMoc('abc'), docMoc(5)]).toEqual([null, null, null]);
  });
});
