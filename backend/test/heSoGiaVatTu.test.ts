import { test } from 'node:test';
import assert from 'node:assert/strict';
const H = await import('../src/server/heSoGiaVatTu.js');

// Quy đổi đơn vị TẠM của vat_tu (02/12/2026): sấy gỗ 806 ghi SL theo dm³ — đối chiếu số thật xem comment trong heSoGiaVatTu.ts
test('sấy gỗ dm³: nhóm 806 + ĐVT M3 + SL ≥ 100 + tên có SẤY', () => {
  const r = { nhom_vt: '806 - Gia công', dvt: 'M3', so_luong_yeu_cau: 14000, ten_vat_tu: 'GC SẤY GỖ TEAK LÀO TƯƠI- AB-F25' };
  assert.equal(H.laSayDm3(r), true);
  assert.equal(H.laSayDm3({ ...r, ten_vat_tu: 'GIA CÔNG SẤY THERMO GỖ ASH F25' }), true);
  assert.equal(H.laSayDm3({ ...r, dvt: ' m3 ' }), true);
  assert.equal(H.laSayDm3({ ...r, so_luong_yeu_cau: 187.2 }), true);
  // dưới ngưỡng / nhóm gỗ mua 101 (M3 thật, lên tới 400 m³) / ĐVT khác / tên không có SẤY => không đổi
  assert.equal(H.laSayDm3({ ...r, so_luong_yeu_cau: 99.9 }), false);
  assert.equal(H.laSayDm3({ ...r, nhom_vt: '101 - Gỗ', ten_vat_tu: 'GỖ-WHITE ASH_XẺ SẤY_LOẠI AB_F32', so_luong_yeu_cau: 400 }), false);
  assert.equal(H.laSayDm3({ ...r, dvt: 'CD3' }), false);
  assert.equal(H.laSayDm3({ ...r, ten_vat_tu: 'GC_KHUNG GỖ BENCH' }), false);
  assert.equal(H.laSayDm3({ ...r, ten_vat_tu: 'GC SẤYGỖ' }), false);
});

test('bản SQL: điều kiện rẻ trước, chia SL + thành tiền (không đơn giá), bảng quy đổi giữ mọi cột', () => {
  const s = H.sqlLaSayDm3('b');
  assert.ok(s.indexOf("= '806'") < s.indexOf('translate('), 'nhóm xét trước chuẩn hoá tên');
  assert.match(s, />= 100 /);
  assert.match(H.sqlHeSoSl('b'), /THEN 1000 ELSE 1 END\)$/);
  assert.match(H.sqlHeSoTien('b'), /IN \('117', '499'\)[\s\S]*'806'/);
  const q = H.sqlVatTuQuyDoi('v');
  for (const c of [...H.COT_SL_DM3, 'thanh_tien']) assert.ok(q.includes(`'${c}', v0.${c} / h.k`), c);
  assert.doesNotMatch(q, /don_gia|sl_hang_ve_thuc_te/);
  assert.match(q, /SELECT \(q\.r\)\.\*, q\.he_so_sl FROM/);
  assert.match(q, /\) v$/);
  assert.equal((q.match(/OFFSET 0/g) ?? []).length, 2);
  // không quyền giá: không nhắc cột tiền
  assert.doesNotMatch(H.sqlVatTuQuyDoi('v', false), /thanh_tien|don_gia/);
});
