-- Dựng lại bảng tóm tắt danh mục vật tư (sinh từ backend/src/routes/vtDanhMuc.ts SQL_DUNG_TOM_TAT — KHÔNG sửa tay)
DELETE FROM vt_danh_muc_ma;
INSERT INTO vt_danh_muc_ma (ma, ten, nhom, dvt, po, dong, sl, sl12, tien, tien12, d0, d1, so_ncc, ncc, gn, gl, gh, so_gia, trung_vi, po12, dvt12, gl12, gh12, da_nhan, moi_dong, mo_dong, mo_cuoi, pr_dau, so_ct)
SELECT ma, ten, nhom, dvt, po, dong, sl, sl12, tien, tien12, d0, d1, so_ncc, ncc, gn, gl, gh, so_gia, trung_vi, po12, dvt12, gl12, gh12, da_nhan, moi_dong, mo_dong, mo_cuoi, pr_dau, so_ct FROM (
  WITH d AS MATERIALIZED (
  SELECT v.id, CASE WHEN v.ma_vat_tu_sap IS NULL THEN NULL ELSE (v.ma_vat_tu_sap::bigint)::text END AS ma,
         v.ten_vat_tu AS ten, COALESCE(NULLIF(split_part(btrim(v.nhom_vt), ' - ', 1), ''), '-') AS nhom, btrim(v.dvt) AS dvt, v.trang_thai_sap AS ts, v.so_pr, v.pr_line,
         v.so_po, COALESCE(v.nha_cung_cap, '') AS ncc, upper(v.trackingno) AS ct, v.ten_cong_trinh AS ten_ct, v.ngay_pr,
         v.don_gia / (CASE WHEN split_part(btrim(v.nhom_vt), ' - ', 1) IN ('117', '499') AND upper(btrim(v.dvt)) = 'M3' AND v.don_gia > 1e7 THEN 1000 ELSE 1 END) AS g, v.so_luong_da_nhan_sap AS nhan, s.tt,
         CASE WHEN v.trang_thai_sap = 'Đóng' OR s.tt IN ('tamDung', 'huy') THEN COALESCE(v.so_luong_da_nhan_sap, 0) ELSE COALESCE(v.so_luong_yeu_cau, 0) END AS q,
         (COALESCE(v.so_luong_da_nhan_sap, 0) > 0 OR (v.so_po IS NOT NULL AND NOT s.tt IN ('tamDung', 'huy'))) AS mua
  FROM (
    SELECT (q.r).*, q.he_so_sl FROM (
      SELECT CASE WHEN h.k = 1 THEN v0 ELSE jsonb_populate_record(v0, jsonb_build_object(
               'so_luong_yeu_cau', v0.so_luong_yeu_cau / h.k, 'so_luong_da_nhan_sap', v0.so_luong_da_nhan_sap / h.k, 'so_luong_con_lai', v0.so_luong_con_lai / h.k, 'thanh_tien', v0.thanh_tien / h.k)) END AS r,
             h.k AS he_so_sl
      FROM vat_tu v0 CROSS JOIN LATERAL (SELECT (CASE WHEN (split_part(btrim(v0.nhom_vt), ' - ', 1) = '806' AND upper(btrim(v0.dvt)) = 'M3' AND v0.so_luong_yeu_cau >= 100 AND btrim(regexp_replace(translate(normalize(COALESCE(v0.ten_vat_tu::text, ''), NFC), 'àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđÀÁẢÃẠĂẰẮẲẴẶÂẦẤẨẪẬÈÉẺẼẸÊỀẾỂỄỆÌÍỈĨỊÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢÙÚỦŨỤƯỪỨỬỮỰỲÝỶỸỴĐabcdefghijklmnopqrstuvwxyz	
 ', 'AAAAAAAAAAAAAAAAAEEEEEEEEEEEIIIIIOOOOOOOOOOOOOOOOOUUUUUUUUUUUYYYYYDAAAAAAAAAAAAAAAAAEEEEEEEEEEEIIIIIOOOOOOOOOOOOOOOOOUUUUUUUUUUUYYYYYDABCDEFGHIJKLMNOPQRSTUVWXYZ    '), ' +', ' ', 'g'), ' ') ~ '(^|[^A-Z])SAY([^A-Z0-9]|$)') THEN 1000 ELSE 1 END) AS k OFFSET 0) h
      OFFSET 0) q
  ) v CROSS JOIN LATERAL (SELECT CASE
    WHEN COALESCE(v.trang_thai, '') ~ '[Hh]([Ủủ][Yy]|[Uu][Ỷỷ])' OR COALESCE(v.trang_thai_sap, '') ~ '[Hh]([Ủủ][Yy]|[Uu][Ỷỷ])' THEN 'huy'
    WHEN COALESCE(v.trang_thai_sap, '') ~ '[Hh][Oo][Àà][Nn] [Tt][Hh][Àà][Nn][Hh]' THEN 'du'
    WHEN COALESCE(v.so_luong_da_nhan_sap, 0) > 0 AND COALESCE(v.so_luong_da_nhan_sap, 0) >= COALESCE(v.so_luong_yeu_cau, 0) THEN 'du'
    WHEN v.so_luong_con_lai IS NOT NULL AND v.so_luong_con_lai <= 0 AND COALESCE(v.so_luong_yeu_cau, 0) > 0 THEN 'du'
    WHEN COALESCE(v.trang_thai_sap, '') ~ '[Đđ][Óó][Nn][Gg]' OR COALESCE(v.trang_thai, '') ~ '[Nn][Hh][Ậậ][Pp] [Kk][Hh][Oo]' THEN CASE WHEN v.so_po IS NULL THEN 'dongKhongPo' ELSE 'dongThieu' END
    WHEN normalize(COALESCE(v.tinh_trang_po, ''), NFC) ~ '[Hh]([Ủủ][Yy]|[Uu][Ỷỷ])|[Tt][Ạạ][Mm] [Nn][Gg][ƯưỪừUu][Nn][Gg]|[Tt][Ạạ][Mm] [Dd][ỪừUu][Nn][Gg]|[Tt][Hh][Ầầ][Uu] [Pp][Hh][Ụụ]|[Cc][Ôô][Nn][Gg] [Tt][Rr][Ìì][Nn][Hh] [Đđ][Ãã] [Hh][Oo][Àà][Nn] [Tt][Hh][Àà][Nn][Hh]' OR btrim(normalize(COALESCE(v.team_pr_note, ''), NFC)) ~ '[Hh]([Ủủ][Yy]|[Uu][Ỷỷ])|[Tt][Ạạ][Mm] [Nn][Gg][ƯưỪừUu][Nn][Gg]|[Tt][Ạạ][Mm] [Dd][ỪừUu][Nn][Gg]|[Pp][Ee][Nn][Dd][Ii][Nn][Gg]' OR normalize(COALESCE(v.ghi_chu_tinh_trang_po, ''), NFC) ~ '[Hh]([Ủủ][Yy]|[Uu][Ỷỷ]) [Yy][Êê][Uu] [Cc][Ầầ][Uu]|[Hh]([Ủủ][Yy]|[Uu][Ỷỷ]) [Pp][Hh][Ầầ][Nn] [Cc][Òò][Nn] [Ll][Ạạ][Ii]|[Kk][Hh][Ôô][Nn][Gg] [Mm][Uu][Aa] [Nn][Ữữ][Aa]|[Tt][Ạạ][Mm] [Nn][Gg][ƯưỪừUu][Nn][Gg]|[Tt][Ạạ][Mm] [Dd][ỪừUu][Nn][Gg]' THEN 'tamDung'
    WHEN btrim(normalize(COALESCE(v.team_pr_note, ''), NFC)) ~ '[Cc][Cc][Ll][Dd]' OR normalize(COALESCE(v.tinh_trang_po, ''), NFC) ~ '[Cc][Uu][Nn][Gg] [Cc][Ấấ][Pp] [Ll][Ắắ][Pp] [Đđ][Ặặ][Tt]' THEN 'ccld'
    WHEN COALESCE(v.trang_thai, '') ~ '[Cc][Hh][Ưư][Aa] [Mm][Uu][Aa]' OR v.so_po IS NULL THEN
      CASE WHEN (btrim(normalize(COALESCE(v.team_pr_note, ''), NFC)) || ' ' || normalize(COALESCE(v.ghi_chu_tinh_trang_po, ''), NFC)) ~ '[Nn][Hh][Uu] [Cc][ẦầAa][Uu] ([Ss][Xx]|[Ss][ẢảAa][Nn] [Xx][Uu][ẤấAa][Tt])|[Dd][ÙùUu][Nn][Gg] [Tt][Rr][ƯưUu][ỚớOo][Cc] [Tt][ỒồOo][Nn] [Kk][Hh][Oo]' THEN 'choNhuCau' ELSE 'chuaMua' END
    WHEN COALESCE(v.so_luong_yeu_cau, 0) > 0 AND CASE WHEN btrim(v.sl_hang_ve_thuc_te) ~ '^-?[0-9]+([.][0-9]+)?$' THEN btrim(v.sl_hang_ve_thuc_te)::float8 ELSE 0 END >= COALESCE(v.so_luong_yeu_cau, 0) AND CASE WHEN btrim(v.sl_hang_ve_thuc_te) ~ '^-?[0-9]+([.][0-9]+)?$' THEN btrim(v.sl_hang_ve_thuc_te)::float8 ELSE 0 END <= COALESCE(v.so_luong_yeu_cau, 0) * 1.5 THEN 'du'
    WHEN btrim(normalize(COALESCE(v.team_pr_note, ''), NFC)) ~ '^[Hh][Oo][Àà][Nn] [Tt][Hh][Àà][Nn][Hh]$' THEN 'du'
    WHEN btrim(normalize(COALESCE(v.nhom_vt, ''), NFC)) ~ '^806($|[^0-9A-Za-z_])' OR btrim(normalize(COALESCE(v.team_pr_note, ''), NFC)) ~ '^[Gg][Cc]($|[^0-9A-Za-z_])|#[Gg][Ii][Aa] [Cc][Ôô][Nn][Gg]' THEN 'giaCong'
    WHEN GREATEST(v.ngay_du_kien_giao_hang_pmh_nhap, CASE WHEN btrim(v.team_pr_note) ~ '^\d{4}-((0[1-9]|1[0-2])-(0[1-9]|1\d|2[0-8])|(0[13-9]|1[0-2])-(29|30)|(0[13578]|1[02])-31)([ T]00:00(:00(\.0+)?)?)?$' THEN to_date(left(btrim(v.team_pr_note), 10), 'YYYY-MM-DD') END) < CURRENT_DATE THEN CASE WHEN (btrim(normalize(COALESCE(v.team_pr_note, ''), NFC)) || ' ' || normalize(COALESCE(v.ghi_chu_tinh_trang_po, ''), NFC)) ~ '[Nn][Hh][Uu] [Cc][ẦầAa][Uu] ([Ss][Xx]|[Ss][ẢảAa][Nn] [Xx][Uu][ẤấAa][Tt])|[Dd][ÙùUu][Nn][Gg] [Tt][Rr][ƯưUu][ỚớOo][Cc] [Tt][ỒồOo][Nn] [Kk][Hh][Oo]' THEN 'theoNhuCau' ELSE 'tre' END
    WHEN COALESCE(v.so_luong_da_nhan_sap, 0) > 0 THEN 'motPhan'
    ELSE 'dungHen'
  END AS tt OFFSET 0) s
  WHERE v.trang_thai_sap IS DISTINCT FROM 'Hủy'),
  ct AS (
    SELECT d.ma, COUNT(DISTINCT x.m[1])::int AS so
    FROM d CROSS JOIN LATERAL regexp_matches(d.ct, '[A-Z]{2}[0-9]{2}-[0-9]{2,3}', 'g') AS x(m)
    WHERE d.ma IS NOT NULL AND d.mua GROUP BY d.ma
  ), g AS (
    SELECT d.ma, COALESCE((array_agg(d.ten ORDER BY d.ngay_pr DESC NULLS LAST, d.so_pr DESC NULLS LAST, d.pr_line DESC NULLS LAST, d.id DESC) FILTER (WHERE d.mua))[1], (array_agg(d.ten ORDER BY d.ngay_pr DESC NULLS LAST, d.so_pr DESC NULLS LAST, d.pr_line DESC NULLS LAST, d.id DESC) FILTER (WHERE d.ts = 'Mở'))[1]) AS ten,
           COALESCE((array_agg(d.nhom ORDER BY d.ngay_pr DESC NULLS LAST, d.so_pr DESC NULLS LAST, d.pr_line DESC NULLS LAST, d.id DESC) FILTER (WHERE d.mua))[1], (array_agg(d.nhom ORDER BY d.ngay_pr DESC NULLS LAST, d.so_pr DESC NULLS LAST, d.pr_line DESC NULLS LAST, d.id DESC) FILTER (WHERE d.ts = 'Mở'))[1]) AS nhom, (array_agg(d.dvt ORDER BY d.ngay_pr DESC NULLS LAST, d.so_pr DESC NULLS LAST, d.pr_line DESC NULLS LAST, d.id DESC) FILTER (WHERE d.mua))[1] AS dvt,
           COUNT(DISTINCT COALESCE(d.so_po::bigint, 0)) FILTER (WHERE d.mua)::int AS po, COUNT(*) FILTER (WHERE d.mua)::int AS dong,
           COALESCE(SUM(d.q) FILTER (WHERE d.mua), 0)::float8 AS sl,
           COALESCE(SUM(d.q) FILTER (WHERE d.mua AND d.g > 0 AND d.ngay_pr >= ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - interval '12 months')::date), 0)::float8 AS sl12,
           (COALESCE(SUM(d.q * COALESCE(d.g, 0)) FILTER (WHERE d.mua), 0) / 1e6)::float8 AS tien,
           (COALESCE(SUM(d.q * d.g) FILTER (WHERE d.mua AND d.g > 0 AND d.ngay_pr >= ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - interval '12 months')::date), 0) / 1e6)::float8 AS tien12,
           to_char(MIN(d.ngay_pr) FILTER (WHERE d.mua), 'YYYY-MM-DD') AS d0, to_char(MAX(d.ngay_pr) FILTER (WHERE d.mua), 'YYYY-MM-DD') AS d1,
           COUNT(DISTINCT d.ncc) FILTER (WHERE d.mua)::int AS so_ncc, (array_agg(d.ncc ORDER BY d.ngay_pr DESC NULLS LAST, d.so_pr DESC NULLS LAST, d.pr_line DESC NULLS LAST, d.id DESC) FILTER (WHERE d.mua))[1] AS ncc,
           (array_agg(d.g ORDER BY d.ngay_pr DESC NULLS LAST, d.so_pr DESC NULLS LAST, d.pr_line DESC NULLS LAST, d.id DESC) FILTER (WHERE d.mua AND d.g > 0))[1]::float8 AS gn,
           MIN(d.g) FILTER (WHERE d.mua AND d.g > 0)::float8 AS gl, MAX(d.g) FILTER (WHERE d.mua AND d.g > 0)::float8 AS gh,
           COUNT(*) FILTER (WHERE d.mua AND d.g > 0)::int AS so_gia,
           (array_agg(d.g ORDER BY d.g) FILTER (WHERE d.mua AND d.g > 0))[(COUNT(*) FILTER (WHERE d.mua AND d.g > 0))::int / 2 + 1]::float8 AS trung_vi,
           COUNT(DISTINCT COALESCE(d.so_po::bigint, 0)) FILTER (WHERE d.mua AND d.g > 0 AND d.ngay_pr >= ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - interval '12 months')::date)::int AS po12,
           COUNT(DISTINCT COALESCE(d.dvt, '')) FILTER (WHERE d.mua AND d.g > 0 AND d.ngay_pr >= ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - interval '12 months')::date)::int AS dvt12,
           MIN(d.g) FILTER (WHERE d.mua AND d.g > 0 AND d.ngay_pr >= ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - interval '12 months')::date)::float8 AS gl12,
           MAX(d.g) FILTER (WHERE d.mua AND d.g > 0 AND d.ngay_pr >= ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - interval '12 months')::date)::float8 AS gh12,
           COALESCE(SUM(d.nhan) FILTER (WHERE d.mua), 0)::float8 AS da_nhan,
           COALESCE(bool_and(COALESCE(d.ts, '') = 'Đóng') FILTER (WHERE d.mua), false) AS moi_dong,
           COUNT(*) FILTER (WHERE d.ts = 'Mở' AND d.tt NOT IN ('tamDung', 'huy'))::int AS mo_dong,
           to_char(MAX(d.ngay_pr) FILTER (WHERE d.ts = 'Mở' AND d.tt NOT IN ('tamDung', 'huy')), 'YYYY-MM-DD') AS mo_cuoi, to_char(MIN(d.ngay_pr), 'YYYY-MM-DD') AS pr_dau
    FROM d WHERE d.ma IS NOT NULL GROUP BY d.ma
  )
  SELECT g.*, COALESCE(ct.so, 0) AS so_ct FROM g LEFT JOIN ct ON ct.ma = g.ma WHERE g.dong > 0 OR g.mo_dong > 0) x;
