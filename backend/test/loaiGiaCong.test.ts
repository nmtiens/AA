import { test } from 'node:test';
import assert from 'node:assert/strict';
const G = await import('../src/server/loaiGiaCong.js');

// Tên thật lấy từ vat_tu / ton_kho_vt / xuat_tieu_hao_vt nhóm 806 (02/12/2026) => loại mong đợi.
// Bản SQL (sqlLoaiGiaCong / sqlChuanTenGc / sqlTachMaCt) đã so khớp với bản TS trên DB thật: 21.169 tên khác nhau (mọi tên PR +
// tên 806 ở tồn / tiêu hao + chuỗi khó NFD / NBSP / tab / chữ thường), lệch 0 (02/12/2026). Test dưới đây giữ phần không cần DB;
// đổi luật thì chạy lại so khớp thật: npx tsx scripts/so_khop_loai_gc.mts (chỉ đọc).
const MAU: Array<[string, string]> = [
  ['GC SẤY GỖ TEAK LÀO TƯƠI- AB-F45', 'say'],
  ['GIA CÔNG SẤY THERMO GỖ ASH F25', 'say'],
  ['CCLD KÍNH THỦY XÁM 5MM', 'ccld'],
  ['CCLD_VẢI_LK-JBNA122 OFF WHITE_KHỔ 3M', 'ccld'],
  ['KÍNH THỦY GỈA CỔ_5X892X892_ARG_182069', 'ccld'],
  ['ĐÁ WHITE CARARA_VANITY B2_BW04_CT23-018', 'da'],
  ['CC&GC ĐÁ OTTOMAN_TỦ BẾP_100855_CT24-067', 'da'],
  ['CUNG CẤP &GC SÀN ĐÁ GHÉP_1497_CT25-070', 'da'],
  ['GC SOLID PC842_VANITY_02216_CT25-060', 'da'],
  ['MARMO GLASS VANITY TOP_ASH WHITE_CT25-02', 'da'],
  ['G.CÔNG_ĐÁ VOLAKAS_RAP_762X457X13', 'da'],
  ['GC_NC BÀN ĐẦU GIƯỜNG 1_3BR_CT25-075', 'nc'],
  ['MINIBAR_MK-31_1120X600X2000_CT26-124', 'nc'],
  ['GIA CÔNG ĐẦU GIƯỜNG HÀNG TRẮNG_CT25-075', 'nc'],
  ['GC_TABLE_F-05_1000X1000X680_CT26-061', 'nc'],
  ['GC CÔNG THÊU VẢI ARMCHAIR_BR_CT26-018', 'boc'],
  ['GC IN THÊU LOGO VẢI BF-15 M.CHE_CT25-001', 'boc'],
  ['GC_HỆ KHUNG THANH LAN CAN', 'lancan'],
  ['KHUNG SẮT VANITY BỒN ĐƠN_BATH_CT24-083', 'ksat'],
  ['K.SẮT KỆ TỦ LAVABO_1800X450_CT25-043', 'ksat'],
  ['KH.SẮT VANITY/TỦ BÀN 1616X339_CT25-060', 'ksat'],
  ['KHUNG GIƯƠNG INOX OVAN 5X50_CT24-066', 'ksat'],
  ['KHUNG KLOẠI VANITY 1386X568X868_CT24-067', 'ksat'],
  ['GCKL G.CÔNG_K.CHÂN NS ACORN_13X279X279 W', 'ksat'],
  ['KHUNG GỖ TTRÍ_300X300_CT24-067', 'kgo'],
  ['GC KH. GHẾ SOFA_TWIN+EXECUTIVE_CT24-067', 'kgo'],
  ['GIA CÔNG MÁY MỘC SOFA_1BR_CT24-066', 'kgo'],
  ['KHUNG GƯƠNG GỖ KT 700X700X89_CT25-061', 'kgo'],
  ['GC_CỬA D4D_290X2415X965_CT24-066', 'cua'],
  ['GC_CẨN XÀ CỪ CỬA 2C_CT25-036', 'hoanthien'],
  ['GC_MẠ PVD GÓT GHẾ V_STUDY CHAIR_CT24-067', 'hoanthien'],
  ['GC_ SƠN MÀI+CẨN TRỨNG_TỦ TL_T1_CT26-056', 'hoanthien'],
  ['TAY NẮM SẮT CỬA TRƯỢT_CT24-035', 'kl'],
  ['T.NẮM CỬA TỦ INOX 2MM DÀI 457MM_CT24-066', 'kl'],
  ['GÓT CHÂN INOX GHẾ SOFA_CT24-067', 'kl'],
  ['GC_TIỆN CHÂN VANITY 60X60X840_CT25-061', 'kgo'],
  ['GC C.TIỆN BÀN DG_450X550_KING', 'kgo'],
  ['GC_TIỆNTRỤ CBÀNBÀN SOFA_900X650', 'kgo'],
  ['NÚT GỖ_KHUNG-VÁCH_17XØ50', 'kgo'],
  ['GC_BẮN GỖ+NGUỘI+NHÁM VÁCH ĐG_CT24-066', 'kgo'],
  ['TIỆN HỆ TAY NẮM CỬA INOX', 'kl'],
  ['TAY NẮM ĐỒNG TIỆN @30 ĐẶC', 'kl'],
  ['BẢN LỀ INOX ĐẶC @16X200_BÀN TĐ_CT26-055', 'kl'],
  ['GC_NC TAY NẮM INOX TIỆN @30 ĐẶC', 'kl'],
  ['GC_NC KH.SẮT+KH.INOX VANITY-WC_CT24-066', 'ksat'],
  ['GC_NC BÀN SOFA_800X800_ST-L2', 'nc'],
  ['TƯỜNG INOX_1293X2400MM', 'kl'],
  ['TH.TREO ÁO INOX', 'kl'],
  ['ĐÚC COMPOSITE_SOFA-NGOÀI NHÀ', 'cnc'],
  ['GC_CHÂN COMPOSITE ĐÈN SÀN-P.NGỦ', 'cnc'],
  ['ĐÈN TTRI_SB-12_CT26-027', 'ccld'],
  ['GC_ĐÈN TƯỜNG HOA QUỲNH_PK+PN', 'ccld'],
  ['GC CHẠY CNC ĐÁ CREAM MOCA_00003_CT25-079', 'da'],
  ['CUNG CẤP&GIA CÔNG ĐÁ BAZAN_GREY_CT24-056', 'da'],
  ['GC_KHẢM XÀ CỪ BÀN TRÀ', 'hoanthien'],
  ['GC_S.MÀI C.TRỨNG-VÁCH', 'hoanthien'],
  ['GC_VẼ CÁNH TỦ CONSOLE', 'hoanthien'],
  ['CG_CHÂN LOUNGE ARMCHAIR_CH04_T3_CT26-041', 'kl'],
  // KH + chữ kim loại dính trong từ khác không phải khung sắt
  ['KHAY GỖ SATIN', 'khac'],
  ['G.CÔNG_KIỀNG CHÂN 3DD ACO_13X289X407 WSI', 'kl'],
  ['TẤM ĐẾ INOX+TSĐM BÀN ĂN', 'kl'],
  ['GC_MDF IN TEXTURE_SF07_235X500_CT23-042', 'cnc'],
  ['GC_CNC VÁCH VENEER 12*850*1640_CT25-070', 'cnc'],
  ['GC_VÁCH ĐẦU GIƯỜNG 2508_CT24-067', 'cnc'],
  ['MẶT NGỒI CONG_LVL_SAVIS', 'khac'],
  ['', 'khac'],
];

