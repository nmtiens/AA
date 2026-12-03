-- Bảng GỘP của ton_kho_vt theo (lần chốt, mã) — Module Vật tư, trang Tồn kho (v4/tong-quan, v4/ma) — 01/12/2026 (người dùng duyệt).
-- Lý do: docGoc (backend/src/routes/vtTonKho.ts) gộp lại ~185 nghìn dòng ton_kho_vt mỗi lần dựng bộ gốc (bảng băm tràn đĩa,
--   4–5 s phía DB lúc rảnh, tới 30 s lúc DB bận). Bảng gộp cộng sẵn đúng bước t0 của các câu đó.
-- 1 dòng = ("date", ma): ma = mã vật tư bỏ số 0 đầu (sqlKhoaMa, trống => NULL — giữ cả nhóm NULL để đếm lần chốt như câu cũ)
--   sl / gt = SUM numeric (giá trị TRIỆU đồng) — numeric nên cộng lại theo thứ tự nào cũng ra đúng số cũ
--   ten = MAX(ten_vat_tu), dvt = MAX(btrim(dvt)), co_gt = có dòng giá trị ≠ 0, so_x = số dòng chậm luân chuyển 'X'
-- CÂU DỰNG (INSERT … SELECT bên dưới) và câu ghi dấu là BẢN CHÉP của SQL_GOP_TON_KHO_MA / SQL_DAU_TON_KHO_MA trong
--   backend/src/routes/vtTonKho.ts — nguồn duy nhất (backend/test/vtTonKho.test.ts so khớp file này). Tool nạp
--   003_PERSONAL\13_MR_TIEN\04_NAP_APP\nap-ton-kho-vat-tu\ton_kho_vt.py (+ nap-csv-chay-tay\ton_kho_vt.py) chép y hệt và
--   dựng lại bảng gộp trong CÙNG giao dịch nạp, sau khi cập nhật table_versions 'ton_kho_vt'.
-- DẤU PHIÊN BẢN: table_versions 'ton_kho_vt_ma'.last_updated = ĐÚNG last_updated của 'ton_kho_vt' lúc dựng. Backend chỉ đọc
--   bảng gộp khi 2 giá trị bằng nhau; nạp ton_kho_vt mà không dựng lại => lệch => tự quay về câu cũ trên ton_kho_vt.
-- Chạy trên DB thật (tạo + nạp đầy đủ, vài giây); chạy lại bất cứ lúc nào để dựng lại toàn bộ:
--   psql ... -f backend/sql/2026-12-01_ton_kho_vt_ma.sql
BEGIN;
SET LOCAL statement_timeout = '600s';
SET LOCAL work_mem = '64MB';

CREATE TABLE IF NOT EXISTS ton_kho_vt_ma (
  "date"  date     NOT NULL,
  ma      text,              -- mã bỏ số 0 đầu; NULL = dòng không có mã (route bỏ qua, chỉ dùng để đếm lần chốt)
  sl      numeric  NOT NULL,
  gt      numeric  NOT NULL,  -- TRIỆU đồng
  ten     text,
  dvt     text,
  co_gt   boolean  NOT NULL,
  so_x    integer  NOT NULL
);
CREATE INDEX IF NOT EXISTS ton_kho_vt_ma_date_ma_idx ON ton_kho_vt_ma ("date", ma);

-- Nạp đầy đủ từ bảng gốc
DELETE FROM ton_kho_vt_ma;
INSERT INTO ton_kho_vt_ma ("date", ma, sl, gt, ten, dvt, co_gt, so_x)
SELECT t."date", NULLIF(ltrim(btrim(t.ma_vat_tu::text), '0'), '') AS ma,
       SUM(COALESCE(t.so_luong, 0)) AS sl, SUM(COALESCE(t.gia_tri, 0)) AS gt,
       MAX(t.ten_vat_tu) AS ten, MAX(btrim(t.dvt)) AS dvt,
       BOOL_OR(COALESCE(t.gia_tri, 0) <> 0) AS co_gt,
       (COUNT(*) FILTER (WHERE UPPER(TRIM(t.cham_luan_chuyen_tren_3_thang)) = 'X'))::int AS so_x
  FROM ton_kho_vt t
 GROUP BY 1, 2;

-- Dấu phiên bản = phiên bản ton_kho_vt đang thấy trong giao dịch này
INSERT INTO table_versions (table_name, last_updated)
SELECT 'ton_kho_vt_ma', v.last_updated FROM table_versions v WHERE v.table_name = 'ton_kho_vt'
ON CONFLICT (table_name) DO UPDATE SET last_updated = EXCLUDED.last_updated;

COMMIT;
ANALYZE ton_kho_vt_ma;
