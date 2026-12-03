import { describe, expect, it } from 'vitest';
import type { KhoGc, MuaGc } from '../../../services/vtGiaCongApi';
import * as X from './xuLy';

const LOAI: Array<[string, string]> = [['say', 'Sấy gỗ'], ['da', 'Đá'], ['kgo', 'Khung gỗ'], ['kl', 'Kim loại'], ['cnc', 'CNC'], ['cua', 'Cửa'], ['khac', 'Khác']];
/** 24 tháng 2025-01 … 2026-12 */
const thangGia = Array.from({ length: 24 }, (_, i) => `${2025 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`);

const d: MuaGc = {
  capNhat: null, homNay: '2026-12-02', coGia: true, loai: LOAI,
  tu: '2026-01-01', den: '2026-12-02', truocTu: '2025-01-01', truocDen: '2025-12-31',
  thang: ['2026-10', '2026-11', '2026-12'],
  ncc: [['', ''], ['100', '100 - SẤY A'], ['200', '200 - ĐÁ B'], ['300', '300 - MỘC C']],
  ct: ['CT26-001', 'CT26-002', '-'],
  ctTk: [['CT26-001'], ['CT26-002', ''], ['']],
  o: [
    [0, 0, 1, 0, 2, 900], // sấy: 900 có PO
    [0, 1, 1, 1, 1, 500],
    [1, 1, 2, 0, 3, 300],
    [2, 2, 3, 2, 5, 100],
    [2, 2, 0, 0, 4, 0], // khung gỗ chưa PO, chưa NCC
  ],
  truoc: [[0, 2, 800], [5, 1, 30]],
  cho: [
    [0, 1, 0, 2, 400, 1, 100, 0, '2026-09-01'],
    [1, 2, 1, 1, 50, 0, 0, 1, '2026-11-05'],
    [0, 1, 1, 1, 20, 1, 20, 0, '2026-08-01'],
  ],
  thangGia,
  gia: [
    [0, 'TEAK F25', 'M3', 1, '2025-03', 10, 10_000_000, 1, 1],
    [0, 'TEAK F25', 'M3', 1, '2026-03', 10, 12_000_000, 1, 1],
    [0, 'TEAK F25', 'M3', 3, '2026-05', 5, 5_000_000, 1, 1],
    [0, 'ASH F32', 'M3', 1, '2026-06', 2, 3_000_000, 1, 1],
    [1, 'MINT', 'M2', 2, '2026-06', 4, 4_000_000, 2, 1],
  ],
  quyDoiDm3: [0, 0], ky: null,
};

describe('coGc / chiGc', () => {
  it('nhận 806 trong bộ lọc nhóm', () => {
    expect(X.coGc(['806'])).toBe(true);
    expect(X.coGc(['102', '806'])).toBe(true);
    expect(X.coGc(['102'])).toBe(false);
    expect(X.coGc(null)).toBe(false);
    expect(X.chiGc(['806'])).toBe(true);
    expect(X.chiGc(['806', '102'])).toBe(false);
  });
});

describe('theoLoaiMua', () => {
  it('gộp theo loại, tiền = tiền dòng có PO, xếp theo tiền; giữ loại chỉ có ở kỳ trước', () => {
    const ds = X.theoLoaiMua(d);
    expect(ds.map(x => x.i)).toEqual([0, 1, 2, 5]);
    expect(ds[0]).toMatchObject({ soDong: 3, tien: 1400, truocDong: 2, truocTien: 800, soNcc: 1, soCt: 2, nccChinh: 1, tienNccChinh: 1400 });
    expect(ds[2]).toMatchObject({ i: 2, soDong: 9, tien: 100, soNcc: 1, nccChinh: 3 });
    expect(ds[3]).toMatchObject({ i: 5, soDong: 0, truocDong: 1 });
  });
  it('không quyền giá: xếp theo số dòng', () => {
    const ds = X.theoLoaiMua({ ...d, coGia: false, o: d.o.map(r => [r[0], r[1], 0, r[3], r[4], null]) });
    expect(ds[0].i).toBe(2);
    expect(ds[0].tien).toBe(0);
  });
});

