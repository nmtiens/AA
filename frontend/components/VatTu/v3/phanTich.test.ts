import { describe, expect, it } from 'vitest';
import type { LoaiSP, MaPT, NhomTH, TongQuanTH } from '../../../services/vtTieuHaoApi';
import {
  lspTheoNhom,
  chonTb3, congThang, cua12, dongGop, duBao, laMaDu, laMaHh, maHaoHut, maXuHuong, matBang, mucTang, nhomDau, nhomHaoHut, nhomXuHuong, ptDau, saiSoThuLai,
  tabMacDinh, tenLoai, tenLoaiCau, tieuDeHaoHutNhom, tieuDeLoai, tieuDeMaXh, tieuDeXuHuong, xepLoai,
} from './phanTich';

// 13 tháng: 12 tháng đủ 2025-11..2026-10 + tháng đang chạy 2026-11
const THANG = Array.from({ length: 13 }, (_, i) => congThang('2025-11', i));
const nhomTH = (ten: string, th: number[], hh: number[] = new Array(13).fill(0)): NhomTH => ({
  ten, th, hh, cg: new Array(13).fill(0), cgm: new Array(13).fill(0), z: new Array(13).fill(0), n22: [0, 0, 0, 0],
  ma: 0, ve: 0, ma3: 0, g0: [0, 0], b6: [0, 0], kt: [0, 0],
});
const nua = (a: number, b: number, nay = 0) => [...new Array(6).fill(a), ...new Array(6).fill(b), nay];
const tq = (n: Record<string, NhomTH>) => ({ n, thang: THANG }) as Pick<TongQuanTH, 'n' | 'thang'>;
const ma = (o: Partial<{ th: number[]; hh: number; z: number; sl1: number; sl2: number; ct: number | null; nhom: string }> = {}): MaPT =>
  ['1', 'MÃ', o.nhom ?? '101', 'KG', o.th ?? new Array(12).fill(30), o.hh ?? 0, 0, o.hh ?? 0, o.sl1 ?? 100, o.sl2 ?? 100, o.z ?? 0, o.ct ?? null, o.ct ? 'CT26-001' : null];

describe('mức tăng chung / mặt bằng', () => {
  it('12 tháng đủ bỏ tháng đang chạy; nửa sau so nửa đầu', () => {
    expect(cua12(THANG)).toMatchObject({ i0: 0, n: 12 });
    expect(cua12(THANG).t12).toHaveLength(12);
    expect(mucTang(nua(100, 155).slice(0, 12))).toBeCloseTo(55);
    expect(mucTang(nua(0, 5).slice(0, 12))).toBeNull();
    expect(matBang(nua(40, 60).slice(0, 12))).toEqual({ a: 40, b: 60 });
    expect(ptDau(55)).toBe('+55%');
    expect(ptDau(-23.4)).toBe('−23%');
  });
});

describe('xu hướng theo nhóm', () => {
  const d = tq({
    102: nhomTH('Tấm/Ván', nua(1000, 1500)), 106: nhomTH('Vải', nua(100, 250)), 110: nhomTH('Kính', nua(50, 16)),
    114: nhomTH('Nhỏ', nua(0.1, 2.7)), 107: nhomTH('Da', nua(20, 75)),
  });
  it('so mức chung, bỏ nhóm dưới ngưỡng 0,15% tổng', () => {
    const ds = nhomXuHuong(d, 55);
    expect(ds.map(x => x.m)).toEqual(['107', '106', '102', '110']);
    expect(ds[0].chenh).toBeCloseTo(275 - 55);
    expect(ds[2].chenh).toBeCloseTo(-5);
    expect(nhomXuHuong(d, 55, ['106']).map(x => x.m)).toEqual(['106']);
  });
  it('tiêu đề: 2 nhóm nhanh nhất + nhóm giảm thật', () => {
    expect(tieuDeXuHuong(nhomXuHuong(d, 55), 55)).toBe('Da (+275%) và Vải (+150%) tăng nhanh hơn hẳn mức chung +55%; Kính (−68%) giảm');
    expect(tieuDeXuHuong([], 55)).toMatch(/Chưa đủ/);
  });
});

