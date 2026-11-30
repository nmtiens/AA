-- Nhập kho thành phẩm từ lệnh sản xuất theo chứng từ SAP (MB51) để đối chiếu theo lệnh với nhap_kho của app — 24/11/2026.
-- Nguồn: 000_MASTER_DATA\15_MB51\MB51_FULL_Tmm.yyyy.xlsx, chỉ Movement Type 101 / 102, Plant 2001–2004 (xưởng nhập từ lệnh),
--   Material bắt đầu bằng 3, có Order. KHÔNG lấy Plant 2000 (kho tổng nhận STO của chính các lệnh này, cộng cả hai là gấp đôi).
--   1 dòng = 1 dòng chứng từ.
-- Nạp: 003_PERSONAL\13_MR_TIEN\04_NAP_APP\nap-nhap-kho-sap\nap_nhap_kho_mb51.py --ghi (mỗi tháng 1 giao dịch, thay cả tháng).
--   so_luong theo ĐVT cơ sở (Base Unit of Measure); 102 (huỷ 101) là số âm.
--   chot_luc = giờ lưu file. Chạy lại nhiều lần được, không xoá dữ liệu.
CREATE TABLE IF NOT EXISTS nhap_kho_mb51 (
  thang       text NOT NULL,        -- 'YYYY-MM' theo tên file
  nam_ct      integer NOT NULL,     -- Material Doc. Year
  so_ct       text NOT NULL,        -- Material Document
  dong        integer NOT NULL,     -- Material Doc.Item
  ngay        date NOT NULL,        -- Posting Date
  lenh        text NOT NULL,        -- Order, bỏ số 0 đầu
  id_sap      text NOT NULL,        -- Material, bỏ số 0 đầu
  ten         text,                 -- Material Description
  dvt         text,                 -- Base Unit of Measure
  so_luong    double precision NOT NULL,
  plant       text NOT NULL,
  sloc        text,                 -- Storage Location
  mvt         text NOT NULL,        -- '101' / '102'
  mvt_ten     text,                 -- Movement Type Text
  nguon_file  text NOT NULL,
  chot_luc    timestamptz,
  gia_tri     double precision,     -- Amt.in Loc.Cur. / 1e6: triệu đồng, 102 âm
  PRIMARY KEY (nam_ct, so_ct, dong)
);
CREATE INDEX IF NOT EXISTS idx_nhap_kho_mb51_thang ON nhap_kho_mb51 (thang);
CREATE INDEX IF NOT EXISTS idx_nhap_kho_mb51_lenh ON nhap_kho_mb51 (lenh);

INSERT INTO table_versions (table_name, last_updated)
SELECT 'nhap_kho_mb51', now()
WHERE NOT EXISTS (SELECT 1 FROM table_versions WHERE table_name = 'nhap_kho_mb51');
