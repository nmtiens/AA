import { describe, expect, it } from 'vitest';
import type { DongPr } from '../../../services/vatTuApi';
import * as E from './excel';
import { theoMa, type Dong } from './xuLy';

const r = (x: Partial<Dong>): Dong => ({
  pr: '0010012345', pl: 10, ma: '1400000001', ten: '=1+1', m: ['1400000001', '=1+1', 5, 2, 'KG', 0.4], nhom: '115', ct: 'CT1', ncc: '', dvt: 'KG',
  ngayPr: '2026-11-01', can: null, han: '2026-11-08', sl: 3, g: 10, kg: false, mp: false, t: 'tre', tuoi: 22, treN: 15, canN: null, ...x,
});
const may = { soPr: '0010012345', prLine: 10, soPo: '4500000001', ngayPr: '2026-11-01', slYeuCau: 5, tt: 'tre', thanhTien: 2.5, nhaCungCap: 'A' } as DongPr;
const o = (b: ReturnType<typeof E.bangDongXuat>, i: number, ten: string) => b.bang[i + 1][b.bang[0].indexOf(ten)];

describe('Excel view 2', () => {
  it('ghép dòng máy chủ theo PR + dòng, giữ thứ tự đang xem, dòng thiếu vẫn có', () => {
    const b = E.bangDongXuat([r({ pr: '9', t: 'chuaMua', kg: true }), r({})], [may], true);
    expect(b.bang).toHaveLength(3);
    expect(b.thieu).toBe(1);
    expect(o(b, 0, 'Số PR')).toBe('9');
    expect(o(b, 0, 'Số ngày trễ')).toBeNull();
    expect(o(b, 0, 'Giá trị còn (triệu)')).toBeNull();
    expect(o(b, 1, 'Số PR')).toBe('0010012345');
    expect(o(b, 1, 'Số PO')).toBe('4500000001');
    expect(o(b, 1, 'SL yêu cầu')).toBe(5);
    expect(o(b, 1, 'Ngày PR')).toBe('01/11/2026');
    expect(o(b, 1, 'Số ngày trễ')).toBe(15);
    expect(new Set(b.bang.map(h => h.length)).size).toBe(1);
  });
  it('không quyền giá: không cột tiền / NCC', () => {
    const b = E.bangDongXuat([r({})], [may], false);
    expect(b.bang[0].some(x => /triệu|đơn giá|cung cấp/i.test(String(x)))).toBe(false);
    expect([...E.cotMaXuat(false, true).map(c => c.ten), ...E.cotNhomXuat(false, true, n => n).map(c => c.ten)].some(t => /triệu/.test(t))).toBe(false);
  });
  it('bộ lọc gửi máy chủ', () => {
    expect(E.locXuat([r({}), r({ t: 'dungHen' })])).toEqual({ loc: { trangThai: ['dungHen', 'motPhan', 'tre'], nhom: ['115'] }, ma: '1400000001' });
    expect(E.locXuat([r({}), r({ ma: '', nhom: '-' })])).toEqual({ loc: { trangThai: ['tre'], nhom: ['115', '-'] } });
  });
  it('bảng mã: mã là chữ, số là số', () => {
    const [x] = theoMa([r({})]);
    expect(E.cotMaXuat(true, true).map(c => c.f(x))).toEqual(['1400000001', '=1+1', 0, 0, 1, 0, 0, 0, 0, 10, 5, 2, 'KG', 0.4]);
  });
});
