-- MASTER VẬT TƯ ĐỦ (ZMM60) cho 5 mục Vật tư — người dùng chốt 27/11/2026.
-- ban_vt_master chỉ chứa mã ĐANG TỒN (~5 nghìn) nên mục Danh mục báo sai "chưa có master". Bảng này giữ đủ mọi mã của
-- 000_MASTER_DATA\18_ZMM60\MASTER DATA VẬT TƯ.xlsx (PC01 dựng lại từ ZMM60_ID1 + ZMM60_ID8 mỗi sáng ~06:33).
-- Nạp: backend/scripts/nap_vt_master.py --ghi (lịch PC01 qua 04_NAP_APP\nap-danh-muc-vat-tu\chay_lich.py master).
-- Mỗi lần nạp XOÁ HẾT rồi ghi lại trong 1 giao dịch, bump table_versions('vt_master').
-- Không có cột thuộc tính JSON (thuộc tính MP vẫn ở ban_vt_master). Mã giữ nguyên chuỗi như file; API so bằng sqlKhoaMa.
CREATE TABLE IF NOT EXISTS vt_master (
  ma_vat_tu      TEXT PRIMARY KEY,
  ten            TEXT,
  dvt            TEXT,
  nhom_sap       TEXT,          -- 3 số '115'
  ten_nhom_sap   TEXT,          -- 'Phụ kiện'
  loai_vat_tu    TEXT,          -- Material Type Des.
  gia_binh_quan  NUMERIC,       -- đồng / price_unit đơn vị (như file)
  price_unit     NUMERIC,
  mau            TEXT,
  xuat_xu        TEXT,
  ngay_file      TIMESTAMPTZ    -- giờ sửa file MASTER lúc nạp
);
-- khoá so khớp chung với các bảng khác (bỏ số 0 đầu)
CREATE INDEX IF NOT EXISTS vt_master_khoa_idx ON vt_master ((NULLIF(ltrim(btrim(ma_vat_tu), '0'), '')));
INSERT INTO table_versions (table_name, last_updated) SELECT 'vt_master', now()
 WHERE NOT EXISTS (SELECT 1 FROM table_versions WHERE table_name = 'vt_master');
