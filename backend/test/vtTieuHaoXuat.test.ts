import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.JWT_SECRET ||= 'test-secret';
const X = await import('../src/routes/vtTieuHaoXuat.js');
const TH = await import('../src/routes/vtTieuHao.js');
const { LoiThamSo } = await import('../src/server/vatTuChung.js');

const K12 = { tu: '2025-11', den: '2026-10' };

test('phạm vi (trừ BTP / TP) + khoá nhóm cùng biểu thức với trang Tiêu hao (vtTieuHao.ts)', () => {
  assert.equal(X.HIEN_B, TH.HIEN_GOP);
  assert.equal(X.HIEN_X, TH.HIEN_GOC);
  assert.equal(X.K_NHOM_X, TH.K_NHOM);
});

test('tham số: nhóm, tháng, khoảng, an, trang — sai => LoiThamSo (400)', () => {
  const sai = (f: () => unknown) => assert.throws(f, LoiThamSo);
  assert.deepEqual(X.docThamSoKhoang({ ...K12, nhom: '115, 101,btp,-,115' }), { ...K12, nhom: ['-', '101', '115', 'BTP'], an: false });
  assert.equal(X.docThamSoKhoang({ ...K12, an: '1' }).an, true);
  sai(() => X.docThamSoKhoang({ ...K12, nhom: "115'; DROP" }));
  sai(() => X.docThamSoKhoang({ ...K12, nhom: '1150' }));
  sai(() => X.docThamSoKhoang({ ...K12, nhom: ['115'] }));
  sai(() => X.docThamSoKhoang({ ...K12, an: '2' }));
  sai(() => X.docThamSoKhoang({ tu: '2026-1', den: '2026-10' }));
  sai(() => X.docThamSoKhoang({ tu: '2026-13', den: '2026-10' }));
  sai(() => X.docThamSoKhoang({ tu: '2026-10' }));
  sai(() => X.docThamSoKhoang({ tu: '2026-10', den: '2026-09' }));
  assert.equal(X.soThang('2025-01', '2026-12'), 24);
  assert.doesNotThrow(() => X.docThamSoKhoang({ tu: '2025-01', den: '2026-12' }));
  sai(() => X.docThamSoKhoang({ tu: '2025-01', den: '2027-01' }));
  // loai-sp: khúc ≤ 3 tháng
  assert.doesNotThrow(() => X.docThamSoKhoang({ tu: '2026-08', den: '2026-10' }, X.SO_THANG_LSP_TOI_DA));
  sai(() => X.docThamSoKhoang({ tu: '2026-07', den: '2026-10' }, X.SO_THANG_LSP_TOI_DA));
  assert.deepEqual(X.docThamSoTrang({ thang: '2026-10', trang: '3' }), { nhom: [], an: false, thang: '2026-10', trang: 3 });
  assert.equal(X.docThamSoTrang({ thang: '2026-10' }).trang, 1);
  sai(() => X.docThamSoTrang({ thang: '2026-10', trang: '0' }));
  sai(() => X.docThamSoTrang({ thang: '2026-10', trang: '1.5' }));
  sai(() => X.docThamSoTrang({ thang: '2026-10', trang: '101' }));
  sai(() => X.docThamSoTrang({ thang: '10/2026' }));
});

test('không có quyền giá: không câu nào chọn cột tiền; có quyền thì có', () => {
  const x = X.docThamSoKhoang({ ...K12, nhom: '111' }), t = X.docThamSoTrang({ thang: '2026-10', trang: '1' });
  for (const s of [X.sqlNtXuat(x, true, false), X.sqlMaXuat(x, true, false), X.sqlLspXuat(x, false), X.sqlTrang(t, false)]) {
    assert.doesNotMatch(s, /gia_tri|th_gt|hh_gt/);
  }
  assert.match(X.sqlNtXuat(x, true, true), /th_gt/);
  assert.match(X.sqlLspXuat(x, true), /gia_tri/);
  assert.match(X.sqlTrang(t, true), /gia_tri/);
});

test('mọi câu lọc theo cột thang (chỉ mục), nhóm + phạm vi trang; an=1 gồm cả BTP / TP', () => {
  const x = X.docThamSoKhoang({ ...K12, nhom: '111,115' });
  assert.match(X.sqlNtXuat(x, true, true), /g\.thang >= '2025-11' AND g\.thang <= '2026-10'/);
  assert.match(X.sqlNtXuat(x, true, true), /b\.k_nhom IN \('111','115'\)/);
  assert.ok(X.sqlNtXuat(x, true, true).includes(X.HIEN_B));
  assert.ok(!X.sqlNtXuat({ ...x, an: true }, true, true).includes(X.HIEN_B));
  const lsp = X.sqlLspXuat(x, true);
  assert.match(lsp, /x\.thang >= '2025-11' AND x\.thang <= '2026-10'/);
  assert.ok(lsp.includes(X.HIEN_X));
  assert.doesNotMatch(lsp, /xuat_tieu_hao_vt_gop/);
  const t = X.sqlTrang(X.docThamSoTrang({ thang: '2026-10', trang: '2', an: '1' }), true);
  assert.match(t, /x\.thang = '2026-10'/);
  assert.ok(!t.includes(X.HIEN_X));
  assert.match(t, /OFFSET 15000 LIMIT 15000/);
  assert.match(t, /ORDER BY x\.ngay, x\.so_ct, x\.dong, x\.nam/);
  // Đường dự phòng (chưa có bảng gộp): đếm trên bảng gốc cùng điều kiện
  assert.match(X.sqlDem(x, false), /COUNT\(\*\)[\s\S]*FROM xuat_tieu_hao_vt x WHERE x\.thang >= '2025-11'/);
  assert.match(X.sqlDem(x, true), /SUM\(b\.sd\)/);
});

