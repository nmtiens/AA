import { describe, expect, it } from 'vitest';
import { chotBatLai, coSoTruoc, doiNhom, duBaoTon, phanVi, TOI_THIEU } from './duBaoTon';

describe('view 4 — dự đoán tồn', () => {
  it('bách phân vị nội suy như numpy', () => {
    expect(phanVi([4, 1, 3, 2], 0.1)).toBeCloseTo(1.3);
    expect(phanVi([4, 1, 3, 2], 0.9)).toBeCloseTo(3.7);
    expect(phanVi([5], 0.5)).toBe(5);
    expect(Number.isNaN(phanVi([], 0.5))).toBe(true);
  });
  it('chuỗi tăng đều: dải = đúng mức tăng, đường thẳng không sai; tuần thiếu không tính cặp', () => {
    const v = Array.from({ length: 21 }, (_, i) => 100 + i);
    const [a, b] = duBaoTon(v);
    expect([a.h, a.p10, a.p90, a.saiGiu, a.n]).toEqual([4, 4, 4, 4, 17]);
    expect(a.saiThang).toBeCloseTo(0);
    expect(a.saiGiuCung).toBe(4);
    expect([b.h, b.p10, b.n, b.nThang]).toEqual([8, 8, 13, 2]);
    const thieu = v.map((x, i) => (i === 10 ? null : x));
    expect(duBaoTon(thieu, [4])[0].n).toBe(15); // cặp (6,10) và (10,14) bỏ
  });
  it('chuỗi quá ngắn thì không đoán', () => {
    expect(duBaoTon(Array.from({ length: TOI_THIEU + 3 }, () => 1), [4])).toEqual([]);
    expect(duBaoTon(Array.from({ length: TOI_THIEU + 4 }, () => 1), [4]).length).toBe(1);
  });
  it('dải lệch theo lịch sử (không ép đối xứng)', () => {
    const v = [10, 12, 11, 15, 14, 18, 17, 21, 20, 24, 23, 27, 26, 30, 29, 33];
    const [a] = duBaoTon(v, [4]);
    expect(a.p10).toBeGreaterThan(0);
    expect(a.p90).toBeGreaterThanOrEqual(a.p10);
  });
  it('lần chốt bật lại (nghi thiếu file)', () => {
    expect(chotBatLai([10, 11, 10, 11, 5, 11, 12, 11])).toEqual([4]);
    expect(chotBatLai([10, 11, 10, 11, 5, 9, 12, 11])).toEqual([]); // quay về chưa đủ gần
    expect(chotBatLai([10, 11, 10, null, 11, 10, 11, 5, 11])).toEqual([7]);
    expect(chotBatLai([1, 1, 1])).toEqual([]);
  });
  it('điểm có số gần nhất; thay đổi nhóm bỏ nhóm thiếu số', () => {
    expect([coSoTruoc([1, null, null], 2), coSoTruoc([null, null], 1), coSoTruoc([1, 2], 9)]).toEqual([0, -1, 1]);
    expect(doiNhom({ a: [1, 5], b: [3, 1], c: [null, 2] }, 0, 1)).toEqual([{ n: 'a', tu: 1, den: 5, d: 4 }, { n: 'b', tu: 3, den: 1, d: -2 }]);
    expect(doiNhom({ a: [1, 5], b: [3, 1] }, 0, 1, n => n === 'b').map(x => x.n)).toEqual(['b']);
  });
});
