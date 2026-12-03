import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
process.env.JWT_SECRET ||= 'test-secret';
const T = await import('../src/routes/vtTieuHaoSp.js');
type Dong = Record<string, unknown>;

const d = (o: Partial<Dong>): Dong => ({
  k: 'da', m: '1', ten: 'ĐÁ A', d: 'M2', nam: '2025', th: true, l: '09. SÀN', co_hex: true, o: null, sl: 1, gt: 2, sd: 1, toi: '2026-11-20', ...o,
});

test('khối BUILT / FITOUT / LOOSE theo số đầu phân loại (luật file mẫu)', () => {
  assert.equal(T.khoiCua('01. BÀN'), 'LOOSE');
  assert.equal(T.khoiCua('04. GIƯỜNG'), 'LOOSE');
  assert.equal(T.khoiCua('05. KHUNG GƯƠNG'), 'BUILT');
  assert.equal(T.khoiCua('06. TỦ ÁO'), 'BUILT');
  assert.equal(T.khoiCua('07. TRẦN'), 'FITOUT');
  assert.equal(T.khoiCua('09. SÀN'), 'FITOUT');
  assert.equal(T.khoiCua('10. CỬA'), 'BUILT');
  assert.equal(T.khoiCua('11. KHÁC'), 'BUILT');
  assert.equal(T.khoiCua('-'), null);
  assert.equal(T.khoiCua('12. LẠ'), null);
});

test('ĐVT: Gỗ ghi CD3 đổi sang M3', () => {
  assert.deepEqual(T.doiDvt('CD3'), ['M3', 0.001]);
  assert.deepEqual(T.doiDvt('M2'), ['M2', 1]);
  const tho = T.docThoSp([d({ k: 'go', d: 'CD3', sl: 2500 })], false);
  assert.equal(tho.dong[0][3], 'M3');
  assert.equal(tho.dong[0][9], 2.5);
  assert.equal(tho.dong[0][10], null);
});

test('không có quyền giá: câu SQL không chọn cột tiền; có quyền thì có', () => {
  assert.doesNotMatch(T.sqlTheoSp('2026-11-30', false), /gia_tri|\bgt\b/);
  assert.match(T.sqlTheoSp('2026-11-30', true), /gia_tri/);
  const s = T.sqlTheoSp('2026-11-30', true);
  assert.match(s, /FROM xuat_tieu_hao_vt x/);
  assert.doesNotMatch(s, /xuat_tieu_hao_vt_gop/);
  assert.match(s, /'100000295309'/);
  assert.match(s, /\('261','262','Z14','Z15'\)/);
});

test('tổng theo loại SP, 261 / Z14, % hao hụt, top mã, năm', () => {
  const tho = T.docThoSp([
    d({ m: '1', ten: 'ĐÁ A', l: '09. SÀN', sl: 80 }),
    d({ m: '1', l: '09. SÀN', th: false, sl: 20 }),
    d({ m: '2', ten: 'ĐÁ B', l: '09. SÀN', sl: 30, nam: '2026' }),
    d({ m: '2', l: '03. TỦ', sl: 50, nam: '2026' }),
    d({ m: '3', ten: 'ĐÁ C', l: '-', co_hex: false, o: '1000001', sl: 10 }),
    d({ m: '3', l: '-', co_hex: true, o: '1000002', sl: 5 }),
    d({ k: 'go', m: '9', d: 'CD3', sl: 1000 }),
  ], true);
  const r = T.dungTheoSp(tho, { nhom: 'da', nam: [], dvt: '', coGia: true, homNay: '2026-11-30' });
  assert.equal(r.dvt, 'M2');
  assert.deepEqual(r.nams, ['2025', '2026']);
  assert.equal(r.tong.v, 195);
  assert.deepEqual(r.tong.nam, [115, 80]);
  assert.equal(r.tong.hh, 20);
  const san = r.loai.find(x => x.l === '09. SÀN');
  assert.ok(san);
  assert.deepEqual([san.v, san.th, san.hh, san.khoi], [130, 110, 20, 'FITOUT']);
  assert.deepEqual(san.top.map(x => x[0]), ['1', '2']);
  // 'Chưa xác định' luôn cuối
  assert.equal(r.loai.at(-1)?.l, '-');
  const m2 = r.ma.find(x => x[0] === '2');
  assert.ok(m2);
  assert.equal(m2[5], '03. TỦ');
  assert.equal(m2[6], 0.625);
  assert.equal(m2[7], '09. SÀN');
  assert.deepEqual(m2[9], [0, 30, 50, 0]);
  // Chưa xác định: lý do theo order / HEX
  assert.equal(r.soCxd, 2);
  assert.deepEqual(r.cxd.map(x => x[6]), [T.LY_DO_CXD.khongHex, T.LY_DO_CXD.khongPl]);
  assert.equal(r.doiSoat.vKhongHex, 10);
  assert.equal(r.doiSoat.vHexKhongPl, 5);
  assert.equal(r.doiSoat.tyPl, Math.round((180 / 195) * 1e4) / 1e4);
  // Lọc năm: số đo theo năm vẫn đủ, tổng chỉ năm chọn
  const r26 = T.dungTheoSp(tho, { nhom: 'da', nam: ['2026'], dvt: '', coGia: true, homNay: '2026-11-30' });
  assert.equal(r26.tong.v, 80);
  assert.deepEqual(r26.tong.nam, [115, 80]);
  assert.equal(r26.ma.length, 1);
  // Nhóm khác không lẫn
  assert.equal(T.dungTheoSp(tho, { nhom: 'go', nam: [], dvt: '', coGia: true, homNay: '2026-11-30' }).tong.v, 1);
});

