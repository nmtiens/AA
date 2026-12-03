import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.JWT_SECRET ||= 'test-secret';
const D = await import('../src/routes/vtDanhMuc.js');

const ma = (o: Partial<import('../src/routes/vtDanhMuc.js').MaMua> = {}) => ({
  ma: '100000000001', ten: 'VÁN MDF', nhom: '102', dvt: 'TAM', po: 2, dong: 2, sl: 10, sl12: 10, tien12: 0.001, tien: 5, d0: '2026-01-05', d1: '2026-02-05', soNcc: 1, ncc: 'A',
  gN: 100, gl: 100, gh: 100, trungVi: 100, soGia: 2, po12: 2, dvt12: 1, gl12: 100, gh12: 100, soCt: 1, daNhan: 5, moiDongDong: false, moDong: 0, ...o,
});
const ms = { dvt: 'TAM', gbq: 100, coChungLoai: true, coQuyCach: true, coMau: true };

test('cờ: ZMM60 (vt_master) quyết định chưa có master; thiếu ban_vt_master = chưa có thuộc tính MP', () => {
  const z = { ten: 'VÁN MDF', dvt: 'TAM', nhom: '102', gbq: 100, coMau: false };
  assert.equal(D.tinhCo(ma(), undefined, false, z, true) & (D.CO.chuaMaster | D.CO.chuaMp), D.CO.chuaMp);
  assert.equal(D.tinhCo(ma(), ms, false, undefined, true) & (D.CO.chuaMaster | D.CO.chuaMp), D.CO.chuaMaster);
  // ZMM60 có màu => không thiếu màu dù MP chưa ghi
  assert.equal(D.tinhCo(ma(), { ...ms, coMau: false }, false, { ...z, coMau: true }, true) & D.CO.thieuMau, 0);
  // giá bình quân ZMM60 ưu tiên khi so "nghi giá master"
  assert.equal(D.tinhCo(ma({ gN: 1001 }), { ...ms, gbq: 1000 }, false, z, true) & D.CO.nghiMaster, D.CO.nghiMaster);
});

test('cờ: "không có trong ZMM60" chỉ xét mã thuộc dải đầu số có trong ZMM60', () => {
  const tienTo = new Set(['100', '800', '900']);
  // CCDC đầu 400 không có trong ZMM60 là chuyện thường => không gắn cờ
  assert.equal(D.tinhCo(ma({ ma: '400000002900', nhom: '401' }), ms, false, undefined, true, tienTo) & D.CO.chuaMaster, 0);
  assert.equal(D.tinhCo(ma(), ms, false, undefined, true, tienTo) & D.CO.chuaMaster, D.CO.chuaMaster);
  // không truyền dải = xét mọi mã như cũ
  assert.equal(D.tinhCo(ma({ ma: '400000002900' }), ms, false, undefined, true) & D.CO.chuaMaster, D.CO.chuaMaster);
});

test('dòng mua: PO hủy / tạm ngưng chỉ tính phần đã nhận (trạng thái chung sqlTrangThai)', () => {
  const sql = D.SQL_THEO_MA;
  assert.match(sql, /CROSS JOIN LATERAL \(SELECT CASE/);
  assert.match(sql, /v\.trang_thai_sap = 'Đóng' OR s\.tt IN \('tamDung', 'huy'\) THEN COALESCE\(v\.so_luong_da_nhan_sap, 0\)/);
  assert.match(sql, /\(COALESCE\(v\.so_luong_da_nhan_sap, 0\) > 0 OR \(v\.so_po IS NOT NULL AND NOT s\.tt IN \('tamDung', 'huy'\)\)\) AS mua/);
  // PR mở (mã mới yêu cầu, PR đang mở) không kể dòng hủy / tạm ngưng mà SAP còn Mở
  assert.match(sql, /COUNT\(\*\) FILTER \(WHERE d\.ts = 'Mở' AND d\.tt NOT IN \('tamDung', 'huy'\)\)::int AS mo_dong/);
  // trạng thái tính 1 lần / dòng: OFFSET 0 chặn Postgres chép biểu thức vào tt, q, mua (01/12/2026: 470 ms -> 150 ms)
  assert.match(sql, /AS tt OFFSET 0\) s/);
});

