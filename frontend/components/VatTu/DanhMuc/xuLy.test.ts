import { describe, expect, it } from 'vitest';
import type { TongDanhMuc } from '../../../services/vtDanhMucApi';
import * as X from './xuLy';

const du = (o: Partial<TongDanhMuc> = {}): TongDanhMuc => ({
  capNhat: null, homNay: '2026-11-23', coGia: true, goc: '2024-10-04', du: '2025-10', xuTu: '2025-01-02', khongGia: 0,
  nhom: ['101', '806', '-'], tenNhom: { '101': 'Gỗ', '806': 'Gia công' }, dvt: ['M3'], ncc: ['A'],
  r: [
    ['100000000001', 'GỖ SỒI', 0, 0, 2, 1, 5, 100, 400, 350, 1, 0, 50, 40, 0, 2, X.CO.thieuMau, 1],
    ['100000000002', 'Gỗ - sồi', 0, 0, 1, 0, 5, 10, 700, 0, 1, 0, 60],
    ['100000000003', 'SẤY GỖ', 1, 0, 1],
    ['100000000004', 'KHÁC', 2, 0, 1, 0, 1, 1, 640, 0, 0, 0, 0, 0, 0, 0, X.CO.xuatTruoc],
  ],
  km: [], yc: [], ...o,
});

describe('giải nén danh mục', () => {
  it('đọc mảng nén, số 0 cuối bị bỏ', () => {
    const k = X.giaiNen(du());
    expect(k.R[0]).toMatchObject({ ma: '100000000001', nhom: '101', loai: 'vt', dvt: 'M3', po: 2, dong: 3, d0: '2025-11-08', d1: '2026-10-24', gN: 50, gl: 40, gh: 50, prMo: 1 });
    expect(k.R[2]).toMatchObject({ loai: 'gc', dong: 1, tien: 0, f: 0, d0: '2024-10-04' });
  });
  it('mốc tháng: bỏ 3 tháng đầu của dữ liệu đủ; mã đã xuất trước không phải mua lần đầu', () => {
    const k = X.giaiNen(du());
    expect(k.dau).toBe('2026-01');
    expect(k.t3).toEqual(['2026-08', '2026-09', '2026-10']);
    expect(k.t6).toEqual(['2026-05', '2026-06', '2026-07']);
    expect(k.moc6).toBe('2026-05-23');
    expect(k.thang[0]).toBe('2026-01');
    expect(k.thang[k.thang.length - 1]).toBe('2026-11');
    expect(k.R.map(x => x.thangMoi)).toEqual(['', '2026-09', '', '']);
    expect(k.R[1].moi3).toBe(true);
  });
  it('thuộc tính bắt buộc: ≥ 10 mã trong master và ≥ 50% mã có', () => {
    const nhom = (n: number, thieu: number) => Array.from({ length: n }, (_, i) => ({ nhom: '101', f: i < thieu ? X.CO.thieuMau : 0 }));
    expect(X.tinhBatBuoc(nhom(10, 5))['101']).toBe(X.CO_THIEU);
    expect(X.tinhBatBuoc(nhom(10, 6))['101']).toBe(X.CO.thieuChungLoai | X.CO.thieuQuyCach);
    expect(X.tinhBatBuoc(nhom(9, 0))['101']).toBe(0);
    // mã chưa có thuộc tính MP không tính vào mẫu số; mã không có trong ZMM60 mà có MP vẫn tính
    expect(X.tinhBatBuoc([...nhom(9, 0), { nhom: '101', f: X.CO.chuaMp }])['101']).toBe(0);
    expect(X.tinhBatBuoc([...nhom(9, 0), { nhom: '101', f: X.CO.chuaMaster }])['101']).toBe(X.CO_THIEU);
    // 101 chỉ có 2 mã => thiếu màu không bị tính
    expect(X.giaiNen(du()).R[0].f & X.CO_THIEU).toBe(0);
  });
});