test('ĐVT mặc định: chủ đạo, nhóm nhiều ĐVT => tiền khi có quyền giá; không quyền thì không đo được tiền', () => {
  const tho = T.docThoSp([
    d({ k: 'phu_kien', m: '1', d: 'PCS', sl: 100, gt: 1, sd: 80 }),
    d({ k: 'phu_kien', m: '2', d: 'SET', sl: 5, gt: 9, sd: 20 }),
  ], true);
  const co = T.dungTheoSp(tho, { nhom: 'phu_kien', nam: [], dvt: '', coGia: true, homNay: '2026-11-30' });
  assert.equal(co.dvt, T.TIEN);
  assert.equal(co.tong.v, 10);
  assert.equal(co.donVi, 'triệu đồng');
  const set = T.dungTheoSp(tho, { nhom: 'phu_kien', nam: [], dvt: 'SET', coGia: true, homNay: '2026-11-30' });
  assert.deepEqual([set.dvt, set.tong.v, set.sdDvt, set.sdNhom], ['SET', 5, 20, 100]);
  const tho0 = T.docThoSp([
    d({ k: 'phu_kien', m: '1', d: 'PCS', sl: 100, sd: 80 }), d({ k: 'phu_kien', m: '2', d: 'SET', sl: 5, sd: 20 }),
  ], false);
  const khong = T.dungTheoSp(tho0, { nhom: 'phu_kien', nam: [], dvt: T.TIEN, coGia: false, homNay: '2026-11-30' });
  assert.equal(khong.dvt, 'PCS');
  assert.equal(khong.tong.gt, null);
  assert.ok(khong.loai.every(x => x.gt === null));
  assert.equal(khong.dvts[0][3], null);
});

test('tham số: nhóm / năm / ĐVT', () => {
  assert.deepEqual(T.docThamSoSp({}), { nhom: 'da', nam: [], dvt: '' });
  assert.deepEqual(T.docThamSoSp({ nhom: 'van', nam: '2026,2025', dvt: 'TAM' }), { nhom: 'van', nam: ['2025', '2026'], dvt: 'TAM' });
  assert.throws(() => T.docThamSoSp({ nhom: 'x' }));
  assert.throws(() => T.docThamSoSp({ nam: '25' }));
  assert.throws(() => T.docThamSoSp({ dvt: "M2'" }));
});

