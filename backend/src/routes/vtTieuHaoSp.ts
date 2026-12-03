import { timedQuery } from '../db.js';
import { createCache, cachedByVersions } from '../server/cache.js';
import { LoiThamSo, chayVt, dangKyVt, docKyApi, khoaKy, sqlKhoaMa, sqlMaNhom, type KyApi, type PhienBanVt } from '../server/vatTuChung.js';
import { BANG_TIEU_HAO, KHOA_TRONG, chayTungDot, type Chay } from './vatTu.js';

// ============================================================================
// VẬT TƯ · VIEW 3 — Tiêu hao · "Dùng cho sản phẩm nào" (30/11/2026, theo file mẫu da-theo-nhom-san-pham-thuc-xuat.xlsx)
//   GET /api/vat-tu/v3/theo-sp?nhom=da|van|go|kim_loai|phu_kien|vai_da_mouss&nam=2025|2026|(trống = mọi năm)&dvt=M2|…|tien
//   Số XUẤT THẬT từng dòng chứng từ (không chia ước tính), 2025 trở đi, theo phân loại nhóm sản phẩm của HEX (cột phan_loai_nhom_sp
//   của bảng gốc = production_status_app.phan_loai_nhom_san_pham theo HEX lúc nạp). Khối BUILT / FITOUT / LOOSE suy từ phân loại đúng như
//   file mẫu (01–04 LOOSE · 05, 06, 10, 11 BUILT · 07–09 FITOUT; đo 30/11: 11/11 cặp của file mẫu khớp luật này).
//
// 6 nhóm = định nghĩa của tool 13_MR_TIEN\03_LAM_MOI_EXCEL\tong-hop-vat-tu-sap (đối chiếu 30/11/2026, 2025-01…2026-10, 261 + Z14):
//   - Đá: tên bắt đầu ĐÁ / ĐA (LA_DA của tong_hop_da.py, không lấy "DA-" / "DA_" vì là da) hoặc MA_DA_THEM, ĐVT M2. Khớp file mẫu
//     72.581,1 / 72.580,7 M2 (chênh 1 dòng 0,372 M2 của mã thêm 800000000122).
//   - Ván: mã trong ID_TAM_VAN.xlsx (MA_TAM_VAN bên dưới — máy chủ không đọc được Drive; thêm mã ở file thì thêm ở đây). Nhóm SAP 102 KHÔNG
//     dùng được: 65 mã ván nằm rải 102 / 103 / 104, còn 102 có 456 mã (232 tỷ so 186 tỷ của danh sách).
//   - Gỗ 101, Kim loại 105, Phụ kiện 115, Vải - Da - Mouss 106 + 107 + 108 (nhóm SAP 3 số của bảng gốc = Material Group Description của
//     master): khớp giá trị 4 file TONG_HOP_* tới từng mã (Phụ kiện chênh 2 mã chưa có nhóm, 0,1%).
// - Movement: XUẤT CHO LỆNH = 261 trừ hoàn 262; HAO HỤT = Z14 trừ Z15 (cùng cách của trang Tiêu hao). 262 có từ 01/2025 (nạp lại MB51
//   đủ 01/12/2026); theo-sp trừ 262 nên thấp hơn tool Excel (261 + Z14) khoảng 3–4% tiền mỗi năm. Z15 chỉ ở mã đối tượng chi phí 9xx
//   (nhóm '-', giá trị 0), không thuộc 6 nhóm.
// - Mã đầu 800: tính như mọi mã (02/12/2026 bỏ ẩn — tool tong-hop-vat-tu-sap cũng không loại mã 800); Đá có thêm mã 800000000122
//   (MA_DA_THEM, tên ghi không dấu) để khớp file mẫu.
// - ĐVT: bảng gốc ghi ĐVT gốc của SAP; Gỗ ghi CD3 (dm³) => đổi sang M3 (÷ 1.000) cho khớp file. Nhóm nhiều ĐVT: dvt=tien (cần quyền giá)
//   cộng TIỀN mọi ĐVT; còn lại SL đúng 1 ĐVT. Mặc định: ĐVT chủ đạo (≥ DVT_CHU_DAO số dòng), không thì tiền (có quyền giá) / ĐVT nhiều
//   dòng nhất (không quyền giá).
// - Không quyền giá: câu SQL không chọn cột tiền nào, kết quả không có tiền (SL vẫn trả). Quyền giá nằm trong khoá cache.
// - Bảng gộp xuat_tieu_hao_vt_gop sai ở trục loại sản phẩm (MAX phân loại theo khoá không có phân loại) => không dùng; từ 02/12/2026
//   đọc bảng gộp RIÊNG xuat_tieu_hao_vt_sp (theo tháng, đúng khoá của câu này) khi dấu phiên bản khớp, không thì bảng gốc như cũ
//   (xem khối "BẢNG GỘP xuat_tieu_hao_vt_sp").
//   Cả 6 nhóm tính chung, giữ trong bộ nhớ theo phiên bản; kết quả từng (nhóm, năm, ĐVT) giữ thêm ở tầng cache chung trong DB để
//   instance mới khỏi quét lại. Không kỳ: 1 câu cả NAM_DAU_SP → nay (đo 8–24 s; chia mảnh trên DB này làm tổng chờ lâu hơn
//   1,4–3 lần nên không chia; 01/12/2026 câu 2 tầng, xem sqlTheoSp); có kỳ: mảnh ≤ THANG_MOT_MANH_SP tháng (chiaManhSp).
// ============================================================================