INSERT INTO vt_danh_muc_meta (id, moc, tv_vat_tu, cong_thuc, phu, so_ma, dung_luc)
SELECT 1, ((now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date - interval '12 months')::date, (SELECT last_updated FROM table_versions WHERE table_name = 'vat_tu'), '638eb45aefbb793b',
       (SELECT row_to_json(p) FROM (
  WITH d AS NOT MATERIALIZED (
  SELECT v.id, CASE WHEN v.ma_vat_tu_sap IS NULL THEN NULL ELSE (v.ma_vat_tu_sap::bigint)::text END AS ma,
         v.ten_vat_tu AS ten, COALESCE(NULLIF(split_part(btrim(v.nhom_vt), ' - ', 1), ''), '-') AS nhom, btrim(v.dvt) AS dvt, v.trang_thai_sap AS ts, v.so_pr, v.pr_line,
         v.so_po, COALESCE(v.nha_cung_cap, '') AS ncc, upper(v.trackingno) AS ct, v.ten_cong_trinh AS ten_ct, v.ngay_pr,
         v.don_gia / (CASE WHEN split_part(btrim(v.nhom_vt), ' - ', 1) IN ('117', '499') AND upper(btrim(v.dvt)) = 'M3' AND v.don_gia > 1e7 THEN 1000 ELSE 1 END) AS g, v.so_luong_da_nhan_sap AS nhan, s.tt,
         CASE WHEN v.trang_thai_sap = 'Đóng' OR s.tt IN ('tamDung', 'huy') THEN COALESCE(v.so_luong_da_nhan_sap, 0) ELSE COALESCE(v.so_luong_yeu_cau, 0) END AS q,
         (COALESCE(v.so_luong_da_nhan_sap, 0) > 0 OR (v.so_po IS NOT NULL AND NOT s.tt IN ('tamDung', 'huy'))) AS mua
  FROM (
    SELECT (q.r).*, q.he_so_sl FROM (
      SELECT CASE WHEN h.k = 1 THEN v0 ELSE jsonb_populate_record(v0, jsonb_build_object(
               'so_luong_yeu_cau', v0.so_luong_yeu_cau / h.k, 'so_luong_da_nhan_sap', v0.so_luong_da_nhan_sap / h.k, 'so_luong_con_lai', v0.so_luong_con_lai / h.k, 'thanh_tien', v0.thanh_tien / h.k)) END AS r,
             h.k AS he_so_sl
      FROM vat_tu v0 CROSS JOIN LATERAL (SELECT (CASE WHEN (split_part(btrim(v0.nhom_vt), ' - ', 1) = '806' AND upper(btrim(v0.dvt)) = 'M3' AND v0.so_luong_yeu_cau >= 100 AND btrim(regexp_replace(translate(normalize(COALESCE(v0.ten_vat_tu::text, ''), NFC), 'àáảãạăằắẳẵặâầấẩẫậèéẻẽẹêềếểễệìíỉĩịòóỏõọôồốổỗộơờớởỡợùúủũụưừứửữựỳýỷỹỵđÀÁẢÃẠĂẰẮẲẴẶÂẦẤẨẪẬÈÉẺẼẸÊỀẾỂỄỆÌÍỈĨỊÒÓỎÕỌÔỒỐỔỖỘƠỜỚỞỠỢÙÚỦŨỤƯỪỨỬỮỰỲÝỶỸỴĐabcdefghijklmnopqrstuvwxyz	
 ', 'AAAAAAAAAAAAAAAAAEEEEEEEEEEEIIIIIOOOOOOOOOOOOOOOOOUUUUUUUUUUUYYYYYDAAAAAAAAAAAAAAAAAEEEEEEEEEEEIIIIIOOOOOOOOOOOOOOOOOUUUUUUUUUUUYYYYYDABCDEFGHIJKLMNOPQRSTUVWXYZ    '), ' +', ' ', 'g'), ' ') ~ '(^|[^A-Z])SAY([^A-Z0-9]|$)') THEN 1000 ELSE 1 END) AS k OFFSET 0) h
      OFFSET 0) q
  ) v CROSS JOIN LATERAL (SELECT CASE
    WHEN COALESCE(v.trang_thai, '') ~ '[Hh]([Ủủ][Yy]|[Uu][Ỷỷ])' OR COALESCE(v.trang_thai_sap, '') ~ '[Hh]([Ủủ][Yy]|[Uu][Ỷỷ])' THEN 'huy'
    WHEN COALESCE(v.trang_thai_sap, '') ~ '[Hh][Oo][Àà][Nn] [Tt][Hh][Àà][Nn][Hh]' THEN 'du'
    WHEN COALESCE(v.so_luong_da_nhan_sap, 0) > 0 AND COALESCE(v.so_luong_da_nhan_sap, 0) >= COALESCE(v.so_luong_yeu_cau, 0) THEN 'du'
    WHEN v.so_luong_con_lai IS NOT NULL AND v.so_luong_con_lai <= 0 AND COALESCE(v.so_luong_yeu_cau, 0) > 0 THEN 'du'
    WHEN COALESCE(v.trang_thai_sap, '') ~ '[Đđ][Óó][Nn][Gg]' OR COALESCE(v.trang_thai, '') ~ '[Nn][Hh][Ậậ][Pp] [Kk][Hh][Oo]' THEN CASE WHEN v.so_po IS NULL THEN 'dongKhongPo' ELSE 'dongThieu' END
    WHEN normalize(COALESCE(v.tinh_trang_po, ''), NFC) ~ '[Hh]([Ủủ][Yy]|[Uu][Ỷỷ])|[Tt][Ạạ][Mm] [Nn][Gg][ƯưỪừUu][Nn][Gg]|[Tt][Ạạ][Mm] [Dd][ỪừUu][Nn][Gg]|[Tt][Hh][Ầầ][Uu] [Pp][Hh][Ụụ]|[Cc][Ôô][Nn][Gg] [Tt][Rr][Ìì][Nn][Hh] [Đđ][Ãã] [Hh][Oo][Àà][Nn] [Tt][Hh][Àà][Nn][Hh]' OR btrim(normalize(COALESCE(v.team_pr_note, ''), NFC)) ~ '[Hh]([Ủủ][Yy]|[Uu][Ỷỷ])|[Tt][Ạạ][Mm] [Nn][Gg][ƯưỪừUu][Nn][Gg]|[Tt][Ạạ][Mm] [Dd][ỪừUu][Nn][Gg]|[Pp][Ee][Nn][Dd][Ii][Nn][Gg]' OR normalize(COALESCE(v.ghi_chu_tinh_trang_po, ''), NFC) ~ '[Hh]([Ủủ][Yy]|[Uu][Ỷỷ]) [Yy][Êê][Uu] [Cc][Ầầ][Uu]|[Hh]([Ủủ][Yy]|[Uu][Ỷỷ]) [Pp][Hh][Ầầ][Nn] [Cc][Òò][Nn] [Ll][Ạạ][Ii]|[Kk][Hh][Ôô][Nn][Gg] [Mm][Uu][Aa] [Nn][Ữữ][Aa]|[Tt][Ạạ][Mm] [Nn][Gg][ƯưỪừUu][Nn][Gg]|[Tt][Ạạ][Mm] [Dd][ỪừUu][Nn][Gg]' THEN 'tamDung'
    WHEN btrim(normalize(COALESCE(v.team_pr_note, ''), NFC)) ~ '[Cc][Cc][Ll][Dd]' OR normalize(COALESCE(v.tinh_trang_po, ''), NFC) ~ '[Cc][Uu][Nn][Gg] [Cc][Ấấ][Pp] [Ll][Ắắ][Pp] [Đđ][Ặặ][Tt]' THEN 'ccld'
    WHEN COALESCE(v.trang_thai, '') ~ '[Cc][Hh][Ưư][Aa] [Mm][Uu][Aa]' OR v.so_po IS NULL THEN
      CASE WHEN (btrim(normalize(COALESCE(v.team_pr_note, ''), NFC)) || ' ' || normalize(COALESCE(v.ghi_chu_tinh_trang_po, ''), NFC)) ~ '[Nn][Hh][Uu] [Cc][ẦầAa][Uu] ([Ss][Xx]|[Ss][ẢảAa][Nn] [Xx][Uu][ẤấAa][Tt])|[Dd][ÙùUu][Nn][Gg] [Tt][Rr][ƯưUu][ỚớOo][Cc] [Tt][ỒồOo][Nn] [Kk][Hh][Oo]' THEN 'choNhuCau' ELSE 'chuaMua' END
    WHEN COALESCE(v.so_luong_yeu_cau, 0) > 0 AND CASE WHEN btrim(v.sl_hang_ve_thuc_te) ~ '^-?[0-9]+([.][0-9]+)?$' THEN btrim(v.sl_hang_ve_thuc_te)::float8 ELSE 0 END >= COALESCE(v.so_luong_yeu_cau, 0) AND CASE WHEN btrim(v.sl_hang_ve_thuc_te) ~ '^-?[0-9]+([.][0-9]+)?$' THEN btrim(v.sl_hang_ve_thuc_te)::float8 ELSE 0 END <= COALESCE(v.so_luong_yeu_cau, 0) * 1.5 THEN 'du'
    WHEN btrim(normalize(COALESCE(v.team_pr_note, ''), NFC)) ~ '^[Hh][Oo][Àà][Nn] [Tt][Hh][Àà][Nn][Hh]$' THEN 'du'
    WHEN btrim(normalize(COALESCE(v.nhom_vt, ''), NFC)) ~ '^806($|[^0-9A-Za-z_])' OR btrim(normalize(COALESCE(v.team_pr_note, ''), NFC)) ~ '^[Gg][Cc]($|[^0-9A-Za-z_])|#[Gg][Ii][Aa] [Cc][Ôô][Nn][Gg]' THEN 'giaCong'
    WHEN GREATEST(v.ngay_du_kien_giao_hang_pmh_nhap, CASE WHEN btrim(v.team_pr_note) ~ '^\d{4}-((0[1-9]|1[0-2])-(0[1-9]|1\d|2[0-8])|(0[13-9]|1[0-2])-(29|30)|(0[13578]|1[02])-31)([ T]00:00(:00(\.0+)?)?)?$' THEN to_date(left(btrim(v.team_pr_note), 10), 'YYYY-MM-DD') END) < CURRENT_DATE THEN CASE WHEN (btrim(normalize(COALESCE(v.team_pr_note, ''), NFC)) || ' ' || normalize(COALESCE(v.ghi_chu_tinh_trang_po, ''), NFC)) ~ '[Nn][Hh][Uu] [Cc][ẦầAa][Uu] ([Ss][Xx]|[Ss][ẢảAa][Nn] [Xx][Uu][ẤấAa][Tt])|[Dd][ÙùUu][Nn][Gg] [Tt][Rr][ƯưUu][ỚớOo][Cc] [Tt][ỒồOo][Nn] [Kk][Hh][Oo]' THEN 'theoNhuCau' ELSE 'tre' END
    WHEN COALESCE(v.so_luong_da_nhan_sap, 0) > 0 THEN 'motPhan'
    ELSE 'dungHen'
  END AS tt) s
  WHERE v.trang_thai_sap IS DISTINCT FROM 'Hủy')
  SELECT
    (SELECT json_agg(k ORDER BY k.nhom, k.ten, k.dvt) FROM (
       SELECT d.nhom, d.ten, d.dvt, COUNT(*)::int AS dong, array_agg(DISTINCT COALESCE(d.so_po::bigint, 0)::text) AS po,
              (SUM(d.q * COALESCE(d.g, 0)) / 1e6)::float8 AS tien, to_char(MAX(d.ngay_pr), 'YYYY-MM-DD') AS cuoi
       FROM d WHERE d.ma IS NULL AND d.mua GROUP BY 1, 2, 3) k) AS km,
    (SELECT json_agg(m) FROM (
       SELECT to_char(d.ngay_pr, 'YYYY-MM') AS thang, d.nhom, COUNT(DISTINCT d.ma)::int AS n
       FROM d WHERE d.mua AND d.ma IS NOT NULL AND d.ngay_pr IS NOT NULL GROUP BY 1, 2) m) AS mt,
    (SELECT json_agg(t) FROM (
       SELECT to_char(d.ngay_pr, 'YYYY-MM') AS thang, COUNT(*)::int AS n, to_char(MIN(d.ngay_pr), 'YYYY-MM-DD') AS dau,
              COUNT(*) FILTER (WHERE d.ma IS NOT NULL AND NOT COALESCE(d.g, 0) > 0)::int AS khong_gia
       FROM d WHERE d.mua GROUP BY 1) t) AS thang) p), (SELECT COUNT(*)::int FROM vt_danh_muc_ma), now()
ON CONFLICT (id) DO UPDATE SET moc = EXCLUDED.moc, tv_vat_tu = EXCLUDED.tv_vat_tu, cong_thuc = EXCLUDED.cong_thuc,
       phu = EXCLUDED.phu, so_ma = EXCLUDED.so_ma, dung_luc = EXCLUDED.dung_luc;
INSERT INTO table_versions (table_name, last_updated)
SELECT 'vt_danh_muc_ma', v.last_updated FROM table_versions v WHERE v.table_name = 'vat_tu'
ON CONFLICT (table_name) DO UPDATE SET last_updated = EXCLUDED.last_updated;
