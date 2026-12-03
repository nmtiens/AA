import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import type { DongXuat, LspTho, TongHopXuat } from '../../../services/vtTieuHaoApi';
import { dungWorkbook } from './excelNhieuSheet';
import {
  dsNam, gopLoaiSp, keHoachTrang, khoangChon, khoaMaDvt, khucThang, ngayExcel, ptHh, sheetBoLoc, sheetChiTiet, sheetLoaiSp, sheetMa, sheetNhomThang,
  soDongSheet, tenFileXuat, thamSo,
} from './xuatTieuHao';

// 2025-01 … 2026-11 (tháng cuối = tháng đang chạy), như TongQuanTH.thang
const thang = Array.from({ length: 23 }, (_, i) => `${2025 + Math.floor(i / 12)}-${String((i % 12) + 1).padStart(2, '0')}`);

const th = (coGia: boolean): TongHopXuat => ({
  chuaCo: false, coGia, homNay: '2026-12-01', pb: 'p', tu: '2025-11', den: '2026-10', nhom: [], an: false,
  tenNhom: { 111: 'Đá', 115: 'Phụ kiện', '-': 'Chưa gắn nhóm' },
  nt: [['2025-11', '111', coGia ? 90 : null, coGia ? 10 : null, 9, 1, 3], ['2026-10', '115', coGia ? 0 : null, coGia ? 0 : null, 0, 0, 0]],
  ma: [['5', 'Đá A', '111', 'M2', 8, 2, coGia ? 90 : null, coGia ? 10 : null, 4, 10], ['', '', '115', 'CAI', 1, 0, coGia ? 1 : null, coGia ? 0 : null, 1, 1]],
  sd: 10,
});

describe('Xuất Excel Tiêu hao: thời gian + tham số', () => {
  it('12 tháng đủ = 12 tháng trước tháng đang chạy; năm; từ – đến (≤ 24 tháng, trong các tháng có dữ liệu)', () => {
    expect(khoangChon(thang, '12')).toMatchObject({ tu: '2025-11', den: '2026-10' });
    expect(dsNam(thang)).toEqual(['2025', '2026']);
    expect(khoangChon(thang, 'nam:2025')).toMatchObject({ tu: '2025-01', den: '2025-12' });
    expect(khoangChon(thang, 'nam:2026')?.nhan).toMatch(/chưa hết/);
    expect(khoangChon(thang, 'nam:2024')).toBeNull();
    expect(khoangChon(thang, 'khoang', '2025-03', '2025-05')).toMatchObject({ tu: '2025-03', den: '2025-05' });
    expect(khoangChon(thang, 'khoang', '2025-05', '2025-03')).toBeNull();
    expect(khoangChon(thang, 'khoang', '2024-12', '2025-03')).toBeNull();
    expect(khoangChon(['2024-12', ...thang], 'khoang', '2024-12', '2026-11')).toMatchObject({ tu: '2024-12' }); // đúng 24 tháng
    expect(khoangChon(['2024-11', '2024-12', ...thang], 'khoang', '2024-11', '2026-11')).toBeNull(); // 25 tháng
  });
  it('tham số, khúc 3 tháng, kế hoạch trang, tên file', () => {
    expect(thamSo({ nhom: [], an: false })).toEqual({ nhom: undefined, an: undefined });
    expect(thamSo({ nhom: ['111', '115'], an: true })).toEqual({ nhom: '111,115', an: '1' });
    expect(khucThang('2025-11', '2026-10')).toEqual([['2025-11', '2026-01'], ['2026-02', '2026-04'], ['2026-05', '2026-07'], ['2026-08', '2026-10']]);
    expect(khucThang('2026-10', '2026-11')).toEqual([['2026-10', '2026-11']]);
    expect(keHoachTrang({ thang: [['2026-09', 30000], ['2026-10', 15000], ['2026-11', 1]], co: 15000 }))
      .toEqual([{ thang: '2026-09', trang: 1 }, { thang: '2026-09', trang: 2 }, { thang: '2026-10', trang: 1 }, { thang: '2026-11', trang: 1 }]);
    expect(tenFileXuat({ nhom: [], tu: '2025-11', den: '2026-10' })).toBe('tieu-hao_tat-ca_2025-11_2026-10.xlsx');
    expect(tenFileXuat({ nhom: ['111'], tu: '2025-11', den: '2026-10' })).toBe('tieu-hao_111_2025-11_2026-10.xlsx');
    expect(tenFileXuat({ nhom: ['1', '2', '3', '4', '5'], tu: '2025-01', den: '2025-12' })).toBe('tieu-hao_5-nhom_2025-01_2025-12.xlsx');
  });
});

