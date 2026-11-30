-- Bảng tra NHÓM SẢN PHẨM cho tồn kho thành phẩm — người dùng chốt 28/11/2026.
-- Nguồn: bảng "PHÂN LOẠI NHÓM SẢN PHẨM" của 000_MASTER_DATA\07_TON_KHO\TON_KHO.xlsx (= MASTER_TON_KHO theo mã SAP
-- + DEMAND_INFORMATION theo HEX, tool tong_hop_ton_kho.py). Thẻ "Nhóm đơn hàng" khi chọn thanh Tồn kho của phễu
-- (/api/stock/by-project-nhom) tra: HEX -> bảng sản xuất, HEX -> bảng này, mã SAP -> bảng sản xuất, mã SAP -> bảng này.
-- Nạp: backend/scripts/nap_ton_kho_phan_loai.py --ghi (xoá hết rồi ghi lại trong 1 giao dịch, bump table_versions('stock')).
-- Mỗi khoá giữ dòng ĐẦU TIÊN của bảng (như Table.Distinct của file); khoá rỗng / HEX 0 bỏ.
CREATE TABLE IF NOT EXISTS ton_kho_phan_loai (
  loai       TEXT NOT NULL CHECK (loai IN ('hex', 'sap')),
  khoa       TEXT NOT NULL,          -- HEX (chuỗi số) hoặc mã ID SAP 12 số
  phan_loai  TEXT NOT NULL,          -- '01. BÀN' ...
  PRIMARY KEY (loai, khoa)
);
