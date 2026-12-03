-- Chỉ mục (lệnh SX, ngày) của xuat_tieu_hao_vt — Module Vật tư, trang 3 · Tiêu hao — 02/12/2026 (người dùng duyệt).
-- Dùng cho CTE d "ngày xuất đầu của cả lệnh" trong sqlChuaGhep13 (backend/src/routes/vtTieuHao.ts): câu con
--   (SELECT MIN(x.ngay) FROM xuat_tieu_hao_vt x WHERE btrim(x.order_sx::text) = lo.o AND x.thang >= '<tháng đầu 13 tháng>')
--   cho từng lệnh (~4.900) đi chỉ mục này thay vì quét ~395 nghìn dòng 13 tháng rồi JOIN (1,2–2,9 s).
-- Biểu thức chỉ mục PHẢI giống hệt biểu thức trong câu (btrim(order_sx::text)) — sửa 1 bên thì sửa / tạo lại bên kia.
-- CONCURRENTLY: không khoá ghi của tool nạp (PC01). Không chạy trong giao dịch (psql chạy từng câu, không BEGIN).
-- Sau khi tạo kiểm: SELECT indisvalid FROM pg_index WHERE indexrelid = 'xuat_tieu_hao_vt_order_ngay_idx'::regclass;
--   false (tạo dở / lỗi) => DROP INDEX CONCURRENTLY xuat_tieu_hao_vt_order_ngay_idx; rồi chạy lại file này.
--   psql ... -f backend/sql/2026-12-02_xuat_tieu_hao_vt_order_ngay_idx.sql
-- IF NOT EXISTS im lặng bỏ qua chỉ mục INVALID cùng tên (tạo dở lần trước) => báo lỗi thay vì "đã có" (02/12/2026 rà soát)
DO $kiem$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_index WHERE indexrelid = to_regclass('xuat_tieu_hao_vt_order_ngay_idx') AND NOT indisvalid) THEN
    RAISE EXCEPTION 'xuat_tieu_hao_vt_order_ngay_idx dang INVALID: DROP INDEX CONCURRENTLY xuat_tieu_hao_vt_order_ngay_idx; roi chay lai file nay';
  END IF;
END $kiem$;
SET statement_timeout = '900s';
CREATE INDEX CONCURRENTLY IF NOT EXISTS xuat_tieu_hao_vt_order_ngay_idx ON xuat_tieu_hao_vt ((btrim(order_sx::text)), ngay);
-- Phải ra valid = true
SELECT indisvalid AS valid, indisready AS ready FROM pg_index WHERE indexrelid = 'xuat_tieu_hao_vt_order_ngay_idx'::regclass;
