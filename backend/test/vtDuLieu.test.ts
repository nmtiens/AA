import { test } from 'node:test';
import assert from 'node:assert/strict';
process.env.JWT_SECRET ||= 'test-secret';
const D = await import('../src/routes/vtDuLieu.js');
const V = await import('../src/routes/vatTu.js');

test('ô tìm: số dài so đúng, số ngắn và chữ tìm chữ', () => {
  assert.deepEqual(D.tachTim('1400015652\n4200003015.0; 000100000004506, kính 10'), { so: ['100000004506', '1400015652', '4200003015'], chu: ['10', 'kính'] });
  assert.equal(D.tachTim('x '.repeat(900)), null);
});

test('bộ lọc: chỉ ẩn mặc định dòng HỦY (02/12/2026 bỏ ẩn 806 / 4xx / 800), bật lại bằng hien hoặc trạng thái', () => {
  const p0: unknown[] = ['d'], w0 = D.dieuKien(D.docLocDong({}, true), p0);
  assert.equal(w0, "WHERE b.tt <> 'huy'");
  assert.equal(p0.length, 1);
  assert.deepEqual(D.HIEN, ['huy']);
  assert.equal(D.dieuKien(D.docLocDong({ hien: 'huy' }, true), ['d']), '');
  assert.ok(!D.dieuKien(D.docLocDong({ tt: 'huy' }, true), ['d']).includes("<> 'huy'"));
  // khoá cũ (giao diện cũ còn mở): nhận rồi bỏ qua, cùng khoá cache với không gửi
  assert.deepEqual(D.docLocDong({ hien: '806,4xx,800,401' }, true), D.docLocDong({}, true));
  assert.deepEqual(D.docLocNen({ hien: '806,4xx,800,huy' }).hien, ['huy']);
  // chọn nhóm 806 / 402 / 499: chỉ lọc đúng nhóm, không còn điều kiện ẩn nào khác
  for (const nhom of ['806', '402', '499']) {
    const p: unknown[] = ['d'], w = D.dieuKien(D.docLocDong({ nhom }, true), p);
    assert.equal(w, "WHERE b.ma_nhom = ANY($2::text[]) AND b.tt <> 'huy'", nhom);
    assert.deepEqual(p.slice(1), [[nhom]]);
  }
  // (bỏ phần nguồn sqlNguon: nguồn quy đổi sấy gỗ dm³ có '806' của chính nó, không phải điều kiện ẩn)
  const tb = D.SQL_TOAN_BANG().replace(V.sqlNguon('$1::date'), '');
  assert.notEqual(tb, D.SQL_TOAN_BANG());
  for (const x of ["'806'", '4[0-9]', "'800%'"]) assert.ok(!tb.includes(x), x);
  // khoá mục 2 gửi sang
  for (const q of [{ tt: 'ccld' }, { tt: 'khac' }, { tt: 'dongKhongPo' }, { tt: 'veDu' }, { loi: 'thieuGia' }, { tt: 'dangVe', loi: 'thieuGia' }, { loi: 'khongNgayVe' }, { tt: 'tre', loi: 'thieuMa' }, { tt: 'choNhuCau' }]) {
    assert.doesNotThrow(() => D.docLocDong(q, true), JSON.stringify(q));
  }
  // 02/12/2026: giaCong tách khỏi khac; nhận trạng thái gốc (tamDung từ mục 2); dongThieu5 bỏ dòng thiếu < 5%
  assert.deepEqual(D.docLocDong({ tt: 'khac' }, true).tt, ['tamDung']);
  assert.deepEqual(D.docLocDong({ tt: 'giaCong' }, true).tt, ['giaCong']);
  assert.deepEqual(D.docLocDong({ tt: 'tamDung' }, true).tt, ['tamDung']);
  assert.deepEqual(D.docLocDong({ tt: 'dungHen' }, true).tt, ['dungHen', 'motPhan']);
  assert.deepEqual(D.docLocDong({ tt: 'motPhan' }, true).tt, ['motPhan']);
  assert.throws(() => D.docLocDong({ tt: 'la' }, true));
  const l5 = D.docLocDong({ tt: 'dongThieu5' }, true);
  assert.deepEqual([l5.tt, l5.thieuLon], [['dongThieu'], true]);
  assert.ok(D.dieuKien(l5, ['d']).includes(`NOT COALESCE(${D.CO_DONG_THIEU.thieuNho.sql}, false)`));
  assert.equal(D.docLocDong({ tt: 'dongThieu5,dongThieu' }, true).thieuLon, undefined); // có cả khoá đủ => lấy hết
  assert.equal(D.docLocDong({ tt: 'dongThieu' }, true).thieuLon, undefined);
  assert.ok(!D.dieuKien(D.docLocDong({ tt: 'dongThieu' }, true), ['d']).includes('NOT COALESCE'));
});