describe('xu hướng theo mã', () => {
  it('đủ dữ liệu ≥ 9/12 tháng và ≥ ngưỡng; tách nhanh / chậm; nhãn theo dự án', () => {
    const p = {
      nguong: 200,
      ma: [
        { ...ma({ sl1: 100, sl2: 300, ct: 0.9 }) }, ma({ sl1: 100, sl2: 120 }), ma({ sl1: 100, sl2: 160 }),
        ma({ th: [...new Array(8).fill(100), 0, 0, 0, 0], sl1: 1, sl2: 9 }),
      ].map((x, i) => { x[0] = String(i); return x; }),
    };
    expect(laMaDu(p.ma[3], 200)).toBe(false);
    const k = maXuHuong(p, 55);
    expect(k.du).toHaveLength(3);
    expect(k.nhanh.map(m => m.x[0])).toEqual(['0']);
    expect(k.nhanh[0].duAn).toBe(true);
    expect(k.cham.map(m => m.x[0])).toEqual(['1']); // +20% < 55 − 20; +60% ở giữa không vào danh sách nào
    expect([k.noi, k.moi.length, k.het.length]).toEqual([false, 0, 0]);
  });

  // Nhóm 107 (Da): không mã nào xuất đều tháng — 3 mã mới chỉ xuất nửa sau, 1 mã cũ tăng nhanh, 1 mã ngừng, 1 mã nhỏ dưới ngưỡng nhỏ
  const nua12 = (a: number, b: number) => [...new Array(6).fill(a), ...new Array(6).fill(b)];
  const pDa = {
    nguong: 200, nguongNhom: 20,
    ma: [
      ma({ nhom: '107', th: [0, 0, 0, 0, 0, 0, 0, 500, 500, 0, 0, 0], sl1: 0, sl2: 50 }),
      ma({ nhom: '107', th: [0, 0, 0, 0, 0, 0, 300, 0, 0, 0, 0, 300], sl1: 0, sl2: 40, ct: 0.95 }),
      ma({ nhom: '107', th: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 100, 0], sl1: 0, sl2: 5 }),
      ma({ nhom: '107', th: [50, 0, 0, 50, 0, 0, 0, 200, 0, 0, 200, 0], sl1: 10, sl2: 40 }),
      ma({ nhom: '107', th: [0, 90, 0, 0, 0, 0, ...new Array(6).fill(0)], sl1: 9, sl2: 0 }),
      ma({ nhom: '107', th: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 10, 0], sl1: 0, sl2: 1 }),
      ma({ nhom: '101', th: nua12(30, 60), sl1: 100, sl2: 200 }),
    ].map((x, i) => { x[0] = `M${i}`; return x; }),
  };
  it('không lọc nhóm: giữ luật đủ dữ liệu; mã mới / ngừng chỉ từ ngưỡng lớn', () => {
    const k = maXuHuong(pDa, 55);
    expect(k.du.map(m => m.x[0])).toEqual(['M6']);
    expect(k.nhanh.map(m => m.x[0])).toEqual(['M6']); // +100% so +55%
    expect(k.moi.map(m => m.x[0])).toEqual(['M0', 'M1']); // M2 (100) dưới ngưỡng lớn 200
    expect(k.het).toHaveLength(0);
    expect(tieuDeMaXh(k, 55, v => `${v} tr`)).toBe('1 mã tăng nhanh hơn mức chung +55%, 0 mã chậm hơn hoặc giảm; 2 mã mới xuất hiện ở nửa sau');
    expect(tieuDeMaXh(maXuHuong({ ...pDa, ma: pDa.ma.slice(0, 5) }, 55), 55, String)).toBe('Không có mã đủ dữ liệu (xuất ≥ 9/12 tháng); 2 mã mới xuất hiện ở nửa sau');
  });
  it('lọc 1 nhóm: nới ngưỡng, tách mới / nhanh / ngừng; đóng góp; tab mặc định; tiêu đề nói rõ', () => {
    const k = maXuHuong(pDa, 55, ['107']);
    expect([k.noi, k.nguongXet, k.xet.length]).toEqual([true, 20, 5]); // M5 (10) dưới ngưỡng nhỏ
    expect(k.moi.map(m => m.x[0])).toEqual(['M0', 'M1', 'M2']);
    expect(k.moi[1].duAn).toBe(true);
    expect(k.nhanh.map(m => m.x[0])).toEqual(['M3']); // SL +300%
    expect(k.het.map(m => m.x[0])).toEqual(['M4']);
    expect(k.cham).toHaveLength(0);
    // nhóm: nửa đầu 190 (M3 100 + M4 90), nửa sau 2.110 (+ M5 10)
    const g = dongGop(k, 190, 2110);
    expect(g.tang).toBe(1920);
    expect(g.moi).toEqual({ n: 3, doi: 1700 });
    expect(g.nhanh).toEqual({ n: 1, doi: 300 });
    expect(g.het).toEqual({ n: 1, doi: -90 });
    expect(g.khac).toBe(10);
    expect(tabMacDinh(k)).toBe('moi');
    expect(tieuDeMaXh(k, 55, v => `${v} tr`, { ten: 'Da', h1: 190, h2: 2110 }))
      .toBe('Da tăng +1,011% chủ yếu do 3 mã mới (+1700 tr); 1 mã cũ tăng nhanh hơn mức chung, 1 mã ngừng xuất');
  });
  it('lọc 1 nhóm giảm: loại dẫn cùng chiều giảm; không mã nào thì nói lý do, không ra 0 mã … 0 mã', () => {
    const p = { nguong: 200, ma: [ma({ nhom: '110', th: nua12(50, 10), sl1: 100, sl2: 20 }), ma({ nhom: '110', th: nua12(5, 6), sl1: 10, sl2: 16 })] };
    const k = maXuHuong(p, 55, ['110']);
    expect(k.nguongXet).toBe(20); // máy chủ cũ: nguong ÷ 10
    expect(tabMacDinh(k)).toBe('cham');
    expect(tieuDeMaXh(k, 55, String, { ten: 'Kính', h1: 330, h2: 96 })).toBe('Kính giảm −71% chủ yếu do 1 mã cũ chậm hơn hoặc giảm (−240)');
    const r = tieuDeMaXh(maXuHuong({ nguong: 200, nguongNhom: 20, ma: [] }, 55, ['110']), 55, String, { ten: 'Kính', h1: 330, h2: 96 });
    expect(r).toMatch(/^Kính giảm −71%: không mã nào của nhóm từ 20/);
    expect(tieuDeMaXh(maXuHuong({ nguong: 200, ma: [] }, 55, ['110']), 55, String, { ten: 'Kính', h1: 330, h2: 96 })).toMatch(/máy chủ bản cũ/);
    const sat = maXuHuong({ nguong: 200, ma: [ma({ nhom: '102', th: nua12(50, 80), sl1: 100, sl2: 160 })] }, 55, ['102']);
    expect(tieuDeMaXh(sat, 55, String, { ten: 'Tấm/Ván', h1: 300, h2: 480 })).toMatch(/đổi số lượng sát mức chung/);
    expect(tabMacDinh(sat)).toBe('nhanh');
    // Nhóm tăng mà chỉ có mã 'chậm hơn' (vẫn tăng nhưng dưới mức chung): không gán là nguyên nhân tăng
    const cham = maXuHuong({ nguong: 200, ma: [ma({ nhom: '109', th: nua12(50, 55), sl1: 100, sl2: 110 })] }, 55, ['109']);
    expect(tieuDeMaXh(cham, 55, String, { ten: 'Mây, tre', h1: 300, h2: 360 })).toBe('Mây, tre tăng +20%; 1 mã cũ chậm hơn hoặc giảm');
  });
});

