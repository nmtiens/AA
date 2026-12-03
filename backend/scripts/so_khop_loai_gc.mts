// So khớp phân loại gia công (nhóm 806) bản TS với bản SQL trên DB thật — CHỈ ĐỌC (BEGIN READ ONLY + statement_timeout, ROLLBACK).
// Chạy lại MỖI KHI đổi luật trong src/server/loaiGiaCong.ts (test node không chạy regex trên Postgres):
//   cd backend && npx tsx scripts/so_khop_loai_gc.mts
// Lấy mọi tên vật tư PR (vat_tu, kèm NCC) + tên 806 ở tiêu hao (bảng gộp) + tồn lần chốt cuối, thêm vài chuỗi khó (NFD, NBSP, tab,
// chữ thường, NCC kim loại / NCC lạ), so loaiGiaCong(tên, NCC) / loaiGiaCong(tên) / chuanTenGc / tachMaCt / maNccGc với
// sqlLoaiGiaCong(tên, NCC) / sqlLoaiGiaCong(tên) / sqlChuanTenGc / sqlTachMaCt / sqlMaNccGc. Kết thúc mã 1 nếu có lệch.
// In thêm số dòng PR 806 đổi Khung gỗ -> Khung sắt nhờ luật NCC (02/12/2026).
import 'dotenv/config';
import pg from 'pg';
import {
  chuanTenGc, loaiGiaCong, maNccGc, sqlChuanTenGc, sqlLoaiGiaCong, sqlMaNccGc, sqlTachMaCt, tachMaCt,
} from '../src/server/loaiGiaCong.js';

const c = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
await c.connect();
let lech = 0;
try {
  await c.query('BEGIN READ ONLY');
  await c.query("SET LOCAL statement_timeout = '60s'");
  // n = NCC (chỉ PR có); tồn / tiêu hao NCC NULL => chỉ luật tên
  const db = (await c.query(`SELECT DISTINCT ten_vat_tu AS t, trackingno AS k, nha_cung_cap AS n FROM vat_tu WHERE ten_vat_tu IS NOT NULL
     UNION SELECT DISTINCT ten_vat_tu, NULL, NULL FROM xuat_tieu_hao_vt_gop WHERE k_nhom = '806'
     UNION SELECT DISTINCT ten_vat_tu, ma_cong_trinh, NULL FROM ton_kho_vt WHERE "date" = (SELECT MAX("date") FROM ton_kho_vt)`)).rows as Array<{ t: string | null; k: string | null; n: string | null }>;
  const cap = new Map<string, [string | null, string | null, string | null]>();
  for (const r of db) cap.set(`${r.t}|${r.k}|${r.n}`, [r.t, r.k, r.n]);
  const kho = ['gc sấy gỗ teak f25', 'GC  SẤY\tGỖ  ASH', ' ĐÁ  MINT_CT24-067 ', 'Đá'.normalize('NFD') + ' marble', 'KHUNG SẮT', 'K.SẮT_ct25-043',
    null, '', 'ỹ ỵ Ỹ', 'ß µ ǅ', 'CCLD KÍNH', 'GC_NC KH.SẮT+KH.INOX', 'GC_BẮN GỖ+NGUỘI', 'ĐÚC COMPOSITE_SOFA', 'GC_TIỆN CHÂN BÀN GỖ', 'TIỆN TAY NẮM INOX',
    'GC_KHUNG NIGHTSTAND_500X550_CT24-067', 'TIỆN TRANG TRÍ @15_VÁCH ĐẦU G_CT26-055'];
  const nccKho = [null, '', '10001584 - CƠ KHÍ MỸ ANH', ' 10001584 - X', '10001584', '10001584- X', '10000041 - K.C.S - 2', '10001131 - STAR WOOD VINA'];
  for (const t of kho) for (const n of nccKho) cap.set(`${t}|x|${n}`, [t, 'ct25-043 ', n]);
  const ds = [...cap.values()];
  const r = await c.query(`SELECT i, ${sqlLoaiGiaCong('u.t', 'u.n')} AS l, ${sqlLoaiGiaCong('u.t')} AS l0, ${sqlChuanTenGc('u.t')} AS c,
       ${sqlTachMaCt('u.k', 'u.t')} AS ct, ${sqlMaNccGc('u.n')} AS mn
     FROM unnest($1::text[], $2::text[], $3::text[]) WITH ORDINALITY AS u(t, k, n, i)`, [ds.map(x => x[0]), ds.map(x => x[1]), ds.map(x => x[2])]);
  for (const x of r.rows as Array<{ i: string; l: string; l0: string; c: string; ct: string | null; mn: string }>) {
    const [t, k, n] = ds[Number(x.i) - 1];
    const l = loaiGiaCong(t, n), l0 = loaiGiaCong(t), cc = chuanTenGc(t), ct = tachMaCt(k, t), mn = maNccGc(n);
    if (l !== x.l || l0 !== x.l0 || cc !== x.c || ct !== x.ct || mn !== x.mn) {
      lech++;
      if (lech <= 15) console.log('LỆCH', JSON.stringify({ t, k, n, ts: [l, l0, cc, ct, mn], sql: [x.l, x.l0, x.c, x.ct, x.mn] }));
    }
  }
  console.log(`số bộ (tên, CT, NCC) ${ds.length}, lệch ${lech}`);
  // Ảnh hưởng luật NCC trên PR 806 không HỦY (tiền thô thanh_tien, triệu)
  const doi = (await c.query(`SELECT ${sqlMaNccGc('nha_cung_cap')} AS ncc, ${sqlLoaiGiaCong('ten_vat_tu', 'nha_cung_cap')} AS sang, COUNT(*)::int AS n, round((SUM(thanh_tien) / 1e6)::numeric, 1) AS tr
     FROM vat_tu WHERE split_part(btrim(nhom_vt), ' - ', 1) = '806' AND trang_thai_sap IS DISTINCT FROM 'Hủy'
       AND ${sqlLoaiGiaCong('ten_vat_tu')} <> ${sqlLoaiGiaCong('ten_vat_tu', 'nha_cung_cap')}
     GROUP BY 1, ${sqlLoaiGiaCong('ten_vat_tu', 'nha_cung_cap')} ORDER BY 3 DESC`)).rows;
  console.log('PR 806 đổi loại nhờ NCC (Khung gỗ -> ksat / tiện -> kl):', JSON.stringify(doi));
} finally {
  await c.query('ROLLBACK').catch(() => {});
  await c.end();
}
if (lech > 0) process.exitCode = 1;
