import { createCache, cachedByVersions } from '../server/cache.js';
import { userHasPermission } from '../server/permissions.js';
import {
  LOAI_GC, chuanTenGc, loaiGiaCong, loaiGoSay, quyCachSay, sqlChuanTenGc, sqlLoaiTuChuan, sqlTachMaCtTuChuan,
} from '../server/loaiGiaCong.js';
import {
  LoiThamSo, QUYEN_VIEW, chayVt, dangKyVt, daySoThang, docKyApi, khoaKy, luiThang, sqlKhoaMa, sqlNhomTheoMa, type KyApi, type PhienBanVt,
} from '../server/vatTuChung.js';
import { BANG_GOP_TIEU_HAO, DS_SQL, KHOA_TRONG, TT_CON_CHO, congThang, laThieuBangHoacCot, sqlGopTieuHao, type Chay } from './vatTu.js';
import { sqlNguonMotLan } from './vtDatMua.js';
import { ctGiu } from './vtTonKho.js';

// ============================================================================
// VẬT TƯ · KHỐI "LOẠI GIA CÔNG" (nhóm SAP 806) — 02/12/2026, người dùng: "gia công rất đặc biệt vì nó bao gồm nhiều loại vật tư
// trong đó, tui muốn phân tích sâu thêm". Khối riêng hiện ở trang 2 Đặt – Mua, 3 Tiêu hao, 4 Tồn kho khi bộ lọc nhóm có 806.
//   GET /api/vat-tu/gc/mua   (view 2) PR 806: theo loại × tháng PR × NCC × công trình, dòng chờ về / trễ, đơn giá sấy gỗ / đá
//   GET /api/vat-tu/gc/kho?phan=ton|th   (view 3 hoặc 4) ton: tồn 806 lần chốt mới nhất (quyền view 4) · th: tiêu hao 806 24 tháng (quyền view 3)
// - Loại = loaiGiaCong(tên vật tư, NCC) (server/loaiGiaCong.ts, bản SQL sqlLoaiGiaCong cùng kết quả): PR xét cả luật theo NCC (Khung
//   gỗ của xưởng chỉ làm kim loại => Khung sắt / inox); tồn / tiêu hao không có NCC => chỉ luật tên. Mã CT = trackingno hoặc đuôi tên (CTyy-nnn); không tách được thì trackingno nguyên văn.
// - Cùng nguồn / cùng luật với trang: PR = sqlNguon (trạng thái, hạn, quy đổi đơn vị của server/heSoGiaVatTu.ts: bê tông chia đơn
//   giá, sấy gỗ ghi SL theo dm³ chia SL + tiền 1.000 => đơn giá sấy giữ đồng / m³), chỉ bỏ dòng HỦY; tiền = thanh_tien_dc
//   (đồng -> triệu). Tổng tiền dòng có PO trong 12 tháng = phần 806 của v2/mua; giá trị còn chờ (TT_CON_CHO) = phần 806 của
//   v2/tong-quan trừ 'dongThieu'. Tồn: nhóm theo mã sqlNhomTheoMa như v4 (= tonNgay['806'] lần chốt cuối). Tiêu hao: bảng gộp
//   k_nhom '806', k_loai 'TH' (261 + 262, đổi dấu) như v3.
// - "Trễ" của gia công: sqlTrangThai xếp dòng 806 có PO chưa về đủ vào 'giaCong' TRƯỚC bước xét hạn => ở đây trễ = dòng còn chờ,
//   có PO, hạn (sqlHan) < hôm nay.
// - Mảng nén theo từ điển (như v2 / v4): đổi bộ lọc CT / loại / NCC / tháng làm ở trình duyệt, không gọi lại máy chủ.
// - Không quyền giá: bỏ mọi tiền, đơn giá, NCC (bản sao SAU cache), giữ số dòng / số lượng.
// - DB ở Mỹ: lọc nhóm 806 ngay trong truy vấn con OFFSET 0 của sqlNguon (vat_tu ~31 nghìn dòng, 806 ~7 nghìn); tên chuẩn hoá
//   (translate) tính 1 lần mỗi dòng ở l0 rồi mới CASE các luật (nhắc biểu thức ở mỗi nhánh => chuẩn hoá lại mỗi nhánh); tồn đọc 1 lần
//   chốt (~5 nghìn dòng) và nhóm theo mã MATERIALIZED (không MATERIALIZED Postgres chọn vòng lặp lồng: 19 s -> 0,7 s, đo 02/12/2026).
// ============================================================================

export const NHOM_GC = '806';
/** Loại gia công gửi cho trang: [khoá, tên hiển thị] theo thứ tự ưu tiên luật */
export const DS_LOAI: Array<[string, string]> = LOAI_GC.map(l => [l.k, l.ten]);
const iLoai = new Map(LOAI_GC.map((l, i) => [l.k, i]));
const chiSoLoai = (k: unknown): number => iLoai.get(String(k)) ?? LOAI_GC.length - 1;
/** Loại có bảng đơn giá (đơn vị đồng nhất): sấy gỗ theo m³ (loại gỗ + quy cách dày), đá theo ĐVT (m² / bộ / chiếc) */
export const LOAI_CO_GIA = ['say', 'da'] as const;
/** Số tháng của bảng đơn giá và của tiêu hao (trang tự lấy 12 tháng / theo kỳ) */
export const SO_THANG_GIA = 24;
export const SO_THANG_TH = 24;
/** Đá: dòng SL ≤ 1 mà tiền từ mức này (đồng) coi là khoán trọn gói (đơn giá SET / BỘ thường 1–4 triệu, khoán 96 tr – 1,29 tỷ) */
export const DA_TRON_GOI = 50_000_000;

