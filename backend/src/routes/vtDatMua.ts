import { createCache, cachedByVersions } from '../server/cache.js';
import { userHasPermission } from '../server/permissions.js';
import {
  LoiThamSo, QUYEN_VIEW, chayVt, dangKyVt, daySoThang, docKyApi, docThamSoMa, khoaKy, sqlKhoaMa, sqlNhomTheoMa, type PhienBanVt,
} from '../server/vatTuChung.js';
import {
  BANG_TIEU_HAO, KHOA_TRONG, chayTungDot, laThieuBangHoacCot, soThangDuDung, sqlNguon, tinhTieuHaoMa, tinhTieuHaoNhom,
  type Chay, type TieuHaoMa, type TieuHaoNhom,
} from './vatTu.js';

// ============================================================================
// VẬT TƯ · VIEW 2 — Đặt – Mua (bản mẫu người dùng duyệt 23/11/2026)
//   GET /api/vat-tu/v2/tong-quan   mọi dòng PR còn mở / đóng thiếu (nén theo từ điển) + số gộp theo nhóm × tháng
//   GET /api/vat-tu/v2/ma?ma=      1 mã: tổng dòng PR, đã về đủ, về đủ năm nay, kịp ngày cần
//
// - 1 lượt gọi trả đủ ~4,4 nghìn dòng mở: lọc nhóm / mã / trạng thái, cửa sổ dòng đều làm ở trình duyệt
//   => đổi bộ lọc không đánh thức DB. Dòng đã về đủ chỉ trả số gộp.
// - Trạng thái, hạn, hệ số giá lấy nguyên từ routes/vatTu.ts (sqlNguon). "Đang về đúng hẹn" gồm cả 'motPhan'.
// - Kịp ngày cần = dòng về đủ có ngày thực tế về ≤ ngày cần. Đúng hạn PO = về ≤ hạn (sqlHan). Chỉ bỏ dòng HỦY: từ 02/12/2026
//   tính đủ mọi nhóm như file nguồn (cả 806 Gia công, dải 4xx CCDC / thiết bị, mã đầu 800 — trước đây ẩn).
// - 27/11/2026: thêm trạng thái 'choNhuCau' (chưa PO, ghi chú về theo nhu cầu SX) vào danh sách dòng; 'ccld' / 'tamDung'
//   chỉ đếm (nam); số về theo tháng có thêm đúng hạn PO; nccNam = NCC đã giao năm nay (≥ 30 dòng) — chỉ người có quyền giá.
// - Tiền triệu đồng. Không có quyền giá: giá trị dòng, NCC, tiêu hao (tiền) không trả — cắt SAU cache bằng bản sao.
// - Cột tiêu hao / tồn / đủ dùng chỉ cho người xem được view 3 (luật cũ của /dat-mua).
// ============================================================================

/** Trạng thái đưa vào danh sách dòng; chỉ số = vị trí trong mảng `dong` */
// 02/12/2026 (người dùng: hàng gia công "vẫn nhập kho"): thêm 'giaCong' — PR gia công đã có PO, chưa về đủ — vào danh sách dòng chờ (thêm CUỐI để giữ chỉ số cũ)
export const TT_DONG = ['chuaMua', 'dungHen', 'tre', 'nhuCau', 'dongThieu', 'choNhuCau', 'giaCong'] as const;
const DOI_TT: Record<string, typeof TT_DONG[number]> = {
  chuaMua: 'chuaMua', dungHen: 'dungHen', motPhan: 'dungHen', tre: 'tre', theoNhuCau: 'nhuCau', dongThieu: 'dongThieu',
  choNhuCau: 'choNhuCau', giaCong: 'giaCong',
};
/** NCC tính % đúng hạn khi đã giao từ ngần này dòng trong năm */
export const NCC_TOI_THIEU = 30;

/** Mốc 0 của mọi số ngày trong `dong` */
export const GOC = '2020-01-01';
const soNgay = (c: string) => `(${c} - DATE '${GOC}')`;

/**
 * Dòng nguồn (sqlNguon, $1 = hôm nay) + điều kiện, trong truy vấn con OFFSET 0: Postgres không gỡ (inline) truy vấn con có
 * OFFSET => CASE trạng thái (~15 biểu thức chính quy + normalize) và hạn tính MỘT lần mỗi dòng. CTE thường bị gỡ thì mỗi chỗ
 * nhắc b.tt / b.han (lọc, chiếu, FILTER) tính lại cả CASE: quét vat_tu của tổng quan 1,6 s -> ~0,15 s (đo 01/12/2026).
 * Cùng biểu thức, cùng dòng => kết quả không đổi. Câu 1 mã (v2/ma, v2/ma-po) chỉ vài chục dòng nên giữ sqlNguon thường.
 */
export const sqlNguonMotLan = (where: string): string => `SELECT * FROM (${sqlNguon('$1::date')} ${where}) b0 OFFSET 0`;

/** 1 câu cho tất cả số của vat_tu (quét bảng đúng 1 lần). $1 hôm nay, $2 tháng đầu 'YYYY-MM-01', $3 đầu năm */
export const sqlTongQuan = (): string => `
WITH b AS (${sqlNguonMotLan('')}),
l AS MATERIALIZED (
  SELECT b.id, b.tt, b.ma_nhom, b.ma, b.so_pr_txt, b.pr_line, b.ngay_pr, b.trackingno, b.ten_vat_tu, b.dvt, b.ngay_can_vat_tu AS can, b.han,
         b.ngay_thuc_te_ve AS ve, GREATEST(COALESCE(b.so_luong_con_lai, 0), 0) AS sl, COALESCE(b.don_gia_dc, 0) AS gia, b.nha_cung_cap,
         to_char(b.ngay_pr, 'YYYY-MM') AS t_pr, to_char(b.ngay_thuc_te_ve, 'YYYY-MM') AS t_ve,
         (b.tt = 'du' AND b.ngay_thuc_te_ve >= $3::date AND b.ngay_thuc_te_ve <= $1::date) AS ve_nam
  FROM b WHERE b.tt <> 'huy'
),
d AS (
  SELECT l.*, CASE WHEN l.ma IS NULL THEN btrim(l.ten_vat_tu)
                   ELSE first_value(btrim(l.ten_vat_tu)) OVER (PARTITION BY l.ma ORDER BY l.ngay_pr DESC NULLS LAST, l.id DESC) END AS ten
  FROM l WHERE l.tt IN (${Object.keys(DOI_TT).map(t => `'${t}'`).join(',')})
),
pr AS (
  SELECT COALESCE(ma_nhom, '*') AS n, t_pr AS t,
         COUNT(*) FILTER (WHERE han <= can)::int AS du, COUNT(*) FILTER (WHERE han > can AND han - can <= 14)::int AS m1,
         COUNT(*) FILTER (WHERE han - can > 14)::int AS m2,
         percentile_cont(0.5) WITHIN GROUP (ORDER BY can - ngay_pr) AS bao,
         percentile_cont(0.5) WITHIN GROUP (ORDER BY han - ngay_pr) AS giao
  FROM l WHERE ngay_pr >= $2::date GROUP BY GROUPING SETS ((ma_nhom, t_pr), (t_pr))
),
ve AS (
  SELECT COALESCE(ma_nhom, '*') AS n, t_ve AS t, COUNT(*)::int AS c, COUNT(*) FILTER (WHERE ve <= can)::int AS kip,
         COUNT(*) FILTER (WHERE han IS NOT NULL)::int AS co_han, COUNT(*) FILTER (WHERE ve <= han)::int AS dung_han
  FROM l WHERE tt = 'du' AND ve >= $2::date AND ve <= $1::date GROUP BY GROUPING SETS ((ma_nhom, t_ve), (t_ve))
),
ncc AS (
  SELECT btrim(nha_cung_cap) AS k, COUNT(*)::int AS c, COUNT(*) FILTER (WHERE han IS NOT NULL)::int AS co_han,
         COUNT(*) FILTER (WHERE ve <= han)::int AS dung_han, COUNT(*) FILTER (WHERE ve <= can)::int AS kip,
         percentile_cont(0.5) WITHIN GROUP (ORDER BY ve - han) FILTER (WHERE ve > han) AS tre
  FROM l WHERE ve_nam AND NULLIF(btrim(nha_cung_cap), '') IS NOT NULL
  GROUP BY 1 HAVING COUNT(*) >= ${NCC_TOI_THIEU}
),
nam AS (
  SELECT COALESCE(ma_nhom, '*') AS n,
         COUNT(*) FILTER (WHERE ve_nam)::int AS c,
         COUNT(*) FILTER (WHERE ve_nam AND ve <= can)::int AS kip,
         COUNT(*) FILTER (WHERE ve_nam AND ve >= ngay_pr)::int AS c50,
         percentile_cont(0.5) WITHIN GROUP (ORDER BY ve - ngay_pr) FILTER (WHERE ve_nam AND ve >= ngay_pr) AS p50,
         COUNT(*) FILTER (WHERE ngay_pr >= $3::date AND han IS NOT NULL AND can IS NOT NULL)::int AS co_han,
         COUNT(*) FILTER (WHERE ngay_pr >= $3::date AND han > can)::int AS muon,
         COUNT(*) FILTER (WHERE tt = 'dongKhongPo')::int AS dkp,
         COUNT(*) FILTER (WHERE ve_nam AND han IS NOT NULL)::int AS co_han_ve,
         COUNT(*) FILTER (WHERE ve_nam AND ve <= han)::int AS dung_han,
         COUNT(*) FILTER (WHERE tt = 'tamDung')::int AS tam,
         COUNT(*) FILTER (WHERE tt = 'ccld')::int AS ccld,
         COUNT(*) FILTER (WHERE tt = 'du' AND ve IS NULL)::int AS du_khong_ngay
  FROM l GROUP BY GROUPING SETS ((ma_nhom), ())
)
SELECT json_build_object(
  'soMa', (SELECT COUNT(DISTINCT ma) FROM l),
  'veToi', (SELECT to_char(MAX(ve), 'YYYY-MM-DD') FROM l WHERE tt = 'du' AND ve <= $1::date),
  'pr', (SELECT json_agg(json_build_array(n, t, du, m1, m2, bao, giao)) FROM pr),
  've', (SELECT json_agg(json_build_array(n, t, c, kip, co_han, dung_han)) FROM ve),
  'nam', (SELECT json_agg(json_build_array(n, c, kip, c50, p50, co_han, muon, dkp, co_han_ve, dung_han, tam, ccld, du_khong_ngay)) FROM nam),
  'ncc', (SELECT json_agg(json_build_array(k, c, co_han, dung_han, kip, tre)) FROM ncc),
  'dong', (SELECT json_agg(json_build_array(so_pr_txt, pr_line, ${soNgay('ngay_pr')}, ma, ten, ma_nhom, NULLIF(btrim(trackingno), ''), ${soNgay('can')}, ${soNgay('han')},
             round(sl::numeric, 3), COALESCE(btrim(dvt), ''), round((sl * gia / 1e6)::numeric, 2), tt, COALESCE(btrim(nha_cung_cap), ''), CASE WHEN gia > 0 THEN 0 ELSE 1 END)
             ORDER BY ngay_pr, id) FROM d)
) AS kq`;

