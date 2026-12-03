-- Bảng GỘP loại sản phẩm của xuat_tieu_hao_vt — Module Vật tư, trang 3 · Tiêu hao (v3/phan-tich, v3/ky-lsp) — 02/12/2026 (người dùng duyệt).
-- Lý do: câu loại SP (sqlLoaiSP / sqlLoaiSpKyManh trong backend/src/routes/vtTieuHao.ts) gộp lại ~350 nghìn dòng bảng gốc mỗi lần
--   (đo 02/12: 12 tháng 6–8 s; kỳ năm so năm 15–26 s). Bảng gộp cộng sẵn đúng bước r (khoá thô) của các câu đó, thêm cột tháng.
-- 1 dòng = (thang, phan_loai_nhom_sp, nguon_nhom, nhom_sap, ma_vat_tu, mvt chuẩn hoá) của 4 loại xuất 261 / 262 / Z14 / Z15:
--   gt = SUM(−giá trị) numeric (TRIỆU đồng), sd = số dòng, sl = SUM(−số lượng) numeric, dvt = MAX(ĐVT chuẩn hoá).
--   numeric nên cộng lại theo thứ tự nào cũng ra cùng số; tháng là khoá để tool nạp xoá + dựng lại đúng các tháng vừa nạp.
-- CÂU DỰNG (INSERT … SELECT bên dưới) và câu ghi dấu là BẢN CHÉP của SQL_GOP_LSP / SQL_DAU_LSP trong
--   backend/src/routes/vtTieuHao.ts — nguồn duy nhất (backend/test/vtTieuHao.test.ts so khớp file này). Tool nạp
--   003_PERSONAL\13_MR_TIEN\04_NAP_APP\nap-tieu-hao-vat-tu\nap_tieu_hao.py chép y hệt và dựng lại các tháng vừa nạp trong CÙNG
--   giao dịch nạp (thêm " AND (x.thang = ANY(%s))" trước dòng GROUP BY), sau khi cập nhật table_versions 'xuat_tieu_hao_vt'.
-- DẤU PHIÊN BẢN: table_versions 'xuat_tieu_hao_vt_lsp'.last_updated = ĐÚNG last_updated của 'xuat_tieu_hao_vt' lúc dựng. Backend chỉ
--   đọc bảng gộp khi 2 giá trị bằng nhau; nạp xuat_tieu_hao_vt mà không dựng lại => lệch => tự quay về câu cũ trên bảng gốc.
-- REPEATABLE READ: câu dựng và câu ghi dấu thấy CÙNG 1 ảnh dữ liệu (tool nạp chạy xen giữa không làm dấu khớp với dữ liệu cũ).
-- Chạy trên DB thật (tạo + nạp đầy đủ, ~20 s); chạy lại bất cứ lúc nào để dựng lại toàn bộ:
--   psql ... -f backend/sql/2026-12-02_xuat_tieu_hao_vt_lsp.sql
-- Khoá chung với tool nạp (pg_advisory_xact_lock(hashtext('nap_tieu_hao')) trong ghi_file, 02/12/2026): chờ lần nạp đang chạy
--   xong rồi mới mở giao dịch (ảnh chụp mới) — không thì tool và file này cùng xoá + chèn bảng gộp => có thể trùng dòng.
SELECT pg_advisory_lock(hashtext('nap_tieu_hao'));
BEGIN ISOLATION LEVEL REPEATABLE READ;
SET LOCAL statement_timeout = '600s';
SET LOCAL work_mem = '64MB';

CREATE TABLE IF NOT EXISTS xuat_tieu_hao_vt_lsp (
  thang              text     NOT NULL,  -- 'YYYY-MM' (= xuat_tieu_hao_vt.thang)
  phan_loai_nhom_sp  text,
  nguon_nhom         text,
  nhom_sap           text     NOT NULL,
  ma_vat_tu          text     NOT NULL,
  mvt                text     NOT NULL,  -- upper(btrim(mvt)): 261 / 262 / Z14 / Z15
  gt                 numeric  NOT NULL,  -- SUM(−gia_tri), TRIỆU đồng
  sd                 integer  NOT NULL,  -- số dòng chứng từ
  sl                 numeric  NOT NULL,  -- SUM(−so_luong)
  dvt                text                -- MAX(NULLIF(upper(btrim(dvt)), ''))
);
CREATE INDEX IF NOT EXISTS xuat_tieu_hao_vt_lsp_thang_idx ON xuat_tieu_hao_vt_lsp (thang);

-- Nạp đầy đủ từ bảng gốc
DELETE FROM xuat_tieu_hao_vt_lsp;
INSERT INTO xuat_tieu_hao_vt_lsp (thang, phan_loai_nhom_sp, nguon_nhom, nhom_sap, ma_vat_tu, mvt, gt, sd, sl, dvt)
SELECT x.thang, x.phan_loai_nhom_sp, x.nguon_nhom, x.nhom_sap, x.ma_vat_tu, upper(btrim(x.mvt::text)) AS mvt,
       SUM((-COALESCE(x.gia_tri, 0))::numeric) AS gt, COUNT(*)::int AS sd,
       SUM((-COALESCE(x.so_luong, 0))::numeric) AS sl, MAX(NULLIF(upper(btrim(x.dvt)), '')) AS dvt
  FROM xuat_tieu_hao_vt x
 WHERE upper(btrim(x.mvt::text)) IN ('261','262','Z14','Z15')
GROUP BY 1, 2, 3, 4, 5, 6;

-- Dấu phiên bản = phiên bản xuat_tieu_hao_vt đang thấy trong giao dịch này
INSERT INTO table_versions (table_name, last_updated)
SELECT 'xuat_tieu_hao_vt_lsp', v.last_updated FROM table_versions v WHERE v.table_name = 'xuat_tieu_hao_vt'
ON CONFLICT (table_name) DO UPDATE SET last_updated = EXCLUDED.last_updated;

COMMIT;
SELECT pg_advisory_unlock(hashtext('nap_tieu_hao'));
ANALYZE xuat_tieu_hao_vt_lsp;
