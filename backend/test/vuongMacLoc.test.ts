import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  docLocVuongMac, dkLoai, dkLoaiTien, dkNguoiXuLy, dkCongDoan, dkUuTien, hoac,
} from '../src/server/vuongMacLoc.js';

// Chạy: npm test. Không kết nối DB.
const HOP = {
  categories: ['man', 'material', 'machine', 'method', 'measurement', 'money'],
  loaiTien: ['nhieu_gia', 'gia_thap_gcvt', 'vat_tu_vuot_gia'],
  priorities: ['normal', 'high', 'urgent'],
};

describe('docLocVuongMac', () => {
  it('không tham số => mọi danh sách rỗng', () => {
    const l = docLocVuongMac({}, HOP);
    assert.deepEqual(l.category, []);
    assert.deepEqual(l.handler, []);
    assert.equal(l.handlerNone, false);
    assert.equal(l.stageChuaRo, false);
    assert.equal(l.congTrinhNone, false);
  });
  it('1 giá trị kiểu cũ vẫn đọc được', () => {
    const l = docLocVuongMac({ category: 'money', handler: 'Nguyễn Văn A', stage: 'p001', priority: 'high', due: 'soon', loaiTien: 'none' }, HOP);
    assert.deepEqual(l.category, ['money']);
    assert.deepEqual(l.handler, ['nguyễn văn a']);
    assert.deepEqual(l.stage, ['P001']);
    assert.deepEqual(l.priority, ['high']);
    assert.deepEqual(l.due, ['soon']);
    assert.deepEqual(l.loaiTien, ['none']);
  });
  it('tên công trình cũ có dấu phẩy (không "|") là 1 tên', () => {
    assert.deepEqual(docLocVuongMac({ congTrinh: 'VILLA A, BUILTIN' }, HOP).congTrinh, ['VILLA A, BUILTIN']);
  });
  it('nhiều giá trị + bỏ giá trị lạ + giá trị đặc biệt', () => {
    const l = docLocVuongMac({
      category: 'man,money,xyz', priority: 'urgent,high,zz', due: 'overdue,soon,ok',
      stage: 'P001,Chưa rõ', handler: 'A|__none__|B|', congTrinh: 'X, Y|__none__|', loaiTien: 'nhieu_gia,none,lạ',
    }, HOP);
    assert.deepEqual(l.category, ['man', 'money']);
    assert.deepEqual(l.priority, ['urgent', 'high']);
    assert.deepEqual(l.due, ['overdue', 'soon']);
    assert.deepEqual(l.stage, ['P001']);
    assert.equal(l.stageChuaRo, true);
    assert.deepEqual(l.handler, ['a', 'b']);
    assert.equal(l.handlerNone, true);
    assert.deepEqual(l.congTrinh, ['X, Y']);
    assert.equal(l.congTrinhNone, true);
    assert.deepEqual(l.loaiTien, ['nhieu_gia', 'none']);
  });
  it('lặp tham số (mảng) cũng đọc được', () => {
    assert.deepEqual(docLocVuongMac({ category: ['man', 'machine'] }, HOP).category, ['man', 'machine']);
  });
});

describe('điều kiện SQL', () => {
  it('hoac', () => {
    assert.equal(hoac([]), null);
    assert.equal(hoac(['a']), 'a');
    assert.equal(hoac(['a', 'b']), '(a OR b)');
  });
  it('dkLoai dùng ANY có tham số', () => {
    const p: unknown[] = ['x'];
    assert.equal(dkLoai([], p), null);
    assert.equal(dkLoai(['man', 'money'], p), 'b.category = ANY($2::text[])');
    assert.deepEqual(p[1], ['man', 'money']);
  });
  it('dkLoaiTien chỉ áp khi có money; nhiều loại 6M thì giữ dòng loại khác', () => {
    const p: unknown[] = [];
    assert.equal(dkLoaiTien(['man'], ['nhieu_gia'], p), null);
    assert.equal(dkLoaiTien(['money'], [], p), null);
    assert.equal(dkLoaiTien(['money'], ['nhieu_gia'], p), `b.chi_tiet->>'loai' = ANY($1::text[])`);
    const p2: unknown[] = [];
    const dk = dkLoaiTien(['man', 'money'], ['none', 'nhieu_gia'], p2)!;
    assert.match(dk, /^\(b\.category <> 'money' OR \(/);
    assert.match(dk, /chi_tiet IS NULL/);
    assert.deepEqual(p2, [['nhieu_gia']]);
  });
  it('dkNguoiXuLy: chưa giao + danh sách', () => {
    const p: unknown[] = [];
    assert.equal(dkNguoiXuLy([], false, p), null);
    assert.equal(dkNguoiXuLy([], true, p), `COALESCE(TRIM(b.handler), '') = ''`);
    assert.equal(dkNguoiXuLy(['a'], true, p), `(COALESCE(TRIM(b.handler), '') = '' OR LOWER(TRIM(b.handler)) = ANY($1::text[]))`);
  });
  it('dkCongDoan + dkUuTien', () => {
    const p: unknown[] = [];
    assert.equal(dkCongDoan('S', [], true, p), 'S IS NULL');
    assert.equal(dkCongDoan('S', ['P001', 'P002'], false, p), 'S = ANY($1::text[])');
    assert.equal(dkUuTien([], p), null);
    assert.equal(dkUuTien(['high'], p), 'b.priority = ANY($2::text[])');
  });
});