type N = number | null;
/** [PR, dòng, ngày PR, iMã, iNhóm, iCT, ngày cần, hạn, SL còn, iĐVT, giá trị còn (triệu), iTrạng thái, iNCC, chưa có giá, về một phần] */
export type DongV2 = [string | null, N, N, number, number, number, N, N, number, number, N, number, number, 0 | 1, 0 | 1];
/** [mã ('' = chưa có mã), tên, tiêu hao TB 3 tháng (triệu), tồn, ĐVT tồn, đủ dùng (tháng)] */
export type MaV2 = [string, string, N, N, string, N];
export interface TongQuanV2 {
  capNhat: string | null; homNay: string; coGia: boolean; goc: string; soMa: number;
  /** Ngày về đủ mới nhất; ngày chốt tồn; 3 tháng tính tiêu hao; dòng xuất ghi ngày tương lai */
  veToi: string | null; tonChot: string | null; thangTb3: string[]; xuatTuongLai: { soDong: number; ngay: string } | null;
  /** 12 tháng, tháng cuối chưa hết */
  thang: string[];
  nhomD: string[]; ct: string[]; dvt: string[]; ncc: string[]; ma: MaV2[]; dong: DongV2[];
  /** nhóm ('*' = toàn kho) -> tháng PR -> [hạn ≤ ngày cần, muộn 1–14, muộn > 14, trung vị báo trước, trung vị PR → hạn] */
  pr: Record<string, Record<string, [number, number, number, N, N]>>;
  /** nhóm -> tháng về -> [về đủ, kịp ngày cần, có hạn PO, về ≤ hạn PO] */
  ve: Record<string, Record<string, [number, number, number, number]>>;
  /**
   * nhóm -> năm nay [về đủ, kịp, n để tính trung vị, trung vị PR → về, PR có hạn, hạn muộn hơn ngày cần, đóng không PO (mọi năm),
   * về đủ có hạn PO, về ≤ hạn PO, tạm dừng (mọi năm), CCLD (mọi năm), về đủ không ghi ngày về (mọi năm)]
   */
  nam: Record<string, [number, number, number, N, number, number, number, number, number, number, number, number]>;
  /** NCC đã giao năm nay ≥ NCC_TOI_THIEU dòng: [tên NCC (như ncc[]), về đủ, có hạn PO, về ≤ hạn PO, kịp ngày cần, trung vị ngày trễ của dòng trễ]. Không quyền giá: [] */
  nccNam: Array<[string, number, number, number, number, N]>;
  /** nhóm -> [tiêu hao TB 3 tháng (triệu), đủ dùng (tháng, theo giá trị)]. Không quyền giá: [null, null] */
  th: Record<string, [N, N]>;
  /** Tồn (triệu) của mã chưa gắn nhóm */
  tonKhongNhom: N;
}

/** Từ điển chuỗi -> chỉ số */
const tuDien = () => {
  const ds: string[] = [], m = new Map<string, number>();
  return { ds, so: (s: string): number => { let i = m.get(s); if (i === undefined) { i = ds.push(s) - 1; m.set(s, i); } return i; } };
};
const so = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const soN = (v: unknown): N => (v === null || v === undefined || !Number.isFinite(Number(v)) ? null : Number(v));
const tron = (v: N, le: number): N => (v === null ? null : Math.round(v * 10 ** le) / 10 ** le);

/** Nén dòng thô của SQL (15 ô) thành mảng chỉ số */
export const nenDong = (tho: unknown[][]) => {
  const nhomD = tuDien(), ct = tuDien(), dvt = tuDien(), ncc = tuDien(), khoaMa = tuDien();
  const ma: Array<[string, string]> = [];
  const dong = tho.map((x): DongV2 => {
    const m = String(x[3] ?? ''), ten = String(x[4] ?? '');
    const i = khoaMa.so(`${m}|${ten}`);
    if (i === ma.length) ma.push([m, ten]);
    return [
      x[0] === null ? null : String(x[0]), soN(x[1]), soN(x[2]), i, nhomD.so(String(x[5] ?? KHOA_TRONG)), ct.so(String(x[6] ?? '')), soN(x[7]), soN(x[8]),
      so(x[9]), dvt.so(String(x[10] ?? '')), so(x[11]), TT_DONG.indexOf(DOI_TT[String(x[12])]), ncc.so(String(x[13] ?? '')),
      x[14] ? 1 : 0, x[12] === 'motPhan' ? 1 : 0,
    ];
  });
  return { nhomD: nhomD.ds, ct: ct.ds, dvt: dvt.ds, ncc: ncc.ds, ma, dong };
};

/** Chưa có bảng / cột của nguồn phụ => null, không làm hỏng Đặt – Mua */
const thu = async <T>(f: () => Promise<T>): Promise<T | null> => {
  try { return await f(); } catch (e) { if (laThieuBangHoacCot(e)) return null; throw e; }
};

const docTonNhom = async (coGop: boolean, chay: Chay) => {
  const r = await chay(
    `WITH c AS (SELECT MAX(x."date") AS d FROM ton_kho_vt x), n AS (${sqlNhomTheoMa(coGop)})
     SELECT COALESCE(n.nhom, '${KHOA_TRONG}') AS nhom, to_char(MAX(c.d), 'YYYY-MM-DD') AS chot, SUM(COALESCE(t.gia_tri, 0)) AS gt
     FROM ton_kho_vt t JOIN c ON t."date" = c.d LEFT JOIN n ON n.ma = ${sqlKhoaMa('t.ma_vat_tu')}
     GROUP BY 1`, []);
  const gt = new Map<string, number>();
  let chot: string | null = null;
  for (const x of r.rows as Array<Record<string, unknown>>) { gt.set(String(x.nhom), so(x.gt)); chot = x.chot ? String(x.chot) : chot; }
  return { gt, chot };
};
const docXuatTuongLai = async (homNay: string, chay: Chay) => {
  const r = await chay(
    `SELECT COUNT(*)::int AS n, to_char(MAX(x.ngay), 'YYYY-MM-DD') AS d FROM ${BANG_TIEU_HAO} x WHERE x.thang >= $1 AND x.ngay > $2::date`,
    [homNay.slice(0, 7), homNay]);
  const x = r.rows[0] as Record<string, unknown> | undefined;
  return x && so(x.n) > 0 ? { soDong: so(x.n), ngay: String(x.d) } : null;
};

export const tinhTongQuanV2 = async (homNay: string, pb: PhienBanVt, chay: Chay = chayVt): Promise<TongQuanV2> => {
  const thang = daySoThang(homNay.slice(0, 7), 12);
  let thNhom: TieuHaoNhom | null = null, ton: Awaited<ReturnType<typeof docTonNhom>> | null = null;
  let tuongLai: TongQuanV2['xuatTuongLai'] = null;
  // 2 nhánh song song (hàm Vercel 2 kết nối; câu thừa tự xếp hàng ở pool). 01/12/2026: trước chạy nối đuôi câu chính -> tiêu
  // hao mã -> 3 câu phụ; các câu phụ không cần kết quả câu chính nên chạy cùng lúc với nó.
  //   nhánh 1: câu chính -> tiêu hao + tồn theo mã (cần danh sách mã của câu chính)
  //   nhánh 2: tồn theo nhóm (câu phụ lâu nhất, đi trước) -> tiêu hao theo nhóm -> dòng xuất ghi ngày tương lai
  const [{ kq, maTho, nen, thMa }] = await Promise.all([
    (async () => {
      const r = await chay(sqlTongQuan(), [homNay, `${thang[0]}-01`, `${homNay.slice(0, 4)}-01-01`]);
      const kq = (r.rows[0] as { kq: Record<string, unknown> }).kq;
      const { ma: maTho, ...nen } = nenDong((kq.dong ?? []) as unknown[][]);
      const maCo = [...new Set(maTho.map(m => m[0]).filter(Boolean))];
      const thMa = pb.coTieuHao ? await thu<TieuHaoMa>(() => tinhTieuHaoMa(maCo, [], chay, pb.coGop)) : null;
      return { kq, maTho, nen, thMa };
    })(),
    chayTungDot([
      async () => { ton = await thu(() => docTonNhom(pb.coGop, chay)); },
      async () => { if (pb.coTieuHao) thNhom = await thu(() => tinhTieuHaoNhom([], chay, pb.coGop)); },
      async () => { if (pb.coTieuHao) tuongLai = await thu(() => docXuatTuongLai(homNay, chay)); },
    ], 1),
  ]);
  return ghepTongQuan({ homNay, pb, thang, kq, maTho, nen, thMa, thNhom, ton, tuongLai });
};