test('ngày PR + bậc tuổi', () => {
  const p: unknown[] = ['d'], w = D.dieuKien(D.docLocDong({ tu: '2026-01-01', den: '2026-03-31', bac: '2', hien: 'huy' }, true), p);
  assert.ok(w.includes('b.ngay_pr >= $2::date') && w.includes('b.ngay_pr <= $3::date') && w.includes(`${D.SQL_BAC} = ANY($4::int[])`));
  assert.deepEqual(p.slice(1), ['2026-01-01', '2026-03-31', [2]]);
  for (const q of [{ tu: '2026-13-01' }, { tu: '2026-02-01', den: '2026-01-01' }, { bac: '5' }, { bac: '1.5' }, { bac: '1,x' }]) assert.throws(() => D.docLocDong(q, true));
  // nhiều bậc: sắp xếp + bỏ trùng (khoá cache không phụ thuộc thứ tự chọn)
  assert.deepEqual(D.docLocDong({ bac: '4,2,4' }, true).bac, [2, 4]);
  assert.deepEqual(D.docLocDong({}, true).bac, []);
  assert.equal(D.docLocNen({ den: '2026-03-31' }).tu, null);
});

test('cờ lỗi: bỏ thieuPo / qua14 / qua180, thiếu mã tách 499 / 117, nhận vượt > 5%', () => {
  assert.deepEqual(Object.keys(D.LOI).sort(), ['betong117', 'khongMa', 'khongNgayVe', 'nhanVuot', 'poTrong', 'sayDm3', 'thieuGia', 'thieuMa', 'thieuTracking']);
  // về đủ không ghi ngày về (mục Đặt – Mua gửi loi=khongNgayVe): không cần kèm tt, không lộ giá
  assert.equal(D.LOI.khongNgayVe.sql, "b.tt = 'du' AND b.ngay_thuc_te_ve IS NULL");
  const pk: unknown[] = ['d'], wk = D.dieuKien(D.docLocDong({ loi: 'khongNgayVe' }, false), pk);
  assert.ok(wk.includes("(b.tt = 'du' AND b.ngay_thuc_te_ve IS NULL)"));
  assert.ok(D.COT.co.sql.includes('THEN 16384 ELSE 0'));
  assert.ok(D.LOI.thieuMa.sql.includes("NOT IN ('499','117')") && D.LOI.khongMa.sql.includes("IN ('499','117')"));
  assert.ok(D.LOI.nhanVuot.sql.includes('* 1.05'));
  assert.ok(D.LOI.poTrong.sql.includes("'dungHen'") && D.LOI.thieuGia.sql.includes('so_po IS NOT NULL'));
  // cờ phụ đóng thiếu: < 5% (làm tròn) / chưa nhận gì
  assert.ok(D.CO_DONG_THIEU.thieuNho.sql.includes('* 0.95') && D.CO_DONG_THIEU.chuaNhan.sql.includes("'dongThieu'"));
  const bits = [...Object.values(D.LOI), ...Object.values(D.CO_DONG_THIEU)].map(x => x.bit);
  assert.equal(new Set(bits).size, bits.length);
});