test('phân loại theo tên: mẫu thật', () => {
  for (const [ten, k] of MAU) assert.equal(G.loaiGiaCong(ten), k, ten);
  assert.equal(G.loaiGiaCong(null), 'khac');
});

test('thứ tự luật: luật trước thắng (đá trước nguyên chiếc, khung sắt trước khung gỗ, kim loại không bắt "TAY NẮM … CỬA")', () => {
  assert.equal(G.loaiGiaCong('ĐÁ MINT GREEN_MINIBAR_9614'), 'da');
  assert.equal(G.loaiGiaCong('KHUNG SẮT+SƠN TỦ MINIBAR_CT24-035'), 'ksat');
  assert.equal(G.loaiGiaCong('TAY NẮM INOX CỬA TỦ'), 'kl');
  assert.equal(G.loaiGiaCong('GC SẤY GỖ ASH_KHUNG'), 'say');
  const k = G.LOAI_GC.map(l => l.k);
  assert.equal(new Set(k).size, k.length);
  assert.equal(k[k.length - 1], G.KHOA_KHAC);
  // Mọi luật trỏ tới 1 loại có trong danh sách hiển thị (trừ 'khac' — loại mặc định, không có luật)
  for (const l of G.LUAT_GC) assert.ok(k.includes(l.k) && l.k !== G.KHOA_KHAC, l.k);
});