test('chạy giới hạn: tối đa n việc cùng lúc, xong 1 việc là việc kế chạy ngay, kết quả đúng thứ tự', async () => {
  const lan = D.gioiHan(2);
  let dang = 0, max = 0;
  const thoi: Array<() => void> = [];
  const viec = (v: number) => lan(async () => {
    dang++; max = Math.max(max, dang);
    await new Promise<void>(r => thoi.push(r));
    dang--;
    return v;
  });
  const p = Promise.all([viec(1), viec(2), viec(3), viec(4)]);
  for (let i = 0; i < 4; i++) {
    await new Promise(r => setImmediate(r));
    thoi.shift()?.();
  }
  assert.deepEqual(await p, [1, 2, 3, 4]);
  assert.equal(max, 2);
});

test('cờ: master, thuộc tính, xuất trước', () => {
  assert.equal(D.tinhCo(ma(), undefined, false) & D.CO.chuaMaster, D.CO.chuaMaster);
  assert.equal(D.tinhCo(ma(), undefined, false) & D.CO.chuaMp, D.CO.chuaMp);
  assert.equal(D.tinhCo(ma(), { ...ms, coQuyCach: false, coMau: false }, true), D.CO.thieuQuyCach | D.CO.thieuMau | D.CO.xuatTruoc | D.CO.soDuoc);
});

test('cờ so giá: 1,2 – 3 lần, kính và khác loại không so', () => {
  assert.equal(D.tinhCo(ma({ gh12: 120 }), ms, false), D.CO.soDuoc);
  assert.equal(D.tinhCo(ma({ gh12: 121 }), ms, false), D.CO.soDuoc | D.CO.lech);
  assert.equal(D.tinhCo(ma({ gh12: 301 }), ms, false), D.CO.soDuoc | D.CO.lechLon);
  assert.equal(D.tinhCo(ma({ gh12: 301, po12: 1 }), ms, false), 0);
  assert.equal(D.tinhCo(ma({ gh12: 301, dvt12: 2 }), ms, false), 0);
  for (const nhom of ['110', '401', '806']) assert.equal(D.tinhCo(ma({ gh12: 301, gh: 5000, nhom }), ms, false), 0);
});

test('cờ nghi giá sai và đặt rồi đóng', () => {
  assert.equal(D.tinhCo(ma({ gh: 1001, soGia: 3 }), ms, false) & D.CO.nghiGia, D.CO.nghiGia);
  assert.equal(D.tinhCo(ma({ gh: 1000, soGia: 3 }), ms, false) & D.CO.nghiGia, 0);
  assert.equal(D.tinhCo(ma({ gN: 1001 }), ms, false) & D.CO.nghiMaster, D.CO.nghiMaster);
  assert.equal(D.tinhCo(ma({ gN: 1001, dvt: 'M2' }), ms, false) & D.CO.nghiMaster, 0);
  assert.equal(D.tinhCo(ma({ daNhan: 0, moiDongDong: true }), ms, false) & D.CO.dongChuaNhan, D.CO.dongChuaNhan);
});

test('tháng dữ liệu mua đủ', () => {
  const t = {
    '2025-07': 131, '2025-08': 221, '2025-09': 332, '2025-10': 765, '2025-11': 1270, '2025-12': 1232, '2026-01': 1501, '2026-02': 991, '2026-03': 1590,
    '2026-04': 1769, '2026-05': 2190, '2026-06': 2236, '2026-07': 2751, '2026-08': 1584, '2026-09': 2368, '2026-10': 1764, '2026-11': 960,
  };
  assert.equal(D.thangDuMua(t, '2026-11'), '2025-10');
  assert.equal(D.thangDuMua({}, '2026-11'), null);
});

test('khoá tên, mã công trình', () => {
  assert.equal(D.khoaTen('  Ván  MDF_Đỏ - 12.5/18 '), D.khoaTen('van mdf do 12.5/18'));
  assert.deepEqual(D.maCongTrinh('ct26-001, PO26-002 CT26-001'), ['CT26-001', 'PO26-002']);
  assert.deepEqual(D.maCongTrinh('SDC'), []);
});