describe('Xuất Excel Tiêu hao: loại SP + sheet', () => {
  const khuc: LspTho[][] = [
    [['09. SÀN', '111', '5', 'M2', 3, 0, 30, 0, 2], ['-', '111', '5', 'M2', 9, 0, 90, 0, 3], ['01. BÀN', '111', '5', 'M2', 2, 1, 20, 10, 2]],
    [['01. BÀN', '111', '5', 'M2', 2, 0, 20, 0, 1], ['-', '111', '6', 'M2', 1, 0, 1, 0, 1]],
  ];
  it('cộng khúc; loại chính = loại có SL lớn nhất trừ Chưa xác định (hoà => loại xếp trước)', () => {
    const g = gopLoaiSp(khuc, true);
    expect(g.lsp.map(x => x[0])).toEqual(['01. BÀN', '09. SÀN', '-']);
    expect(g.lsp[0]).toEqual(['01. BÀN', '111', 'M2', 4, 1, 40, 10, 3]);
    expect(g.lsp[2][3]).toBe(10);
    expect(g.chinh.get(khoaMaDvt('5', 'M2'))).toBe('01. BÀN');
    expect(g.chinh.get(khoaMaDvt('6', 'M2'))).toBeUndefined();
    expect(gopLoaiSp(khuc, false).lsp.every(x => x[5] === null && x[6] === null)).toBe(true);
  });
  it('sheet: số là số, không quyền giá thì không có cột tiền, số dòng khớp API', () => {
    const g = gopLoaiSp(khuc, true);
    const nt = sheetNhomThang(th(true));
    expect(nt.bang[0]).toContain('Tiêu hao (triệu đồng)');
    expect(nt.bang[1]).toEqual(['111', 'Đá', '2025-11', 90, 10, 10, 9, 1, 3]);
    expect(nt.bang[2][5]).toBeNull(); // mẫu 0 => % trống
    expect(soDongSheet(nt)).toBe(2);
    const ma = sheetMa(th(true), g.chinh);
    expect(ma.bang[1]).toEqual(['5', 'Đá A', '111', 'Đá', 'M2', 8, 2, 20, 90, 10, 4, 'G01. BÀN', 10]);
    expect(ma.bang[2][0]).toBe('(không mã)');
    expect(ma.bang[2][11]).toBe('Chưa xác định');
    const lsp = sheetLoaiSp(g.lsp, true, th(true).tenNhom);
    expect(lsp.bang[3][0]).toBe('Chưa xác định');
    for (const s of [sheetNhomThang(th(false)), sheetMa(th(false), g.chinh), sheetLoaiSp(gopLoaiSp(khuc, false).lsp, false, {})]) {
      expect(s.bang[0].some(c => /triệu|tiền/i.test(String(c)))).toBe(false);
    }
    expect(sheetNhomThang(th(false)).bang[0]).toContain('% hao hụt (theo số dòng)');
    expect(ptHh(9, 1)).toBe(10);
    expect(ptHh(0, 0)).toBeNull();
  });
  it('chi tiết: ngày là Date, tên từ từ điển, giá trị chỉ khi có quyền giá', () => {
    const y: DongXuat = ['2026-10-05', '49001', 1, '5', '261', 2.5, 'M2', 0.75, '1000', 'X1', '7001', 'H1', 'CT26-1', '09. SÀN', '111', 'ZMM60'];
    const s = sheetChiTiet([{ dong: [y], ten: { 5: 'Đá A' } }, { dong: [{ ...y, 3: null } as unknown as DongXuat], ten: {} }], true, { 111: 'Đá' });
    expect(soDongSheet(s)).toBe(2);
    const r = s.bang[1];
    expect(r[0]).toBeInstanceOf(Date);
    expect((r[0] as Date).getDate()).toBe(5);
    expect(r.slice(1, 9)).toEqual(['49001', 1, '5', 'Đá A', '261', 2.5, 'M2', 0.75]);
    expect(r[r.length - 2]).toBe('Đá');
    expect(r[r.length - 4]).toBe('G09. SÀN'); // phân loại SP hiện G01…G10 (03/12/2026)
    expect(s.bang[2][4]).toBe('');
    expect(sheetChiTiet([{ dong: [y], ten: {} }], false, {}).bang[0]).not.toContain('Giá trị (triệu đồng)');
    expect(ngayExcel(null)).toBeNull();
  });
  it('workbook đọc lại được: ô số là số, ô ngày là ngày, sheet Bộ lọc', () => {
    const g = gopLoaiSp(khuc, true);
    const y: DongXuat = ['2026-10-05', '49001', 1, '5', '261', 2.5, 'M2', 0.75, '1000', 'X1', '7001', 'H1', 'CT26-1', '09. SÀN', '111', 'ZMM60'];
    const lc = { nhom: ['111'], tu: '2025-11', den: '2026-10', an: false, noiDung: ['nhomThang', 'ma', 'loaiSp', 'chiTiet'] as const };
    const sheets = [sheetNhomThang(th(true)), sheetMa(th(true), g.chinh), sheetLoaiSp(g.lsp, true, {}), sheetChiTiet([{ dong: [y], ten: {} }], true, {}),
      sheetBoLoc({ ...lc, noiDung: [...lc.noiDung] }, { nhanNhom: '111 Đá', nhanThoiGian: '12 tháng', coGia: true, luc: new Date(2026, 11, 1, 9, 5), toi: '2026-11-28' })];
    const wb = XLSX.read(XLSX.write(dungWorkbook(XLSX, sheets), { type: 'buffer', bookType: 'xlsx' }), { type: 'buffer', cellDates: true });
    expect(wb.SheetNames).toEqual(['Nhóm × tháng', 'Theo mã', 'Theo loại SP', 'Chi tiết', 'Bộ lọc']);
    const ws = wb.Sheets['Nhóm × tháng'];
    expect(ws.D2.t).toBe('n');
    expect(ws.D2.v).toBe(90);
    expect(wb.Sheets['Chi tiết'].A2.t).toBe('d');
    // Số ngày nguyên (không lệch giây theo múi giờ): 05/10/2026 = 46300
    const wbSo = XLSX.read(XLSX.write(dungWorkbook(XLSX, sheets), { type: 'buffer', bookType: 'xlsx' }), { type: 'buffer' });
    expect(wbSo.Sheets['Chi tiết'].A2.v).toBe(46300);
    expect(wbSo.Sheets['Chi tiết'].A2.w).toBe('05/10/2026');
    expect(XLSX.utils.sheet_to_json(wb.Sheets['Bộ lọc'], { header: 1 }).length).toBeGreaterThan(5);
  });
});