describe('cotTheoLoai', () => {
  it('lớp = loại theo thứ hạng, loại ngoài SO_LOP gộp "Loại khác"', () => {
    const c = X.cotTheoLoai(2, [[0, 0, 1], [1, 0, 2], [6, 1, 3], [2, 5, 9]], [0, 1, 2, 3, 4], i => `L${i}`);
    expect(c.lop.map(l => l.ten)).toEqual(['L0', 'L1', 'L2', 'L3', 'L4', 'Loại khác']);
    expect(c.v[0]).toEqual([1, 2, 0, 0, 0, 0]);
    expect(c.v[1]).toEqual([0, 0, 0, 0, 0, 3]);
  });
  it('không có loại khác thì không thêm lớp', () => {
    const c = X.cotTheoLoai(1, [[0, 0, 1]], [0], i => `L${i}`);
    expect(c.lop).toHaveLength(1);
    expect(c.v).toEqual([[1]]);
  });
  it('bảng nhiệt: tháng tính bằng tỷ (tiền có PO)', () => {
    const m = X.maTranThang(d, [0, 1, 2], true);
    expect(m.hang.find(h => h.i === 0)?.v[0]).toBeCloseTo(0.9);
  });
});

describe('maTranThang', () => {
  it('hàng theo thứ hạng, ô trống = null, tổng tháng và ô lớn nhất', () => {
    const m = X.maTranThang(d, [0, 1, 2], true);
    expect(m.hang.map(h => h.i)).toEqual(m.hang.map(h => h.i).filter(i => [0, 1, 2].includes(i)));
    const tong = m.hang.reduce((s, h) => s + h.tong, 0);
    expect(m.tongThang.reduce((s, x) => s + x, 0)).toBeCloseTo(tong);
    expect(m.max).toBe(Math.max(...m.hang.flatMap(h => h.v.filter((x): x is number => x !== null))));
    expect(m.hang.every(h => h.v.every(x => x === null || x > 0))).toBe(true);
  });
  it('theo số dòng khi không theo tiền', () => {
    const m = X.maTranThang(d, [0, 1, 2], false);
    expect(m.hang.reduce((s, h) => s + h.tong, 0)).toBe(d.o.reduce((s, r) => s + r[4], 0));
  });
});

describe('nccMua', () => {
  it('bỏ chưa có NCC, lọc theo loại', () => {
    expect(X.nccMua(d, null).map(x => x.i)).toEqual([1, 2, 3]);
    expect(X.nccMua(d, 0)).toEqual([{ i: 1, ten: '100 - SẤY A', tien: 1400, soDong: 3, soLoai: 1, loaiChinh: 0, soCt: 2 }]);
  });
});

describe('choTheoLoai / tongCho', () => {
  it('gộp dòng chờ, ngày PR cũ nhất', () => {
    const ds = X.choTheoLoai(d);
    expect(ds[0]).toEqual({ i: 0, soDong: 3, gt: 420, tre: 2, gtTre: 120, chuaPo: 0, ngayCu: '2026-08-01' });
    expect(X.tongCho(ds)).toEqual({ soDong: 4, gt: 470, tre: 2, gtTre: 120, chuaPo: 1 });
    expect(X.choTheoLoai(d, 1).map(x => x.i)).toEqual([1]);
  });
});