test('bản không quyền giá: hết tiền, giá, NCC, cờ giá; thứ tự và bảng chỉ số không theo tiền', () => {
  const t = {
    capNhat: null, homNay: '2026-11-23', coGia: true, goc: '2026-01-01', du: null, xuTu: null, khongGia: 9, nhom: ['115', '101'], tenNhom: {}, dvt: ['M', 'KG'], ncc: ['X', 'Y'],
    r: [['100000000009', 'B', 0, 0, 1, 0, 5, 900, 3, 4, 2, 1, 50, 40, 60, 3, D.CO.lech | D.CO.thieuMau, 2, 40, 60, 7, 0.35], ['100000000001', 'A', 1, 1, 4, 1, 5, 10, 3, 4, 1, 0, 7]],
    km: [['101', 'Z', 'M', 1, 500, 3, 1], ['101', 'K', 'M', 2, 5, 3, 8]], yc: [],
  } as import('../src/routes/vtDanhMuc.js').TongDanhMuc;
  const goc = JSON.stringify(t), c = D.catGia(t);
  assert.equal(JSON.stringify(t), goc); // không sửa bản trong cache
  // giá 12 tháng (18, 19) và tiền 12 tháng (21) cũng bỏ; SL 12 tháng (20) giữ
  assert.deepEqual(c.r, [['100000000001', 'A', 0, 0, 4, 1, 5, 0, 3, 4], ['100000000009', 'B', 1, 1, 1, 0, 5, 0, 3, 4, 0, 0, 0, 0, 0, 3, D.CO.thieuMau, 2, 0, 0, 7]]);
  assert.deepEqual(c.nhom, ['101', '115']);
  assert.deepEqual([c.ncc, c.khongGia, c.coGia], [[], 0, false]);
  assert.deepEqual(c.km.map(k => [k[1], k[4]]), [['K', 0], ['Z', 0]]);
});

test('hồ sơ: giá theo mốc 12 tháng, NCC theo tiền, công trình, thuộc tính suy từ tên', () => {
  const rows = Array.from({ length: 10 }, (_, i) => ({
    ngay: `2026-01-${String(i + 10)}`, g: i + 1, tien: i, ncc: i % 2 ? '10001 - A' : '10002 - B', ct: i ? 'CT26-001' : 'CT26-001 CT26-002', ten_ct: 'NHÀ A_CT26-001',
  }));
  const h = D.dungHoSo('1', rows, { chung_loai: '-', suy_tu_ten: { chung_loai: 'KEO', ma_mau: 'Z1' }, thuoc_tinh: { 'MP16 MÃ MÀU': '8630' }, quy_cach: 'Dày 12' });
  assert.equal(h.gia?.length, 10);
  assert.deepEqual(h.gia?.[0], ['2026-01-10', 1]);
  // lịch sử giá chỉ từ mốc 12 tháng
  assert.deepEqual(D.dungHoSo('1', rows, undefined, '2026-01-17').gia, [['2026-01-17', 8], ['2026-01-18', 9], ['2026-01-19', 10]]);
  assert.deepEqual(h.ncc, [['A', 5, 25], ['B', 5, 20]]);
  assert.deepEqual(h.ct, [['CT26-001', 'NHÀ A', 10], ['CT26-002', null, 1]]);
  assert.deepEqual(h.thuocTinh?.slice(0, 3), [
    { ten: 'Chủng loại', gt: 'KEO', suy: true }, { ten: 'Quy cách', gt: 'Dày 12', suy: false }, { ten: 'Màu', gt: 'mã 8630', suy: false }]);
  const c = D.catGiaHoSo(h);
  assert.deepEqual([c.gia, c.ncc, c.coGia], [null, null, false]);
  assert.equal(D.dungHoSo('1', [], undefined).thuocTinh, null);
});

test('thuộc tính mọi mã cho file Excel: thứ tự cột, bit suy từ tên', () => {
  const k = D.dungThuocTinhDanhMuc([
    { ma: '1', chung_loai: 'VÁN', quy_cach: '-', mau: null, thuong_hieu: 'AN', chat_lieu: '', thuoc_tinh: null, suy_tu_ten: { quy_cach: '18mm', ma_mau: 'A1' }, xuat_xu: 'VN' },
    { ma: '2', mau: 'ĐỎ', thuoc_tinh: { 'MP16 MÃ MÀU': 'B2' }, suy_tu_ten: { ma_mau: 'C3' } },
  ]);
  assert.deepEqual(k.ten, ['Chủng loại', 'Quy cách', 'Màu', 'Mã màu', 'Thương hiệu', 'Chất liệu', 'Xuất xứ']);
  assert.deepEqual(k.tt['1'], ['VÁN', '18mm', 'mã A1', 'A1', 'AN', null, 'VN', 14]);
  assert.deepEqual(k.tt['2'], [null, null, 'ĐỎ', 'B2', null, null, null, 0]);
});