type Nen = Omit<ReturnType<typeof nenDong>, 'ma'>;
const ghepTongQuan = ({ homNay, pb, thang, kq, maTho, nen, thMa, thNhom, ton, tuongLai }: {
  homNay: string; pb: PhienBanVt; thang: string[]; kq: Record<string, unknown>; maTho: Array<[string, string]>; nen: Nen;
  thMa: TieuHaoMa | null; thNhom: TieuHaoNhom | null; ton: { gt: Map<string, number>; chot: string | null } | null; tuongLai: TongQuanV2['xuatTuongLai'];
}): TongQuanV2 => {
  const ds = (k: string) => (kq[k] ?? []) as unknown[][];
  const pr: TongQuanV2['pr'] = {}, ve: TongQuanV2['ve'] = {}, nam: TongQuanV2['nam'] = {}, th: TongQuanV2['th'] = {};
  for (const x of ds('pr')) (pr[String(x[0])] ??= {})[String(x[1])] = [so(x[2]), so(x[3]), so(x[4]), soN(x[5]), soN(x[6])];
  for (const x of ds('ve')) (ve[String(x[0])] ??= {})[String(x[1])] = [so(x[2]), so(x[3]), so(x[4]), so(x[5])];
  for (const x of ds('nam')) {
    nam[String(x[0])] = [so(x[1]), so(x[2]), so(x[3]), soN(x[4]), so(x[5]), so(x[6]), so(x[7]), so(x[8]), so(x[9]), so(x[10]), so(x[11]), so(x[12])];
  }
  const nccNam: TongQuanV2['nccNam'] = ds('ncc').map(x => [String(x[0]), so(x[1]), so(x[2]), so(x[3]), so(x[4]), tron(soN(x[5]), 1)]);
  nccNam.sort((a, b) => b[1] - a[1]);
  for (const n of nen.nhomD) {
    const t = thNhom ? thNhom.gt.get(n) ?? 0 : null, k = ton?.gt.get(n) ?? 0;
    // Nhóm chưa gắn: tồn và tiêu hao là các mã khác nhau nên không chia
    th[n] = [tron(t, 2), n !== KHOA_TRONG && t !== null && t >= 1 && k > 0 ? tron(k / t, 2) : null];
  }
  return {
    capNhat: pb.capNhat.vat_tu, homNay, coGia: true, goc: GOC, soMa: so(kq.soMa), veToi: kq.veToi ? String(kq.veToi) : null,
    tonChot: ton?.chot ?? null, thangTb3: thNhom?.thangTb3 ?? [], xuatTuongLai: tuongLai, thang, ...nen,
    ma: maTho.map(([m, ten]): MaV2 => {
      const t = m ? thMa?.ma.get(m) : undefined;
      if (!t) return [m, ten, null, null, '', null];
      const duDung = t.ton ? soThangDuDung(t.ton, t.dvtTon, t.soDvt > 1 ? null : t.sl, t.dvt) : null;
      return [m, ten, tron(t.gt, 2), tron(t.ton, 3), t.dvtTon ?? '', tron(duDung, 2)];
    }),
    pr, ve, nam, nccNam, th, tonKhongNhom: tron(ton?.gt.get(KHOA_TRONG) ?? null, 1),
  };
};

/**
 * Bản cho người không có quyền giá: bỏ giá trị dòng, NCC, tiêu hao / tồn bằng tiền (bản sao, không sửa cache).
 * Đủ dùng của NHÓM tính theo giá trị (tồn triệu ÷ tiêu hao triệu) nên cũng bỏ: giữ lại thì chia ngược với tồn nhóm ở mục 4 ra
 * tiêu hao bằng tiền (27/11/2026). Đủ dùng của MÃ tính theo số lượng (cùng ĐVT) nên giữ.
 */
export const boGiaV2 = (x: TongQuanV2): TongQuanV2 => ({
  ...x, coGia: false, ncc: [''], nccNam: [], tonKhongNhom: null,
  dong: x.dong.map((d): DongV2 => { const y: DongV2 = [...d]; y[10] = null; y[12] = 0; return y; }),
  ma: x.ma.map((m): MaV2 => [m[0], m[1], null, m[3], m[4], m[5]]),
  th: Object.fromEntries(Object.keys(x.th).map((n): [string, [N, N]] => [n, [null, null]])),
});
/** Người không xem được view 3: bỏ tiêu hao, tồn, đủ dùng */
export const boTieuHaoV2 = (x: TongQuanV2): TongQuanV2 => ({
  ...x, thangTb3: [], xuatTuongLai: null, tonChot: null, tonKhongNhom: null, th: {}, ma: x.ma.map((m): MaV2 => [m[0], m[1], null, null, '', null]),
});

/** Tiền tố khoá bộ nhớ mọi API view 2: đổi khi đổi công thức (02/12/2026 bỏ ẩn 806 / 4xx / mã 800 -> 'b2|') */
const PB = 'b4|'; // b4 = 02/12/2026 quy đổi SL sấy gỗ dm³ (heSoGiaVatTu); b3 = 02/12/2026 thêm dòng chờ 'giaCong'
const cacheTongQuan = createCache<TongQuanV2>(1);
/** Bản đủ lưu chung trong DB (api_result_cache) cho máy chủ vừa mở; đổi số cuối khi đổi dạng / công thức kết quả */
const KHOA_CHUNG = 'vat-tu/v2/tong-quan/5'; // 5 = 02/12/2026 quy đổi SL sấy gỗ dm³; 4 = 02/12/2026 thêm dòng chờ 'giaCong'
dangKyVt('v2/tong-quan', [2], async ({ req, homNay, coGia, pb }) => {
  const [x, coTH] = await Promise.all([
    cachedByVersions(cacheTongQuan, `${PB}v2`, [], () => tinhTongQuanV2(homNay, pb), `${homNay}|${pb.khoa}`, KHOA_CHUNG, false),
    userHasPermission(req, QUYEN_VIEW[3]),
  ]);
  const y = coTH ? x : boTieuHaoV2(x);
  return coGia ? y : boGiaV2(y);
});

/** Lịch sử 1 mã: chỉ số đếm, không có tiền / NCC */
export interface LichSuMaV2 { ma: string; ten: string | null; soDong: number; veDu: number; veNam: number; kip: number }
const cacheMa = createCache<LichSuMaV2>(200);
export const tinhLichSuMa = async (ma: string, homNay: string, chay: Chay = chayVt): Promise<LichSuMaV2> => {
  const veNam = `b.tt = 'du' AND b.ngay_thuc_te_ve >= $3::date AND b.ngay_thuc_te_ve <= $1::date`;
  const r = await chay(
    `WITH b AS (${sqlNguon('$1::date', 'v0.ma_vat_tu_sap = $2::float8')})
     SELECT COUNT(*)::int AS c, (ARRAY_AGG(b.ten_vat_tu ORDER BY b.ngay_pr DESC NULLS LAST, b.id DESC))[1] AS ten,
            COUNT(*) FILTER (WHERE b.tt = 'du')::int AS du, COUNT(*) FILTER (WHERE ${veNam})::int AS nam,
            COUNT(*) FILTER (WHERE ${veNam} AND b.ngay_thuc_te_ve <= b.ngay_can_vat_tu)::int AS kip
     FROM b WHERE b.tt <> 'huy'`, [homNay, ma, `${homNay.slice(0, 4)}-01-01`]);
  const x = r.rows[0] as Record<string, unknown>;
  return { ma, ten: x.ten ? String(x.ten) : null, soDong: so(x.c), veDu: so(x.du), veNam: so(x.nam), kip: so(x.kip) };
};
dangKyVt('v2/ma', [2], async ({ query, homNay, pb }) => {
  const ds = docThamSoMa(query.ma, 1);
  if (!ds || ds.length !== 1) throw new LoiThamSo('Mã vật tư không hợp lệ');
  const [ma] = ds;
  if (!/^\d{1,15}$/.test(ma)) return { ma, ten: null, soDong: 0, veDu: 0, veNam: 0, kip: 0 } satisfies LichSuMaV2;
  return cachedByVersions(cacheMa, `${PB}${ma}`, [], () => tinhLichSuMa(ma, homNay), `${homNay}|${pb.capNhat.vat_tu}`, '', false);
});

// ============================================================================
// ĐẶT MUA 12 THÁNG (thiết kế lại 30/11/2026 quanh 5 câu: mua gì · NCC là ai · giao đúng hẹn · hay mua nhất · biến động giá)
//   GET /api/vat-tu/v2/mua          số gộp 12 tháng lăn theo ngày PR (dòng có PO), NCC 12 tháng, giá theo đợt, chỉ số giá theo quý
//   GET /api/vat-tu/v2/ma-po?ma=    các PO của 1 mã trong 8 quý (lịch sử giá)
// - Cửa sổ: tháng PR từ thang[0] (12 tháng, tháng cuối chưa hết) tới hôm nay; không có ngày PO nên "tháng mua" = tháng PR.
// - Tiền = giá trị đặt (SL yêu cầu × đơn giá đã chỉnh hệ số bê tông, sqlNguon), đồng -> triệu. daNhan = phần đã nhận (SL nhận ≤ SL yêu cầu).
// - Khoá NCC = phần mã trước ' - ' (tên là chuỗi gõ tay). Giao hàng NCC: dòng về đủ có ngày về trong cửa sổ (không theo ngày PR) —
//   đúng hạn PO = về ≤ hạn (sqlHan: hạn PMH, lùi theo ngày ghi trong Team PR note), kịp ngày cần = về ≤ ngày cần.
// - Đợt mua = 1 PO của 1 mã: giá = Σ thành tiền ÷ Σ SL (bình quân theo SL trong PO), ngày = ngày PR nhỏ nhất của PO.
// - Chỉ số giá theo quý (8 quý): giá đợt ÷ trung vị giá của mã trong 8 quý, bình quân theo tiền, ×100; chỉ mã ≥ 2 đợt, bỏ tỉ lệ ngoài [1/3, 3].
// - Không quyền giá: bỏ mọi tiền, đơn giá, NCC, giá theo đợt, chỉ số giá (bản sao SAU cache) — xếp theo số PO.
// ============================================================================
/** Nhóm có chỉ số giá theo quý (đủ PO mỗi quý; khảo sát 30/11/2026) */
export const NHOM_CHI_SO = ['101', '102', '105', '106', '111', '115'] as const;
/** Nhóm không so giá theo đợt: kính tính theo TẤM, giá phụ thuộc kích thước cắt */
export const NHOM_BO_GIA = ['110'];
export const SO_QUY = 8;

