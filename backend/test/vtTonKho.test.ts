import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
process.env.JWT_SECRET ||= 'test-secret';
const T = await import('../src/routes/vtTonKho.js');

test('mốc 3 kỳ: tuần, cuối tháng trước, đầu năm', () => {
  const n = ['2026-02-26', '2026-10-22', '2026-10-29', '2026-11-12', '2026-11-19'];
  assert.deepEqual(T.mocKy(n), { tuan: '2026-11-12', thang: '2026-10-29', nam: '2026-02-26' });
  assert.equal(T.mocKy(['2026-12-24', '2026-12-31', '2027-01-07']).nam, '2026-12-31');
  assert.deepEqual(T.mocKy(['2026-11-19']), { tuan: '2026-11-19', thang: '2026-11-19', nam: '2026-11-19' });
});
test('tuần thiếu chốt', () => {
  assert.deepEqual(T.chotThieu(['2026-04-16', '2026-04-23', '2026-05-14', '2026-05-22']), ['2026-04-30', '2026-05-07']);
});
test('công trình giữ + dùng chung', () => {
  assert.deepEqual(T.ctGiu('ct26-041', 'X'), { k: 'CT26-041', nhieu: [] });
  assert.equal(T.ctGiu('CT26-041, CT26-042', null).k, 'NHIỀU MÃ');
  assert.equal(T.ctGiu(null, 'Dùng chung (GỖ)').k, 'DÙNG CHUNG');
  assert.equal(T.ctGiu(null, null).k, 'KHÔNG MÃ');
  assert.equal(T.laDungChung('DÙNG CHUNG'.normalize('NFD')), true);
  assert.equal(T.laDungChung('DÙNG CHUNG + CT1'), false);
});
test('không quyền giá: nhóm bị giấu không suy ra được từ tổng kho', () => {
  assert.deepEqual([...T.nhomDuocXem(new Map([['a', 9], ['b', 1], ['c', 7]]))], ['a']); // giấu 1 mã => giấu thêm nhóm 7 mã
  assert.deepEqual([...T.nhomDuocXem(new Map([['a', 9], ['b', 3], ['c', 4]]))], ['a']);
  assert.deepEqual([...T.nhomDuocXem(new Map([['a', 9], ['c', 5]]))].sort(), ['a', 'c']);
});
test('loại biến động', () => {
  const cap: Array<[number | null, number | null]> = [[null, 1], [1, 2], [2, 1], [1, null], [1, 1], [null, null]];
  assert.deepEqual(cap.map(([a, b]) => T.loaiBienDong(a, b)), [1, 2, 3, 4, 0, 0]);
});

test('tuổi nhập 5 bậc', () => {
  const c = '2026-11-26';
  assert.deepEqual(['2026-10-01', '2026-07-01', '2026-01-10', '2025-03-01', '2024-09-30', null].map(n => T.tuoiNhap(n, c)), [0, 1, 2, 3, 4, 4]);
});

const rNay = [
  { ma: '1', ten: 'A', dvt: 'M', kho: 'KVT Gỗ', sl: 10, gt: 777, x: false, nhap: '2026-11-01', ma_ct: 'CT26-001', ten_ct: 'Nhà A' },
  { ma: '2', ten: 'B', dvt: 'M', kho: 'KVT Đá', sl: 5, gt: 888, x: true, nhap: null, ma_ct: null, ten_ct: 'DÙNG CHUNG' },
];
const ls = (ma: string, o: object) => ({ ma, nhom: '101', n: 3, deu: false, ten: 'x', dvt: 'M', sl0: null, gt0: null, sl1: null, gt1: null, sl2: null, gt2: null, sl3: 0, sl12: 0, gt3: 0, ...o });
const rLs = [ls('1', { sl3: 3, sl12: 9, gt3: 555, sl0: 9, gt0: 700 }), ls('2', { deu: true, sl0: 5, gt0: 888 }), ls('3', { sl2: 4, gt2: 444 }), ls('4', { sl12: 1 }),
  ls('5', { nhom: '402' })];
