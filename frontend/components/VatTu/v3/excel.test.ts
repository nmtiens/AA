import { describe, expect, it } from 'vitest';
import type { MaTH, TongQuanTH } from '../../../services/vtTieuHaoApi';
import { cotExcelBang, dongMa, khoangThang, locDong } from './xuLy';

const thang = Array.from({ length: 13 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`).slice(0, 12);
const d = { thang: ['2025-12', ...thang], toi: '2026-12-10', n: { 101: { ten: 'Gỗ', b6: [2, 1], ve: 5 } } } as unknown as TongQuanTH;
const ma: MaTH = ['0100', '=Keo', '101', 'KG', [0, 0, 0, 0, 0, 0, 1, 2, 3, 4, 5, 6.1, 7], 2, 1, 3, 9, 'KG', 'B6', 0.5, [2, 10, 0, 0]];

describe('Tiêu hao: Excel + bộ lọc chứng từ', () => {
  it('lọc của 1 dòng', () => {
    expect(locDong('nhom', '-', ['101'])).toEqual({ nhom: '-' });
    expect(locDong('ma', '5', ['101'])).toEqual({ ma: '5' });
    expect(locDong('hex', 'A, B', ['101', '115'])).toEqual({ hex: 'A, B', nhom: '101,115' });
    expect(locDong('ct', 'CT1', []).nhom).toBeUndefined();
    expect(khoangThang(d, 6, 11)).toEqual({ tu: '2026-06', den: '2026-11' });
  });
  it('cột: mã là chữ, số là số; không quyền giá thì không có cột tiền', () => {
    const r = dongMa([ma])[0];
    const o = Object.fromEntries(cotExcelBang('ma', d, true).map(c => [c.ten, c.f(r)]));
    expect(o['Mã VT (SAP)']).toBe('0100');
    expect(o['Tổng 6 tháng (triệu)']).toBe(21.1);
    expect(o['Đang về (triệu)']).toBe(10);
    for (const t of ['nhom', 'ct', 'xuong', 'ma', 'hex'] as const) expect(cotExcelBang(t, d, false).some(c => /triệu|giá/i.test(c.ten))).toBe(false);
    expect(cotExcelBang('nhom', d, true, true).some(c => /Mã sắp hết|Về/.test(c.ten))).toBe(false);
  });
});