/** 'YYYY-MM-DD' -> 'YYYY-Qn' */
export const quyCua = (ngay: string): string => `${ngay.slice(0, 4)}-Q${Math.floor((Number(ngay.slice(5, 7)) - 1) / 3) + 1}`;
/** n quý tới quý của `ngay` (cũ -> mới) + ngày đầu quý đầu */
export const dayQuy = (ngay: string, n = SO_QUY): { quy: string[]; tu: string } => {
  const y = Number(ngay.slice(0, 4)), q = Math.floor((Number(ngay.slice(5, 7)) - 1) / 3);
  const quy = Array.from({ length: n }, (_, i) => {
    const k = y * 4 + q - (n - 1 - i);
    return `${Math.floor(k / 4)}-Q${(k % 4) + 1}`;
  });
  const k0 = y * 4 + q - (n - 1);
  return { quy, tu: `${Math.floor(k0 / 4)}-${String((k0 % 4) * 3 + 1).padStart(2, '0')}-01` };
};

/**
 * $1 hôm nay, $2 ngày đầu 12 tháng, $3 ngày đầu 8 quý (chỉ số giá + lịch sử)
 * Tên / nhóm / ĐVT của mã (gm) lấy theo dòng mới nhất: ngày PR, số PO, rồi id. Thiếu id thì 2 dòng cùng PO cùng ngày PR khác tên
 * (vd vat_tu 5350/5351) cho tên tuỳ kế hoạch truy vấn của Postgres (01/12/2026 thêm id DESC, như first_value ở sqlTongQuan).
 */
export const sqlMua = (): string => `
WITH b AS (${sqlNguonMotLan('WHERE v.so_po IS NOT NULL AND (v.ngay_pr >= LEAST($2::date, $3::date) OR v.ngay_thuc_te_ve >= $2::date)')}),
l AS MATERIALIZED (
  SELECT b.ma_nhom AS n, b.ma, b.so_po_txt AS po, b.ngay_pr AS d, btrim(b.ten_vat_tu) AS ten, COALESCE(upper(btrim(b.dvt)), '') AS dvt,
         NULLIF(btrim(b.trackingno), '') AS ct, NULLIF(btrim(split_part(btrim(b.nha_cung_cap), ' - ', 1)), '') AS k, btrim(b.nha_cung_cap) AS ncc_ten,
         COALESCE(b.thanh_tien_dc, 0) AS tien, COALESCE(b.so_luong_yeu_cau, 0) AS sl,
         LEAST(GREATEST(COALESCE(b.so_luong_da_nhan_sap, 0), 0), GREATEST(COALESCE(b.so_luong_yeu_cau, 0), 0)) * COALESCE(b.don_gia_dc, 0) AS da_nhan,
         b.tt, b.han, b.ngay_can_vat_tu AS can, b.ngay_thuc_te_ve AS ve, b.id
  FROM b WHERE b.tt <> 'huy'
),
m AS MATERIALIZED (SELECT * FROM l WHERE d >= $2::date AND d <= $1::date),
p AS MATERIALIZED (
  SELECT ma, po, MIN(n) AS n, MIN(d) AS d, SUM(tien) AS t, SUM(sl) AS s, MIN(k) AS k
  FROM l WHERE ma IS NOT NULL AND d >= $3::date AND d <= $1::date GROUP BY ma, po
),
pm AS (SELECT * FROM p WHERE d >= $2::date AND s > 0 AND t > 0),
nh AS (
  SELECT COALESCE(n, '*') AS n, SUM(tien) AS tien, COUNT(DISTINCT po)::int AS so_po, COUNT(DISTINCT ma)::int AS so_ma, COUNT(*)::int AS so_dong,
         SUM(da_nhan) AS da_nhan, COUNT(DISTINCT k)::int AS so_ncc,
         COUNT(*) FILTER (WHERE ma IS NULL)::int AS km_dong, COALESCE(SUM(tien) FILTER (WHERE ma IS NULL), 0) AS km_tien
  FROM m GROUP BY GROUPING SETS ((n), ())
),
th AS (
  SELECT COALESCE(n, '*') AS n, to_char(d, 'YYYY-MM') AS t, SUM(tien) AS tien, COUNT(DISTINCT po)::int AS so_po
  FROM m GROUP BY GROUPING SETS ((n, 2), (2))
),
gm AS (
  SELECT ma, (ARRAY_AGG(ten ORDER BY d DESC, po DESC, id DESC))[1] AS ten, (ARRAY_AGG(n ORDER BY d DESC, po DESC, id DESC))[1] AS n,
         (ARRAY_AGG(dvt ORDER BY d DESC, po DESC, id DESC))[1] AS dvt, COUNT(DISTINCT po)::int AS so_po, COUNT(*)::int AS so_dong,
         COUNT(DISTINCT ct)::int AS so_ct, COUNT(DISTINCT k)::int AS so_ncc, SUM(tien) AS tien, SUM(sl) AS sl
  FROM m WHERE ma IS NOT NULL GROUP BY ma
),
cuoi AS (SELECT DISTINCT ON (ma) ma, t / s AS gia FROM pm ORDER BY ma, d DESC, po DESC),
mk AS (SELECT ma, k, COUNT(DISTINCT po)::int AS so_po, SUM(tien) AS tien FROM m WHERE ma IS NOT NULL AND k IS NOT NULL GROUP BY ma, k),
mkc AS (SELECT DISTINCT ON (ma) ma, k FROM mk ORDER BY ma, tien DESC, k),
nk AS (SELECT k, MIN(ncc_ten) AS ten, SUM(tien) AS tien, COUNT(DISTINCT po)::int AS so_po, COUNT(DISTINCT ma)::int AS so_ma FROM m WHERE k IS NOT NULL GROUP BY k),
nn AS (SELECT DISTINCT ON (k) k, n FROM (SELECT k, n, SUM(tien) AS t FROM m WHERE k IS NOT NULL GROUP BY k, n) x ORDER BY k, t DESC, n),
gv AS (
  SELECT k, MIN(ncc_ten) AS ten, COUNT(*)::int AS c, COUNT(*) FILTER (WHERE han IS NOT NULL)::int AS co_han,
         COUNT(*) FILTER (WHERE ve <= han)::int AS dung, COUNT(*) FILTER (WHERE ve <= can)::int AS kip,
         percentile_cont(0.5) WITHIN GROUP (ORDER BY ve - han) FILTER (WHERE ve > han) AS tre
  FROM l WHERE tt = 'du' AND ve >= $2::date AND ve <= $1::date AND k IS NOT NULL GROUP BY k
),
gd AS (
  SELECT ma, COUNT(*)::int AS so_dot, COUNT(DISTINCT k)::int AS so_ncc,
         (ARRAY_AGG(t / s ORDER BY d, po))[1] AS dau, (ARRAY_AGG(t / s ORDER BY d DESC, po DESC))[1] AS cuoi,
         MIN(d) AS d_dau, MAX(d) AS d_cuoi,
         (ARRAY_AGG(COALESCE(k, '') ORDER BY d, po))[1] <> (ARRAY_AGG(COALESCE(k, '') ORDER BY d DESC, po DESC))[1] AS doi_ncc,
         MIN(t / s) AS lo, MAX(t / s) AS hi
  FROM pm GROUP BY ma HAVING COUNT(*) >= 3
),
tt AS (
  SELECT ma, COUNT(*)::int AS so_po, MIN(t / s) AS lo, MAX(t / s) AS hi, SUM(t) AS t, SUM(s) AS s
  FROM pm GROUP BY ma HAVING COUNT(*) >= 2
),
md AS (
  SELECT ma, percentile_cont(0.5) WITHIN GROUP (ORDER BY t / s) AS med
  FROM p WHERE s > 0 AND t > 0 AND n IN (${NHOM_CHI_SO.map(n => `'${n}'`).join(',')}) GROUP BY ma HAVING COUNT(*) >= 2
),
cs AS (
  SELECT p.n, to_char(p.d, 'YYYY') || '-Q' || EXTRACT(QUARTER FROM p.d)::int AS q,
         SUM(p.t * (p.t / p.s / md.med)) / SUM(p.t) * 100 AS v, COUNT(*)::int AS c, COUNT(DISTINCT p.ma)::int AS so_ma
  FROM p JOIN md ON md.ma = p.ma
  WHERE p.s > 0 AND p.t > 0 AND md.med > 0 AND p.t / p.s / md.med BETWEEN 1.0 / 3 AND 3
  GROUP BY 1, 2
)
SELECT json_build_object(
  'nhom', (SELECT json_agg(json_build_array(n, round((tien / 1e6)::numeric, 2), so_po, so_ma, so_dong, round((da_nhan / 1e6)::numeric, 2), so_ncc, km_dong, round((km_tien / 1e6)::numeric, 2)) ORDER BY tien DESC) FROM nh),
  'thang', (SELECT json_agg(json_build_array(n, t, round((tien / 1e6)::numeric, 2), so_po)) FROM th),
  'ma', (SELECT json_agg(json_build_array(gm.ma, gm.ten, gm.n, gm.dvt, gm.so_po, gm.so_dong, gm.so_ct, gm.so_ncc, round((gm.tien / 1e6)::numeric, 3),
           round(gm.sl::numeric, 3), round(cuoi.gia::numeric, 0), mkc.k) ORDER BY gm.tien DESC, gm.ma)
         FROM gm LEFT JOIN cuoi ON cuoi.ma = gm.ma LEFT JOIN mkc ON mkc.ma = gm.ma),
  'ncc', (SELECT json_agg(json_build_array(COALESCE(nk.k, gv.k), COALESCE(nk.ten, gv.ten), round((COALESCE(nk.tien, 0) / 1e6)::numeric, 2), COALESCE(nk.so_po, 0),
           COALESCE(nk.so_ma, 0), nn.n, COALESCE(gv.c, 0), COALESCE(gv.co_han, 0), COALESCE(gv.dung, 0), COALESCE(gv.kip, 0), gv.tre)
           ORDER BY COALESCE(nk.tien, 0) DESC, COALESCE(gv.c, 0) DESC)
          FROM nk FULL JOIN gv ON gv.k = nk.k LEFT JOIN nn ON nn.k = nk.k),
  'nccMa', (SELECT json_agg(json_build_array(k, ma, so_po, round((tien / 1e6)::numeric, 3))) FROM mk),
  'gia', (SELECT json_agg(json_build_array(ma, so_dot, round(dau::numeric, 0), round(cuoi::numeric, 0), to_char(d_dau, 'YYYY-MM-DD'), to_char(d_cuoi, 'YYYY-MM-DD'),
           so_ncc, doi_ncc, round(lo::numeric, 0), round(hi::numeric, 0))) FROM gd),
  'traThem', (SELECT json_agg(json_build_array(ma, so_po, round(lo::numeric, 0), round(hi::numeric, 0), round(s::numeric, 3), round(((t - lo * s) / 1e6)::numeric, 3)) ORDER BY t - lo * s DESC, ma)
           FROM (SELECT * FROM tt WHERE hi >= lo * ${TRA_THEM_TU} AND hi <= lo * 3 ORDER BY t - lo * s DESC, ma LIMIT ${TRA_THEM_TOI_DA}) x),
  'chiSo', (SELECT json_agg(json_build_array(n, q, round(v::numeric, 1), c, so_ma)) FROM cs)
) AS kq`;

