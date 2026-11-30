import { describe, expect, it } from 'vitest';
import { fileRac, khongXemTruoc, pdfCungBo } from './fileDrive';

const G = '02_SX/04_BV/02_PHIEU';
const f = (d: string, sua = '2026-08-14') => ({ ten: d.split('/').pop()!, duongDan: d, driveId: d, sua });

describe('fileDrive', () => {
  it('nhận file không xem trước được, file rác', () => {
    expect(['a.dwg', 'b.RAR', 'c.pdf', 'd.xlsx'].map(khongXemTruoc)).toEqual([true, true, false, false]);
    expect(['a.bak', 'b.dwl2', '~$x.xlsx', 'c.dwg'].map(fileRac)).toEqual([true, true, true, false]);
  });
  it('trùng tên lên trước, kể cả nằm thư mục khác', () => {
    const kq = pdfCungBo(f(`${G}/A/CAD/733. TA-10.dwg`), [f(`${G}/A/bo.pdf`), f(`${G}/B/733 ta 10.pdf`)]);
    expect(kq).toMatchObject({ trungTen: true, ds: [{ ten: '733 ta 10.pdf' }] });
  });
  it('không trùng tên: PDF thư mục trên, mới sửa lên trước', () => {
    const kq = pdfCungBo(f(`${G}/A/CAD/733.dwg`), [f(`${G}/A/R00.pdf`), f(`${G}/A/R01.pdf`, '2026-09-28'), f(`${G}/B/khac.pdf`)]);
    expect(kq.ds.map(x => x.ten)).toEqual(['R01.pdf', 'R00.pdf']);
  });
  it('không lấy PDF của bộ khác ở thư mục chung', () => {
    expect(pdfCungBo(f(`${G}/A/733.dwg`), [f(`${G}/B/khac.pdf`)]).ds).toEqual([]);
  });
});