describe('theoCt / chiTietCt', () => {
  it('CT xếp theo tiền, "-" cuối; loại trong CT xếp giảm', () => {
    const ds = X.theoCt(d, null);
    expect(ds.map(x => x.ct)).toEqual(['CT26-001', 'CT26-002', '-']);
    expect(ds[0]).toMatchObject({ tien: 1200, soDong: 9, choDong: 2, choGt: 400, tre: 1 });
    expect(ds[0].loai).toEqual([[0, 900], [1, 300]]);
  });
  it('lọc loại', () => {
    expect(X.theoCt(d, 1).map(x => x.ct)).toEqual(['CT26-001', 'CT26-002']);
  });
  it('chi tiết loại × NCC của 1 CT', () => {
    const ds = X.chiTietCt(d, 1);
    expect(ds.map(x => [x.iLoai, x.iNcc, x.tien, x.choDong])).toEqual([[0, 1, 500, 1], [1, 2, 0, 1]]);
  });
  it('chi tiết CT chỉ loại đang chọn', () => {
    expect(X.chiTietCt(d, 1, 1).map(x => [x.iLoai, x.iNcc])).toEqual([[1, 2]]);
    expect(X.chiTietCt(d, 1, 0).map(x => x.iLoai)).toEqual([0]);
  });
});

describe('bangGia / giaTheoQuy', () => {
  it('đơn giá = Σ tiền ÷ Σ SL theo thuộc tính + ĐVT, so NCC và 12 tháng gần với 12 tháng trước', () => {
    const ds = X.bangGia(d, 'say');
    expect(ds.map(x => x.tt)).toEqual(['TEAK F25', 'ASH F32']);
    const t = ds[0];
    expect(t.sl).toBe(25);
    expect(t.gia).toBeCloseTo(27_000_000 / 25);
    expect(t.ncc.map(n => [n.i, n.gia])).toEqual([[1, 1_100_000], [3, 1_000_000]]);
    expect(t.re?.i).toBe(3);
    expect(t.dat?.i).toBe(1);
    expect(t.chenh).toBeCloseTo(10);
    expect(t.giaTruoc).toBe(1_000_000);
    expect(t.giaNay).toBeCloseTo(17_000_000 / 15);
    expect(ds[1].re).toBeNull();
    expect(X.bangGia(d, 'khong-co')).toEqual([]);
  });
  it('đơn giá theo quý: chuỗi mọi NCC + NCC lớn nhất', () => {
    const g = X.giaTheoQuy(d, 'say', 'TEAK F25', 'M3');
    expect(g.quy[0]).toBe('2025-Q1');
    expect(g.quy).toHaveLength(8);
    expect(g.chuoi.map(c => c.ten)).toEqual(['Mọi NCC', '100 - SẤY A', '300 - MỘC C']);
    expect(g.chuoi[0].v[0]).toBe(1_000_000);
    expect(g.chuoi[0].v[1]).toBeNull();
    expect(X.nhanQuy('2026-Q3')).toBe('Q3/26');
  });
});

const k: KhoGc = {
  capNhat: { ton_kho_vt: null, xuat_tieu_hao_vt: null }, homNay: '2026-12-02', coGia: true, loai: LOAI,
  ct: ['-', 'CT26-001', 'KHÔNG MÃ'],
  ton: { chot: '2026-11-26', ma: [['1', 'SẤY TEAK', 0, 'CD3', 10, 500, 0, null], ['2', 'CNC A', 4, 'TẤM', 3, 800, 1, '2026-01-01'], ['3', 'CNC B', 4, 'TẤM', 1, 100, 2, null]] },
  th: {
    thang: ['2025-11', '2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11', '2026-12'],
    ma: [['1', 'SẤY TEAK', 0, 'CD3'], ['2', 'CNC A', 4, 'TẤM']],
    o: [[0, 0, 0, 999, 1, 1], [0, 1, 1, 100, 2, 3], [1, 12, 1, 50, 1, 1], [1, 13, 0, 70, 1, 2], [0, 13, 0, 5, 1, 1]],
  },
};

