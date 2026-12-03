// ============================================================================
// LOẠI GIA CÔNG (nhóm SAP 806) — 02/12/2026, người dùng: "gia công rất đặc biệt vì nó bao gồm nhiều loại vật tư trong đó"
// Nhóm 806 gom đủ thứ thuê ngoài làm: sấy gỗ, đá, khung, sản phẩm nguyên chiếc, tay nắm… => phân loại theo TÊN vật tư, rồi 1 luật
// theo NCC cho PR (Khung gỗ của xưởng chỉ làm kim loại => Khung sắt / inox — NCC_KIM_LOAI, 02/12/2026).
// - chuanTenGc: NFC -> bỏ dấu tiếng Việt bằng BẢNG ký tự (không dùng NFD / unaccent) -> viết hoa a–z -> gộp khoảng trắng.
//   Bản SQL (sqlChuanTenGc) dùng translate() với CÙNG bảng => 2 bản cho cùng chuỗi trên mọi locale / collation của DB.
// - Luật xét theo thứ tự LUAT_GC, luật đầu tiên khớp thắng (LOAI_GC chỉ là thứ tự HIỂN THỊ). Biểu thức chính quy chỉ dùng phần
//   chung của JS và Postgres ARE (lớp ký tự, nhóm, |, ^ $, ?) — không \b / \y, không lookahead (loại trừ viết bằng `bo`) — để
//   regex() của JS và ~ của Postgres cho cùng kết quả.
//   Test backend/test/loaiGiaCong.test.ts kiểm phần không cần DB; so khớp thật TS ↔ Postgres trên DB: backend/scripts/so_khop_loai_gc.mts
//   (chỉ đọc) — CHẠY LẠI mỗi khi đổi luật.
// - Đa số tên gia công mở đầu bằng DANH TỪ CHÍNH ("TAY NẮM … CỬA", "KHUNG SẮT … MINIBAR") => phần lớn luật neo ở ĐẦU tên
//   (sau tiền tố GC / GC_ / GIA CÔNG / CC&GC); chỉ vài luật (sấy, thermo, đá có mã ĐÁ ở giữa, composite) tìm ở mọi chỗ.
// - Khảo sát dữ liệu thật 02/12/2026 (vat_tu nhóm 806, không HỦY; tiền = thanh_tien_dc như trang Đặt – Mua): PR 2026 Khác < 1% tiền.
// ============================================================================

export interface LoaiGc {
  /** Khoá ngắn (ổn định, frontend dùng làm khoá màu / lọc) */
  k: string;
  /** Tên hiển thị */
  ten: string;
}
/** 1 luật phân loại: tên chuẩn hoá khớp `re` và KHÔNG khớp `bo` (nếu có) => loại `k`. Nhiều luật có thể cùng 1 loại. */
export interface LuatGc {
  k: string;
  re: string;
  /** Biểu thức loại trừ (thay lookahead) */
  bo?: string;
  /** Loại thay cho k khi NCC là xưởng chỉ làm kim loại (NCC_KIM_LOAI, luật theo NCC 02/12/2026); bỏ = không đổi theo NCC */
  kimLoai?: string;
}

/**
 * Tiền tố đầu tên (có thể lặp: "GCKL G.CÔNG_"): "GC", "GC_", "CG_" (gõ ngược), "GIA CÔNG", "G.CÔNG", "GCKL", "CC&GC",
 * "CUNG CẤP &GC", "CUNG CẤP&GIA CÔNG", "CC+GC"…
 */
const TT = '^(((CC|CUNG CAP) ?[&+]? ?(GC|GIA CONG)|GIA CONG|G[.] ?CONG|GCKL|GC|CG)[ _.:+-]*)*';
/** Như TT, thêm "NC" (nguyên chiếc) trước danh từ chính: "GC_NC KH.SẮT…", "GC_NC TAY NẮM…" (luật nguyên chiếc loại trừ 2 dạng này) */
const TTN = `${TT}(NC[ _.]+)?`;
/** Ranh giới từ (thay \b: Postgres không có \b, JS không có \y) */
const R = '([^A-Z0-9]|$)';
/** Có chữ kim loại đứng riêng */
const KIM = `(^|[^A-Z])(INOX|INBOX|SAT|THEP|DONG|NHOM|KIM LOAI|KLOAI)${R}`;