const rPr = [{ ma: '2', cho: 333, moi: 222, dong: 2, chua: 1, mua: true }];
const goc = () => ({
  ...T.ghepGoc({ chot: '2026-11-19', soChot: 3 }, rNay, rLs, rPr), chot: '2026-11-19', ngay: ['2026-02-26', '2026-11-12', '2026-11-19'],
  moc: { tuan: '2026-11-12', thang: '2026-10-29', nam: '2026-02-26' }, prTu: '2026-08-01', muaTu: null,
  thTuongLai: 0, khongCo: [], coTieuHao: true, nhomCua: new Map<string, string>(), tonNgay: { 101: [1, 2, 1665] }, demNgay: { 101: [1, 1, 2] },
});
test('02/12/2026 tính đủ như file: mã đầu 800, nhóm 806, dải 4xx vào số như mọi mã (không còn anDi)', () => {
  const nay = [...rNay,
    { ma: '8001', ten: 'mã 800', dvt: 'M', kho: 'KVT Đá', sl: 1, gt: 999, x: false, nhap: null, ma_ct: null, ten_ct: null },
    { ma: '6', ten: 'dao', dvt: 'C', kho: 'KVT CCDC', sl: 2, gt: 111, x: false, nhap: null, ma_ct: null, ten_ct: null },
    { ma: '7', ten: 'gia công', dvt: 'C', kho: 'KVT Gia công ngoài', sl: 3, gt: 222, x: false, nhap: null, ma_ct: null, ten_ct: null }];
  const g0 = T.ghepGoc({ chot: '2026-11-19', soChot: 3 }, nay, [...rLs, ls('8001', { nhom: '901' }), ls('6', { nhom: '402' }), ls('7', { nhom: '806' })], rPr);
  assert.equal('anDi' in g0, false);
  assert.deepEqual(g0.ma.filter(m => m.bac).map(m => m.ma).sort(), ['1', '2', '6', '7', '8001']);
  const q = T.dungTongQuan({ ...goc(), ...g0 }, true);
  assert.equal('anDi' in q, false);
  assert.equal(q.kho.reduce((a, k) => a + (k[2] ?? 0), 0), 777 + 888 + 999 + 111 + 222);
  assert.deepEqual(q.h.filter(h => h[0] !== '101'), [['901', 'B1', 999, 1, 0], ['402', 'B1', 111, 1, 0], ['806', 'B1', 222, 1, 0]]);
});
test('ghép bộ gốc + tổng quan + danh sách mã', () => {
  const g = goc();
  assert.equal(g.ma.length, 3);
  const q = T.dungTongQuan(g, true);
  assert.deepEqual(q.h, [['101', 'B4', 777, 1, 555], ['101', 'B1', 888, 1, 0]]);
  assert.deepEqual(q.ht, [['101', 'B4', 0, 777, 1], ['101', 'B1', 4, 888, 1]]);
  assert.deepEqual(q.kho, [['KVT Đá', 1, 888], ['KVT Gỗ', 1, 777]]);
  // 30/11/2026: bỏ số gộp của thác nước + thẻ hàng chết (giao diện tính từ tonNgay / danh sách mã)
  assert.equal(['tn', 'prCham', 'th3E'].some(k => k in q), false);
  assert.equal(q.cy.kd[0][2], 1);
  assert.equal(q.cy.chung[0][3], 888);
  const m = T.dungDsMa(g, true);
  assert.deepEqual(m.dong.map(d => d[0]), ['2', '1', '3']);
  assert.deepEqual(m.kho, ['KVT Gỗ', 'KVT Đá']);
  assert.deepEqual(m.dong.map(d => d[23]), [1, 0, -1]);
  assert.deepEqual(m.dong.map(d => d[7]), [4, 0, 1]);
  assert.deepEqual(m.ctTen, { 'CT26-001': 'Nhà A' });
});
test('không quyền giá: không một số tiền nào lọt ra', () => {
  const g = goc();
  const s = JSON.stringify([T.dungTongQuan(g, false), T.dungDsMa(g, false)]);
  for (const t of ['777', '888', '555', '444', '333', '222', '700', '1665']) assert.ok(!s.includes(t), t);
  assert.deepEqual(T.dungTongQuan(g, false).kho.map(k => k[2]), [null, null]); // kho ít mã
  assert.deepEqual(T.dungTongQuan(g, false).tonNgay, {}); // nhóm ít mã
  assert.deepEqual(T.dungDsMa(g, false).dong.map(d => d[0]), ['1', '2', '3']);
  const d = { ten: '', nhom: '-', dvt: '', sl: 1, slTruoc: 1, loai: 3 as const, ct: '' };
  const b = T.boGiaBienDong({ ngay: 'a', truoc: 'b', dong: [{ ...d, ma: '2', gt: 5, gtTruoc: 6 }, { ...d, ma: '1', gt: 1, gtTruoc: 2 }] });
  assert.deepEqual(b.dong.map(x => [x.ma, x.gt, x.gtTruoc]), [['1', null, null], ['2', null, null]]);
});
test('không quyền giá: luật giấu nhóm xét riêng từng lần chốt (nhóm nay đủ mã, lần chốt cũ chỉ 1 mã)', () => {
  const ngay = ['2026-07-02', '2026-11-19'];
  // 804 lần chốt cũ chỉ 1 mã (92,6 tr), nay 9 mã: lần cũ phải giấu, và tổng kho trừ nhóm được xem không ra 92,6
  const g = { ngay, tonNgay: { 804: [92.6, 500], 105: [300, 400], 118: [60, 70] }, demNgay: { 804: [1, 9], 105: [9, 9], 118: [6, 6] } };
  const q = T.tonTheoChot(g, false);
  assert.deepEqual(q.tonNgay, { 804: [null, 500], 105: [300, 400], 118: [null, 70] }); // giấu 1 mã => giấu thêm nhóm 6 mã
  assert.deepEqual(q.tonTong, [452.6, 970]); // phần giấu lần cũ 7 mã: tổng thật được, không tách được 804
  assert.ok(!JSON.stringify(q).includes('92.6'));
  // Phần giấu cả ngày chưa đủ 5 mã: tổng chỉ cộng các ô được trả
  const it = T.tonTheoChot({ ngay, tonNgay: { 804: [92.6, 500], 105: [300, 400] }, demNgay: { 804: [1, 9], 105: [9, 9] } }, false);
  assert.deepEqual(it.tonTong, [392.6, 900]); // 804 + 105 lần cũ cùng bị giấu (10 mã) => tổng thật
  const it2 = T.tonTheoChot({ ngay, tonNgay: { 804: [92.6, 500] }, demNgay: { 804: [3, 9] } }, false);
  assert.deepEqual(it2, { tonTong: [0, 500], tonNgay: { 804: [null, 500] } });
  // Nhóm nay 0 mã (đã hết) vẫn xét; có quyền giá trả đủ
  assert.deepEqual(T.tonTheoChot({ ngay, tonNgay: { 105: [300, 0], 118: [60, 70] }, demNgay: { 105: [9, 0], 118: [6, 6] } }, false).tonNgay, { 105: [300, null], 118: [60, 70] });
  assert.deepEqual(T.tonTheoChot(g, true).tonTong, [452.6, 970]);
});
test('không quyền giá: kho bị giấu xuống cuối theo tên, không theo giá trị', () => {
  const g = goc();
  assert.deepEqual(T.dungTongQuan(g, true).kho.map(k => k[0]), ['KVT Đá', 'KVT Gỗ']);
  assert.deepEqual(T.dungTongQuan(g, false).kho.map(k => k[0]), ['KVT Gỗ', 'KVT Đá']);
  const x = g.ma.find(m => m.ma === '1')!;
  const them = (kho: string, gt: number) => Array.from({ length: 6 }, (_, i) => ({ ...x, ma: `${kho}${i}`, kho, gt }));
  const g2 = { ...g, ma: [...g.ma, ...them('KVT A', 1), ...them('KVT B', 2)] };
  // Gỗ + Đá (2 mã) giấu => giấu thêm A; chỉ B được xem
  assert.deepEqual(T.dungTongQuan(g2, false).kho.map(k => [k[0], k[2]]), [['KVT B', 12], ['KVT A', null], ['KVT Gỗ', null], ['KVT Đá', null]]);
  // Kho C: 1 mã có tiền + 5 mã giá 0 => vẫn là kho 1 mã, giấu (không thì lộ giá trị mã đó)
  const g3 = { ...g, ma: [...g2.ma, ...them('KVT C', 0), { ...x, ma: 'C9', kho: 'KVT C', gt: 4321 }] };
  assert.equal(T.dungTongQuan(g3, false).kho.find(k => k[0] === 'KVT C')?.[2], null);
  assert.ok(!JSON.stringify(T.dungTongQuan(g3, false)).includes('4321'));
});
test('trống mã CT chỉ tính KHÔNG MÃ; danh sách mã giữ PR mở + tuổi cho khối "vẫn đang mua thêm"', () => {
  const g = goc();
  // Mã 2 ghi "DÙNG CHUNG": hợp lệ, không phải trống mã CT
  assert.deepEqual(T.dungTongQuan(g, true).cy.trongCT, []);
  const m = T.dungDsMa(g, true).dong.find(d => d[0] === '2')!;
  assert.deepEqual([m[7], m[15], m[16], m[17]], [4, 333, 222, 2]); // tuổi trước SAP, chờ về, chờ về từ mốc PR, số dòng PR mở
  const k = T.dungDsMa(g, false).dong.find(d => d[0] === '2')!;
  assert.deepEqual([k[15], k[16], k[17]], [null, null, 2]); // không quyền giá: chỉ số dòng
});

