-- Nhập kho theo SAP (COOIS) để đối chiếu với nhap_kho của app — 23/11/2026.
-- Nguồn: 000_MASTER_DATA\05_NHAP_KHO\99_ARCHIVE\NHAP_KHO_SAP_Tmm.yyyy.xlsx (mỗi tháng 1 file, 1 dòng = 1 lệnh sản xuất).
-- Nạp: 003_PERSONAL\13_MR_TIEN\nhap-kho-sap\nap_nhap_kho_sap.py --ghi (mỗi file 1 giao dịch: DELETE tháng rồi chèn lại).
--   sl_nhap = Delivered quantity LUỸ KẾ của lệnh (không phải riêng tháng); file không có tiền / ngày từng lần nhập;
--   file chỉ giữ lệnh có trong nhập kho của app tháng đó => không phát hiện được "SAP có mà app không có".
--   chot_luc = giờ lưu file (SAP xuất). Chạy lại nhiều lần được, không xoá dữ liệu.
CREATE TABLE IF NOT EXISTS nhap_kho_sap (
  thang          text NOT NULL,        -- 'YYYY-MM' theo tên file
  lenh           text NOT NULL,        -- Order
  hex            text,                 -- Factory Order
  id_sap         text,                 -- Material
  ten            text,                 -- Material description
  note           text,
  plant          text,
  ma_sup         text,                 -- Production Supervisor
  loai_lenh      text,                 -- Order Type
  mrp            text,                 -- MRP controller
  sl_lenh        double precision,     -- Order quantity
  dvt            text,                 -- Unit of measure
  sl_nhap        double precision,     -- Delivered quantity (luỹ kế)
  ngay_bd        date,                 -- Basic start date
  ngay_kt        date,                 -- Basic finish date
  ngay_tao       date,                 -- Created On
  ngay_kt_tt     date,                 -- Actual finish date
  ngay_teco      date,                 -- Technical Completion
  wbs            text,
  ipo            text,
  ipo_line       text,
  boq            text,
  sales_order    text,
  tt_he_thong    text,                 -- System Status (SAP cắt bớt, có thể kết thúc bằng '*')
  tt_nguoi_dung  text,                 -- User Status
  nguon_file     text,
  chot_luc       timestamptz,          -- giờ lưu file
  PRIMARY KEY (thang, lenh)
);

INSERT INTO table_versions (table_name, last_updated)
SELECT 'nhap_kho_sap', now()
WHERE NOT EXISTS (SELECT 1 FROM table_versions WHERE table_name = 'nhap_kho_sap');
