-- Mục lục nội dung bản vẽ PDF (thư mục 04_BẢN VẼ PM TRIỂN KHAI của dự án): mỗi trang ghi HEX và mã món nào.
-- Nạp bằng muc_luc_ban_ve.py (chỉ đọc file mới / file đã sửa). Dùng cho Hồ sơ công trình > Concept > danh sách bản vẽ.
CREATE TABLE IF NOT EXISTS ban_ve_muc_luc (
  drive_id text        NOT NULL,            -- mã file Drive (= cong_trinh_tai_lieu.drive_id)
  ma_ct    text        NOT NULL,
  sua_luc  timestamptz,                     -- giờ sửa file lúc đọc: khác thì đọc lại
  trang    integer     NOT NULL,            -- 0 = dòng đánh dấu đã đọc file; 1.. = trang có HEX / mã món
  hex      text[]      NOT NULL DEFAULT '{}',
  ma_mon   text[]      NOT NULL DEFAULT '{}',
  doc_luc  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (drive_id, ma_ct, trang)
);
CREATE INDEX IF NOT EXISTS ban_ve_muc_luc_ma_ct ON ban_ve_muc_luc (ma_ct);
