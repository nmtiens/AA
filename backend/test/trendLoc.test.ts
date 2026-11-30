import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { docDsLoc, docDsCongTrinh, tachXuong, dkCongTrinh, dkDvt, dkPhanLoai, khoaQueryLoc } from '../src/routes/trendLoc.js';

describe('trendLoc — bộ lọc chọn nhiều của /api/trend*, /api/detail', () => {
  it('xưởng / ĐVT / nhóm SP: 1 giá trị như cũ, "A,B", "A|B|", lặp tham số', () => {
    assert.deepEqual(docDsLoc('2A'), ['2A']);
    assert.deepEqual(tachXuong('2A, 3A'), ['2A', '3A']);
    assert.deepEqual(docDsLoc('BỘ|M2|'), ['BỘ', 'M2']);
    assert.deepEqual(docDsLoc(['BỘ', 'M2', 'BỘ']), ['BỘ', 'M2']);
    assert.deepEqual(docDsLoc(''), []);
    assert.deepEqual(docDsLoc(undefined), []);
  });

  it('công trình: không có "|" là đúng 1 tên (không tách dấu phẩy), có "|" là nhiều tên', () => {
    assert.deepEqual(docDsCongTrinh('VILLA A, B'), ['VILLA A, B']);
    assert.deepEqual(docDsCongTrinh('VILLA A, B|PULL MAN|'), ['VILLA A, B', 'PULL MAN']);
    assert.deepEqual(docDsCongTrinh(['X, Y', 'Z|W|']), ['X, Y', 'Z', 'W']);
    assert.deepEqual(docDsCongTrinh('|'), []);
    assert.deepEqual(docDsCongTrinh(''), []);
  });

  it('điều kiện SQL dùng tham số mảng, không nối giá trị vào câu', () => {
    const params: unknown[] = ['x'];
    const dk = dkDvt('m.dvt', "BỘ,M2'; DROP TABLE a;--", params);
    assert.equal(dk, 'UPPER(TRIM(m.dvt)) = ANY(SELECT UPPER(TRIM(x)) FROM unnest($2::text[]) x)');
    assert.deepEqual(params[1], ['BỘ', "M2'; DROP TABLE a;--"]);
    assert.ok(!dk.includes('DROP'));

    const p2: unknown[] = [];
    assert.equal(dkPhanLoai('G.08|G.01|', p2), 'p.phan_loai_nhom_san_pham = ANY($1::text[])');
    assert.deepEqual(p2[0], ['G.08', 'G.01']);

    const p3: unknown[] = [];
    const dkCt = dkCongTrinh('m.ten_cong_trinh', 'A|B|', p3);
    assert.match(dkCt, /= ANY\(\$1::text\[\]\)$/);
    assert.ok(Array.isArray(p3[0]) && (p3[0] as string[]).length >= 2);
  });

  it('danh sách rỗng => TRUE, không thêm tham số', () => {
    const params: unknown[] = [];
    assert.equal(dkDvt('dvt', ',', params), 'TRUE');
    assert.equal(dkPhanLoai('', params), 'TRUE');
    assert.equal(dkCongTrinh('ct', '|', params), 'TRUE');
    assert.equal(params.length, 0);
  });

  it('khoá cache theo danh sách đã sắp xếp: khác thứ tự / khác cách ngăn => cùng khoá', () => {
    const a = khoaQueryLoc({ source: 'order', xuong: '3A,2A', congTrinh: 'B|A|', dvt: 'm2,BỘ', phanLoai: 'G2|G1|' });
    const b = khoaQueryLoc({ source: 'order', xuong: '2A, 3A', congTrinh: 'A|B|', dvt: 'BỘ|M2|', phanLoai: 'G1,G2' });
    assert.deepEqual(a, b);
    // Nhóm SP so đúng chữ trong SQL => khoá không gộp khác hoa thường
    assert.notDeepEqual(khoaQueryLoc({ phanLoai: 'g1' }), khoaQueryLoc({ phanLoai: 'G1' }));
    // 1 công trình có dấu phẩy giữ nguyên
    assert.equal(khoaQueryLoc({ congTrinh: 'X, Y' }).congTrinh, 'X, Y');
    // Không có tham số thì không thêm khoá
    assert.deepEqual(khoaQueryLoc({ source: 'order' }), { source: 'order' });
  });
});