describe('hao hụt', () => {
  it('nhóm: % 12 tháng, 2 nửa năm, cờ giảm mạnh; tiêu đề chỉ xét nhóm giữ ≥ 5% tiền hao hụt', () => {
    const d = tq({
      111: nhomTH('Đá', nua(4000, 4000), nua(1000, 950)), 101: nhomTH('Gỗ', nua(10000, 10000), nua(2600, 360)),
      110: nhomTH('Kính', nua(100, 100), nua(30, 30)), 102: nhomTH('Tấm/Ván', nua(2000, 2000), nua(5, 5)),
    });
    const ds = nhomHaoHut(d, 1000);
    expect(ds.map(x => x.m)).toEqual(['110', '111', '101', '102']);
    expect(ds.find(x => x.m === '101')?.giamManh).toBe(true);
    expect(ds.find(x => x.m === '111')?.giamManh).toBe(false);
    expect(tieuDeHaoHutNhom(ds)).toBe('Đá (19.6%) và Gỗ (12.9%) hao hụt cao nhất; Gỗ, Đá, Kính giữ 100% tiền hao hụt 12 tháng'); // Kính % cao nhưng < 5% tiền hao hụt
  });
  it('mã: ≥ 3 tháng Z14; > 50% hoặc chỉ Z14 để riêng (không xếp hạng)', () => {
    const ds = [ma({ hh: 60, z: 4 }), ma({ hh: 20, z: 2 }), ma({ th: [100, ...new Array(11).fill(0)], hh: 400, z: 1 }), ma({ hh: 120, z: 5 })]
      .map((x, i) => { x[0] = String(i); return x; });
    expect(ds.map(x => laMaHh(x, 200))).toEqual([true, false, true, true]);
    const k = maHaoHut({ ma: ds, nguong: 200 });
    expect(k.thuong.map(x => x[0])).toEqual(['3', '0']);
    expect(k.co.map(x => x[0])).toEqual(['2']);
  });
});

