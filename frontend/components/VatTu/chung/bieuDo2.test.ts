import { describe, it, expect } from 'vitest';
import { diemPareto, gomGiaThang, khoangGia, mauThang, mucThac, phanMucChiem, vachTruc } from './bieuDo2';

describe('bieuDo2 — hàm thuần', () => {
  it('vachTruc: bước đẹp, phủ hết max', () => {
    expect(vachTruc(0, 100, 4)).toEqual([0, 25, 50, 75, 100]);
    expect(vachTruc(0, 87, 4)).toEqual([0, 25, 50, 75, 100]);
    expect(vachTruc(0, 0.9, 4).at(-1)).toBeGreaterThanOrEqual(0.9);
    expect(vachTruc(5, 5)).toEqual([5]);
  });
  it('Pareto: 1 mục lớn = 80% giá trị', () => {
    expect(phanMucChiem([80, 5, 5, 5, 5])).toEqual({ soMuc: 1, ptMuc: 20 });
    const d = diemPareto([80, 5, 5, 5, 5]);
    expect(d[0]).toEqual([0, 0]);
    expect(d.at(-1)).toEqual([100, 100]);
    expect(diemPareto([0, 0])).toEqual([]);
  });
  it('thác nước: mốc đặc, bước nối mức trước', () => {
    expect(mucThac([{ ten: 'Đầu', v: 100, tong: true }, { ten: '+', v: 20 }, { ten: '−', v: -30 }, { ten: 'Cuối', v: 90, tong: true }]))
      .toEqual([{ a: 0, b: 100 }, { a: 100, b: 120 }, { a: 120, b: 90 }, { a: 0, b: 90 }]);
  });
  it('màu thang: 2 đầu + giữa', () => {
    expect(mauThang(0)).toBe('rgb(208,59,59)');
    expect(mauThang(1)).toBe('rgb(42,120,214)');
    expect(mauThang(0.5)).toBe('rgb(240,239,236)');
  });
});

describe('Giá theo tháng', () => {
  it('khoảng giá bám sát, giá không đổi đệm ±2%', () => {
    expect(khoangGia(17.98, 18.35)).toEqual([17.98 - 0.0925, 18.35 + 0.0925]);
    expect(khoangGia(100, 100)).toEqual([98, 102]);
  });
  it('gom theo tháng, đủ tháng trống, qua năm', () => {
    expect(gomGiaThang([['2025-11-03', 10], ['2025-11-20', 14], ['2026-01-05', 12]])).toEqual([
      { thang: '2025-11', n: 2, lo: 10, hi: 14, bq: 12 },
      { thang: '2025-12', n: 0, lo: 0, hi: 0, bq: 0 },
      { thang: '2026-01', n: 1, lo: 12, hi: 12, bq: 12 },
    ]);
    expect(gomGiaThang([])).toEqual([]);
  });
});