/** Loại gia công theo THỨ TỰ HIỂN THỊ (frontend đọc từ API, trường `loai`); loại cuối = 'khac' */
export const LOAI_GC: readonly LoaiGc[] = [
  { k: 'say', ten: 'Sấy gỗ' },
  { k: 'ccld', ten: 'CCLĐ (điện, đèn, kính)' },
  { k: 'da', ten: 'Đá' },
  { k: 'nc', ten: 'Sản phẩm nguyên chiếc' },
  { k: 'boc', ten: 'Bọc nệm / may / thêu' },
  { k: 'lancan', ten: 'Lan can' },
  { k: 'ksat', ten: 'Khung sắt / inox' },
  { k: 'kgo', ten: 'Khung / chi tiết gỗ' },
  { k: 'cua', ten: 'Cửa' },
  { k: 'hoanthien', ten: 'Sơn / mạ / cẩn / chạm (hoàn thiện)' },
  { k: 'kl', ten: 'Kim loại' },
  { k: 'cnc', ten: 'CNC / ván / vách / composite' },
  { k: 'khac', ten: 'Khác' },
];
export const KHOA_KHAC = 'khac';

/**
 * Luật theo THỨ TỰ ƯU TIÊN (tinh chỉnh trên dữ liệu thật 02/12/2026):
 * - SOLID (solid surface) và "CHẠY CNC ĐÁ" => Đá. ĐÈN / KÍNH / GƯƠNG ở đầu tên => CCLĐ.
 * - Nguyên chiếc bắt BÀN (= "BAN" sau bỏ dấu) => loại trừ "BẮN GỖ" (chi tiết gỗ), "BẢN LỀ" (kim loại), "NC KH.SẮT…" (khung sắt),
 *   "NC TAY NẮM…" (kim loại).
 * - "MÁY MỘC" / "GCMM" / "GC MM" = gia công máy mộc => Khung / chi tiết gỗ. TIỆN (C.TIỆN, CÂY / CHÂN / TRỤ TIỆN) KHÔNG kèm chữ kim
 *   loại => chi tiết gỗ (NCC Star Wood, Tân Mộc, Quang Vinh, Văn Sơn…); "NÚT GỖ" cũng vậy. TIỆN … INOX / ĐỒNG => Kim loại.
 * - COMPOSITE ở bất kỳ chỗ nào (cả "ĐÚC COMPOSITE", "CHÂN COMPOSITE") => CNC / ván / vách / composite, xét TRƯỚC kim loại.
 * - Cửa: chỉ khi tên MỞ ĐẦU bằng CỬA (TAY NẮM CỬA… là kim loại; KHUNG CỬA là khung gỗ).
 * - Khung kim loại tên không ghi chữ kim loại ("GC_KHUNG NIGHTSTAND / ROUND DINING…" của NCC Cơ khí Mỹ Anh, "K.VÁCH KÍNH INOX…")
 *   theo tên vào Khung gỗ => LUẬT THEO NCC (NCC_KIM_LOAI, sau luật tên): Khung gỗ của xưởng chỉ làm kim loại => Khung sắt / inox.
 */
