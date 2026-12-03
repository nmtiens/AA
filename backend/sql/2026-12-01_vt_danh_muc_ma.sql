-- Bảng TÓM TẮT danh mục vật tư — Module Vật tư, view 1 Danh mục (GET /api/vat-tu/danh-muc/tong) — 01/12/2026 (người dùng duyệt).
-- Lý do: tinhTong (backend/src/routes/vtDanhMuc.ts) mỗi lần dựng lại quét + gộp ~28 nghìn dòng vat_tu với chục regex trạng
--   thái mỗi dòng (SQL_THEO_MA ~0,5–0,8 s phía DB lúc rảnh) + 3 bảng phụ (SQL_PHU ~0,25 s); lúc DB bận tới hàng chục giây.
-- vt_danh_muc_ma   = kết quả SQL_THEO_MA (1 dòng / mã SAP từng mua hoặc có PR mở), KHÔNG có cột xt (xuất trước lần mua đầu:
--                    route tính lúc đọc từ bảng tiêu hao như cũ) => bảng chỉ phụ thuộc vat_tu + mốc 12 tháng.
-- vt_danh_muc_meta = 1 dòng (id = 1): phu = kết quả SQL_PHU (json km / mt / thang) + DẤU PHIÊN BẢN:
--                    moc = mốc 12 tháng lúc dựng (hôm nay giờ VN − 12 tháng), tv_vat_tu = table_versions 'vat_tu' lúc dựng
--                    (cùng giao dịch), cong_thuc = md5 câu dựng (CONG_THUC_TOM_TAT). Route chỉ đọc bảng khi cả 3 khớp hiện tại,
--                    không thì tự quay về câu cũ trên vat_tu.
-- Câu DỰNG LẠI: backend/sql/2026-12-01_vt_danh_muc_ma_dung.sql (sinh từ SQL_DUNG_TOM_TAT, test so chuỗi). Tool nạp vật tư
--   003_PERSONAL\13_MR_TIEN\04_NAP_APP\nap-du-lieu-web\vat_tu.py chạy bản chép dung_vt_danh_muc_ma.sql cạnh nó trong CÙNG giao
--   dịch nạp vat_tu (sau khi cập nhật table_versions 'vat_tu'). Không có lịch riêng: ngày không nạp vat_tu thì mốc 12 tháng lệch
--   => route đọc câu cũ (đúng số, chậm như trước).
-- Chạy trên DB thật (tạo bảng), rồi nạp lần đầu bằng file _dung:
--   psql ... -f backend/sql/2026-12-01_vt_danh_muc_ma.sql
--   psql ... -1 -f backend/sql/2026-12-01_vt_danh_muc_ma_dung.sql
CREATE TABLE IF NOT EXISTS vt_danh_muc_ma (
  ma        text PRIMARY KEY,   -- mã SAP bỏ số 0 đầu ((ma_vat_tu_sap::bigint)::text)
  ten       text,
  nhom      text,
  dvt       text,
  po        integer,
  dong      integer,
  sl        double precision,
  sl12      double precision,
  tien      double precision,   -- TRIỆU đồng
  tien12    double precision,
  d0        text,               -- 'YYYY-MM-DD'
  d1        text,
  so_ncc    integer,
  ncc       text,
  gn        double precision,
  gl        double precision,
  gh        double precision,
  so_gia    integer,
  trung_vi  double precision,
  po12      integer,
  dvt12     integer,
  gl12      double precision,
  gh12      double precision,
  da_nhan   double precision,
  moi_dong  boolean,
  mo_dong   integer,
  mo_cuoi   text,
  pr_dau    text,
  so_ct     integer
);

CREATE TABLE IF NOT EXISTS vt_danh_muc_meta (
  id         smallint PRIMARY KEY CHECK (id = 1),
  moc        date        NOT NULL,   -- mốc 12 tháng của các cột *12
  tv_vat_tu  timestamptz,            -- table_versions 'vat_tu'.last_updated lúc dựng
  cong_thuc  text        NOT NULL,   -- CONG_THUC_TOM_TAT lúc dựng
  phu        json,                   -- {km, mt, thang} = 1 dòng SQL_PHU
  so_ma      integer,
  dung_luc   timestamptz NOT NULL DEFAULT now()
);

INSERT INTO table_versions (table_name, last_updated)
SELECT 'vt_danh_muc_ma', now()
WHERE NOT EXISTS (SELECT 1 FROM table_versions WHERE table_name = 'vt_danh_muc_ma');