test('tinhTong: bảng gộp tiêu hao thiếu cột => vẫn đủ danh mục, cờ xuất trước tính theo bảng gốc (không rỗng cả danh mục)', async () => {
  const goi: string[] = [];
  const chay = (async (sql: string) => {
    if (sql.includes('vt_danh_muc_meta')) { goi.push('tt'); throw Object.assign(new Error('chưa có bảng'), { code: '42P01' }); }
    if (sql.includes('xuat_tieu_hao_vt_gop')) { goi.push('xt'); throw Object.assign(new Error('thiếu cột'), { code: '42703' }); }
    if (sql.includes(' AS tt OFFSET 0) s')) {
      goi.push('ma');
      return { rows: [{ ma: '100000000001', ten: 'VÁN MDF', nhom: '102', dvt: 'TAM', po: 1, dong: 1, sl: 1, tien: 1, d0: '2026-03-01', d1: '2026-03-01' }] };
    }
    if (sql.includes('MIN(x.ngay)') && sql.includes('GROUP BY 1')) { goi.push('goc'); return { rows: [{ ma: '100000000001', d: '2026-01-01' }] }; }
    return { rows: [] };
  }) as unknown as Parameters<typeof D.tinhTong>[2];
  const pb = { khoa: 'k', capNhat: {}, coTieuHao: true, coGop: true } as unknown as Parameters<typeof D.tinhTong>[0];
  const t = await D.tinhTong(pb, '2026-12-01', chay);
  assert.deepEqual(goi.filter(x => x !== 'goc'), ['tt', 'xt', 'ma']);
  assert.equal(t.r.length, 1);
  assert.equal(Number(t.r[0][16]) & D.CO.xuatTruoc, D.CO.xuatTruoc);
});

// ---------------------------------------------------------------------------
// BẢNG TÓM TẮT vt_danh_muc_ma / vt_danh_muc_meta (01/12/2026)
// ---------------------------------------------------------------------------
const { readFileSync, existsSync } = await import('node:fs');
const SQL_DUNG_FILE = new URL('../sql/2026-12-01_vt_danh_muc_ma_dung.sql', import.meta.url);
const SQL_TAO_FILE = new URL('../sql/2026-12-01_vt_danh_muc_ma.sql', import.meta.url);
/** Bản chép cạnh tool nạp vật tư (vat_tu.py) trên Drive — chỉ so khi máy có ổ Drive */
const SQL_DUNG_TOOL = 'G:/Shared drives/PPD-Production Planning Department/003_PERSONAL/13_MR_TIEN/04_NAP_APP/nap-du-lieu-web/dung_vt_danh_muc_ma.sql';

test('bảng tóm tắt: file .sql dựng lại (repo + bản chép cạnh tool) y hệt SQL_DUNG_TOM_TAT', () => {
  assert.equal(readFileSync(SQL_DUNG_FILE, 'utf8'), D.SQL_DUNG_TOM_TAT,
    'SQL_DUNG_TOM_TAT đổi: sinh lại backend/sql/2026-12-01_vt_danh_muc_ma_dung.sql rồi chép sang cạnh vat_tu.py');
  if (existsSync(SQL_DUNG_TOOL)) assert.equal(readFileSync(SQL_DUNG_TOOL, 'utf8'), D.SQL_DUNG_TOM_TAT, 'bản chép cạnh vat_tu.py lệch repo');
  // câu dựng không còn tham số: mốc 12 tháng tính trong DB theo giờ VN
  assert.doesNotMatch(D.SQL_DUNG_TOM_TAT, /\$\d/);
  assert.ok(D.SQL_DUNG_TOM_TAT.includes(`'${D.CONG_THUC_TOM_TAT}'`));
  assert.match(D.SQL_MOC_12, /Asia\/Ho_Chi_Minh/);
});

