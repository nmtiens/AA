import { describe, expect, it } from 'vitest';
import { tinhXuHuong, vungMoiManh } from './bieuDo';

describe('vungMoiManh', () => {
  it('mảnh 1px vẫn có vùng bấm 24px, các vùng liền nhau, mảnh cuối kéo tới mép', () => {
    const v = vungMoiManh([{ x: 100, rw: 1 }, { x: 101, rw: 200 }, { x: 301, rw: 1 }], 400);
    expect(v).toEqual([[100, 24], [124, 177], [301, 99]]);
  });
  it('mảnh cuối nhỏ sát mép lấy chỗ của mảnh trước', () => {
    expect(vungMoiManh([{ x: 0, rw: 399 }, { x: 399, rw: 1 }], 400)).toEqual([[0, 376], [376, 24]]);
  });
  it('không có mảnh nào', () => expect(vungMoiManh([], 100)).toEqual([]));
});

describe('tinhXuHuong', () => {
  it('đường thẳng khớp đúng dữ liệu tuyến tính, bỏ cột chưa hết và cột trống', () => {
    const x = tinhXuHuong([10, null, 14, 16, 99], [4])!;
    expect(x.tb).toBeCloseTo(40 / 3);
    expect(x.doc).toBeCloseTo(2);
    expect([x.i0, x.i1, x.n]).toEqual([0, 3, 3]);
    expect(x.dau).toBeCloseTo(10);
    expect(x.cuoi).toBeCloseTo(16);
  });
  it('ít hơn 2 cột => null; số đều => dốc 0', () => {
    expect(tinhXuHuong([5, null])).toBeNull();
    expect(tinhXuHuong([5, 5, 5])!.doc).toBe(0);
  });
});