export const LUAT_GC: readonly LuatGc[] = [
  { k: 'say', re: `(^|[^A-Z])(SAY|THERMO)${R}` },
  { k: 'ccld', re: `^CCLD|${TT}(KINH|GUONG|DEN)${R}` },
  {
    k: 'da',
    re: `${TT}(DA|SAN DA|MARMO|MARBLE|TERRAZZO|TRAVERTINE|GRANITE|THACH ANH|SOLID)${R}|(^|[^A-Z])(DA (MARBLE|TRAVERTINE|OTTOMAN|PESCO|CARRARA|MINT|LAURENT)|SAN DA|HOAN THIEN DA|CNC DA)${R}`,
  },
  {
    k: 'nc',
    re: `${TT}(NC|GCNC|NGUYEN CON|NGUYEN CHIEC|THANH PHAM|TPHT|MINIBAR|CABINET|CLOSET|TABLE|BEDSIDE|DINING|ARMCHAIR|LOUNGE|CHAIR|WORKING|DESK|BED|BENCH|SOFA|BAN|TU|GHE|GH[.]? ?BANH|GIUONG|DAU GIUONG|KE|VANITY|QUAY)${R}|^GCNC`,
    bo: `${TTN}BAN (GO|LE)${R}|${TT}NC[ _.]+(TAY NAM|T[.]? ?NAM|KH?[.]? ?(SAT|INOX))`,
  },
  { k: 'boc', re: `${TT}(CONG )?(BOC|NEM|THEU|IN THEU|MAY VO|MAY AO|MAY RAP|VAI|GOI|REM)${R}` },
  { k: 'lancan', re: `(^|[^A-Z])LAN CAN${R}` },
  {
    k: 'ksat',
    re: `^GCKL|${TTN}(HE |BO )?(K[.]? ?SAT|KH[.]? ?SAT|K[.]? ?INOX|KH[.]? ?INOX|KS[+])|${TTN}(HE |BO )?(KH[.]? ?S|KHUNG (VK|KL|KLOAI|KIM LOAI))${R}`
      + `|${TTN}(HE |BO )?(KHUNG|KH[.]?|K[.]|KGUONG)[^A-Z0-9]([^_]*[^A-Z])?(INOX|INBOX|SAT|THEP|NHOM|KIM LOAI|KLOAI)${R}`,
  },
  {
    k: 'kgo',
    kimLoai: 'ksat',
    re: `${TT}(HE )?(KHUNG|K[.]? ?(GO|G|VACH|CHAN|GIUONG|VAN|VE|GHE)|KH[.]? ?GO|KCHAN|KGIUONG|KGHE|KC|KH[.]?|K[.]|M[.]? ?MOC|MAY MOC|MOC|RAP MOC|LR KGHE|MM|GCMM|TLUNG|CAT BAO|BAN GO|NUT GO)${R}|^GCMM`,
  },
  // Tiện gỗ: TIỆN không kèm chữ kim loại. Xưởng chỉ làm kim loại tiện => chi tiết kim loại (Kim loại), không phải khung
  { k: 'kgo', kimLoai: 'kl', re: `${TT}(C[.]? ?|CAY |CHAN |TRU )?TIEN`, bo: KIM },
  { k: 'cua', re: `${TT}(CUA)${R}` },
  {
    k: 'hoanthien',
    re: `${TT}(SON|SON MAI|S[.] ?MAI|VECNI|XI MA|MA|CAN|CAN XA|KHAM|PHAP LAM|CAO GO|CHA NHAM|IN|IN UV|IN MUC|PHU|HOA VAN|HOA TIET|CHAM|CHAM HV|VE)${R}|^TAMTANSANG IN`,
  },
  { k: 'cnc', re: `(^|[^A-Z])COMPOSITE${R}` },
  {
    k: 'kl',
    re: `${TTN}(TAY NAM|T[.]? ?NAM|TIEN|NGUOI|DUC|CHAN|GOT|INOX|SAT|THEP|DONG|NHOM|THANH|TRU|B[.]? ?CHAN|BAO CHAN|DE|C[.]? ?BAN|KIENG|T[.]? ?TREO|T[.]? ?GIUONG|T[.]? ?DE|TAY|TUA|PHAN CHAN|NUT|VIEN|PAT|BAS|HA NGUOI|HAN NGUOI|HAN|HE TH[.]?|TAM (DE )?(SAT|INOX)|BAN LE|KHOEN|TH[.]? ?NAN|B[.]? ?GOT)${R}`
      + `|${TTN}(T[.]? ?TRI|TUONG|LA|TH[.]? ?TREO( AO)?|VACH) (INOX|SAT|THEP|DONG|NHOM)${R}`,
  },
  { k: 'cnc', re: `${TT}(CNC|MDF|VACH|N-VACH|V[.]? ?GIUONG|VDG|VAN|VENEER|PANEL|TAM|PLYWOOD|HDF)${R}` },
];

