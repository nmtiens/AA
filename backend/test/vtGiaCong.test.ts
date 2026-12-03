import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.JWT_SECRET ||= 'test-secret';
const M = await import('../src/routes/vtGiaCong.js');

const L = (k: string) => M.DS_LOAI.findIndex(x => x[0] === k);

// Kết quả thô của sqlMuaGc (json_build_object) cho hôm nay 2026-12-02, mặc định 12 tháng
const KQ = {
  o: [
    ['say', '2026-03', '10002709', 'CT25-002', 3, 18200.5],
    ['da', '2026-08', '20000124', 'CT26-078', 2, 10],
    ['da', '2026-08', '10002709', 'CT26-078', 1, 3], // cùng loại × tháng × CT, NCC khác
    ['da', '2025-12', '20000124', 'CT26-078', 1, 99], // ngoài 12 tháng => bỏ
    ['kgo', '2026-11', null, '-', 1, 0],
  ],
  truoc: [['say', 4, 777.5]],
  cho: [
    ['da', '20000124', 'CT26-078', 2, 5.5, 1, 2.75, 0, '2026-08-03'], ['khac', null, '-', 1, 0.5, 0, 0, 1, '2025-05-01'],
    ['da', '10002709', 'CT26-078', 1, 1.5, 0, 0, 1, '2026-07-01'],
  ],
  ctTk: [['CT25-002', ['CT25-002', 'CT25-002 (BATH)']], ['CT26-078', ['']], ['-', ['']]],
  ncc: [['10002709', '10002709 - GIA MẪN ĐẠT'], ['20000124', '20000124 - ALPS STONE BÍ MẬT']],
  gia: [
    ['say', 'GC SẤY GỖ TEAK LÀO TƯƠI- AB-F25', 'M3', '10002709', '2026-03-25', '4500001', 2.34, 2808000],
    ['say', 'GC SẤY GỖ TEAK LÀO TƯƠI- AB-F25', 'M3', '10002709', '2026-03-28', '4500002', 1, 1300000],
    ['say', 'GC SẤY GỖ TEAK LÀO TƯƠI- AB-F25', 'M3', '10002709', '2026-03-28', '4500002', 0.01, 13000],
    ['da', 'CC&GC ĐÁ BQ6700_VANITY_07834_CT26-011', 'M2', '20000124', '2026-08-01', '4500003', 4, 2800000],
  ],
  // SL sấy đã quy đổi dm³ -> m³ ở nguồn (heSoGiaVatTu): đơn giá vẫn 1,2–1,3 triệu / m³
  quyDoiDm3: [3, 18.2005],
};

test('đoạn ngày mặc định: 12 tháng tới hôm nay + 12 tháng liền trước; theo kỳ', () => {
  assert.deepEqual(M.doanMua('2026-12-02', null), { tu: '2026-01-01', den: '2026-12-02', truocTu: '2025-01-01', truocDen: '2025-12-31' });
  const ky = { tu: '2026-07-01', den: '2026-09-30', truocTu: '2026-04-01', truocDen: '2026-06-30' };
  assert.deepEqual(M.doanMua('2026-12-02', ky), ky);
  assert.deepEqual(M.dayThang('2026-07-01', '2026-09-30'), ['2026-07', '2026-08', '2026-09']);
});