test('tồn nhóm × lần chốt từ dòng câu tồn nhóm', () => {
  const ngay = ['2026-11-12', '2026-11-19'];
  const r = T.tonNhomTheoChot(ngay, [
    { d: '2026-11-12', n: '101', gt: 12.345, m: 2 }, { d: '2026-11-19', n: '101', gt: 0.04, m: 0 }, { d: '2026-11-19', n: '105', gt: 7, m: 1 }]);
  assert.deepEqual(r, { tonNgay: { 101: [12.345, 0.04], 105: [0, 7] }, demNgay: { 101: [2, 0], 105: [0, 1] } });
  // Tổng tồn cộng THÔ rồi mới làm tròn (02/12/2026): 0,04 + 0,04 + 0,04 = 0,1 — cộng ô đã làm tròn ra 0; ô nhóm vẫn làm tròn 0,1
  const tron = T.tonTheoChot({ ngay: ['2026-11-26'], tonNgay: { 101: [0.04], 105: [0.04], 107: [0.04] }, demNgay: { 101: [9], 105: [9], 107: [9] } }, true);
  assert.deepEqual(tron, { tonTong: [0.1], tonNgay: { 101: [0], 105: [0], 107: [0] } });
  assert.deepEqual(T.tonTheoChot({ ngay: ['2026-11-26'], tonNgay: { 101: [0.04], 105: [0.04], 107: [0.04] }, demNgay: { 101: [9], 105: [9], 107: [9] } }, false).tonTong, [0.1]);
  assert.deepEqual(T.tonNhomTheoChot(ngay, []), { tonNgay: {}, demNgay: {} });
});
/** Bộ chạy giả của docGoc; khop = kết quả câu kiểm dấu bảng gộp ton_kho_vt_ma, loiGop = câu đọc bảng gộp ném lỗi */
const loiPg = (msg: string, code: string) => Object.assign(new Error(msg), { code });
const chayGia = (cau: string[], khop: boolean | 'loi' = false, loiGop: false | string = false) => async (t: string, p?: unknown[]) => {
  cau.push(t);
  if (t === T.SQL_KHOP_TON_KHO_MA) { if (khop === 'loi') throw new Error('mất kết nối'); return { rows: [{ khop }] }; }
  if (loiGop && t.includes('ton_kho_vt_ma')) throw loiPg('relation "ton_kho_vt_ma" does not exist', loiGop);
  if (t.includes('ban_vt_ton')) return { rows: rNay };
  if (t.includes('co_gt')) { assert.deepEqual(p, []); return { rows: [{ d: '2026-11-19', n: '101', gt: 1665, m: 2 }] }; }
  if (t.includes('sl0')) return { rows: rLs };
  if (t.includes('MATERIALIZED')) return { rows: rPr };
  return { rows: [{ d: '2026-02-26', x: 1, tl: 4 }, { d: '2026-11-12', x: 0, tl: 4 }, { d: '2026-11-19', x: 1, tl: 4 }] };
};
test('đọc bộ gốc: 5 câu, câu tồn nhóm + PR chạy cùng câu lần chốt, không gửi lại danh sách mã', async () => {
  const cau: string[] = [];
  const chay0 = chayGia([]);
  const chay = async (t: string, p?: unknown[]) => {
    if (t === T.SQL_KHOP_TON_KHO_MA) return chay0(t, p); // câu kiểm dấu bảng gộp (dấu lệch => đường cũ), không tính vào 5 câu
    cau.push(t);
    if (t.includes('ban_vt_ton')) return { rows: rNay };
    if (t.includes('co_gt')) { assert.deepEqual(p, []); return { rows: [{ d: '2026-11-19', n: '101', gt: 1665, m: 2 }] }; }
    if (t.includes('sl0')) return { rows: rLs };
    if (t.includes('MATERIALIZED')) return { rows: rPr };
    return { rows: [{ d: '2026-02-26', x: 1, tl: 4 }, { d: '2026-11-12', x: 0, tl: 4 }, { d: '2026-11-19', x: 1, tl: 4 }] };
  };
  const g = (await T.docGoc('2026-12-01', { coTieuHao: true, coGop: true }, chay))!;
  assert.equal(cau.length, 5); // trước: 6 (câu tồn nhóm gửi lại ~6 nghìn mã chạy sau cùng + câu tiêu hao tương lai)
  assert.ok(!cau.some(t => t.includes('unnest')));
  assert.ok(cau.some(t => t.includes("thang >= '2026-12' AND ngay > '2026-12-01'::date"))); // số dòng tiêu hao tương lai gộp vào câu lần chốt
  assert.deepEqual([g.chot, g.thTuongLai, g.khongCo, g.moc.tuan], ['2026-11-19', 4, ['2026-11-12'], '2026-11-12']);
  assert.deepEqual([g.tonNgay, g.demNgay], [{ 101: [0, 0, 1665] }, { 101: [0, 0, 2] }]);
  assert.equal(g.nhomCua.get('5'), '402');
  assert.equal(await T.docGoc('2026-12-01', { coTieuHao: false, coGop: false }, async () => ({ rows: [] })), null);
  await assert.rejects(T.docGoc("2026-12-01' OR 1=1", { coTieuHao: true, coGop: true }, chay));
});