// ---------------------------------------------------------------------------
// LỌC KỲ (01/12/2026, người dùng "thêm lọc theo ngày, tháng, quý, năm") — chỉ khi trang gửi kyTu/kyDen/truocTu/truocDen
// (docKyApi). Không có kỳ => sqlMua() + cache cũ giữ NGUYÊN (cùng số, cùng payload, cùng khoá).
// Ngày gốc từng số trong kỳ:
//   - tiền / PO / mã / NCC / hay mua / theo cột: NGÀY PR (không có ngày PO) trong [tu, den]; kỳ trước = [truocTu, truocDen].
//   - giao đúng hẹn (thẻ, đường %, bảng NCC): NGÀY THỰC TẾ VỀ của dòng về đủ trong kỳ (như mặc định: theo ngày về, không theo ngày PR).
//   - biến động giá theo mã: giá bình quân (Σ thành tiền ÷ Σ SL các PO) trong kỳ so kỳ trước — mã phải có PO ở CẢ 2 kỳ.
//     (Mặc định là đợt đầu → đợt cuối trong 12 tháng, cần ≥ 3 PO; kỳ ngắn hiếm mã đủ 3 PO nên đổi sang so 2 kỳ.)
//   - chỉ số giá theo quý: 8 quý tới quý chứa ngày cuối kỳ (chuỗi xu hướng — trung vị theo 8 quý, không cắt theo kỳ).
// Cột biểu đồ: kỳ ≤ 31 ngày theo ngày, ≤ 92 ngày theo tuần (thứ Hai; tuần đầu bắt từ ngày đầu kỳ), dài hơn theo tháng.
// % giao theo cột: ≤ 92 ngày theo tuần, dài hơn theo tháng (1 ngày thường < 20 dòng về => % không có nghĩa).
// ---------------------------------------------------------------------------
export type BuocKy = 'd' | 'w' | 'm';
const NGAY_MS = 86_400_000;
const sangNgay = (s: string) => Date.parse(`${s}T00:00:00Z`);
const raNgay = (t: number) => new Date(t).toISOString().slice(0, 10);
/** Số ngày của [tu, den], gồm 2 đầu */
export const soNgayKy = (tu: string, den: string): number => Math.round((sangNgay(den) - sangNgay(tu)) / NGAY_MS) + 1;
/** Bước cột của biểu đồ tiền / PO và của đường % giao */
export const buocKy = (tu: string, den: string): { buoc: BuocKy; buocGiao: Exclude<BuocKy, 'd'> } => {
  const n = soNgayKy(tu, den);
  return { buoc: n <= 31 ? 'd' : n <= 92 ? 'w' : 'm', buocGiao: n <= 92 ? 'w' : 'm' };
};
/** Khoá các cột của [tu, den]: ngày 'YYYY-MM-DD'; tuần = ngày đầu tuần (thứ Hai, tuần đầu = tu); tháng 'YYYY-MM' */
export const dayCot = (tu: string, den: string, buoc: BuocKy): string[] => {
  if (buoc === 'm') {
    const ra: string[] = [];
    let y = Number(tu.slice(0, 4)), m = Number(tu.slice(5, 7));
    const k = den.slice(0, 7);
    for (let s = tu.slice(0, 7); s <= k; s = `${y}-${String(m).padStart(2, '0')}`) { ra.push(s); m += 1; if (m > 12) { m = 1; y += 1; } }
    return ra;
  }
  const ra: string[] = [];
  const a = sangNgay(tu), b = sangNgay(den);
  if (buoc === 'd') { for (let t = a; t <= b; t += NGAY_MS) ra.push(raNgay(t)); return ra; }
  ra.push(tu);
  // thứ Hai kế tiếp sau tu (getUTCDay: 0 = CN, 1 = T2)
  const thu = new Date(a).getUTCDay();
  for (let t = a + (((8 - thu) % 7) || 7) * NGAY_MS; t <= b; t += 7 * NGAY_MS) ra.push(raNgay(t));
  return ra;
};
/** Biểu thức SQL khoá cột của ngày `c` (pTu = tham số ngày đầu kỳ, pBuoc = tham số bước) — cùng khoá với dayCot */
const sqlCot = (c: string, pTu: string, pBuoc: string) =>
  `CASE ${pBuoc}::text WHEN 'd' THEN to_char(${c}, 'YYYY-MM-DD') WHEN 'w' THEN to_char(GREATEST(date_trunc('week', ${c})::date, ${pTu}::date), 'YYYY-MM-DD') ELSE to_char(${c}, 'YYYY-MM') END`;

/**
 * Bản theo kỳ của sqlMua. $1 hôm nay (trạng thái / hạn), $2 kyTu, $3 kyDen, $4 truocTu, $5 truocDen,
 * $6 ngày đầu 8 quý tới quý của kyDen (chỉ số giá), $7 bước cột tiền, $8 bước cột giao.
 */