type N = number | null;
const so = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const soN = (v: unknown): N => (v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));
const tron = (v: N, le: number): N => (v === null ? null : Math.round(v * 10 ** le) / 10 ** le);
const tuDien = () => {
  const ds: string[] = [], m = new Map<string, number>();
  return { ds, so: (s: string): number => { let i = m.get(s); if (i === undefined) { i = ds.push(s) - 1; m.set(s, i); } return i; } };
};
/** 'YYYY-MM-DD' của tháng 'YYYY-MM' + n tháng, ngày 01 */
const dauThang = (t: string) => `${t}-01`;
/** Các tháng 'YYYY-MM' từ tháng của `tu` tới tháng của `den` */
export const dayThang = (tu: string, den: string): string[] => {
  const ra: string[] = [];
  for (let t = tu.slice(0, 7); t <= den.slice(0, 7) && ra.length < 120; t = congThang(t, 1)) ra.push(t);
  return ra;
};

/**
 * Thuộc tính so giá của 1 dòng: sấy gỗ = 'LOẠI GỖ Fxx' (TEAK F25, ASH F32…; không rõ gỗ => '?'), đá = tên đá (phần sau chữ ĐÁ /
 * SÀN ĐÁ tới dấu '_' đầu tiên: 'MINT GREEN', 'BQ6700', 'TRAVERTINE'…). Loại khác => ''.
 */
export const thuocTinhGia = (loai: string, ten: string | null | undefined): string => {
  if (loai === 'say') {
    // Thermo (sấy biến tính, giá gấp nhiều lần) và hạng gỗ AA / AB / AC tách riêng để không trộn giá
    const c = chuanTenGc(ten);
    const thermo = /(^|[^A-Z])THERMO([^A-Z]|$)/.test(c) ? 'THERMO' : '';
    const hang = /(^|[^A-Z])(AA|AB|AC|BC)([^A-Z]|$)/.exec(c)?.[2] ?? '';
    return [loaiGoSay(ten) ?? '?', thermo, hang, quyCachSay(ten) ?? ''].filter(Boolean).join(' ');
  }
  if (loai !== 'da') return '';
  const t = chuanTenGc(ten)
    .replace(/^((CC ?[&+] ?GC|CUNG CAP ?[&+]? ?GC|GIA CONG|GC)[ _.:+-]*)?/, '')
    .replace(/^(SAN DA|DA)[ _.:-]*/, '');
  const dau = t.split('_')[0].replace(/[A-Z]{2}\d{2}-\d{3}.*$/, '').trim();
  return dau.slice(0, 30) || '?';
};

// ---------------------------------------------------------------------------
// GC/MUA (view 2)
// ---------------------------------------------------------------------------
/**
 * 1 câu, quét vat_tu 1 lần (chỉ dòng nhóm 806). $1 hôm nay, $2 / $3 = đoạn ngày PR của số đặt (o), $4 / $5 = kỳ trước (truoc),
 * $6 = ngày đầu bảng đơn giá (tới $3).
 */
/** CTE chung của gc/mua và gc/loai: b (nguồn 806, $1 hôm nay) → l0 (bỏ HỦY, tên chuẩn hoá 1 lần) → l (loại, NCC, CT, tiền, trạng thái từng dòng) */
const cteGc = (): string => `b AS (${sqlNguonMotLan(`WHERE split_part(btrim(v.nhom_vt), ' - ', 1) = '${NHOM_GC}'`)}),
l0 AS MATERIALIZED (
  SELECT b.ngay_pr, b.nha_cung_cap, b.thanh_tien_dc, b.so_po, b.so_po_txt, b.tt, b.han, b.so_luong_con_lai, b.don_gia_dc, b.he_so_sl,
         b.so_luong_yeu_cau, b.dvt, b.ten_vat_tu, b.trackingno, b.ma, b.so_pr_txt, b.pr_line, b.ngay_can_vat_tu, ${sqlChuanTenGc('b.ten_vat_tu')} AS cten, ${sqlChuanTenGc('b.trackingno')} AS ctk
  FROM b WHERE b.tt <> 'huy'
),
l AS MATERIALIZED (
  SELECT ${sqlLoaiTuChuan('b.cten', 'b.nha_cung_cap')} AS lo, b.ngay_pr AS d, to_char(b.ngay_pr, 'YYYY-MM') AS t,
         NULLIF(btrim(split_part(btrim(b.nha_cung_cap), ' - ', 1)), '') AS k, btrim(b.nha_cung_cap) AS ncc_ten,
         COALESCE(${sqlTachMaCtTuChuan('b.ctk', 'b.cten')}, NULLIF(btrim(b.trackingno), ''), '${KHOA_TRONG}') AS ct,
         COALESCE(btrim(b.trackingno), '') AS tk,
         COALESCE(b.thanh_tien_dc, 0) AS tien, b.so_po IS NOT NULL AS co_po, b.so_po_txt AS po, b.tt, b.han,
         GREATEST(COALESCE(b.so_luong_con_lai, 0), 0) * COALESCE(b.don_gia_dc, 0) AS con,
         COALESCE(b.so_luong_yeu_cau, 0) AS sl, COALESCE(upper(btrim(b.dvt)), '') AS dvt, btrim(b.ten_vat_tu) AS ten,
         b.he_so_sl <> 1 AS dm3, b.ma, b.so_pr_txt AS pr, b.pr_line AS dong_pr, b.ngay_can_vat_tu AS can,
         GREATEST(COALESCE(b.so_luong_con_lai, 0), 0) AS sl_con
  FROM l0 b
)`;