test('bảng gộp ton_kho_vt_ma: dấu khớp => 3 câu tồn đọc bảng gộp, kết quả như đường cũ; dấu lệch / lỗi => câu cũ', async () => {
  const o = { coTieuHao: true, coGop: true };
  const cuCau: string[] = [], gopCau: string[] = [], loiCau: string[] = [], kiemLoi: string[] = [];
  const cu = await T.docGoc('2026-12-01', o, chayGia(cuCau, false));
  const gop = await T.docGoc('2026-12-01', o, chayGia(gopCau, true));
  const loi = await T.docGoc('2026-12-01', o, chayGia(loiCau, true, '42P01'));
  const kl = await T.docGoc('2026-12-01', o, chayGia(kiemLoi, 'loi'));
  for (const g of [gop, loi, kl]) assert.deepEqual(g, cu);
  const docGop = (ds: string[]) => ds.filter(t => t !== T.SQL_KHOP_TON_KHO_MA && /\bton_kho_vt_ma\b/.test(t)).length;
  // Dấu lệch: không câu nào đọc bảng gộp; đường cũ giữ đúng văn bản (gộp ton_kho_vt trong câu)
  assert.equal(docGop(cuCau), 0);
  assert.ok(cuCau.some(t => t.includes('SUM(COALESCE(t.so_luong, 0)) AS sl') && t.includes('FROM ton_kho_vt t')));
  // Dấu khớp: câu lần chốt + tồn nhóm + mã đọc bảng gộp, câu dòng lần chốt mới nhất vẫn đọc ton_kho_vt
  assert.equal(docGop(gopCau), 3);
  assert.ok(!gopCau.some(t => t.includes('GROUP BY 1, 2') && t.includes('FROM ton_kho_vt t ')));
  assert.ok(gopCau.some(t => t.includes('ban_vt_ton') && t.includes('FROM ton_kho_vt t')));
  // Lỗi khi đọc bảng gộp => chạy lại bằng câu cũ
  assert.ok(docGop(loiCau) >= 1 && loiCau.some(t => t.includes('FROM ton_kho_vt t WHERE t."date" = ANY')));
  assert.equal(docGop(kiemLoi), 0);
  // Hết giờ (57014) / lỗi không phải lỗi bảng gộp: ném luôn, KHÔNG chạy lại câu cũ (tránh 40 s + 40 s vượt trần Vercel 60 s)
  for (const code of ['57014', '08006']) {
    const hetGio: string[] = [];
    await assert.rejects(T.docGoc('2026-12-01', o, chayGia(hetGio, true, code)), (e: { code?: string }) => e.code === code);
    assert.ok(!hetGio.some(t => t.includes('FROM ton_kho_vt t WHERE t."date" = ANY')));
  }
  // Lỗi câu không đọc bảng gộp (vd câu PR hết giờ) cũng không quay về đường cũ
  const prCau: string[] = [];
  const chayPr = chayGia(prCau, true);
  await assert.rejects(T.docGoc('2026-12-01', o, async (t: string, p?: unknown[]) => {
    if (t.includes('MATERIALIZED')) { prCau.push(t); throw loiPg('canceling statement due to statement timeout', '57014'); }
    return chayPr(t, p);
  }));
  assert.ok(!prCau.some(t => t.includes('FROM ton_kho_vt t WHERE t."date" = ANY')));
  assert.equal(T.laLoiBangGop(loiPg('x', '42P01')), false); // chưa gắn dấu câu bảng gộp => không tính
});

