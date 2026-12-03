import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.JWT_SECRET ||= 'test-secret';
const C = await import('../src/server/vatTuChung.js');

test('bậc tồn B1–B6', () => {
  assert.equal(C.bacTon(10, 0, 0), 'B1');
  assert.equal(C.bacTon(10, 1e-9, 1e-9), 'B1'); // xuất rồi hoàn trả hết, còn sai số
  assert.equal(C.bacTon(10, -2, 5), 'B2');
  assert.equal(C.bacTon(37, 9, 9), 'B3');
  assert.equal(C.bacTon(36, 9, 9), 'B4');
  assert.equal(C.bacTon(9, 9, 9), 'B5');
  assert.equal(C.bacTon(3, 9, 9), 'B5');
  assert.equal(C.bacTon(2, 9, 9), 'B6');
});

test('lùi tháng kẹp cuối tháng, khoảng xuất theo ngày chốt', () => {
  assert.equal(C.luiThang('2026-05-31', 3), '2026-02-28');
  assert.equal(C.luiThang('2026-02-19', 12), '2025-02-19');
  const k = C.khoangXuat('2026-11-19');
  assert.deepEqual(k.thangLe, ['2025-11', '2026-08', '2026-11']);
  assert.equal(k.thangGop.length, 10);
  assert.ok(!k.thangGop.includes('2026-08'));
  assert.throws(() => C.sqlXuatRong("2026-11-19'; --", true));
});

test('nhóm: danh sách đủ (không còn nhóm ẩn), tham số, loại mã', () => {
  const ds = C.dungDanhSachNhom({ '115': '115 - Phụ kiện', '806': '806 - Gia công', '401': '401 - CCDC', 'TỔNG': 'TỔNG' });
  assert.deepEqual(ds, [{ ma: '-', ten: 'Chưa gắn nhóm' }, { ma: '115', ten: 'Phụ kiện' }, { ma: '401', ten: 'CCDC' }, { ma: '806', ten: 'Gia công' }]);
  assert.deepEqual(C.docThamSoNhom('111, 101'), ['101', '111']);
  assert.equal(C.docThamSoNhom("1' or"), null);
  assert.deepEqual(C.docThamSoMa('0100000000123;5'), ['100000000123', '5']);
  assert.equal(C.loaiMa('806'), 'gc');
  assert.equal(C.loaiMa('401'), 'ccdc');
  assert.equal(C.loaiMa('499'), 'vt');
  assert.equal(C.loaiMa('-'), 'vt');
  // 02/12/2026: bỏ cơ chế ẩn — module không còn hàm / hằng ẩn
  for (const k of ['NHOM_AN', 'laNhomAn', 'sqlNhomAn', 'DAU_MA_AN', 'sqlKhongAn', 'khongAn']) assert.equal(k in C, false, k);
});

test('mốc tháng', () => {
  const m = C.mocThang('2026-11-22');
  assert.equal(m.thangMoi, '2026-11');
  assert.deepEqual(m.tb3, ['2026-08', '2026-09', '2026-10']);
  assert.equal(m.t13[0], '2025-11');
  assert.equal(m.t13.length, 13);
  assert.deepEqual(C.mocThang(null).t13, []);
});

test('kỳ thời gian: đọc tham số kyTu/kyDen/truocTu/truocDen', () => {
  assert.deepEqual(C.docKyApi({ kyTu: '2026-10-01', kyDen: '2026-10-31', truocTu: '2026-09-01', truocDen: '2026-09-30' }),
    { tu: '2026-10-01', den: '2026-10-31', truocTu: '2026-09-01', truocDen: '2026-09-30' });
  assert.equal(C.docKyApi({}), null);
  assert.equal(C.docKyApi({ kyTu: '2026-10-31', kyDen: '2026-10-01', truocTu: '2026-09-01', truocDen: '2026-09-30' }), null);
  assert.equal(C.docKyApi({ kyTu: '2026-02-30', kyDen: '2026-03-01', truocTu: '2026-01-01', truocDen: '2026-01-31' }), null);
  assert.equal(C.docKyApi({ kyTu: '2026-10-01', kyDen: '2026-10-31', truocTu: '2026-09-01', truocDen: '2026-10-01' }), null); // chồng kỳ
  assert.equal(C.docKyApi({ kyTu: "2026-10-01'; --", kyDen: '2026-10-31', truocTu: '2026-09-01', truocDen: '2026-09-30' }), null);
  assert.equal(C.khoaKy(null), '');
});
