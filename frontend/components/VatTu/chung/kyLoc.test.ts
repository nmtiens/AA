import { describe, expect, it } from 'vitest';
import { docKyLoc, ghiKyLoc, kyMacDinh, thamSoKy, thangCuaDoan, tronThang } from './kyLoc';

describe('kỳ lọc thời gian (01/12/2026)', () => {
  it('tháng / quý / năm trọn: kỳ trước liền kề', () => {
    expect(docKyLoc('m:2026-10', '2026-11-30')).toMatchObject({ tu: '2026-10-01', den: '2026-10-31', truocTu: '2026-09-01', truocDen: '2026-09-30', chuaHet: false, nhan: 'T10/2026', nhanTruoc: 'T9/2026' });
    expect(docKyLoc('m:2026-01', '2026-11-30')).toMatchObject({ truocTu: '2025-12-01', truocDen: '2025-12-31' });
    expect(docKyLoc('q:2026-3', '2026-11-30')).toMatchObject({ tu: '2026-07-01', den: '2026-09-30', truocTu: '2026-04-01', truocDen: '2026-06-30', nhan: 'Q3/2026', nhanTruoc: 'Q2/2026' });
    expect(docKyLoc('q:2026-1', '2026-11-30')).toMatchObject({ truocTu: '2025-10-01', truocDen: '2025-12-31' });
    expect(docKyLoc('y:2025', '2026-11-30')).toMatchObject({ tu: '2025-01-01', den: '2025-12-31', truocTu: '2024-01-01', truocDen: '2024-12-31', nhan: 'Năm 2025' });
  });
  it('kỳ dở: cắt tới ngày có dữ liệu, so cùng kỳ', () => {
    const y = docKyLoc('y:2026', '2026-11-30');
    expect(y).toMatchObject({ tu: '2026-01-01', den: '2026-11-30', truocTu: '2025-01-01', truocDen: '2025-11-30', chuaHet: true });
    expect(y?.nhanTruoc).toContain('cùng kỳ');
    // tháng 3 tới 31/03 trọn; tháng 3 tới 30/03 so tháng 2 cùng 30 ngày => không vượt cuối tháng 2
    expect(docKyLoc('m:2026-03', '2026-03-30')).toMatchObject({ den: '2026-03-30', truocTu: '2026-02-01', truocDen: '2026-02-28' });
    expect(docKyLoc('m:2026-11', '2026-11-18')).toMatchObject({ den: '2026-11-18', truocTu: '2026-10-01', truocDen: '2026-10-18' });
  });
  it('ngày: kỳ trước cùng số ngày ngay trước; đảo 2 đầu; kỳ sau dữ liệu => null', () => {
    expect(docKyLoc('d:2026-11-20~2026-11-03', '2026-11-30')).toMatchObject({ kt: 'd:2026-11-03~2026-11-20', tu: '2026-11-03', den: '2026-11-20', truocTu: '2026-10-16', truocDen: '2026-11-02' });
    expect(docKyLoc('y:2027', '2026-11-30')).toBeNull();
    expect(docKyLoc('m:2026-13')).toBeNull();
    expect(docKyLoc('d:2026-02-30~2026-03-01')).toBeNull();
    expect(docKyLoc('')).toBeNull();
  });
  it('ghi khoá, mặc định, tháng của đoạn, tham số API', () => {
    expect(ghiKyLoc('q', '2026-5')).toBeNull();
    expect(ghiKyLoc('m', '2026-07')).toBe('m:2026-07');
    expect(kyMacDinh('q', '2026-11-30')).toBe('q:2026-4');
    expect(kyMacDinh('d', '2026-11-30')).toBe('d:2026-11-01~2026-11-30');
    expect(thangCuaDoan('2025-11-15', '2026-02-01')).toEqual(['2025-11', '2025-12', '2026-01', '2026-02']);
    expect(tronThang('2026-07-01', '2026-09-30')).toBe(true);
    expect(tronThang('2026-07-01', '2026-09-29')).toBe(false);
    expect(thamSoKy(docKyLoc('m:2026-10'))).toBe('kyTu=2026-10-01&kyDen=2026-10-31&truocTu=2026-09-01&truocDen=2026-09-30');
    expect(thamSoKy(null)).toBe('');
  });
});