/**
 * LUẬT THEO NCC (người dùng chốt 02/12/2026 "thêm luật theo NCC"): dòng theo tên ra Khung gỗ ('kgo') mà NCC là xưởng CHỈ làm kim
 * loại => Khung sắt / inox ('ksat'); riêng nhánh TIỆN gỗ => Kim loại ('kl') (tiện ở xưởng kim loại là chi tiết kim loại, không
 * phải khung — "TIỆN TRANG TRÍ @15" của Tâm Phát Hưng, rà soát 02/12/2026). Mỗi luật ghi đích ở trường kimLoai. Chọn trên dữ liệu thật 02/12/2026 (PR 806 không HỦY): NCC tên có CƠ KHÍ / INOX / KIM LOẠI /
 * METAL / THÉP / SẮT + NCC có dòng 'kgo' mà mọi dòng khác đều là inox / sắt / mạ (xem từng dòng 'kgo' của họ):
 *   10001584 CƠ KHÍ MỸ ANH 105 dòng, cả 105 'kgo' ("GC_KHUNG NIGHTSTAND / ACCENT NIGHTSTAND / ROUND DINING", ~3,6 tỷ)
 *   10002919 KIM LOẠI T&L 4 'kgo' ("GC_CẮT BÀO KHUNG CABINET TA 05", 213 tr; dòng khác: thanh / vách / khung INOX)
 *   10000889 LỘC PHÁT 8 'kgo' ("K.VÁCH KÍNH INOX…", "KHUNG+PAT TREO_VÁCH TV"; 243 dòng khác khung / chân / gót inox, sắt)
 *   10000041 K.C.S 47 'kgo' ("K.VÁCH KÍNH INOX…", "K.G INOX…"; dòng khác tay nắm / khung inox, mạ PVD)
 *   10000731 TÂM PHÁT HƯNG 5 'kgo' ("CẮT BÀO KHUNG CABINET", "K.VÁCH KÍNH INOX", "TIỆN TRANG TRÍ @15"; dòng khác khung sắt, tay nắm inox)
 *   10003771 DỊCH VỤ LBN 3 'kgo' ("GC_KH.VÁCH KÍNH_…"; dòng khác khung vách kính inox, tay nắm inox)
 *   + NCC kim loại chưa có dòng 'kgo' (phòng khi có): 10003851 METAL ART, 10004003 BẢO TRÂM METAL FURNITURE, 10004574 CƠ KHÍ
 *     TOÀN CẦU, 10002899 LUX METAL, 10004049 THIÊN TÂN METAL.
 *   KHÔNG đưa vào (làm cả gỗ / thứ khác): NGUYỄN VĂN QUÝ 93 (tiện inox + chạm / tiện gỗ chân thang), LN LED (đèn), VINOX (nguyên chiếc).
 * Chỉ áp cho PR (vat_tu có NCC). Tồn / tiêu hao không có NCC => giữ luật theo tên (khung kim loại tên không ghi chữ kim loại vẫn ở Khung gỗ).
 */
export const NCC_KIM_LOAI: ReadonlyArray<readonly [string, string]> = [
  ['10001584', 'CƠ KHÍ MỸ ANH'], ['10002919', 'KIM LOẠI T&L'], ['10000889', 'LỘC PHÁT'], ['10000041', 'K.C.S'],
  ['10000731', 'TÂM PHÁT HƯNG'], ['10003771', 'DỊCH VỤ LBN'], ['10003851', 'METAL ART'], ['10004003', 'BẢO TRÂM METAL FURNITURE'],
  ['10004574', 'CƠ KHÍ TOÀN CẦU'], ['10002899', 'LUX METAL'], ['10004049', 'THIÊN TÂN METAL'],
];
const MA_NCC_KIM_LOAI = new Set(NCC_KIM_LOAI.map(x => x[0]));
/** Mã NCC từ ô "10001584 - CƠ KHÍ MỸ ANH" (phần trước ' - ' đầu tiên, bỏ dấu cách 2 đầu như btrim của Postgres) */
export const maNccGc = (ncc: string | null | undefined): string =>
  String(ncc ?? '').replace(/^ +| +$/g, '').split(' - ')[0].replace(/^ +| +$/g, '');