test('dựng tổng hợp: số tròn, không giá => null, tên nhóm, tổng số dòng', () => {
  const x = X.docThamSoKhoang({ ...K12 });
  const nt = [
    { thang: '2026-10', n: '115', th: 2.34567, hh: 0.1, sd_th: 10, sd_hh: 2, so_ma: 3 },
    { thang: '2025-11', n: '115', th: 1, hh: 0, sd_th: 5, sd_hh: 0, so_ma: 1 },
    { thang: '2026-10', n: '101', th: 9, hh: 1, sd_th: 4, sd_hh: 1, so_ma: 2 },
  ];
  const ma = [
    { ma: '1', dvt: 'CAI', n: '115', ten: ' Bản lề ', sl_th: 3, sl_hh: 1, th: 1, hh: 0, so_thang: 2, sd: 5 },
    { ma: '2', dvt: 'M3', n: '101', ten: null, sl_th: 1.23456789, sl_hh: 0, th: 9, hh: 1, so_thang: 1, sd: 4 },
  ];
  const ten = { 115: '115 - Phụ kiện', 101: '101 - Gỗ', 806: '806 - Gia công' };
  const r = X.dungTongHop(x, { nt, ma, ten, tenMa: new Map([['2', 'Gỗ sồi']]) }, { coGia: true, homNay: '2026-12-01', pb: 'p' });
  assert.deepEqual(r.nt.map(y => `${y[1]}|${y[0]}`), ['101|2026-10', '115|2025-11', '115|2026-10']);
  assert.equal(r.nt[2][2], 2.346);
  assert.equal(r.sd, 22);
  assert.deepEqual(r.ma[0], ['2', 'Gỗ sồi', '101', 'M3', 1.235, 0, 9, 1, 1, 4]);
  assert.equal(r.ma[1][1], 'Bản lề');
  assert.equal(r.tenNhom['115'], 'Phụ kiện');
  assert.equal(r.tenNhom.BTP, 'Bán thành phẩm xuất lại vào lệnh');
  assert.equal(r.tenNhom['-'], 'Chưa gắn nhóm');
  const k = X.dungTongHop(x, { nt, ma, ten }, { coGia: false, homNay: '2026-12-01', pb: 'p' });
  assert.ok(k.nt.every(y => y[2] === null && y[3] === null));
  assert.ok(k.ma.every(y => y[6] === null && y[7] === null));
});

test('đếm: bỏ tháng 0 dòng, xếp tăng; trang: từ điển tên, SL / tiền, không giá => null', () => {
  const x = X.docThamSoKhoang({ ...K12 });
  const d = X.dungDem(x, [{ thang: '2026-10', sd: 7 }, { thang: '2025-11', sd: 3 }, { thang: '2026-01', sd: 0 }], 'p');
  assert.deepEqual(d.thang, [['2025-11', 3], ['2026-10', 7]]);
  assert.equal(d.tong, 10);
  assert.equal(d.toiDa, X.CHI_TIET_TOI_DA);
  assert.equal(d.co, X.CO_TRANG_XUAT);
  const t = X.docThamSoTrang({ thang: '2026-10' });
  const rows = [
    { ngay: '2026-10-01', so_ct: '49001', dong: 1, ma: '100', ten: 'Keo', mvt: '261', sl: 2, dvt: 'KG', gt: 0.5, plant: '1000', xuong: 'X1', order_sx: '7001', hex: 'H1', ma_ct: 'CT26-1', pl: '01. BÀN', n: '113', nn: 'ZMM60' },
    { ngay: '2026-10-02', so_ct: '49002', dong: 2, ma: '100', ten: 'Keo khác', mvt: '262', sl: -1, dvt: 'KG', gt: -0.25, plant: '1000', xuong: '', order_sx: null, hex: null, ma_ct: null, pl: null, n: '113', nn: null },
  ];
  const r = X.dungTrang(t, rows, true, 'p');
  assert.deepEqual(r.ten, { 100: 'Keo' });
  assert.deepEqual(r.dong[0], ['2026-10-01', '49001', 1, '100', '261', 2, 'KG', 0.5, '1000', 'X1', '7001', 'H1', 'CT26-1', '01. BÀN', '113', 'ZMM60']);
  assert.equal(r.dong[1][9], null);
  assert.equal(r.dong[1][5], -1);
  assert.ok(X.dungTrang(t, rows, false, 'p').dong.every(y => y[7] === null));
});

test('loại SP: dòng thô theo (loại, nhóm, mã, ĐVT); không giá => null', () => {
  const x = X.docThamSoKhoang({ tu: '2026-08', den: '2026-10' }, X.SO_THANG_LSP_TOI_DA);
  const rows = [{ l: null, n: '111', m: '5', d: 'M2', sl_th: 1.5, sl_hh: 0.25, th: 3, hh: 1, sd: 4 }];
  assert.deepEqual(X.dungLoaiSp(x, rows, true, 'p').dong, [['-', '111', '5', 'M2', 1.5, 0.25, 3, 1, 4]]);
  assert.deepEqual(X.dungLoaiSp(x, rows, false, 'p').dong[0].slice(6, 8), [null, null]);
});