test('ghép gc/mua: từ điển NCC / CT, tháng ngoài đoạn bị bỏ, đơn giá gộp theo loại × thuộc tính × ĐVT × NCC × tháng', () => {
  const x = M.ghepMuaGc('2026-12-02', '2026-12-01', KQ, null);
  assert.equal(x.thang.length, 12);
  assert.deepEqual(x.ncc[0], ['', '']);
  assert.equal(x.o.length, 4);
  const say = x.o.find(r => r[0] === L('say'))!;
  assert.equal(x.thang[say[1]], '2026-03');
  assert.equal(x.ncc[say[2]][0], '10002709');
  assert.equal(x.ct[say[3]], 'CT25-002');
  assert.deepEqual(say.slice(4), [3, 18200.5]);
  const kgo = x.o.find(r => r[0] === L('kgo'))!;
  assert.equal(kgo[2], 0); // chưa có NCC
  assert.deepEqual(x.truoc, [[L('say'), 4, 777.5]]);
  // trackingno nguyên văn theo CT (để sang Dữ liệu PR/PO)
  assert.deepEqual(x.ctTk[x.ct.indexOf('CT25-002')], ['CT25-002', 'CT25-002 (BATH)']);
  assert.deepEqual(x.ctTk[x.ct.indexOf('-')], ['']);
  assert.equal(x.ctTk.length, x.ct.length);
  assert.equal(x.cho[1][1], 0);
  assert.equal(x.cho[1][0], L('khac'));
  // 3 dòng sấy cùng thuộc tính / NCC / tháng => 1 ô, 2 PO; 1 dòng đá
  assert.equal(x.gia.length, 2);
  const g = x.gia.find(r => r[0] === L('say'))!;
  assert.deepEqual([g[1], g[2], g[4], g[5], g[6], g[7], g[8]], ['TEAK AB F25', 'M3', '2026-03', 3.35, 4121000, 3, 2]);
  const d = x.gia.find(r => r[0] === L('da'))!;
  assert.equal(d[1], 'BQ6700');
  assert.equal(x.thangGia.length, M.SO_THANG_GIA);
  assert.deepEqual(x.quyDoiDm3, [3, 18.2005]);
  assert.deepEqual(x.loai, M.DS_LOAI);
});

test('không quyền giá gc/mua: không còn tiền / đơn giá / NCC; bản đủ giữ nguyên', () => {
  const x = M.ghepMuaGc('2026-12-02', null, KQ, null);
  const j = JSON.stringify(x);
  const y = M.boGiaMuaGc(x);
  assert.equal(JSON.stringify(x), j);
  const s = JSON.stringify(y);
  assert.doesNotMatch(s, /BÍ MẬT|GIA MẪN|18200\.5|777\.5|2808000|5\.5|2\.75/);
  assert.equal(y.coGia, false);
  assert.deepEqual(y.ncc, [['', '']]);
  assert.ok(y.o.every(r => r[2] === 0 && r[5] === null));
  // số dòng giữ, nhưng dòng trùng (loại, tháng, CT) khác NCC gộp lại => không lộ số NCC
  assert.equal(y.o.reduce((a, r) => a + r[4], 0), x.o.reduce((a, r) => a + r[4], 0));
  assert.equal(y.o.length, x.o.length - 1);
  assert.deepEqual(y.o.find(r => r[0] === L('da'))?.[4], 3);
  assert.ok(y.cho.every(r => r[1] === 0 && r[4] === null && r[6] === null));
  assert.equal(y.cho.length, 2);
  assert.deepEqual(y.cho.find(r => r[0] === L('da')), [L('da'), 0, x.cho[0][2], 3, null, 1, null, 1, '2026-07-01']);
  assert.deepEqual(y.gia, []);
  assert.deepEqual(y.quyDoiDm3, [3, null]);
});

test('tinhMuaGc: 1 câu, tham số đúng thứ tự', async () => {
  const goi: unknown[][] = [];
  const x = await M.tinhMuaGc('2026-12-02', null, null, async (sql, p) => { goi.push(p); assert.match(sql, /'806'/); return { rows: [{ kq: KQ }] }; });
  assert.deepEqual(goi, [['2026-12-02', '2026-01-01', '2026-12-02', '2025-01-01', '2025-12-31', '2025-01-01']]);
  assert.equal(x.o.length, 4);
});