/** Bản SQL của maNccGc */
export const sqlMaNccGc = (bt: string): string => `btrim(split_part(btrim(COALESCE(${bt}::text, '')), ' - ', 1))`;
export const laNccKimLoai = (ncc: string | null | undefined): boolean => MA_NCC_KIM_LOAI.has(maNccGc(ncc));

// ---------------------------------------------------------------------------
// CHUẨN HOÁ TÊN
// ---------------------------------------------------------------------------
/** Bảng bỏ dấu: chữ thường + hoa có dấu -> chữ HOA không dấu; a–z -> A–Z (translate của Postgres không phụ thuộc locale) */
const NGUON = 'àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđ'
  + 'ÀÁẢÃẠĂẰẮẲẴẶÂẦẤẨẪẬÈÉẺẼẸÊỀẾỂỄỆÌÍỈĨỊÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢÙÚỦŨỤƯỪỨỬỮỰỲÝỶỸỴĐ'
  + 'abcdefghijklmnopqrstuvwxyz'
  + '\t\n\r\u00a0';
const DICH = 'AAAAAAAAAAAAAAAAAEEEEEEEEEEEIIIIIOOOOOOOOOOOOOOOOOUUUUUUUUUUUYYYYYD'
  + 'AAAAAAAAAAAAAAAAAEEEEEEEEEEEIIIIIOOOOOOOOOOOOOOOOOUUUUUUUUUUUYYYYYD'
  + 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
  + '    ';
const BANG = new Map([...NGUON].map((c, i) => [c, DICH[i]]));
if ([...NGUON].length !== [...DICH].length) throw new Error('loaiGiaCong: bảng bỏ dấu lệch độ dài');

/**
 * Tên chuẩn hoá để phân loại: NFC, bỏ dấu, viết hoa, tab / xuống dòng / NBSP -> dấu cách, gộp dấu cách, bỏ dấu cách 2 đầu.
 * Chỉ gộp / cắt DẤU CÁCH (không \s, không trim()): \s của JS và Postgres khác nhau ở các khoảng trắng Unicode lạ.
 */
export const chuanTenGc = (ten: string | null | undefined): string =>
  [...String(ten ?? '').normalize('NFC')].map(c => BANG.get(c) ?? c).join('').replace(/ +/g, ' ').replace(/^ | $/g, '');

/** Bản SQL của chuanTenGc (bt = biểu thức tên) */
export const sqlChuanTenGc = (bt: string): string =>
  `btrim(regexp_replace(translate(normalize(COALESCE(${bt}::text, ''), NFC), '${NGUON}', '${DICH}'), ' +', ' ', 'g'), ' ')`;

// ---------------------------------------------------------------------------
// PHÂN LOẠI
// ---------------------------------------------------------------------------
const RE_JS = LUAT_GC.map(l => ({ k: l.k, kimLoai: l.kimLoai, re: new RegExp(l.re), bo: l.bo === undefined ? null : new RegExp(l.bo) }));

/**
 * Khoá loại gia công của 1 dòng: luật tên (đầu tiên khớp; không khớp => 'khac'), rồi luật theo NCC (ncc = ô nha_cung_cap của PR;
 * bỏ / null = không xét NCC — tồn, tiêu hao)
 */
export const loaiGiaCong = (ten: string | null | undefined, ncc?: string | null): string => {
  const t = chuanTenGc(ten);
  for (const l of RE_JS) {
    if (!l.re.test(t) || l.bo?.test(t)) continue;
    return l.kimLoai !== undefined && laNccKimLoai(ncc) ? l.kimLoai : l.k;
  }
  return KHOA_KHAC;
};

/**
 * Bản SQL của loaiGiaCong trên tên ĐÃ chuẩn hoá (btChuan = cột sqlChuanTenGc tính sẵn 1 lần: CASE nhắc nó ở mọi nhánh).
 * btNcc = biểu thức ô nha_cung_cap (có => luật theo NCC ở nhánh có kimLoai: Khung gỗ => ksat, tiện gỗ => kl; bỏ => chỉ luật tên).
 */