describe('bộ lọc', () => {
  it('loại theo nút, mã, nhóm', () => {
    expect(X.loaiCua({})).toEqual(X.TAT_LOAI); // 02/12/2026: mặc định Tất cả
    expect(X.loaiCua({ ma: '1' })).toEqual(X.TAT_LOAI);
    expect(X.loaiCua({ nhom: '806' })).toEqual(['gc']);
    expect(X.loaiCua({ nhom: '101,806' })).toEqual(['vt', 'gc']);
    expect(X.loaiCua({ nhom: '806', loai: 'vt' })).toEqual(['gc']);
    expect(X.loaiCua({ nhom: '115', loai: 'gc' })).toEqual(['vt']);
    expect(X.laHs('constructor')).toBe(false);
    expect(X.loaiCua({ loai: 'xyz' })).toEqual(X.TAT_LOAI);
    expect(X.loaiCua({ loai: 'tat' })).toEqual(X.TAT_LOAI); // URL cũ
    expect(X.nhomKhiDoiLoai({ nhom: '101,806' }, ['gc'])).toBe('806');
    expect(X.nhomKhiDoiLoai({ nhom: '101' }, ['gc'])).toBeNull();
  });
  it('chọn nhiều loại (28/11/2026)', () => {
    expect(X.loaiCua({ loai: 'gc,vt' })).toEqual(['vt', 'gc']);
    expect(X.loaiCua({ loai: 'vt,ccdc', nhom: '401,806' })).toEqual(['vt', 'ccdc']); // có 401 trùng loại chọn
    expect(X.trongNhom({ loai: 'vt,gc' })('806')).toBe(true);
    expect(X.trongNhom({ loai: 'vt,gc' })('401')).toBe(false);
    expect(X.trongNhom({ loai: 'vt,gc', nhom: '101,806' })('115')).toBe(false);
    expect(X.ghiLoai(['gc', 'vt'])).toBe('vt,gc');
    expect(X.ghiLoai([])).toBe('tat');
    expect(X.ghiLoai(X.TAT_LOAI)).toBe('tat');
    expect(X.tenLoai(['vt', 'gc'])).toBe('Vật tư, Gia công');
    expect(X.tenLoai(X.TAT_LOAI)).toBe('Tất cả');
    expect(X.nhomKhiDoiLoai({ nhom: '101,401,806' }, ['vt', 'gc'])).toBe('101,806');
  });
  it('chọn nhiều lọc hồ sơ: OR trong nhóm loại trừ nhau, AND giữa nhóm', () => {
    const k = X.giaiNen(du()), anh: Parameters<typeof X.locHs>[1] = { '100000000003': [1, 1] };
    expect(X.dsHs('moi,x,thieu,moi')).toEqual(['moi', 'thieu']);
    expect(X.dsHs(undefined)).toEqual([]);
    expect(X.batHs(['moi'], 'thieu')).toBe('moi,thieu');
    expect(X.batHs(['moi'], 'moi')).toBeNull();
    // themHs: khoá cùng nhóm loại trừ thay khoá cũ, khoá nhóm khác giữ
    expect(X.themHs(['lau'], 'moi')).toBe('moi');
    expect(X.themHs(['thieu', 'deu'], 'ct')).toBe('thieu,ct');
    expect(X.themHs(['moi', 'anh'], 'ct')).toBe('moi,anh,ct');
    expect(X.locDsHs([], anh)).toBeNull();
    // có ảnh OR chưa có ảnh = mọi mã
    expect(k.R.filter(X.locDsHs(['anh', 'khongAnh'], anh)!).length).toBe(k.R.length);
    // 1 khoá = như locHs
    expect(k.R.filter(X.locDsHs(['anh'], anh)!).length).toBe(k.R.filter(X.locHs('anh', anh)).length);
    // có ảnh AND (mua đều OR theo CT OR lẻ) = có ảnh
    expect(k.R.filter(X.locDsHs(['anh', 'deu', 'ct', 'le'], anh)!).length).toBe(1);
    // mới 3 tháng / lâu không mua lại loại trừ nhau => OR: tổng = tổng từng phần (không ra 0 mã)
    const dem = (ks: Parameters<typeof X.locDsHs>[0]) => k.R.filter(X.locDsHs(ks, anh, k.moc6)!).length;
    expect(dem(['moi', 'lau'])).toBe(dem(['moi']) + dem(['lau']));
    expect(dem(['moi']) + dem(['lau'])).toBeGreaterThan(0);
    expect(X.tenDsHs(['deu', 'thieu', 'le'])).toBe('Mua đều hoặc Mua lẻ + Thiếu thuộc tính');
  });
  it('trong nhóm, tìm không dấu, lọc nhanh', () => {
    const k = X.giaiNen(du());
    expect(k.R.filter(x => X.trongNhom({})(x.nhom)).length).toBe(4); // 02/12/2026 mặc định Tất cả
    expect(k.R.filter(X.locTim('soi go')).map(x => x.ma)).toEqual(['100000000001', '100000000002']);
    expect(k.R.filter(X.locTim('0002')).length).toBe(1);
    expect(k.R.filter(X.locHs('anh', { '100000000003': [1, 1] })).length).toBe(1);
    expect(k.R.filter(X.locHs('khongAnh', { '100000000003': [1, 1] })).length).toBe(3);
    expect(X.tachMa('00123; 5')).toEqual(['123', '5']);
    expect(X.tachMa('')).toBeNull();
  });
});