describe('tồn / tiêu hao theo loại', () => {
  it('tồn theo loại xếp theo giá trị', () => {
    const ds = X.tonTheoLoai(k);
    expect(ds.map(x => [x.i, x.soMa, x.gt])).toEqual([[4, 2, 900], [0, 1, 500]]);
    // chỉ giữ mã theo bậc của trang
    expect(X.tonTheoLoai(k, new Set(['1', '3'])).map(x => [x.i, x.soMa, x.gt])).toEqual([[0, 1, 500], [4, 1, 100]]);
  });
  it('đoạn tháng mặc định theo NGÀY CUỐI DỮ LIỆU (không theo hôm nay): dữ liệu tới 28/11 => tháng 11 đang chạy, 12 tháng đủ 11/2025–10/2026', () => {
    expect(X.doanTh(k.th!.thang, '2026-11-28')).toEqual({ iTu: 0, iDen: 12, iDo: 12 });
  });
  it('đoạn tháng mặc định: 12 tháng đủ + tháng đang chạy', () => {
    expect(X.doanTh(k.th!.thang, k.homNay)).toEqual({ iTu: 1, iDen: 13, iDo: 13 });
    expect(X.doanTh(k.th!.thang, k.homNay, { tu: '2026-11-01', den: '2026-12-02' })).toEqual({ iTu: 12, iDen: 13, iDo: 13 });
    expect(X.doanTh(k.th!.thang, k.homNay, { tu: '2024-01-01', den: '2024-03-31' }).iDen).toBe(-1);
  });
  it('tiêu hao theo loại bỏ tháng đang chạy và tháng ngoài đoạn', () => {
    const dt = X.doanTh(k.th!.thang, k.homNay);
    expect(X.thTheoLoai(k, dt)).toEqual([{ i: 0, gt: 100, soDong: 3, soMa: 1 }, { i: 4, gt: 50, soDong: 1, soMa: 1 }]);
    const c = X.thTheoThang(k, dt, [0, 4]);
    expect(c.v).toHaveLength(13);
    expect(c.v[12]).toEqual([0.005, 0.07]);
    const m = X.maTh(k, dt, null);
    expect(m.map(x => [x.ma, x.gt, x.ct])).toEqual([['1', 100, ['CT26-001']], ['2', 50, ['CT26-001']]]);
    expect(X.maTh(k, dt, 4).map(x => x.ma)).toEqual(['2']);
  });
  it('không có tiêu hao => rỗng', () => {
    expect(X.thTheoLoai({ ...k, th: null }, { iTu: 0, iDen: 1, iDo: -1 })).toEqual([]);
    expect(X.thTheoThang({ ...k, th: null }, { iTu: 0, iDen: 1, iDo: -1 }, [])).toEqual({ lop: [], v: [] });
  });
});

describe('ô tháng × loại (cửa sổ chi tiết)', () => {
  it('tomTatO khớp ô bảng nhiệt: loại × tháng, mọi loại × tháng, loại cả kỳ', () => {
    expect(X.tomTatO(d, 0, 1)).toEqual({ tien: 500, soDong: 1, soNcc: 1, soCt: 1, nccChinh: 1, tienNccChinh: 500 });
    expect(X.tomTatO(d, null, 1)).toMatchObject({ tien: 800, soDong: 4, soNcc: 2, soCt: 2, nccChinh: 1 });
    expect(X.tomTatO(d, 0, null)).toMatchObject({ tien: 1400, soDong: 3 });
    expect(X.tomTatO(d, 2, 2)).toMatchObject({ tien: 100, soDong: 9, soNcc: 1, soCt: 1 }); // '-' không tính
    const mt = X.maTranThang(d, [0, 1, 2], true);
    expect(X.tomTatO(d, null, 1).tien / 1000).toBeCloseTo(mt.tongThang[1]);
  });
  it('nccMua / theoCt theo tháng: chỉ dòng đặt của tháng, theoCt tháng không có số chờ', () => {
    expect(X.nccMua(d, null, 1).map(x => [x.i, x.tien])).toEqual([[1, 500], [2, 300]]);
    expect(X.nccMua(d, 0, 0).map(x => [x.i, x.tien])).toEqual([[1, 900]]);
    const ct = X.theoCt(d, 0, 1);
    expect(ct.map(x => [x.ct, x.tien, x.choDong])).toEqual([['CT26-002', 500, 0]]);
    expect(X.theoCt(d, 0, null).find(x => x.ct === 'CT26-001')?.choDong).toBe(2);
  });
});
