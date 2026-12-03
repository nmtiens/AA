import { describe, expect, it } from 'vitest';
import * as XLSX from 'xlsx';
import type { TongDanhMuc } from '../../../services/vtDanhMucApi';
import * as E from './excel';
import { giaiNen } from './xuLy';

const du = (coGia: boolean): TongDanhMuc => ({
  capNhat: null, homNay: '2026-11-23', coGia, goc: '2024-10-04', du: '2025-10', xuTu: null, khongGia: 0,
  nhom: ['101'], tenNhom: { '101': 'Gỗ' }, dvt: ['M3'], ncc: ['NCC A'],
  r: [['100000000001', '=GỖ SỒI', 0, 0, 2, 1, 5.5, 100, 400, 350, 1, 0, 50], ['100000000002', 'GỖ', 0, 0, 1]], km: [], yc: [],
});
const tt = { ten: ['Chủng loại', 'Quy cách', 'Màu', 'Thương hiệu', 'Chất liệu'], tt: { '100000000001': ['SỒI', '18mm', null, null, null, 2] } };
const dong = (coGia: boolean, i = 0) => {
  const k = giaiNen(du(coGia));
  return Object.fromEntries(E.cotExcelMa(k, { '100000000001': [7, 0] }, tt).map(c => [c.ten, c.f(k.R[i]) ?? null]));
};

describe('Excel danh mục', () => {
  it('mã là chữ, số là số, ngày dd/mm/yyyy, thuộc tính + ảnh', () => {
    expect(dong(true)).toMatchObject({
      'Mã vật tư': '100000000001', 'Nhóm': '101 Gỗ', 'Chủng loại': 'SỒI', 'Quy cách': '18mm', 'Màu': null, 'Nguồn thuộc tính': 'Quy cách: suy từ tên',
      'SL mua': 5.5, 'Tổng tiền (triệu)': 100, 'Giá gần nhất (đ)': 50, 'NCC gần nhất': 'NCC A', 'Mua gần nhất': '24/10/2026', 'Có ảnh': 'Có (ảnh mẫu CT — cần duyệt)',
    });
    expect(dong(true, 1)).toMatchObject({ 'Chủng loại': null, 'Nguồn thuộc tính': null, 'Giá gần nhất (đ)': null, 'Có ảnh': null });
  });
  it('không có quyền giá: không cột tiền, giá, NCC', () => {
    const cot = Object.keys(dong(false));
    expect(cot.filter(c => /tiền|giá|NCC/i.test(c))).toEqual([]);
    expect(cot).toContain('Số dòng');
    expect(E.cotExcelKhongMa(giaiNen(du(false))).map(c => c.ten)).not.toContain('Tổng tiền (triệu)');
  });
  it('bộ trùng tên ghi số bộ ở mọi dòng', () => {
    const k = giaiNen(du(true)), cot = E.cotExcelTrung(E.cotExcelMa(k, {}, tt));
    expect(E.dongTrung([k.R]).map(d => [cot[0].f(d), cot[1].f(d)])).toEqual([[1, '100000000001'], [1, '100000000002']]);
  });
  it('ô chữ bắt đầu bằng = không thành công thức', () => {
    const b = XLSX.read(XLSX.write({ SheetNames: ['a'], Sheets: { a: XLSX.utils.aoa_to_sheet([['=1+1', '100000000001']]) } }, { type: 'array', bookType: 'xlsx' })).Sheets.a;
    expect([b.A1.t, b.A1.f, b.B1.t]).toEqual(['s', undefined, 's']);
  });
});