test('bộ lọc: trạng thái gom, ĐVT trống, chữ có ký tự đặc biệt, tham số sai', () => {
  assert.deepEqual(D.docLocDong({ tt: 'tre,nhuCau' }, true).tt, ['theoNhuCau', 'tre']);
  const p: unknown[] = ['d'], w = D.dieuKien(D.docLocDong({ dvt: '', q: 'đá(1' }, true), p);
  assert.ok(w.includes('COALESCE(btrim(b.dvt)'));
  assert.deepEqual(p.slice(1), ['[Đđ][Áá]\\(1', ['']]);
  for (const q of [{ tt: 'x' }, { tt: 'toString' }, { loi: 'x' }, { loi: 'thieuMa,x' }, { hien: '999' }, { nhom: "1'" }, { dvt: 'X'.repeat(21) }, { dvt: [1] }]) {
    assert.throws(() => D.docLocDong(q, true), JSON.stringify(q));
  }
});

test('chọn nhiều: ĐVT / lỗi / bậc thành danh sách đã sắp xếp, SQL có tham số', () => {
  // ĐVT: nhiều giá trị (phẩy hoặc lặp tham số), '~' = không ghi ĐVT; không gửi = không lọc
  assert.equal(D.docLocDong({}, true).dvt, null);
  assert.deepEqual(D.docLocDong({ dvt: 'M2, M,~' }, true).dvt, ['', 'M', 'M2']);
  assert.deepEqual(D.docLocDong({ dvt: ['KG', 'M'] }, true).dvt, ['KG', 'M']);
  assert.deepEqual(D.docLocDong({ dvt: 'M' }, true).dvt, ['M']);
  const p: unknown[] = ['d'], w = D.dieuKien(D.docLocDong({ dvt: 'M,KG', loi: 'thieuMa,nhanVuot', bac: '3,4' }, true), p);
  assert.ok(w.includes("COALESCE(btrim(b.dvt), '') = ANY($2::text[])"));
  assert.ok(w.includes(`((${D.LOI.nhanVuot.sql}) OR (${D.LOI.thieuMa.sql}))`));
  assert.ok(w.includes(`${D.SQL_BAC} = ANY($3::int[])`));
  assert.deepEqual(p.slice(1), [['KG', 'M'], [3, 4]]);
  // 1 lỗi như URL cũ
  assert.deepEqual(D.docLocDong({ loi: 'thieuGia' }, true).loi, ['thieuGia']);
  // thứ tự khác => cùng bộ lọc (cùng khoá cache)
  assert.deepEqual(D.docLocDong({ loi: 'nhanVuot,thieuMa', dvt: 'M,KG' }, true), D.docLocDong({ loi: 'thieuMa,nhanVuot', dvt: 'KG,M' }, true));
  assert.throws(() => D.docLocDong({ loi: 'thieuMa,betong117' }, false));
});