test('chuẩn hoá tên: dấu, NFD, chữ thường, khoảng trắng lạ', () => {
  assert.equal(G.chuanTenGc('gc sấy  gỗ'), 'GC SAY GO');
  assert.equal(G.chuanTenGc('Đá marble'.normalize('NFD')), 'DA MARBLE');
  assert.equal(G.chuanTenGc(' KHUNG SẮT\t_X \n'), 'KHUNG SAT _X');
  assert.equal(G.chuanTenGc('Ỹ ỵ đĐ'), 'Y Y DD');
  assert.equal(G.chuanTenGc(null), '');
  // Ký tự ngoài bảng giữ nguyên (không viết hoa kiểu Unicode: Postgres translate không làm)
  assert.equal(G.chuanTenGc('ß µ'), 'ß µ');
});

test('bản SQL: cùng luật, cùng thứ tự; biểu thức chính quy chỉ dùng phần chung JS / Postgres', () => {
  const sql = G.sqlLoaiTuChuan('x.ten');
  let tu = 0;
  assert.match(sql, new RegExp(`ELSE '${G.KHOA_KHAC}' END\\)$`));
  for (const l of G.LUAT_GC) {
    // Không \ (\b \y \d…), không (?…) (lookaround / nhóm không bắt), không nháy đơn (nằm trong chuỗi SQL)
    for (const re of [l.re, l.bo ?? '']) {
      assert.doesNotMatch(re, /\\|\(\?|'/, l.k);
      assert.doesNotThrow(() => new RegExp(re));
    }
    const i = sql.indexOf(`~ '${l.re}'${l.bo === undefined ? '' : ` AND x.ten !~ '${l.bo}'`} THEN '${l.k}'`, tu);
    assert.ok(i > tu, `thiếu / sai thứ tự luật ${l.k}`);
    tu = i;
  }
  assert.match(G.sqlChuanTenGc('x.ten'), /^btrim\(regexp_replace\(translate\(normalize\(COALESCE\(x\.ten::text, ''\), NFC\), '[^']+', '[^']+'\), ' \+', ' ', 'g'\), ' '\)$/);
  assert.equal(G.sqlLoaiTuChuan('c'), G.sqlLoaiGiaCong('c').split(G.sqlChuanTenGc('c')).join('c'));
});

test('mã công trình: trackingno trước, không thì đuôi tên', () => {
  assert.equal(G.tachMaCt('CT24-067', 'GC_X_CT25-001'), 'CT24-067');
  assert.equal(G.tachMaCt(' ct24-067 (BATH)', null), 'CT24-067');
  assert.equal(G.tachMaCt(null, 'KHUNG SẮT VANITY_BATH_CT24-083'), 'CT24-083');
  assert.equal(G.tachMaCt('', 'ĐÁ X_PO26-001 '), 'PO26-001');
  assert.equal(G.tachMaCt('DÙNG CHUNG', 'GC SẤY GỖ TEAK'), null);
  // mã CT ở giữa tên (không ở đuôi) không nhận
  assert.equal(G.tachMaCt(null, 'CT24-067 KHUNG_A1'), null);
  assert.match(G.sqlTachMaCt('v.trackingno', 'v.ten'), /^COALESCE\(substring\(/);
});

test('thuộc tính sấy gỗ: loại gỗ + quy cách dày', () => {
  assert.equal(G.loaiGoSay('GC SẤY GỖ TEAK LÀO TƯƠI- AB-F45'), 'TEAK');
  assert.equal(G.quyCachSay('GC SẤY GỖ TEAK LÀO TƯƠI- AB-F45'), 'F45');
  assert.equal(G.loaiGoSay('GIA CÔNG SẤY THERMO GỖ ASH F25'), 'ASH');
  assert.equal(G.quyCachSay('GIA CÔNG SẤY THERMO GỖ ASH F25'), 'F25');
  assert.equal(G.quyCachSay('GC SẤY GỖ TEAK LÀO TƯƠI_AC_F55'), 'F55');
  assert.equal(G.loaiGoSay('GC SẤY GỖ TRÒN'), null);
  assert.equal(G.quyCachSay('GC SẤY GỖ ASH TRÒN'), null);
});

test('luật theo NCC (02/12/2026): Khung gỗ của xưởng chỉ làm kim loại => Khung sắt / inox, tiện => Kim loại; loại khác, NCC khác giữ nguyên', () => {
  assert.equal(G.loaiGiaCong('GC_KHUNG NIGHTSTAND_500X550_CT24-067'), 'kgo');
  assert.equal(G.loaiGiaCong('GC_KHUNG NIGHTSTAND_500X550_CT24-067', '10001584 - CƠ KHÍ MỸ ANH'), 'ksat');
  assert.equal(G.loaiGiaCong('GC_KH.ROUND DINING/STUDY TABLE_CT24-067', ' 10001584 - CƠ KHÍ MỸ ANH '), 'ksat');
  assert.equal(G.loaiGiaCong('K.VÁCH KÍNH INOX 200X2485_CT25-027', '10000041 - K.C.S'), 'ksat');
  // NCC gỗ, NCC trống / không truyền (tồn, tiêu hao) => theo tên
  assert.equal(G.loaiGiaCong('GC_KHUNG NIGHTSTAND_500X550_CT24-067', '10001131 - STAR WOOD VINA'), 'kgo');
  assert.equal(G.loaiGiaCong('GC_KHUNG NIGHTSTAND_500X550_CT24-067', null), 'kgo');
  assert.equal(G.loaiGiaCong('GC_KHUNG NIGHTSTAND_500X550_CT24-067', ''), 'kgo');
  // Chỉ đổi Khung gỗ: loại khác của NCC kim loại giữ nguyên
  assert.equal(G.loaiGiaCong('GC_MẠ PVD GÓT GHẾ V_STUDY CHAIR_CT24-067', '10000041 - K.C.S'), 'hoanthien');
  assert.equal(G.loaiGiaCong('TAY NẮM INOX 2MM TỦ BẾP', '10000041 - K.C.S'), 'kl');
  // Nhánh TIỆN gỗ của xưởng kim loại => Kim loại (không phải khung); xưởng khác vẫn tiện gỗ (Khung gỗ)
  assert.equal(G.loaiGiaCong('TIỆN TRANG TRÍ @15_VÁCH ĐẦU G_CT26-055', '10000731 - TÂM PHÁT HƯNG'), 'kl');
  assert.equal(G.loaiGiaCong('TIỆN TRANG TRÍ @15_VÁCH ĐẦU G_CT26-055', '10001131 - STAR WOOD VINA'), 'kgo');
  assert.equal(G.loaiGiaCong('TIỆN TRANG TRÍ @15_VÁCH ĐẦU G_CT26-055'), 'kgo');
  // Mã NCC = phần trước ' - ' đầu tiên (như split_part của Postgres)
  assert.equal(G.maNccGc(' 10001584 - CƠ KHÍ MỸ ANH'), '10001584');
  assert.equal(G.maNccGc('10001584- X'), '10001584- X');
  assert.equal(G.maNccGc(null), '');
  assert.ok(G.laNccKimLoai('10001584'));
  assert.equal(new Set(G.NCC_KIM_LOAI.map(x => x[0])).size, G.NCC_KIM_LOAI.length);
  // Bản SQL: có NCC => nhánh Khung gỗ thành CASE theo mã NCC; không NCC => như cũ
  const co = G.sqlLoaiTuChuan('c', 'v.ncc');
  assert.match(co, /THEN \(CASE WHEN btrim\(split_part\(btrim\(COALESCE\(v\.ncc::text, ''\)\), ' - ', 1\)\) IN \('10001584'/);
  assert.doesNotMatch(G.sqlLoaiTuChuan('c'), /10001584/);
  assert.equal(co.split("THEN 'ksat' ELSE 'kgo' END)").length - 1, 1);
  assert.equal(co.split("THEN 'kl' ELSE 'kgo' END)").length - 1, 1);
  assert.deepEqual(G.LUAT_GC.filter(l => l.kimLoai !== undefined).map(l => [l.k, l.kimLoai]), [['kgo', 'ksat'], ['kgo', 'kl']]);
});
