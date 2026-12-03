import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.JWT_SECRET ||= 'test-secret';
const M = await import('../src/routes/vtDatMua.js');

const THO = [
  ['1400000001', 10, 2000, '100', 'Gỗ', '101', 'CT1', 2010, 2020, 5, 'M3', 12.5, 'motPhan', '1 - NCC BÍ MẬT', 0],
  ['1400000002', 20, 2001, null, 'Chưa mã', '101', null, 2010, null, 3, '', 0, 'chuaMua', '', 1],
  ['1400000003', 30, 2002, '100', 'Gỗ', '115', 'CT1', 2010, 2000, 1, 'M3', 99.25, 'theoNhuCau', '1 - NCC BÍ MẬT', 0],
];

test('nén dòng: từ điển, đổi trạng thái, cờ', () => {
  const n = M.nenDong(THO);
  assert.deepEqual(n.ma, [['100', 'Gỗ'], ['', 'Chưa mã']]);
  assert.deepEqual(n.nhomD, ['101', '115']);
  assert.deepEqual(n.dong[0], ['1400000001', 10, 2000, 0, 0, 0, 2010, 2020, 5, 0, 12.5, 1, 0, 0, 1]);
  assert.deepEqual(n.dong[1], ['1400000002', 20, 2001, 1, 0, 1, 2010, null, 3, 1, 0, 0, 1, 1, 0]);
  assert.equal(M.TT_DONG[n.dong[2][11]], 'nhuCau');
});

test('không quyền giá: không còn tiền / NCC, bản đủ giữ nguyên', () => {
  const { ma, ...n } = M.nenDong(THO);
  const x = {
    capNhat: null, homNay: '2026-11-23', coGia: true, goc: M.GOC, soMa: 1, veToi: null, tonChot: '2026-11-19', thangTb3: ['2026-08'], xuatTuongLai: null, thang: [],
    ...n, ma: ma.map(([m, t]): [string, string, number, number, string, number] => [m, t, 777.5, 8, 'M3', 1.5]), pr: {}, ve: {}, nam: {}, nccNam: [],
    th: { 101: [888.5, 2] as [number, number] }, tonKhongNhom: 999.5,
  };
  const j = JSON.stringify(x), y = M.boGiaV2(x);
  assert.doesNotMatch(JSON.stringify(y), /BÍ MẬT|12\.5|99\.25|777\.5|888\.5|999\.5/);
  assert.equal(y.coGia, false);
  assert.ok(y.dong.every(r => r[10] === null && r[12] === 0));
  assert.deepEqual(y.ma[0], ['100', 'Gỗ', null, 8, 'M3', 1.5]);
  // Đủ dùng nhóm theo giá trị: chia ngược với tồn nhóm (mục 4) ra tiêu hao bằng tiền => không trả
  assert.deepEqual(y.th, { 101: [null, null] });
  assert.deepEqual(x.th, { 101: [888.5, 2] });
  assert.equal(JSON.stringify(x), j);
  const z = M.boTieuHaoV2(x);
  assert.deepEqual([z.ma[0], z.th, z.thangTb3, z.tonChot], [['100', 'Gỗ', null, null, '', null], {}, [], null]);
});