test('thuộc tính giá: sấy = gỗ + quy cách, đá = tên đá, loại khác rỗng', () => {
  assert.equal(M.thuocTinhGia('say', 'GIA CÔNG SẤY THERMO GỖ ASH F32'), 'ASH THERMO F32');
  assert.equal(M.thuocTinhGia('say', 'GC SẤY GỖ ASH F32'), 'ASH F32');
  assert.equal(M.thuocTinhGia('say', 'GC SẤY GỖ TEAK LÀO TƯƠI_AC_F55'), 'TEAK AC F55');
  assert.equal(M.thuocTinhGia('say', 'GC SẤY GỖ TRÒN'), '?');
  assert.equal(M.thuocTinhGia('da', 'ĐÁ MINT GREEN_VACH_18584'), 'MINT GREEN');
  assert.equal(M.thuocTinhGia('da', 'GC_ĐÁ BQ9500_VANITY_09303_CT26-055'), 'BQ9500');
  assert.equal(M.thuocTinhGia('da', 'CC&GC SÀN ĐÁ_CREAM LIGHT_1102'), 'CREAM LIGHT');
  assert.equal(M.thuocTinhGia('kl', 'TAY NẮM'), '');
});

test('đơn giá đá: dòng khoán trọn gói (SL ≤ 1, tiền lớn) tách thuộc tính riêng', () => {
  const kq = { ...KQ, gia: [
    ['da', 'ĐÁ CARRARA_CORRI_CT26-056', 'SET', '20000124', '2026-08-01', '4500009', 1, 1_287_000_000],
    ['da', 'ĐÁ CARRARA_VANITY_CT26-056', 'SET', '20000124', '2026-08-02', '4500010', 3, 6_000_000],
  ] };
  const x = M.ghepMuaGc('2026-12-02', null, kq, null);
  assert.deepEqual(x.gia.map(r => r[1]).sort(), ['CARRARA', 'CARRARA (trọn gói)']);
});

const TON = { chot: '2026-11-26', ma: [
  ['100000003463', 'GC SẤY GỖ TEAK LÀO TƯƠI- AB-F50', 'CD3', 5000, 160.324, 'CT25-002', null, '2026-03-30'],
  ['100000010085', 'GC_MDF_MEL_V313 E1CA_2M_MS610_17LY', 'TAM', 10, 279.225, null, 'DÙNG CHUNG', null],
] };
const TH = {
  ten: [['100000003463', 'GC SẤY GỖ TEAK LÀO TƯƠI- AB-F50', 'CD3'], [null, 'MẶT NGỒI CONG_LVL_SAVIS', 'PCS']],
  o: [['100000003463', '2026-03', 'CT25-002', 288.44136, 9690.342, 12], [null, '2026-05', null, -133.7, -3, 1], ['100000003463', '2020-01', null, 1, 1, 1]],
};

test('ghép gc/kho: loại theo tên, CT tồn theo ctGiu, tiêu hao theo tháng (ngoài dãy tháng bị bỏ)', () => {
  const thang = M.dayThang('2025-01-01', '2026-12-01');
  const x = M.ghepKhoGc('2026-12-02', { capNhat: { ton_kho_vt: 't', xuat_tieu_hao_vt: 'x' } as never }, TON, TH, thang);
  assert.equal(x.ton?.chot, '2026-11-26');
  assert.equal(x.ton?.ma[0][2], L('say'));
  assert.equal(x.ton?.ma[1][2], L('cnc'));
  assert.equal(x.ct[x.ton!.ma[0][6]], 'CT25-002');
  assert.equal(x.ct[x.ton!.ma[1][6]], 'DÙNG CHUNG');
  assert.equal(x.th?.ma.length, 2);
  assert.deepEqual(x.th?.ma[1], ['', 'MẶT NGỒI CONG_LVL_SAVIS', L('khac'), 'PCS']);
  assert.equal(x.th?.o.length, 2);
  assert.equal(x.th!.thang[x.th!.o[0][1]], '2026-03');
  assert.equal(x.ct[x.th!.o[1][2]], '-');
  const tong = x.ton!.ma.reduce((a, m) => a + (m[5] ?? 0), 0);
  assert.equal(Math.round(tong * 1000) / 1000, 439.549);
});

