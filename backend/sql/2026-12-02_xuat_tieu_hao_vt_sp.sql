-- Bảng GỘP của xuat_tieu_hao_vt theo THÁNG cho trang Vật tư · Tiêu hao "Dùng cho sản phẩm nào" (/api/vat-tu/v3/theo-sp)
--   — 02/12/2026 (người dùng duyệt).
-- Lý do: sqlTheoSp (backend/src/routes/vtTieuHaoSp.ts) gộp lại ~670 nghìn dòng bảng gốc mỗi lần tính (4–24 s, kỳ năm 6–11 s).
--   Bảng gộp cộng sẵn đúng 2 tầng g / r của câu đó, chỉ thay "năm" bằng tháng; route gộp lại theo năm / mảnh kỳ.
-- 1 dòng = (thang, m, n, d, th, l, co_hex, o): m = mã bỏ số 0 đầu, n = nhóm SAP 3 số, d = ĐVT viết hoa, th = 261/262 (xuất cho
--   lệnh) hay Z14/Z15 (hao hụt), l = phân loại nhóm SP ('-' = chưa xác định), co_hex, o = order (chỉ dòng chưa phân loại).
--   sl / gt = SUM numeric (giá trị như cột gốc, dấu đã đảo) — cộng lại theo thứ tự nào cũng ra 1 số; ten = MAX(ten_vat_tu);
--   sd = số dòng; ngay_max = MAX(ngay); so_lech = số dòng ngay NULL / khác tháng của cột thang.
-- CÂU DỰNG (trong DO … EXECUTE), câu ghi dấu là BẢN CHÉP của SQL_GOP_TIEU_HAO_SP / SQL_DAU_TIEU_HAO_SP trong
--   backend/src/routes/vtTieuHaoSp.ts — nguồn duy nhất (backend/test/vtTieuHaoSp.test.ts so khớp file này). Tool nạp
--   003_PERSONAL\13_MR_TIEN\04_NAP_APP\nap-tieu-hao-vat-tu\nap_tieu_hao.py chép y hệt và dựng lại CÁC THÁNG VỪA NẠP trong cùng
--   giao dịch nạp, sau khi cập nhật table_versions 'xuat_tieu_hao_vt'.
-- DẤU PHIÊN BẢN: table_versions 'xuat_tieu_hao_vt_sp'.last_updated = ĐÚNG last_updated của 'xuat_tieu_hao_vt' lúc dựng. Backend
--   chỉ đọc bảng gộp khi 2 giá trị bằng nhau; nạp mà không dựng lại => lệch => tự quay về câu cũ trên bảng gốc.
-- Chạy trên DB thật (tạo + nạp đầy đủ mọi tháng, ~10–20 s); chạy lại bất cứ lúc nào để dựng lại toàn bộ:
--   psql ... -f backend/sql/2026-12-02_xuat_tieu_hao_vt_sp.sql
-- Khoá chung với tool nạp (pg_advisory_xact_lock(hashtext('nap_tieu_hao')) trong ghi_file, 02/12/2026): chờ lần nạp đang chạy
--   xong rồi mới mở giao dịch (ảnh chụp mới) — không thì tool và file này cùng xoá + chèn bảng gộp => có thể trùng dòng.
SELECT pg_advisory_lock(hashtext('nap_tieu_hao'));
BEGIN;
-- 1 ảnh chụp cho cả câu dựng và câu ghi dấu: lỡ có lần nạp chen giữa thì dấu là phiên bản cũ => lệch => backend đọc bảng gốc
SET TRANSACTION ISOLATION LEVEL REPEATABLE READ;
SET LOCAL statement_timeout = '600s';
SET LOCAL work_mem = '64MB';

