-- Nhập kho thành phẩm GIA CÔNG (MB51): Movement Type 101 / 102, Material bắt đầu 3, KHÔNG có Order, CÓ Purchase order
-- (người dùng: Order khác rỗng = NMSX, PO khác rỗng = gia công); dòng giá trị 0 (nhận STO từ xưởng) không ghi — 28/11/2026. Báo cáo Looker "Nhập kho thành phẩm" có tính phần này, bảng nhap_kho_mb51 thì không
-- (chỉ nhập từ lệnh ở Plant 2001–2004). Trang Đối chiếu nhập kho SAP cộng vào tiền SAP từng tháng (không ghép lệnh với kho được).
-- Tool nạp: 13_MR_TIEN\04_NAP_APP\nap-nhap-kho-sap\nap_nhap_kho_mb51.py ghi cùng giao dịch với nhap_kho_mb51.
-- Chạy xong thì nạp lại mọi tháng 1 lần: nap_nhap_kho_mb51.py --tat-ca --ghi
CREATE TABLE IF NOT EXISTS nhap_kho_mb51_po (
  thang       text NOT NULL,        -- 'YYYY-MM' theo tên file
  nam_ct      integer NOT NULL,     -- Material Doc. Year
  so_ct       text NOT NULL,        -- Material Document
  dong        integer NOT NULL,     -- Material Doc.Item
  ngay        date NOT NULL,        -- Posting Date
  po          text,                 -- Purchase order
  nha_cc      text,                 -- Supplier
  id_sap      text NOT NULL,        -- Material, bỏ số 0 đầu
  ten         text,                 -- Material Description
  dvt         text,                 -- Base Unit of Measure
  so_luong    double precision NOT NULL,
  mvt         text NOT NULL,        -- '101' / '102'
  gia_tri     double precision,     -- Amt.in Loc.Cur. / 1e6: triệu đồng, 102 âm
  nguon_file  text NOT NULL,
  chot_luc    timestamptz,
  PRIMARY KEY (nam_ct, so_ct, dong)
);
CREATE INDEX IF NOT EXISTS idx_nhap_kho_mb51_po_thang ON nhap_kho_mb51_po (thang);
