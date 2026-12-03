import { chuanTenGc, sqlChuanTenGc } from './loaiGiaCong.js';

// ============================================================================
// QUY ĐỔI ĐƠN VỊ DÒNG vat_tu (TẠM — bỏ khi file nguồn TỔNG HỢP BÁO CÁO ĐẶT HÀNG VẬT TƯ đã sửa). 2 luật, KHÔNG chồng nhau
// (bê tông nhóm 117 / 499, sấy gỗ nhóm 806):
//  1. BÊ TÔNG (sqlHeSoGia) — ĐƠN GIÁ sai: chia 1.000 đơn giá + thành tiền, giữ số lượng.
//  2. SẤY GỖ ghi SL theo dm³ (sqlHeSoSl) — SỐ LƯỢNG sai: chia 1.000 mọi cột số lượng + thành tiền, giữ đơn giá.
// Dùng chung cho mọi chỗ đọc vat_tu tính tiền / SL: Đặt – Mua + Tồn kho + Gia công (routes/vatTu.ts sqlNguon), Danh mục
// (vtDanhMuc.ts), Tiêu hao đơn đang về (vtTieuHao.ts tinhPo), Dữ liệu PR/PO (vtDuLieu.ts, cờ 'betong117' = bê tông, 'sayDm3' = sấy)
// và trang Dữ liệu vật tư (/api/material, server/data.ts) => mọi trang cùng một số.
// ============================================================================

/** Luật 1 — người dùng 21/11/2026: bê tông nhóm 117 (ĐVT M3) trong file đặt hàng có đơn giá gấp 1.000 lần (vd 1.296.296.300 đ/M3,
 *  giá thật ~1,3 triệu) → chia 1.000 khi đơn giá > 10 triệu/M3 (cả "BƠM BÊ TÔNG" 92,6 triệu/M3).
 *  30/11/2026: mở thêm nhóm 499 (BÊ TÔNG TƯƠI M300R7 1,61 tỷ/M3 = 16,1 tỷ một dòng, đứng đầu mọi xếp hạng Đặt mua). */
export const sqlHeSoGia = (v = 'v') =>
  `(CASE WHEN split_part(btrim(${v}.nhom_vt), ' - ', 1) IN ('117', '499') AND upper(btrim(${v}.dvt)) = 'M3' AND ${v}.don_gia > 1e7 THEN 1000 ELSE 1 END)`;

/**
 * Luật 2 — người dùng chốt 02/12/2026 ("app tự chia 1.000"): PR gia công SẤY GỖ (nhóm 806, ĐVT M3, tên có chữ SẤY) ghi số lượng
 * theo dm³ (vd "GC SẤY GỖ TEAK LÀO TƯƠI- AB-F25" 14.000 'M3' × 1,3 triệu/M3 = 18,2 tỷ một dòng; "GIA CÔNG SẤY THERMO GỖ ASH F25"
 * SL 18.064 = 164,9 tỷ). Đơn giá / M3 ĐÚNG (1,1–9,13 triệu), số lượng + thành tiền gấp 1.000.
 * Bằng chứng dm³: tồn / tiêu hao cùng mã ghi ĐVT CD3; cột "SL hàng về thực tế" của kho ghi đúng m³ (PR 1400006405 SL 457 → kho
 * 0,457; SL 5.537 → kho 5,537) => KHÔNG chia sl_hang_ve_thuc_te.
 * Ngưỡng SL yêu cầu ≥ 100 (khảo sát DB thật 02/12/2026, toàn bảng vat_tu): 80 dòng 806 + M3 + tên SẤY, SL nhỏ nhất 187,2
 * (PR 1400014150/100, không PO), lớn nhất 388.000 (1400007791/20, không PO) — KHÔNG dòng nào dưới 100, tức không có dòng sấy
 * 806 ghi đúng m³. Dòng gỗ mua (nhóm 101, M3 thật, tên cũng có SẤY) lên tới 400 m³ / dòng => luật chỉ áp NHÓM 806.
 * Ngưỡng 100 nằm giữa 2 cụm: dòng dm³ nhỏ nhất 187,2 (= 0,19 m³); một PR line sấy ghi đúng m³ mà ≥ 100 m³ (= 130 triệu trở lên
 * ở 1,3 triệu/m³) chưa từng có — nếu sau này có, dòng đó sẽ bị chia nhầm: xem cờ "Đã quy đổi" ở Dữ liệu PR/PO.
 * Đối chiếu 02/12/2026: 80 dòng, thành tiền 975,72 tỷ -> 975,7 triệu; đơn giá sấy / m³ 12 tháng giữ 2,198 triệu.
 */