test('câu dựng bảng gộp ton_kho_vt_ma: file .sql (và tool nạp nếu thấy) chép đúng hằng của route', () => {
  const gon = (x: string) => x.replace(/\s+/g, ' ').trim();
  const f = gon(readFileSync(new URL('../sql/2026-12-01_ton_kho_vt_ma.sql', import.meta.url), 'utf-8'));
  assert.ok(f.includes(`${gon(T.SQL_GOP_TON_KHO_MA)};`), 'câu dựng trong file .sql khác vtTonKho.ts — chép lại');
  assert.ok(f.includes(`${gon(T.SQL_DAU_TON_KHO_MA)};`), 'câu ghi dấu trong file .sql khác vtTonKho.ts — chép lại');
  // Câu dựng phải khớp bước t0 của câu cũ: cùng khoá mã, cùng SUM numeric, cùng điều kiện chậm luân chuyển
  assert.ok(T.SQL_GOP_TON_KHO_MA.includes("NULLIF(ltrim(btrim(t.ma_vat_tu::text), '0'), '')"));
  assert.ok(T.SQL_GOP_TON_KHO_MA.includes("UPPER(TRIM(t.cham_luan_chuyen_tren_3_thang)) = 'X'"));
  const goc = 'G:/Shared drives/PPD-Production Planning Department/003_PERSONAL/13_MR_TIEN/04_NAP_APP/';
  for (const tool of ['nap-ton-kho-vat-tu/ton_kho_vt.py', 'nap-csv-chay-tay/ton_kho_vt.py']) {
    if (!existsSync(goc + tool)) continue; // máy không có ổ Drive (CI)
    const py = gon(readFileSync(goc + tool, 'utf-8'));
    assert.ok(py.includes(gon(T.SQL_GOP_TON_KHO_MA)) && py.includes(gon(T.SQL_DAU_TON_KHO_MA)), `${tool} chép câu dựng khác vtTonKho.ts`);
  }
});
