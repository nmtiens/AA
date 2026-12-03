import { describe, expect, it } from 'vitest';
import type { LoaiSpTH, TheoSpTH } from '../../../services/vtTieuHaoApi';
import { chuNam, fSp, khoiTheoLoai, khoiTong, maCuaLoai, nhanNam, ptHh, sheetsSp, tabTheoBoLoc, tenLoaiSp, tieuDeSp, xepLoaiSp } from './theoSp';

const L = (l: string, v: number, hh: number, khoi: LoaiSpTH['khoi']): LoaiSpTH => ({
  l, khoi, nam: [v / 2, v / 2], v, th: v - hh, hh, gt: null, sd: 1, top: l === '-' ? [] : [['1', 'ĐÁ A', v]],
});
const R = (o: Partial<TheoSpTH> = {}): TheoSpTH => ({
  chuaCo: false, coGia: false, homNay: '2026-11-30', toi: '2026-11-29', nhom: 'da', ten: 'Đá', moTa: 'Đá = …',
  nams: ['2025', '2026'], nam: ['2025', '2026'], dvts: [['M2', 100, 10, null]], dvt: 'M2', donVi: 'M2', sdDvt: 10, sdNhom: 10,
  tong: { v: 100, th: 79, hh: 21, gt: null, sd: 10, soMa: 2, nam: [40, 60] },
  dsLoai: ['03. TỦ', '09. SÀN', '-'],
  loai: [L('03. TỦ', 18, 4, 'LOOSE'), L('-', 2, 1, null), L('09. SÀN', 80, 16, 'FITOUT')],
  ma: [
    ['1', 'ĐÁ A', 'M2', [40, 50], 90, '09. SÀN', 0.889, '03. TỦ', 0.111, [0, 80, 10, 0], [10, 80, 0], 20],
    ['2', 'ĐÁ B', 'M2', [0, 10], 10, '03. TỦ', 0.8, null, null, [0, 0, 8, 2], [8, 0, 2], 1],
  ],
  cxd: [['1000001', '2', 'ĐÁ B', 'M2', 2, 1, 'Order chưa nối được HEX']], soCxd: 1,
  doiSoat: { vKhongHex: 2, vHexKhongPl: 0, vKhongOrder: 0, tyPl: 0.98 },
  ...o,
});