export const NHOM_SP = ['da', 'van', 'go', 'kim_loai', 'phu_kien', 'vai_da_mouss'] as const;
export type NhomSp = typeof NHOM_SP[number];
export const TEN_NHOM_SP: Record<NhomSp, string> = {
  da: 'Đá', van: 'Ván', go: 'Gỗ', kim_loai: 'Kim loại', phu_kien: 'Phụ kiện', vai_da_mouss: 'Vải - Da - Mouss',
};
export const MO_TA_NHOM_SP: Record<NhomSp, string> = {
  da: 'Đá = tên vật tư bắt đầu bằng ĐÁ (có dấu hoặc không dấu, không lấy DA- / DA_ là da) và 2 mã đá ghi tên không dấu, chỉ dòng ĐVT M2. Gồm 1 mã 800 để khớp file mẫu.',
  van: 'Ván = 65 mã trong danh sách tấm ván (ID_TAM_VAN), giữ mọi ĐVT (tấm, m², m).',
  go: 'Gỗ = nhóm SAP 101. Gỗ xẻ SAP ghi dm³, đổi sang m³.',
  kim_loai: 'Kim loại = nhóm SAP 105.',
  phu_kien: 'Phụ kiện = nhóm SAP 115.',
  vai_da_mouss: 'Vải - Da - Mouss = nhóm SAP 106 Vải, 107 Da, 108 NVL phụ may, bọc sofa.',
};
/** Mã đá ghi tên không dấu (MA_DA_THEM của tong_hop_da.py) */
export const MA_DA_THEM = ['100000471763', '800000000122'];
/** Danh sách tấm ván — chép từ 000_MASTER_DATA\14_XUAT_TIEU_HAO_SAP\ID_TAM_VAN.xlsx ngày 30/11/2026 (65 mã) */
export const MA_TAM_VAN = [
  '100000000226', '100000000228', '100000000230', '100000000232', '100000000234', '100000000259', '100000000288', '100000000293', '100000000336',
  '100000000340', '100000002347', '100000004687', '100000004800', '100000006139', '100000010538', '100000294553', '100000295307', '100000295309',
  '100000317125', '100000351592', '100000357099', '100000392841', '100000419736', '100000427225', '100000429466', '100000429809', '100000431513',
  '100000433058', '100000439737', '100000439744', '100000439745', '100000439746', '100000439747', '100000439754', '100000439757', '100000439758',
  '100000439762', '100000439763', '100000439768', '100000439769', '100000439770', '100000439771', '100000439793', '100000439813', '100000441368',
  '100000441370', '100000441463', '100000441465', '100000442104', '100000442105', '100000442106', '100000443879', '100000444365', '100000444384',
  '100000444385', '100000444386', '100000444387', '100000461063', '100000465468', '100000465835', '100000469086', '100000470088', '100000472466',
  '100000472467', '100000472468',
];
/** Năm đầu của phân tích (file mẫu: 2025 + 2026) */
export const NAM_DAU_SP = '2025';
/** ĐVT chiếm từ tỷ phần số dòng này trở lên = ĐVT chủ đạo (Đá, Gỗ, Kim loại); dưới => nhóm nhiều ĐVT */
export const DVT_CHU_DAO = 0.95;
export const TIEN = 'tien';
export const SO_TOP_SP = 3;
export const SO_CXD_TOI_DA = 300;
/** Phân loại nhóm SP của file mẫu (11 loại) + Chưa xác định */
export const DS_LOAI_SP = [
  '01. BÀN', '02. GHẾ', '03. TỦ', '04. GIƯỜNG', '05. KHUNG GƯƠNG', '06. TỦ ÁO', '07. TRẦN', '08. TƯỜNG', '09. SÀN', '10. CỬA', '11. KHÁC',
];
export const KHOI_SP = ['BUILT', 'FITOUT', 'LOOSE'] as const;
export type KhoiSp = typeof KHOI_SP[number];
/** Khối của 1 phân loại theo số đầu (luật của file mẫu); null = chưa xác định / loại lạ */
export const khoiCua = (l: string): KhoiSp | null => {
  const m = /^\s*(\d{1,2})\s*\./.exec(l);
  if (!m) return null;
  const n = Number(m[1]);
  return n >= 1 && n <= 4 ? 'LOOSE' : n >= 7 && n <= 9 ? 'FITOUT' : [5, 6, 10, 11].includes(n) ? 'BUILT' : null;
};
/** ĐVT hiển thị + hệ số đổi (Gỗ: CD3 => M3) */
export const doiDvt = (d: string): [string, number] => (d === 'CD3' ? ['M3', 1 / 1000] : [d, 1]);

/** Các tháng 'YYYY-MM' chạm [a, b] (a, b: YYYY-MM-DD) */
const thangDoan = (a: string, b: string): string[] => {
  const ra: string[] = [];
  for (let y = +a.slice(0, 4), m = +a.slice(5, 7); `${y}-${String(m).padStart(2, '0')}` <= b.slice(0, 7); m = m === 12 ? 1 : m + 1, y += m === 1 ? 1 : 0) {
    ra.push(`${y}-${String(m).padStart(2, '0')}`);
  }
  return ra;
};
/** Điều kiện 2 đoạn của kỳ trên dòng gốc x (kèm tháng để đi chỉ mục thang) — cùng nghĩa sqlNgayKy của vtTieuHao (không import để khỏi vòng) */
export const sqlNgayKySp = (ky: KyApi): string => {
  const t = [...new Set([...thangDoan(ky.truocTu, ky.truocDen), ...thangDoan(ky.tu, ky.den)])].map(x => `'${x}'`).join(', ');
  return `x.thang IN (${t}) AND ((x.ngay >= '${ky.truocTu}'::date AND x.ngay <= '${ky.truocDen}'::date) OR (x.ngay >= '${ky.tu}'::date AND x.ngay <= '${ky.den}'::date))`;
};

