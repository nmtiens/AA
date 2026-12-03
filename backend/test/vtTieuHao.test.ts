import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.JWT_SECRET ||= 'test-secret';
const T = await import('../src/routes/vtTieuHao.js');
type MaTH = import('../src/routes/vtTieuHao.js').MaTH;
type Dong = Record<string, unknown>;

test('mốc: 13–24 tháng, tháng cuối là tháng của ngày dữ liệu mới nhất', () => {
  const m = T.dungMoc('2026-11-22', '2025-01', '2026-11-19');
  assert.equal(m.thang.length, 23);
  assert.equal(m.thang[0], '2025-01');
  assert.equal(m.thang[22], '2026-11');
  assert.equal(m.dauBang, '2025-01');
  // Cửa sổ trôi: thang[0] khác tháng đầu thật của bảng
  const m2 = T.dungMoc('2027-02-10', '2025-01', null);
  assert.equal(m2.thang[0], '2025-03');
  assert.equal(m2.dauBang, '2025-01');
  assert.equal(T.dungMoc('2026-11-22', '2020-01', null).thang.length, 24);
  assert.equal(T.dungMoc('2026-02-01', '2026-01', null).thang.length, 13);
});

test('mốc: đầu tháng chỉ có chứng từ ngày tương lai thì lùi về tháng trước; bảng trống => null', async () => {
  const chay = async (s: string) => ({ rows: (/ton_kho_vt/.test(s) ? [{ d: '2026-11-26' }] : [{ toi: / < left/.test(s) ? '2026-11-30' : null, dau: '2025-01' }]) as unknown[] });
  const m = await T.docMoc('2026-12-01', chay);
  assert.deepEqual([m?.toi, m?.thang.at(-1), m?.ton], ['2026-11-30', '2026-11', '2026-11-26']);
  assert.equal(await T.docMoc('2026-12-01', async () => ({ rows: [{ toi: null, dau: null }] as unknown[] })), null);
});

test('nguồn gộp: có bảng gộp thì đọc bảng gộp, không thì gộp từ bảng gốc', () => {
  assert.match(T.nguonTu(true, '2026-01', '2026-02'), /FROM xuat_tieu_hao_vt_gop g/);
  const s = T.nguonTu(false, '2026-01', '2026-02');
  assert.match(s, /FROM xuat_tieu_hao_vt x/);
  assert.match(s, /x\.thang >= '2026-01' AND x\.thang <= '2026-02'/);
});