describe('loại sản phẩm', () => {
  const l = (k: string, th: number, nhom: Array<[string, number]>): LoaiSP => ({ k, th, hh: 0, th1: th / 2, th2: th / 2, nhom: nhom.map(([m, v]) => [m, v, 0]), ma: [] });
  const ds = [
    l('-', 60, [['101', 20]]), l('03. TỦ', 100, [['102', 33]]), l('08. TƯỜNG', 140, [['102', 36]]), l('09. SÀN', 33, [['111', 18]]), l('02. GHẾ', 72, [['106', 22]]),
  ];
  it('tên, xếp (Chưa xác định cuối), nhóm dẫn đầu', () => {
    expect(tenLoai('08. TƯỜNG')).toBe('G08. TƯỜNG');
    expect(tenLoaiCau('06. TỦ ÁO')).toBe('G06. Tủ áo');
    expect(tenLoai('-')).toBe('Chưa xác định');
    expect(xepLoai(ds).map(x => x.k)).toEqual(['08. TƯỜNG', '03. TỦ', '02. GHẾ', '09. SÀN', '-']);
    expect(nhomDau(ds[3])?.[0]).toBe('111');
  });
  it('tiêu đề: 2 loại đầu trên tổng và trên phần đã phân loại', () => {
    const ten = (m: string) => ({ 102: 'Tấm/Ván', 111: 'Đá', 106: 'Vải' } as Record<string, string>)[m] ?? m;
    expect(tieuDeLoai(ds, ten)).toBe('G08. Tường và G03. Tủ dùng 59% vật tư 12 tháng (70% phần đã phân loại); Tấm/Ván dẫn đầu 2/4 loại, G09. Sàn chủ yếu Đá (55%)');
  });
});

describe('dự báo', () => {
  it('TB 3 tháng đủ gần nhất, dải ±25%, 3 tháng sau tháng đang chạy', () => {
    const v = [40, 50, 60, 70, 67.4, 58.8, 69.6], t = v.map((_, i) => congThang('2026-04', i));
    const k = duBao(v, t, '2026-11', null);
    expect(k.tb3).toBeCloseTo(65.27, 1);
    expect([k.thap, k.cao].map(x => Math.round(x * 10) / 10)).toEqual([49, 81.6]);
    expect(k.thang).toEqual(['2026-12', '2027-01', '2027-02']);
    expect(congThang('2026-12', 1)).toBe('2027-01');
  });
  it('tháng đầu có 262 làm gãy chuỗi (lệch > 25%) thì bỏ khỏi TB', () => {
    const t = ['2026-07', '2026-08', '2026-09', '2026-10', '2026-11'];
    expect(chonTb3([70, 67, 59, 70, 47], t, '2026-11')).toEqual({ chi: [1, 2, 3], boGay: '2026-11' });
    expect(chonTb3([70, 67, 59, 70, 64], t, '2026-11')).toEqual({ chi: [2, 3, 4], boGay: null });
    expect(chonTb3([70, 67, 59, 70, 47], t, null).boGay).toBeNull();
  });
  it('sai số thử lại: chuỗi phẳng = 0; thiếu tháng => null', () => {
    expect(saiSoThuLai(new Array(15).fill(10))).toBe(0);
    expect(saiSoThuLai(new Array(8).fill(10))).toBeNull();
    const s = saiSoThuLai([10, 10, 10, 20, 20, 20, 10, 10, 10, 20, 20, 20, 10, 10, 10]);
    expect(s).toBeGreaterThan(0);
  });
});

describe('loại sản phẩm theo bộ lọc nhóm (01/12/2026)', () => {
  const ds: LoaiSP[] = [
    { k: '08. TƯỜNG', th: 600, hh: 25, th1: 260, th2: 340, nhom: [['102', 500, 5, 200], ['105', 100, 20, 60]],
      ma: [['11', 'VÁN', '102', 'TAM', 400, 3], ['21', 'INOX', '105', 'TAM', 90, 2], ['22', 'THÉP', '105', 'KG', 10, 5]] },
    { k: '03. TỦ', th: 300, hh: 0, th1: 100, th2: 200, nhom: [['102', 300, 0, 100]], ma: [['12', 'VÁN 2', '102', 'TAM', 300, 1]] },
  ];
  it('không lọc: giữ nguyên số loại', () => {
    expect(lspTheoNhom(ds).map(x => [x.k, x.th])).toEqual([['08. TƯỜNG', 600], ['03. TỦ', 300]]);
  });
  it('lọc 105: chỉ còn loại có nhóm 105, số + nửa năm + mã theo nhóm', () => {
    const r = lspTheoNhom(ds, ['105']);
    expect(r.map(x => [x.k, x.th, x.hh, x.th1, x.th2])).toEqual([['08. TƯỜNG', 100, 20, 60, 40]]);
    expect(r[0].ma.map(m => m[0])).toEqual(['21', '22']);
    expect(r[0].nhom).toEqual([['105', 100, 20, 60]]);
  });
  it('máy chủ cũ thiếu tiêu hao nửa đầu: th1 = 0', () => {
    const cu = ds.map(x => ({ ...x, nhom: x.nhom.map(([m, a, b]) => [m, a, b] as [string, number, number]) }));
    expect(lspTheoNhom(cu, ['102'])[0].th1).toBe(0);
  });
});