export const NGUONG_SL_DM3 = 100;
/** Hệ số quy đổi dm³ → m³ */
export const HE_SO_DM3 = 1000;
/** Chữ SẤY trong tên ĐÃ chuẩn hoá (chuanTenGc: bỏ dấu, viết hoa) — ranh giới từ như luật 'say' của loaiGiaCong */
const RE_SAY = '(^|[^A-Z])SAY([^A-Z0-9]|$)';
/** Điều kiện luật 2 (SQL). Phần rẻ (nhóm / ĐVT / SL) đứng trước: AND trong biểu thức tính trái sang phải, tên chỉ chuẩn hoá ở
 *  vài chục dòng qua được 3 điều kiện đầu */
export const sqlLaSayDm3 = (v = 'v') =>
  `(split_part(btrim(${v}.nhom_vt), ' - ', 1) = '806' AND upper(btrim(${v}.dvt)) = 'M3' AND ${v}.so_luong_yeu_cau >= ${NGUONG_SL_DM3}`
  + ` AND ${sqlChuanTenGc(`${v}.ten_vat_tu`)} ~ '${RE_SAY}')`;
/** Hệ số chia SỐ LƯỢNG (luật 2): 1000 hoặc 1 */
export const sqlHeSoSl = (v = 'v') => `(CASE WHEN ${sqlLaSayDm3(v)} THEN ${HE_SO_DM3} ELSE 1 END)`;
/** Hệ số chia THÀNH TIỀN (luật 1 hoặc 2) — dùng khi đọc vat_tu gốc (không qua sqlVatTuQuyDoi) */
export const sqlHeSoTien = (v = 'v') => `(${sqlHeSoGia(v)} * ${sqlHeSoSl(v)})`;

/** = btrim() của Postgres: CHỈ cắt dấu cách (trim() của JS cắt cả tab / NBSP => 'M3	' lệch SQL) */
const btrimSql = (x: unknown): string => String(x ?? '').replace(/^ +| +$/g, '');
/** Bản TS của sqlLaSayDm3 (test / đối chiếu) */
export const laSayDm3 = (r: { nhom_vt?: string | null; dvt?: string | null; so_luong_yeu_cau?: number | null; ten_vat_tu?: string | null }): boolean =>
  btrimSql(r.nhom_vt).split(' - ')[0] === '806' && btrimSql(r.dvt).toUpperCase() === 'M3'
  && Number(r.so_luong_yeu_cau ?? 0) >= NGUONG_SL_DM3 && new RegExp(RE_SAY).test(chuanTenGc(r.ten_vat_tu));

/** Các cột số lượng chia theo luật 2 (cột số thực). sl_hang_ve_thuc_te KHÔNG chia: kho ghi đúng m³ (xem trên). */
export const COT_SL_DM3 = ['so_luong_yeu_cau', 'so_luong_da_nhan_sap', 'so_luong_con_lai'] as const;

/**
 * Bảng vat_tu ĐÃ quy đổi luật 2 (thay cho `vat_tu <bí danh>` trong FROM): cùng mọi cột như vat_tu (cùng thứ tự), các cột
 * COT_SL_DM3 + thanh_tien đã chia 1.000 ở dòng sấy dm³, thêm cột he_so_sl (1000 / 1). Đơn giá giữ nguyên; luật 1 (bê tông) vẫn
 * áp bằng sqlHeSoGia ở nơi đọc (don_gia_dc / thanh_tien_dc của sqlNguon).
 * Cách làm: jsonb_populate_record(dòng, {cột: giá trị mới}) CHỈ ở dòng phải đổi (dòng khác giữ nguyên bản ghi) rồi bung (r).*.
 * OFFSET 0 ở 2 tầng: chặn Postgres gỡ truy vấn con — gỡ ra thì (r).* chép biểu thức CASE vào từng cột (tính lại ~40 lần mỗi dòng).
 * Không phải liệt kê cột => thêm cột vào vat_tu không phải sửa ở đây.
 * coTien = false: không đụng thanh_tien (câu của người không có quyền giá không được nhắc cột tiền — test vtTieuHao).
 * loc0 (tuỳ chọn): điều kiện trên bảng gốc (bí danh v0) đặt TRONG tầng OFFSET 0 — lọc ở ngoài thì Postgres không đẩy xuống được,
 * câu 1 mã quét cả bảng (đo 02/12/2026: 22–31 ms -> 77–90 ms). CHỈ dùng cột không bị quy đổi (mã, PO, ngày…), không dùng cột SL / tiền.
 */
export const sqlVatTuQuyDoi = (bd = 'v', coTien = true, loc0 = ''): string => `(
    SELECT (q.r).*, q.he_so_sl FROM (
      SELECT CASE WHEN h.k = 1 THEN v0 ELSE jsonb_populate_record(v0, jsonb_build_object(
               ${[...COT_SL_DM3, ...(coTien ? ['thanh_tien'] : [])].map(c => `'${c}', v0.${c} / h.k`).join(', ')})) END AS r,
             h.k AS he_so_sl
      FROM vat_tu v0 CROSS JOIN LATERAL (SELECT ${sqlHeSoSl('v0')} AS k OFFSET 0) h${loc0 ? `
      WHERE ${loc0}` : ''}
      OFFSET 0) q
  ) ${bd}`;