test('không có quyền giá: không câu SQL nào đọc cột tiền', async () => {
  assert.doesNotMatch(Object.values(T.soDo(false)).join(' '), /gt|gia_tri/);
  const cau: string[] = [];
  const chay = async (s: string) => { cau.push(s); return { rows: [] as unknown[] }; };
  await T.tinhPo('2026-11-23', '2026-08-01', '2026-11-01', false, chay);
  const po = cau.join('\n');
  assert.doesNotMatch(po, /don_gia|thanh_tien|gia_tri/);
  cau.length = 0;
  await T.tinhMa(T.dungMoc('2026-11-22', '2025-01', '2026-11-19'), true, new Map(), false, chay);
  // Cột tiền chỉ nằm trong câu con xuất ròng (không được chọn ra ngoài)
  assert.ok(cau.length === 3 && cau.every(s => !/b\.(th|hh)_gt|SELECT[^(]*gt3/.test(s)));
  cau.length = 0;
  await T.tinhPo('2026-11-23', '2026-08-01', '2026-11-01', true, chay);
  assert.match(cau[0], /don_gia/);
});

const x = (ma: string, th: number, nhom = '101'): Dong => ({ ma, nhom, ten: `Mã ${ma}`, dvt: 'M3', th: new Array(13).fill(th), hh: new Array(13).fill(1), sl_tb: 30 });
test('ghép mã: bậc, đủ dùng, đơn đang về, mã không còn tồn', () => {
  const po = new Map([['1', { sd: 4, gt: 12.5, qua: 2, tre: 1 }]]);
  const r = T.ghepMa([x('1', 10), x('2', 20), x('3', 5)], [{ ma: '1', sl: 5, dvt: 'M3' }, { ma: '3', sl: 7, dvt: 'M3' }],
    [{ ma: '1', sl3: 30, sl12: 100 }, { ma: '2', sl3: 9, sl12: 9 }], po, true);
  assert.deepEqual(r.ma.map(m => m[0]), ['2', '1', '3']); // theo tổng 6 tháng đủ
  const m1 = r.ma[1];
  assert.equal(m1[10], 'B6');
  assert.equal(m1[11], 0.5);
  assert.equal(m1[5], 12); // hao hụt 12 tháng ĐỦ (bỏ tháng đang chạy)
  assert.deepEqual(m1[12], [4, 12.5, 2, 1]);
  assert.deepEqual([r.ma[0][8], r.ma[0][10], r.ma[0][12]], [null, null, null]);
  assert.equal(r.ma[2][10], 'B1');
  assert.deepEqual(r.kt, { 101: [1, 20] });
});

test('lọc mã: nhóm, mã, xếp hao hụt, cộng mọi mã khớp', () => {
  const ma = T.ghepMa([x('1', 10), x('2', 20, '115'), { ...x('3', 0), hh: new Array(13).fill(0) }], [], [], new Map(), true).ma as MaTH[];
  const a = T.locMa(ma, [], [], 'th', 1);
  assert.deepEqual([a.tong, a.dong.length, a.th[0], a.hh12, a.hh6], [2, 1, 30, 24, 12]);
  assert.deepEqual(T.locMa(ma, ['115'], [], 'th', 9).dong.map(m => m[0]), ['2']);
  assert.deepEqual(T.locMa(ma, [], ['3'], 'th', 9).dong.map(m => m[0]), ['3']); // hỏi đích danh thì không bỏ mã không có số
  assert.equal(T.locMa(ma, [], [], 'hh', 9).tong, 2);
});

test('chưa ghép 13 tháng (sqlChuaGhep13): lệnh + chưa ghép lệnh mới chung 1 lượt tính ngày đầu lệnh; không quyền giá không đọc tiền', () => {
  const moc = T.dungMoc('2026-11-26', '2025-01', null);
  const s = T.sqlChuaGhep13(moc, T.soDo(false).goc);
  // dòng chưa ghép 13 tháng (có cả dòng không lệnh) + ngày đầu lệnh trên MỌI dòng từ tháng đầu 13 tháng (không chặn trên), tính 1 lần
  assert.match(s, /x\.thang >= '2025-11' AND x\.thang <= '2026-11' AND NULLIF\(btrim\(x\.ma_ct\), ''\) IS NULL/);
  // d (02/12/2026): câu con MIN theo từng lệnh — biểu thức btrim(x.order_sx::text) phải trùng chỉ mục xuat_tieu_hao_vt_order_ngay_idx
  assert.match(s, /d AS MATERIALIZED \(\s*SELECT lo\.o, \(SELECT MIN\(x\.ngay\) FROM xuat_tieu_hao_vt x WHERE btrim\(x\.order_sx::text\) = lo\.o AND x\.thang >= '2025-11'\) AS n0 FROM lo\)/);
  assert.doesNotMatch(s, /JOIN lo/);
  assert.match(s, /MIN\(ul\.n0\) OVER \(PARTITION BY ul\.o\)/);
  assert.match(s, /MIN\(uc\.n0\) OVER \(PARTITION BY uc\.o\)/);
  assert.match(s, /thang >= '2026-09'/); // lệnh: 3 tháng cuối
  assert.match(s, new RegExp(`'2026-11-26'::date - ${T.TUOI_LENH_MOI}`));
  // lọc d theo lệnh của l bằng cửa sổ — không IN / JOIN (planner ước 1 dòng => vòng lồng)
  assert.doesNotMatch(s, /IN \(SELECT/);
  assert.doesNotMatch(s, /gia_tri/);
  assert.match(T.sqlChuaGhep13(moc, T.soDo(true).goc), /SUM\(-COALESCE\(x\.gia_tri, 0\)\) AS v/);
});

test('chưa ghép 13 tháng: tách dòng theo loại, giữ thứ tự dòng lệnh, tên cột như câu cũ', () => {
  const q = T.tachChuaGhep13([
    { k: 'l', o: 'B', n: '101', xuong: 'CT', sd: 2, v: 5, tu: '2026-10-01', den: '2026-10-02', tu_lenh: '2026-09-01', thang: null },
    { k: 'c', o: null, n: '101', v: 3, thang: '2026-10' },
    { k: 'l', o: 'A', n: '115', xuong: 'OEM', sd: 1, v: 9, tu: '2026-11-01', den: '2026-11-01', tu_lenh: null, thang: null },
  ]);
  assert.deepEqual(q.lenh.map(x => x.o), ['B', 'A']);
  assert.deepEqual(q.lenh[0], { o: 'B', n: '101', xuong: 'CT', sd: 2, v: 5, tu: '2026-10-01', den: '2026-10-02', tu_lenh: '2026-09-01' });
  assert.deepEqual(q.cgm, [{ thang: '2026-10', n: '101', v: 3 }]);
});

test('hàng đợi xepHang: tối đa 2 câu cùng lúc, câu xong thì câu kế vào ngay (không chờ theo cặp), lỗi không kẹt hàng', async () => {
  let dang = 0, max = 0;
  const vet: string[] = [];
  const goc = (sql: string) => new Promise<{ rows: unknown[] }>((ok, loi) => {
    dang += 1; max = Math.max(max, dang); vet.push(`+${sql}`);
    setTimeout(() => { dang -= 1; vet.push(`-${sql}`); if (sql === 'X') loi(new Error('x')); else ok({ rows: [sql] }); }, sql === 'A' ? 40 : 5);
  });
  const chay = T.xepHang(goc);
  const r = await Promise.allSettled(['A', 'B', 'C', 'X', 'D'].map(s => chay(s, [])));
  assert.equal(max, 2);
  assert.deepEqual(r.map(x => (x.status === 'fulfilled' ? x.value.rows[0] : 'loi')), ['A', 'B', 'C', 'loi', 'D']);
  // A dài: B, C, X, D chạy nối nhau ở kết nối còn lại trước khi A xong
  assert.ok(vet.indexOf('+D') < vet.indexOf('-A'));
});

test('lệnh chưa ghép: dòng không có lệnh không tính là lệnh; giấu giá trị', () => {
  const rows: Dong[] = [{ o: 'A', n: '101', sd: 2, v: 5 }, { o: 'A', n: '115', sd: 1, v: 9 }, { o: '', n: '101', sd: 3, v: 1 }];
  const r = T.gomLenh('2026-09', rows, true);
  assert.equal(r.soLenh, 1);
  assert.deepEqual(r.lenhN, { 101: [1, 5, 6, 3], 115: [1, 1, 9, 0] });
  assert.equal(r.lenh[0][1], '115');
  assert.ok(T.gomLenh('2026-09', rows, false).lenh.every(l => l[4] === null));
});

test('lệnh chưa ghép: tuổi theo lần xuất đầu của CẢ lệnh, gộp 1 dòng mỗi lệnh', () => {
  const rows: Dong[] = [
    { o: 'A', n: '106', xuong: 'OEM', sd: 6, v: 900, tu: '2026-10-19', den: '2026-10-19', tu_lenh: '2026-09-03' },
    { o: 'A', n: '101', xuong: 'OEM', sd: 2, v: 50, tu: '2026-09-03', den: '2026-09-05', tu_lenh: '2026-09-03' },
    { o: 'B', n: '101', xuong: 'CT', sd: 1, v: 100, tu: '2026-11-02', den: '2026-11-02', tu_lenh: null },
    { o: '', n: '101', xuong: 'CT', sd: 3, v: 7, tu: '2026-09-01', den: '2026-11-01', tu_lenh: null },
  ];
  const l = T.gomLenh('2026-09', rows, true).lenh;
  assert.equal(l.find(x => x[0] === 'A' && x[1] === '106')?.[7], '2026-09-03'); // dòng xuất 19/10 nhưng lệnh chạy từ 03/09
  assert.equal(l.find(x => x[0] === 'B')?.[7], '2026-11-02'); // thiếu ngày đầu => ngày của dòng
  assert.equal(l.find(x => x[0] === '')?.[7], '');
  const g = T.gopTheoLenh(l);
  assert.deepEqual(g.map(x => x[0]), ['A', 'B', '']);
  assert.deepEqual(g[0], ['A', '106', 'OEM', 8, 950, '2026-09-03', '2026-10-19', '2026-09-03', 2]);
  assert.ok(T.gopTheoLenh(T.gomLenh('2026-09', rows, false).lenh).every(x => x[4] === null));
});

test('tổng quan: tính đủ 806 / 4xx, chỉ BTP / TP tách riêng, về ngoài nhóm, mã sắp hết, ngày tương lai', () => {
  const moc = T.dungMoc('2026-11-22', '2025-01', '2026-11-19');
  // Mã 1 tồn kho chung, mã 2 gán công trình: cả hai B6, chỉ mã 1 tính "kho chung sắp hết"
  const ma = T.ghepMa([x('1', 30), x('2', 30)], [{ ma: '1', sl: 1, dvt: 'M3', chung: true }, { ma: '2', sl: 1, dvt: 'M3', chung: false }],
    [{ ma: '1', sl3: 30, sl12: 100 }, { ma: '2', sl3: 30, sl12: 100 }], new Map(), true);
  const g = { moc, ma, po: { po: new Map(), ve: new Map([['101', { gt: 7, soMa: 3, khongMa: 2 }], ['120', { gt: 2, soMa: 1, khongMa: 0 }], ['117', { gt: 5, soMa: 0, khongMa: 67 }], ['121', { gt: 1, soMa: 0, khongMa: 0 }], ['402', { gt: 2, soMa: 1, khongMa: 0 }], ['806', { gt: 9, soMa: 1, khongMa: 0 }], ['-', { gt: 4, soMa: 1, khongMa: 0 }]]) }, lenh: T.gomLenh('2026-09', [], true) };
  const th: Dong[] = [
    { thang: '2026-10', n: '101', hien: true, th: 10, hh: 1, cg: 2, z: 3, sd262: 0 }, { thang: '2026-11', n: '101', hien: true, th: 5, hh: 0, cg: 0, z: 0, sd262: 2 },
    { thang: '2026-10', n: 'BTP', hien: false, th: 99, hh: 0, cg: 0, z: 0, sd262: 0 }, { thang: '2026-11', n: '806', hien: true, th: 50, hh: 0, cg: 0, z: 0, sd262: 0 },
    { thang: '2026-11', n: 'TP', hien: false, th: 7, hh: 0, cg: 0, z: 0, sd262: 0 },
  ];
  const o = { coGia: true, homNay: '2026-11-23', capNhat: { vat_tu: null, xuat_tieu_hao_vt: null, ton_kho_vt: null } };
  const r = { th, n22: [{ thang: '2026-11', n: '101', th: 4, tl: 1, tlv: 0.9 }] as Dong[], maN: [], g0: [], xu: [], ten: { 101: '101 - Gỗ' },
    cgm: [{ thang: '2026-10', n: '101', v: 5 }] as Dong[] };
  const k = T.dungTongQuan(g, r, o);
  assert.deepEqual(Object.keys(k.n), ['101', '806']);
  assert.deepEqual([k.n['806'].th[22], k.n['806'].ve], [50, 9]); // 806 gia công vào số như mọi nhóm (02/12/2026)
  assert.deepEqual([k.n['101'].ten, k.n['101'].th[21], k.n['101'].cg[21], k.n['101'].n22[3], k.n['101'].ve], ['Gỗ', 10, 2, 4, 7]);
  assert.deepEqual(k.n['101'].b6, [1, 30]);
  assert.deepEqual(k.b6.map(m => [m[0], m[13]]), [['1', 1], ['2', 0]]);
  assert.equal(k.n['101'].cgm[21], 2); // không vượt cg của tháng
  assert.deepEqual(k.an, [['BTP', 99, 0]]); // TP chỉ có ở tháng đang chạy => ngoài 3 tháng đủ
  assert.deepEqual(k.nhomAn, ['BTP', 'TP']);
  assert.deepEqual(k.veNgoai, [['117', 5], ['120', 2], ['121', 1], ['402', 2]]); // 402 (dải 4xx) không còn ẩn; '-' bỏ qua
  assert.deepEqual(k.tuongLai, [1, 0.9]);
  assert.equal(k.dau262, '2026-11');
  const kg = T.dungTongQuan(g, r, { ...o, coGia: false });
  assert.deepEqual(kg.tuongLai, [1, null]);
  assert.equal(kg.n['101'].ve, 3); // số mã (dòng không mã không cộng vào)
  // Nhóm mua ngoài chỉ có dòng về KHÔNG mã (117): không đếm được mã => null, không phải 0; nhóm thật sự 0 mã vẫn 0
  assert.deepEqual(kg.veNgoai, [['117', null], ['120', 1], ['121', 0], ['402', 1]]);
});

test('phạm vi view (02/12/2026): mọi nhóm / mã kể cả 806, 4xx, mã 800, mã chi phí 9xx — chỉ trừ BTP / TP', () => {
  assert.equal(T.HIEN_GOP, "(b.k_nhom NOT IN ('BTP','TP'))");
  assert.match(T.HIEN_GOC, /^\(upper\(btrim\(x\.mvt::text\)\) IN \('261','262','Z14','Z15'\) AND \(CASE WHEN btrim\(x\.nguon_nhom\).* NOT IN \('BTP','TP'\)\)$/);
  for (const s of [T.HIEN_GOP, T.HIEN_GOC, T.sqlChuaGhep13(T.dungMoc('2026-11-22', '2025-01', null), '1')]) {
    assert.doesNotMatch(s, /806|800%|\^9\[0-9\]|\^4\[0-9\]/);
  }
  assert.equal('KHOA_MA_CP' in T || 'LA_MA_CP' in T, false);
  const moc = T.dungMoc('2026-11-22', '2025-01', '2026-11-19');
  const g = { moc, ma: T.ghepMa([], [], [], new Map(), false), po: { po: new Map(), ve: new Map() }, lenh: T.gomLenh('2026-09', [], false) };
  const th: Dong[] = [
    { thang: '2026-10', n: '-', hien: true, th: 6, hh: 500, cg: 0, z: 500, sd262: 0 },
  ];
  const k = T.dungTongQuan(g, { th, n22: [], maN: [], g0: [], xu: [], ten: {} },
    { coGia: false, homNay: '2026-11-23', capNhat: { vat_tu: null, xuat_tieu_hao_vt: null, ton_kho_vt: null } });
  assert.deepEqual([k.n['-'].th[21], k.n['-'].hh[21]], [6, 500]); // dòng Z15 của mã chi phí 9xx (nhóm '-') vào số như file
  assert.deepEqual(k.an, []);
});

test('chứng từ: tham số, phạm vi (chỉ trừ BTP / TP), lệnh, giá trị 0', async () => {
  const V = await import('../src/routes/vatTu.js');
  const x = T.docThamSoChungTu({ tu: '2026-05', den: '2026-10', nhom: '101', mvt: 'z14', lenh: '-', g0: '1', co: '200' });
  assert.deepEqual([x.lenh, x.g0, x.t.co, x.loc.mvt], ['-', true, 200, 'z14']);
  assert.throws(() => T.docThamSoChungTu({ co: '4001' }), /không hợp lệ/);
  assert.throws(() => T.docThamSoChungTu({ lenh: '' }), /Lệnh/);
  assert.throws(() => T.docThamSoChungTu({ tu: '2026-13' }), /Tháng/);
  const p: unknown[] = [];
  const w = V.sqlDieuKienChiTietTH(x.loc, { ma: '5', dvt: null }, p, T.dkChungTu(x));
  assert.match(w, /b\.k_nhom NOT IN \('BTP', ?'TP'\)/);
  // 02/12/2026: không còn ẩn 806 / dải 4xx / mã 800 — bộ lọc không còn cờ ẩn nhóm
  assert.ok(!('an806' in x.loc) && !('an401' in x.loc));
  assert.doesNotMatch(w, /800%|'806'|\^4\[0-9\]/);
  assert.doesNotMatch(V.sqlDieuKienChiTietTH(T.docThamSoChungTu({}).loc, { ma: null, dvt: null }, [], T.dkChungTu(T.docThamSoChungTu({}))), /'806'|\^4\[0-9\]/);
  assert.match(w, /COALESCE\(b\.gia_tri, 0\) = 0/);
  assert.deepEqual(p.slice(-2), ['5', '']);
  // HEX toàn chữ số gõ ở ô tìm khớp từng HEX trong ô ghép
  assert.match(V.sqlDieuKienTieuHao(T.docThamSoChungTu({ q: '260409024' }).loc, []), /string_to_array\(replace\(b\.hex/);
});

// ---------------------------------------------------------------------------
// Phân tích 12 tháng (thiết kế lại 30/11/2026)
// ---------------------------------------------------------------------------
type MaPT = import('../src/routes/vtTieuHao.js').MaPT;
const t12 = Array.from({ length: 12 }, (_, i) => `${i < 2 ? 2025 : 2026}-${String(i < 2 ? 11 + i : i - 1).padStart(2, '0')}`);

test('phân tích: luật mã đủ dữ liệu / xét hao hụt / cờ hạch toán', () => {
  const ma = (th: number[], hh: number, z: number): MaPT => ['1', 'A', '101', 'KG', th, hh, 0, hh, 10, 20, z, null, null];
  const du = ma([...new Array(9).fill(30), 0, 0, 0], 0, 0);
  assert.equal(T.laMaDu(du, 200), true);                                         // 9/12 tháng, 270 triệu
  assert.equal(T.laMaDu(ma([...new Array(8).fill(40), 0, 0, 0, 0], 0, 0), 200), false); // 8/12 tháng
  assert.equal(T.laMaDu(ma(new Array(12).fill(10), 0, 0), 200), false);           // 120 triệu < ngưỡng
  assert.equal(T.laMaHh(ma(new Array(12).fill(20), 30, 3), 200), true);           // 270 triệu, Z14 3 tháng
  assert.equal(T.laMaHh(ma(new Array(12).fill(20), 30, 2), 200), false);          // Z14 2 tháng, % thấp
  const nghi = ma([100, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 400, 1);                 // 80% hao hụt: giữ để gắn cờ
  assert.equal(T.laMaHh(nghi, 200), true);
  assert.equal(Math.round(T.ptHhMa(nghi) ?? 0), 80);
  assert.equal(T.ptHhMa(ma(new Array(12).fill(0), 0, 0)), null);
});

test('phân tích: ghép mã, công trình lớn nhất, loại sản phẩm (tên từ câu mã, Chưa phân loại)', () => {
  const r = {
    ma: [
      { ma: '11', ten: 'VÁN', nhom: '102', dvt: 'TAM', th: new Array(12).fill(50), hh: 3, hh1: 1, sl1: 100, sl2: 300, z: 4 },
      { ma: '12', ten: 'NHỎ', nhom: '102', dvt: 'TAM', th: new Array(12).fill(1), hh: 0, hh1: 0, sl1: 1, sl2: 1, z: 0 },
    ] as Dong[],
    ct: [{ ma: '11', lon: 360, tong: 400, ct: 'CT26-001' }, { ma: '12', lon: null, tong: 2, ct: null }] as Dong[],
    lsp: [
      { k: 'n', l: '08. TƯỜNG', n: '102', th: 500, hh: 5, th1: 200 }, { k: 'n', l: '08. TƯỜNG', n: '101', th: 100, hh: 20, th1: 60 },
      { k: 'n', l: '-', n: '101', th: 50, hh: 0, th1: 10 }, { k: 'n', l: '03. TỦ', n: '102', th: 0, hh: 0, th1: 0 },
      { k: 'm', l: '08. TƯỜNG', n: '102', m: '11', dvt: 'TAM', th: 400, sl: 300 },
    ] as Dong[],
  };
  const k = T.dungPhanTich(t12, r, true);
  assert.equal(k.soMa, 2);
  assert.equal(k.nguong, 200);
  assert.equal(k.ma.length, 1); // mã 12 không đủ ngưỡng nào
  assert.deepEqual(k.ma[0].slice(5), [3, 1, 2, 100, 300, 4, 0.9, 'CT26-001']);
  assert.deepEqual(k.lsp.map(l => [l.k, l.th, l.th1, l.th2]), [['08. TƯỜNG', 600, 260, 340], ['-', 50, 10, 40]]); // TỦ = 0 bỏ
  assert.deepEqual(k.lsp[0].nhom, [['102', 500, 5, 200], ['101', 100, 20, 60]]);
  assert.deepEqual(k.lsp[0].ma, [['11', 'VÁN', '102', 'TAM', 400, 300]]);
  assert.equal(T.dungPhanTich(t12, r, false).nguong, 60);
});

test('phân tích: thêm tối đa SO_MA_NHOM_PT mã lớn nhất mỗi nhóm từ ngưỡng nhỏ, kể cả mã không xuất đều (mã mới, theo dự án)', () => {
  const N = T.SO_MA_NHOM_PT;
  // Nhóm 107: N + 5 mã chỉ xuất ở nửa sau (không đủ dữ liệu), lớn dần; 1 mã dưới ngưỡng nhỏ. Nhóm 102: 1 mã đủ dữ liệu.
  const moi = (i: number, v: number): Dong => ({ ma: `D${i}`, ten: 'DA', nhom: '107', dvt: 'M2', th: [0, 0, 0, 0, 0, 0, v, v, 0, 0, 0, 0], hh: 0, hh1: 0, sl1: 0, sl2: 5, z: 0 });
  const r = {
    ma: [
      ...Array.from({ length: N + 5 }, (_, i) => moi(i, 10 + i)),
      moi(99, 9.9), // 19,8 triệu < 200 / 10
      { ma: 'V1', ten: 'VÁN', nhom: '102', dvt: 'TAM', th: new Array(12).fill(50), hh: 0, hh1: 0, sl1: 100, sl2: 300, z: 0 },
    ] as Dong[],
    ct: [] as Dong[], lsp: [] as Dong[],
  };
  const k = T.dungPhanTich(t12, r, true);
  assert.equal(k.nguongNhom, 20);
  const da = k.ma.filter(m => m[2] === '107');
  assert.equal(da.length, N);
  assert.equal(da[0][0], `D${N + 4}`); // lớn nhất trước
  assert.ok(!da.some(m => m[0] === 'D0' || m[0] === 'D99'));
  assert.deepEqual(k.ma.filter(m => m[2] === '102').map(m => m[0]), ['V1']); // mã đủ dữ liệu vẫn có, không lặp
  assert.equal(new Set(k.ma.map(m => m[0])).size, k.ma.length);
  // Mã đã lấy (đủ dữ liệu) chiếm chỗ trong N mã của nhóm: nhóm chỉ có N + 5 mã thêm => vẫn tối đa N
  const k2 = T.dungPhanTich(t12, { ...r, ma: [...r.ma, { ...r.ma[r.ma.length - 1], ma: 'D-DU', nhom: '107', th: new Array(12).fill(90) }] }, true);
  assert.equal(k2.ma.filter(m => m[2] === '107').length, N);
  assert.equal(k2.ma.filter(m => m[2] === '107')[0][0], 'D-DU');
  // Không quyền giá: ngưỡng nhỏ theo số dòng
  assert.equal(T.dungPhanTich(t12, r, false).nguongNhom, 6);
});

test('phân tích: loại sản phẩm đọc bảng gốc; không quyền giá thì không câu nào đọc cột tiền', () => {
  const lsp = T.sqlLoaiSP(t12, true);
  assert.match(lsp, /FROM xuat_tieu_hao_vt x WHERE x\.thang >= '2025-11' AND x\.thang <= '2026-10'/);
  assert.doesNotMatch(lsp, /xuat_tieu_hao_vt_gop/);
  assert.match(lsp, /x\.thang < '2026-05'/); // nửa sau từ tháng thứ 7
  for (const s of [T.sqlLoaiSP(t12, false), T.sqlMaPT(t12, true, false), T.sqlCtMaPT(t12, true)]) {
    assert.doesNotMatch(s, /gia_tri|th_gt|hh_gt|don_gia/);
  }
  // Không bảng gộp: cột tiền chỉ nằm trong câu con gộp tại chỗ, danh sách SELECT ngoài vẫn là số dòng (như tinhMa)
  assert.match(T.sqlMaPT(t12, false, false), /SUM\(b\.sd_th\)/);
  assert.match(T.sqlMaPT(t12, true, true), /b\.th_gt/);
});

test('phân tích: tinhPhanTich lấy 12 tháng ĐỦ (bỏ tháng đang chạy), không bảng gộp thì lấy tên riêng', async () => {
  const cau: string[] = [];
  const chay = async (s: string) => { cau.push(s); return { rows: (/MAX\(x\.ten_vat_tu\) AS ten/.test(s) ? [{ ma: '11', ten: 'TÊN GỐC' }] : /AS sl2/.test(s) ? [{ ma: '11', nhom: '102', th: new Array(12).fill(50), hh: 0, hh1: 0, sl1: 1, sl2: 2, z: 0 }] : []) as unknown[] }; };
  const k = await T.tinhPhanTich(T.dungMoc('2026-11-29', '2025-01', null), false, true, chay);
  assert.deepEqual([k.t12[0], k.t12[11]], ['2025-11', '2026-10']);
  assert.equal(k.ma[0][1], 'TÊN GỐC');
  assert.equal(cau.length, 4);
});

// ---------------------------------------------------------------------------
// Bộ lọc kỳ (01/12/2026)
// ---------------------------------------------------------------------------
const KY_QUY = { tu: '2026-07-01', den: '2026-09-30', truocTu: '2026-04-01', truocDen: '2026-06-30' };
const KY_DO = { tu: '2026-11-01', den: '2026-11-18', truocTu: '2026-10-01', truocDen: '2026-10-18' };

test('kỳ: ô theo ngày (≤ 31 ngày) / tuần (≤ 62) / tháng; kỳ trước trước, chia = ô đầu của kỳ', () => {
  const q = T.dungKhung(KY_QUY);
  assert.equal(q.buoc, 'thang');
  assert.deepEqual([q.o.length, q.chia, q.o[0], q.o[3]], [6, 3, ['2026-04-01', '2026-04-30'], ['2026-07-01', '2026-07-31']]);
  assert.deepEqual([q.khoa['0|2026-06'], q.khoa['1|2026-07']], [2, 3]);
  // Kỳ dở: 2 đoạn không liền nhau, mỗi đoạn tự đánh số ô từ đầu đoạn
  const d = T.dungKhung(KY_DO);
  assert.deepEqual([d.buoc, d.o.length, d.chia, d.o[18]], ['ngay', 36, 18, ['2026-11-01', '2026-11-01']]);
  assert.equal(d.khoa['1|17'], 35);
  const w = T.dungKhung({ tu: '2026-09-15', den: '2026-10-29', truocTu: '2026-08-01', truocDen: '2026-09-14' });
  assert.equal(w.buoc, 'tuan');
  assert.deepEqual([w.o.length, w.chia, w.o[13]], [14, 7, ['2026-10-27', '2026-10-29']]); // tuần cuối lẻ 3 ngày
  // Kỳ ngày dài: ô tháng cắt theo đoạn; tháng 3 nằm ở cả 2 đoạn
  const t = T.dungKhung({ tu: '2026-03-15', den: '2026-06-22', truocTu: '2025-12-05', truocDen: '2026-03-14' });
  assert.deepEqual([t.buoc, t.o[0], t.o[t.chia]], ['thang', ['2025-12-05', '2025-12-31'], ['2026-03-15', '2026-03-31']]);
  assert.ok(t.khoa['0|2026-03'] !== undefined && t.khoa['1|2026-03'] !== undefined);
});

test('kỳ: nguồn = tháng trọn từ bảng gộp + phần lẻ từ bảng gốc theo ngày; không quyền giá không đọc cột tiền', () => {
  const s = T.nguonKy(true, T.dungKhung({ tu: '2026-01-01', den: '2026-11-28', truocTu: '2025-01-01', truocDen: '2025-11-28' }), true);
  assert.match(s, /FROM xuat_tieu_hao_vt_gop g WHERE g\.thang IN \('2025-01'.*'2025-10'\)/);
  assert.match(s, /x\.thang IN \('2025-11'\) AND x\.ngay >= '2025-11-01'::date AND x\.ngay <= '2025-11-28'::date/);
  assert.match(s, /x\.thang IN \('2026-11'\) AND x\.ngay >= '2026-11-01'::date AND x\.ngay <= '2026-11-28'::date/);
  // Ô ngày: chỉ bảng gốc, khoá ô = số ngày từ đầu đoạn
  const d = T.nguonKy(true, T.dungKhung(KY_DO), false);
  assert.doesNotMatch(d, /xuat_tieu_hao_vt_gop|gia_tri|th_gt::/);
  assert.match(d, /\(\(x\.ngay - '2026-10-01'::date\) \/ 1\)::text AS o/);
  // Chưa có bảng gộp: cả đoạn bảng gốc
  assert.doesNotMatch(T.nguonKy(false, T.dungKhung(KY_QUY), true), /xuat_tieu_hao_vt_gop/);
  for (const q of [T.sqlSeriKy(d, false), T.sqlMaKy(d, false), T.sqlCtKy(d, false), T.sqlLoaiSpKy(KY_DO, false)]) assert.doesNotMatch(q, /gia_tri|b\.th_gt|b\.hh_gt/);
  // Loại SP: bảng gốc, 2 đoạn không liền nhau => không lấy 19–31/10
  const l = T.sqlLoaiSpKy(KY_DO, true);
  assert.match(l, /x\.thang IN \('2026-10', ?'2026-11'\)/);
  assert.match(l, /x\.ngay <= '2026-10-18'::date\) OR \(x\.ngay >= '2026-11-01'::date/);
  // Mảnh: chỉ quét đoạn của mảnh, chưa cắt top mã; không quyền giá không đọc cột tiền
  const lm = T.sqlLoaiSpKyManh(KY_DO, true, ['2026-11-01', '2026-11-18']);
  assert.match(lm, /x\.thang IN \('2026-11'\) AND x\.ngay >= '2026-11-01'::date AND x\.ngay <= '2026-11-18'::date/);
  assert.doesNotMatch(lm, /'2026-10|row_number/);
  assert.doesNotMatch(T.sqlLoaiSpKyManh(KY_DO, false, ['2026-10-01', '2026-10-18']), /gia_tri/);
});

test('kỳ: cộng mảnh loại SP = 1 câu (dòng n cộng theo loại × nhóm, top mã sau khi cộng)', () => {
  const m1 = [
    { l: '01. BÀN', n: '101', m: 'A', dvt: 'M3', th: 0, hh: 0, th1: 80, sl: 0 },
    { l: '02. GHẾ', n: '101', m: 'B', dvt: null, th: 0, hh: 0, th1: 7, sl: 0 },
  ] as Dong[];
  const m2 = [
    { l: '01. BÀN', n: '101', m: 'A', dvt: 'M3', th: 60, hh: 5, th1: 0, sl: 1 },
    { l: '01. BÀN', n: '101', m: 'C', dvt: 'TAM', th: 50, hh: 0, th1: 0, sl: 4 },
    { l: '01. BÀN', n: '101', m: null, dvt: null, th: 3, hh: 0, th1: 0, sl: 0 },
  ] as Dong[];
  const m3 = [{ l: '01. BÀN', n: '101', m: 'A', dvt: 'M3', th: 40, hh: 0, th1: 0, sl: 1 }, { l: '-', n: '105', m: 'D', dvt: 'KG', th: 10, hh: 0, th1: 0, sl: 2 }] as Dong[];
  const g = T.gopLspManh([m1, m2, m3]);
  const motCau = [
    { k: 'n', l: '01. BÀN', n: '101', m: null, dvt: null, th: 153, hh: 5, th1: 80, sl: null },
    { k: 'n', l: '02. GHẾ', n: '101', m: null, dvt: null, th: 0, hh: 0, th1: 7, sl: null },
    { k: 'n', l: '-', n: '105', m: null, dvt: null, th: 10, hh: 0, th1: 0, sl: null },
    { k: 'm', l: '01. BÀN', n: '101', m: 'A', dvt: 'M3', th: 100, hh: 5, th1: 80, sl: 2 },
    { k: 'm', l: '01. BÀN', n: '101', m: 'C', dvt: 'TAM', th: 50, hh: 0, th1: 0, sl: 4 },
    { k: 'm', l: '-', n: '105', m: 'D', dvt: 'KG', th: 10, hh: 0, th1: 0, sl: 2 },
  ] as Dong[];
  assert.deepEqual(g.filter(x => x.k === 'm').map(x => [x.m, x.th]), [['A', 100], ['C', 50], ['D', 10]]); // B th = 0: không vào top
  assert.deepEqual(T.dungLspKy(g, new Map(), true), T.dungLspKy(motCau, new Map(), true));
});

test('kỳ: ghép nhóm × ô, mã đủ dữ liệu (cả 2 đoạn), hao hụt trong kỳ, ngưỡng theo số ngày', () => {
  const kh = T.dungKhung(KY_QUY);
  const g = T.dungGocKy(kh, {
    seri: [
      { ky: false, o: '2026-04', n: '101', th: 100, hh: 10, cg: 5 }, { ky: true, o: '2026-09', n: '101', th: 300, hh: 0, cg: 0 },
      { ky: true, o: '2025-01', n: '101', th: 999, hh: 0, cg: 0 }, // ô lạ: bỏ
    ] as Dong[],
    ma: [
      { ma: 'A', nhom: '101', dvt: 'M3', th0: 60, th1: 80, hh0: 0, hh1: 30, sl0: 6, sl1: 8, z: 2 },
      { ma: 'B', nhom: '101', dvt: 'M3', th0: 0, th1: 90, hh0: 0, hh1: 0, sl0: 0, sl1: 9, z: 0 },
      { ma: 'C', nhom: '101', dvt: 'M3', th0: 0, th1: 0, hh0: 0, hh1: 0, sl0: 0, sl1: 0, z: 0 }, // không số: bỏ
    ] as Dong[],
    ct: [{ ma: 'A', lon: 7, tong: 8, ct: 'CT26-001' }] as Dong[],
  }, true);
  assert.deepEqual(g.n['101'].th, [100, 0, 0, 0, 0, 300]);
  assert.deepEqual(g.ma.map(m => m[0]), ['B', 'A']);
  const k = T.dungPhanTichKy(g, new Map([['A', 'GỖ A']]), { coGia: true, homNay: '2026-12-01' });
  // 2 đoạn 91 + 92 ngày: ngưỡng 200 × 183 / 365; kỳ 92 ngày cho hao hụt; quý theo tháng có 3 ô => Z14 ≥ 2 ô
  assert.deepEqual([k.nguong, k.nguongHh, k.zCan, k.soMa, k.n['101'].so], [100.27, 50.41, 2, 2, 2]);
  const a = k.ma.find(m => m[0] === 'A');
  assert.deepEqual(a, ['A', 'GỖ A', '101', 'M3', [60, 80], 30, 0, 30, 6, 8, 2, 0.875, 'CT26-001']);
  assert.equal(T.laMaDuKy(a!, k.nguong), true);
  assert.equal(T.laMaHhKy(a!, k.nguongHh, k.zCan), true);
  assert.equal(Math.round(T.ptHhMaKy(a!) ?? 0), 27); // 30 ÷ (80 + 30)
  assert.equal(T.laMaDuKy(['B', '', '101', '', [0, 90], 0, 0, 0, 0, 9, 0, null, null], k.nguong), false); // chỉ có ở kỳ
  assert.equal(T.laMaDuKy(['B', '', '101', '', [3, 200], 0, 0, 0, 1, 900, 0, null, null], k.nguong), false); // kỳ trước < 5% ngưỡng
  assert.equal(T.nguongTheoNgay(200, 2), 6.67); // kỳ vài ngày: sàn 1/30 ngưỡng
});

test('kỳ: loại sản phẩm th = trong kỳ, th1 = kỳ trước, th2 = th; danh sách mã của kỳ kèm tồn hiện tại', () => {
  const lsp = T.dungLspKy([
    { k: 'n', l: '08. TƯỜNG', n: '102', th: 500, hh: 5, th1: 200 }, { k: 'n', l: '08. TƯỜNG', n: '101', th: 0, hh: 0, th1: 60 },
    { k: 'n', l: '03. TỦ', n: '102', th: 0, hh: 0, th1: 40 },
    { k: 'm', l: '08. TƯỜNG', n: '102', m: '11', dvt: 'TAM', th: 400, sl: 300 },
  ] as Dong[], new Map([['11', 'VÁN']]), true);
  assert.deepEqual(lsp.map(l => [l.k, l.th, l.th1, l.th2]), [['08. TƯỜNG', 500, 260, 500]]); // TỦ chỉ có kỳ trước: bỏ
  assert.deepEqual(lsp[0].nhom, [['102', 500, 5, 200], ['101', 0, 0, 60]]);
  assert.deepEqual(lsp[0].ma, [['11', 'VÁN', '102', 'TAM', 400, 300]]);
  const ds: Array<import('../src/routes/vtTieuHao.js').MaKyGoc> = [['1', '101', 'M3', 5, 10, 0, 2, 1, 2, 1], ['2', '102', 'KG', 3, 0, 0, 0, 1, 0, 0]];
  const l = T.locMaKy(ds, [], [], 'th', 10);
  assert.deepEqual([l.tong, l.th, l.hh], [1, [5, 10], [0, 2]]); // mã 2 không có số trong kỳ: bỏ
  assert.equal(T.locMaKy(ds, [], ['2'], 'th', 10).tong, 1); // lọc đúng mã thì giữ
  const ton: MaTH = ['1', 'GỖ', '101', 'M3', [], 0, 0, 0, 7, 'M3', 'B3', 2, [1, 5, 0, 0], 1];
  assert.deepEqual(T.ghepMaKy(ds[0], 'GỖ', ton).slice(10), [7, 'M3', 'B3', 2, [1, 5, 0, 0], 1]);
  assert.deepEqual(T.ghepMaKy(ds[0], 'GỖ', undefined).slice(10), [null, null, null, null, null, 0]);
});

test('kỳ: chứng từ cắt thêm theo đoạn ngày; ngày hỏng => lỗi tham số; không gửi => như cũ', () => {
  const p: unknown[] = [];
  const x = T.docThamSoChungTu({ tu: '2026-10', den: '2026-11', ngayTu: '2026-10-16', ngayDen: '2026-11-02' });
  assert.deepEqual(x.ngay, ['2026-10-16', '2026-11-02']);
  const dk = T.dkChungTu(x)(v => { p.push(v); return `$${p.length}`; });
  assert.ok(dk.includes('b.ngay >= $1::date AND b.ngay <= $2::date'));
  assert.throws(() => T.docThamSoChungTu({ ngayTu: '2026-02-30', ngayDen: '2026-03-01' }), /Đoạn ngày/);
  assert.throws(() => T.docThamSoChungTu({ ngayTu: '2026-03-02', ngayDen: '2026-03-01' }), /Đoạn ngày/);
  assert.equal('ngay' in T.docThamSoChungTu({ tu: '2026-10' }), false); // khoá cache cũ giữ nguyên
});

// ---------------------------------------------------------------------------
// Bảng gộp loại SP xuat_tieu_hao_vt_lsp + chỉ mục lệnh / ngày (02/12/2026)
// ---------------------------------------------------------------------------
test('bảng gộp loại SP: file .sql (và tool nạp khi đã chép) chép đúng câu dựng / ghi dấu của route; chỉ mục khớp biểu thức câu d', async () => {
  const { existsSync, readFileSync } = await import('node:fs');
  const gon = (x: string) => x.replace(/\s+/g, ' ').trim();
  const f = gon(readFileSync(new URL('../sql/2026-12-02_xuat_tieu_hao_vt_lsp.sql', import.meta.url), 'utf-8'));
  assert.ok(f.includes(`${gon(T.SQL_GOP_LSP)};`), 'câu dựng trong file .sql khác vtTieuHao.ts — chép lại');
  assert.ok(f.includes(`${gon(T.SQL_DAU_LSP)};`), 'câu ghi dấu trong file .sql khác vtTieuHao.ts — chép lại');
  // Câu dựng: khoá thô của r + tháng, cùng 4 loại xuất, tiền / SL numeric; dòng GROUP BY riêng (tool chèn điều kiện tháng trước nó)
  assert.match(T.SQL_GOP_LSP, /\nGROUP BY 1, 2, 3, 4, 5, 6$/);
  assert.ok(T.SQL_GOP_LSP.includes("WHERE upper(btrim(x.mvt::text)) IN ('261','262','Z14','Z15')"));
  assert.ok(!T.SQL_GOP_LSP.includes('%') && !T.SQL_DAU_LSP.includes('%'), 'tool nạp truyền tham số psycopg2 (%s): câu dựng không được có dấu %');
  const tool = 'G:/Shared drives/PPD-Production Planning Department/003_PERSONAL/13_MR_TIEN/04_NAP_APP/nap-tieu-hao-vat-tu/nap_tieu_hao.py';
  if (existsSync(tool)) { // máy không có ổ Drive (CI) thì bỏ qua
    const py = readFileSync(tool, 'utf-8');
    // Tool chưa chép (chưa nhắc tên bảng) thì bỏ qua; đã chép thì phải y hệt
    if (py.includes(T.BANG_LSP)) {
      assert.ok(gon(py).includes(gon(T.SQL_GOP_LSP)) && gon(py).includes(gon(T.SQL_DAU_LSP)), 'nap_tieu_hao.py chép câu dựng khác vtTieuHao.ts');
      // Thứ tự trong ghi_file (điều kiện để dấu đúng): khoá chống chạy chồng → nâng phiên bản 'xuat_tieu_hao_vt' → dựng bảng gộp
      // (ghi dấu) → commit. Dời dung_gop_tieu_hao lên trước câu nâng phiên bản => dấu chép phiên bản CŨ => luôn lệch (mất tối ưu).
      const ghi = py.slice(py.indexOf('\ndef ghi_file('), py.indexOf('\ndef ', py.indexOf('\ndef ghi_file(') + 1));
      const vt = (re: RegExp) => { const m = re.exec(ghi); assert.ok(m, `ghi_file thiếu ${re}`); return m.index; };
      const khoa = vt(/pg_advisory_xact_lock\(/), nang = vt(/UPDATE table_versions SET last_updated = now\(\) WHERE table_name = %s", \(BANG,\)\)/);
      const dung = vt(/\n\s+dung_gop_tieu_hao\(cur, /), commit = vt(/raw\.commit\(\)/);
      assert.ok(khoa < nang && nang < dung && dung < commit, 'ghi_file: thứ tự khoá → nâng phiên bản → dung_gop_tieu_hao → commit');
    }
  }
  const idx = gon(readFileSync(new URL('../sql/2026-12-02_xuat_tieu_hao_vt_order_ngay_idx.sql', import.meta.url), 'utf-8'));
  assert.ok(idx.includes('CREATE INDEX CONCURRENTLY IF NOT EXISTS xuat_tieu_hao_vt_order_ngay_idx ON xuat_tieu_hao_vt ((btrim(order_sx::text)), ngay);'));
  assert.ok(T.sqlChuaGhep13(T.dungMoc('2026-11-26', '2025-01', null), '1').includes('WHERE btrim(x.order_sx::text) = lo.o'));
});

test('bảng gộp loại SP: phân tích đọc bảng gộp theo khoá thô + tháng; không quyền giá không đọc tiền; không gộp => câu cũ', () => {
  const m = T.sqlLoaiSP(t12, true, true);
  assert.match(m, /FROM xuat_tieu_hao_vt_lsp x WHERE x\.thang >= '2025-11' AND x\.thang <= '2026-10'/);
  assert.doesNotMatch(m, /FROM xuat_tieu_hao_vt x/);
  assert.match(m, /SUM\(x\.gt\) AS v, COALESCE\(SUM\(x\.gt\) FILTER \(WHERE x\.thang < '2026-05'\), 0\) AS v1/);
  assert.match(m, /GROUP BY 1, 2, 3, 4, 5\)/);
  // phần g / dòng n / top mã giữ nguyên câu cũ
  const cu = T.sqlLoaiSP(t12, true);
  assert.equal(m.slice(m.indexOf('g AS MATERIALIZED')), cu.slice(cu.indexOf('g AS MATERIALIZED')));
  const d = T.sqlLoaiSP(t12, false, true);
  assert.match(d, /SUM\(x\.sd\) AS v/);
  assert.doesNotMatch(d, /gia_tri|x\.gt|th_gt/);
  assert.equal(T.sqlLoaiSP(t12, true, false), cu);
});

test('bảng gộp loại SP: mảnh kỳ = tháng trọn từ bảng gộp + ngày lẻ từ bảng gốc; kỳ trước vào v1; mảnh toàn ngày lẻ => câu cũ', () => {
  const ky = { tu: '2026-03-15', den: '2026-06-22', truocTu: '2025-12-05', truocDen: '2026-03-14' };
  // Mảnh kỳ trước 05/12/2025–28/02/2026: tháng 01–02 từ bảng gộp, 05–31/12 từ bảng gốc theo ngày; số đo vào v1, SL = 0
  const a = T.sqlLoaiSpKyManh(ky, true, ['2025-12-05', '2026-02-28'], true);
  assert.match(a, /FROM xuat_tieu_hao_vt_lsp WHERE thang IN \('2026-01','2026-02'\)/);
  assert.match(a, /x\.thang IN \('2025-12'\) AND x\.ngay >= '2025-12-05'::date AND x\.ngay <= '2025-12-31'::date/);
  assert.match(a, /0 AS v, COALESCE\(SUM\(x\.so\), 0\) AS v1, 0 AS sl/);
  // Dòng tính tại chỗ dùng đúng câu dựng (bỏ dòng INSERT)
  assert.ok(a.includes(T.SQL_GOP_LSP.slice(T.SQL_GOP_LSP.indexOf('\nSELECT') + 1).split('\nGROUP BY')[0]));
  // Mảnh kỳ 15/03–31/05: 04–05 từ bảng gộp, 15–31/03 từ bảng gốc; số đo vào v, SL tính
  const b = T.sqlLoaiSpKyManh(ky, false, ['2026-03-15', '2026-05-31'], true);
  assert.match(b, /COALESCE\(SUM\(x\.so\), 0\) AS v, 0 AS v1, COALESCE\(SUM\(x\.sl\), 0\) AS sl/);
  assert.match(b, /sd AS so/);
  assert.doesNotMatch(b, /gia_tri|gt AS so/); // không quyền giá: không đọc cột tiền (câu dựng tại chỗ thay tiền bằng NULL)
  // Mảnh toàn ngày lẻ (01–14/03): không có tháng trọn => câu cũ y hệt
  assert.equal(T.sqlLoaiSpKyManh(ky, true, ['2026-03-01', '2026-03-14'], true), T.sqlLoaiSpKyManh(ky, true, ['2026-03-01', '2026-03-14']));
  assert.doesNotMatch(T.sqlLoaiSpKyManh(KY_DO, true, ['2026-11-01', '2026-11-18'], true), /xuat_tieu_hao_vt_lsp/);
});

test('bảng gộp loại SP: lỗi lớp 42 ở câu đọc bảng gộp => câu cũ; hết giờ => ném luôn; không khớp dấu => chỉ câu cũ', async () => {
  const loi = (code: string) => Object.assign(new Error(code), { code });
  const chay = (hong: string | null) => {
    const cau: string[] = [];
    return {
      cau,
      f: async (s: string) => {
        cau.push(s);
        if (hong && s.includes('xuat_tieu_hao_vt_lsp')) throw loi(hong);
        return { rows: [{ k: s.includes('xuat_tieu_hao_vt_lsp') ? 'moi' : 'cu' }] as unknown[] };
      },
    };
  };
  const moi = T.sqlLoaiSP(t12, true, true), cu = T.sqlLoaiSP(t12, true);
  let c = chay(null);
  assert.deepEqual(await T.docLsp(c.f, true, moi, cu), [{ k: 'moi' }]);
  assert.equal(c.cau.length, 1);
  c = chay('42P01');
  const err = console.error;
  console.error = () => {};
  try { assert.deepEqual(await T.docLsp(c.f, true, moi, cu), [{ k: 'cu' }]); } finally { console.error = err; }
  assert.equal(c.cau.length, 2);
  c = chay('57014');
  await assert.rejects(T.docLsp(c.f, true, moi, cu), /57014/);
  assert.equal(c.cau.length, 1); // không chạy lại câu cũ sau khi hết giờ
  c = chay(null);
  assert.deepEqual(await T.docLsp(c.f, false, moi, cu), [{ k: 'cu' }]);
  assert.ok(!c.cau.some(s => s.includes('xuat_tieu_hao_vt_lsp')));
  assert.equal(T.laLoiBangLsp(loi('42703')), true);
  assert.equal(T.laLoiBangLsp(loi('57014')), false);
  // tinhPhanTich: coLsp => câu loại SP đọc bảng gộp; mặc định => bảng gốc
  for (const coLsp of [true, false]) {
    const q: string[] = [];
    await T.tinhPhanTich(T.dungMoc('2026-11-29', '2025-01', null), true, true, async (s: string) => { q.push(s); return { rows: [] as unknown[] }; }, coLsp);
    assert.equal(q.some(s => s.includes('FROM xuat_tieu_hao_vt_lsp x')), coLsp);
  }
});

test('bảng gộp loại SP: kiểm dấu (to_regclass + 2 dấu bằng nhau) nhớ theo khoá phiên bản; lỗi câu kiểm => false, không nhớ', async () => {
  assert.match(T.SQL_KHOP_LSP, /to_regclass\('xuat_tieu_hao_vt_lsp'\) IS NOT NULL/);
  assert.match(T.SQL_KHOP_LSP, /g\.table_name = 'xuat_tieu_hao_vt_lsp' AND n\.table_name = 'xuat_tieu_hao_vt'/);
  let n = 0;
  const dung = async () => { n += 1; return { rows: [{ khop: true }] as unknown[] }; };
  assert.equal(await T.coBangLsp('k-test-1', dung), true);
  assert.equal(await T.coBangLsp('k-test-1', dung), true);
  assert.equal(n, 1);
  assert.equal(await T.coBangLsp('k-test-2', async () => { throw new Error('mạng'); }), false);
  assert.equal(await T.coBangLsp('k-test-2', dung), true); // lỗi không bị nhớ
  assert.equal(await T.coBangLsp('k-test-3', async () => ({ rows: [{ khop: false }] as unknown[] })), false);
});