export const sqlMuaKy = (): string => `
WITH b AS (${sqlNguonMotLan(`WHERE v.so_po IS NOT NULL
  AND ((v.ngay_pr >= LEAST($4::date, $6::date) AND v.ngay_pr <= $3::date) OR (v.ngay_thuc_te_ve >= $4::date AND v.ngay_thuc_te_ve <= $3::date))`)}),
l AS MATERIALIZED (
  SELECT b.ma_nhom AS n, b.ma, b.so_po_txt AS po, b.ngay_pr AS d, btrim(b.ten_vat_tu) AS ten, COALESCE(upper(btrim(b.dvt)), '') AS dvt,
         NULLIF(btrim(b.trackingno), '') AS ct, NULLIF(btrim(split_part(btrim(b.nha_cung_cap), ' - ', 1)), '') AS k, btrim(b.nha_cung_cap) AS ncc_ten,
         COALESCE(b.thanh_tien_dc, 0) AS tien, COALESCE(b.so_luong_yeu_cau, 0) AS sl,
         LEAST(GREATEST(COALESCE(b.so_luong_da_nhan_sap, 0), 0), GREATEST(COALESCE(b.so_luong_yeu_cau, 0), 0)) * COALESCE(b.don_gia_dc, 0) AS da_nhan,
         b.tt, b.han, b.ngay_can_vat_tu AS can, b.ngay_thuc_te_ve AS ve, b.id
  FROM b WHERE b.tt <> 'huy'
),
mm AS MATERIALIZED (
  SELECT l.*, CASE WHEN d >= $2::date THEN 0 ELSE 1 END AS q FROM l
  WHERE (d >= $2::date AND d <= $3::date) OR (d >= $4::date AND d <= $5::date)
),
m AS (SELECT * FROM mm WHERE q = 0),
pq AS MATERIALIZED (
  SELECT ma, po, q, MIN(d) AS d, SUM(tien) AS t, SUM(sl) AS s, MIN(k) AS k FROM mm WHERE ma IS NOT NULL GROUP BY ma, po, q
),
p AS MATERIALIZED (
  SELECT ma, po, MIN(n) AS n, MIN(d) AS d, SUM(tien) AS t, SUM(sl) AS s
  FROM l WHERE ma IS NOT NULL AND d >= $6::date AND d <= $3::date GROUP BY ma, po
),
nh AS (
  SELECT q, COALESCE(n, '*') AS n, SUM(tien) AS tien, COUNT(DISTINCT po)::int AS so_po, COUNT(DISTINCT ma)::int AS so_ma, COUNT(*)::int AS so_dong,
         SUM(da_nhan) AS da_nhan, COUNT(DISTINCT k)::int AS so_ncc,
         COUNT(*) FILTER (WHERE ma IS NULL)::int AS km_dong, COALESCE(SUM(tien) FILTER (WHERE ma IS NULL), 0) AS km_tien
  FROM mm GROUP BY GROUPING SETS ((q, n), (q))
),
th AS (
  SELECT COALESCE(n, '*') AS n, ${sqlCot('d', '$2', '$7')} AS t, SUM(tien) AS tien, COUNT(DISTINCT po)::int AS so_po
  FROM m GROUP BY GROUPING SETS ((n, 2), (2))
),
gm AS (
  SELECT ma, (ARRAY_AGG(ten ORDER BY d DESC, po DESC, id DESC))[1] AS ten, (ARRAY_AGG(n ORDER BY d DESC, po DESC, id DESC))[1] AS n,
         (ARRAY_AGG(dvt ORDER BY d DESC, po DESC, id DESC))[1] AS dvt, COUNT(DISTINCT po)::int AS so_po, COUNT(*)::int AS so_dong,
         COUNT(DISTINCT ct)::int AS so_ct, COUNT(DISTINCT k)::int AS so_ncc, SUM(tien) AS tien, SUM(sl) AS sl
  FROM m WHERE ma IS NOT NULL GROUP BY ma
),
cuoi AS (SELECT DISTINCT ON (ma) ma, t / s AS gia FROM pq WHERE q = 0 AND s > 0 AND t > 0 ORDER BY ma, d DESC, po DESC),
mt AS (SELECT ma, MIN(n) AS n, COUNT(DISTINCT po)::int AS so_po, SUM(tien) AS tien FROM mm WHERE q = 1 AND ma IS NOT NULL GROUP BY ma),
mk AS (SELECT ma, k, COUNT(DISTINCT po)::int AS so_po, SUM(tien) AS tien FROM m WHERE ma IS NOT NULL AND k IS NOT NULL GROUP BY ma, k),
mkc AS (SELECT DISTINCT ON (ma) ma, k FROM mk ORDER BY ma, tien DESC, k),
nk AS (SELECT k, MIN(ncc_ten) AS ten, SUM(tien) AS tien, COUNT(DISTINCT po)::int AS so_po, COUNT(DISTINCT ma)::int AS so_ma FROM m WHERE k IS NOT NULL GROUP BY k),
nkt AS (SELECT k, SUM(tien) AS tien FROM mm WHERE q = 1 AND k IS NOT NULL GROUP BY k),
nn AS (SELECT DISTINCT ON (k) k, n FROM (SELECT k, n, SUM(tien) AS t FROM m WHERE k IS NOT NULL GROUP BY k, n) x ORDER BY k, t DESC, n),
vd AS MATERIALIZED (
  SELECT n, k, ncc_ten, han, can, ve, CASE WHEN ve >= $2::date THEN 0 ELSE 1 END AS q FROM l
  WHERE tt = 'du' AND ((ve >= $2::date AND ve <= $3::date) OR (ve >= $4::date AND ve <= $5::date))
),
gt AS (
  SELECT q, COALESCE(n, '*') AS n, COUNT(*)::int AS c, COUNT(*) FILTER (WHERE ve <= can)::int AS kip,
         COUNT(*) FILTER (WHERE han IS NOT NULL)::int AS co_han, COUNT(*) FILTER (WHERE ve <= han)::int AS dung
  FROM vd GROUP BY GROUPING SETS ((q, n), (q))
),
gc AS (
  SELECT COALESCE(n, '*') AS n, ${sqlCot('ve', '$2', '$8')} AS t, COUNT(*)::int AS c, COUNT(*) FILTER (WHERE ve <= can)::int AS kip,
         COUNT(*) FILTER (WHERE han IS NOT NULL)::int AS co_han, COUNT(*) FILTER (WHERE ve <= han)::int AS dung
  FROM vd WHERE q = 0 GROUP BY GROUPING SETS ((n, 2), (2))
),
gv AS (
  SELECT k, MIN(ncc_ten) AS ten, COUNT(*) FILTER (WHERE q = 0)::int AS c, COUNT(*) FILTER (WHERE q = 0 AND han IS NOT NULL)::int AS co_han,
         COUNT(*) FILTER (WHERE q = 0 AND ve <= han)::int AS dung, COUNT(*) FILTER (WHERE q = 0 AND ve <= can)::int AS kip,
         percentile_cont(0.5) WITHIN GROUP (ORDER BY ve - han) FILTER (WHERE q = 0 AND ve > han) AS tre,
         COUNT(*) FILTER (WHERE q = 1)::int AS c_t, COUNT(*) FILTER (WHERE q = 1 AND han IS NOT NULL)::int AS co_han_t,
         COUNT(*) FILTER (WHERE q = 1 AND ve <= han)::int AS dung_t
  FROM vd WHERE k IS NOT NULL GROUP BY k
),
gvt AS (SELECT * FROM gv WHERE c > 0),
gd AS (
  SELECT ma, COUNT(*) FILTER (WHERE q = 0)::int AS so_dot, COUNT(DISTINCT k)::int AS so_ncc,
         SUM(t) FILTER (WHERE q = 1) / SUM(s) FILTER (WHERE q = 1) AS dau, SUM(t) FILTER (WHERE q = 0) / SUM(s) FILTER (WHERE q = 0) AS cuoi,
         MIN(d) FILTER (WHERE q = 1) AS d_dau, MAX(d) FILTER (WHERE q = 0) AS d_cuoi,
         (ARRAY_AGG(COALESCE(k, '') ORDER BY t DESC, po) FILTER (WHERE q = 1))[1] <> (ARRAY_AGG(COALESCE(k, '') ORDER BY t DESC, po) FILTER (WHERE q = 0))[1] AS doi_ncc,
         MIN(t / s) AS lo, MAX(t / s) AS hi
  FROM pq WHERE s > 0 AND t > 0 GROUP BY ma HAVING COUNT(*) FILTER (WHERE q = 0) >= 1 AND COUNT(*) FILTER (WHERE q = 1) >= 1
),
tt AS (
  SELECT ma, COUNT(*)::int AS so_po, MIN(t / s) AS lo, MAX(t / s) AS hi, SUM(t) AS t, SUM(s) AS s
  FROM (SELECT * FROM pq WHERE q = 0 AND s > 0 AND t > 0) y GROUP BY ma HAVING COUNT(*) >= 2
),
md AS (
  SELECT ma, percentile_cont(0.5) WITHIN GROUP (ORDER BY t / s) AS med
  FROM p WHERE s > 0 AND t > 0 AND n IN (${NHOM_CHI_SO.map(n => `'${n}'`).join(',')}) GROUP BY ma HAVING COUNT(*) >= 2
),
cs AS (
  SELECT p.n, to_char(p.d, 'YYYY') || '-Q' || EXTRACT(QUARTER FROM p.d)::int AS q,
         SUM(p.t * (p.t / p.s / md.med)) / SUM(p.t) * 100 AS v, COUNT(*)::int AS c, COUNT(DISTINCT p.ma)::int AS so_ma
  FROM p JOIN md ON md.ma = p.ma
  WHERE p.s > 0 AND p.t > 0 AND md.med > 0 AND p.t / p.s / md.med BETWEEN 1.0 / 3 AND 3
  GROUP BY 1, 2
)
SELECT json_build_object(
  'nhom', (SELECT json_agg(json_build_array(n, round((tien / 1e6)::numeric, 2), so_po, so_ma, so_dong, round((da_nhan / 1e6)::numeric, 2), so_ncc, km_dong, round((km_tien / 1e6)::numeric, 2)) ORDER BY tien DESC) FROM nh WHERE q = 0),
  'nhomTruoc', (SELECT json_agg(json_build_array(n, round((tien / 1e6)::numeric, 2), so_po, so_ma, so_dong, round((da_nhan / 1e6)::numeric, 2), so_ncc, km_dong, round((km_tien / 1e6)::numeric, 2)) ORDER BY tien DESC) FROM nh WHERE q = 1),
  'thang', (SELECT json_agg(json_build_array(n, t, round((tien / 1e6)::numeric, 2), so_po)) FROM th),
  'ma', (SELECT json_agg(json_build_array(gm.ma, gm.ten, gm.n, gm.dvt, gm.so_po, gm.so_dong, gm.so_ct, gm.so_ncc, round((gm.tien / 1e6)::numeric, 3),
           round(gm.sl::numeric, 3), round(cuoi.gia::numeric, 0), mkc.k) ORDER BY gm.tien DESC, gm.ma)
         FROM gm LEFT JOIN cuoi ON cuoi.ma = gm.ma LEFT JOIN mkc ON mkc.ma = gm.ma),
  'maTruoc', (SELECT json_agg(json_build_array(ma, n, so_po, round((tien / 1e6)::numeric, 3))) FROM mt),
  'ncc', (SELECT json_agg(json_build_array(COALESCE(nk.k, gvt.k), COALESCE(nk.ten, gvt.ten), round((COALESCE(nk.tien, 0) / 1e6)::numeric, 2), COALESCE(nk.so_po, 0),
           COALESCE(nk.so_ma, 0), nn.n, COALESCE(gvt.c, 0), COALESCE(gvt.co_han, 0), COALESCE(gvt.dung, 0), COALESCE(gvt.kip, 0), gvt.tre,
           round((COALESCE(nkt.tien, 0) / 1e6)::numeric, 2), COALESCE(gvt.c_t, 0), COALESCE(gvt.co_han_t, 0), COALESCE(gvt.dung_t, 0))
           ORDER BY COALESCE(nk.tien, 0) DESC, COALESCE(gvt.c, 0) DESC)
          FROM nk FULL JOIN gvt ON gvt.k = nk.k LEFT JOIN nn ON nn.k = nk.k LEFT JOIN nkt ON nkt.k = COALESCE(nk.k, gvt.k)),
  'nccMa', (SELECT json_agg(json_build_array(k, ma, so_po, round((tien / 1e6)::numeric, 3))) FROM mk),
  'gia', (SELECT json_agg(json_build_array(ma, so_dot, round(dau::numeric, 0), round(cuoi::numeric, 0), to_char(d_dau, 'YYYY-MM-DD'), to_char(d_cuoi, 'YYYY-MM-DD'),
           so_ncc, doi_ncc, round(lo::numeric, 0), round(hi::numeric, 0))) FROM gd),
  'traThem', (SELECT json_agg(json_build_array(ma, so_po, round(lo::numeric, 0), round(hi::numeric, 0), round(s::numeric, 3), round(((t - lo * s) / 1e6)::numeric, 3)) ORDER BY t - lo * s DESC, ma)
           FROM (SELECT * FROM tt WHERE hi >= lo * ${TRA_THEM_TU} AND hi <= lo * 3 ORDER BY t - lo * s DESC, ma LIMIT ${TRA_THEM_TOI_DA}) x),
  'chiSo', (SELECT json_agg(json_build_array(n, q, round(v::numeric, 1), c, so_ma)) FROM cs),
  'giaoTong', (SELECT json_agg(json_build_array(n, q, c, kip, co_han, dung)) FROM gt),
  'giao', (SELECT json_agg(json_build_array(n, t, c, kip, co_han, dung)) FROM gc)
) AS kq`;