test('gc/kho theo quyền: tồn cần view 4, tiêu hao cần view 3; không quyền giá bỏ giá trị', () => {
  const x = M.ghepKhoGc('2026-12-02', { capNhat: { ton_kho_vt: null, xuat_tieu_hao_vt: null } as never }, TON, TH, M.dayThang('2025-01-01', '2026-12-01'));
  assert.equal(M.catQuyenKhoGc(x, false, true).ton, null);
  assert.equal(M.catQuyenKhoGc(x, true, false).th, null);
  const y = M.boGiaKhoGc(x);
  assert.doesNotMatch(JSON.stringify(y), /160\.324|279\.225|288\.44/);
  assert.ok(y.ton!.ma.every(m => m[5] === null) && y.th!.o.every(r => r[3] === null));
  assert.deepEqual(y.th!.o.map(r => r[4]), x.th!.o.map(r => r[4]));
  assert.equal(M.boGiaKhoGc(M.catQuyenKhoGc(x, false, false)).ton, null);
  // chưa có bảng tồn / tiêu hao
  const z = M.ghepKhoGc('2026-12-02', { capNhat: { ton_kho_vt: null, xuat_tieu_hao_vt: null } as never }, null, null, []);
  assert.deepEqual(z.ton, { chot: null, ma: [] });
  assert.equal(z.th, null);
});

test('tinhKhoGc: mỗi phần 1 câu (ton: tồn · th: tiêu hao 24 tháng); không có bảng tiêu hao thì 0 câu', async () => {
  const goi: Array<[string, unknown[]]> = [];
  const chay = async (sql: string, p: unknown[]) => { goi.push([sql, p]); return { rows: [{ kq: /ton_kho_vt/.test(sql) ? TON : TH }] }; };
  const pb = { khoa: 'k', capNhat: {} as never, coTieuHao: true, coGop: true };
  const x = await M.tinhKhoGc('2026-12-02', pb, 'th', chay);
  assert.equal(goi.length, 1);
  assert.deepEqual(goi[0][1], ['2025-01', '2026-12']);
  assert.equal(x.th?.thang.length, M.SO_THANG_TH);
  assert.equal(x.ton, null);
  goi.length = 0;
  const t = await M.tinhKhoGc('2026-12-02', pb, 'ton', chay);
  assert.equal(goi.length, 1);
  assert.match(goi[0][0], /ton_kho_vt/);
  assert.equal(t.th, null);
  assert.equal(t.ton?.ma.length, 2);
  goi.length = 0;
  const y = await M.tinhKhoGc('2026-12-02', { ...pb, coTieuHao: false }, 'th', chay);
  assert.equal(goi.length, 0);
  assert.equal(y.th, null);
  assert.throws(() => M.docPhanKhoGc('x'), /phan/);
  assert.throws(() => M.docPhanKhoGc(undefined), /phan/);
  // bảng gộp chưa dùng được => gộp tại chỗ từ bảng gốc, lọc nhóm 806 trên dòng gốc
  assert.match(M.sqlTieuHaoGc(false), /FROM xuat_tieu_hao_vt x[\s\S]*split_part\(btrim\(x\.nhom_sap\), ' - ', 1\) = '806'/);
});