describe('Tiêu hao: dùng cho sản phẩm nào', () => {
  it('tên loại, khối, năm', () => {
    expect(tenLoaiSp('09. SÀN')).toBe('G09. Sàn');
    expect(tenLoaiSp('06. TỦ ÁO')).toBe('G06. Tủ áo');
    expect(tenLoaiSp('-')).toBe('Chưa xác định');
    expect([khoiTheoLoai('01. BÀN'), khoiTheoLoai('10. CỬA'), khoiTheoLoai('08. TƯỜNG'), khoiTheoLoai('-')]).toEqual(['LOOSE', 'BUILT', 'FITOUT', null]);
    expect(chuNam(R())).toBe('2025–2026');
    expect(chuNam(R({ nam: ['2026'] }))).toBe('2026');
  });
  it('tiêu đề kết luận: tổng, 3 loại lớn, hao hụt; chưa xác định xếp cuối', () => {
    expect(xepLoaiSp(R().loai).map(x => x.l)).toEqual(['09. SÀN', '03. TỦ', '-']);
    expect(tieuDeSp(R())).toBe('Đá: 100 M2 — G09. Sàn 80%, G03. Tủ 18%; hao hụt 21%');
    expect(tieuDeSp(R({ tong: { v: 0, th: 0, hh: 0, gt: null, sd: 0, soMa: 0, nam: [0, 0] } }))).toMatch(/không có xuất/);
    expect(fSp({ dvt: 'tien', donVi: 'triệu đồng' })(1500)).toBe('1.5 tỷ');
    expect(khoiTong(R())).toEqual([0, 80, 18, 2]);
  });
  it('% hao hụt: dưới 10% 1 số lẻ, rất nhỏ ghi <0.1%, dùng chung cho tiêu đề', () => {
    expect([ptHh(21.27), ptHh(1.75), ptHh(0.23), ptHh(0.02), ptHh(0)]).toEqual(['21%', '1.8%', '0.2%', '<0.1%', '0%']);
    expect(tieuDeSp(R({ tong: { v: 1000, th: 998, hh: 2, gt: null, sd: 10, soMa: 2, nam: [400, 600] } }))).toMatch(/hao hụt 0\.2%$/);
  });
  it('bấm loại: chỉ mã dùng vào loại đó, lớn trước theo loại', () => {
    expect(maCuaLoai(R(), '03. TỦ').map(m => m[0])).toEqual(['1', '2']);
    expect(maCuaLoai(R(), '09. SÀN').map(m => m[0])).toEqual(['1']);
    expect(maCuaLoai(R(), null)).toHaveLength(2);
  });
  it('Excel: 3 sheet như file mẫu; không quyền giá thì không có cột tiền', () => {
    const s = sheetsSp(R());
    expect(s.map(x => x.ten)).toEqual(['Tổng hợp', 'Đá theo nhóm SP', 'Chưa xác định']);
    const dau = s[0].bang[s[0].dauBang];
    expect(dau.slice(0, 5)).toEqual(['PHÂN LOẠI NHÓM SP', 'KHỐI', '2025 (M2)', '2026 (M2)', 'TỔNG 2025–2026 (M2)']);
    expect(s[0].bang[s[0].dauBang + 1][0]).toBe('G09. SÀN');
    expect(s[0].bang[s[0].dauBang + 3][0]).toBe('Chưa xác định');
    expect(s[0].bang[s[0].dauBang + 4][0]).toBe('TỔNG');
    expect(s.some(x => x.bang.some(r => r.some(c => typeof c === 'string' && /TIỀN|triệu/.test(c))))).toBe(false);
    const coGia = sheetsSp(R({ coGia: true, loai: R().loai.map(x => ({ ...x, gt: 5 })), tong: { ...R().tong, gt: 15 } }));
    expect(coGia[0].bang[coGia[0].dauBang]).toContain('TIỀN (triệu đồng)');
    const ma = s[1].bang[s[1].dauBang + 1];
    expect(ma.slice(0, 3)).toEqual(['1', 'ĐÁ A', 'M2']);
    expect(s[1].bang[s[1].dauBang]).toContain('Chưa xác định');
    expect(s[2].bang[s[2].dauBang + 1]).toEqual(['1000001', '2', 'ĐÁ B', 'M2', 2, 1, 'Order chưa nối được HEX']);
  });
});

describe('tab theo bộ lọc Nhóm trang + nhãn năm đang chạy (01/12/2026)', () => {
  it('đúng 1 nhóm SAP của 6 nhóm => mở tab đó; còn lại => tab mọi nhóm / nhóm đang lọc', () => {
    expect(tabTheoBoLoc([])).toBe('tat');
    expect(tabTheoBoLoc(['111'])).toBe('da');
    expect(tabTheoBoLoc(['101'])).toBe('go');
    expect(tabTheoBoLoc(['105'])).toBe('kim_loai');
    expect(tabTheoBoLoc(['115'])).toBe('phu_kien');
    expect(tabTheoBoLoc(['106'])).toBe('vai_da_mouss');
    expect(tabTheoBoLoc(['107', '108'])).toBe('vai_da_mouss');
    expect(tabTheoBoLoc(['106', '107', '108'])).toBe('vai_da_mouss');
    expect(tabTheoBoLoc(['102'])).toBe('tat'); // Ván không có nhóm SAP riêng
    expect(tabTheoBoLoc(['111', '101'])).toBe('tat');
    expect(tabTheoBoLoc(['106', '111'])).toBe('tat');
  });
  it('nhãn năm: năm đang chạy ghi tới ngày, năm đủ giữ nguyên', () => {
    expect(nhanNam('2026', '2026-11-30')).toBe('2026 (tới 30/11)');
    expect(nhanNam('2025', '2026-11-30')).toBe('2025');
    expect(nhanNam('2025', '2025-12-31')).toBe('2025');
    expect(nhanNam('2026', null)).toBe('2026');
  });
});