export const sqlLoaiTuChuan = (btChuan: string, btNcc?: string): string => {
  const laKl = btNcc === undefined ? null : `${sqlMaNccGc(btNcc)} IN (${NCC_KIM_LOAI.map(x => `'${x[0]}'`).join(', ')})`;
  const ra = (l: LuatGc) => (laKl && l.kimLoai !== undefined ? `(CASE WHEN ${laKl} THEN '${l.kimLoai}' ELSE '${l.k}' END)` : `'${l.k}'`);
  const nhanh = LUAT_GC.map(l => `WHEN ${btChuan} ~ '${l.re}'${l.bo === undefined ? '' : ` AND ${btChuan} !~ '${l.bo}'`} THEN ${ra(l)}`);
  return `(CASE ${nhanh.join(' ')} ELSE '${KHOA_KHAC}' END)`;
};
/** Bản SQL của loaiGiaCong (btTen = biểu thức tên GỐC). Mỗi nhánh CASE chuẩn hoá lại tên: câu nhiều dòng nên dùng sqlLoaiTuChuan */
export const sqlLoaiGiaCong = (btTen: string, btNcc?: string): string => sqlLoaiTuChuan(sqlChuanTenGc(btTen), btNcc);

// ---------------------------------------------------------------------------
// MÃ CÔNG TRÌNH
// ---------------------------------------------------------------------------
/**
 * Mã CT dạng CTyy-nnn (cũng nhận 2 chữ cái bất kỳ như ctGiu của Tồn kho: PO26-001…) của 1 dòng gia công: trackingno (đúng dạng XXyy-nnn ở đầu, bỏ khoảng trắng) nếu có, không thì ĐUÔI tên ("…_CT24-067").
 * Không tìm thấy => null.
 */
export const tachMaCt = (trackingno: string | null | undefined, ten: string | null | undefined): string | null => {
  const tk = chuanTenGc(trackingno);
  const a = /^([A-Z]{2}\d{2}-\d{3})/.exec(tk);
  if (a) return a[1];
  const t = chuanTenGc(ten);
  const m = /([A-Z]{2}\d{2}-\d{3})[^A-Z0-9]*$/.exec(t);
  return m ? m[1] : null;
};
/** Bản SQL của tachMaCt trên trackingno / tên ĐÃ chuẩn hoá (sqlChuanTenGc) */
export const sqlTachMaCtTuChuan = (btTkChuan: string, btTenChuan: string): string =>
  `COALESCE(substring(${btTkChuan} from '^([A-Z]{2}[0-9]{2}-[0-9]{3})'), substring(${btTenChuan} from '([A-Z]{2}[0-9]{2}-[0-9]{3})[^A-Z0-9]*$'))`;
/** Bản SQL của tachMaCt (btTk = trackingno, btTen = tên gốc) */
export const sqlTachMaCt = (btTk: string, btTen: string): string => sqlTachMaCtTuChuan(sqlChuanTenGc(btTk), sqlChuanTenGc(btTen));

// ---------------------------------------------------------------------------
// THUỘC TÍNH ĐƠN GIÁ (sấy gỗ: loại gỗ + quy cách dày F25…F60)
// ---------------------------------------------------------------------------
/** Loại gỗ trong tên sấy: TEAK, ASH, OAK, WALNUT…; null = không rõ */
export const LOAI_GO = ['TEAK', 'ASH', 'OAK', 'WALNUT', 'BEECH', 'MAPLE', 'CHERRY', 'SOI', 'XOAN', 'TAU', 'CAO SU', 'THONG'] as const;
export const loaiGoSay = (ten: string | null | undefined): string | null => {
  const t = chuanTenGc(ten);
  for (const g of LOAI_GO) if (new RegExp(`(^|[^A-Z])${g}${R}`).test(t)) return g;
  return null;
};
/** Quy cách dày F25 / F32 / F50… ('F25'); null = không ghi */
export const quyCachSay = (ten: string | null | undefined): string | null => {
  const m = /(^|[^A-Z0-9])F ?(\d{2,3})([^0-9]|$)/.exec(chuanTenGc(ten));
  return m ? `F${m[2]}` : null;
};