describe('gộp', () => {
  it('kiểu dùng theo nhóm: tiền chia 3 kiểu, tối đa 11 dòng, phần còn lại gộp; mã nghi giá sai không tính tiền', () => {
    const goc = X.giaiNen(du()).R[0];
    const R = Array.from({ length: 13 }, (_, i) => ({ ...goc, nhom: String(100 + i), tien: 100 - i, kieu: (['deu', 'ct', 'le'] as const)[i % 3] }));
    const g = X.gopKieu(R, du());
    expect(g.tat.length).toBe(13);
    expect(g.ve.length).toBe(11);
    expect(g.ve[0]).toMatchObject({ nhom: '100', v: { deu: 100, ct: 0, le: 0 }, n: { deu: 1, ct: 0, le: 0 } });
    expect(g.ve[10]).toMatchObject({ nhom: null, ten: 'Còn lại: 3 nhóm', v: { deu: 88, ct: 90, le: 89 } });
    expect(X.tongKieu(g.tong.v)).toBe(R.reduce((t, x) => t + x.tien, 0));
    const nghi = X.gopKieu([{ ...R[0], f: X.CO.nghiGia }, R[1]], du());
    expect([nghi.tong.v.deu, nghi.tong.n.deu, nghi.tong.v.ct]).toEqual([0, 1, 99]);
    // không có quyền giá: số đo = số dòng
    expect(X.tongKieu(X.gopKieu(R, du({ coGia: false })).tong.v)).toBe(R.length * goc.dong);
  });
  it('kiểu dùng của 1 mã', () => {
    expect(X.kieuCua({ po: 5, soCt: 1 })).toBe('ct');
    expect(X.kieuCua({ po: 3, soCt: 0 })).toBe('deu');
    expect(X.kieuCua({ po: 3, soCt: 4 })).toBe('deu');
    expect(X.kieuCua({ po: 2, soCt: 2 })).toBe('le');
    expect(X.giaiNen(du()).R.map(x => x.kieu)).toEqual(['le', 'le', 'le', 'le']);
  });
  it('dải 4xx là CCDC, 806 gia công', () => {
    expect(X.loaiNhom('401')).toBe('ccdc');
    expect(X.loaiNhom('415')).toBe('ccdc');
    expect(X.loaiNhom('499')).toBe('vt'); // Vật tư khác vẫn hiện
    expect(X.loaiNhom('806')).toBe('gc');
    expect(X.loaiNhom('115')).toBe('vt');
    expect(X.loaiNhom('4011')).toBe('vt');
  });
  it('mã chủ lực 80%, lâu không mua lại, nhóm mua không mã', () => {
    const goc = X.giaiNen(du()).R[0];
    const R = [80, 10, 5, 5].map((tien, i) => ({ ...goc, ma: String(i), tien }));
    expect(X.maChuLuc(R, true).map(x => x.ma)).toEqual(['0']);
    expect(X.maChuLuc([...R].reverse(), true).map(x => x.ma)).toEqual(['0']);
    // mã nghi giá sai không vào chủ lực, không vào mẫu số
    const R2 = [{ ...R[0], f: X.CO.nghiMaster }, ...R.slice(1)];
    expect(X.maChuLuc(R2, true).map(x => x.ma)).toEqual(['1', '2', '3']);
    expect(X.maCoDo(R2, true).length).toBe(3);
    expect(X.lauKhongMua({ po: 1, d1: '2026-01-01' }, '2026-05-23')).toBe(true);
    expect(X.lauKhongMua({ po: 1, d1: '2026-10-01' }, '2026-05-23')).toBe(false);
    expect(X.lauKhongMua({ po: 2, d1: '2026-01-01' }, '2026-05-23')).toBe(false);
    expect([X.nhomMuaKhongMa('117'), X.nhomMuaKhongMa('499'), X.nhomMuaKhongMa('899'), X.nhomMuaKhongMa('115')]).toEqual([true, true, true, false]);
  });
  it('tỉ lệ mã mới theo tháng: chia số mã có mua trong tháng của nhóm đang xem', () => {
    const k = X.giaiNen(du());
    const mt: Array<[string, string, number]> = [['2026-09', '101', 4], ['2026-09', '806', 10], ['2026-10', '101', 2]];
    expect(X.tiLeMoi(k.R, mt, ['2026-09', '2026-10', '2026-11'], n => n === '101')).toEqual([25, 0, null]);
    expect(X.tiLeMoi(k.R, undefined, ['2026-09'], () => true)).toEqual([null]);
  });
  it('trùng tên: gom đủ cả mã ngoài phạm vi', () => {
    const R = X.giaiNen(du()).R.map(x => ({ ...x, f: x.nhom === '101' ? x.f | X.CO.trungTen : x.f }));
    expect(X.gopTrung(R, R.slice(0, 1)).map(a => a.map(x => x.ma))).toEqual([['100000000001', '100000000002']]);
    expect(X.gopTrung(R, R.slice(2))).toEqual([]);
  });
  it('tiêu đề lịch sử giá', () => {
    expect(X.tieuDeGia([])).toBe('Chưa có dòng mua nào có giá');
    expect(X.tieuDeGia([5])).toBe('Mới có 1 dòng mua có giá');
    expect(X.tieuDeGia([100, 100])).toBe('Giá gần như không đổi qua 2 dòng mua trong 12 tháng');
    expect(X.tieuDeGia([100, 90, 120])).toBe('Giá tăng 20% qua 3 dòng mua trong 12 tháng');
  });
});

describe('mucGia', () => {
  it('gom theo giá, nhiều dòng trước, đánh dấu mức thấp nhất và khoảng ngày', () => {
    const ds = X.mucGia([['2026-01-03', 186], ['2026-02-01', 1848], ['2026-03-01', 186], ['2026-01-10', 186], ['2026-04-01', 1875]].map(([d, v]) => [d as string, Number(v)]) as Array<[string, number]>);
    expect(ds.map(m => [m.gia, m.n, m.thap])).toEqual([[186, 3, true], [1848, 1, false], [1875, 1, false]]);
    expect([ds[0].d0, ds[0].d1]).toEqual(['2026-01-03', '2026-03-01']);
  });
  it('rỗng -> rỗng', () => expect(X.mucGia([])).toEqual([]));
});