test('gc/loai: khoá loại hợp lệ, ghép món / dòng chờ theo từ điển NCC, không quyền giá bỏ tiền + NCC', () => {
  assert.equal(M.docLoaiGc('da'), 'da');
  assert.throws(() => M.docLoaiGc('xyz'));
  assert.throws(() => M.docLoaiGc(undefined));
  assert.equal(M.docLoaiGc('*'), '*');
  const x = M.ghepLoaiGc('2026-12-02', null, 'da', '2025-12-01', '2026-12-02', {
    ncc: [['N2', 'NCC HAI'], ['N1', 'NCC MỘT']],
    mon: [['M1', 'ĐÁ A', 'M2', 2, 3.5, 12.5, 'N1', 1, 1, '2026-11-10', 'da'], [null, 'ĐÁ B', 'SET', 1, 1, null, null, 0, 1, '2026-10-01', 'la_khong_co']],
    soMon: 2,
    cho: [['13', '10', 'P1', '2026-05-06', 'M1', 'ĐÁ A', 'CT24-067', 'N2', 6, 'SET', 13.2, '2026-05-25', '2026-05-25', true, 'say'],
      ['14', '20', null, '2026-11-03', null, 'ĐÁ B', null, null, 1, 'SET', 0, null, null, false, 'da']],
    soCho: 2,
  });
  assert.deepEqual(x.ncc, [['', ''], ['N2', 'NCC HAI'], ['N1', 'NCC MỘT']]);
  assert.deepEqual(x.mon[0], ['M1', 'ĐÁ A', 'M2', 2, 3.5, 12.5, 2, 1, 1, '2026-11-10', L('da')]);
  assert.equal(x.mon[1][10], M.DS_LOAI.length - 1, 'loại lạ => khác');
  assert.equal(x.cho[0][13], L('say'));
  assert.equal(x.thang, null);
  assert.equal(x.mon[1][0], ''); assert.equal(x.mon[1][6], 0);
  assert.equal(x.cho[0][7], 1); assert.equal(x.cho[0][2], 'P1');
  assert.equal(x.cho[1][2], ''); assert.equal(x.cho[1][6], '-'); assert.equal(x.cho[1][11], '');
  const y = M.boGiaLoaiGc(x);
  assert.equal(y.coGia, false); assert.deepEqual(y.ncc, [['', '']]);
  assert.ok(y.mon.every(m => m[5] === null && m[6] === 0 && m[7] === 0));
  assert.ok(y.cho.every(r => r[10] === null && r[7] === 0));
  assert.equal(y.mon[0][10], L('da'), 'giữ loại khi bỏ giá'); assert.equal(y.cho[0][13], L('say'));
  assert.equal(x.mon[0][5], 12.5, 'bản đủ giữ nguyên');
});

test('sqlLoaiGc dùng chung CTE với sqlMuaGc, lọc đúng loại $4', () => {
  const s = M.sqlLoaiGc();
  assert.match(s, /OR lo = \$4::text/);
  assert.match(s, /\$7::text IS NULL OR \(d >= \$2::date AND d <= \$3::date\)/);
  assert.match(s, /CASE WHEN \$8::boolean THEN m\.tien ELSE 0 END/);
  assert.match(s, /GROUP BY 1, 2\n/);
  assert.match(s, /LIMIT \$5/); assert.match(s, /LIMIT \$6/);
  assert.match(M.sqlMuaGc(), /l AS MATERIALIZED/);
});

test('gc/loai theo tháng: đọc tháng, đoạn ngày = tháng giao kỳ', () => {
  assert.equal(M.docThangGc(undefined), null);
  assert.equal(M.docThangGc(''), null);
  assert.equal(M.docThangGc('2026-11'), '2026-11');
  assert.throws(() => M.docThangGc('2026-13'));
  assert.throws(() => M.docThangGc('2026-1'));
  assert.throws(() => M.docThangGc("2026-11'; DROP"));
  // mặc định 12 tháng tới 2026-12-02: tu 2026-01-01
  assert.deepEqual(M.doanLoaiGc('2026-12-02', null, '2026-11'), { tu: '2026-11-01', den: '2026-11-30' });
  assert.deepEqual(M.doanLoaiGc('2026-12-02', null, '2026-12'), { tu: '2026-12-01', den: '2026-12-02' }, 'tháng đang chạy cắt tới hôm nay');
  assert.deepEqual(M.doanLoaiGc('2026-12-02', null, '2026-02'), { tu: '2026-02-01', den: '2026-02-28' });
  const ky = { tu: '2026-03-15', den: '2026-06-10', truocTu: '2025-12-18', truocDen: '2026-03-14' };
  assert.deepEqual(M.doanLoaiGc('2026-12-02', ky, '2026-03'), { tu: '2026-03-15', den: '2026-03-31' }, 'tháng đầu kỳ cắt từ ngày đầu kỳ');
  assert.deepEqual(M.doanLoaiGc('2026-12-02', ky, null), { tu: '2026-03-15', den: '2026-06-10' });
  const r = M.doanLoaiGc('2026-12-02', ky, '2026-09');
  assert.ok(r.tu > r.den, 'tháng ngoài kỳ => đoạn rỗng');
});