/** 02/12/2026: view 2 tính đủ mọi nhóm như file nguồn — chỉ bỏ dòng HỦY, không còn loại 806 / dải 4xx / mã đầu 800 */
const khongLocAn = (s: string) => {
  assert.match(s, /b\.tt <> 'huy'/);
  assert.doesNotMatch(s, /<> '806'|NOT \(COALESCE\(b\.ma_nhom, ''\) = '806'/);
  assert.doesNotMatch(s, /~ '\^4\[0-9\]\{2\}\$'/);
  assert.doesNotMatch(s, /NOT LIKE '800%'/);
};

test('SQL: chỉ bỏ HỦY (không ẩn 806 / 4xx / 800), quét vat_tu 1 lần, có chờ nhu cầu + NCC năm nay', () => {
  const s = M.sqlTongQuan();
  assert.equal(s.match(/FROM vat_tu v/g)?.length, 1);
  khongLocAn(s);
  assert.match(s, /'choNhuCau'/);
  assert.doesNotMatch(s.split('d AS (')[1].split('pr AS')[0], /'ccld'|'tamDung'/);
  assert.ok(s.includes(`HAVING COUNT(*) >= ${M.NCC_TOI_THIEU}`));
});

test('nén dòng: chờ nhu cầu SX có chỉ số riêng; không quyền giá => không có nccNam', () => {
  const n = M.nenDong([['1', 1, 1, '9', 'X', '101', null, 1, null, 1, '', 0, 'choNhuCau', '', 1]]);
  assert.equal(M.TT_DONG[n.dong[0][11]], 'choNhuCau');
  const y = M.boGiaV2({ capNhat: null, homNay: '2026-11-27', coGia: true, goc: M.GOC, soMa: 0, veToi: null, tonChot: null, thangTb3: [], xuatTuongLai: null,
    thang: [], ...n, ma: [], pr: {}, ve: {}, nam: {}, nccNam: [['1 - BÍ MẬT', 40, 40, 30, 10, 2]], th: {}, tonKhongNhom: null });
  assert.deepEqual(y.nccNam, []);
});

// --- Đặt mua 12 tháng (30/11/2026) ---
test('quý: 8 quý tới quý hôm nay, ngày đầu quý đầu', () => {
  assert.equal(M.quyCua('2026-11-30'), '2026-Q4');
  assert.equal(M.quyCua('2026-01-01'), '2026-Q1');
  const q = M.dayQuy('2026-11-30');
  assert.deepEqual(q.quy, ['2025-Q1', '2025-Q2', '2025-Q3', '2025-Q4', '2026-Q1', '2026-Q2', '2026-Q3', '2026-Q4']);
  assert.equal(q.tu, '2025-01-01');
  assert.deepEqual(M.dayQuy('2026-02-03', 2), { quy: ['2025-Q4', '2026-Q1'], tu: '2025-10-01' });
});

test('SQL mua: quét vat_tu 1 lần, chỉ bỏ HỦY (không ẩn 806 / 4xx / 800), chỉ dòng có PO, khoá NCC trước " - "', () => {
  const s = M.sqlMua();
  assert.equal(s.match(/FROM vat_tu v/g)?.length, 1);
  khongLocAn(s);
  assert.match(s, /v\.so_po IS NOT NULL/);
  assert.match(s, /split_part\(btrim\(b\.nha_cung_cap\), ' - ', 1\)/);
  assert.match(s, /thanh_tien_dc/);
  assert.ok(M.NHOM_CHI_SO.every(n => s.includes(`'${n}'`)));
  const p = M.sqlMaPo();
  assert.equal(p.match(/FROM vat_tu v/g)?.length, 1);
  khongLocAn(p);
});

const KQ = {
  nhom: [['*', 1000, 5, 3, 9, 600, 2, 1, 10], ['102', 700, 3, 2, 6, 500, 1, 0, 0], ['115', 300, 3, 1, 3, 100, 1, 1, 10]],
  thang: [['*', '2026-11', 1000, 5], ['102', '2026-11', 700, 3]],
  ma: [['11', 'Ván', '102', 'TẤM', 2, 3, 2, 1, 700, 100, 7_000_000, '10000708'], ['21', 'Bản lề', '115', 'CÁI', 3, 3, 3, 1, 300, 1000, 300_000, null]],
  ncc: [['10000708', '10000708 - BÍ MẬT', 700, 2, 1, '102', 40, 40, 10, 4, 12.5], ['20000001', null, 0, 0, 0, null, 31, 30, 20, 3, null]],
  nccMa: [['10000708', '11', 2, 700], ['khong-co', '11', 1, 1]],
  gia: [['11', 3, 6_000_000, 7_000_000, '2025-12-02', '2026-11-01', 1, false, 6_000_000, 7_000_000], ['khong-co', 3, 1, 2, 'a', 'b', 1, true, 1, 2]],
  chiSo: [['102', '2026-Q3', 104.5, 50, 9], ['999', '2026-Q3', 1, 1, 1], ['101', '2019-Q1', 1, 1, 1]],
  traThem: [['11', 2, 6_000_000, 7_000_000, 100, 50], ['khong-co', 2, 1, 2, 3, 4]],
};

test('ghép kết quả mua: chỉ số NCC / mã, quý ngoài khoảng bỏ, NCC chỉ giao hàng vẫn có', () => {
  const x = M.ghepMua('2026-11-30', null, KQ);
  assert.equal(x.tu, '2025-12-01');
  assert.equal(x.thang.length, 12);
  assert.deepEqual(x.tong, { tien: 1000, daNhan: 600, soPo: 5, soDong: 9, soMa: 3, soNcc: 2, khongMaDong: 1, khongMaTien: 10 });
  assert.deepEqual(x.nhom.map(r => r[0]), ['102', '115']);
  assert.deepEqual(x.thangNhom['102'], { '2026-11': [700, 3] });
  assert.deepEqual(x.ma[0].slice(10), [7_000_000, 0]);
  assert.equal(x.ma[1][11], null);
  assert.equal(x.ncc[1][1], '20000001');
  assert.deepEqual(x.nccMa, [[0, 0, 2, 700]]);
  assert.deepEqual(x.gia, [[0, 3, 6_000_000, 7_000_000, '2025-12-02', '2026-11-01', 1, 0, 6_000_000, 7_000_000]]);
  assert.deepEqual(x.chiSo?.nhom['102'][6], [104.5, 50, 9]);
  assert.equal(x.chiSo?.nhom['102'][0], null);
  assert.equal(x.chiSo?.nhom['999'], undefined);
  assert.deepEqual(x.traThem, [[0, 2, 6_000_000, 7_000_000, 100, 50]], 'trả thêm map theo iMã, mã lạ bỏ');
});

test('SQL mua: trả thêm ở cả 2 bản, ngưỡng 1,2–3 lần, kỳ chỉ lấy PO trong kỳ', () => {
  for (const s of [M.sqlMua(), M.sqlMuaKy()]) {
    assert.match(s, /'traThem'/);
    assert.match(s, /hi >= lo \* 1\.2 AND hi <= lo \* 3/);
    assert.match(s, /HAVING COUNT\(\*\) >= 2/);
  }
  assert.equal(M.TRA_THEM_TU, 1.2);
});

test('không quyền giá: bỏ mọi tiền / đơn giá / NCC / giá đợt / chỉ số; bản đủ giữ nguyên', () => {
  const x = M.ghepMua('2026-11-30', null, KQ), j = JSON.stringify(x), y = M.boGiaMua(x);
  assert.doesNotMatch(JSON.stringify(y), /BÍ MẬT|10000708|7000000|6000000|300000|700|"tien":1000/);
  assert.equal(y.coGia, false);
  assert.deepEqual(y.tong, { tien: null, daNhan: null, soPo: 5, soDong: 9, soMa: 3, soNcc: null, khongMaDong: 1, khongMaTien: null });
  assert.deepEqual(y.nhom[0], ['102', null, 3, 2, 6]);
  assert.deepEqual(y.thangNhom['*'], { '2026-11': [null, 5] });
  assert.deepEqual(y.ma[0], ['11', 'Ván', '102', 'TẤM', 2, 3, 2, null, null, 100, null, null]);
  assert.deepEqual([y.ncc, y.nccMa, y.gia, y.traThem, y.chiSo], [[], [], [], [], null]);
  assert.equal(JSON.stringify(x), j);
  const po: import('../src/routes/vtDatMua.js').MaPoV2 = {
    ma: '11', ten: 'Ván', dvt: 'TẤM', tu: '2025-01-01', coGia: true, po: [['2026-01-02', '4100000001', '1 - BÍ MẬT', 5, 1_234_567, null, '2026-01-20', 1, 'CT1']],
  };
  const z = M.boGiaMaPo(po);
  assert.doesNotMatch(JSON.stringify(z), /BÍ MẬT|1234567/);
  assert.deepEqual(z.po[0], ['2026-01-02', '4100000001', null, 5, null, null, '2026-01-20', 1, 'CT1']);
});

// --- Lọc kỳ (01/12/2026) ---
test('kỳ: bước cột theo độ dài, khoá cột ngày / tuần (thứ Hai) / tháng', () => {
  assert.equal(M.soNgayKy('2026-11-03', '2026-11-20'), 18);
  assert.deepEqual(M.buocKy('2026-11-03', '2026-11-20'), { buoc: 'd', buocGiao: 'w' });
  assert.deepEqual(M.buocKy('2026-10-01', '2026-10-31'), { buoc: 'd', buocGiao: 'w' });
  assert.deepEqual(M.buocKy('2026-07-01', '2026-09-30'), { buoc: 'w', buocGiao: 'w' });
  assert.deepEqual(M.buocKy('2025-01-01', '2025-12-31'), { buoc: 'm', buocGiao: 'm' });
  assert.deepEqual(M.dayCot('2026-11-29', '2026-12-02', 'd'), ['2026-11-29', '2026-11-30', '2026-12-01', '2026-12-02']);
  // 03/11/2026 là thứ Ba: tuần đầu bắt từ 03/11, các tuần sau từ thứ Hai
  assert.deepEqual(M.dayCot('2026-11-03', '2026-11-20', 'w'), ['2026-11-03', '2026-11-09', '2026-11-16']);
  // đầu kỳ là thứ Hai: không lặp tuần
  assert.deepEqual(M.dayCot('2026-11-02', '2026-11-15', 'w'), ['2026-11-02', '2026-11-09']);
  assert.deepEqual(M.dayCot('2025-11-15', '2026-02-03', 'm'), ['2025-11', '2025-12', '2026-01', '2026-02']);
});

test('SQL mua theo kỳ: lọc như mặc định (chỉ bỏ HỦY), 8 tham số, 2 kỳ; sqlMua / sqlMaPo mặc định không đổi', () => {
  const s = M.sqlMuaKy();
  assert.equal(s.match(/FROM vat_tu v/g)?.length, 1);
  khongLocAn(s);
  assert.match(s, /\$8/);
  assert.doesNotMatch(s, /\$9/);
  assert.match(s, /date_trunc\('week'/);
  assert.doesNotMatch(M.sqlMua(), /\$4/);
  assert.match(M.sqlMaPo(), /v0\.ngay_pr <= \$1::date/);
  assert.match(M.sqlMaPo(true), /v0\.ngay_pr <= \$4::date/);
  // lọc 1 mã đẩy vào trong tầng quy đổi (trước OFFSET 0) — dùng được chỉ mục, không quét cả bảng
  assert.match(M.sqlMaPo(), /WHERE v0\.ma_vat_tu_sap = \$2::float8 AND v0\.so_po IS NOT NULL[^\n]*\n\s*OFFSET 0\) q/);
  const ky = { tu: '2026-07-01', den: '2026-09-30', truocTu: '2026-04-01', truocDen: '2026-06-30' };
  assert.deepEqual(M.thamSoMuaKy('2026-12-01', ky), ['2026-12-01', '2026-07-01', '2026-09-30', '2026-04-01', '2026-06-30', '2024-10-01', 'w', 'w']);
  assert.deepEqual(M.doanMaPoKy(ky), { tu: '2024-10-01', den: '2026-09-30' });
  assert.deepEqual(M.doanMaPoKy({ tu: '2020-01-01', den: '2025-12-31', truocTu: '2014-01-01', truocDen: '2019-12-31' }), { tu: '2014-01-01', den: '2025-12-31' });
});

const KQ_KY = {
  ...KQ,
  thang: [['*', '2026-11-03', 1000, 5], ['102', '2026-11-09', 700, 3]],
  ncc: [['10000708', '10000708 - BÍ MẬT', 700, 2, 1, '102', 40, 40, 10, 4, 12.5, 333, 20, 20, 15]],
  nhomTruoc: [['*', 400, 2, 2, 4, 100, 1, 0, 0], ['102', 400, 2, 2, 4, 100, 1, 0, 0]],
  maTruoc: [['11', '102', 2, 400]],
  giaoTong: [['*', 0, 10, 4, 10, 6], ['*', 1, 8, 2, 8, 3], ['102', 0, 5, 1, 5, 2]],
  giao: [['*', '2026-11-03', 10, 4, 10, 6]],
};
const KY = { tu: '2026-11-03', den: '2026-11-20', truocTu: '2026-10-16', truocDen: '2026-11-02' };

test('ghép mua theo kỳ: cột theo ngày, kỳ trước, giao 2 kỳ; mặc định không có khoá ky', () => {
  assert.equal('ky' in M.ghepMua('2026-11-30', null, KQ), false);
  assert.equal(M.ghepMua('2026-11-30', null, KQ).ncc[0].length, 11);
  const x = M.ghepMua('2026-12-01', null, KQ_KY, KY);
  assert.equal(x.tu, '2026-11-03');
  assert.equal(x.thang.length, 18);
  assert.equal(x.thang[0], '2026-11-03');
  assert.deepEqual(x.ky?.cotGiao, ['2026-11-03', '2026-11-09', '2026-11-16']);
  assert.deepEqual([x.ky?.buoc, x.ky?.buocGiao], ['d', 'w']);
  assert.deepEqual(x.ky?.tongTruoc, { tien: 400, daNhan: 100, soPo: 2, soDong: 4, soMa: 2, soNcc: 1, khongMaDong: 0, khongMaTien: 0 });
  assert.deepEqual(x.ky?.nhomTruoc, [['102', 400, 2, 2, 4]]);
  assert.deepEqual(x.ky?.maTruoc, [['11', '102', 2, 400]]);
  assert.deepEqual(x.ky?.giaoTong['*'], [[10, 4, 10, 6], [8, 2, 8, 3]]);
  assert.deepEqual(x.ky?.giaoTong['102'], [[5, 1, 5, 2], [0, 0, 0, 0]]);
  assert.deepEqual(x.ky?.giao['*']['2026-11-03'], [10, 4, 10, 6]);
  assert.deepEqual(x.ncc[0].slice(11), [333, 20, 20, 15]);
  // chỉ số giá: 8 quý tới quý của ngày cuối kỳ
  assert.equal(x.chiSo?.quy[7], '2026-Q4');
});

test('ghép mua theo kỳ, không quyền giá: kỳ trước cũng không còn tiền', () => {
  const x = M.ghepMua('2026-12-01', null, KQ_KY, KY), j = JSON.stringify(x), y = M.boGiaMua(x);
  assert.doesNotMatch(JSON.stringify(y), /BÍ MẬT|10000708|333|"tien":400/);
  assert.deepEqual(y.ky?.tongTruoc, { tien: null, daNhan: null, soPo: 2, soDong: 4, soMa: 2, soNcc: null, khongMaDong: 0, khongMaTien: null });
  assert.deepEqual(y.ky?.nhomTruoc, [['102', null, 2, 2, 4]]);
  assert.deepEqual(y.ky?.maTruoc, [['11', '102', 2, null]]);
  assert.deepEqual(y.ky?.giaoTong, x.ky?.giaoTong);
  assert.equal(JSON.stringify(x), j);
  assert.equal('ky' in M.boGiaMua(M.ghepMua('2026-11-30', null, KQ)), false);
});

test('SQL tổng quan / mua / mua kỳ: CASE trạng thái tính 1 lần mỗi dòng (truy vấn con OFFSET 0, không bị gỡ)', () => {
  for (const s of [M.sqlTongQuan(), M.sqlMua(), M.sqlMuaKy()]) {
    assert.match(s, /WITH b AS \(SELECT \* FROM \(\s*SELECT v\.\*,/);
    assert.equal(s.match(/\) b0 OFFSET 0\)/g)?.length, 1);
    assert.equal(s.match(/ AS tt,/g)?.length, 1);
  }
  // Câu 1 mã giữ sqlNguon thường (OFFSET 0 bên trong nguồn quy đổi sqlVatTuQuyDoi không tính)
  assert.doesNotMatch(M.sqlMaPo(), /b0 OFFSET 0/);
});

test('SQL mua / mua kỳ: tên / nhóm / ĐVT của mã chọn dòng mới nhất có id phân định (không tuỳ kế hoạch truy vấn)', () => {
  for (const s of [M.sqlMua(), M.sqlMuaKy()]) {
    for (const c of ['ten', 'n', 'dvt']) assert.ok(s.includes(`(ARRAY_AGG(${c} ORDER BY d DESC, po DESC, id DESC))[1] AS ${c}`), c);
    assert.match(s, /AS ve, b\.id\n/);
  }
});

test('tổng quan: câu phụ (tồn theo nhóm) chạy cùng lúc với câu chính, không chờ câu chính xong', async () => {
  const thu: string[] = [];
  let moChinh: () => void = () => {};
  const choChinh = new Promise<void>(r => { moChinh = r; });
  const chay = async (s: string) => {
    if (s.includes("'dong', (SELECT")) { thu.push('chinh'); await choChinh; return { rows: [{ kq: {} }] }; }
    if (s.includes('FROM ton_kho_vt t JOIN c')) { thu.push('tonNhom'); moChinh(); return { rows: [] }; }
    return { rows: [{}] };
  };
  const pb = { khoa: '', capNhat: { vat_tu: null }, coTieuHao: true, coGop: true } as never;
  const het = new Promise((_, loi) => { setTimeout(() => loi(new Error('câu chính chặn câu phụ')), 2000).unref(); });
  const x = await Promise.race([M.tinhTongQuanV2('2026-12-01', pb, chay as never), het]) as Awaited<ReturnType<typeof M.tinhTongQuanV2>>;
  assert.deepEqual(thu.slice(0, 2), ['chinh', 'tonNhom']);
  assert.deepEqual([x.dong, x.ma, x.tonChot, x.xuatTuongLai], [[], [], null, null]);
});

test('lịch sử 1 mã (v2/ma): câu SQL chỉ bỏ HỦY, không ẩn 806 / 4xx / 800 (02/12/2026)', async () => {
  let sql = '';
  const x = await M.tinhLichSuMa('8001234567', '2026-12-02', async (s: string) => {
    sql = s;
    return { rows: [{ c: 3, ten: 'Gia công sơn', du: 2, nam: 1, kip: 1 }] } as never;
  });
  khongLocAn(sql);
  assert.deepEqual(x, { ma: '8001234567', ten: 'Gia công sơn', soDong: 3, veDu: 2, veNam: 1, kip: 1 });
});