CREATE TABLE IF NOT EXISTS xuat_tieu_hao_vt_sp (
  thang     text     NOT NULL,  -- YYYY-MM (cột thang của bảng gốc)
  m         text,               -- mã bỏ số 0 đầu
  n         text     NOT NULL,  -- nhóm SAP 3 số ('-' = không có)
  d         text,               -- ĐVT viết hoa
  th        boolean  NOT NULL,  -- true = 261/262, false = Z14/Z15
  l         text     NOT NULL,  -- phân loại nhóm SP ('-' = chưa xác định)
  co_hex    boolean  NOT NULL,
  o         text,               -- order (chỉ dòng l = '-')
  ten       text,
  sl        numeric  NOT NULL,
  gt        numeric  NOT NULL,
  sd        integer  NOT NULL,
  ngay_max  date,
  so_lech   integer  NOT NULL
);
CREATE INDEX IF NOT EXISTS xuat_tieu_hao_vt_sp_thang_idx ON xuat_tieu_hao_vt_sp (thang);

-- Nạp đầy đủ từ bảng gốc: câu dựng theo tháng ($1 = mảng tháng) chạy cho mọi tháng có trong bảng gốc
-- (DO + EXECUTE … USING vì EXECUTE của PREPARE không nhận truy vấn con làm tham số)
DELETE FROM xuat_tieu_hao_vt_sp;
DO $dung$ BEGIN EXECUTE $cau$
INSERT INTO xuat_tieu_hao_vt_sp (thang, m, n, d, th, l, co_hex, o, ten, sl, gt, sd, ngay_max, so_lech)
WITH g AS (
    SELECT x.thang, x.ma_vat_tu AS ma, x.nhom_sap AS ns, x.dvt AS dv, x.mvt::text AS mvt, x.phan_loai_nhom_sp AS pl,
           COALESCE(btrim(x.hex) <> '', false) AS co_hex,
           CASE WHEN x.phan_loai_nhom_sp IS NULL OR btrim(x.phan_loai_nhom_sp) IN ('', '-') THEN x.order_sx::text END AS o,
           MAX(x.ten_vat_tu) AS ten, SUM(-COALESCE(x.so_luong, 0)::numeric) AS sl, SUM(-COALESCE(x.gia_tri, 0)::numeric) AS gt,
           COUNT(*) AS sd, MAX(x.ngay) AS ngay_max,
           COUNT(*) FILTER (WHERE x.ngay IS NULL OR to_char(x.ngay, 'YYYY-MM') <> x.thang) AS so_lech
      FROM xuat_tieu_hao_vt x
     WHERE x.thang = ANY($1::text[]) AND (x.mvt IN ('261','262','Z14','Z15') OR upper(btrim(x.mvt::text)) IN ('261','262','Z14','Z15'))
     GROUP BY 1, 2, 3, 4, 5, 6, 7, 8)
  SELECT g.thang, NULLIF(ltrim(btrim(g.ma::text), '0'), '') AS m, left(COALESCE(NULLIF(split_part(btrim(g.ns), ' - ', 1), ''), '-'), 3) AS n, upper(btrim(g.dv)) AS d,
         upper(btrim(g.mvt)) IN ('261','262') AS th, COALESCE(NULLIF(btrim(g.pl), ''), '-') AS l, g.co_hex,
         CASE WHEN COALESCE(NULLIF(btrim(g.pl), ''), '-') = '-' THEN COALESCE(btrim(g.o), '') END AS o,
         MAX(g.ten) AS ten, SUM(g.sl) AS sl, SUM(g.gt) AS gt, SUM(g.sd)::int AS sd, MAX(g.ngay_max) AS ngay_max, SUM(g.so_lech)::int AS so_lech
    FROM g
   GROUP BY 1, 2, 3, 4, 5, 6, 7, 8;
$cau$ USING ARRAY(SELECT DISTINCT thang FROM xuat_tieu_hao_vt WHERE thang IS NOT NULL); END $dung$;

-- Dấu phiên bản = phiên bản xuat_tieu_hao_vt đang thấy trong giao dịch này
INSERT INTO table_versions (table_name, last_updated)
SELECT 'xuat_tieu_hao_vt_sp', v.last_updated FROM table_versions v WHERE v.table_name = 'xuat_tieu_hao_vt'
ON CONFLICT (table_name) DO UPDATE SET last_updated = EXCLUDED.last_updated;

COMMIT;
SELECT pg_advisory_unlock(hashtext('nap_tieu_hao'));
ANALYZE xuat_tieu_hao_vt_sp;
