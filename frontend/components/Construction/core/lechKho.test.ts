import { describe, expect, it } from 'vitest';
import { gomLyDo, tinhLechKho, type DongKho } from './lechKho';

const d = (hex: string | null, gia_tri: number | null, so_luong = 0, dvt = 'SET'): DongKho => ({ hex, hang_muc: `HM ${hex}`, so_luong, dvt, gia_tri });

describe('tinhLechKho', () => {
  it('tồn có số lượng, giá trị 0 mà đã nhập tiền: đánh dấu tonKhongGia, lệch lớn lên trước', () => {
    const kq = tinhLechKho([d('A', 1300), d('A', 1300), d('B', 1094, 198)], [d('B', 165, 30)], [d('A', 0, 12), d('B', 1094, 198, 'm2')]);
    expect(kq.map(x => x.hex)).toEqual(['A', 'B']);
    expect(kq[0]).toMatchObject({ chenh: 2600, slTon: 12, tonKhongGia: true });
    expect(kq[1]).toMatchObject({ chenh: -165, tonKhongGia: false, lyDo: 'Tồn chưa trừ phiếu xuất', dvtTon: 'M2' });
  });
  it('khớp, sai số làm tròn, dòng không HEX: không hiện', () => {
    expect(tinhLechKho([d('A', 100), d('B', 0.000003), d(null, 50)], [d('A', 60)], [d('A', 39.9, 1), d('B', 0, 3)])).toEqual([]);
  });
  it('đã xuất hết tiền, tồn 0 đồng: không phải tonKhongGia', () => {
    expect(tinhLechKho([d('A', 100)], [d('A', 100)], [d('A', 0, 5)])).toEqual([]);
  });
  it('2 dòng tồn, 1 dòng có giá: không tính là giá 0', () => {
    expect(tinhLechKho([d('A', 100)], [], [d('A', 60, 1), d('A', 0, 70, 'TAM')])[0]).toMatchObject({ tonKhongGia: false, dvtTon: 'SET, TAM', chenh: 40 });
  });
  it('phiếu nhập có số lượng, chưa có thành tiền (CT26-143) khác với không có phiếu nhập', () => {
    const kq = tinhLechKho([d('A', 0, 64.97, 'm2')], [], [d('A', 104, 64.97, 'M2'), d('B', 55, 36)]);
    expect(kq[0]).toMatchObject({ lyDo: 'Phiếu nhập chưa có thành tiền', slNhap: 64.97, dvtNhap: 'M2', chenh: -104 });
    expect(kq[1].lyDo).toBe('Không có phiếu nhập');
  });
  it('phiếu xuất có số lượng, thành tiền 0 (CT26-041 HEX 260814443): lý do dữ liệu', () => {
    const kq = tinhLechKho([d('A', 12.9, 1)], [d('A', 5.1, 1), d('A', 0, 1), d('A', 0, 1)], []);
    expect(kq[0]).toMatchObject({ xuatKhongGia: 2, lyDo: 'Phiếu xuất chưa có thành tiền' });
    expect(kq[0].chenh).toBeCloseTo(7.8);
  });
  it('xuất + tồn nhiều hơn nhập thật (tồn khác số lượng nhập)', () => {
    expect(tinhLechKho([d('A', 100, 10)], [d('A', 50, 5)], [d('A', 80, 8)])[0].lyDo).toBe('Xuất + tồn nhiều hơn nhập');
  });
  it('ghi chú phiếu nhập: không lặp, bỏ trống', () => {
    const n = (g: string | null): DongKho => ({ ...d('A', 100, 1), ghi_chu: g });
    expect(tinhLechKho([n('P2'), n(' P1\n x '), n('P2'), n(null)], [], [])[0].ghiChu).toEqual(['P2', 'P1 x']);
  });
  it('gomLyDo: cộng theo lý do, tổng nhóm = tổng chênh', () => {
    const ds = tinhLechKho([d('A', 100), d('B', 50), d('C', 10)], [], [d('A', 0, 2), d('B', 0, 1), d('C', 30, 1)]);
    const g = gomLyDo(ds);
    expect(g.map(x => [x.so, x.chenh])).toEqual([[2, 150], [1, -20]]);
  });
});
