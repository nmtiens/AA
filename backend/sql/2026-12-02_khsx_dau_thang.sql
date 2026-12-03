-- KH THÁNG ĐẦU THÁNG (bản chụp cố định) — người dùng chốt 02/12/2026.
-- KH tháng lên đầu tháng, giữa tháng có phát sinh (file KHNK tháng được sửa, bảng khsx nạp lại theo bản mới). Bảng này
-- giữ bản KH tháng của LẦN NẠP ĐẦU TIÊN có tháng đó và không bao giờ ghi đè => app hiện "KH đầu tháng" + phần phát sinh
-- (KH hiện tại − KH đầu tháng); tỷ lệ % vẫn tính theo KH hiện tại (người dùng chọn).
-- Chụp: khsx_tu_file_thang.py (04_NAP_APP\nap-du-lieu-web) chạy câu INSERT bên dưới sau mỗi lần --nap. Chỉ chụp từ
-- tháng 12/2026 (các tháng trước không còn bản đầu tháng — không chụp số cuối tháng giả làm đầu tháng).
CREATE TABLE IF NOT EXISTS khsx_dau_thang (
  nam              INT NOT NULL,
  thang            INT NOT NULL,
  hex              BIGINT,
  ma_cong_trinh    TEXT,
  ten_cong_trinh   TEXT,
  xuong_chinh      TEXT,
  so_luong_kh      TEXT,
  thanh_tien_ke_hoach_num NUMERIC,   -- triệu đồng, như khsx
  chot_luc         TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS khsx_dau_thang_ky_idx ON khsx_dau_thang (nam, thang);

-- Câu chụp (tool chạy sau mỗi lần nạp; tháng đã có bản chụp thì bỏ qua):
-- INSERT INTO khsx_dau_thang (nam, thang, hex, ma_cong_trinh, ten_cong_trinh, xuong_chinh, so_luong_kh, thanh_tien_ke_hoach_num)
-- SELECT k.nam, k.thang, k.hex, k.ma_cong_trinh, k.ten_cong_trinh, k.xuong_chinh, k.so_luong_kh, k.thanh_tien_ke_hoach_num
-- FROM khsx k
-- WHERE UPPER(TRIM(k.phan_loai_kh)) LIKE '%THÁNG%' AND k.nam * 100 + k.thang >= 202612
--   AND NOT EXISTS (SELECT 1 FROM khsx_dau_thang d WHERE d.nam = k.nam AND d.thang = k.thang);