test('không quyền giá: không lọc / xếp theo giá, cắt cột tiền + NCC + cờ bê tông, không sửa bản gốc', () => {
  assert.throws(() => D.docLocDong({ loi: 'betong117' }, false));
  // Cờ sấy dm³ (chia SL, không lộ giá): người không có quyền giá vẫn lọc / thấy được
  assert.deepEqual(D.docLocDong({ loi: 'sayDm3' }, false).loi, ['sayDm3']);
  assert.equal(D.LOI.sayDm3.sql, 'b.he_so_sl <> 1');
  assert.doesNotMatch(D.LOI.betong117.sql, /he_so_sl/);
  for (const sap of ['donGia', 'thanhTien', 'tienCon', 'ncc', 'co', 'id']) assert.throws(() => D.docThamSoDong({ sap }, false));
  // mặc định: có giá xếp theo tiền còn lại, không có giá theo số ngày trễ (rồi tuổi PR)
  assert.equal(D.docThamSoDong({}, false).sap, 'tre');
  assert.equal(D.docThamSoDong({}, true).sap, 'tienCon');
  assert.ok(D.COT.tienCon.gia && D.COT.tienCon.sql.includes('GREATEST(COALESCE(b.so_luong_con_lai, 0), 0)'));
  const p: unknown[] = ['d'];
  assert.ok(D.sqlDong(D.docLocDong({}, false), D.docThamSoDong({}, false), p).includes("THEN $1::date - b.ngay_pr END DESC NULLS LAST"));
  const goc = { tong: 1, soMa: 1, cot: ['ma', 'ncc', 'donGia', 'thanhTien', 'co', 'loi'], dong: [['1', 'X', 2, 3, 41, 41]] };
  assert.deepEqual(D.boGiaDong(goc), { tong: 1, soMa: 1, cot: ['ma', 'co', 'loi'], dong: [['1', 33, 33]] });
  assert.throws(() => D.docThamSoDong({ sap: 'loi' }, true));
  assert.equal(goc.dong[0].length, 6);
  const k = { nhom: ['1'], dvt: [''], tt: ['du'], dong: [[0, 0, 0, 9, -1, 1, 2, 3, 4, 5, 6, 7]], top10: 12 };
  assert.deepEqual(D.boTienKhoi(k).dong, [[0, 0, 0, 1, -1, 1, 2, 3, 4]]);
  assert.equal(D.boTienKhoi(k).top10, null);
  assert.equal(k.dong[0][3], 9);
  // bit sấy 32768 giữ lại, bit bê tông 8 bỏ
  assert.deepEqual(D.boGiaDong({ tong: 1, soMa: 1, cot: ['co'], dong: [[32768 + 8 + 1]] }).dong, [[32769]]);
  assert.equal(D.boTienKhoi({ ...k, dong: [[0, 0, 0, 32768 + 8, -1, 1, 2, 3, 4, 5, 6, 7]] }).dong[0][3], 32768);
});

test('tham số trang: giới hạn, cột lạ', () => {
  for (const q of [{ co: '5001' }, { trang: '0' }, { cot: 'id;drop' }, { sap: '1' }, { sap: 'constructor' }]) assert.throws(() => D.docThamSoDong(q, true));
  const p: unknown[] = ['d'];
  const s = D.sqlDong(D.docLocDong({ ma: '7' }, true), D.docThamSoDong({ cot: 'ma,ten', co: '50', trang: '3', chieu: 'tang' }, true), p);
  assert.deepEqual(p, ['d', ['7'], 50, 100]);
  assert.ok(s.includes('ASC NULLS LAST') && s.includes('LIMIT $3 OFFSET $4'));
});

test('tốc độ (01/12/2026): điều kiện theo tt / lỗi / bậc chạy SAU rào OFFSET 0, điều kiện rẻ đẩy xuống lúc quét', () => {
  const p: unknown[] = ['d'];
  const { truoc, sau } = D.dieuKienTach(D.docLocDong({ nhom: '117', tt: 'tre', loi: 'thieuMa', bac: '2', dvt: 'M' }, true), p);
  assert.ok(truoc.every(x => !/b\.tt\b|b\.han\b/.test(x)), 'phần trước không dùng tt / han');
  assert.ok(sau.some(x => x.includes("<> 'huy'")) && sau.some(x => x.includes('b.tt = ANY')) && sau.some(x => x.includes(D.SQL_BAC)));
  // sqlKhoi / sqlDong / toàn bảng đều tính tt 1 lần sau rào
  const p2: unknown[] = ['d'];
  for (const s of [D.sqlKhoi(D.docLocNen({}), p2), D.sqlDong(D.docLocDong({}, true), D.docThamSoDong({}, true), ['d']), D.SQL_TOAN_BANG()]) {
    assert.ok(s.includes('OFFSET 0)'), s.slice(0, 80));
  }
  // dieuKien gộp = đủ 2 phần
  const p3: unknown[] = ['d'];
  assert.equal(D.dieuKien(D.docLocDong({ tt: 'tre' }, true), p3).split(' AND ').length >= 2, true);
});
