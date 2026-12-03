import { describe, expect, it } from 'vitest';
import type { KhoaNhom, NhomTH, TongQuanTH } from '../../../services/vtTieuHaoApi';
import {
  capVeXuat, chonCap, chuaGhep, dongKhoa, dongNhom, gopNhom, nhanKhoang, phanTramHH, soCot, soDo, tachMa, tenNhomTH, tieuDeChinh, tieuDeVeXuat,
  timGay, tongLenh, veQuaIt, xepDong, b6KhoChung, chuaGhepTuoi, cotTheoNhom, laLenhMoi, nhomDongGop, soNgayCon, tb3Truoc, tenAn, thangZ14GanKhong,
  tieuDeCotNhom, chuaGhepHai, chuNgayCon, chuSL, dauCoGhep, gayNhom, gopDongNho, gopLenhFE, hhGiamManh, mucGay, soNgayLenh, tenKhoi, tieuDeGay,
  tieuDeGhep, tieuDeHaoHut, tuLenh, doanSauToi,
} from './xuLy';
import type { LenhTH, MaTH } from '../../../services/vtTieuHaoApi';

const thang = ['2025-09', '2025-10', '2025-11', '2025-12', '2026-01', '2026-02', '2026-03', '2026-04', '2026-05', '2026-06', '2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
const nhom = (v: number, them: Partial<NhomTH> = {}): NhomTH => ({
  ten: 'Gỗ', th: thang.map(() => v), hh: thang.map(() => v / 10), cg: thang.map(() => 0), cgm: thang.map(() => 0), z: thang.map(() => 2), n22: [v, v, v, v],
  ma: 5, ve: 0, ma3: 4, g0: [1, 1], b6: [2, 10], kt: [0, 0], ...them,
});
const d = {
  chuaCo: false, coGia: true, thang, n: { 101: nhom(1000), 115: nhom(10, { ten: 'Phụ kiện', ve: 500 }), '-': nhom(1, { ten: 'Chưa phân nhóm' }) },
  lenhN: { 101: [3, 10, 50, 0], 115: [2, 4, 6, 1] }, soLenh: 4,
} as unknown as TongQuanTH;

describe('view 3 Tiêu hao', () => {
  it('gãy mặt bằng và tiêu đề', () => {
    const v = [40, 41, 39, 40, 42, 40, 38, 70, 72, 69, 71, 70];
    expect(timGay(v)).toMatchObject({ k: 7, ro: true });
    const t13 = thang.slice(-13);
    expect(tieuDeChinh([...v.map(x => x * 1000), 5], t13, soDo(true).f).chu).toBe('Tiêu hao lên khoảng 70.4 tỷ/tháng từ T6/26');
    expect(tieuDeChinh([...v.slice().reverse(), 5], t13, soDo(false).f).chu).toBe('Tiêu hao xuống còn khoảng 40 dòng/tháng từ T4/26');
    expect(tieuDeChinh([...v.map((_, i) => (i % 2 ? 50 : 40)), 5], t13, soDo(true).f).chu).toContain('chưa rõ tăng hay giảm');
    expect(tieuDeChinh(new Array(13).fill(0), t13, soDo(true).f).chu).toBe('Không có tiêu hao trong 12 tháng đủ');
    expect(timGay([1, 2])).toBeNull();
  });
  it('gộp nhóm, lệnh chưa ghép', () => {
    expect(gopNhom(d, []).th[0]).toBe(1011);
    expect(gopNhom(d, ['115', '999']).th[0]).toBe(10);
    expect(gopNhom(d, []).b6).toEqual([6, 30]);
    expect(tongLenh(d, [])).toEqual({ n: 4, sd: 14, gt: 56, khong: 1 });
    expect(tongLenh(d, ['115'])).toEqual({ n: 2, sd: 4, gt: 6, khong: 1 });
    expect(phanTramHH(0, 0)).toBeNull();
    expect(phanTramHH(90, 10)).toBe(10);
  });
  it('chưa ghép: tháng cao bất thường, tháng thấp nhất', () => {
    const th = thang.map(() => 100), hh = thang.map(() => 0), cg = thang.map((_, i) => (i === 14 ? 30 : i === 5 ? 1 : 4));
    const r = chuaGhep({ th, hh, cg });
    expect(r.noi).toEqual([12]);
    expect(r.thap).toBe(5);
    expect(r.giua).toBe(4);
    expect(chuaGhep({ th: hh, hh, cg: hh })).toMatchObject({ thap: null, giua: null, noi: [], coSo: false });
  });
  it('về so xuất theo quyền giá', () => {
    const cap = capVeXuat(d, []);
    expect(cap.find(x => x.m === '101')).toMatchObject({ a: 0, b: 3000 });
    expect(chonCap(cap, true, false).map(x => x.m)).toEqual(['101', '115']);
    expect(veQuaIt(cap, true).map(x => x.m)).toEqual(['101']);
    expect(tieuDeVeXuat(chonCap(cap, true, false), false, soDo(true).ve)).toBe('Gỗ: xuất nhiều hơn về 3.0 tỷ');
    expect(capVeXuat({ ...d, coGia: false }, ['101'])[0].b).toBe(4);
    expect(tieuDeVeXuat([], false, soDo(false).ve)).toBe('Không có số về và xuất');
    // Không quyền giá, nhóm chỉ có dòng về không mã (ve = null): bỏ khỏi so về / xuất, không báo "về 0 mã"
    const k = { ...d, coGia: false, n: { ...d.n, 117: { ...d.n['101'], ten: 'Mua ngoài', ve: null, ma3: 40 } } };
    expect(capVeXuat(k, []).map(x => x.m)).not.toContain('117');
    expect(veQuaIt(capVeXuat(k, []), false).map(x => x.m)).not.toContain('117');
  });
  it('dòng bảng', () => {
    const kn = (k: string, n: string, v: number): KhoaNhom => [k, n, [v, v, v, v, v, v, 7], [1, 1, 1, 1, 1, 1, 9], 2];
    const r = dongKhoa([kn('A', '101', 1), kn('A', '115', 2), kn('B', '101', 0)], []);
    expect(r[0]).toMatchObject({ k: 'A', m: [3, 3, 3, 3, 3, 3], nay: 14, hh: 12, so: 4 });
    expect(r[0].con).toHaveLength(2);
    expect(dongKhoa([kn('A', '101', 1), kn('A', '115', 2)], ['115'])[0].m[0]).toBe(2);
    // Xưởng có 13 tháng: lấy 6 tháng đủ cuối, bỏ tháng đang chạy
    expect(dongKhoa([['X', '101', [9, 9, 9, 9, 9, 9, 1, 1, 1, 1, 1, 1, 5], new Array(13).fill(0), 1]], [])[0]).toMatchObject({ m: [1, 1, 1, 1, 1, 1], nay: 5 });
    expect(dongNhom(d, ['101'])[0].m).toEqual([1000, 1000, 1000, 1000, 1000, 1000]);
    expect(xepDong([{ k: 'a', n: '', m: [0], nay: 0, hh: 0, so: 0, con: [] }, ...r]).map(x => x.k)).toEqual(['A', 'B']);
  });
  it('nhãn, mã', () => {
    expect(nhanKhoang(thang)).toEqual({ nay: 'T11/26', truoc: 'T10/26', k3: 'T8/26–T10/26', k6: 'T5/26–T10/26', k12: 'T11/25–T10/26' });
    expect(tachMa(' 000100, 200 100')).toEqual(['100', '200']);
    expect(tenNhomTH(d, '-')).toBe('Chưa phân nhóm');
    expect(tenNhomTH(d, '115')).toBe('115 Phụ kiện');
    expect(soCot(true, [500])(500)).toBe('500 tr');
    expect(soCot(true, [5000])(5000)).toBe('5.0 tỷ');
    expect(soCot(false, [5000])(5000)).toBe('5,000');
  });

  it('27/11: cột chồng 6 nhóm + Khác, TB 3 tháng trước, nhóm góp chính', () => {
    const c = cotTheoNhom(d, [], 1);
    expect(c.ma).toEqual(['101', 'khac']);
    expect(c.v).toHaveLength(13);
    expect(c.v[0]).toEqual([1000, 11]);
    expect(cotTheoNhom(d, ['115']).ma).toEqual(['115']);
    expect(tb3Truoc([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13])[3]).toBe(2);
    expect(tb3Truoc([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13])[0]).toBeNull();
    const tang = { thang, n: { 101: nhom(0, { th: thang.map((_, i) => (i >= 11 ? 200 : 100)) }), 115: nhom(10) } } as unknown as TongQuanTH;
    const g = nhomDongGop(tang, []);
    expect(g.chinh?.m).toBe('101');
    expect(tieuDeCotNhom(g, v => String(Math.round(v)))).toMatch(/tăng .* nhiều nhất: Gỗ \(\+100\/tháng\)/);
    expect(tieuDeCotNhom(nhomDongGop(d, []), String)).toMatch(/gần như không đổi/);
  });
  it('27/11: Z14 gần 0 chỉ là cờ khi nhóm từng ≥ 5% và ≥ 2 tháng đủ < 1%', () => {
    const p = [6, 6, 5, 7, 6, 6, 5, 6, 0.2, 0.1, 0.3, 0.4, 0.5];
    expect(thangZ14GanKhong(p)).toBe(8);
    expect(thangZ14GanKhong([6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 0.1, 0])).toBeNull(); // chỉ 1 tháng đủ
    expect(thangZ14GanKhong([0.5, 0.4, 0.3, 0.5, 0.4, 0.3, 0.5, 0.4, 0.3, 0.2, 0.1, 0.2, 0.1])).toBeNull(); // chưa từng ≥ 5%
  });
  it('27/11: chưa ghép theo tuổi lệnh, lệnh mới, mã kho chung sắp hết', () => {
    const x = nhom(100, { cg: thang.map(() => 30), cgm: thang.map(() => 40) });
    expect(chuaGhepTuoi(x)[12]).toEqual([80, 30, 0]); // cgm không vượt cg
    expect(chuaGhepTuoi(nhom(100, { cg: thang.map(() => 30), cgm: thang.map(() => 10) }))[0]).toEqual([80, 10, 20]);
    expect(laLenhMoi('2026-10-01', '2026-11-26', 60)).toBe(true);
    expect(laLenhMoi('2026-09-01', '2026-11-26', 60)).toBe(false);
    expect(laLenhMoi('', '2026-11-26', 60)).toBe(false);
    const ma = (k: string, du: number, chung: 0 | 1, nh = '101'): MaTH => [k, k, nh, 'M', [], 0, 0, 0, 1, 'M', 'B6', du, null, chung];
    const ds = [ma('1', 0.5, 1), ma('2', 0.1, 1), ma('3', 0.05, 0), ma('4', 0.2, 1, '115')];
    expect(b6KhoChung(ds, []).map(m => m[0])).toEqual(['2', '4', '1']);
    expect(b6KhoChung(ds, ['101']).map(m => m[0])).toEqual(['2', '1']);
    expect(soNgayCon(ds[0])).toBe(15);
    expect([tenAn('BTP'), tenAn('TP')]).toEqual(['Bán thành phẩm xuất lại', 'Thành phẩm xuất lại']);
  });
});

describe('view 3 Tiêu hao · rà soát lần 2', () => {
  const t15 = (a: number, b: number, k: number) => thang.map((_, i) => (i < 2 + k ? a : b)); // 13 tháng cuối bắt đầu ở chỉ số 2
  it('điểm gãy theo nhóm: mức 2 đoạn, nhóm tăng nhiều nhất, đường mặt bằng', () => {
    const dd = { thang, n: { 101: nhom(0, { th: t15(30000, 50000, 7) }), 115: nhom(0, { th: t15(13000, 18000, 7) }) } } as unknown as TongQuanTH;
    const g = gayNhom(dd, []);
    expect(g).toMatchObject({ k: 7, a: 43000, b: 68000 });
    expect(g?.chinh?.ten).toBe('101 Gỗ');
    expect(tieuDeGay(g!, thang.slice(-13), soDo(true).f)).toBe('Từ T6/26 xưởng dùng ~68.0 tỷ/tháng, gấp 1.6 lần trước đó (~43.0 tỷ); tăng nhiều nhất: Gỗ +20.0 tỷ/tháng');
    expect(mucGay(g!)).toEqual([...new Array(7).fill(43000), ...new Array(5).fill(68000), null]);
    expect(gayNhom({ thang, n: { 101: nhom(1000) } } as unknown as TongQuanTH, [])).toBeNull(); // phẳng
  });
  it('hao hụt giảm mạnh: tính trên tổng, đoạn sau < 1/3 đoạn trước', () => {
    const hh = thang.map((_, i) => (i < 8 ? 150 : i === 13 ? 70 : 10)); // tháng đủ cuối nhích lên vẫn báo
    const r = hhGiamManh({ th: thang.map(() => 1000), hh });
    expect(r?.k).toBe(6);
    expect(r!.truoc).toBeGreaterThan(12);
    expect(r!.sau).toBeLessThan(3);
    expect(hhGiamManh({ th: thang.map(() => 1000), hh: thang.map(() => 50) })).toBeNull();
    expect(tieuDeHaoHut([4600, 4600, 4600, 4600, 4600, 4600, 2000, 2000, 2000, 2000, 2000, 2000, 300], thang.slice(-13), soDo(true).f, { ten: '111 Đá', p: 18.6 }))
      .toBe('Hao hụt giảm từ ~4.6 tỷ/tháng (T11/25–T2/26) còn ~2.0 tỷ (T8/26–T10/26); Đá cao nhất 19%');
  });
  it('chưa ghép 2 lớp, tháng đầu có số ghép, tiêu đề', () => {
    const cg = thang.map((_, i) => [0, 0, 0, 0, 0, 0, 4000, 5000, 4500, 4300, 4700, 9000, 13000, 22000, 18000][i]);
    const cgm = thang.map((_, i) => (i >= 12 ? [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1000, 15000, 16000][i] : 0));
    const h = chuaGhepHai({ th: thang.map(() => 70000), hh: thang.map(() => 0), cg, cgm });
    expect(h.v[12]).toEqual([16000, 2000]);
    const j0 = dauCoGhep(h.v, h.xuat);
    expect(j0).toBe(4);
    expect(tieuDeGhep(h.v, thang.slice(-13), j0, soDo(true).f)).toBe('Chưa ghép công trình tăng từ ~4.5 tỷ/tháng (T3/26–T7/26) lên 22.0 tỷ ở T10/26; lệnh cũ còn treo ~52.5 tỷ từ T3/26');
  });
  it('lệnh: tuổi theo lần xuất đầu của cả lệnh, gộp theo lệnh', () => {
    const l: LenhTH[] = [['A', '106', 'Plant khối OEM', 6, 900, '2026-10-19', '2026-10-19', '2026-09-03'], ['A', '101', 'Plant khối OEM', 2, 50, '2026-09-03', '2026-09-05', '2026-09-03'], ['B', '101', 'x', 1, 100, '2026-11-02', '2026-11-02']];
    expect(soNgayLenh(l[0], '2026-11-26')).toBe(84);
    expect(tuLenh(l[2])).toBe('2026-11-02'); // máy chủ cũ chưa có [7]
    const g = gopLenhFE(l);
    expect(g.map(x => [x[0], x[1], x[3], x[4], x[8]])).toEqual([['A', '106', 8, 950, 2], ['B', '101', 1, 100, 1]]);
    expect(tenKhoi('Plant khối công trình')).toBe('Công trình');
    expect(tenKhoi('Xưởng Đặc Biệt')).toBe('Xưởng Đặc Biệt');
  });
  it('chữ số ngày còn, số lượng, gộp nhóm nhỏ', () => {
    const m = (du: number | null) => ['1', 'a', '101', 'M3', [], 0, 0, 0, 381, 'CD3', 'B6', du, null, 1] as unknown as MaTH;
    expect([chuNgayCon(m(0.01)), chuNgayCon(m(0.5)), chuNgayCon(m(null))]).toEqual(['<1', '15', '—']);
    expect([chuSL(381), chuSL(381.25)]).toEqual(['381', '381.3']);
    const r = (k: string, v: number) => ({ k, n: k, m: [v, 0, 0, 0, 0, 0], nay: 0, hh: 0, so: 1, con: [] });
    const g = gopDongNho([r('101', 5000), r('-', 3), r('122', 0.5)], 100);
    expect(g.map(x => [x.k, x.khac])).toEqual([['101', undefined], ['khac', 2]]);
    expect(gopDongNho([r('101', 5000), r('-', 3)], 100)).toHaveLength(2); // 1 dòng nhỏ thì giữ nguyên
  });
});

describe('doanSauToi', () => {
  it('từ ngày sau toi tới cuối tháng; ngày cuối tháng => null', () => {
    expect(doanSauToi('2026-12-02')).toEqual({ ngayTu: '2026-12-03', ngayDen: '2026-12-31' });
    expect(doanSauToi('2028-02-27')).toEqual({ ngayTu: '2028-02-28', ngayDen: '2028-02-29' });
    expect(doanSauToi('2026-11-30')).toBeNull();
    expect(doanSauToi('')).toBeNull();
  });
});