type DongNhomMua = [string, N, number, number, number, N, N, number, N];
/** [mã, tên, nhóm, ĐVT, số PO, số dòng, số CT, số NCC, tiền (triệu), SL, đơn giá đợt cuối (đồng), iNCC chính] */
export type MaMua = [string, string, string, string, number, number, number, N, N, number, N, N];
/**
 * [khoá NCC, tên, tiền đặt 12 tháng (triệu), số PO, số mã, nhóm chính (theo tiền), dòng về đủ 12 tháng, có hạn PO, về ≤ hạn PO,
 *  về ≤ ngày cần, trung vị ngày trễ của dòng trễ]
 */
export type NccMua = [string, string, number, number, number, string | null, number, number, number, number, N, ...NccTruoc];
/** Chỉ khi lọc kỳ: [tiền đặt kỳ trước (triệu), dòng về đủ kỳ trước, có hạn PO, về ≤ hạn PO]; mặc định không có */
export type NccTruoc = [] | [number, number, number, number];
/** 4 số giao hàng: [về đủ, kịp ngày cần, có hạn PO, về ≤ hạn PO] */
export type Giao4 = [number, number, number, number];
/** Phần thêm khi lọc kỳ (mặc định không có khoá `ky`) */
export interface KyMua {
  tu: string; den: string; truocTu: string; truocDen: string;
  /** bước cột của thang / thangNhom (tiền) và của cotGiao */
  buoc: BuocKy; buocGiao: Exclude<BuocKy, 'd'>; cotGiao: string[];
  /** Như tong / nhom nhưng của kỳ trước */
  tongTruoc: MuaV2['tong']; nhomTruoc: Array<[string, N, number, number, number]>;
  /** [mã, nhóm, số PO, tiền (triệu)] kỳ trước */
  maTruoc: Array<[string, string, number, N]>;
  /** nhóm ('*' = mọi nhóm) -> [kỳ, kỳ trước] theo ngày về */
  giaoTong: Record<string, [Giao4, Giao4]>;
  /** nhóm -> cột (cotGiao) -> 4 số, theo ngày về trong kỳ */
  giao: Record<string, Record<string, Giao4>>;
}
/** [iMã, số đợt (PO), giá đợt đầu, giá đợt cuối (đồng), ngày PR đợt đầu, ngày PR đợt cuối, số NCC, đổi NCC (đầu ≠ cuối), giá thấp nhất, cao nhất] */
export type GiaMua = [number, number, number, number, string, string, number, 0 | 1, number, number];
/** Mã ≥ 2 PO (trong 12 tháng / trong kỳ) có giá cao nhất ≥ 1,2 lần và ≤ 3 lần giá thấp nhất: [iMã, số PO, giá thấp nhất, giá cao nhất (đồng), SL, trả thêm (triệu) = Σ tiền − giá thấp nhất × Σ SL] */
export type TraThem = [number, number, number, number, number, number];
/** Ngưỡng giá cao / giá thấp để tính vào "trả thêm" (dưới = coi như cùng giá; trên 3 lần = nghi sai ĐVT) */
export const TRA_THEM_TU = 1.2;
export const TRA_THEM_TOI_DA = 500;
export interface MuaV2 {
  capNhat: string | null; homNay: string; coGia: boolean;
  /** Ngày đầu cửa sổ 12 tháng; 12 tháng PR (tháng cuối chưa hết) */
  tu: string; thang: string[];
  /** Tổng 12 tháng: tiền & đã nhận (triệu), số NCC — null khi không quyền giá; dòng không mã SAP */
  tong: { tien: N; daNhan: N; soPo: number; soDong: number; soMa: number; soNcc: N; khongMaDong: number; khongMaTien: N };
  /** [nhóm, tiền (triệu), số PO, số mã, số dòng], xếp theo tiền */
  nhom: Array<[string, N, number, number, number]>;
  /** nhóm ('*' = mọi nhóm) -> tháng PR -> [tiền (triệu), số PO] */
  thangNhom: Record<string, Record<string, [N, number]>>;
  ma: MaMua[];
  ncc: NccMua[];
  /** [iNCC, iMã, số PO, tiền (triệu)] */
  nccMa: Array<[number, number, number, number]>;
  /** Mã ≥ 3 đợt trong 12 tháng (chưa lọc nhóm kính / tỉ lệ — lọc ở trình duyệt để ghi rõ số đã loại) */
  gia: GiaMua[];
  /** Trả thêm so với giá thấp nhất, xếp theo số tiền trả thêm (tối đa TRA_THEM_TOI_DA mã) */
  traThem: TraThem[];
  /** 8 quý; nhóm -> mỗi quý [chỉ số, số đợt, số mã] (null = không có đợt) */
  chiSo: { quy: string[]; nhom: Record<string, Array<[number, number, number] | null>> } | null;
  /** Chỉ khi lọc kỳ: thang = cột theo `ky.buoc` (không phải 12 tháng), tu = ngày đầu kỳ, mọi số trên = trong kỳ */
  ky?: KyMua;
}

const docNhom = (tho: unknown[][]) => {
  const nhomTho = tho.map(x => [String(x[0]), soN(x[1]), so(x[2]), so(x[3]), so(x[4]), soN(x[5]), soN(x[6]), so(x[7]), soN(x[8])] as DongNhomMua);
  const tat = nhomTho.find(x => x[0] === '*');
  const nhom = nhomTho.filter(x => x[0] !== '*').map((x): [string, N, number, number, number] => [x[0], x[1], x[2], x[3], x[4]]);
  const tong: MuaV2['tong'] = {
    tien: tat?.[1] ?? 0, daNhan: tat?.[5] ?? 0, soPo: tat?.[2] ?? 0, soDong: tat?.[4] ?? 0, soMa: tat?.[3] ?? 0, soNcc: tat?.[6] ?? 0,
    khongMaDong: tat?.[7] ?? 0, khongMaTien: tat?.[8] ?? 0,
  };
  return { nhom, tong };
};

/** Kỳ đã kiểm (docKyApi); null = mặc định 12 tháng */
export interface KyGhep { tu: string; den: string; truocTu: string; truocDen: string }
export const ghepMua = (homNay: string, capNhat: string | null, kq: Record<string, unknown>, ky: KyGhep | null = null): MuaV2 => {
  const ds = (k: string) => (kq[k] ?? []) as unknown[][];
  const bk = ky ? buocKy(ky.tu, ky.den) : null;
  const thang = ky && bk ? dayCot(ky.tu, ky.den, bk.buoc) : daySoThang(homNay.slice(0, 7), 12), { quy } = dayQuy(ky ? ky.den : homNay);
  const { nhom, tong } = docNhom(ds('nhom'));
  const thangNhom: MuaV2['thangNhom'] = {};
  for (const x of ds('thang')) (thangNhom[String(x[0])] ??= {})[String(x[1])] = [soN(x[2]), so(x[3])];
  const ncc: NccMua[] = ds('ncc').map(x => [String(x[0]), String(x[1] ?? x[0]), so(x[2]), so(x[3]), so(x[4]), x[5] === null ? null : String(x[5]),
    so(x[6]), so(x[7]), so(x[8]), so(x[9]), tron(soN(x[10]), 1), ...(ky ? [so(x[11]), so(x[12]), so(x[13]), so(x[14])] as NccTruoc : [] as NccTruoc)]);
  const iNcc = new Map(ncc.map((x, i) => [x[0], i]));
  const ma: MaMua[] = ds('ma').map(x => [String(x[0]), String(x[1] ?? ''), String(x[2] ?? KHOA_TRONG), String(x[3] ?? ''), so(x[4]), so(x[5]), so(x[6]), so(x[7]),
    soN(x[8]), so(x[9]), soN(x[10]), x[11] === null ? null : iNcc.get(String(x[11])) ?? null]);
  const iMa = new Map(ma.map((x, i) => [x[0], i]));
  const nccMa = ds('nccMa').flatMap((x): Array<[number, number, number, number]> => {
    const a = iNcc.get(String(x[0])), b = iMa.get(String(x[1]));
    return a === undefined || b === undefined ? [] : [[a, b, so(x[2]), so(x[3])]];
  });
  const gia = ds('gia').flatMap((x): GiaMua[] => {
    const i = iMa.get(String(x[0]));
    return i === undefined ? [] : [[i, so(x[1]), so(x[2]), so(x[3]), String(x[4]), String(x[5]), so(x[6]), x[7] ? 1 : 0, so(x[8]), so(x[9])]];
  });
  const traThem = ds('traThem').flatMap((x): TraThem[] => {
    const i = iMa.get(String(x[0]));
    return i === undefined ? [] : [[i, so(x[1]), so(x[2]), so(x[3]), so(x[4]), so(x[5])]];
  });
  const csNhom: Record<string, Array<[number, number, number] | null>> = {};
  for (const n of NHOM_CHI_SO) csNhom[n] = quy.map(() => null);
  for (const x of ds('chiSo')) {
    const a = csNhom[String(x[0])], j = quy.indexOf(String(x[1]));
    if (a && j >= 0) a[j] = [so(x[2]), so(x[3]), so(x[4])];
  }
  const x: MuaV2 = {
    capNhat, homNay, coGia: true, tu: ky ? ky.tu : `${thang[0]}-01`, thang,
    tong,
    nhom, thangNhom, ma, ncc, nccMa, gia, traThem, chiSo: { quy, nhom: csNhom },
  };
  if (!ky || !bk) return x;
  const truoc = docNhom(ds('nhomTruoc'));
  const g4 = (y: unknown[], i: number): Giao4 => [so(y[i]), so(y[i + 1]), so(y[i + 2]), so(y[i + 3])];
  const giaoTong: KyMua['giaoTong'] = {}, giao: KyMua['giao'] = {};
  for (const y of ds('giaoTong')) {
    const a = (giaoTong[String(y[0])] ??= [[0, 0, 0, 0], [0, 0, 0, 0]]);
    a[so(y[1]) === 1 ? 1 : 0] = g4(y, 2);
  }
  for (const y of ds('giao')) (giao[String(y[0])] ??= {})[String(y[1])] = g4(y, 2);
  return {
    ...x,
    ky: {
      tu: ky.tu, den: ky.den, truocTu: ky.truocTu, truocDen: ky.truocDen, ...bk, cotGiao: dayCot(ky.tu, ky.den, bk.buocGiao),
      tongTruoc: truoc.tong, nhomTruoc: truoc.nhom,
      maTruoc: ds('maTruoc').map((y): [string, string, number, N] => [String(y[0]), String(y[1] ?? KHOA_TRONG), so(y[2]), soN(y[3])]), giaoTong, giao,
    },
  };
};