export const sqlMuaGc = (): string => `
WITH ${cteGc()},
o AS (
  SELECT lo, t, k, ct, COUNT(*)::int AS n, COALESCE(SUM(tien) FILTER (WHERE co_po), 0) AS tien_po
  FROM l WHERE d >= $2::date AND d <= $3::date GROUP BY 1, 2, 3, 4
),
tr AS (
  SELECT lo, COUNT(*)::int AS n, COALESCE(SUM(tien) FILTER (WHERE co_po), 0) AS tien_po
  FROM l WHERE d >= $4::date AND d <= $5::date GROUP BY 1
),
c AS (
  SELECT lo, k, ct, COUNT(*)::int AS n, SUM(con) AS con,
         COUNT(*) FILTER (WHERE co_po AND han < $1::date)::int AS tre, COALESCE(SUM(con) FILTER (WHERE co_po AND han < $1::date), 0) AS con_tre,
         COUNT(*) FILTER (WHERE NOT co_po)::int AS chua_po, to_char(MIN(d), 'YYYY-MM-DD') AS d0
  FROM l WHERE tt IN (${DS_SQL(TT_CON_CHO)}) GROUP BY 1, 2, 3
)
SELECT json_build_object(
  'o', (SELECT json_agg(json_build_array(lo, t, k, ct, n, round((tien_po / 1e6)::numeric, 3))) FROM o),
  'truoc', (SELECT json_agg(json_build_array(lo, n, round((tien_po / 1e6)::numeric, 3))) FROM tr),
  'ctTk', (SELECT json_agg(json_build_array(ct, tks)) FROM (
             SELECT ct, array_agg(DISTINCT tk ORDER BY tk) AS tks FROM l
             WHERE (d >= $2::date AND d <= $3::date) OR tt IN (${DS_SQL(TT_CON_CHO)}) GROUP BY ct) x),
  'cho', (SELECT json_agg(json_build_array(lo, k, ct, n, round((con / 1e6)::numeric, 3), tre, round((con_tre / 1e6)::numeric, 3), chua_po, d0)) FROM c),
  'ncc', (SELECT json_agg(json_build_array(k, ten) ORDER BY k) FROM (SELECT k, MIN(ncc_ten) AS ten FROM l WHERE k IS NOT NULL GROUP BY k) x),
  'gia', (SELECT json_agg(json_build_array(lo, ten, dvt, k, to_char(d, 'YYYY-MM-DD'), po, sl, round(tien::numeric, 0)) ORDER BY d, po)
          FROM l WHERE lo IN (${DS_SQL(LOAI_CO_GIA)}) AND co_po AND sl > 0 AND tien > 0 AND d >= $6::date AND d <= $3::date),
  'quyDoiDm3', (SELECT json_build_array(COUNT(*)::int, round((COALESCE(SUM(tien) FILTER (WHERE co_po), 0) / 1e6)::numeric, 3))
                FROM l WHERE dm3 AND d >= $2::date AND d <= $3::date)
) AS kq`;

/**
 * [iLoại, iTháng (thang[]), iNCC (ncc[], 0 = chưa có NCC), iCT (ct[]), số dòng (cả dòng chưa PO), tiền dòng có PO (triệu) — như
 * số "Đặt mua" của trang]
 */
export type OMuaGc = [number, number, number, number, number, N];
/** [iLoại, số dòng, tiền dòng có PO (triệu)] — kỳ trước */
export type TruocGc = [number, number, N];
/**
 * Dòng còn chờ về (TT_CON_CHO, mọi ngày PR): [iLoại, iNCC, iCT, số dòng, giá trị còn (triệu), dòng trễ (có PO, quá hạn),
 * giá trị còn của dòng trễ (triệu), dòng chưa có PO, ngày PR cũ nhất]
 */
export type ChoGc = [number, number, number, number, N, number, N, number, string];
/** Đơn giá theo [iLoại, thuộc tính, ĐVT, iNCC, tháng PR 'YYYY-MM', Σ SL, Σ tiền (đồng), số dòng, số PO] — đơn giá = Σ tiền ÷ Σ SL */
export type GiaGc = [number, string, string, number, string, number, number, number, number];
export interface MuaGc {
  capNhat: string | null; homNay: string; coGia: boolean;
  /** [khoá, tên] theo thứ tự ưu tiên luật */
  loai: Array<[string, string]>;
  /** Đoạn ngày PR của `o` (mặc định 12 tháng tới hôm nay; có kỳ = kỳ) + kỳ trước (mặc định 12 tháng liền trước) */
  tu: string; den: string; truocTu: string; truocDen: string;
  /** Tháng PR của `o` (tăng dần) */
  thang: string[];
  /** [mã NCC, tên NCC]; phần tử 0 = ['', ''] (chưa có NCC). Không quyền giá: chỉ có phần tử 0 */
  ncc: Array<[string, string]>;
  /**
   * Mã công trình: CTyy-nnn tách từ trackingno / đuôi tên; không tách được thì trackingno nguyên văn (SDC, SUNPAN, số SO…);
   * '-' = trackingno trống và tên không có mã
   */
  ct: string[];
  /**
   * Song song ct[]: các trackingno nguyên văn (btrim; '' = trống) của dòng thuộc CT đó (dòng đặt trong đoạn + dòng chờ) — để sang
   * Dữ liệu PR/PO (lọc ct = đúng trackingno). Có '' = có dòng lấy mã CT từ tên, không lọc được bằng ct ở đó.
   */
  ctTk: string[][];
  o: OMuaGc[]; truoc: TruocGc[]; cho: ChoGc[];
  /** Bảng đơn giá: các tháng (SO_THANG_GIA tháng tới tháng của `den`) + dòng gộp (chỉ loại sấy / đá, dòng có PO, SL > 0, tiền > 0) */
  thangGia: string[]; gia: GiaGc[];
  /**
   * Dòng sấy gỗ ghi SL theo dm³ ĐÃ quy đổi về m³ (SL + tiền ÷ 1.000, server/heSoGiaVatTu.ts) trong đoạn `o`: [số dòng (cả dòng chưa
   * PO), tiền dòng có PO SAU quy đổi (triệu; không quyền giá null)] — để trang ghi chú "đã quy đổi"
   */
  quyDoiDm3: [number, N];
  /** Có lọc kỳ (kyTu…) */
  ky: KyApi | null;
}

