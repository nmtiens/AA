-- Giá trị nhập kho của SAP cho bảng nhap_kho_mb51 — 24/11/2026.
-- gia_tri = cột "Amt.in Loc.Cur." của MB51 / 1.000.000 (triệu đồng, 102 là số âm).
-- Chỉ thêm cột, không đụng dữ liệu. Chạy xong thì chạy CHAY_NHAP_KHO_SAP.bat (tool tự nạp lại các tháng còn trống gia_tri).
ALTER TABLE nhap_kho_mb51 ADD COLUMN IF NOT EXISTS gia_tri double precision;
