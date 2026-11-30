import { describe, expect, it } from 'vitest';
import { fmtTien, gopNhom, type MucGop } from './xuLyBieuDo';

const muc = (x: Partial<MucGop>): MucGop => ({ xuong: ['2A'], ct: ['CT1'], tenCt: null, app: 1, sap: 0, huy: 0, ...x });

describe('cột Kho so với SAP', () => {
  it('nhóm theo xưởng: lệnh nhiều xưởng ở nhóm riêng, cộng đúng tổng, nhóm âm không có %', () => {
    const ds = gopNhom([muc({ app: 100, sap: 100 }), muc({ xuong: ['2A', '3A'], app: 50 }), muc({ xuong: ['3A'], app: 40, sap: 20 }), muc({ xuong: [], app: -48 })], 'xuong');
    expect(ds.map(x => x.khoa)).toEqual(['2A + 3A', '(chưa ghi)', '3A', '2A']);
    expect(ds.reduce((s, x) => s + x.app, 0)).toBe(142);
    expect(ds[2].pt).toBe(50);
    expect(ds[1].pt).toBeNull();
  });
  it('nhóm theo công trình: top theo |chênh| + Khác', () => {
    const d = Array.from({ length: 13 }, (_, i) => muc({ ct: [`CT${i}`], app: i + 1 }));
    const ds = gopNhom(d, 'ct');
    expect([ds.length, ds[0].khoa, ds[10].ten, ds[10].app]).toEqual([11, 'CT12', 'Khác (3 công trình)', 6]);
    expect(gopNhom(d.slice(0, 11), 'ct')).toHaveLength(11);
  });
  it('định dạng tiền', () => {
    expect(fmtTien(743)).toBe('743 triệu');
    expect(fmtTien(21090)).toContain('tỷ');
  });
});