/** Số tháng tối đa của 1 mảnh câu theo-sp khi có kỳ (kỳ năm so năm 1 câu quét gần hết bảng gốc: đo 6–23 s lạnh) */
export const THANG_MOT_MANH_SP = 3;
/** Mảnh [từ, đến] của 2 đoạn kỳ, mỗi mảnh ≤ THANG_MOT_MANH_SP tháng lịch, cắt đúng ngày của đoạn */
export const chiaManhSp = (ky: KyApi): Array<[string, string]> => {
  const ra: Array<[string, string]> = [];
  for (const [a, b] of [[ky.truocTu, ky.truocDen], [ky.tu, ky.den]] as const) {
    const t = thangDoan(a, b);
    for (let i = 0; i < t.length; i += THANG_MOT_MANH_SP) {
      const dau = `${t[i]}-01`, cuoiT = t[Math.min(i + THANG_MOT_MANH_SP, t.length) - 1];
      const [y, m] = cuoiT.split('-').map(Number), cuoi = `${cuoiT}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
      ra.push([dau < a ? a : dau, cuoi > b ? b : cuoi]);
    }
  }
  return ra;
};
/**
 * Ô của tầng cache chung trong DB cho 1 kỳ (kk = khoaKy): khoá chung chỉ có SO_O_CHUNG_KY ô (băm kk), kỳ thật nằm ở phiên bản.
 * Bảng api_result_cache không tự dọn: đưa kỳ vào khoá thì mỗi kỳ tự chọn ngày thêm 1 dòng vĩnh viễn. 2 kỳ trùng ô chỉ đè nhau
 * (phiên bản khác => đọc trượt, tính lại). Rỗng khi không kỳ (khoá cũ giữ nguyên). Dùng cả ở vtTieuHao (/v3/ky, /v3/ky-lsp).
 */
export const SO_O_CHUNG_KY = 4;
export const oChungKy = (kk: string): string => {
  if (!kk) return '';
  let h = 0;
  for (let i = 0; i < kk.length; i++) h = (h * 31 + kk.charCodeAt(i)) >>> 0;
  return `|o${h % SO_O_CHUNG_KY}`;
};

const LA_DA = String.raw`'^\s*[ĐÐ][ÁA]([^A-ZÀ-Ỹ]|$)'`;
const DS = (a: readonly string[]) => a.map(x => `'${x}'`).join(',');
/** Khoá nhóm của dòng gộp r (cột m = mã đã bỏ số 0 đầu, n = nhóm SAP 3 số, d = ĐVT viết hoa, ten) */
export const K_NHOM_SP = `(CASE WHEN r.d = 'M2' AND (r.m IN (${DS(MA_DA_THEM)}) OR upper(r.ten) ~ ${LA_DA}) THEN 'da'
  WHEN r.m IN (${DS(MA_TAM_VAN)}) THEN 'van' WHEN r.n = '101' THEN 'go' WHEN r.n = '105' THEN 'kim_loai'
  WHEN r.n = '115' THEN 'phu_kien' WHEN r.n IN ('106','107','108') THEN 'vai_da_mouss' END)`;
/**
 * Lọc sớm cho câu đọc bảng gộp (dòng u, trước khi gộp r): K_NHOM_SP khác NULL chỉ khi d = 'M2' (Đá), m thuộc danh sách ván, hoặc n
 * thuộc 6 nhóm SAP — đều là CỘT KHOÁ của r (không phải cột gộp như ten) nên bỏ dòng u sai điều kiện = bỏ trọn các nhóm r chắc chắn
 * ra k NULL => kết quả y hệt, bảng băm r nhỏ một nửa (đo 02/12/2026: 104 nghìn -> ~50 nghìn nhóm, hết tràn đĩa ở work_mem 32MB).
 * Sửa K_NHOM_SP (thêm nhánh theo cột khác) thì sửa cả điều kiện này.
 */
export const LOC_SOM_GOP_SP = `(u.d = 'M2' OR u.m IN (${DS(MA_TAM_VAN)}) OR u.n IN ('101','105','115','106','107','108'))`;

/**
 * 1 câu cho cả 6 nhóm, bảng gốc từ NAM_DAU_SP: gộp theo cột thô trước (hash), rồi mới tính khoá nhóm (regex tên chỉ chạy trên dòng gộp).
 * o (order) chỉ giữ ở dòng chưa có phân loại (danh sách 'Chưa xác định'), dòng khác gộp chung. coGia = false: không chọn cột tiền nào.
 */
export const sqlTheoSp = (
  homNay: string, coGia: boolean, ky: KyApi | null = null, manh?: readonly [string, string],
): string => {
  const pl = `COALESCE(NULLIF(btrim(g.pl), ''), '${KHOA_TRONG}')`;
  // Kỳ (01/12/2026): cột "năm" = ngày đầu của đoạn (truocTu = kỳ trước, tu = kỳ) — dungTheoSp giữ nguyên, trang đổi nhãn
  const nam = ky ? `CASE WHEN x.ngay >= '${ky.tu}'::date THEN '${ky.tu}' ELSE '${ky.truocTu}' END` : 'left(x.thang, 4)';
  // 2 tầng (01/12/2026, tối ưu): g gộp ~670 nghìn dòng gốc theo CỘT THÔ (chỉ băm, không gọi hàm chữ từng dòng) còn ~107 nghìn
  // dòng; r mới tính khoá chuẩn hoá (btrim / upper / bỏ số 0 / tách nhóm) trên dòng g rồi gộp lại đúng khoá cũ. Cùng tập dòng ra:
  // MAX của MAX = MAX, cộng của cộng = cộng (chỉ khác thứ tự cộng số thực), order thô chỉ giữ ở dòng chưa phân loại như cũ.
  // Lọc MvT viết "x.mvt IN (…) OR upper(btrim(…)) IN (…)": cùng nghĩa điều kiện cũ (vế đầu kéo theo vế sau), nhưng planner ước
  // đúng số dòng (vế đầu có thống kê cột; biểu thức một mình bị ước ~2 %) => g băm 1 tiến trình thay vì Gather đẩy 670 nghìn
  // dòng thô về tiến trình chính (thợ song song chỉ còn việc chép dòng). Đo 01/12/2026 trên DB thật, xen kẽ 8 lượt (DB đang tải
  // nặng, thời gian chạy trên máy chủ): không kỳ 12,4 s -> 4,0 s (trung vị; nhanh nhất 5,5 -> 2,8 s); 1 mảnh quý 2,0 -> 1,2 s.
  // CẦN work_mem ≥ 32MB (chayVt / chaySpNang đều đặt workMemMb: 32): EXPLAIN không kỳ 01/12/2026 — 32MB: g HashAggregate 1 tiến
  // trình; 16MB: g quay về Sort + Gather Merge; mặc định DB 4MB / 8MB: cả 2 tầng Sort, khi đó câu này CHẬM HƠN câu 1 tầng cũ
  // (đo không kỳ: cũ 4–14 s, mới 6–27 s). Đổi workMemMb của 2 hàm chạy kia thì phải đo lại.
  return `WITH g AS (
    SELECT x.ma_vat_tu AS ma, x.nhom_sap AS ns, x.dvt AS dv, ${nam} AS nam, x.mvt::text AS mvt, x.phan_loai_nhom_sp AS pl,
           COALESCE(btrim(x.hex) <> '', false) AS co_hex,
           CASE WHEN x.phan_loai_nhom_sp IS NULL OR btrim(x.phan_loai_nhom_sp) IN ('', '${KHOA_TRONG}') THEN x.order_sx::text END AS o,
           MAX(x.ten_vat_tu) AS ten, SUM(-COALESCE(x.so_luong, 0)) AS sl, ${coGia ? 'SUM(-COALESCE(x.gia_tri, 0)) AS gt,' : ''}
           COUNT(*) AS sd, MAX(x.ngay) FILTER (WHERE x.ngay <= '${homNay}'::date) AS toi
      FROM ${BANG_TIEU_HAO} x
     WHERE ${!ky ? `x.thang >= '${NAM_DAU_SP}-01'` : manh
    ? `x.thang IN (${thangDoan(manh[0], manh[1]).map(x => `'${x}'`).join(', ')}) AND x.ngay >= '${manh[0]}'::date AND x.ngay <= '${manh[1]}'::date`
    : sqlNgayKySp(ky)} AND (x.mvt IN ('261','262','Z14','Z15') OR upper(btrim(x.mvt::text)) IN ('261','262','Z14','Z15'))
     GROUP BY 1, 2, 3, 4, 5, 6, 7, 8
  ), r AS MATERIALIZED (
    SELECT ${sqlKhoaMa('g.ma')} AS m, left(${sqlMaNhom('g.ns')}, 3) AS n, upper(btrim(g.dv)) AS d, g.nam,
           upper(btrim(g.mvt)) IN ('261','262') AS th, ${pl} AS l, g.co_hex,
           CASE WHEN ${pl} = '${KHOA_TRONG}' THEN COALESCE(btrim(g.o), '') END AS o,
           MAX(g.ten) AS ten, SUM(g.sl)::float8 AS sl, ${coGia ? 'SUM(g.gt)::float8 AS gt,' : ''}
           SUM(g.sd)::int AS sd, to_char(MAX(g.toi), 'YYYY-MM-DD') AS toi
      FROM g
     GROUP BY 1, 2, 3, 4, 5, 6, 7, 8)
  SELECT ${K_NHOM_SP} AS k, r.m, r.ten, r.d, r.nam, r.th, r.l, r.co_hex, r.o, r.sl, ${coGia ? 'r.gt,' : ''} r.sd, r.toi
    FROM r WHERE ${K_NHOM_SP} IS NOT NULL`;
};

// ---------------------------------------------------------------------------
// BẢNG GỘP xuat_tieu_hao_vt_sp (02/12/2026, người dùng duyệt) — bước g + r của sqlTheoSp cộng sẵn THEO THÁNG
//   1 dòng = (thang, m, n, d, th, l, co_hex, o) = đúng khoá r của sqlTheoSp với nam thay bằng thang (năm = left(thang, 4); kỳ: mỗi
//   tháng đủ nằm gọn trong 1 đoạn nên nhãn đoạn là hằng của mảnh). Giữ MỌI dòng (không lọc 6 nhóm): K_NHOM_SP cần MAX(tên) của cả
//   năm / mảnh và danh sách ván nằm trong code, nên khoá nhóm vẫn tính trên dòng đã gộp lại như câu cũ.
//   sl / gt = SUM numeric (float8 -> numeric từng dòng): cộng lại theo thứ tự nào cũng ra 1 số; bản cũ cộng float8 nên chỉ khác ở
//   phần nhiễu dấu phẩy động (bản cũ tự lệch cỡ 1e-12 giữa 2 lần chạy). ten = MAX, sd = số dòng, ngay_max = MAX(ngay),
//   so_lech = số dòng có ngay NULL / khác tháng của cột thang (tháng có dòng như vậy thì kỳ đọc bảng gốc, xem tinhThoSp).
//   "toi" cũ = MAX(ngay) FILTER (ngay <= hôm nay): tháng có ngay_max > hôm nay (dòng ghi ngày tương lai) đọc bảng gốc => giống hệt.
// Câu dựng (SQL_GOP_TIEU_HAO_SP, tham số $1 = mảng tháng) là NGUỒN DUY NHẤT: backend/sql/2026-12-02_xuat_tieu_hao_vt_sp.sql và tool
//   nạp 13_MR_TIEN\04_NAP_APP\nap-tieu-hao-vat-tu\nap_tieu_hao.py chép y hệt (test so khớp). Tool dựng lại các tháng vừa nạp trong
//   CÙNG giao dịch, sau khi nâng table_versions 'xuat_tieu_hao_vt', rồi ghi dấu SQL_DAU_TIEU_HAO_SP.
// DẤU PHIÊN BẢN: table_versions 'xuat_tieu_hao_vt_sp'.last_updated = ĐÚNG last_updated của 'xuat_tieu_hao_vt' lúc dựng; lệch
//   (nạp mà chưa dựng lại) / chưa có bảng => câu cũ trên bảng gốc.
// Đo 02/12/2026 trên DB thật (157.524 dòng, 22 MB, dựng đủ 9,6 s), thời gian phía máy chủ (EXPLAIN ANALYZE, xen kẽ 4 lượt, trung vị,
//   gồm câu kiểm dấu ~70 ms): không kỳ 3,2 s -> 0,55 s; kỳ năm (8 mảnh) 2,2 -> 0,49 s; kỳ ngày lẻ 1,6 -> 0,58 s; kỳ tháng 0,43 -> 0,18 s.
//   So trong cùng ảnh chụp REPEATABLE READ: cùng tập dòng, cùng toi; chỉ khác nhiễu số thực (bản cũ cộng float8, tự lệch giữa 2 lần
//   chạy; bảng gộp cộng numeric: số đúng ở biên làm tròn, vd 73,15 cũ ra 73,1499… => 73,1, mới 73,2).
// ---------------------------------------------------------------------------
export const BANG_GOP_SP = 'xuat_tieu_hao_vt_sp';
const MVT_SP = `(x.mvt IN ('261','262','Z14','Z15') OR upper(btrim(x.mvt::text)) IN ('261','262','Z14','Z15'))`;
/**
 * Dòng gộp theo tháng từ bảng gốc (cùng 2 tầng g / r của sqlTheoSp, nam -> thang). dk = điều kiện thêm trên x; toi = biểu thức
 * ngày (dựng bảng: MAX(x.ngay); đọc tháng bảng gốc trong route: MAX(x.ngay) FILTER (WHERE x.ngay <= hôm nay)).
 * coGia = false: không chọn cột tiền (gt = NULL) như câu cũ.
 */
export const sqlChonGopSp = (dk: string, coGia: boolean, toi: string): string => {
  const pl = `COALESCE(NULLIF(btrim(g.pl), ''), '${KHOA_TRONG}')`;
  return `WITH g AS (
    SELECT x.thang, x.ma_vat_tu AS ma, x.nhom_sap AS ns, x.dvt AS dv, x.mvt::text AS mvt, x.phan_loai_nhom_sp AS pl,
           COALESCE(btrim(x.hex) <> '', false) AS co_hex,
           CASE WHEN x.phan_loai_nhom_sp IS NULL OR btrim(x.phan_loai_nhom_sp) IN ('', '${KHOA_TRONG}') THEN x.order_sx::text END AS o,
           MAX(x.ten_vat_tu) AS ten, SUM(-COALESCE(x.so_luong, 0)::numeric) AS sl, ${coGia ? 'SUM(-COALESCE(x.gia_tri, 0)::numeric)' : 'NULL::numeric'} AS gt,
           COUNT(*) AS sd, ${toi} AS ngay_max,
           COUNT(*) FILTER (WHERE x.ngay IS NULL OR to_char(x.ngay, 'YYYY-MM') <> x.thang) AS so_lech
      FROM ${BANG_TIEU_HAO} x
     WHERE ${dk} AND ${MVT_SP}
     GROUP BY 1, 2, 3, 4, 5, 6, 7, 8)
  SELECT g.thang, ${sqlKhoaMa('g.ma')} AS m, left(${sqlMaNhom('g.ns')}, 3) AS n, upper(btrim(g.dv)) AS d,
         upper(btrim(g.mvt)) IN ('261','262') AS th, ${pl} AS l, g.co_hex,
         CASE WHEN ${pl} = '${KHOA_TRONG}' THEN COALESCE(btrim(g.o), '') END AS o,
         MAX(g.ten) AS ten, SUM(g.sl) AS sl, SUM(g.gt) AS gt, SUM(g.sd)::int AS sd, MAX(g.ngay_max) AS ngay_max, SUM(g.so_lech)::int AS so_lech
    FROM g
   GROUP BY 1, 2, 3, 4, 5, 6, 7, 8`;
};
/** Dựng bảng gộp cho các tháng $1 (text[]) — chạy sau SQL_XOA_TIEU_HAO_SP, trong cùng giao dịch nạp */
export const SQL_GOP_TIEU_HAO_SP = `INSERT INTO ${BANG_GOP_SP} (thang, m, n, d, th, l, co_hex, o, ten, sl, gt, sd, ngay_max, so_lech)
${sqlChonGopSp('x.thang = ANY($1::text[])', true, 'MAX(x.ngay)')}`;
export const SQL_XOA_TIEU_HAO_SP = `DELETE FROM ${BANG_GOP_SP} WHERE thang = ANY($1::text[])`;
/** Ghi dấu: phiên bản bảng gộp = phiên bản xuat_tieu_hao_vt đang thấy trong giao dịch dựng */
export const SQL_DAU_TIEU_HAO_SP = `INSERT INTO table_versions (table_name, last_updated)
SELECT '${BANG_GOP_SP}', v.last_updated FROM table_versions v WHERE v.table_name = '${BANG_TIEU_HAO}'
ON CONFLICT (table_name) DO UPDATE SET last_updated = EXCLUDED.last_updated`;
/** Dấu bảng gộp = phiên bản xuat_tieu_hao_vt hiện tại */
const DAU_KHOP_SP = `EXISTS (
  SELECT 1 FROM table_versions g JOIN table_versions n ON n.last_updated = g.last_updated
   WHERE g.table_name = '${BANG_GOP_SP}' AND n.table_name = '${BANG_TIEU_HAO}')`;
/**
 * Dấu khớp + các tháng phải đọc bảng gốc: tl = tháng có dòng ngày sau hôm nay (giữ đúng "toi"), le = tháng có dòng ngay NULL / khác
 * tháng (chỉ ảnh hưởng kỳ). Bảng chưa có => câu lỗi 42P01 => coi như không khớp.
 * 02/12/2026 (rà soát): 1 lần quét bảng gộp cho cả tl / le (trước: 2 lần, đo 186–515 ms phía máy chủ lúc DB nhiễu), không quét khi
 * dấu lệch; kết quả nhớ theo (pb.khoa, hôm nay) — xem docKhopSp.
 */
export const sqlKhopTieuHaoSp = (homNay: string): string => `SELECT to_regclass('${BANG_GOP_SP}') IS NOT NULL AND ${DAU_KHOP_SP} AS khop,
  COALESCE(t.tl, '{}') AS tl, COALESCE(t.le, '{}') AS le
  FROM (SELECT array_agg(a.thang ORDER BY a.thang) FILTER (WHERE a.mx > '${homNay}'::date) AS tl,
               array_agg(a.thang ORDER BY a.thang) FILTER (WHERE a.sl > 0) AS le
          FROM (SELECT s.thang, MAX(s.ngay_max) AS mx, SUM(s.so_lech) AS sl FROM ${BANG_GOP_SP} s
                 WHERE ${DAU_KHOP_SP} GROUP BY s.thang) a) t`;
const DS_THANG = (a: readonly string[]) => a.map(x => `'${x}'`).join(', ');
/** Tháng đủ của đoạn [a, b] (từ ngày 1 tới ngày cuối tháng) */
const thangDu = (a: string, b: string): string[] => thangDoan(a, b).filter(t => {
  const [y, m] = t.split('-').map(Number);
  return `${t}-01` >= a && `${t}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}` <= b;
});

/**
 * Cùng kết quả sqlTheoSp (cùng cột, cùng khoá dòng) nhưng tháng đủ đọc bảng gộp; tháng lẻ của mảnh kỳ + tháng trong `goc`
 * (tl / le của sqlKhopTieuHaoSp) đọc bảng gốc qua sqlChonGopSp rồi gộp chung.
 */
export const sqlTheoSpGop = (
  homNay: string, coGia: boolean, goc: { tl: readonly string[]; le: readonly string[] }, ky: KyApi | null = null, manh?: readonly [string, string],
): string => {
  if (ky && !manh) throw new Error('sqlTheoSpGop: kỳ phải theo mảnh');
  // Tháng của phạm vi + điều kiện trên bảng gốc (y như câu cũ)
  const ve = ky && manh ? thangDoan(manh[0], manh[1]) : null;
  const dkGoc = ky && manh ? `x.ngay >= '${manh[0]}'::date AND x.ngay <= '${manh[1]}'::date` : '';
  const boGoc = new Set([...goc.tl, ...(ky ? goc.le : [])]);
  const du = ky && manh ? thangDu(manh[0], manh[1]).filter(t => !boGoc.has(t)) : null;
  const tuGoc = ve ? ve.filter(t => !du!.includes(t)) : goc.tl.filter(t => t >= `${NAM_DAU_SP}-01`);
  const phan: string[] = [];
  const cotGt = coGia ? 's.gt' : 'NULL::numeric AS gt';
  if (!du) {
    phan.push(`SELECT s.thang, s.m, s.n, s.d, s.th, s.l, s.co_hex, s.o, s.ten, s.sl, ${cotGt}, s.sd, s.ngay_max
      FROM ${BANG_GOP_SP} s WHERE s.thang >= '${NAM_DAU_SP}-01'${tuGoc.length ? ` AND s.thang NOT IN (${DS_THANG(tuGoc)})` : ''}`);
  } else if (du.length) {
    phan.push(`SELECT s.thang, s.m, s.n, s.d, s.th, s.l, s.co_hex, s.o, s.ten, s.sl, ${cotGt}, s.sd, s.ngay_max
      FROM ${BANG_GOP_SP} s WHERE s.thang IN (${DS_THANG(du)})`);
  }
  if (tuGoc.length) {
    phan.push(`SELECT b.thang, b.m, b.n, b.d, b.th, b.l, b.co_hex, b.o, b.ten, b.sl, b.gt, b.sd, b.ngay_max FROM (${sqlChonGopSp(
      `x.thang IN (${DS_THANG(tuGoc)})${dkGoc ? ` AND ${dkGoc}` : ''}`, coGia, `MAX(x.ngay) FILTER (WHERE x.ngay <= '${homNay}'::date)`)}) b`);
  }
  // Kỳ: mảnh nằm gọn trong 1 đoạn (truocDen < tu) => nhãn "năm" của mọi dòng = ngày đầu đoạn
  const nam = ky && manh ? `'${manh[0] >= ky.tu ? ky.tu : ky.truocTu}'::text` : 'left(u.thang, 4)';
  return `WITH u AS (
    ${phan.join('\n    UNION ALL\n    ')}
  ), r AS MATERIALIZED (
    SELECT u.m, u.n, u.d, ${nam} AS nam, u.th, u.l, u.co_hex, u.o,
           MAX(u.ten) AS ten, SUM(u.sl)::float8 AS sl, ${coGia ? 'SUM(u.gt)::float8 AS gt,' : ''}
           SUM(u.sd)::int AS sd, to_char(MAX(u.ngay_max) FILTER (WHERE u.ngay_max <= '${homNay}'::date), 'YYYY-MM-DD') AS toi
      FROM u
     WHERE ${LOC_SOM_GOP_SP}
     GROUP BY 1, 2, 3, 4, 5, 6, 7, 8)
  SELECT ${K_NHOM_SP} AS k, r.m, r.ten, r.d, r.nam, r.th, r.l, r.co_hex, r.o, r.sl, ${coGia ? 'r.gt,' : ''} r.sd, r.toi
    FROM r WHERE ${K_NHOM_SP} IS NOT NULL`;
};

/** Dòng gộp đã đổi ĐVT: [0 nhóm, 1 mã, 2 tên, 3 ĐVT, 4 năm, 5 xuất cho lệnh (1) / hao hụt (0), 6 phân loại, 7 có HEX, 8 order (chỉ dòng chưa phân loại), 9 SL, 10 tiền | null, 11 số dòng] */
export type DongSp = [string, string, string, string, string, 0 | 1, string, 0 | 1, string | null, number, number | null, number];
export interface ThoSp { toi: string | null; dong: DongSp[] }
type Dong = Record<string, unknown>;
const soHuu = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const chu = (v: unknown): string => (v === null || v === undefined ? '' : String(v));
const lam = (v: number, le = 1): number => { const p = 10 ** le, n = Math.round(v * p) / p; return n === 0 ? 0 : n; };
/** So chuỗi cho khoá phụ khi sắp (thứ tự không phụ thuộc thứ tự dòng SQL) */
const soChu = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);
/**
 * Tên mã (02/12/2026 rà soát): MAX tên của năm / đoạn mới nhất có tên — luật cố định. Trước lấy tên khác rỗng ĐẦU TIÊN theo thứ
 * tự dòng SQL => mã đổi tên giữa các năm (vd 100000003102 "DÂY KẼM @3-5MM" 2025 / "@3 - 5MM" 2026) hiện tên tuỳ kế hoạch câu.
 * nam: 'YYYY' (không kỳ) / 'YYYY-MM-DD' ngày đầu đoạn (kỳ) — so chuỗi đúng thứ tự thời gian.
 */
const tenMoiHon = (nam: string, ten: string, m: { ten: string; tenNam: string }): boolean =>
  !m.ten || nam > m.tenNam || (nam === m.tenNam && ten > m.ten);

export const docThoSp = (rows: Dong[], coGia: boolean): ThoSp => {
  let toi: string | null = null;
  const dong = rows.map((x): DongSp => {
    if (x.toi && (!toi || String(x.toi) > toi)) toi = String(x.toi);
    const [d, h] = doiDvt(chu(x.d));
    return [chu(x.k), chu(x.m), chu(x.ten), d, chu(x.nam), x.th === true ? 1 : 0, chu(x.l) || KHOA_TRONG, x.co_hex === true ? 1 : 0,
      x.o === null || x.o === undefined ? null : String(x.o), soHuu(x.sl) * h, coGia ? soHuu(x.gt) : null, soHuu(x.sd)];
  });
  return { toi, dong };
};

// ---------------------------------------------------------------------------
// KẾT QUẢ cho 1 (nhóm, năm, ĐVT)
// ---------------------------------------------------------------------------
export interface LoaiSpTH {
  /** phân loại ('-' = chưa xác định) */
  l: string; khoi: KhoiSp | null;
  /** số đo theo từng năm của nams (mọi năm, không theo bộ lọc năm) */
  nam: number[];
  /** số đo các năm đang chọn: tổng, xuất cho lệnh (261 − 262), hao hụt (Z14 − Z15) */
  v: number; th: number; hh: number;
  /** tiền (triệu) của các dòng đang tính; null = không quyền giá */
  gt: number | null;
  sd: number;
  /** SO_TOP_SP mã dùng nhiều nhất: [mã, tên, số đo] */
  top: Array<[string, string, number]>;
}
/**
 * [0 mã, 1 tên, 2 ĐVT của mã (đo tiền: mọi ĐVT, cách dấu phẩy), 3 số đo từng năm (nams), 4 số đo các năm đang chọn, 5 loại dùng nhiều nhất ('-' nếu chỉ có chưa xác định),
 *  6 tỷ phần loại 1 (0–1), 7 loại thứ 2 | null, 8 tỷ phần loại 2 | null, 9 [BUILT, FITOUT, LOOSE, chưa xác định], 10 số đo theo dsLoai, 11 hao hụt]
 */
export type MaSpTH = [string, string, string, number[], number, string, number, string | null, number | null, [number, number, number, number], number[], number];
/** [order ('' = không có order), mã, tên, ĐVT, số đo, số dòng, lý do] */
export type CxdTH = [string, string, string, string, number, number, string];
export interface TheoSpTH {
  chuaCo: false; coGia: boolean; homNay: string;
  /** ngày chứng từ mới nhất (không quá hôm nay) */
  toi: string | null;
  nhom: NhomSp; ten: string; moTa: string;
  /** các năm có dữ liệu; nam = các năm đang chọn */
  nams: string[]; nam: string[];
  /** ĐVT của nhóm (các năm đang chọn): [ĐVT, SL, số dòng, tiền | null], nhiều dòng trước */
  dvts: Array<[string, number, number, number | null]>;
  /** ĐVT đang đo ('tien' = tiền triệu đồng mọi ĐVT) */
  dvt: string;
  /** chữ đơn vị: 'M2', 'triệu đồng'… */
  donVi: string;
  /** dòng của ĐVT đang đo / mọi dòng của nhóm (để ghi "đang xem x% số dòng") */
  sdDvt: number; sdNhom: number;
  tong: { v: number; th: number; hh: number; gt: number | null; sd: number; soMa: number; nam: number[] };
  /** thứ tự cột phân loại của bảng mã (11 loại có số + loại lạ + '-') */
  dsLoai: string[];
  loai: LoaiSpTH[];
  ma: MaSpTH[];
  cxd: CxdTH[]; soCxd: number;
  doiSoat: {
    /** số đo: chưa có HEX (order chưa nối được), có HEX nhưng HEX chưa có phân loại, không có order */
    vKhongHex: number; vHexKhongPl: number; vKhongOrder: number;
    /** tỷ phần số đo đã có phân loại (0–1) */
    tyPl: number;
  };
}

export const LY_DO_CXD = {
  khongOrder: 'Không có order',
  khongHex: 'Order chưa nối được HEX',
  khongPl: 'HEX chưa có phân loại ở Production Status',
} as const;
const lyDo = (o: string | null, coHex: 0 | 1): string => (!o ? LY_DO_CXD.khongOrder : coHex ? LY_DO_CXD.khongPl : LY_DO_CXD.khongHex);

/** ĐVT mặc định: chủ đạo theo số dòng; nhóm nhiều ĐVT => tiền khi có quyền giá */
export const dvtMacDinh = (dvts: TheoSpTH['dvts'], coGia: boolean): string => {
  const tong = dvts.reduce((a, x) => a + x[2], 0);
  if (!dvts.length) return TIEN;
  return dvts[0][2] >= tong * DVT_CHU_DAO || !coGia ? dvts[0][0] : TIEN;
};

/** Hàm thuần: tính kết quả từ dòng gộp (test) */
export const dungTheoSp = (
  tho: ThoSp, o: { nhom: NhomSp; nam: string[]; dvt: string; coGia: boolean; homNay: string },
): TheoSpTH => {
  const cua = tho.dong.filter(x => x[0] === o.nhom);
  const nams = [...new Set(cua.map(x => x[4]))].sort();
  const nam = o.nam.length ? o.nam.filter(y => nams.includes(y)) : nams;
  const cNam = new Set(nam);
  const trongNam = cua.filter(x => cNam.has(x[4]));
  // ĐVT của các năm đang chọn
  const mD = new Map<string, [string, number, number, number | null]>();
  for (const x of trongNam) {
    const e = mD.get(x[3]) ?? [x[3], 0, 0, o.coGia ? 0 : null];
    e[1] += x[9]; e[2] += x[11];
    if (e[3] !== null) e[3] += x[10] ?? 0;
    mD.set(x[3], e);
  }
  const dvts = [...mD.values()].sort((a, b) => b[2] - a[2] || (a[0] < b[0] ? -1 : 1))
    .map((e): [string, number, number, number | null] => [e[0], lam(e[1], 2), e[2], e[3] === null ? null : lam(e[3], 1)]);
  const coDvt = (d: string) => (d === TIEN ? o.coGia : mD.has(d));
  const dvt = o.dvt && coDvt(o.dvt) ? o.dvt : dvtMacDinh(dvts, o.coGia);
  const laTien = dvt === TIEN;
  const lay = (x: DongSp) => (laTien ? x[10] ?? 0 : x[9]);
  /** dòng của ĐVT đang đo (mọi năm — để có số theo năm) */
  const dvtCua = laTien ? cua : cua.filter(x => x[3] === dvt);
  const dsLoaiThem = [...new Set(dvtCua.map(x => x[6]))].filter(l => l !== KHOA_TRONG && !DS_LOAI_SP.includes(l)).sort();
  const dsLoai = [...DS_LOAI_SP, ...dsLoaiThem, KHOA_TRONG];
  const iLoai = new Map(dsLoai.map((l, i) => [l, i]));
  const iNam = new Map(nams.map((y, i) => [y, i]));
  const le = laTien ? 1 : 3;
  /** Khác 0 sau khi làm tròn: cộng dồn theo mảnh (quý / kỳ) để lại phần dư dấu phẩy động cỡ 1e-12 ở mã có xuất − hoàn = 0 */
  const khac0 = (v: number) => lam(v, le) !== 0;

  interface GomL { nam: number[]; v: number; th: number; hh: number; gt: number; sd: number; ma: Map<string, number> }
  const L = new Map<string, GomL>();
  interface GomM { ten: string; tenNam: string; dvt: Set<string>; nam: number[]; v: number; hh: number; loai: number[] }
  const M = new Map<string, GomM>();
  const C = new Map<string, { o: string; m: string; d: string; v: number; sd: number; ly: string }>();
  const tong = { v: 0, th: 0, hh: 0, gt: 0, sd: 0, nam: nams.map(() => 0) };
  let vKhongHex = 0, vHexKhongPl = 0, vKhongOrder = 0;
  for (const x of dvtCua) {
    const v = lay(x), j = iNam.get(x[4]) ?? 0, tr = cNam.has(x[4]);
    const g = L.get(x[6]) ?? { nam: nams.map(() => 0), v: 0, th: 0, hh: 0, gt: 0, sd: 0, ma: new Map<string, number>() };
    L.set(x[6], g);
    g.nam[j] += v;
    tong.nam[j] += v;
    const m = M.get(x[1]) ?? { ten: '', tenNam: '', dvt: new Set<string>(), nam: nams.map(() => 0), v: 0, hh: 0, loai: dsLoai.map(() => 0) };
    M.set(x[1], m);
    if (x[2] && tenMoiHon(x[4], x[2], m)) { m.ten = x[2]; m.tenNam = x[4]; }
    m.dvt.add(x[3]);
    m.nam[j] += v;
    if (!tr) continue;
    g.v += v; g.sd += x[11]; g.gt += x[10] ?? 0;
    if (x[5]) g.th += v; else g.hh += v;
    g.ma.set(x[1], (g.ma.get(x[1]) ?? 0) + v);
    tong.v += v; tong.sd += x[11]; tong.gt += x[10] ?? 0;
    if (x[5]) tong.th += v; else tong.hh += v;
    m.v += v;
    if (!x[5]) m.hh += v;
    m.loai[iLoai.get(x[6]) ?? dsLoai.length - 1] += v;
    if (x[6] === KHOA_TRONG) {
      const ly = lyDo(x[8], x[7]);
      if (ly === LY_DO_CXD.khongOrder) vKhongOrder += v; else if (ly === LY_DO_CXD.khongHex) vKhongHex += v; else vHexKhongPl += v;
      const k = `${x[8] ?? ''}|${x[1]}|${x[3]}|${ly}`;
      const c = C.get(k) ?? { o: x[8] ?? '', m: x[1], d: x[3], v: 0, sd: 0, ly };
      C.set(k, c);
      c.v += v; c.sd += x[11];
    }
  }
  const tenMa = (m: string) => M.get(m)?.ten ?? '';
  const loai: LoaiSpTH[] = [...L.entries()].filter(([, g]) => khac0(g.v) || g.nam.some(khac0)).map(([l, g]) => ({
    l, khoi: khoiCua(l), nam: g.nam.map(v => lam(v, le)), v: lam(g.v, le), th: lam(g.th, le), hh: lam(g.hh, le),
    gt: o.coGia ? lam(g.gt, 1) : null, sd: g.sd,
    top: l === KHOA_TRONG ? [] : [...g.ma.entries()].filter(([, v]) => v > 0).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, SO_TOP_SP)
      .map(([m, v]): [string, string, number] => [m, tenMa(m), lam(v, le)]),
  })).sort((a, b) => (a.l === KHOA_TRONG ? 1 : 0) - (b.l === KHOA_TRONG ? 1 : 0) || b.v - a.v || soChu(a.l, b.l));
  const iKhoi = (l: string) => { const k = khoiCua(l); return k ? KHOI_SP.indexOf(k) : 3; };
  const ma: MaSpTH[] = [...M.entries()].filter(([, m]) => khac0(m.v)).map(([k, m]): MaSpTH => {
    const xep = m.loai.map((v, i) => [i, v] as const).filter(([i, v]) => v > 0 && dsLoai[i] !== KHOA_TRONG).sort((a, b) => b[1] - a[1]);
    const duong = m.loai.reduce((a, v) => a + Math.max(v, 0), 0);
    const p = (v: number) => (duong > 0 ? lam(v / duong, 3) : 0);
    const khoi: [number, number, number, number] = [0, 0, 0, 0];
    m.loai.forEach((v, i) => { khoi[iKhoi(dsLoai[i])] += v; });
    return [
      k, m.ten, [...m.dvt].sort().join(', '), m.nam.map(v => lam(v, le)), lam(m.v, le),
      xep[0] ? dsLoai[xep[0][0]] : KHOA_TRONG, xep[0] ? p(xep[0][1]) : 0, xep[1] ? dsLoai[xep[1][0]] : null, xep[1] ? p(xep[1][1]) : null,
      khoi.map(v => lam(v, le)) as [number, number, number, number], m.loai.map(v => lam(v, le)), lam(m.hh, le),
    ];
  }).sort((a, b) => b[4] - a[4] || (a[0] < b[0] ? -1 : 1));
  const cxdDu = [...C.values()].filter(c => khac0(c.v)).sort((a, b) => b.v - a.v || soChu(a.o, b.o) || soChu(a.m, b.m) || soChu(a.d, b.d) || soChu(a.ly, b.ly));
  const cxd = cxdDu.slice(0, SO_CXD_TOI_DA).map((c): CxdTH => [c.o, c.m, tenMa(c.m), c.d, lam(c.v, le), c.sd, c.ly]);
  const vPl = tong.v - (L.get(KHOA_TRONG)?.v ?? 0);
  return {
    chuaCo: false, coGia: o.coGia, homNay: o.homNay, toi: tho.toi, nhom: o.nhom, ten: TEN_NHOM_SP[o.nhom], moTa: MO_TA_NHOM_SP[o.nhom],
    nams, nam, dvts, dvt, donVi: laTien ? 'triệu đồng' : dvt,
    sdDvt: dvtCua.filter(x => cNam.has(x[4])).reduce((a, x) => a + x[11], 0), sdNhom: trongNam.reduce((a, x) => a + x[11], 0),
    tong: { v: lam(tong.v, le), th: lam(tong.th, le), hh: lam(tong.hh, le), gt: o.coGia ? lam(tong.gt, 1) : null, sd: tong.sd, soMa: ma.length, nam: tong.nam.map(v => lam(v, le)) },
    dsLoai, loai, ma, cxd, soCxd: cxdDu.length,
    doiSoat: { vKhongHex: lam(vKhongHex, le), vHexKhongPl: lam(vHexKhongPl, le), vKhongOrder: lam(vKhongOrder, le), tyPl: tong.v > 0 ? lam(vPl / tong.v, 4) : 0 },
  };
};

// ---------------------------------------------------------------------------
// THAM SỐ + CACHE + ROUTE
// ---------------------------------------------------------------------------
export interface ThamSoSp { nhom: NhomSp; nam: string[]; dvt: string }
export const docThamSoSp = (q: Dong): ThamSoSp => {
  const nhom = q.nhom === undefined || q.nhom === '' ? 'da' : q.nhom;
  if (typeof nhom !== 'string' || !(NHOM_SP as readonly string[]).includes(nhom)) throw new LoiThamSo('Nhóm vật tư không hợp lệ');
  const namS = q.nam === undefined ? '' : q.nam;
  if (typeof namS !== 'string' || namS.length > 40) throw new LoiThamSo('Năm không hợp lệ');
  const nam = namS ? [...new Set(namS.split(',').map(s => s.trim()))].sort() : [];
  if (nam.some(y => !/^20\d\d$/.test(y))) throw new LoiThamSo('Năm không hợp lệ');
  const dvt = q.dvt === undefined ? '' : q.dvt;
  if (typeof dvt !== 'string' || (dvt && dvt !== TIEN && !/^[A-Z0-9]{1,8}$/.test(dvt))) throw new LoiThamSo('Đơn vị tính không hợp lệ');
  return { nhom: nhom as NhomSp, nam, dvt };
};

/** Dấu lỗi phát ra từ chính câu đọc bảng gộp xuat_tieu_hao_vt_sp (gắn ở tinhThoSp) */
const LOI_BANG_GOP_SP = Symbol('loiBangGopSp');
/**
 * Chỉ quay về câu cũ khi lỗi do CHÍNH bảng gộp: câu đọc bảng gộp lỗi SQLSTATE lớp 42 (thiếu bảng / cột / quyền). Hết giờ (57014),
 * mất kết nối… ném luôn: chạy lại câu cũ (trần 40 s) sau 1 câu đã hết giờ sẽ vượt trần hàm Vercel 60 s.
 */
export const laLoiBangGopSp = (e: unknown): boolean => {
  if (!e || typeof e !== 'object' || !(e as Record<symbol, unknown>)[LOI_BANG_GOP_SP]) return false;
  const code = (e as { code?: unknown }).code;
  return typeof code === 'string' && code.startsWith('42');
};
type KhopSp = { tl: string[]; le: string[] } | null;
/** Kết quả kiểm dấu, nhớ theo (pb.khoa, hôm nay) tối đa KHOP_SP_MS như coBangLsp (dựng lại bảng gộp bằng file .sql không đổi pb.khoa) */
const KHOP_SP_MS = 60_000;
let khopSp: { khoa: string; luc: number; p: Promise<KhopSp> } | null = null;
/**
 * Bảng gộp dùng được? => tháng phải đọc bảng gốc; dấu lệch / lỗi lớp 42 (chưa có bảng 42P01, thiếu cột / quyền) => null = câu cũ.
 * Hết giờ / mất kết nối => ném luôn (02/12/2026 rà soát: trước bắt mọi lỗi => câu kiểm hết giờ rồi vẫn chạy câu cũ 40 s, vượt
 * trần hàm Vercel 60 s). khoa rỗng (test) => không nhớ. Lỗi không được nhớ.
 */
const docKhopSp = (homNay: string, chay: Chay, khoa = ''): Promise<KhopSp> => {
  const k = khoa ? `${khoa}|${homNay}` : '';
  if (k && khopSp && khopSp.khoa === k && Date.now() - khopSp.luc < KHOP_SP_MS) return khopSp.p;
  const o = { khoa: k, luc: Date.now(), p: Promise.resolve<KhopSp>(null) };
  o.p = chay(sqlKhopTieuHaoSp(homNay), []).then((kq): KhopSp => {
    const r = (kq.rows as Dong[])[0];
    if (r?.khop !== true) return null;
    const ds = (v: unknown) => (Array.isArray(v) ? v.map(String) : []);
    return { tl: ds(r.tl), le: ds(r.le) };
  }, (e: unknown) => {
    if (khopSp === o) khopSp = null;
    const code = e && typeof e === 'object' ? (e as { code?: unknown }).code : undefined;
    if (typeof code === 'string' && code.startsWith('42')) return null;
    throw e;
  });
  if (k) khopSp = o;
  return o.p;
};

// Kỳ: chia mảnh ≤ THANG_MOT_MANH_SP tháng, chạy 2 câu một lúc. Ghép mảnh đúng vì dungTheoSp chỉ cộng dồn dòng (khoá trùng giữa
// 2 mảnh = 2 dòng cộng lại); tên mã = MAX tên của năm / đoạn mới nhất (tenMoiHon) nên không phụ thuộc số mảnh hay thứ tự dòng.
// khop (route): câu kiểm dấu chạy bằng khop.chay (chayVt, trần 15 s) và nhớ theo khop.khoa; không truyền (test) => chay, không nhớ.
export const tinhThoSp = async (
  homNay: string, coGia: boolean, chay: Chay, ky: KyApi | null = null, khop?: { khoa: string; chay: Chay },
): Promise<ThoSp> => {
  // homNay nối thẳng vào câu => chỉ nhận ngày dạng YYYY-MM-DD
  if (!/^\d{4}-\d{2}-\d{2}$/.test(homNay)) throw new Error('Ngày hôm nay không hợp lệ');
  // Bảng gộp xuat_tieu_hao_vt_sp (dấu khớp) => cùng các câu nhưng tháng đủ đọc bảng gộp (đo 02/12/2026: xem đầu khối bảng gộp)
  const goc = await docKhopSp(homNay, khop?.chay ?? chay, khop?.khoa);
  if (goc) {
    try {
      return await tinh(m => sqlTheoSpGop(homNay, coGia, goc, ky, m), true);
    } catch (e) {
      if (!laLoiBangGopSp(e)) throw e; // hết giờ / mất kết nối: không chạy lại câu cũ
      console.error('vat-tu/v3/theo-sp: đọc bảng gộp xuat_tieu_hao_vt_sp lỗi, quay về bảng gốc:', e);
    }
  }
  return tinh(m => sqlTheoSp(homNay, coGia, ky, m), false);

  async function tinh(cau: (m?: readonly [string, string]) => string, gop: boolean): Promise<ThoSp> {
    const doc = async (m?: readonly [string, string]) => {
      try { return (await chay(cau(m), [])).rows as Dong[]; } catch (e) {
        if (gop && e && typeof e === 'object') (e as Record<symbol, unknown>)[LOI_BANG_GOP_SP] = true;
        throw e;
      }
    };
    // Không kỳ: 1 câu (01/12/2026 thử chia quý nối tiếp / chia đôi song song trên DB thật: tổng chờ 1,4–3 lần 1 câu vì DB yếu, 2 câu
    // song song tranh nhau => giữ 1 câu, tầng cache chung trong DB che lần lạnh)
    if (!ky) return docThoSp(await doc(), coGia);
    // Kỳ: giữ đúng các mảnh cũ (ghép mảnh = cộng dồn; tên mã lấy tên khác rỗng đầu tiên nên số mảnh phải như cũ)
    const phan = await chayTungDot(chiaManhSp(ky).map(m => () => doc(m)));
    return docThoSp(phan.flat(), coGia);
  }
};

/**
 * Câu không kỳ quét cả bảng gốc từ 2025 (~670 nghìn dòng): 8–24 s lạnh (đo 01/12/2026, sau khi nạp lại có 262), quá trần chayVt
 * 15 s => lỗi 500 và lỗi không được cache nên lần nào cũng tính lại. Lọc sớm 6 nhóm cho số giống hệt nhưng không nhanh hơn (nghẽn ở
 * đọc bảng) nên không dùng. Như Tồn kho (TIMEOUT_GOC_MS): riêng câu này trần 40 s (dưới 60 s của hàm Vercel), tính xong 1 lần thì
 * cache bộ nhớ + cache chung trong DB che các lần sau tới lần nạp dữ liệu kế tiếp.
 */
export const TIMEOUT_SP_MS = 40_000;
// workMemMb 32 là bắt buộc cho kế hoạch băm của sqlTheoSp (xem chú thích ở đó), giống chayVt.
const chaySpNang: Chay = (text, params) => timedQuery(text, params as unknown[] as never[], { timeoutMs: TIMEOUT_SP_MS, workMemMb: 32 });
const cacheTho = createCache<ThoSp | null>(2);
const cacheThoKy = createCache<ThoSp | null>(4);
const cacheKq = createCache<TheoSpTH | { chuaCo: true; homNay: string }>(60);
const layTho = (pb: PhienBanVt, homNay: string, coGia: boolean, ky: KyApi | null) =>
  cachedByVersions(ky ? cacheThoKy : cacheTho, `${coGia ? 'gia' : 'dong'}${khoaKy(ky)}`, [],
    async () => (pb.coTieuHao ? tinhThoSp(homNay, coGia, ky ? chayVt : chaySpNang, ky, { khoa: pb.khoa, chay: chayVt }) : null), `${pb.khoa}|${homNay}`, '', false);

// Kỳ (01/12/2026): kyTu / kyDen / truocTu / truocDen => chỉ 2 đoạn của kỳ; "năm" = ngày đầu đoạn (nams = [truocTu, tu]), số chính = kỳ
// (nam = [tu], bỏ tham số nam). Không kỳ => khoá cũ, cách tính cũ.
dangKyVt('v3/theo-sp', [3], async ({ query, homNay, coGia, pb }) => {
  const ky = docKyApi(query);
  const t = ky ? { ...docThamSoSp({ ...query, nam: undefined }), nam: [ky.tu] } : docThamSoSp(query);
  const kk = khoaKy(ky), khoa = `${coGia ? 'gia' : 'dong'}|${t.nhom}|${t.nam.join(',')}|${t.dvt}${kk}`;
  // Cache chung: không kỳ => khoá cũ y nguyên; có kỳ => khoá bỏ năm (= ngày đầu kỳ) + kỳ, chỉ còn ô oChungKy; kỳ ở phiên bản
  // :3 / :4 (01/12) bỏ mã 800 khỏi Gỗ / Kim loại / Phụ kiện / Vải - Da - Mouss; :5 (02/12, cả 2) bảng gộp cộng numeric (đổi chữ số
  // làm tròn ở biên .x5), tên mã theo năm mới nhất (tenMoiHon), khoá phụ khi sắp — kết quả đổi nên đổi khoá; :6 (02/12) tính lại mã 800
  const chung = ky ? `vt-v3-theo-sp:6:${coGia ? 'gia' : 'dong'}|${t.nhom}|${t.dvt}${oChungKy(kk)}` : `vt-v3-theo-sp:6:${khoa}`;
  return cachedByVersions(cacheKq, khoa, [], async () => {
    const tho = await layTho(pb, homNay, coGia, ky);
    if (!tho || !tho.dong.length) return { chuaCo: true as const, homNay };
    return dungTheoSp(tho, { ...t, coGia, homNay });
  }, `${pb.khoa}|${homNay}${kk}`, chung, false);
});
