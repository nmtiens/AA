import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { docDanhSach, docDanhSachHoa, docDanhSachSo, dkThuocDanhSach } from '../src/server/locNhieu.js';
import { parseNameList } from '../src/server/projectAlias.js';

// Chạy: npm test. Không kết nối DB.
describe('docDanhSach', () => {
  it('rỗng / undefined / null => []', () => {
    assert.deepEqual(docDanhSach(undefined), []);
    assert.deepEqual(docDanhSach(null), []);
    assert.deepEqual(docDanhSach(''), []);
    assert.deepEqual(docDanhSach(','), []);
  });
  it('ngăn dấu phẩy, trim, bỏ trùng giữ thứ tự', () => {
    assert.deepEqual(docDanhSach(' a, b ,a,,c'), ['a', 'b', 'c']);
  });
  it('có "|" thì ngăn "|" (tên chứa dấu phẩy)', () => {
    assert.deepEqual(docDanhSach('VILLA A, BUILTIN|B|'), ['VILLA A, BUILTIN', 'B']);
    assert.deepEqual(docDanhSach('MOT TEN, CO PHAY|'), ['MOT TEN, CO PHAY']);
  });
  it('lặp tham số (mảng) đọc từng phần', () => {
    assert.deepEqual(docDanhSach(['a,b', 'c']), ['a', 'b', 'c']);
    assert.deepEqual(docDanhSach(['x', { y: 1 }]), ['x']);
  });
  it('ép kiểu ngăn + giới hạn', () => {
    assert.deepEqual(docDanhSach('a|b,c', { ngan: ',' }), ['a|b', 'c']);
    assert.deepEqual(docDanhSach('1,2,3,4', { toiDa: 2 }), ['1', '2']);
  });
  it('viết hoa, số', () => {
    assert.deepEqual(docDanhSachHoa(' x1 , X1,bo  m2'), ['X1', 'BO M2']);
    assert.deepEqual(docDanhSachSo('2026, 0, abc,11'), [2026, 11]);
  });
  it('khớp parseNameList cho tên công trình', () => {
    for (const raw of ['A|B|', 'A,B', 'TEN, CO PHAY|', '']) {
      assert.deepEqual(docDanhSachHoa(raw), parseNameList(raw));
    }
  });
});

describe('dkThuocDanhSach', () => {
  it('rỗng => null, không thêm tham số', () => {
    const p: unknown[] = [];
    assert.equal(dkThuocDanhSach('p.dvt', [], p), null);
    assert.equal(p.length, 0);
  });
  it('dùng ANY với tham số kế tiếp, giá trị viết hoa', () => {
    const p: unknown[] = ['x'];
    const dk = dkThuocDanhSach('p.dvt', ['bộ', 'm2'], p);
    assert.match(dk ?? '', /= ANY\(\$2::text\[\]\)$/);
    assert.deepEqual(p[1], ['BỘ', 'M2']);
  });
});
