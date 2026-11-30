-- Dọn DB Layerbase "a" — 25/11/2026. XÓA HẲN, không hoàn tác được sau COMMIT: sao lưu các bảng dưới đây trước khi chạy.
-- Không dùng CASCADE: có bảng / hàm khác phụ thuộc ngoài dự kiến thì cả giao dịch dừng, không xóa gì.
-- CHỈ chạy trên DB Layerbase, KHÔNG chạy trên Supabase (bảng xuong_* ở Supabase là dữ liệu thật).
BEGIN;
SET LOCAL lock_timeout = '5s';
SET LOCAL statement_timeout = '60s';

-- Nhầm DB (Supabase không có production_status_app) thì dừng ngay
DO $$ BEGIN
  IF to_regclass('public.production_status_app') IS NULL THEN RAISE EXCEPTION 'Nhầm DB: đây không phải Layerbase'; END IF;
  IF (SELECT count(*) FROM nhap_kho_sap) <> 1291 THEN RAISE EXCEPTION 'nhap_kho_sap đã có dữ liệu mới, không xóa'; END IF;
  IF (SELECT count(*) FROM ban_vt_yeu_cau) <> 0 THEN RAISE EXCEPTION 'ban_vt_yeu_cau không còn rỗng, không xóa'; END IF;
END $$;

-- 1. Bảng xuong_* ở Layerbase: GIỮ (người dùng chốt 25/11/2026)

-- 2. COOIS (thay bằng nhap_kho_mb51 từ 24/11) và yêu cầu của trang khách (trang đã bỏ, bảng 0 dòng)
DROP TABLE nhap_kho_sap, ban_vt_yeu_cau;
DELETE FROM table_versions WHERE table_name = 'nhap_kho_sap';

-- 3. Bản nén / bản lưu cũ: app tự dựng lại khi cần
DELETE FROM all_data_snapshot WHERE cap_nhat < '2026-11-18';
DELETE FROM api_result_cache WHERE updated_at < '2026-11-18';

-- 4. Chỉ mục chưa từng được dùng từ 20/10/2026
DROP INDEX idx_dht_tri_gia_num, idx_tkbv_full_tri_gia_num, idx_xuat_kho_so_luong_num, xuat_tieu_hao_vt_ct_idx;

-- 5. Hàm không trigger / hàm / code nào gọi
DROP FUNCTION safe_cast_numeric(text), safe_parse_mixed_date(text), touch_table_version(), update_modified_column();
COMMIT;

-- Chạy riêng, ngoài giao dịch (VACUUM FULL khóa bảng vài giây; bảng này chỉ là bộ nhớ đệm):
-- VACUUM (FULL, ANALYZE) all_data_snapshot;
-- VACUUM (ANALYZE) xuat_tieu_hao_vt;
-- VACUUM (ANALYZE) xuat_tieu_hao_vt_gop;