/** Đoạn ngày của gc/mua: kỳ của trang, hoặc 12 tháng tới hôm nay (như v2/mua) + 12 tháng liền trước */
export const doanMua = (homNay: string, ky: KyApi | null) => {
  if (ky) return { tu: ky.tu, den: ky.den, truocTu: ky.truocTu, truocDen: ky.truocDen };
  const tu = dauThang(daySoThang(homNay.slice(0, 7), 12)[0]);
  return { tu, den: homNay, truocTu: luiThang(tu, 12), truocDen: new Date(Date.parse(`${tu}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10) };
};

export const ghepMuaGc = (homNay: string, capNhat: string | null, kq: Record<string, unknown>, ky: KyApi | null): MuaGc => {
  const ds = (k: string) => (kq[k] ?? []) as unknown[][];
  const d = doanMua(homNay, ky);
  const thang = dayThang(d.tu, d.den), iThang = new Map(thang.map((t, i) => [t, i]));
  const thangGia = daySoThang(d.den.slice(0, 7), SO_THANG_GIA);
  const ncc: Array<[string, string]> = [['', '']];
  const iNcc = new Map<string, number>();
  for (const x of ds('ncc')) { iNcc.set(String(x[0]), ncc.length); ncc.push([String(x[0]), String(x[1] ?? x[0])]); }
  const chiNcc = (k: unknown) => (k === null || k === undefined ? 0 : iNcc.get(String(k)) ?? 0);
  const ct = tuDien();
  const o = ds('o').flatMap((x): OMuaGc[] => {
    const t = iThang.get(String(x[1]));
    return t === undefined ? [] : [[chiSoLoai(x[0]), t, chiNcc(x[2]), ct.so(String(x[3] ?? KHOA_TRONG)), so(x[4]), soN(x[5])]];
  });
  const truoc = ds('truoc').map((x): TruocGc => [chiSoLoai(x[0]), so(x[1]), soN(x[2])]);
  const cho = ds('cho').map((x): ChoGc => [chiSoLoai(x[0]), chiNcc(x[1]), ct.so(String(x[2] ?? KHOA_TRONG)), so(x[3]), soN(x[4]), so(x[5]), soN(x[6]), so(x[7]), String(x[8] ?? '')]);
  // Đơn giá: gộp theo (loại, thuộc tính, ĐVT, NCC, tháng) ở đây vì thuộc tính (loại gỗ, quy cách, tên đá) tách bằng TS
  const g = new Map<string, GiaGc>();
  const poCua = new Map<string, Set<string>>();
  for (const x of ds('gia')) {
    const lo = String(x[0]), ten = String(x[1] ?? ''), thangPr = String(x[4]).slice(0, 7);
    // Đá khoán trọn gói (1 SET / BỘ giá hàng chục triệu trở lên: "ĐÁ CARRARA+CARRARA+MOSICA_CORRI" 1 SET = 1,29 tỷ) => thuộc tính
    // riêng, không trộn vào đơn giá / bộ của cùng tên đá
    const tronGoi = lo === 'da' && so(x[6]) <= 1 && so(x[7]) >= DA_TRON_GOI;
    const row: GiaGc = [chiSoLoai(lo), `${thuocTinhGia(lo, ten)}${tronGoi ? ' (trọn gói)' : ''}`, String(x[2] ?? ''), chiNcc(x[3]), thangPr, 0, 0, 0, 0];
    const khoa = `${row[0]}|${row[1]}|${row[2]}|${row[3]}|${row[4]}`;
    const a = g.get(khoa) ?? row;
    a[5] += so(x[6]); a[6] += so(x[7]); a[7] += 1;
    const ps = poCua.get(khoa) ?? new Set<string>();
    if (x[5] !== null && x[5] !== undefined) ps.add(String(x[5]));
    poCua.set(khoa, ps); g.set(khoa, a);
  }
  const gia = [...g.entries()].map(([khoa, a]): GiaGc => [a[0], a[1], a[2], a[3], a[4], tron(a[5], 3) ?? 0, Math.round(a[6]), a[7], poCua.get(khoa)?.size ?? 0]);
  gia.sort((a, b) => a[0] - b[0] || (a[1] < b[1] ? -1 : a[1] > b[1] ? 1 : 0) || (a[4] < b[4] ? -1 : a[4] > b[4] ? 1 : 0) || a[3] - b[3]);
  const qd = (kq.quyDoiDm3 ?? [0, 0]) as unknown[];
  const tkCua = new Map(ds('ctTk').map(x => [String(x[0] ?? KHOA_TRONG), Array.isArray(x[1]) ? x[1].map(v => String(v ?? '')) : []]));
  const ctTk = ct.ds.map(c => tkCua.get(c) ?? []);
  return {
    capNhat, homNay, coGia: true, loai: DS_LOAI, ...d, thang, ncc, ct: ct.ds, ctTk, o, truoc, cho, thangGia, gia,
    quyDoiDm3: [so(qd[0]), soN(qd[1])], ky,
  };
};

export const tinhMuaGc = async (homNay: string, capNhat: string | null, ky: KyApi | null, chay: Chay = chayVt): Promise<MuaGc> => {
  const d = doanMua(homNay, ky);
  const giaTu = dauThang(daySoThang(d.den.slice(0, 7), SO_THANG_GIA)[0]);
  const r = await chay(sqlMuaGc(), [homNay, d.tu, d.den, d.truocTu, d.truocDen, giaTu]);
  return ghepMuaGc(homNay, capNhat, (r.rows[0] as { kq: Record<string, unknown> } | undefined)?.kq ?? {}, ky);
};

/**
 * Không quyền giá: bỏ tiền, đơn giá, NCC (bản sao, không sửa cache). Dòng o / cho GỘP LẠI theo khoá không có NCC — để nguyên
 * thì số dòng trùng (loại, tháng, CT) lộ ra số NCC.
 */
export const boGiaMuaGc = (x: MuaGc): MuaGc => {
  const o = new Map<string, OMuaGc>();
  for (const r of x.o) {
    const k = `${r[0]}|${r[1]}|${r[3]}`, a = o.get(k);
    if (a) a[4] += r[4]; else o.set(k, [r[0], r[1], 0, r[3], r[4], null]);
  }
  const cho = new Map<string, ChoGc>();
  for (const r of x.cho) {
    const k = `${r[0]}|${r[2]}`, a = cho.get(k);
    if (a) { a[3] += r[3]; a[5] += r[5]; a[7] += r[7]; if (r[8] && (!a[8] || r[8] < a[8])) a[8] = r[8]; } else cho.set(k, [r[0], 0, r[2], r[3], null, r[5], null, r[7], r[8]]);
  }
  return {
    ...x, coGia: false, ncc: [['', '']], gia: [], quyDoiDm3: [x.quyDoiDm3[0], null],
    o: [...o.values()], truoc: x.truoc.map((r): TruocGc => [r[0], r[1], null]), cho: [...cho.values()],
  };
};

/** Tiền tố khoá cache; đổi khi đổi luật phân loại / công thức */
const PB = 'g3|'; // g3 = 02/12/2026 quy đổi SL sấy gỗ dm³ (nghiDm3 -> quyDoiDm3)
const cacheMua = createCache<MuaGc>(1);
const cacheMuaKy = createCache<MuaGc>(6);
/** Bản mặc định lưu chung trong DB cho máy chủ vừa mở (khoá không lấy từ tham số request); đổi số cuối khi đổi dạng / công thức */
const KHOA_CHUNG_MUA = 'vat-tu/gc/mua/3'; // 3 = 02/12/2026 quy đổi SL sấy gỗ dm³ + luật theo NCC cơ khí (khung -> ksat, tiện -> kl)
dangKyVt('gc/mua', [2], async ({ query, homNay, coGia, pb }) => {
  const ky = docKyApi(query);
  const x = ky
    ? await cachedByVersions(cacheMuaKy, `${PB}${khoaKy(ky)}`, [], () => tinhMuaGc(homNay, pb.capNhat.vat_tu, ky), `${homNay}|${pb.capNhat.vat_tu}`, '', false)
    : await cachedByVersions(cacheMua, `${PB}mua`, [], () => tinhMuaGc(homNay, pb.capNhat.vat_tu, null), `${homNay}|${pb.capNhat.vat_tu}`, KHOA_CHUNG_MUA, false);
  return coGia ? x : boGiaMuaGc(x);
});

// ---------------------------------------------------------------------------
// GC/LOAI (view 2) — chi tiết cho cửa sổ "bấm loại / bấm ô tháng" (02/12/2026, người dùng: "cần coi chi tiết, ý nghĩa khi ấn vào
// biểu đồ này là gì???? spam à" — bấm loại trước chỉ lọc chéo, không ra thông tin mới; rồi "còn cái này thì sao, không coi chi tiết
// được à" về ô bảng nhiệt tháng × loại). Trả các MÓN vật tư (theo mã, không mã thì theo tên) + DÒNG còn chờ về.
//   loai = khoá LOAI_GC hoặc '*' (mọi loại — ô "Tổng tháng"); thang = 'YYYY-MM' (tuỳ chọn): món và dòng chờ chỉ PR trong tháng
//   giao kỳ (đúng ô bấm). Không thang: món cả kỳ, dòng chờ mọi ngày PR (như khối D). Cùng CTE với gc/mua nên số
//   khớp khối A / B / D.
// ---------------------------------------------------------------------------
/** Số món / dòng chờ tối đa gửi về (loại lớn nhất ~400 dòng chờ, ~600 món / 12 tháng) */
export const MON_TOI_DA = 400;
export const DONG_TOI_DA = 1500;
/** Mọi loại (ô "Tổng tháng" của bảng nhiệt) */
export const MOI_LOAI = '*';
/**
 * $1 hôm nay, $2 / $3 đoạn ngày PR của món, $4 khoá loại ('*' = mọi loại), $5 / $6 giới hạn món / dòng chờ, $7 tháng (null = dòng chờ
 * mọi ngày PR; có = dòng chờ cũng chỉ trong $2..$3 = tháng giao kỳ, khớp ô bấm), $8 có quyền giá (không quyền: món xếp + cắt theo số
 * dòng, không theo tiền — thứ tự theo tiền cũng lộ giá)
 */
export const sqlLoaiGc = (): string => `
WITH ${cteGc()},
x AS MATERIALIZED (SELECT * FROM l WHERE $4::text = '${MOI_LOAI}' OR lo = $4::text),
xk AS MATERIALIZED (SELECT x.*, COALESCE(ma, 'T:' || ten) AS km FROM x WHERE d >= $2::date AND d <= $3::date),
-- Món = mã × loại (1 mã có thể rơi 2 loại vì luật theo NCC) => cộng theo loại đúng bằng ô bảng nhiệt
m AS (
  SELECT km, lo, MAX(ma) AS ma, (ARRAY_AGG(ten ORDER BY d DESC))[1] AS ten, MAX(dvt) AS dvt,
         COUNT(*)::int AS n, SUM(sl)::float8 AS sl, COALESCE(SUM(tien) FILTER (WHERE co_po), 0) AS tien,
         COUNT(DISTINCT k)::int AS so_ncc, COUNT(DISTINCT ct)::int AS so_ct, to_char(MAX(d), 'YYYY-MM-DD') AS d1
  FROM xk GROUP BY 1, 2
),
-- NCC chính = NCC nhiều TỔNG tiền nhất của món (không phải NCC của dòng đắt nhất)
kc AS (
  SELECT DISTINCT ON (km, lo) km, lo, k FROM (
    SELECT km, lo, k, SUM(tien) AS s FROM xk WHERE co_po AND k IS NOT NULL GROUP BY 1, 2, 3) z
  WHERE s > 0 ORDER BY km, lo, s DESC, k
),
c AS (
  SELECT pr, dong_pr, po, to_char(d, 'YYYY-MM-DD') AS d, ma, ten, ct, k, sl_con, dvt, con, to_char(han, 'YYYY-MM-DD') AS han,
         to_char(can, 'YYYY-MM-DD') AS can, co_po, COALESCE(co_po AND han < $1::date, false) AS tre, lo
  FROM x WHERE tt IN (${DS_SQL(TT_CON_CHO)}) AND ($7::text IS NULL OR (d >= $2::date AND d <= $3::date))
)
SELECT json_build_object(
  'mon', (SELECT json_agg(json_build_array(ma, ten, dvt, n, sl, round((tien / 1e6)::numeric, 3), k_chinh, so_ncc, so_ct, d1, lo) ORDER BY r) FROM (
            SELECT m.*, kc.k AS k_chinh, row_number() OVER (ORDER BY CASE WHEN $8::boolean THEN m.tien ELSE 0 END DESC, m.n DESC, m.sl DESC, m.ten, m.km, m.lo) AS r
            FROM m LEFT JOIN kc ON kc.km = m.km AND kc.lo = m.lo
            ORDER BY r LIMIT $5) y),
  'soMon', (SELECT COUNT(*)::int FROM m),
  'cho', (SELECT json_agg(json_build_array(pr, dong_pr, po, d, ma, ten, ct, k, sl_con, dvt, round((con / 1e6)::numeric, 4), han, can, co_po, lo) ORDER BY r) FROM (
            SELECT c.*, row_number() OVER (ORDER BY tre DESC, han NULLS LAST, d, pr, dong_pr) AS r FROM c ORDER BY r LIMIT $6) y),
  'soCho', (SELECT COUNT(*)::int FROM c),
  'ncc', (SELECT json_agg(json_build_array(k, ten) ORDER BY k) FROM (SELECT k, MIN(ncc_ten) AS ten FROM x WHERE k IS NOT NULL GROUP BY k) z)
) AS kq`;

/**
 * Món (= mã × loại): [mã ('' = không mã), tên mới nhất, ĐVT, số dòng PR, Σ SL, tiền dòng có PO (triệu), iNCC chính (NCC nhiều tổng
 * tiền nhất), số NCC, số CT, ngày PR gần nhất, iLoại]. Có quyền giá xếp theo tiền, không quyền theo số dòng
 */
export type MonGc = [string, string, string, number, number, N, number, number, number, string, number];
/** Dòng chờ: [số PR, dòng PR, số PO ('' = chưa PO), ngày PR, mã, tên, CT, iNCC, SL còn, ĐVT, giá trị còn (triệu), hạn PO, ngày cần, iLoại] */
export type DongChoGc = [string, string, string, string, string, string, string, number, number, string, N, string, string, number];
export interface LoaiGcCt {
  capNhat: string | null; homNay: string; coGia: boolean;
  /** khoá loại hoặc '*' */
  loai: string;
  /** đoạn ngày PR của món (= kỳ, hoặc tháng giao kỳ khi có thang) */
  tu: string; den: string;
  /** 'YYYY-MM' khi xem 1 tháng (dòng chờ chỉ PR trong tháng); null = cả kỳ / mọi ngày PR */
  thang: string | null;
  ncc: Array<[string, string]>;
  mon: MonGc[]; soMon: number;
  cho: DongChoGc[]; soCho: number;
}

/** Khoá loại hợp lệ (LOAI_GC hoặc '*') — khoá cache lấy từ đây, không lấy chuỗi tuỳ ý của request */
export const docLoaiGc = (v: unknown): string => {
  const k = String(v ?? '');
  if (k !== MOI_LOAI && !iLoai.has(k)) throw new LoiThamSo('Tham số loai không hợp lệ');
  return k;
};
/** Tháng 'YYYY-MM' (tuỳ chọn); thiếu / rỗng => null; sai dạng => lỗi 400 */
export const docThangGc = (v: unknown): string | null => {
  if (v === undefined || v === null || v === '') return null;
  const t = String(v);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(t)) throw new LoiThamSo('Tham số thang phải dạng YYYY-MM');
  return t;
};
/** Đoạn ngày PR của món: kỳ, hoặc tháng giao kỳ (tháng nằm ngoài kỳ => đoạn rỗng tu > den, câu trả 0 món) */
export const doanLoaiGc = (homNay: string, ky: KyApi | null, thang: string | null): { tu: string; den: string } => {
  const d = doanMua(homNay, ky);
  if (!thang) return { tu: d.tu, den: d.den };
  const cuoi = new Date(Date.UTC(Number(thang.slice(0, 4)), Number(thang.slice(5, 7)), 0)).toISOString().slice(0, 10);
  const tu = `${thang}-01` > d.tu ? `${thang}-01` : d.tu, den = cuoi < d.den ? cuoi : d.den;
  return { tu, den };
};

export const ghepLoaiGc = (
  homNay: string, capNhat: string | null, loai: string, tu: string, den: string, kq: Record<string, unknown>, thang: string | null = null,
): LoaiGcCt => {
  const ds = (k: string) => (kq[k] ?? []) as unknown[][];
  const ncc: Array<[string, string]> = [['', '']];
  const iNcc = new Map<string, number>();
  for (const x of ds('ncc')) { iNcc.set(String(x[0]), ncc.length); ncc.push([String(x[0]), String(x[1] ?? x[0])]); }
  const chiNcc = (k: unknown) => (k === null || k === undefined ? 0 : iNcc.get(String(k)) ?? 0);
  const chu = (v: unknown) => (v === null || v === undefined ? '' : String(v));
  const mon = ds('mon').map((x): MonGc => [
    chu(x[0]), chu(x[1]), chu(x[2]), so(x[3]), tron(so(x[4]), 3) ?? 0, soN(x[5]), chiNcc(x[6]), so(x[7]), so(x[8]), chu(x[9]), chiSoLoai(x[10]),
  ]);
  const cho = ds('cho').map((x): DongChoGc => [
    chu(x[0]), chu(x[1]), x[13] ? chu(x[2]) : '', chu(x[3]), chu(x[4]), chu(x[5]), chu(x[6]) || KHOA_TRONG, chiNcc(x[7]), tron(so(x[8]), 3) ?? 0, chu(x[9]),
    soN(x[10]), chu(x[11]), chu(x[12]), chiSoLoai(x[14]),
  ]);
  return { capNhat, homNay, coGia: true, loai, tu, den, thang, ncc, mon, soMon: so(kq.soMon), cho, soCho: so(kq.soCho) };
};

export const tinhLoaiGc = async (
  homNay: string, capNhat: string | null, loai: string, ky: KyApi | null, thang: string | null = null, coGia = true, chay: Chay = chayVt,
): Promise<LoaiGcCt> => {
  const d = doanLoaiGc(homNay, ky, thang);
  const r = await chay(sqlLoaiGc(), [homNay, d.tu, d.den, loai, MON_TOI_DA, DONG_TOI_DA, thang, coGia]);
  return ghepLoaiGc(homNay, capNhat, loai, d.tu, d.den, (r.rows[0] as { kq: Record<string, unknown> } | undefined)?.kq ?? {}, thang);
};

/** Không quyền giá: bỏ tiền, giá trị còn, NCC (bản sao) */
export const boGiaLoaiGc = (x: LoaiGcCt): LoaiGcCt => ({
  ...x, coGia: false, ncc: [['', '']],
  mon: x.mon.map((m): MonGc => [m[0], m[1], m[2], m[3], m[4], null, 0, 0, m[8], m[9], m[10]]),
  cho: x.cho.map((r): DongChoGc => [r[0], r[1], r[2], r[3], r[4], r[5], r[6], 0, r[8], r[9], null, r[11], r[12], r[13]]),
});

const cacheLoai = createCache<LoaiGcCt>(32);
dangKyVt('gc/loai', [2], async ({ query, homNay, coGia, pb }) => {
  const loai = docLoaiGc(query.loai);
  const thang = docThangGc(query.thang);
  const ky = docKyApi(query);
  // Khoá theo đoạn ngày đã tính (kỳ trước không dùng ở đây) + quyền giá (không quyền: món xếp theo số dòng — tính riêng, không cắt từ bản có giá)
  const d = doanLoaiGc(homNay, ky, thang);
  const x = await cachedByVersions(cacheLoai, `${PB}loai3|${loai}|${thang ?? 'ky'}|${d.tu}~${d.den}|${coGia ? 'g' : 'd'}`, [],
    () => tinhLoaiGc(homNay, pb.capNhat.vat_tu, loai, ky, thang, coGia), `${homNay}|${pb.capNhat.vat_tu}`, '', false);
  return coGia ? x : boGiaLoaiGc(x);
});

// ---------------------------------------------------------------------------
// GC/KHO (view 3 tiêu hao, view 4 tồn)
// ---------------------------------------------------------------------------
/** Tồn 806 ở lần chốt mới nhất, theo mã (nhóm theo mã = sqlNhomTheoMa như v4). Không tham số. */
export const sqlTonGc = (coGop: boolean): string => `
WITH c AS (SELECT MAX(t."date") AS d FROM ton_kho_vt t),
t AS MATERIALIZED (
  SELECT ${sqlKhoaMa('t.ma_vat_tu')} AS ma, t.ten_vat_tu, btrim(t.dvt) AS dvt, COALESCE(t.so_luong, 0) AS sl, COALESCE(t.gia_tri, 0) AS gt,
         NULLIF(btrim(t.ma_cong_trinh), '') AS ma_ct, NULLIF(btrim(t.ten_cong_trinh), '') AS ten_ct, t.ngay_nhap_kho_gan_nhat AS nhap
  FROM ton_kho_vt t WHERE t."date" = (SELECT d FROM c)
),
n AS MATERIALIZED (${sqlNhomTheoMa(coGop)}),
m AS (
  SELECT t.ma, MAX(t.ten_vat_tu) AS ten, MAX(t.dvt) AS dvt, SUM(t.sl)::float8 AS sl, SUM(t.gt)::float8 AS gt,
         string_agg(DISTINCT t.ma_ct, ' ') AS ma_ct, MAX(t.ten_ct) AS ten_ct, to_char(MAX(t.nhap), 'YYYY-MM-DD') AS nhap
  FROM t JOIN n ON n.ma = t.ma WHERE n.nhom = '${NHOM_GC}' GROUP BY t.ma
)
SELECT json_build_object(
  'chot', (SELECT to_char(d, 'YYYY-MM-DD') FROM c),
  'ma', (SELECT json_agg(json_build_array(ma, ten, dvt, sl, gt, ma_ct, ten_ct, nhap) ORDER BY gt DESC, ma) FROM m)
) AS kq`;

/** Tiêu hao 806 (261 + 262) theo mã × tháng × CT, tháng $1..$2. coGop = false: gộp tại chỗ từ bảng gốc (như nguonTu của v3) */
export const sqlTieuHaoGc = (coGop: boolean): string => `
WITH g AS (
  SELECT b.k_ma, b.thang, b.k_ct, b.k_dvt, b.ten_vat_tu, b.ngay_ten, b.th_gt, b.th_sl, b.sd_th
  FROM ${coGop ? BANG_GOP_TIEU_HAO : `(${sqlGopTieuHao({ where: `x.thang >= $1 AND x.thang <= $2 AND split_part(btrim(x.nhom_sap), ' - ', 1) = '${NHOM_GC}'` })})`} b
  WHERE b.k_nhom = '${NHOM_GC}' AND b.k_loai = 'TH' AND b.thang >= $1 AND b.thang <= $2
)
SELECT json_build_object(
  'ten', (SELECT json_agg(json_build_array(k_ma, ten, dvt)) FROM (
            SELECT k_ma, (ARRAY_AGG(ten_vat_tu ORDER BY ngay_ten DESC NULLS LAST, ten_vat_tu DESC NULLS LAST))[1] AS ten, MAX(k_dvt) AS dvt
            FROM g GROUP BY k_ma) x),
  'o', (SELECT json_agg(json_build_array(k_ma, thang, k_ct, gt, sl, n)) FROM (
          SELECT k_ma, thang, k_ct, SUM(th_gt)::float8 AS gt, SUM(th_sl)::float8 AS sl, SUM(sd_th)::int AS n FROM g GROUP BY 1, 2, 3) x)
) AS kq`;

/** Mã tồn 806: [mã, tên, iLoại, ĐVT, SL, giá trị (triệu; không quyền giá null), iCT, ngày nhập gần nhất] */
export type TonGc = [string, string, number, string, number, N, number, string | null];
/** Mã tiêu hao 806: [mã ('' = không mã), tên (mới nhất), iLoại, ĐVT] */
export type MaThGc = [string, string, number, string];
/** Tiêu hao: [iMã (maTh[]), iTháng (thangTh[]), iCT, giá trị (triệu; không quyền giá null), SL, số dòng chứng từ] */
export type ThGc = [number, number, number, N, number, number];
export interface KhoGc {
  capNhat: { ton_kho_vt: string | null; xuat_tieu_hao_vt: string | null }; homNay: string; coGia: boolean;
  loai: Array<[string, string]>;
  /** Mã CT ('-' = không mã / dùng chung: 'KHÔNG MÃ', 'DÙNG CHUNG', 'NHIỀU MÃ' như ctGiu của v4) */
  ct: string[];
  /** null = không có quyền view 4 (Tồn kho) */
  ton: { chot: string | null; ma: TonGc[] } | null;
  /** null = không có quyền view 3 (Tiêu hao) hoặc chưa có bảng tiêu hao */
  th: { thang: string[]; ma: MaThGc[]; o: ThGc[] } | null;
}

/** ton / th: kết quả câu; null = chưa có bảng / cột; undefined = phần không được hỏi (=> null trong KhoGc) */
export const ghepKhoGc = (
  homNay: string, pb: Pick<PhienBanVt, 'capNhat'>, ton: Record<string, unknown> | null | undefined, th: Record<string, unknown> | null | undefined,
  thangTh: string[],
): KhoGc => {
  const ct = tuDien();
  const dsTon = (ton?.ma ?? []) as unknown[][];
  const tonMa = dsTon.map((x): TonGc => {
    const ten = String(x[1] ?? '');
    return [String(x[0]), ten, chiSoLoai(loaiGiaCong(ten)), String(x[2] ?? ''), so(x[3]), tron(soN(x[4]), 3),
      ct.so(ctGiu(x[5] === null ? null : String(x[5]), x[6] === null ? null : String(x[6])).k), x[7] ? String(x[7]) : null];
  });
  let thKq: KhoGc['th'] = null;
  if (th) {
    const iThang = new Map(thangTh.map((t, i) => [t, i]));
    const ma: MaThGc[] = ((th.ten ?? []) as unknown[][]).map(x => {
      const ten = String(x[1] ?? '');
      return [x[0] === null ? '' : String(x[0]), ten, chiSoLoai(loaiGiaCong(ten)), String(x[2] ?? '')];
    });
    const iMa = new Map(ma.map((m, i) => [m[0], i]));
    const o = ((th.o ?? []) as unknown[][]).flatMap((x): ThGc[] => {
      const i = iMa.get(x[0] === null ? '' : String(x[0])), t = iThang.get(String(x[1]));
      return i === undefined || t === undefined ? [] : [[i, t, ct.so(String(x[2] ?? KHOA_TRONG)), tron(soN(x[3]), 4), tron(so(x[4]), 3) ?? 0, so(x[5])]];
    });
    thKq = { thang: thangTh, ma, o };
  }
  return {
    capNhat: { ton_kho_vt: pb.capNhat.ton_kho_vt, xuat_tieu_hao_vt: pb.capNhat.xuat_tieu_hao_vt }, homNay, coGia: true, loai: DS_LOAI,
    ct: ct.ds, ton: ton === undefined ? null : ton ? { chot: ton.chot ? String(ton.chot) : null, ma: tonMa } : { chot: null, ma: [] }, th: thKq,
  };
};

/** Chưa có bảng / cột => null (khối vẫn hiện phần còn lại) */
const thu = async <T>(f: () => Promise<T>): Promise<T | null> => {
  try { return await f(); } catch (e) { if (laThieuBangHoacCot(e)) return null; throw e; }
};
/** Phần của gc/kho: trang 4 chỉ cần tồn, trang 3 chỉ cần tiêu hao — mỗi trang 1 câu (pool Vercel 2 kết nối, trang còn tải khối khác) */
export type PhanKhoGc = 'ton' | 'th';
export const docPhanKhoGc = (v: unknown): PhanKhoGc => {
  if (v === 'ton' || v === 'th') return v;
  throw new LoiThamSo('Tham số phan phải là ton hoặc th');
};
export const tinhKhoGc = async (homNay: string, pb: PhienBanVt, phan: PhanKhoGc, chay: Chay = chayVt): Promise<KhoGc> => {
  const thangTh = daySoThang(homNay.slice(0, 7), SO_THANG_TH);
  const kq = (r: { rows: unknown[] }) => (r.rows[0] as { kq: Record<string, unknown> } | undefined)?.kq ?? {};
  if (phan === 'ton') return ghepKhoGc(homNay, pb, await thu(async () => kq(await chay(sqlTonGc(pb.coGop), []))), undefined, thangTh);
  const th = pb.coTieuHao ? await thu(async () => kq(await chay(sqlTieuHaoGc(pb.coGop), [thangTh[0], thangTh[thangTh.length - 1]]))) : null;
  return ghepKhoGc(homNay, pb, undefined, th, thangTh);
};

/** Không quyền giá: bỏ giá trị tồn / tiêu hao (bản sao) */
export const boGiaKhoGc = (x: KhoGc): KhoGc => ({
  ...x, coGia: false,
  ton: x.ton && { ...x.ton, ma: x.ton.ma.map((m): TonGc => [m[0], m[1], m[2], m[3], m[4], null, m[6], m[7]]) },
  th: x.th && { ...x.th, o: x.th.o.map((r): ThGc => [r[0], r[1], r[2], null, r[4], r[5]]) },
});
/** Cắt phần theo quyền view: tồn cần view 4, tiêu hao cần view 3 */
export const catQuyenKhoGc = (x: KhoGc, coTon: boolean, coTh: boolean): KhoGc => ({ ...x, ton: coTon ? x.ton : null, th: coTh ? x.th : null });

const cacheKho = createCache<KhoGc>(2);
/** Khoá chung theo phần (phan chỉ nhận 'ton' / 'th' nên khoá không lấy chuỗi tuỳ ý từ request) */
const KHOA_CHUNG_KHO = 'vat-tu/gc/kho/2';
dangKyVt('gc/kho', [3, 4], async ({ req, query, homNay, coGia, pb }) => {
  const phan = docPhanKhoGc(query.phan);
  const [x, coTh, coTon] = await Promise.all([
    cachedByVersions(cacheKho, `${PB}kho|${phan}`, [], () => tinhKhoGc(homNay, pb, phan), `${homNay}|${pb.khoa}`, `${KHOA_CHUNG_KHO}/${phan}`, false),
    userHasPermission(req, QUYEN_VIEW[3]),
    userHasPermission(req, QUYEN_VIEW[4]),
  ]);
  const y = catQuyenKhoGc(x, coTon, coTh);
  return coGia ? y : boGiaKhoGc(y);
});