test('theo-sp kỳ: chỉ 2 đoạn của kỳ, cột năm = ngày đầu đoạn; không kỳ giữ câu cũ', () => {
  const ky = { tu: '2026-11-01', den: '2026-11-18', truocTu: '2026-10-01', truocDen: '2026-10-18' };
  const s = T.sqlTheoSp('2026-12-01', false, ky);
  assert.match(s, /CASE WHEN x\.ngay >= '2026-11-01'::date THEN '2026-11-01' ELSE '2026-10-01' END AS nam/);
  assert.match(s, /x\.thang IN \('2026-10', '2026-11'\) AND \(\(x\.ngay >= '2026-10-01'::date AND x\.ngay <= '2026-10-18'::date\)/);
  assert.doesNotMatch(s, /gia_tri/);
  assert.equal(T.sqlTheoSp('2026-12-01', true), T.sqlTheoSp('2026-12-01', true, null));
  assert.match(T.sqlTheoSp('2026-12-01', true), /x\.thang >= '2025-01' AND/);
  assert.match(T.sqlNgayKySp({ tu: '2026-01-01', den: '2026-02-03', truocTu: '2025-11-28', truocDen: '2025-12-31' }),
    /x\.thang IN \('2025-11', '2025-12', '2026-01', '2026-02'\)/);
});

test('theo-sp kỳ dài: chia mảnh ≤ 3 tháng, mỗi mảnh chỉ quét đoạn của nó', () => {
  const ky = { tu: '2026-01-01', den: '2026-11-17', truocTu: '2025-02-14', truocDen: '2025-12-31' };
  assert.deepEqual(T.chiaManhSp(ky), [
    ['2025-02-14', '2025-04-30'], ['2025-05-01', '2025-07-31'], ['2025-08-01', '2025-10-31'], ['2025-11-01', '2025-12-31'],
    ['2026-01-01', '2026-03-31'], ['2026-04-01', '2026-06-30'], ['2026-07-01', '2026-09-30'], ['2026-10-01', '2026-11-17'],
  ]);
  assert.deepEqual(T.chiaManhSp({ tu: '2026-11-01', den: '2026-11-18', truocTu: '2026-10-01', truocDen: '2026-10-18' }),
    [['2026-10-01', '2026-10-18'], ['2026-11-01', '2026-11-18']]);
  assert.deepEqual(T.chiaManhSp({ tu: '2024-01-01', den: '2024-02-29', truocTu: '2023-11-01', truocDen: '2023-12-31' }),
    [['2023-11-01', '2023-12-31'], ['2024-01-01', '2024-02-29']]); // năm nhuận
  const s = T.sqlTheoSp('2026-12-01', false, ky, ['2025-02-14', '2025-04-30']);
  assert.match(s, /x\.thang IN \('2025-02', '2025-03', '2025-04'\) AND x\.ngay >= '2025-02-14'::date AND x\.ngay <= '2025-04-30'::date AND/);
  assert.match(s, /CASE WHEN x\.ngay >= '2026-01-01'::date THEN '2026-01-01' ELSE '2025-02-14' END AS nam/);
});

test('theo-sp không kỳ: 1 câu cả 2025-01 → nay, chỉ lọc cột thang (không chia mảnh: chia làm tổng chờ lâu hơn trên DB thật)', async () => {
  const s = T.sqlTheoSp('2026-12-01', true);
  assert.match(s, /WHERE x\.thang >= '2025-01' AND \(x\.mvt IN/);
  // 2 tầng: g nhóm cột thô (không hàm chữ trên khoá), r tính khoá chuẩn hoá trên dòng g; lọc MvT giữ cả vế cũ (cùng nghĩa)
  assert.match(s, /WITH g AS \(/);
  assert.match(s, /OR upper\(btrim\(x\.mvt::text\)\) IN \('261','262','Z14','Z15'\)\)/);
  assert.match(s, /FROM g\s+GROUP BY 1, 2, 3, 4, 5, 6, 7, 8\)/);
  assert.match(s, /NULLIF\(ltrim\(btrim\(g\.ma::text\), '0'\), ''\) AS m/);
  assert.match(s, /MAX\(g\.ten\) AS ten, SUM\(g\.sl\)::float8 AS sl/);
  assert.match(s, /THEN x\.order_sx::text END AS o/);
  assert.match(s, /left\(x\.thang, 4\) AS nam/);
  const cau: string[] = [];
  const tho = await T.tinhThoSp('2026-12-01', false, async (sql: string) => { cau.push(sql); return { rows: [d({ sl: 1, toi: '2026-11-30' })] as unknown[] }; });
  // câu kiểm dấu bảng gộp (không trả khop = true => câu cũ) + đúng 1 câu tính
  assert.equal(cau.length, 2);
  assert.equal(cau[0], T.sqlKhopTieuHaoSp('2026-12-01'));
  assert.equal(tho.dong.length, 1);
  assert.equal(tho.toi, '2026-11-30');
});

test('mã 800 tính như mọi mã (02/12/2026 bỏ ẩn), Đá có mã thêm 800000000122', () => {
  const k = T.K_NHOM_SP;
  for (const n of ["r.n = '101' THEN 'go'", "r.n = '105' THEN 'kim_loai'", "r.n = '115' THEN 'phu_kien'", "r.n IN ('106','107','108') THEN 'vai_da_mouss'"]) {
    assert.ok(k.includes(n), n);
  }
  assert.doesNotMatch(k, /800%/);
  assert.match(k, /WHEN r\.d = 'M2' AND \(r\.m IN \('100000471763','800000000122'\)/);
  assert.match(T.MO_TA_NHOM_SP.da, /1 mã 800/);
});

test('ô cache chung của kỳ: không kỳ rỗng, có kỳ chỉ SO_O_CHUNG_KY ô', () => {
  assert.equal(T.oChungKy(''), '');
  const o = new Set<string>();
  for (let i = 1; i <= 28; i++) o.add(T.oChungKy(`|ky:2026-11-${String(i).padStart(2, '0')}|2026-11-30|2026-10-01|2026-10-31`));
  assert.ok(o.size <= T.SO_O_CHUNG_KY && [...o].every(x => /^\|o\d$/.test(x)));
});

// ---------------------------------------------------------------------------
// Bảng gộp xuat_tieu_hao_vt_sp (02/12/2026)
// ---------------------------------------------------------------------------
type LoiPg = Error & { code?: string };
const loiPg = (msg: string, code: string): LoiPg => Object.assign(new Error(msg), { code });
/** chay giả: khop = dấu khớp? ('loi' = chưa có bảng); loiGop = mã lỗi ném khi câu đọc bảng gộp chạy */
const chayGia = (cau: string[], khop: boolean | 'loi', o: { tl?: string[]; le?: string[]; loiGop?: string } = {}) =>
  async (sql: string) => {
    cau.push(sql);
    if (sql.startsWith('SELECT to_regclass(')) {
      if (khop === 'loi') throw loiPg('relation "xuat_tieu_hao_vt_sp" does not exist', '42P01');
      return { rows: [{ khop, tl: o.tl ?? [], le: o.le ?? [] }] as unknown[] };
    }
    if (o.loiGop && /\bxuat_tieu_hao_vt_sp\b/.test(sql)) throw loiPg('loi', o.loiGop);
    return { rows: [d({ sl: 1, toi: '2026-11-30' })] as unknown[] };
  };
const demGop = (ds: string[]) => ds.filter(t => !t.startsWith('SELECT to_regclass(') && /\bxuat_tieu_hao_vt_sp\b/.test(t)).length;
const demGoc = (ds: string[]) => ds.filter(t => /FROM xuat_tieu_hao_vt x\b/.test(t) && !/\bxuat_tieu_hao_vt_sp\b/.test(t)).length;

test('bảng gộp theo-sp: dấu khớp => đọc bảng gộp; dấu lệch / chưa có bảng / lỗi lớp 42 => câu cũ; hết giờ => ném, không chạy lại', async () => {
  const cu: string[] = [], gop: string[] = [], chuaCo: string[] = [], loi42: string[] = [];
  const kqCu = await T.tinhThoSp('2026-12-02', true, chayGia(cu, false));
  const kqGop = await T.tinhThoSp('2026-12-02', true, chayGia(gop, true));
  const kqChuaCo = await T.tinhThoSp('2026-12-02', true, chayGia(chuaCo, 'loi'));
  const kqLoi = await T.tinhThoSp('2026-12-02', true, chayGia(loi42, true, { loiGop: '42703' }));
  for (const k of [kqGop, kqChuaCo, kqLoi]) assert.deepEqual(k, kqCu);
  assert.deepEqual([demGop(cu), demGoc(cu)], [0, 1]);
  assert.deepEqual([demGop(gop), demGoc(gop)], [1, 0]);
  assert.deepEqual([demGop(chuaCo), demGoc(chuaCo)], [0, 1]);
  assert.deepEqual([demGop(loi42), demGoc(loi42)], [1, 1]);
  // Hết giờ (57014) / mất kết nối: ném luôn, KHÔNG chạy lại câu cũ (tránh 40 s + 40 s vượt trần Vercel 60 s)
  for (const code of ['57014', '08006']) {
    const het: string[] = [];
    await assert.rejects(T.tinhThoSp('2026-12-02', true, chayGia(het, true, { loiGop: code })), (e: LoiPg) => e.code === code);
    assert.equal(demGoc(het), 0);
  }
  assert.equal(T.laLoiBangGopSp(loiPg('x', '42P01')), false); // chưa gắn dấu câu bảng gộp => không tính
  // Kỳ: giữ đúng số mảnh cũ, mỗi mảnh 1 câu
  const ky = { tu: '2026-01-01', den: '2026-11-17', truocTu: '2025-02-14', truocDen: '2025-12-31' };
  const kyGop: string[] = [];
  await T.tinhThoSp('2026-12-02', false, chayGia(kyGop, true), ky);
  assert.equal(kyGop.length, 1 + T.chiaManhSp(ky).length);
  await assert.rejects(T.tinhThoSp("2026-12-02' OR 1=1", true, chayGia([], true)));
});

test('bảng gộp theo-sp: tháng đủ đọc bảng gộp; tháng lẻ của mảnh, tháng có ngày tương lai (tl) và tháng lệch (le, chỉ kỳ) đọc bảng gốc', () => {
  // Không kỳ: mọi tháng từ 2025 ở bảng gộp (le không ảnh hưởng), trừ tháng tl
  const s0 = T.sqlTheoSpGop('2026-12-02', true, { tl: [], le: ['2026-03'] });
  assert.match(s0, /FROM xuat_tieu_hao_vt_sp s WHERE s\.thang >= '2025-01'\n/);
  assert.doesNotMatch(s0, /FROM xuat_tieu_hao_vt x/);
  assert.match(s0, /left\(u\.thang, 4\) AS nam/);
  assert.ok(s0.includes(`WHERE ${T.LOC_SOM_GOP_SP}`));
  const s1 = T.sqlTheoSpGop('2026-12-02', true, { tl: ['2026-12'], le: [] });
  assert.match(s1, /s\.thang >= '2025-01' AND s\.thang NOT IN \('2026-12'\)/);
  assert.match(s1, /WHERE x\.thang IN \('2026-12'\) AND \(x\.mvt IN/);
  assert.match(s1, /MAX\(x\.ngay\) FILTER \(WHERE x\.ngay <= '2026-12-02'::date\) AS ngay_max/);
  // Cột ra y như câu cũ; không quyền giá: không đọc cột tiền nào
  const cot = (s: string) => s.slice(s.lastIndexOf('\n  SELECT ')); // câu SELECT ngoài cùng (cột ra + lọc nhóm)
  assert.equal(cot(s1), cot(T.sqlTheoSp('2026-12-02', true)));
  const s2 = T.sqlTheoSpGop('2026-12-02', false, { tl: ['2026-12'], le: [] });
  assert.equal(cot(s2), cot(T.sqlTheoSp('2026-12-02', false)));
  assert.doesNotMatch(s2, /gia_tri|s\.gt|r\.gt/);
  // Kỳ: mảnh [14/02, 30/04] => 02 lẻ (bảng gốc, đúng điều kiện ngày cũ), 03–04 đủ (bảng gộp); nhãn = ngày đầu đoạn
  const ky = { tu: '2026-01-01', den: '2026-11-17', truocTu: '2025-02-14', truocDen: '2025-12-31' };
  const s3 = T.sqlTheoSpGop('2026-12-02', true, { tl: [], le: [] }, ky, ['2025-02-14', '2025-04-30']);
  assert.match(s3, /FROM xuat_tieu_hao_vt_sp s WHERE s\.thang IN \('2025-03', '2025-04'\)/);
  assert.match(s3, /WHERE x\.thang IN \('2025-02'\) AND x\.ngay >= '2025-02-14'::date AND x\.ngay <= '2025-04-30'::date AND/);
  assert.match(s3, /'2025-02-14'::text AS nam/);
  // Kỳ: tháng lệch (le) và tháng tl trong mảnh đọc bảng gốc
  const s4 = T.sqlTheoSpGop('2026-12-02', true, { tl: ['2026-12'], le: ['2026-11'] }, ky, ['2026-10-01', '2026-11-17']);
  assert.match(s4, /s\.thang IN \('2026-10'\)/);
  assert.match(s4, /x\.thang IN \('2026-11'\) AND x\.ngay >= '2026-10-01'::date/);
  assert.match(s4, /'2026-01-01'::text AS nam/);
  const s4b = T.sqlTheoSpGop('2026-12-02', true, { tl: [], le: ['2026-02'] }, ky, ['2026-01-01', '2026-03-31']);
  assert.match(s4b, /s\.thang IN \('2026-01', '2026-03'\)/);
  assert.match(s4b, /x\.thang IN \('2026-02'\) AND x\.ngay >= '2026-01-01'::date AND x\.ngay <= '2026-03-31'::date/);
  // Mảnh toàn tháng đủ: không đụng bảng gốc
  const s5 = T.sqlTheoSpGop('2026-12-02', true, { tl: [], le: [] }, ky, ['2026-01-01', '2026-03-31']);
  assert.doesNotMatch(s5, /FROM xuat_tieu_hao_vt x/);
  assert.throws(() => T.sqlTheoSpGop('2026-12-02', true, { tl: [], le: [] }, ky));
  // Lọc sớm chỉ dùng cột khoá của r (d, m, n) và phủ mọi nhánh của K_NHOM_SP
  assert.match(T.K_NHOM_SP, /WHEN r\.d = 'M2'/);
  for (const n of ["'101'", "'105'", "'115'", "'106'", "'107'", "'108'"]) assert.ok(T.LOC_SOM_GOP_SP.includes(n) && T.K_NHOM_SP.includes(n), n);
  assert.ok(T.LOC_SOM_GOP_SP.includes(`'${T.MA_TAM_VAN[0]}'`) && T.LOC_SOM_GOP_SP.includes(`'${T.MA_TAM_VAN.at(-1)}'`));
  assert.doesNotMatch(T.LOC_SOM_GOP_SP, /ten/);
});

test('câu dựng bảng gộp xuat_tieu_hao_vt_sp: file .sql (và tool nạp khi đã chép) chép đúng hằng của route', () => {
  const gon = (x: string) => x.replace(/\s+/g, ' ').trim();
  const f = gon(readFileSync(new URL('../sql/2026-12-02_xuat_tieu_hao_vt_sp.sql', import.meta.url), 'utf-8'));
  assert.ok(f.includes(`${gon(T.SQL_GOP_TIEU_HAO_SP)};`), 'câu dựng trong file .sql khác vtTieuHaoSp.ts — chép lại');
  assert.ok(f.includes(`${gon(T.SQL_DAU_TIEU_HAO_SP)};`), 'câu ghi dấu trong file .sql khác vtTieuHaoSp.ts — chép lại');
  // Câu dựng = 2 tầng g / r của câu cũ với năm -> tháng: cùng khoá mã / nhóm / ĐVT / phân loại / order, cùng lọc MvT
  const r = gon(T.sqlTheoSp('2026-12-02', true)), g = gon(T.SQL_GOP_TIEU_HAO_SP);
  for (const k of ["NULLIF(ltrim(btrim(g.ma::text), '0'), '') AS m", "upper(btrim(g.dv)) AS d", "upper(btrim(g.mvt)) IN ('261','262') AS th",
    "COALESCE(btrim(x.hex) <> '', false) AS co_hex", "THEN x.order_sx::text END AS o", "COALESCE(NULLIF(btrim(g.pl), ''), '-') AS l",
    "(x.mvt IN ('261','262','Z14','Z15') OR upper(btrim(x.mvt::text)) IN ('261','262','Z14','Z15'))"]) {
    assert.ok(r.includes(k) && g.includes(k), k);
  }
  assert.ok(T.SQL_GOP_TIEU_HAO_SP.includes('x.thang = ANY($1::text[])'));
  assert.doesNotMatch(T.SQL_GOP_TIEU_HAO_SP, /%/); // tool Python (psycopg2) đổi $1 -> %s: câu không được có dấu %
  assert.equal(T.SQL_XOA_TIEU_HAO_SP, 'DELETE FROM xuat_tieu_hao_vt_sp WHERE thang = ANY($1::text[])');
  const tool = 'G:/Shared drives/PPD-Production Planning Department/003_PERSONAL/13_MR_TIEN/04_NAP_APP/nap-tieu-hao-vat-tu/nap_tieu_hao.py';
  if (existsSync(tool)) { // máy không có ổ Drive (CI) thì bỏ; tool chưa chép bảng gộp này thì bỏ
    const py = gon(readFileSync(tool, 'utf-8'));
    if (py.includes('xuat_tieu_hao_vt_sp')) {
      assert.ok(py.includes(g) && py.includes(gon(T.SQL_DAU_TIEU_HAO_SP)), 'nap_tieu_hao.py chép câu dựng khác vtTieuHaoSp.ts');
    }
  }
});