export const tinhMuaV2 = async (homNay: string, capNhat: string | null, chay: Chay = chayVt): Promise<MuaV2> => {
  const thang = daySoThang(homNay.slice(0, 7), 12);
  const r = await chay(sqlMua(), [homNay, `${thang[0]}-01`, dayQuy(homNay).tu]);
  return ghepMua(homNay, capNhat, (r.rows[0] as { kq: Record<string, unknown> }).kq ?? {});
};
/** Tham số của sqlMuaKy */
export const thamSoMuaKy = (homNay: string, ky: KyGhep): unknown[] => {
  const bk = buocKy(ky.tu, ky.den);
  return [homNay, ky.tu, ky.den, ky.truocTu, ky.truocDen, dayQuy(ky.den).tu, bk.buoc, bk.buocGiao];
};
export const tinhMuaKy = async (homNay: string, capNhat: string | null, ky: KyGhep, chay: Chay = chayVt): Promise<MuaV2> => {
  const r = await chay(sqlMuaKy(), thamSoMuaKy(homNay, ky));
  return ghepMua(homNay, capNhat, (r.rows[0] as { kq: Record<string, unknown> }).kq ?? {}, ky);
};

/** Không quyền giá: bỏ tiền, đơn giá, NCC, giá theo đợt, chỉ số giá (bản sao, không sửa cache) */
export const boGiaMua = (x: MuaV2): MuaV2 => ({
  ...x, coGia: false,
  tong: { ...x.tong, tien: null, daNhan: null, soNcc: null, khongMaTien: null },
  nhom: x.nhom.map((r): [string, N, number, number, number] => [r[0], null, r[2], r[3], r[4]]),
  thangNhom: Object.fromEntries(Object.entries(x.thangNhom).map(([n, o]) => [n, Object.fromEntries(Object.entries(o).map(([t, v]) => [t, [null, v[1]] as [N, number]]))])),
  ma: x.ma.map((r): MaMua => [r[0], r[1], r[2], r[3], r[4], r[5], r[6], null, null, r[9], null, null]),
  ncc: [], nccMa: [], gia: [], traThem: [], chiSo: null,
  ...(x.ky ? {
    ky: {
      ...x.ky, tongTruoc: { ...x.ky.tongTruoc, tien: null, daNhan: null, soNcc: null, khongMaTien: null },
      nhomTruoc: x.ky.nhomTruoc.map((r): [string, N, number, number, number] => [r[0], null, r[2], r[3], r[4]]),
      maTruoc: x.ky.maTruoc.map((r): [string, string, number, N] => [r[0], r[1], r[2], null]),
    },
  } : {}),
});

const cacheMua = createCache<MuaV2>(1);
/** Đổi số cuối khi đổi dạng / công thức kết quả */
const KHOA_CHUNG_MUA = 'vat-tu/v2/mua/4'; // 3 = 02/12/2026 quy đổi SL sấy gỗ dm³ (tiền 806 / 1.000); 4 = 03/12 thêm traThem
/** Bản theo kỳ: nhiều kỳ cùng lúc; không lưu bản dùng chung trong DB (khoá chung không được lấy từ tham số request) */
const cacheMuaKy = createCache<MuaV2>(12);
dangKyVt('v2/mua', [2], async ({ query, homNay, coGia, pb }) => {
  const ky = docKyApi(query);
  const x = ky
    ? await cachedByVersions(cacheMuaKy, `${PB}v2${khoaKy(ky)}`, [], () => tinhMuaKy(homNay, pb.capNhat.vat_tu, ky), `${homNay}|${pb.capNhat.vat_tu}`, '', false)
    : await cachedByVersions(cacheMua, `${PB}v2`, [], () => tinhMuaV2(homNay, pb.capNhat.vat_tu), `${homNay}|${pb.capNhat.vat_tu}`, KHOA_CHUNG_MUA, false);
  return coGia ? x : boGiaMua(x);
});

/** [ngày PR đầu, số PO, NCC, SL, đơn giá bình quân (đồng), ngày về (dòng về đủ muộn nhất), hạn PO sớm nhất, số dòng, công trình] */
export type PoMa = [string, string, string | null, number, N, string | null, string | null, number, string];
export interface MaPoV2 {
  ma: string; ten: string | null; dvt: string; tu: string; coGia: boolean; po: PoMa[];
  /** Chỉ khi lọc kỳ: PO từ `tu` tới ky.den (8 quý tới quý cuối kỳ, gồm cả kỳ trước); ky = đoạn kỳ để tô PO trong kỳ */
  den?: string; ky?: { tu: string; den: string; truocTu: string; truocDen: string };
}
/** coDen: thêm $4 = ngày cuối (lọc kỳ); mặc định tới hôm nay ($1) như cũ */
export const sqlMaPo = (coDen = false): string => `
WITH b AS (${sqlNguon('$1::date', `v0.ma_vat_tu_sap = $2::float8 AND v0.so_po IS NOT NULL AND v0.ngay_pr >= $3::date AND v0.ngay_pr <= ${coDen ? '$4' : '$1'}::date`)})
SELECT b.so_po_txt AS po, to_char(MIN(b.ngay_pr), 'YYYY-MM-DD') AS d, MIN(btrim(b.nha_cung_cap)) AS ncc,
       SUM(COALESCE(b.so_luong_yeu_cau, 0)) AS s, SUM(COALESCE(b.thanh_tien_dc, 0)) AS t,
       to_char(MAX(b.ngay_thuc_te_ve) FILTER (WHERE b.tt = 'du'), 'YYYY-MM-DD') AS ve, to_char(MIN(b.han), 'YYYY-MM-DD') AS han, COUNT(*)::int AS c,
       COALESCE(string_agg(DISTINCT NULLIF(btrim(b.trackingno), ''), ', '), '') AS ct,
       MAX(upper(btrim(b.dvt))) AS dvt, (ARRAY_AGG(btrim(b.ten_vat_tu) ORDER BY b.ngay_pr DESC, b.id DESC))[1] AS ten
FROM b WHERE b.tt <> 'huy'
GROUP BY b.so_po_txt ORDER BY MIN(b.ngay_pr), b.so_po_txt`;
/** Đoạn ngày PR của lịch sử giá 1 mã khi lọc kỳ: 8 quý tới quý cuối kỳ, kéo về đầu kỳ trước nếu sớm hơn */
export const doanMaPoKy = (ky: KyGhep): { tu: string; den: string } => {
  const q = dayQuy(ky.den).tu;
  return { tu: ky.truocTu < q ? ky.truocTu : q, den: ky.den };
};
export const tinhMaPo = async (ma: string, homNay: string, chay: Chay = chayVt, ky: KyGhep | null = null): Promise<MaPoV2> => {
  const doan = ky ? doanMaPoKy(ky) : null, tu = doan ? doan.tu : dayQuy(homNay).tu;
  const r = await chay(sqlMaPo(!!doan), doan ? [homNay, ma, tu, doan.den] : [homNay, ma, tu]);
  const rows = r.rows as Array<Record<string, unknown>>;
  const last = rows[rows.length - 1];
  return {
    ma, ten: last?.ten ? String(last.ten) : null, dvt: last?.dvt ? String(last.dvt) : '', tu, coGia: true,
    ...(ky && doan ? { den: doan.den, ky: { tu: ky.tu, den: ky.den, truocTu: ky.truocTu, truocDen: ky.truocDen } } : {}),
    po: rows.map((x): PoMa => {
      const s = so(x.s), t = so(x.t);
      return [String(x.d), String(x.po), x.ncc ? String(x.ncc) : null, s, s > 0 && t > 0 ? Math.round(t / s) : null, x.ve ? String(x.ve) : null,
        x.han ? String(x.han) : null, so(x.c), String(x.ct ?? '')];
    }),
  };
};
export const boGiaMaPo = (x: MaPoV2): MaPoV2 => ({ ...x, coGia: false, po: x.po.map((p): PoMa => [p[0], p[1], null, p[3], null, p[5], p[6], p[7], p[8]]) });
const cacheMaPo = createCache<MaPoV2>(200);
dangKyVt('v2/ma-po', [2], async ({ query, homNay, coGia, pb }) => {
  const ds = docThamSoMa(query.ma, 1);
  if (!ds || ds.length !== 1) throw new LoiThamSo('Mã vật tư không hợp lệ');
  const [ma] = ds;
  const ky = docKyApi(query);
  const x = /^\d{1,15}$/.test(ma)
    ? await cachedByVersions(cacheMaPo, `${PB}${ma}${khoaKy(ky)}`, [], () => tinhMaPo(ma, homNay, chayVt, ky), `${homNay}|${pb.capNhat.vat_tu}`, '', false)
    : ky ? { ma, ten: null, dvt: '', tu: doanMaPoKy(ky).tu, coGia: true, po: [], den: ky.den, ky }
      : { ma, ten: null, dvt: '', tu: dayQuy(homNay).tu, coGia: true, po: [] };
  return coGia ? x : boGiaMaPo(x);
});