test('bảng tóm tắt: cột CREATE TABLE đúng cột ra của SQL_THEO_MA, đúng thứ tự', () => {
  const tao = readFileSync(SQL_TAO_FILE, 'utf8');
  const than = tao.slice(tao.indexOf('CREATE TABLE IF NOT EXISTS vt_danh_muc_ma ('), tao.indexOf('CREATE TABLE IF NOT EXISTS vt_danh_muc_meta'));
  const cot = [...than.matchAll(/^\s{2}([a-z0-9_]+)\s+/gm)].map(m => m[1]);
  assert.deepEqual(cot, [...D.COT_TOM_TAT]);
  // SQL_THEO_MA trả g.* + so_ct: mọi cột của g có trong danh sách
  for (const c of D.COT_TOM_TAT.filter(c => c !== 'ma' && c !== 'so_ct')) assert.match(D.SQL_THEO_MA, new RegExp(`AS ${c}\\b`));
});

test('bảng tóm tắt: câu đọc khớp dấu ngay trong câu (mốc, công thức, phiên bản vat_tu), xt như câu cũ', () => {
  const s = D.sqlDocTomTat(true);
  assert.match(s, /m\.moc = \$1::date AND m\.cong_thuc = \$2/);
  assert.match(s, /m\.tv_vat_tu = \(SELECT last_updated FROM table_versions WHERE table_name = 'vat_tu'\)/);
  assert.match(s, /xuat_tieu_hao_vt_gop/);
  assert.doesNotMatch(D.sqlDocTomTat(false), /xuat_tieu_hao/);
});

const pbTomTat = { khoa: 'k', capNhat: {}, coTieuHao: true, coGop: true } as unknown as Parameters<typeof D.tinhTong>[0];
const dongTomTat = { ma: '100000000001', ten: 'VÁN MDF', nhom: '102', dvt: 'TAM', po: 1, dong: 1, sl: 1, tien: 1, d0: '2026-03-01', d1: '2026-03-01', xt: true };

test('tinhTong: dấu bảng tóm tắt khớp => không chạy câu cũ trên vat_tu; mốc truyền = luiThang(hôm nay, 12)', async () => {
  const goi: string[] = [];
  let thamSo: unknown[] = [];
  const chay = (async (sql: string, p: unknown[] = []) => {
    if (sql.includes('vt_danh_muc_meta')) {
      goi.push('tt'); thamSo = p;
      return { rows: [{ phu_tom_tat: { thang: [{ thang: '2026-03', n: 1, dau: '2026-03-01', khong_gia: 2 }] }, n_tom_tat: 1, ...dongTomTat }] };
    }
    if (sql.includes(' AS tt OFFSET 0) s') || sql.includes('WITH d AS NOT MATERIALIZED')) goi.push('cu');
    return { rows: [] };
  }) as unknown as Parameters<typeof D.tinhTong>[2];
  const t = await D.tinhTong(pbTomTat, '2026-12-01', chay);
  assert.deepEqual(goi, ['tt']);
  assert.deepEqual(thamSo, ['2025-12-01', D.CONG_THUC_TOM_TAT]);
  assert.equal(t.r.length, 1);
  assert.equal(t.khongGia, 2);
  assert.equal(Number(t.r[0][16]) & D.CO.xuatTruoc, D.CO.xuatTruoc);
});

test('tinhTong: dấu lệch (0 dòng) hoặc bảng tóm tắt lỗi => quay về câu cũ, kết quả như câu cũ', async () => {
  for (const loi of [null, Object.assign(new Error('chưa có bảng'), { code: '42P01' }), new Error('hết giờ')]) {
    const goi: string[] = [];
    const chay = (async (sql: string) => {
      if (sql.includes('vt_danh_muc_meta')) { goi.push('tt'); if (loi) throw loi; return { rows: [] }; }
      if (sql.includes(' AS tt OFFSET 0) s')) { goi.push('ma'); return { rows: [dongTomTat] }; }
      if (sql.includes('WITH d AS NOT MATERIALIZED')) { goi.push('phu'); return { rows: [{ km: null, mt: null, thang: null }] }; }
      return { rows: [] };
    }) as unknown as Parameters<typeof D.tinhTong>[2];
    const loiCu = console.error;
    console.error = () => {};
    try {
      const t = await D.tinhTong(pbTomTat, '2026-12-01', chay);
      assert.deepEqual(goi.sort(), ['ma', 'phu', 'tt']);
      assert.equal(t.r.length, 1);
    } finally { console.error = loiCu; }
  }
});
