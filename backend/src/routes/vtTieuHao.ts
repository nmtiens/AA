import { createCache, cachedByVersions, hashKey } from '../server/cache.js';
import {
  BAC_TON, LoiThamSo, SL_GAN_0, bacTon, boMaNhom, chayVt, dangKyVt, daySoThang, docKyApi, docThamSoMa, docThamSoNhom,
  khoaKy, sqlKhoaMa, sqlMaNhom, sqlXuatRong, type BacTon, type KyApi, type PhienBanVt,
} from '../server/vatTuChung.js';
import {
  BANG_GOP_TIEU_HAO, BANG_TIEU_HAO, DS_SQL, KHOA_TRONG, NHOM_BTP, TT_DANG_VE, docTenNhom, laThieuBangHoacCot, sqlGopTieuHao,
  docBoLocTieuHao, docThamSoChiTietTH, sqlDieuKienChiTietTH, sqlHeSoGia, sqlNguonTieuHao, sqlTrangThai, tinhChiTietTieuHao,
  type BoLocTieuHao, type Chay, type DongChungTu, type ThemDkTH,
} from './vatTu.js';
import { sqlVatTuQuyDoi } from '../server/heSoGiaVatTu.js';
// Khối 'Dùng cho sản phẩm nào' (/api/vat-tu/v3/theo-sp) — tệp riêng, nạp cùng view 3 (+ ô cache chung của kỳ)
import { chiaManhSp, oChungKy } from './vtTieuHaoSp.js';
// Xuất Excel theo nhóm / tất cả (/api/vat-tu/v3/xuat/tong-hop | dem | dong) — tệp riêng, nạp cùng view 3
import './vtTieuHaoXuat.js';

// ============================================================================
// VẬT TƯ · VIEW 3 — Tiêu hao
//   GET /api/vat-tu/v3/tong-quan   số theo nhóm SAP × tháng, theo xưởng, về kho, lệnh chưa ghép (tổng), mã sắp hết
//   GET /api/vat-tu/v3/ma          mã vật tư (nhom, ma, xep = th | hh, co) — lọc / cắt ở máy chủ
//   GET /api/vat-tu/v3/ct          công trình × nhóm, 6 tháng đủ + tháng này (nhom)
//   GET /api/vat-tu/v3/lenh        lệnh SX chưa ghép CT / HEX (nhom, co, theo = lenh: 1 dòng mỗi lệnh); [7] = ngày xuất đầu của cả lệnh
//   GET /api/vat-tu/v3/hex         HEX × nhóm của 1 công trình, 6 tháng đủ + tháng này (ct, nhom)
//   GET /api/vat-tu/v3/chung-tu    dòng chứng từ của 1 ô số (tu, den, nhom, ct, hex, xuong, mvt, ma, chuaGhep, lenh, g0, q; trang, co)
//   GET /api/vat-tu/v3/phan-tich   12 tháng đủ: mã đủ dữ liệu / xét hao hụt (SL 2 nửa năm, tháng có Z14, công trình lớn nhất) +
//                                  loại sản phẩm × nhóm + mã lớn nhất mỗi loại (bảng gốc) — thiết kế lại 30/11/2026
//
// - Tiêu hao = −(261 + 262); hao hụt = −(Z14 + Z15). Z15 hiện chỉ có ở mã đối tượng chi phí 9xx (nhóm '-', giá trị 0).
// - 02/12/2026 (người dùng: "hiện đầy đủ theo file"): TÍNH ĐỦ mọi nhóm / mã như dữ liệu gốc — không còn ẩn 806 gia công, nhóm 4xx
//   CCDC / thiết bị, mã đầu 800, mã đối tượng chi phí 9xx. Chỉ còn bỏ BTP / TP (mã 200* / 300* xuất lại vào lệnh): lý do nghiệp vụ,
//   vật tư làm ra BTP đã tính ở lệnh BTP, cộng nữa là trùng (NHOM_BTP của routes/vatTu.ts). Cùng khoá với routes/vatTu.ts.
// - 27/11/2026 thiết kế lại: "kho chung" = mã có tồn ghi DÙNG CHUNG (hoặc trống công trình) ở lần chốt tồn mới nhất (cột
//   ten_cong_trinh của ton_kho_vt, mỗi mã nằm ở đúng 1 dòng); mã sắp hết (B6) chỉ đếm mã kho chung — hàng gán công trình
//   về là xuất nên B6 không phải rủi ro thiếu. Chưa ghép CT tách theo tuổi LỆNH: lệnh mới = lần xuất đầu (trong 13 tháng)
//   cách ngày dữ liệu < TUOI_LENH_MOI ngày (chờ ghép), còn lại + dòng không lệnh = lệnh cũ (khó ghép được).
// - Tháng CUỐI của dãy là tháng đang chạy (tháng của ngày dữ liệu mới nhất); các tháng trước là tháng đủ.
// - SỐ ĐO theo quyền giá: có quyền => tiền (triệu); không có => SỐ DÒNG chứng từ ("về" và "xuất" của hình Về – Xuất: số MÃ).
//   Câu SQL của người không có quyền giá KHÔNG chọn cột tiền nào; quyền giá nằm trong khoá cache.
// - Cache theo phiên bản bảng (pb.khoa). Danh sách mã (~4.700) tính 1 lần rồi lọc trong bộ nhớ, trả theo trang nhỏ.
// ============================================================================

/** Cần ≥ 13 tháng để vẽ; giữ tối đa 24 tháng cho bảng theo tháng */
const SO_THANG_TOI_DA = 24;
const SO_THANG_VE = 13;
/** Số tháng xét lệnh chưa ghép: 2 tháng đủ gần nhất + tháng đang chạy */
const SO_THANG_LENH = 3;
export const SO_MA_MAC_DINH = 300;
const SO_MA_TOI_DA = 6000;
export const SO_LENH_MAC_DINH = 400;
/** Lệnh SX có lần xuất đầu cách ngày dữ liệu dưới ngần này ngày = lệnh mới (đang chờ ghép CT / HEX) */
export const TUOI_LENH_MOI = 60;
const SO_LENH_TOI_DA = 10000;

/** Nhóm của 1 dòng chứng từ gốc x (BTP / TP là nhóm riêng) — cùng biểu thức với sqlGopTieuHao */
export const K_NHOM = `(CASE WHEN btrim(x.nguon_nhom) IN ('BTP','TP') THEN btrim(x.nguon_nhom) ELSE ${sqlMaNhom('x.nhom_sap')} END)`;
const K_MVT = 'upper(btrim(x.mvt::text))';
const LA_TH = `${K_MVT} IN ('261','262')`;
const CHUA_GHEP = `NULLIF(btrim(x.ma_ct), '') IS NULL AND NULLIF(btrim(x.hex), '') IS NULL`;
const NHOM_BTP_SQL = DS_SQL(NHOM_BTP);
/** Dòng gộp b / dòng gốc x nằm trong phạm vi view: mọi nhóm / mã, trừ BTP / TP xuất lại vào lệnh (tính trùng) */
export const HIEN_GOP = `(b.k_nhom NOT IN (${NHOM_BTP_SQL}))`;
export const HIEN_GOC = `(${K_MVT} IN ('261','262','Z14','Z15') AND ${K_NHOM} NOT IN (${NHOM_BTP_SQL}))`;

/** Biểu thức số đo. coGia = false: đếm dòng, không có cột tiền nào trong danh sách SELECT */
export const soDo = (coGia: boolean) => coGia
  ? { th: 'b.th_gt', hh: 'b.hh_gt', goc: '-COALESCE(x.gia_tri, 0)' }
  : { th: 'b.sd_th', hh: '(b.sd - b.sd_th)', goc: '1' };

const soHuu = (v: unknown): number => { const n = Number(v); return Number.isFinite(n) ? n : 0; };
const lam = (v: unknown, le = 1): number => { const p = 10 ** le, n = Math.round(soHuu(v) * p) / p; return n === 0 ? 0 : n; };
const chu = (v: unknown): string => (v === null || v === undefined ? '' : String(v));
const khong = (n: number): number[] => new Array<number>(n).fill(0);
const tongKhuc = (a: number[], i: number, j: number): number => a.slice(i, j).reduce((x, y) => x + y, 0);
type Dong = Record<string, unknown>;
const doc = async (chay: Chay, sql: string): Promise<Dong[]> => (await chay(sql, [])).rows as Dong[];

/** Nguồn dòng gộp, từ tháng `tu` tới `den`: bảng gộp, hoặc gộp tại chỗ từ bảng gốc khi bảng gộp chưa có / cũ hơn */
export const nguonTu = (coGop: boolean, tu: string, den: string): string => coGop
  ? `(SELECT g.* FROM ${BANG_GOP_TIEU_HAO} g WHERE g.thang >= '${tu}' AND g.thang <= '${den}')`
  : `(${sqlGopTieuHao({ where: `x.thang >= '${tu}' AND x.thang <= '${den}'`, coTen: false })})`;

// ---------------------------------------------------------------------------
// MỐC
// ---------------------------------------------------------------------------
export interface MocTH {
  /** Ngày chứng từ mới nhất, không quá hôm nay */
  toi: string;
  /** Lần chốt tồn mới nhất; null = chưa có bảng tồn */
  ton: string | null;
  /** Các tháng liên tiếp, tháng cuối = tháng đang chạy (13–24 tháng) */
  thang: string[];
  /** Tháng đầu THẬT của bảng (MIN(thang)) — thang[] chỉ là cửa sổ ≤ 24 tháng, trôi theo thời gian nên không dùng làm mốc đầu */
  dauBang: string;
}
export const dungMoc = (toi: string, dau: string, ton: string | null): MocTH => {
  const moi = toi.slice(0, 7);
  const ds = daySoThang(moi, SO_THANG_TOI_DA).filter(t => t >= dau);
  return { toi, ton, thang: ds.length >= SO_THANG_VE ? ds : daySoThang(moi, SO_THANG_VE), dauBang: dau };
};
/** null = bảng chưa có dòng nào */
export const docMoc = async (homNay: string, chay: Chay): Promise<MocTH | null> => {
  // Bỏ chứng từ ghi ngày tương lai (không thì "Xuất tới" sai); tìm trong tháng mới nhất không quá tháng này (chỉ mục thang)
  const tim = async (sau: string) => (await chay(
    `SELECT to_char(MAX(x.ngay), 'YYYY-MM-DD') AS toi, (SELECT MIN(thang) FROM ${BANG_TIEU_HAO}) AS dau FROM ${BANG_TIEU_HAO} x
      WHERE x.thang = (SELECT MAX(thang) FROM ${BANG_TIEU_HAO} WHERE thang ${sau} left($1::text, 7)) AND x.ngay <= $1::date`, [homNay])).rows[0] as Dong | undefined;
  const docTon = async (): Promise<string | null> => {
    try {
      return chu((await doc(chay, `SELECT to_char(MAX(t."date"), 'YYYY-MM-DD') AS d FROM ton_kho_vt t`))[0]?.d) || null;
    } catch (e) { if (!laThieuBangHoacCot(e)) throw e; return null; }
  };
  // Ngày chốt tồn đọc song song (01/12/2026: bớt 1 lượt đi-về). Đầu tháng: tháng này chỉ có chứng từ ghi ngày tương lai => lấy tháng có dữ liệu liền trước
  const [r0, ton] = await Promise.all([tim('<='), docTon()]);
  const r = r0?.toi ? r0 : await tim('<');
  if (!r?.toi || !r.dau) return null;
  return dungMoc(String(r.toi), String(r.dau), ton);
};

/**
 * Hàng đợi câu SQL của 1 lượt tính (01/12/2026, tối ưu thời gian): tối đa n câu cùng lúc (pool Vercel 2 kết nối), câu nào xong thì câu
 * kế vào ngay theo thứ tự gọi — không chờ theo cặp như chayTungDot (cặp có 1 câu dài thì kết nối kia ngồi không). Các khối của cùng
 * 1 API (vd. phần chung layGoc + phần riêng tổng quan) gọi bằng Promise.all qua cùng 1 hàng => mọi câu độc lập xếp chung 1 hàng.
 */
export const xepHang = (chay: Chay, n = 2): Chay => {
  let dang = 0;
  const cho: Array<() => void> = [];
  const xong = () => { dang -= 1; cho.shift()?.(); };
  return (sql, params) => new Promise((ok, loi) => {
    const di = () => { dang += 1; chay(sql, params).then(ok, loi).finally(xong); };
    if (dang < n) di(); else cho.push(di);
  });
};
/**
 * 1 hàng đợi CHUNG cho mọi API của file này trong 1 instance (rà soát 01/12/2026): trước đó mỗi lượt tính tạo hàng riêng => v3/ma có
 * kỳ (layGoc + layGocKy) hay tổng quan + phân tích cùng lúc trên 1 instance đẩy tới 4 câu vào pool 2 kết nối; câu phải chờ kết nối ở
 * pool bị tính vào connectionTimeoutMillis 15 s (db.ts) => 'timeout exceeded when trying to connect' khi DB chậm. Chờ trong hàng này
 * không tính giờ đó (pool.connect chỉ gọi khi tới lượt). Mỗi phần tử của hàng là 1 câu lẻ (không câu nào chờ câu khác trong hàng) => không kẹt.
 */
const hangVt: Chay = xepHang(chayVt);

// ---------------------------------------------------------------------------
// MÃ VẬT TƯ (13 tháng) + tồn + bậc + đơn đang về
// ---------------------------------------------------------------------------
/**
 * [mã, tên, nhóm, ĐVT, th[13], hh 12 tháng đủ, hh 6 tháng đủ, SL TB 3 tháng, tồn | null, ĐVT tồn, bậc, đủ dùng (tháng),
 *  đang về [dòng, giá trị (không quyền giá: null), quá ngày hẹn, trong đó trễ] | null, kho chung (1 = tồn DÙNG CHUNG, 0 = gán CT / không tồn)]
 */
export type MaTH = [
  string, string, string, string, number[], number, number, number, number | null, string | null, BacTon | null, number | null,
  [number, number | null, number, number] | null, 0 | 1,
];
export interface KetQuaMa {
  ma: MaTH[];
  /** Mã còn xuất trong 3 tháng tới ngày chốt mà không có tồn ở kỳ chốt: nhóm => [số mã, số đo TB 3 tháng] */
  kt: Record<string, [number, number]>;
}

/** PR / PO: đang về theo mã + về thực tế theo nhóm trong khoảng [tu, den) — 1 lượt quét vat_tu (đã quy đổi SL sấy dm³, sqlVatTuQuyDoi) */
/** soMa đếm DISTINCT mã; khongMa = số dòng về không có mã SAP (mua ngoài không mã, vd. nhóm 117 / 499) */
export interface VeNhom { gt: number; soMa: number; khongMa: number }
export interface KetQuaPo { po: Map<string, { sd: number; gt: number | null; qua: number; tre: number }>; ve: Map<string, VeNhom> }
export const tinhPo = async (homNay: string, tu: string, den: string, coGia: boolean, chay: Chay): Promise<KetQuaPo> => {
  const gt = (sl: string) => (coGia ? `COALESCE(SUM(${sl} * COALESCE(b.gia, 0)), 0) / 1e6` : 'NULL::float8');
  // Bỏ dòng chắc chắn không dùng (chưa có PO, không về trong kỳ) trước khi tính trạng thái bằng regex
  const r = await chay(
    `WITH b AS MATERIALIZED (
       SELECT (v.ma_vat_tu_sap::bigint)::text AS ma, ${sqlMaNhom('v.nhom_vt')} AS n, ${sqlTrangThai('$1::date')} AS tt,
              ${coGia ? `v.don_gia / ${sqlHeSoGia()} AS gia,` : ''}
              COALESCE(v.so_luong_da_nhan_sap, 0) AS nhan, GREATEST(COALESCE(v.so_luong_con_lai, 0), 0) AS con,
              COALESCE(v.ngay_thuc_te_ve >= $2::date AND v.ngay_thuc_te_ve < $3::date, FALSE) AS trong
       FROM ${sqlVatTuQuyDoi('v', coGia)}
       WHERE v.so_po IS NOT NULL OR (v.ngay_thuc_te_ve >= $2::date AND v.ngay_thuc_te_ve < $3::date))
     SELECT 'po' AS loai, b.ma AS khoa, COUNT(*)::int AS sd, ${gt('b.con')} AS gt,
            (COUNT(*) FILTER (WHERE b.tt IN ('tre','theoNhuCau')))::int AS qua, (COUNT(*) FILTER (WHERE b.tt = 'tre'))::int AS tre, 0 AS so_ma, 0 AS khong_ma
       FROM b WHERE b.ma IS NOT NULL AND b.tt IN (${DS_SQL(TT_DANG_VE)}) GROUP BY b.ma
     UNION ALL
     SELECT 've', b.n, COUNT(*)::int, ${gt('b.nhan')}, 0, 0, COUNT(DISTINCT b.ma)::int, (COUNT(*) FILTER (WHERE b.ma IS NULL))::int
       FROM b WHERE b.trong AND b.nhan > 0 AND b.tt <> 'huy' GROUP BY b.n`,
    [homNay, tu, den]);
  const ra: KetQuaPo = { po: new Map(), ve: new Map() };
  for (const x of r.rows as Dong[]) {
    if (x.loai === 'po') ra.po.set(String(x.khoa), { sd: soHuu(x.sd), gt: coGia ? lam(x.gt) : null, qua: soHuu(x.qua), tre: soHuu(x.tre) });
    else ra.ve.set(String(x.khoa), { gt: soHuu(x.gt), soMa: soHuu(x.so_ma), khongMa: soHuu(x.khong_ma) });
  }
  return ra;
};

export const ghepMa = (
  xuat: Dong[], ton: Dong[], rong: Dong[], po: KetQuaPo['po'], coGia: boolean,
): KetQuaMa => {
  const mTon = new Map(ton.map(x => [String(x.ma), x])), mRong = new Map(rong.map(x => [String(x.ma), x]));
  const ma: MaTH[] = [], kt: KetQuaMa['kt'] = {};
  const le = coGia ? 1 : 0;
  for (const x of xuat) {
    const k = String(x.ma), t = mTon.get(k), r = mRong.get(k), p = po.get(k), nhom = String(x.nhom);
    const th = (x.th as unknown[]).map(soHuu), hh = (x.hh as unknown[]).map(soHuu);
    const sl = t ? soHuu(t.sl) : 0, sl3 = r ? soHuu(r.sl3) : 0;
    const bac = t ? bacTon(sl, sl3, r ? soHuu(r.sl12) : 0) : null;
    if (sl3 > SL_GAN_0 && !(sl > 0)) {
      const o = (kt[nhom] ??= [0, 0]);
      o[0] += 1;
      o[1] += tongKhuc(th, 9, 12) / 3;
    }
    ma.push([
      k, chu(x.ten).slice(0, 90), nhom, chu(x.dvt), th.map(v => lam(v, le)), lam(tongKhuc(hh, 0, 12), 2), lam(tongKhuc(hh, 6, 12), 2),
      lam(soHuu(x.sl_tb) / 3, 2), t ? lam(sl, 2) : null, t ? chu(t.dvt) || null : null, bac,
      bac && bac !== 'B1' && bac !== 'B2' ? lam(sl / (sl3 / 3), 2) : null, p ? [p.sd, p.gt, p.qua, p.tre] : null,
      t && t.chung === true ? 1 : 0,
    ]);
  }
  for (const n of Object.keys(kt)) kt[n][1] = lam(kt[n][1], 2);
  ma.sort((a, b) => tongKhuc(b[4], 6, 12) - tongKhuc(a[4], 6, 12) || (a[0] < b[0] ? -1 : 1));
  return { ma, kt };
};

/** Dòng thô của danh sách mã (xuất 13 tháng, tồn, xuất ròng) — không cần đơn đang về, nên chạy song song với tinhPo */
export interface MaTho { xuat: Dong[]; ton: Dong[]; rong: Dong[] }
export const docMaTho = async (moc: MocTH, coGop: boolean, coGia: boolean, chay: Chay): Promise<MaTho> => {
  const t13 = moc.thang.slice(-SO_THANG_VE), d = soDo(coGia), tb = t13.slice(9, 12);
  const mang = (bt: string) => `ARRAY[${t13.map(t => `COALESCE(SUM(${bt}) FILTER (WHERE b.thang = '${t}'), 0)::float8`).join(', ')}]`;
  const tonThu = async (sql: string): Promise<Dong[]> => {
    try { return await doc(chay, sql); } catch (e) { if (laThieuBangHoacCot(e)) return []; throw e; }
  };
  // Gọi cùng lúc: chay là hàng đợi (xepHang) thì tự giới hạn số câu chạy
  const [xuat, rong, ton, ten] = await Promise.all([
    doc(chay, `SELECT b.k_ma AS ma, (ARRAY_AGG(b.k_nhom ORDER BY b.thang DESC, b.k_nhom DESC))[1] AS nhom,
        ${coGop ? '(ARRAY_AGG(b.ten_vat_tu ORDER BY b.ngay_ten DESC NULLS LAST, b.ten_vat_tu DESC NULLS LAST))[1]' : 'NULL::text'} AS ten, MAX(b.k_dvt) AS dvt,
        ${mang(d.th)} AS th, ${mang(d.hh)} AS hh, COALESCE(SUM(b.th_sl) FILTER (WHERE b.thang IN (${DS_SQL(tb)})), 0)::float8 AS sl_tb
      FROM ${nguonTu(coGop, t13[0], t13[12])} b WHERE ${HIEN_GOP} AND b.k_ma IS NOT NULL GROUP BY b.k_ma`),
    // Xuất ròng 3 / 12 tháng tới ngày chốt — chỉ lấy số lượng (không lấy cột tiền gt3 / gt12)
    moc.ton ? doc(chay, `SELECT z.ma, z.sl3, z.sl12 FROM (${sqlXuatRong(moc.ton, coGop)}) z`) : Promise.resolve([]),
    moc.ton ? tonThu(`SELECT ${sqlKhoaMa('t.ma_vat_tu')} AS ma, SUM(t.so_luong)::float8 AS sl, MAX(NULLIF(upper(btrim(t.dvt)), '')) AS dvt,
        bool_or(NULLIF(btrim(t.ten_cong_trinh), '') IS NULL OR t.ten_cong_trinh ILIKE '%CHUNG%') AS chung
      FROM ton_kho_vt t WHERE t."date" = '${moc.ton}'::date GROUP BY 1`) : Promise.resolve([]),
    // Đường dự phòng (chưa có bảng gộp): sắp xếp tên theo ngày trên mọi dòng gốc thì quá hạn => lấy tên riêng, 1 tên mỗi mã
    coGop ? Promise.resolve([]) : doc(chay, `SELECT ${sqlKhoaMa('x.ma_vat_tu')} AS ma, MAX(x.ten_vat_tu) AS ten
      FROM ${BANG_TIEU_HAO} x WHERE x.thang IN (${DS_SQL(t13)}) GROUP BY 1`),
  ]);
  if (!coGop) {
    const m = new Map(ten.map(x => [String(x.ma), x.ten]));
    for (const x of xuat) x.ten = m.get(String(x.ma)) ?? '';
  }
  return { xuat, ton, rong };
};
export const tinhMa = async (moc: MocTH, coGop: boolean, po: KetQuaPo['po'], coGia: boolean, chay: Chay): Promise<KetQuaMa> => {
  const r = await docMaTho(moc, coGop, coGia, chay);
  return ghepMa(r.xuat, r.ton, r.rong, po, coGia);
};

// ---------------------------------------------------------------------------
// LỆNH SX CHƯA GHÉP CT / HEX
// ---------------------------------------------------------------------------
/**
 * [lệnh, nhóm, khối (xưởng / plant), số dòng, giá trị (không quyền giá: null), từ, đến (dòng chưa ghép),
 *  ngày xuất đầu của CẢ lệnh (mọi dòng, mọi nhóm, từ tháng đầu của 13 tháng; '' = không có lệnh), số nhóm (chỉ khi gộp theo lệnh)]
 */
export type LenhTH = [string, string, string, number, number | null, string, string, string, number?];
export interface KetQuaLenh {
  tu: string;
  lenh: LenhTH[];
  /** nhóm => [số lệnh, số dòng, số đo, số dòng không có lệnh] */
  lenhN: Record<string, [number, number, number, number]>;
  soLenh: number;
}
export const gomLenh = (tu: string, rows: Dong[], coGia: boolean): KetQuaLenh => {
  const lenhN: KetQuaLenh['lenhN'] = {}, co = new Set<string>();
  for (const x of rows) {
    const o = (lenhN[String(x.n)] ??= [0, 0, 0, 0]), sd = soHuu(x.sd), so = chu(x.o);
    if (so) { co.add(so); o[0] += 1; } else o[3] += sd;
    o[1] += sd;
    o[2] += soHuu(x.v);
  }
  for (const n of Object.keys(lenhN)) lenhN[n][2] = lam(lenhN[n][2]);
  const lenh = rows.slice().sort((a, b) => soHuu(b.v) - soHuu(a.v)).map((x): LenhTH =>
    [chu(x.o), String(x.n), chu(x.xuong), soHuu(x.sd), coGia ? lam(x.v) : null, chu(x.tu), chu(x.den), chu(x.o) ? chu(x.tu_lenh) || chu(x.tu) : '']);
  return { tu, lenh, lenhN, soLenh: co.size };
};
/**
 * Gộp dòng (lệnh × nhóm) về 1 dòng mỗi lệnh: nhóm / khối chính = nhóm có số đo lớn nhất, [8] = số nhóm.
 * Dòng không có lệnh gộp thành 1 dòng. Xếp theo giá trị (không quyền giá: số dòng) giảm dần.
 */
export const gopTheoLenh = (ds: LenhTH[]): LenhTH[] => {
  const M = new Map<string, { r: LenhTH; dinh: number }>();
  for (const x of ds) {
    const e = M.get(x[0]), v = x[4] ?? x[3];
    if (!e) { M.set(x[0], { r: [x[0], x[1], x[2], x[3], x[4], x[5], x[6], x[7], 1], dinh: v }); continue; }
    const r = e.r;
    if (v > e.dinh) { r[1] = x[1]; r[2] = x[2]; e.dinh = v; }
    r[3] += x[3];
    r[4] = r[4] === null || x[4] === null ? null : lam(r[4] + x[4]);
    if (x[5] && (!r[5] || x[5] < r[5])) r[5] = x[5];
    if (x[6] > r[6]) r[6] = x[6];
    if (x[7] && (!r[7] || x[7] < r[7])) r[7] = x[7];
    r[8] = (r[8] ?? 1) + 1;
  }
  return [...M.values()].map(e => e.r).sort((a, b) => (b[4] ?? b[3]) - (a[4] ?? a[3]) || b[3] - a[3]);
};
/**
 * Lệnh chưa ghép CT / HEX + chưa ghép thuộc lệnh MỚI — 1 câu thay 2 câu cũ (sqlLenhChuaGhep + sqlChuaGhepLenhMoi; 01/12/2026 tối ưu
 * thời gian): 2 câu cũ cùng tính "ngày xuất đầu của cả lệnh" bằng 1 lượt quét bảng gốc 13 tháng (~395 nghìn dòng) — nay tính 1 lần cho
 * cả hai; dòng chưa ghép 3 tháng của lệnh lấy lại từ dòng chưa ghép 13 tháng (c), khỏi quét lần nữa.
 *   c   = dòng chưa ghép (4 loại xuất, mọi mã) 13 tháng, gộp (tháng, nhóm, lệnh) — gồm cả dòng không lệnh (o = '');
 *   d   = ngày xuất đầu của CẢ lệnh (mọi dòng, mọi loại xuất, từ tháng đầu 13 tháng, không chặn trên) cho mọi lệnh của c —
 *         02/12/2026: câu con MIN theo từng lệnh đi chỉ mục xuat_tieu_hao_vt_order_ngay_idx (btrim(order_sx), ngay) thay vì quét
 *         ~395 nghìn dòng 13 tháng rồi JOIN (1,2–2,9 s). Mỗi lệnh của lo đều có dòng (lo lấy từ c) => cùng tập dòng như JOIN cũ;
 *         SỬA BIỂU THỨC btrim(x.order_sx::text) THÌ PHẢI TẠO LẠI CHỈ MỤC (backend/sql/2026-12-02_xuat_tieu_hao_vt_order_ngay_idx.sql);
 *   'l' = lệnh × nhóm (trừ BTP / TP) của SO_THANG_LENH tháng cuối + tu_lenh (thẻ + cột chồng tính tuổi lệnh cùng cách);
 *   'c' = chưa ghép thuộc lệnh mới (lần xuất đầu sau toi − TUOI_LENH_MOI) theo (tháng, nhóm), bỏ dòng không lệnh.
 * Ghép d vào c bằng UNION ALL + MIN theo cửa sổ PARTITION BY lệnh, không JOIN (planner ước 1 dòng mỗi bên => vòng lồng, ~10 giây).
 * Dòng 'l' giữ ĐÚNG thứ tự của câu cũ (gomLenh xếp ổn định theo giá trị => dòng bằng giá trị giữ thứ tự SQL): cửa sổ nhận cùng dãy
 * dòng như cũ — l xếp (lệnh, nhóm), d chỉ lệnh của l (dl: lọc bằng cửa sổ, không IN / JOIN — planner ước 1 dòng => vòng lồng 25 s),
 * xếp theo lệnh. goc = số đo dòng gốc (soDo).
 * Đã thử 1 lượt quét chung cả g0 / n22 (GROUPING SETS): ít đọc đĩa hơn nhưng gộp 395 nghìn dòng trên 1 luồng tốn CPU, chậm hơn 4 câu
 * cũ khi bảng đã nằm trong bộ đệm — bỏ.
 */
export const sqlChuaGhep13 = (moc: MocTH, goc: string): string => {
  const t = moc.thang, n = t.length - 1, dau13 = t[n - SO_THANG_VE + 1], tuL = t[n - SO_THANG_LENH + 1], den = t[n];
  const anN = (c: string) => `${c} NOT IN (${NHOM_BTP_SQL})`;
  return `
  WITH c AS MATERIALIZED (
    SELECT x.thang, ${K_NHOM} AS n, COALESCE(btrim(x.order_sx::text), '') AS o,
      MAX(COALESCE(NULLIF(btrim(x.xuong), ''), btrim(x.plant::text))) AS xuong, COUNT(*)::int AS sd, SUM(${goc}) AS v,
      MIN(x.ngay) AS tu, MAX(x.ngay) AS den
    FROM ${BANG_TIEU_HAO} x
   WHERE x.thang >= '${dau13}' AND x.thang <= '${den}' AND ${CHUA_GHEP} AND ${K_MVT} IN ('261','262','Z14','Z15')
   GROUP BY 1, 2, 3),
  lo AS MATERIALIZED (SELECT DISTINCT o FROM c WHERE o <> ''),
  d AS MATERIALIZED (
    SELECT lo.o, (SELECT MIN(x.ngay) FROM ${BANG_TIEU_HAO} x WHERE btrim(x.order_sx::text) = lo.o AND x.thang >= '${dau13}') AS n0 FROM lo),
  l AS MATERIALIZED (
    SELECT o, n, MAX(xuong) AS xuong, SUM(sd)::int AS sd, SUM(v)::float8 AS v, to_char(MIN(tu), 'YYYY-MM-DD') AS tu, to_char(MAX(den), 'YYYY-MM-DD') AS den
      FROM c WHERE thang >= '${tuL}' AND ${anN('n')} GROUP BY 1, 2),
  dl AS MATERIALIZED (SELECT z.o, z.n0 FROM (SELECT o, n0, la, bool_or(la) OVER (PARTITION BY o) AS co
      FROM (SELECT o, NULL::date AS n0, TRUE AS la FROM l UNION ALL SELECT o, n0, FALSE FROM d) y) z WHERE NOT z.la AND z.co),
  ul AS ((SELECT o, n, xuong, sd, v, tu, den, NULL::date AS n0, TRUE AS la FROM l ORDER BY o, n)
         UNION ALL (SELECT o, NULL, NULL, 0, 0, NULL, NULL, n0, FALSE FROM dl ORDER BY o)),
  wl AS (SELECT ul.*, MIN(ul.n0) OVER (PARTITION BY ul.o) AS m0 FROM ul),
  uc AS (SELECT o, thang, n, v::float8 AS v, NULL::date AS n0 FROM c WHERE o <> '' UNION ALL SELECT o, NULL, NULL, 0, n0 FROM d),
  wc AS (SELECT uc.thang, uc.n, uc.v, MIN(uc.n0) OVER (PARTITION BY uc.o) AS m0 FROM uc)
  SELECT 'l' AS k, wl.o, wl.n, wl.xuong, wl.sd, wl.v, wl.tu, wl.den, to_char(wl.m0, 'YYYY-MM-DD') AS tu_lenh, NULL::text AS thang FROM wl WHERE wl.la
  UNION ALL
  SELECT 'c', NULL, wc.n, NULL, NULL, SUM(wc.v)::float8, NULL, NULL, NULL, wc.thang FROM wc
   WHERE wc.thang IS NOT NULL AND wc.m0 >= '${moc.toi}'::date - ${TUOI_LENH_MOI} AND ${anN('wc.n')} GROUP BY wc.thang, wc.n`;
};
/** Kết quả sqlChuaGhep13 tách theo loại dòng — tên cột như 2 câu cũ */
export interface ChuaGhep13 { lenh: Dong[]; cgm: Dong[] }
export const tachChuaGhep13 = (rows: Dong[]): ChuaGhep13 => {
  const ra: ChuaGhep13 = { lenh: [], cgm: [] };
  for (const x of rows) {
    if (x.k === 'l') ra.lenh.push({ o: x.o, n: x.n, xuong: x.xuong, sd: x.sd, v: x.v, tu: x.tu, den: x.den, tu_lenh: x.tu_lenh });
    else if (x.k === 'c') ra.cgm.push({ thang: x.thang, n: x.n, v: x.v });
  }
  return ra;
};

// ---------------------------------------------------------------------------
// CÔNG TRÌNH / XƯỞNG
// ---------------------------------------------------------------------------
/** [khoá, nhóm, th[], hh[], số mã 6 tháng đủ + tháng này] */
export type KhoaNhom = [string, string, number[], number[], number];
const tinhKhoa = async (bt: string, ms: string[], tu7: string, coGop: boolean, coGia: boolean, chay: Chay,
  nguon = nguonTu(coGop, ms[0], ms[ms.length - 1]), params: unknown[] = []): Promise<KhoaNhom[]> => {
  const d = soDo(coGia), le = coGia ? 1 : 0;
  // Gộp 2 bậc (theo mã trước) để đếm mã khác nhau bằng hash, không sắp xếp cả bảng
  const tong = (c: string) => `ARRAY[${ms.map((_, i) => `COALESCE(SUM(${c}${i}), 0)::float8`).join(', ')}]`;
  const cot = (c: string, b: string) => ms.map((t, i) => `SUM(${b}) FILTER (WHERE b.thang = '${t}') AS ${c}${i}`).join(', ');
  const r = (await chay(`SELECT k, n, ${tong('t')} AS th, ${tong('h')} AS hh, (COUNT(m) FILTER (WHERE gan))::int AS so FROM (
      SELECT ${bt} AS k, b.k_nhom AS n, b.k_ma AS m, ${cot('t', d.th)}, ${cot('h', d.hh)}, bool_or(b.thang >= '${tu7}') AS gan
      FROM ${nguon} b WHERE ${HIEN_GOP} GROUP BY 1, 2, 3) z GROUP BY 1, 2`, params)).rows as Dong[];
  return r.map(x => [String(x.k), String(x.n), (x.th as unknown[]).map(v => lam(v, le)), (x.hh as unknown[]).map(v => lam(v, le)), soHuu(x.so)]);
};

/** HEX của 1 công trình (KHOA_TRONG = chưa ghép CT): gộp từ bảng gốc vì bảng gộp không có HEX */
const tinhHex = (ct: string, t7: string[], coGia: boolean, chay: Chay): Promise<KhoaNhom[]> => tinhKhoa(
  `COALESCE(b.k_hex, '${KHOA_TRONG}')`, t7, t7[0], false, coGia, chay, `(${sqlGopTieuHao({
    where: `x.thang >= '${t7[0]}' AND x.thang <= '${t7[t7.length - 1]}' AND COALESCE(upper(NULLIF(btrim(x.ma_ct), '')), '${KHOA_TRONG}') = $1`,
    theoHex: true, coTen: false,
  })})`, [ct]);

// ---------------------------------------------------------------------------
// CHỨNG TỪ của 1 ô số (danh sách: tinhChiTietTieuHao của routes/vatTu.ts + phạm vi của view này: HIEN_GOP)
// ---------------------------------------------------------------------------
/** Cỡ trang tối đa: giữ 1 lượt trả dưới giới hạn 4,5 MB của Vercel */
export const CO_CHUNG_TU_TOI_DA = 4000;
const CO_CHUNG_TU_CACHE = 500;
export interface ThamSoChungTu {
  loc: BoLocTieuHao; t: { ma: string | null; dvt: string | null; trang: number; co: number }; lenh: string | null; g0: boolean;
  /** Đoạn ngày (bộ lọc kỳ, 01/12/2026): ngayTu / ngayDen 'YYYY-MM-DD' — cắt thêm trong khoảng tháng tu / den. null = cả tháng */
  ngay?: [string, string] | null;
}
const laNgayCt = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && chuNgay(utcNgay(v)) === v;
export const docThamSoChungTu = (query: Dong): ThamSoChungTu => {
  const kq = docBoLocTieuHao(query);
  if (!kq.hopLe) throw new LoiThamSo('loi' in kq ? kq.loi : '');
  const t = docThamSoChiTietTH(query);
  if (!t || t.co > CO_CHUNG_TU_TOI_DA) throw new LoiThamSo('Tham số chứng từ không hợp lệ');
  const { lenh, ngayTu, ngayDen } = query;
  if (lenh !== undefined && (typeof lenh !== 'string' || !lenh || lenh.length > 50)) throw new LoiThamSo('Lệnh sản xuất không hợp lệ');
  // Bộ lọc tính đủ mọi nhóm như trang (02/12/2026); BTP / TP vẫn bỏ qua HIEN_GOP (dkChungTu).
  const x: ThamSoChungTu = { loc: kq.loc, t, lenh: lenh === undefined ? null : String(lenh), g0: query.g0 === '1' };
  if (ngayTu !== undefined || ngayDen !== undefined) {
    if (!laNgayCt(ngayTu) || !laNgayCt(ngayDen) || ngayTu > ngayDen) throw new LoiThamSo('Đoạn ngày không hợp lệ (YYYY-MM-DD)');
    x.ngay = [ngayTu, ngayDen];
  }
  return x;
};
export const dkChungTu = ({ lenh, g0, ngay }: Pick<ThamSoChungTu, 'lenh' | 'g0' | 'ngay'>): ThemDkTH => p => [
  HIEN_GOP,
  ...(lenh === null ? [] : [`COALESCE(btrim(b.order_sx::text), '') = ${p(lenh === KHOA_TRONG ? '' : lenh)}`]),
  ...(g0 ? ['COALESCE(b.gia_tri, 0) = 0'] : []),
  ...(ngay ? [`b.ngay >= ${p(ngay[0])}::date AND b.ngay <= ${p(ngay[1])}::date`] : []),
];
export interface ChungTuTH {
  tong: number;
  /** Cộng của MỌI dòng khớp lọc (chỉ trả ở trang 1): giá trị (triệu; không quyền giá: null), SL (chỉ khi lọc 1 mã) */
  tongGt: number | null; tongSl: number | null;
  dong: DongChungTu[];
}
const tinhChungTu = async (x: ThamSoChungTu, homNay: string, chay: Chay): Promise<ChungTuTH> => {
  const them = dkChungTu(x), params: unknown[] = [];
  const where = sqlDieuKienChiTietTH(x.loc, x.t, params, them);
  const lay = () => tinhChiTietTieuHao(x.loc, x.t, homNay, null, chay, them);
  // Ô tìm quét cả bảng: danh sách đã đủ trong 1 trang thì cộng luôn, khỏi quét lần 2
  const tim = x.loc.so.length + x.loc.chu.length > 0, truoc = tim ? await lay() : null;
  if (truoc && x.t.trang === 1 && truoc.tong === truoc.dong.length) {
    const cong = (k: 'giaTri' | 'sl') => truoc.dong.reduce((a, d) => a + (d[k] ?? 0), 0);
    return { tong: truoc.tong, tongGt: lam(cong('giaTri'), 2), tongSl: x.t.ma ? lam(cong('sl'), 3) : null, dong: truoc.dong };
  }
  const [ds, tg] = await Promise.all([
    truoc ?? lay(),
    x.t.trang > 1 ? Promise.resolve(null) : chay(`WITH b AS (${sqlNguonTieuHao()})
      SELECT SUM(b.th_gt + b.hh_gt)::float8 AS gt, SUM(b.th_sl + b.hh_sl)::float8 AS sl FROM b ${where}`, params),
  ]);
  const r = tg?.rows[0] as Dong | undefined;
  return { tong: ds.tong, tongGt: r ? lam(r.gt, 2) : null, tongSl: r && x.t.ma ? lam(r.sl, 3) : null, dong: ds.dong };
};

// ---------------------------------------------------------------------------
// TỔNG QUAN
// ---------------------------------------------------------------------------
export interface NhomTH {
  ten: string;
  th: number[]; hh: number[];
  /** Số đo chưa ghép cả CT lẫn HEX */
  cg: number[];
  /** Phần của cg thuộc lệnh MỚI (lần xuất đầu < TUOI_LENH_MOI ngày); cg − cgm = lệnh cũ + dòng không lệnh */
  cgm: number[];
  /** Số dòng Z14 theo tháng */
  z: number[];
  /** Tiêu hao từ ngày 1 tới cùng ngày, 3 tháng đủ + tháng đang chạy */
  n22: number[];
  /** Số mã có xuất 6 tháng đủ + tháng này */
  ma: number;
  /** Về 3 tháng đủ (có giá: triệu; không: số mã). null = không quyền giá và nhóm chỉ có dòng về KHÔNG mã SAP (không đếm được mã) */
  ve: number | null;
  /** Số mã có tiêu hao 3 tháng đủ (hình Về – Xuất khi không có quyền giá) */
  ma3: number;
  /** Dòng giá trị 0 trong 13 tháng: [dòng, mã] */
  g0: [number, number];
  /** Mã KHO CHUNG sắp hết (B6): [số mã, số đo TB 3 tháng] */
  b6: [number, number];
  kt: [number, number];
}
export interface TongQuanTH {
  chuaCo: false;
  coGia: boolean;
  homNay: string;
  capNhat: { vat_tu: string | null; xuat_tieu_hao_vt: string | null; ton_kho_vt: string | null };
  toi: string;
  ton: string | null;
  thang: string[];
  /** Tháng đầu thật của bảng (MocTH.dauBang) */
  dauBang: string;
  n: Record<string, NhomTH>;
  /** Xưởng × nhóm, 13 tháng */
  xu: KhoaNhom[];
  /** Mã sắp hết (bậc B6, cả kho chung lẫn gán công trình — cột 13 phân biệt) — cùng dạng dòng của v3/ma */
  b6: MaTH[];
  /** Tuổi lệnh mới (ngày) dùng tách cgm */
  tuoiLenh: number;
  lenhTu: string;
  lenhN: KetQuaLenh['lenhN'];
  soLenh: number;
  /** Phần không tính (BTP / TP xuất lại vào lệnh — tính trùng) trong 3 tháng đủ: [nhóm, th, hh] */
  an: Array<[string, number, number]>;
  /** Nhóm chỉ có dòng không tính (BTP / TP, mọi tháng) */
  nhomAn: string[];
  /** Nhóm có về mà không có xuất tiêu hao: [nhóm, về] */
  veNgoai: Array<[string, number | null]>;
  /** Chứng từ ghi ngày sau ngày dữ liệu trong tháng đang chạy: [dòng, số đo (không quyền giá: null)] */
  tuongLai: [number, number | null];
  /** Tháng đầu tiên có chứng từ 262; null = chưa có */
  dau262: string | null;
}
export type ChuaCoTH = { chuaCo: true; homNay: string };

interface Goc { moc: MocTH; po: KetQuaPo; ma: KetQuaMa; lenh: KetQuaLenh; cgm: Dong[] }

export const dungTongQuan = (
  g: Pick<Goc, 'moc' | 'po' | 'ma' | 'lenh'>, r: { th: Dong[]; n22: Dong[]; maN: Dong[]; g0: Dong[]; xu: KhoaNhom[]; ten: Record<string, string>; cgm?: Dong[] },
  o: { coGia: boolean; homNay: string; capNhat: TongQuanTH['capNhat'] },
): TongQuanTH => {
  const { moc } = g, nT = moc.thang.length, n = nT - 1, le = o.coGia ? 2 : 0;
  const vt = new Map(moc.thang.map((t, i) => [t, i]));
  const ds: Record<string, NhomTH> = {};
  const lay = (m: string): NhomTH => (ds[m] ??= {
    ten: m === KHOA_TRONG ? 'Chưa phân nhóm' : r.ten[m] ? boMaNhom(m, r.ten[m]) : '(không có tên)',
    th: khong(nT), hh: khong(nT), cg: khong(nT), cgm: khong(nT), z: khong(nT), n22: khong(4), ma: 0, ve: 0, ma3: 0, g0: [0, 0], b6: [0, 0], kt: [0, 0],
  });
  const an = new Map<string, [number, number]>(), coDongAn = new Set<string>();
  let dau262: string | null = null;
  for (const x of r.th) {
    const t = String(x.thang), m = String(x.n), i = vt.get(t);
    if (i === undefined) continue;
    if (x.hien === true) {
      if (soHuu(x.sd262) > 0 && (!dau262 || t < dau262)) dau262 = t;
      const e = lay(m);
      e.th[i] = lam(x.th, le); e.hh[i] = lam(x.hh, le); e.cg[i] = lam(x.cg, le); e.z[i] = soHuu(x.z);
    } else {
      coDongAn.add(m);
      if (i >= n - 3 && i < n) {
        const e = an.get(m) ?? [0, 0];
        e[0] += soHuu(x.th); e[1] += soHuu(x.hh);
        an.set(m, e);
      }
    }
  }
  const t4 = moc.thang.slice(-4);
  let tlDong = 0, tlGt = 0;
  for (const x of r.n22) {
    const j = t4.indexOf(String(x.thang));
    if (j >= 0 && ds[String(x.n)]) ds[String(x.n)].n22[j] = lam(x.th, le);
    if (j === 3) { tlDong += soHuu(x.tl); tlGt += soHuu(x.tlv); }
  }
  for (const x of r.cgm ?? []) {
    const e = ds[String(x.n)], i = vt.get(String(x.thang));
    if (e && i !== undefined) e.cgm[i] = Math.min(lam(x.v, le), e.cg[i]);
  }
  for (const x of r.maN) { const e = ds[String(x.n)]; if (e) { e.ma = soHuu(x.m7); e.ma3 = soHuu(x.m3); } }
  for (const x of r.g0) { const e = ds[String(x.n)]; if (e) e.g0 = [soHuu(x.sd), soHuu(x.m)]; }
  const veNgoai: TongQuanTH['veNgoai'] = [];
  for (const [m, v] of g.po.ve) {
    if (m === KHOA_TRONG) continue;
    // Không quyền giá: nhóm chỉ có dòng về không mã (mua ngoài) => null, không ghi 0 mã
    const so = o.coGia ? lam(v.gt) : (v.soMa > 0 || v.khongMa === 0 ? v.soMa : null);
    if (ds[m]) ds[m].ve = so; else veNgoai.push([m, so]);
  }
  for (const m of Object.keys(g.ma.kt)) if (ds[m]) ds[m].kt = g.ma.kt[m];
  const b6 = g.ma.ma.filter(x => x[10] === BAC_TON[5]);
  for (const x of b6) { const e = ds[x[2]]; if (e && x[13] === 1) { e.b6[0] += 1; e.b6[1] += tongKhuc(x[4], 9, 12) / 3; } }
  for (const m of Object.keys(ds)) ds[m].b6[1] = lam(ds[m].b6[1], 2);
  return {
    chuaCo: false, coGia: o.coGia, homNay: o.homNay, capNhat: o.capNhat, toi: moc.toi, ton: moc.ton, thang: moc.thang, dauBang: moc.dauBang, n: ds, xu: r.xu, b6,
    tuoiLenh: TUOI_LENH_MOI,
    lenhTu: g.lenh.tu, lenhN: g.lenh.lenhN, soLenh: g.lenh.soLenh,
    an: [...an].map(([m, v]): [string, number, number] => [m, lam(v[0]), lam(v[1])]).sort((a, b) => b[1] - a[1]),
    nhomAn: [...coDongAn].filter(m => !ds[m]).sort(), veNgoai: veNgoai.sort((a, b) => (a[0] < b[0] ? -1 : 1)),
    tuongLai: [tlDong, o.coGia ? lam(tlGt) : null], dau262,
  };
};

/**
 * Phần riêng của tổng quan — chỉ cần mốc nên chạy song song với layGoc qua cùng hàng đợi (câu y như cũ; chưa ghép thuộc lệnh mới
 * nằm trong sqlChuaGhep13 của layGoc: Goc.cgm).
 */
const docTongQuan = async (moc: MocTH, coGop: boolean, coGia: boolean, chay: Chay) => {
  const t = moc.thang, n = t.length - 1, d = soDo(coGia), ngay = Number(moc.toi.slice(8)), tu7 = t[n - 6];
  const t13 = t.slice(-SO_THANG_VE);
  const [n22, th, xu, g0, ten, maN] = await Promise.all([
    doc(chay, `SELECT x.thang, ${K_NHOM} AS n,
        COALESCE(SUM(${d.goc}) FILTER (WHERE ${LA_TH} AND extract(day FROM x.ngay) <= ${ngay}), 0)::float8 AS th,
        (COUNT(*) FILTER (WHERE x.ngay > '${moc.toi}'::date))::int AS tl, COALESCE(SUM(${d.goc}) FILTER (WHERE x.ngay > '${moc.toi}'::date), 0)::float8 AS tlv
      FROM ${BANG_TIEU_HAO} x WHERE x.thang IN (${DS_SQL(t.slice(-4))}) AND ${HIEN_GOC} GROUP BY 1, 2`),
    doc(chay, `SELECT b.thang, b.k_nhom AS n, ${HIEN_GOP} AS hien,
        SUM(${d.th})::float8 AS th, SUM(${d.hh})::float8 AS hh,
        COALESCE(SUM(${d.th} + ${d.hh}) FILTER (WHERE b.chua_ghep), 0)::float8 AS cg, (COALESCE(SUM(b.sd) FILTER (WHERE b.k_loai = 'HH'), 0))::int AS z,
        SUM(b.sd_262)::int AS sd262
      FROM ${nguonTu(coGop, t[0], t[n])} b GROUP BY 1, 2, 3`),
    tinhKhoa('b.k_xuong', t13, tu7, coGop, coGia, chay),
    doc(chay, `SELECT ${K_NHOM} AS n, COUNT(*)::int AS sd, COUNT(DISTINCT x.ma_vat_tu)::int AS m
      FROM ${BANG_TIEU_HAO} x WHERE x.thang >= '${t13[0]}' AND x.thang <= '${t[n]}' AND COALESCE(x.gia_tri, 0) = 0 AND ${HIEN_GOC} GROUP BY 1`),
    docTenNhom(chay),
    doc(chay, `SELECT n, COUNT(*)::int AS m7, (COUNT(*) FILTER (WHERE m3))::int AS m3 FROM (
        SELECT b.k_nhom AS n, b.k_ma AS m, bool_or(b.k_loai = 'TH' AND b.thang BETWEEN '${t[n - 3]}' AND '${t[n - 1]}') AS m3
        FROM ${nguonTu(coGop, tu7, t[n])} b WHERE ${HIEN_GOP} AND b.k_ma IS NOT NULL GROUP BY 1, 2) z GROUP BY 1`),
  ]);
  return { n22, th, xu, g0, ten, maN };
};

// ---------------------------------------------------------------------------
// PHÂN TÍCH 12 THÁNG ĐỦ (thiết kế lại 30/11/2026, người dùng chốt): mã cho khối xu hướng + hao hụt, loại sản phẩm
//   - 12 tháng đủ = 12 tháng liền trước tháng đang chạy; nửa đầu = 6 tháng đầu, nửa sau = 6 tháng cuối.
//   - Mã: đọc dòng gộp (bảng gộp có k_ct, k_ma đúng). Tỷ phần công trình lớn nhất tính theo SỐ LƯỢNG (không cần quyền giá).
//   - Loại sản phẩm: PHẢI đọc bảng gốc — bảng gộp chỉ giữ MAX(phan_loai) theo khoá không có phân loại nên sai ở trục này
//     (CỬA 143 tỷ theo bảng gộp so với 74,5 tỷ thật). Dòng không có phân loại = '-' (Chưa phân loại).
//   - Không quyền giá: số đo = số dòng chứng từ, câu SQL không chọn cột tiền nào (như soDo).
// ---------------------------------------------------------------------------
export const SO_THANG_PT = 12;
/** Ngưỡng tối thiểu 12 tháng của mã (đủ dữ liệu / xét hao hụt): có giá = triệu đồng; không có giá = số dòng chứng từ */
export const NGUONG_MA_PT = { gia: 200, dong: 60 } as const;
/** Mã 'đủ dữ liệu' để nói xu hướng: có xuất ở ít nhất bấy nhiêu / 12 tháng */
export const SO_THANG_CO_XUAT = 9;
/** Mã xét hao hụt: có Z14 ở ít nhất bấy nhiêu tháng */
export const SO_THANG_Z14 = 3;
/** Hao hụt trên ngưỡng này (% của tiêu hao + hao hụt) = nghi hạch toán Z14 như xuất chính: gắn cờ, không xếp hạng */
export const PT_HH_NGHI = 50;
/** Số mã lớn nhất gửi cho MỖI cặp (loại SP, nhóm SAP) — trang lọc theo nhóm rồi lấy 10 mã đầu (01/12/2026: khối loại SP ăn theo bộ lọc).
 *  Đo 01/12: 120 => ~1.550 dòng mã, +~130 KB trước nén; câu vẫn 5–9 s. */
export const SO_MA_LOAI = 10;
/**
 * Ngoài mã đủ dữ liệu / xét hao hụt: gửi thêm tối đa bấy nhiêu mã lớn nhất (tiêu hao 12 tháng) của TỪNG nhóm SAP, kể cả mã không
 * xuất đều tháng (hàng theo dự án, mã mới chỉ xuất ở nửa sau) — để bảng mã khi lọc 1 nhóm giải thích được mức tăng của nhóm
 * (30/11/2026: Da +275% mà 0 mã đủ dữ liệu). Đo 30/11: 270 => 485 mã, 55 => 83 KB (có giá); 517 => 678 mã, 80 => 99 KB (số dòng).
 */
export const SO_MA_NHOM_PT = 30;
/** Ngưỡng nhỏ của mã thêm theo nhóm = ngưỡng mã ÷ bấy nhiêu */
export const CHIA_NGUONG_NHOM = 10;

/**
 * [0 mã, 1 tên, 2 nhóm, 3 ĐVT, 4 tiêu hao 12 tháng đủ, 5 hao hụt 12 tháng, 6 hao hụt nửa đầu, 7 hao hụt nửa sau,
 *  8 SL tiêu hao nửa đầu, 9 SL nửa sau, 10 số tháng có Z14, 11 tỷ phần SL vào công trình lớn nhất (0–1; null = không có SL),
 *  12 công trình lớn nhất (null = phần lớn chưa ghép)]
 */
export type MaPT = [string, string, string, string, number[], number, number, number, number, number, number, number | null, string | null];
/** nhom: [nhóm, tiêu hao, hao hụt, tiêu hao nửa đầu] — ĐỦ mọi nhóm, giảm dần; ma: [mã, tên, nhóm, ĐVT, tiêu hao, SL] — tối đa SO_MA_LOAI mã MỖI nhóm.
 *  Trang lọc theo Nhóm SAP rồi cộng lại (frontend v3/phanTich lspTheoNhom). */
export interface LoaiSP {
  k: string; th: number; hh: number; th1: number; th2: number;
  nhom: Array<[string, number, number, number]>;
  ma: Array<[string, string, string, string, number, number]>;
}
export interface PhanTichTH {
  chuaCo: false; coGia: boolean; homNay: string;
  /** 12 tháng đủ */
  t12: string[];
  /** Số mã có tiêu hao trong 12 tháng */
  soMa: number;
  /** Ngưỡng mã (triệu hoặc số dòng) */
  nguong: number;
  /** Ngưỡng nhỏ của mã thêm theo nhóm (nguong ÷ CHIA_NGUONG_NHOM) */
  nguongNhom: number;
  /** Mã đủ dữ liệu HOẶC đủ lớn để xét hao hụt (laMaDu / laMaHh) + tối đa SO_MA_NHOM_PT mã lớn nhất mỗi nhóm từ nguongNhom */
  ma: MaPT[];
  lsp: LoaiSP[];
}

export const tongMang = (a: number[]): number => a.reduce((x, y) => x + y, 0);
/** Mã đủ dữ liệu để nói xu hướng: có xuất ≥ SO_THANG_CO_XUAT / 12 tháng và tiêu hao 12 tháng ≥ ngưỡng */
export const laMaDu = (x: MaPT, nguong: number): boolean => x[4].filter(v => v > 0).length >= SO_THANG_CO_XUAT && tongMang(x[4]) >= nguong;
/** % hao hụt 12 tháng của mã (null = không có tiêu hao lẫn hao hụt) */
export const ptHhMa = (x: MaPT): number | null => { const t = tongMang(x[4]) + x[5]; return t > 0 ? (x[5] / t) * 100 : null; };
/** Mã xét hao hụt: tiêu hao + hao hụt ≥ ngưỡng và (Z14 ≥ SO_THANG_Z14 tháng hoặc % hao hụt > PT_HH_NGHI — để gắn cờ) */
export const laMaHh = (x: MaPT, nguong: number): boolean =>
  x[5] > 0 && tongMang(x[4]) + x[5] >= nguong && (x[10] >= SO_THANG_Z14 || (ptHhMa(x) ?? 0) > PT_HH_NGHI);

/** Câu mã 12 tháng (dòng gộp b). Không quyền giá: soDo(false) — không cột tiền */
export const sqlMaPT = (t12: string[], coGop: boolean, coGia: boolean): string => {
  const d = soDo(coGia), h2 = t12[6];
  return `SELECT b.k_ma AS ma, (ARRAY_AGG(b.k_nhom ORDER BY b.thang DESC, b.k_nhom DESC))[1] AS nhom,
      ${coGop ? '(ARRAY_AGG(b.ten_vat_tu ORDER BY b.ngay_ten DESC NULLS LAST, b.ten_vat_tu DESC NULLS LAST))[1]' : 'NULL::text'} AS ten, MAX(b.k_dvt) AS dvt,
      ARRAY[${t12.map(t => `COALESCE(SUM(${d.th}) FILTER (WHERE b.thang = '${t}'), 0)::float8`).join(', ')}] AS th,
      COALESCE(SUM(${d.hh}), 0)::float8 AS hh, COALESCE(SUM(${d.hh}) FILTER (WHERE b.thang < '${h2}'), 0)::float8 AS hh1,
      COALESCE(SUM(b.th_sl) FILTER (WHERE b.thang < '${h2}'), 0)::float8 AS sl1, COALESCE(SUM(b.th_sl) FILTER (WHERE b.thang >= '${h2}'), 0)::float8 AS sl2,
      (COUNT(DISTINCT b.thang) FILTER (WHERE b.k_loai = 'HH'))::int AS z
    FROM ${nguonTu(coGop, t12[0], t12[11])} b WHERE ${HIEN_GOP} AND b.k_ma IS NOT NULL GROUP BY b.k_ma`;
};
/** Công trình lớn nhất của mỗi mã theo SL tiêu hao 12 tháng (k_ct null = chưa ghép, không tính là 1 công trình) */
export const sqlCtMaPT = (t12: string[], coGop: boolean): string => `
  SELECT z.m AS ma, MAX(z.sl) FILTER (WHERE z.ct IS NOT NULL)::float8 AS lon, SUM(z.sl)::float8 AS tong,
         (ARRAY_AGG(z.ct ORDER BY z.sl DESC) FILTER (WHERE z.ct IS NOT NULL))[1] AS ct
    FROM (SELECT b.k_ma AS m, b.k_ct AS ct, SUM(b.th_sl) AS sl FROM ${nguonTu(coGop, t12[0], t12[11])} b
           WHERE ${HIEN_GOP} AND b.k_loai = 'TH' AND b.k_ma IS NOT NULL GROUP BY 1, 2) z
   GROUP BY 1`;
/**
 * Loại sản phẩm × nhóm (dòng 'n') + SO_MA_LOAI mã lớn nhất mỗi cặp loại × nhóm (dòng 'm'), từ BẢNG GỐC 12 tháng đủ.
 * r = gộp theo CỘT THÔ trước (hash, ~350 nghìn dòng => vài chục nghìn) rồi mới tính khoá nhóm / mã / phạm vi trên r (bí danh x,
 * cùng tên cột nên dùng lại K_NHOM / HIEN_GOC); không lấy tên ở đây (tên lấy từ câu mã) để dòng gộp hẹp, khỏi sắp xếp ra đĩa.
 */
export const sqlLoaiSP = (t12: string[], coGia: boolean, coLsp = false): string => {
  const goc = soDo(coGia).goc, h2 = t12[6];
  if (coLsp) {
    // Bảng gộp xuat_tieu_hao_vt_lsp: cùng khoá thô của r + tháng => cộng lại theo khoá thô ra đúng r cũ (12 tháng ĐỦ: không có tháng lẻ)
    const so = coGia ? 'x.gt' : 'x.sd';
    return `WITH r AS MATERIALIZED (
    SELECT x.phan_loai_nhom_sp, x.nguon_nhom, x.nhom_sap, x.ma_vat_tu, x.mvt,
           SUM(${so}) AS v, COALESCE(SUM(${so}) FILTER (WHERE x.thang < '${h2}'), 0) AS v1, SUM(x.sl) AS sl, MAX(x.dvt) AS dvt
      FROM ${BANG_LSP} x WHERE x.thang >= '${t12[0]}' AND x.thang <= '${t12[11]}'
     GROUP BY 1, 2, 3, 4, 5),${G_LSP}
  ${CUOI_LSP}`;
  }
  return `WITH r AS MATERIALIZED (
    SELECT x.phan_loai_nhom_sp, x.nguon_nhom, x.nhom_sap, x.ma_vat_tu, ${K_MVT} AS mvt,
           SUM(${goc})::float8 AS v, COALESCE(SUM(${goc}) FILTER (WHERE x.thang < '${h2}'), 0)::float8 AS v1,
           SUM(-COALESCE(x.so_luong, 0))::float8 AS sl, MAX(NULLIF(upper(btrim(x.dvt)), '')) AS dvt
      FROM ${BANG_TIEU_HAO} x WHERE x.thang >= '${t12[0]}' AND x.thang <= '${t12[11]}' AND ${K_MVT} IN ('261','262','Z14','Z15')
     GROUP BY 1, 2, 3, 4, 5),${G_LSP}
  ${CUOI_LSP}`;
};
/** CTE g của câu loại SP (phân tích + kỳ): loại × nhóm × mã từ r (bí danh x, cùng tên cột bảng gốc => dùng lại K_NHOM / HIEN_GOC) */
const G_LSP = `
  g AS MATERIALIZED (
    SELECT COALESCE(NULLIF(btrim(x.phan_loai_nhom_sp), ''), '${KHOA_TRONG}') AS l, ${K_NHOM} AS n, ${sqlKhoaMa('x.ma_vat_tu')} AS m,
           COALESCE(SUM(x.v) FILTER (WHERE ${LA_TH}), 0)::float8 AS th, COALESCE(SUM(x.v) FILTER (WHERE NOT ${LA_TH}), 0)::float8 AS hh,
           COALESCE(SUM(x.v1) FILTER (WHERE ${LA_TH}), 0)::float8 AS th1, COALESCE(SUM(x.sl) FILTER (WHERE ${LA_TH}), 0)::float8 AS sl, MAX(x.dvt) AS dvt
      FROM r x WHERE ${HIEN_GOC} GROUP BY 1, 2, 3)`;
/** Phần cuối của câu loại SP 1 lượt: dòng 'n' (loại × nhóm) + SO_MA_LOAI mã lớn nhất mỗi cặp (dòng 'm') */
const CUOI_LSP = `SELECT 'n' AS k, l, n, NULL::text AS m, NULL::text AS dvt, SUM(th)::float8 AS th, SUM(hh)::float8 AS hh, SUM(th1)::float8 AS th1, NULL::float8 AS sl
    FROM g GROUP BY l, n
  UNION ALL
  SELECT 'm', l, n, m, dvt, th, hh, th1, sl
    FROM (SELECT g.*, row_number() OVER (PARTITION BY g.l, g.n ORDER BY g.th DESC, g.m) AS r FROM g WHERE g.m IS NOT NULL AND g.th > 0) z WHERE z.r <= ${SO_MA_LOAI}`;

// --- BẢNG GỘP xuat_tieu_hao_vt_lsp (02/12/2026, người dùng duyệt) ------------------------------------------------------
// 1 dòng = (tháng, phan_loai_nhom_sp, nguon_nhom, nhom_sap, ma_vat_tu, mvt chuẩn hoá) của 4 loại xuất 261 / 262 / Z14 / Z15 —
// đúng khoá thô của CTE r trong câu loại SP (sqlLoaiSP, sqlLoaiSpKyManh) + tháng. Câu loại SP cộng lại theo khoá thô thay vì
// gộp ~350 nghìn dòng bảng gốc mỗi lần (đo 02/12: 6–8 s / 12 tháng, kỳ năm 15–26 s). gt / sl = SUM numeric (cộng lại theo thứ
// tự nào cũng ra cùng số), sd = số dòng (không quyền giá), dvt = MAX(ĐVT chuẩn hoá) như r.
// Tháng trọn đọc bảng gộp; ngày lẻ (kỳ tự chọn) đọc bảng gốc theo ngày — cùng cách nguonKy (thang của mỗi dòng = tháng của ngay).
//   GIẢ ĐỊNH thang = to_char(ngay, 'YYYY-MM') (tool nạp đặt thang = f'{ngay:%Y-%m}', ngay NOT NULL; kiểm 02/12/2026: 0 dòng lệch).
//   Bảng này không có cột so_lech như xuat_tieu_hao_vt_sp: thêm đường ghi bảng gốc khác tool nạp thì phải giữ giả định này,
//   nếu không kỳ ngày lẻ sẽ lệch âm thầm (bảng gốc cũng dùng giả định này ở nguonKy).
// DẤU PHIÊN BẢN: table_versions 'xuat_tieu_hao_vt_lsp'.last_updated = ĐÚNG last_updated của 'xuat_tieu_hao_vt' lúc dựng.
//   Route chỉ đọc bảng gộp khi 2 giá trị bằng nhau (SQL_KHOP_LSP); nạp bảng gốc mà chưa dựng lại => lệch => câu cũ trên bảng gốc.
//   Câu đọc bảng gộp lỗi SQLSTATE lớp 42 (thiếu bảng / cột / quyền) => chạy câu cũ; hết giờ / mất kết nối => ném luôn.
// NGUỒN DUY NHẤT của câu dựng: SQL_GOP_LSP / SQL_DAU_LSP. Bản chép: backend/sql/2026-12-02_xuat_tieu_hao_vt_lsp.sql (test so khớp)
//   và tool 13_MR_TIEN\04_NAP_APP\nap-tieu-hao-vat-tu\nap_tieu_hao.py (xoá + dựng lại các tháng vừa nạp trong CÙNG giao dịch:
//   thêm " AND (x.thang = ANY(%s))" trước dòng GROUP BY như ghi_gop, rồi ghi dấu SAU khi cập nhật table_versions 'xuat_tieu_hao_vt').
export const BANG_LSP = 'xuat_tieu_hao_vt_lsp';
/** Biểu thức tiền của câu dựng (câu của người không quyền giá thay bằng NULL — không đọc cột tiền) */
const GT_LSP = 'SUM((-COALESCE(x.gia_tri, 0))::numeric)';
/** Dựng bảng gộp từ bảng gốc (toàn bộ; tool nạp thêm điều kiện tháng trước dòng GROUP BY) */
export const SQL_GOP_LSP = `INSERT INTO xuat_tieu_hao_vt_lsp (thang, phan_loai_nhom_sp, nguon_nhom, nhom_sap, ma_vat_tu, mvt, gt, sd, sl, dvt)
SELECT x.thang, x.phan_loai_nhom_sp, x.nguon_nhom, x.nhom_sap, x.ma_vat_tu, upper(btrim(x.mvt::text)) AS mvt,
       ${GT_LSP} AS gt, COUNT(*)::int AS sd,
       SUM((-COALESCE(x.so_luong, 0))::numeric) AS sl, MAX(NULLIF(upper(btrim(x.dvt)), '')) AS dvt
  FROM xuat_tieu_hao_vt x
 WHERE upper(btrim(x.mvt::text)) IN ('261','262','Z14','Z15')
GROUP BY 1, 2, 3, 4, 5, 6`;
/** Ghi dấu: phiên bản bảng gộp = phiên bản xuat_tieu_hao_vt đang thấy trong giao dịch dựng */
export const SQL_DAU_LSP = `INSERT INTO table_versions (table_name, last_updated)
SELECT 'xuat_tieu_hao_vt_lsp', v.last_updated FROM table_versions v WHERE v.table_name = 'xuat_tieu_hao_vt'
ON CONFLICT (table_name) DO UPDATE SET last_updated = EXCLUDED.last_updated`;
/** Bảng gộp có và dấu khớp phiên bản xuat_tieu_hao_vt hiện tại */
export const SQL_KHOP_LSP = `SELECT to_regclass('xuat_tieu_hao_vt_lsp') IS NOT NULL AND EXISTS (
  SELECT 1 FROM table_versions g JOIN table_versions n ON n.last_updated = g.last_updated
   WHERE g.table_name = 'xuat_tieu_hao_vt_lsp' AND n.table_name = 'xuat_tieu_hao_vt') AS khop`;
/** Dòng bảng gộp tính tại chỗ từ bảng gốc cho điều kiện dk (ngày lẻ của kỳ) — cùng câu dựng; không quyền giá: không đọc cột tiền */
const chonLspGoc = (dk: string, coGia: boolean): string => {
  const s = SQL_GOP_LSP.slice(SQL_GOP_LSP.indexOf('\nSELECT') + 1).replace('\nGROUP BY', ` AND (${dk})\nGROUP BY`);
  return coGia ? s : s.replace(GT_LSP, 'NULL::numeric');
};
/** Kết quả kiểm dấu, nhớ theo pb.khoa tối đa KHOP_LSP_MS (dựng lại bảng gộp bằng file .sql không đổi pb.khoa) */
const KHOP_LSP_MS = 60_000;
let khopLsp: { khoa: string; luc: number; p: Promise<boolean> } | null = null;
/** Bảng gộp loại SP dùng được? Lỗi câu kiểm (mạng / quyền) => false = câu cũ (không nhớ lỗi) */
export const coBangLsp = (khoa: string, chay: Chay): Promise<boolean> => {
  if (khopLsp && khopLsp.khoa === khoa && Date.now() - khopLsp.luc < KHOP_LSP_MS) return khopLsp.p;
  const o = { khoa, luc: Date.now(), p: Promise.resolve(false) };
  o.p = chay(SQL_KHOP_LSP, []).then(r => (r.rows as Dong[])[0]?.khop === true, () => { if (khopLsp === o) khopLsp = null; return false; });
  khopLsp = o;
  return o.p;
};
/**
 * Chỉ quay về câu cũ khi CÂU ĐỌC BẢNG GỘP lỗi SQLSTATE lớp 42 (thiếu bảng / cột 42P01 / 42703, thiếu quyền 42501, câu sai).
 * Hết giờ (57014) / mất kết nối thì ném luôn: chạy thêm câu cũ (vài – vài chục giây) sau 1 câu đã hết giờ vượt trần hàm Vercel 60 s.
 */
export const laLoiBangLsp = (e: unknown): boolean => {
  const code = e && typeof e === 'object' ? (e as { code?: unknown }).code : undefined;
  return typeof code === 'string' && code.startsWith('42');
};
/** Đọc câu loại SP: bảng gộp (moi, khi coLsp) — lỗi lớp 42 thì câu cũ trên bảng gốc (cu) */
export const docLsp = async (chay: Chay, coLsp: boolean, moi: string, cu: string): Promise<Dong[]> => {
  if (coLsp && moi !== cu) {
    try { return await doc(chay, moi); } catch (e) {
      if (!laLoiBangLsp(e)) throw e;
      console.error('vat-tu/v3: đọc bảng gộp xuat_tieu_hao_vt_lsp lỗi, quay về bảng gốc:', e);
    }
  }
  return doc(chay, cu);
};

/** Ghép kết quả 3 câu thành PhanTichTH (hàm thuần — test) */
export const dungPhanTich = (
  t12: string[], r: { ma: Dong[]; ct: Dong[]; lsp: Dong[] }, coGia: boolean,
): Pick<PhanTichTH, 't12' | 'soMa' | 'nguong' | 'nguongNhom' | 'ma' | 'lsp'> => {
  const nguong = coGia ? NGUONG_MA_PT.gia : NGUONG_MA_PT.dong, le = coGia ? 1 : 0, nguongNhom = nguong / CHIA_NGUONG_NHOM;
  const mCt = new Map(r.ct.map(x => [String(x.ma), x])), mTen = new Map(r.ma.map(x => [String(x.ma), chu(x.ten)]));
  let soMa = 0;
  const ma: MaPT[] = [];
  /** Mã chưa lấy mà đủ ngưỡng nhỏ, theo nhóm — lấy SO_MA_NHOM_PT mã lớn nhất mỗi nhóm (gồm cả mã đã lấy) */
  const theoNhom = new Map<string, Array<[MaPT, boolean]>>();
  for (const x of r.ma) {
    const th = (x.th as unknown[]).map(soHuu);
    if (tongMang(th) > 0) soMa += 1;
    const c = mCt.get(String(x.ma)), tg = c ? soHuu(c.tong) : 0, lon = c ? soHuu(c.lon) : 0;
    const hh = soHuu(x.hh), hh1 = soHuu(x.hh1);
    const dong: MaPT = [
      String(x.ma), chu(x.ten).slice(0, 90), chu(x.nhom), chu(x.dvt), th.map(v => lam(v, le)), lam(hh, 2), lam(hh1, 2), lam(hh - hh1, 2),
      lam(x.sl1, 2), lam(x.sl2, 2), soHuu(x.z), tg > 0 && lon > 0 ? lam(Math.min(1, lon / tg), 3) : null, c && lon > 0 ? chu(c.ct) || null : null,
    ];
    const lay = laMaDu(dong, nguong) || laMaHh(dong, nguong);
    if (lay) ma.push(dong);
    if (tongMang(th) >= nguongNhom) {
      const ds = theoNhom.get(dong[2]) ?? [];
      ds.push([dong, lay]);
      theoNhom.set(dong[2], ds);
    }
  }
  for (const ds of theoNhom.values()) {
    ds.sort((a, b) => tongMang(b[0][4]) - tongMang(a[0][4]) || (a[0][0] < b[0][0] ? -1 : 1));
    for (const [dong, lay] of ds.slice(0, SO_MA_NHOM_PT)) if (!lay) ma.push(dong);
  }
  ma.sort((a, b) => tongMang(b[4]) - tongMang(a[4]) || (a[0] < b[0] ? -1 : 1));
  const L = new Map<string, LoaiSP>();
  const lay = (k: string) => { let o = L.get(k); if (!o) { o = { k, th: 0, hh: 0, th1: 0, th2: 0, nhom: [], ma: [] }; L.set(k, o); } return o; };
  for (const x of r.lsp) {
    const o = lay(chu(x.l) || KHOA_TRONG), th = soHuu(x.th);
    if (x.k === 'n') {
      const hh = soHuu(x.hh), th1 = soHuu(x.th1);
      o.th += th; o.hh += hh; o.th1 += th1;
      o.nhom.push([chu(x.n), lam(th, le), lam(hh, le), lam(th1, le)]);
    } else o.ma.push([chu(x.m), (chu(x.ten) || mTen.get(chu(x.m)) || '').slice(0, 90), chu(x.n), chu(x.dvt), lam(th, le), lam(x.sl, 2)]);
  }
  const lsp = [...L.values()].map(o => ({
    ...o, th: lam(o.th, le), hh: lam(o.hh, le), th1: lam(o.th1, le), th2: lam(o.th - o.th1, le),
    nhom: o.nhom.filter(n => n[1] > 0).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)),
    ma: o.ma.sort((a, b) => b[4] - a[4] || (a[0] < b[0] ? -1 : 1)),
  })).filter(o => o.th > 0).sort((a, b) => b.th - a.th || (a.k < b.k ? -1 : a.k > b.k ? 1 : 0));
  return { t12, soMa, nguong, nguongNhom, ma, lsp };
};

export const tinhPhanTich = async (
  moc: MocTH, coGop: boolean, coGia: boolean, chay: Chay, coLsp = false,
): Promise<Pick<PhanTichTH, 't12' | 'soMa' | 'nguong' | 'nguongNhom' | 'ma' | 'lsp'>> => {
  const t12 = moc.thang.slice(-SO_THANG_PT - 1, -1);
  // Câu loại SP (quét bảng gốc 12 tháng, dài nhất) vào hàng TRƯỚC: 2 câu bảng gộp chạy nối nhau ở kết nối còn lại (01/12/2026 — trước
  // đây chờ theo cặp [mã, CT] rồi mới tới loại SP). chay là hàng đợi (xepHang) thì tự giới hạn số câu chạy.
  // coLsp (02/12/2026): bảng gộp xuat_tieu_hao_vt_lsp khớp dấu => câu loại SP đọc bảng gộp (lỗi lớp 42 => câu cũ).
  const [lsp, ma, ct, tenGoc] = await Promise.all([
    docLsp(chay, coLsp, sqlLoaiSP(t12, coGia, true), sqlLoaiSP(t12, coGia)), doc(chay, sqlMaPT(t12, coGop, coGia)), doc(chay, sqlCtMaPT(t12, coGop)),
    // Đường dự phòng (chưa có bảng gộp): tên riêng, 1 tên mỗi mã
    coGop ? Promise.resolve([]) : doc(chay, `SELECT ${sqlKhoaMa('x.ma_vat_tu')} AS ma, MAX(x.ten_vat_tu) AS ten
      FROM ${BANG_TIEU_HAO} x WHERE x.thang IN (${DS_SQL(t12)}) GROUP BY 1`),
  ]);
  if (!coGop) {
    const ten = new Map(tenGoc.map(x => [String(x.ma), x.ten]));
    for (const x of ma) x.ten = ten.get(String(x.ma)) ?? '';
  }
  return dungPhanTich(t12, { ma, ct, lsp }, coGia);
};

// ---------------------------------------------------------------------------
// KỲ THỜI GIAN (01/12/2026, người dùng: "thêm lọc theo ngày, tháng, quý, năm") — /v3/ky, /v3/ky-lsp; /v3/ma, /v3/ct, /v3/chung-tu,
// /v3/theo-sp nhận thêm kỳ.
//   - Tham số kyTu / kyDen / truocTu / truocDen (docKyApi; trang tính sẵn ở frontend chung/kyLoc). Không có kỳ => mọi API giữ NGUYÊN
//     cách tính, payload và khoá cache cũ. Có kỳ: mọi số trong [tu, den], so kỳ liền trước [truocTu, truocDen] (cùng độ dài; kỳ dở so
//     cùng kỳ — 2 đoạn KHÔNG nhất thiết liền nhau, vd 01–18/10 so 01–18/11).
//   - Ô thời gian (bucket) của hình: kỳ ≤ NGAY_O_NGAY ngày theo ngày, ≤ NGAY_O_TUAN theo tuần (7 ngày tính từ đầu mỗi đoạn), dài hơn
//     theo tháng lịch. Kỳ ngắn theo tháng chỉ ra 1–2 cột, không đọc được xu hướng.
//   - Nguồn (nguonKy): tháng TRỌN trong đoạn đọc bảng gộp; phần lẻ đầu / cuối đọc bảng gốc lọc theo ngày (chỉ mục thang + điều kiện
//     ngày); ô ngày / tuần đọc bảng gốc (≤ 124 ngày). Chưa có bảng gộp => bảng gốc cả đoạn. Không quyền giá: không cột tiền nào.
//   - Loại sản phẩm luôn đọc bảng gốc (bảng gộp sai trục loại SP) — API riêng /v3/ky-lsp để khối khác khỏi chờ.
// ---------------------------------------------------------------------------
export type BuocKy = 'ngay' | 'tuan' | 'thang';
/** Kỳ tới bấy nhiêu ngày: ô theo ngày; tới NGAY_O_TUAN: theo tuần; dài hơn: theo tháng */
export const NGAY_O_NGAY = 31;
export const NGAY_O_TUAN = 62;
const BUOC_NGAY = { ngay: 1, tuan: 7 } as const;
const NGAY_MS = 86400000;
const utcNgay = (s: string): number => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
const chuNgay = (t: number): string => new Date(t).toISOString().slice(0, 10);
/** Số ngày từ a tới b, gồm 2 đầu */
export const soNgayKy = (a: string, b: string): number => Math.round((utcNgay(b) - utcNgay(a)) / NGAY_MS) + 1;
export const congNgayKy = (s: string, n: number): string => chuNgay(utcNgay(s) + n * NGAY_MS);
const cuoiThangKy = (t: string): string => chuNgay(Date.UTC(+t.slice(0, 4), +t.slice(5, 7), 0));
/** Các tháng 'YYYY-MM' chạm đoạn [a, b] */
export const thangKy = (a: string, b: string): string[] => {
  const ra: string[] = [];
  for (let t = a.slice(0, 7); t <= b.slice(0, 7); t = congThangTH(t, 1)) ra.push(t);
  return ra;
};
const congThangTH = (t: string, k: number): string => {
  const m = +t.slice(5, 7) - 1 + k, y = +t.slice(0, 4) + Math.floor(m / 12);
  return `${y}-${String((((m % 12) + 12) % 12) + 1).padStart(2, '0')}`;
};
export const chonBuoc = (k: Pick<KyApi, 'tu' | 'den'>): BuocKy => {
  const n = soNgayKy(k.tu, k.den);
  return n <= NGAY_O_NGAY ? 'ngay' : n <= NGAY_O_TUAN ? 'tuan' : 'thang';
};
export interface KhungKy {
  ky: KyApi; buoc: BuocKy;
  /** Các ô: của kỳ trước trước, rồi của kỳ — [từ, đến] (YYYY-MM-DD, đã cắt theo đoạn) */
  o: Array<[string, string]>;
  /** Chỉ số ô đầu của kỳ */
  chia: number;
  /** Khoá ô của dòng nguồn ('0|2026-10' / '1|3': kỳ trước = 0, kỳ = 1) => chỉ số ô */
  khoa: Record<string, number>;
}
/** Ô của 1 đoạn: [khoá, từ, đến] */
const oDoan = (a: string, b: string, buoc: BuocKy): Array<[string, string, string]> => {
  if (buoc === 'thang') return thangKy(a, b).map(t => [t, `${t}-01` < a ? a : `${t}-01`, cuoiThangKy(t) > b ? b : cuoiThangKy(t)]);
  const buocN = BUOC_NGAY[buoc];
  return Array.from({ length: Math.ceil(soNgayKy(a, b) / buocN) }, (_, i): [string, string, string] => {
    const tu = congNgayKy(a, i * buocN), den = congNgayKy(tu, buocN - 1);
    return [String(i), tu, den > b ? b : den];
  });
};
export const dungKhung = (ky: KyApi): KhungKy => {
  const buoc = chonBuoc(ky), truoc = oDoan(ky.truocTu, ky.truocDen, buoc), nay = oDoan(ky.tu, ky.den, buoc);
  const khoa: Record<string, number> = {};
  truoc.forEach(([k], i) => { khoa[`0|${k}`] = i; });
  nay.forEach(([k], i) => { khoa[`1|${k}`] = truoc.length + i; });
  return { ky, buoc, o: [...truoc, ...nay].map(([, a, b]): [string, string] => [a, b]), chia: truoc.length, khoa };
};
/** 2 đoạn [kỳ?, từ, đến] */
const haiDoan = (ky: KyApi): Array<readonly [boolean, string, string]> => [[false, ky.truocTu, ky.truocDen], [true, ky.tu, ky.den]];
/** Điều kiện ngày của 2 đoạn trên dòng gốc x (kèm tháng để đi chỉ mục thang) */
export const sqlNgayKy = (ky: KyApi): string => `x.thang IN (${DS_SQL([...new Set([...thangKy(ky.truocTu, ky.truocDen), ...thangKy(ky.tu, ky.den)])])})
  AND ((x.ngay >= '${ky.truocTu}'::date AND x.ngay <= '${ky.truocDen}'::date) OR (x.ngay >= '${ky.tu}'::date AND x.ngay <= '${ky.den}'::date))`;

/** Điều kiện 1 đoạn ngày [a, b] trên dòng gốc x (kèm tháng để đi chỉ mục thang) */
const sqlMotDoan = (a: string, b: string): string => `x.thang IN (${DS_SQL(thangKy(a, b))}) AND x.ngay >= '${a}'::date AND x.ngay <= '${b}'::date`;

/** Dòng gộp từ bảng gốc cho đoạn ngày [a, b] — cùng khoá với sqlGopTieuHao, thêm ky + ô o. coGia = false: không đọc cột tiền */
const sqlGocKy = (laKy: boolean, a: string, b: string, o: string, coGia: boolean): string => `SELECT ${laKy} AS ky, ${o} AS o, ${K_NHOM} AS k_nhom,
      CASE WHEN ${LA_TH} THEN 'TH' ELSE 'HH' END AS k_loai, upper(NULLIF(btrim(x.ma_ct), '')) AS k_ct, ${sqlKhoaMa('x.ma_vat_tu')} AS k_ma,
      NULLIF(upper(btrim(x.dvt)), '') AS k_dvt, (${CHUA_GHEP}) AS chua_ghep,
      ${coGia ? `SUM(CASE WHEN ${LA_TH} THEN -COALESCE(x.gia_tri, 0) ELSE 0 END)::float8` : 'NULL::float8'} AS th_gt,
      ${coGia ? `SUM(CASE WHEN ${LA_TH} THEN 0 ELSE -COALESCE(x.gia_tri, 0) END)::float8` : 'NULL::float8'} AS hh_gt,
      SUM(CASE WHEN ${LA_TH} THEN -COALESCE(x.so_luong, 0) ELSE 0 END)::float8 AS th_sl, COUNT(*)::int AS sd, (COUNT(*) FILTER (WHERE ${LA_TH}))::int AS sd_th
    FROM ${BANG_TIEU_HAO} x
   WHERE x.thang IN (${DS_SQL(thangKy(a, b))}) AND x.ngay >= '${a}'::date AND x.ngay <= '${b}'::date AND ${K_MVT} IN ('261','262','Z14','Z15')
   GROUP BY 1, 2, 3, 4, 5, 6, 7, 8`;
const sqlGopKy = (laKy: boolean, thang: string[], coGia: boolean): string => `SELECT ${laKy} AS ky, g.thang AS o, g.k_nhom, g.k_loai, g.k_ct, g.k_ma, g.k_dvt,
      g.chua_ghep, ${coGia ? 'g.th_gt::float8' : 'NULL::float8'} AS th_gt, ${coGia ? 'g.hh_gt::float8' : 'NULL::float8'} AS hh_gt, g.th_sl::float8 AS th_sl,
      g.sd::int AS sd, g.sd_th::int AS sd_th
    FROM ${BANG_GOP_TIEU_HAO} g WHERE g.thang IN (${DS_SQL(thang)})`;
/** Nguồn dòng gộp của 2 đoạn (bí danh b khi dùng): cột ky (đoạn kỳ), o (khoá ô), khoá + số đo như bảng gộp */
export const nguonKy = (coGop: boolean, kh: Pick<KhungKy, 'ky' | 'buoc'>, coGia: boolean): string => {
  const phan: string[] = [];
  for (const [laKy, a, b] of haiDoan(kh.ky)) {
    if (kh.buoc !== 'thang') {
      phan.push(sqlGocKy(laKy, a, b, `((x.ngay - '${a}'::date) / ${BUOC_NGAY[kh.buoc]})::text`, coGia));
      continue;
    }
    const tron = coGop ? thangKy(a, b).filter(t => `${t}-01` >= a && cuoiThangKy(t) <= b) : [];
    if (!tron.length) { phan.push(sqlGocKy(laKy, a, b, 'x.thang', coGia)); continue; }
    phan.push(sqlGopKy(laKy, tron, coGia));
    const dau = `${tron[0]}-01`, cuoi = cuoiThangKy(tron[tron.length - 1]);
    if (a < dau) phan.push(sqlGocKy(laKy, a, congNgayKy(dau, -1), 'x.thang', coGia));
    if (b > cuoi) phan.push(sqlGocKy(laKy, congNgayKy(cuoi, 1), b, 'x.thang', coGia));
  }
  return `(${phan.join('\n  UNION ALL ')})`;
};

/** Nhóm × ô: tiêu hao, hao hụt, chưa ghép (số đo theo quyền giá) */
export const sqlSeriKy = (nguon: string, coGia: boolean): string => {
  const d = soDo(coGia);
  return `SELECT b.ky, b.o, b.k_nhom AS n, SUM(${d.th})::float8 AS th, SUM(${d.hh})::float8 AS hh,
      COALESCE(SUM(${d.th} + ${d.hh}) FILTER (WHERE b.chua_ghep), 0)::float8 AS cg
    FROM ${nguon} b WHERE ${HIEN_GOP} GROUP BY 1, 2, 3`;
};
const cotHaiKy = (bt: string, ten: string) =>
  `COALESCE(SUM(${bt}) FILTER (WHERE NOT b.ky), 0)::float8 AS ${ten}0, COALESCE(SUM(${bt}) FILTER (WHERE b.ky), 0)::float8 AS ${ten}1`;
/** Mã: tiêu hao / hao hụt / SL của 2 đoạn + số ô có Z14 trong kỳ */
export const sqlMaKy = (nguon: string, coGia: boolean): string => {
  const d = soDo(coGia);
  return `SELECT b.k_ma AS ma, (ARRAY_AGG(b.k_nhom ORDER BY b.ky DESC, b.o DESC, b.k_nhom DESC))[1] AS nhom, MAX(b.k_dvt) AS dvt,
      ${cotHaiKy(d.th, 'th')}, ${cotHaiKy(d.hh, 'hh')}, ${cotHaiKy('b.th_sl', 'sl')},
      (COUNT(DISTINCT b.o) FILTER (WHERE b.ky AND b.k_loai = 'HH'))::int AS z
    FROM ${nguon} b WHERE ${HIEN_GOP} AND b.k_ma IS NOT NULL GROUP BY 1`;
};
/** Công trình lớn nhất của mỗi mã theo SL tiêu hao TRONG KỲ */
export const sqlCtMaKy = (nguon: string): string => `
  SELECT z.m AS ma, MAX(z.sl) FILTER (WHERE z.ct IS NOT NULL)::float8 AS lon, SUM(z.sl)::float8 AS tong,
         (ARRAY_AGG(z.ct ORDER BY z.sl DESC) FILTER (WHERE z.ct IS NOT NULL))[1] AS ct
    FROM (SELECT b.k_ma AS m, b.k_ct AS ct, SUM(b.th_sl) AS sl FROM ${nguon} b
           WHERE ${HIEN_GOP} AND b.ky AND b.k_loai = 'TH' AND b.k_ma IS NOT NULL GROUP BY 1, 2) z
   GROUP BY 1`;
/** Công trình × nhóm: 2 đoạn + số mã có xuất trong kỳ (bảng tab Công trình) */
export const sqlCtKy = (nguon: string, coGia: boolean): string => {
  const d = soDo(coGia);
  return `SELECT COALESCE(b.k_ct, '${KHOA_TRONG}') AS k, b.k_nhom AS n, ${cotHaiKy(d.th, 'th')}, ${cotHaiKy(d.hh, 'hh')},
      (COUNT(DISTINCT b.k_ma) FILTER (WHERE b.ky))::int AS so
    FROM ${nguon} b WHERE ${HIEN_GOP} GROUP BY 1, 2`;
};
/** Tiêu hao từng ô của các mã đang lọc (hình chính khi lọc mã) */
export const sqlSeriMaKy = (nguon: string, coGia: boolean): string =>
  `SELECT b.ky, b.o, SUM(${soDo(coGia).th})::float8 AS th FROM ${nguon} b WHERE ${HIEN_GOP} AND b.k_ma = ANY($1::text[]) GROUP BY 1, 2`;
/** Tên mã (tên ở ngày mới nhất) cho danh sách mã $1 trong các tháng của 2 đoạn */
export const sqlTenKy = (coGop: boolean, ky: KyApi): string => {
  const t = DS_SQL([...new Set([...thangKy(ky.truocTu, ky.truocDen), ...thangKy(ky.tu, ky.den)])]);
  return coGop
    ? `SELECT g.k_ma AS ma, (ARRAY_AGG(g.ten_vat_tu ORDER BY g.ngay_ten DESC NULLS LAST, g.ten_vat_tu DESC NULLS LAST))[1] AS ten
         FROM ${BANG_GOP_TIEU_HAO} g WHERE g.thang IN (${t}) AND g.k_ma = ANY($1::text[]) GROUP BY 1`
    : `SELECT ${sqlKhoaMa('x.ma_vat_tu')} AS ma, MAX(x.ten_vat_tu) AS ten FROM ${BANG_TIEU_HAO} x
        WHERE x.thang IN (${t}) AND ${sqlKhoaMa('x.ma_vat_tu')} = ANY($1::text[]) GROUP BY 1`;
};
/**
 * Loại sản phẩm × nhóm (dòng 'n': tiêu hao / hao hụt TRONG KỲ, th1 = tiêu hao KỲ TRƯỚC) + SO_MA_LOAI mã lớn nhất trong kỳ mỗi cặp
 * loại × nhóm (dòng 'm'), bảng gốc của 2 đoạn — cùng dạng sqlLoaiSP.
 */
export const sqlLoaiSpKy = (ky: KyApi, coGia: boolean): string => `${sqlLspKyG(ky, coGia, sqlNgayKy(ky))}
  SELECT 'n' AS k, l, n, NULL::text AS m, NULL::text AS dvt, SUM(th)::float8 AS th, SUM(hh)::float8 AS hh, SUM(th1)::float8 AS th1, NULL::float8 AS sl
    FROM g GROUP BY l, n
  UNION ALL
  SELECT 'm', l, n, m, dvt, th, hh, th1, sl
    FROM (SELECT g.*, row_number() OVER (PARTITION BY g.l, g.n ORDER BY g.th DESC, g.m) AS r FROM g WHERE g.m IS NOT NULL AND g.th > 0) z WHERE z.r <= ${SO_MA_LOAI}`;
/**
 * 1 mảnh [từ, đến] (chiaManhSp) của sqlLoaiSpKy: dòng (loại, nhóm, mã) chưa cắt top — gopLspManh cộng các mảnh rồi mới lấy dòng 'n' /
 * top mã như sqlLoaiSpKy. Kỳ dài (năm so năm) 1 câu quét gần hết bảng gốc: đo 5–15 s lạnh; tách 2 đoạn chạy song song vẫn ~15 s/câu (đọc đĩa).
 */
export const sqlLoaiSpKyManh = (ky: KyApi, coGia: boolean, manh: readonly [string, string], coLsp = false): string => {
  const [a, b] = manh, tron = coLsp ? thangKy(a, b).filter(t => `${t}-01` >= a && cuoiThangKy(t) <= b) : [];
  if (!tron.length) return `${sqlLspKyG(ky, coGia, sqlMotDoan(a, b))}
  SELECT l, n, m, dvt, th, hh, th1, sl FROM g WHERE th <> 0 OR hh <> 0 OR th1 <> 0 OR sl <> 0`;
  // Bảng gộp xuat_tieu_hao_vt_lsp (02/12/2026): tháng trọn của mảnh từ bảng gộp, ngày lẻ đầu / cuối tính tại chỗ từ bảng gốc
  // (cùng câu dựng). 1 mảnh nằm trọn trong 1 đoạn (chiaManhSp) và kỳ trước kết thúc trước kỳ (docKyApi) => cả mảnh cùng 1 phía
  // của laKy: số đo vào v (kỳ) hoặc v1 (kỳ trước); SL chỉ tính trong kỳ — như FILTER của câu cũ.
  const so = coGia ? 'gt' : 'sd', laKy = a >= ky.tu, dau = `${tron[0]}-01`, cuoi = cuoiThangKy(tron[tron.length - 1]);
  const cot = 'phan_loai_nhom_sp, nguon_nhom, nhom_sap, ma_vat_tu, mvt';
  const phan = [`SELECT ${cot}, ${so} AS so, sl, dvt FROM ${BANG_LSP} WHERE thang IN (${DS_SQL(tron)})`];
  const le = (u: string, v: string) => phan.push(`SELECT ${cot}, ${so} AS so, sl, dvt FROM (${chonLspGoc(sqlMotDoan(u, v), coGia)}) z`);
  if (a < dau) le(a, congNgayKy(dau, -1));
  if (b > cuoi) le(congNgayKy(cuoi, 1), b);
  const tong = 'COALESCE(SUM(x.so), 0)';
  return `WITH r AS MATERIALIZED (
    SELECT x.phan_loai_nhom_sp, x.nguon_nhom, x.nhom_sap, x.ma_vat_tu, x.mvt,
           ${laKy ? tong : '0'} AS v, ${laKy ? '0' : tong} AS v1, ${laKy ? 'COALESCE(SUM(x.sl), 0)' : '0'} AS sl, MAX(x.dvt) AS dvt
      FROM (${phan.join('\n      UNION ALL ')}) x
     GROUP BY 1, 2, 3, 4, 5),${G_LSP}
  SELECT l, n, m, dvt, th, hh, th1, sl FROM g WHERE th <> 0 OR hh <> 0 OR th1 <> 0 OR sl <> 0`;
};
/** Cộng dòng các mảnh sqlLoaiSpKyManh => cùng dạng dòng của sqlLoaiSpKy (hàm thuần — test) */
export const gopLspManh = (phan: Dong[][]): Dong[] => {
  interface G { l: unknown; n: unknown; m: string | null; dvt: string | null; th: number; hh: number; th1: number; sl: number }
  const M = new Map<string, G>();
  for (const x of phan.flat()) {
    const m = x.m === null || x.m === undefined ? null : chu(x.m), k = `${chu(x.l)}\u0001${chu(x.n)}\u0001${m ?? '\u0002'}`;
    const d = x.dvt === null || x.dvt === undefined ? null : chu(x.dvt);
    const g = M.get(k);
    if (!g) { M.set(k, { l: x.l, n: x.n, m, dvt: d, th: soHuu(x.th), hh: soHuu(x.hh), th1: soHuu(x.th1), sl: soHuu(x.sl) }); continue; }
    g.th += soHuu(x.th); g.hh += soHuu(x.hh); g.th1 += soHuu(x.th1); g.sl += soHuu(x.sl);
    if (d !== null && (g.dvt === null || d > g.dvt)) g.dvt = d;
  }
  const N = new Map<string, Dong>(), top = new Map<string, G[]>();
  for (const g of M.values()) {
    const k = `${chu(g.l)}\u0001${chu(g.n)}`, n = N.get(k);
    if (!n) N.set(k, { k: 'n', l: g.l, n: g.n, m: null, dvt: null, th: g.th, hh: g.hh, th1: g.th1, sl: null });
    else { n.th = soHuu(n.th) + g.th; n.hh = soHuu(n.hh) + g.hh; n.th1 = soHuu(n.th1) + g.th1; }
    if (g.m !== null && g.th > 0) { const t = top.get(k) ?? []; t.push(g); top.set(k, t); }
  }
  const ra: Dong[] = [...N.values()];
  for (const t of top.values()) {
    t.sort((a, b) => b.th - a.th || ((a.m ?? '') < (b.m ?? '') ? -1 : 1));
    for (const g of t.slice(0, SO_MA_LOAI)) ra.push({ k: 'm', l: g.l, n: g.n, m: g.m, dvt: g.dvt, th: g.th, hh: g.hh, th1: g.th1, sl: g.sl });
  }
  return ra;
};
/** Phần chung của sqlLoaiSpKy / sqlLoaiSpKyManh: CTE r (dòng gốc gộp thô, dk = điều kiện ngày) + g (loại × nhóm × mã) */
const sqlLspKyG = (ky: KyApi, coGia: boolean, dk: string): string => {
  const goc = soDo(coGia).goc, laKy = `x.ngay >= '${ky.tu}'::date`;
  return `WITH r AS MATERIALIZED (
    SELECT x.phan_loai_nhom_sp, x.nguon_nhom, x.nhom_sap, x.ma_vat_tu, ${K_MVT} AS mvt,
           COALESCE(SUM(${goc}) FILTER (WHERE ${laKy}), 0)::float8 AS v, COALESCE(SUM(${goc}) FILTER (WHERE NOT ${laKy}), 0)::float8 AS v1,
           COALESCE(SUM(-COALESCE(x.so_luong, 0)) FILTER (WHERE ${laKy}), 0)::float8 AS sl, MAX(NULLIF(upper(btrim(x.dvt)), '')) AS dvt
      FROM ${BANG_TIEU_HAO} x WHERE ${dk} AND ${K_MVT} IN ('261','262','Z14','Z15')
     GROUP BY 1, 2, 3, 4, 5),
  g AS MATERIALIZED (
    SELECT COALESCE(NULLIF(btrim(x.phan_loai_nhom_sp), ''), '${KHOA_TRONG}') AS l, ${K_NHOM} AS n, ${sqlKhoaMa('x.ma_vat_tu')} AS m,
           COALESCE(SUM(x.v) FILTER (WHERE ${LA_TH}), 0)::float8 AS th, COALESCE(SUM(x.v) FILTER (WHERE NOT ${LA_TH}), 0)::float8 AS hh,
           COALESCE(SUM(x.v1) FILTER (WHERE ${LA_TH}), 0)::float8 AS th1, COALESCE(SUM(x.sl) FILTER (WHERE ${LA_TH}), 0)::float8 AS sl, MAX(x.dvt) AS dvt
      FROM r x WHERE ${HIEN_GOC} GROUP BY 1, 2, 3)`;
};

/** Mã của kỳ (mọi mã có số): [0 mã, 1 nhóm, 2 ĐVT, 3 tiêu hao trước, 4 tiêu hao kỳ, 5 hao hụt trước, 6 hao hụt kỳ, 7 SL trước, 8 SL kỳ, 9 số ô có Z14 trong kỳ] */
export type MaKyGoc = [string, string, string, number, number, number, number, number, number, number];
export interface GocKy {
  kh: KhungKy;
  /** nhóm => tiêu hao / hao hụt / chưa ghép từng ô */
  n: Record<string, { th: number[]; hh: number[]; cg: number[] }>;
  ma: MaKyGoc[];
  /** mã => [CT lớn nhất | null, tỷ phần SL (0–1) | null] */
  ct: Record<string, [string | null, number | null]>;
}
/** Ghép số nhóm × ô + mã (hàm thuần — test) */
export const dungGocKy = (kh: KhungKy, r: { seri: Dong[]; ma: Dong[]; ct: Dong[] }, coGia: boolean): GocKy => {
  const nO = kh.o.length, le = coGia ? 2 : 0, n: GocKy['n'] = {};
  for (const x of r.seri) {
    const i = kh.khoa[`${x.ky === true ? 1 : 0}|${chu(x.o)}`];
    if (i === undefined) continue;
    const e = (n[chu(x.n)] ??= { th: khong(nO), hh: khong(nO), cg: khong(nO) });
    e.th[i] += soHuu(x.th); e.hh[i] += soHuu(x.hh); e.cg[i] += soHuu(x.cg);
  }
  for (const e of Object.values(n)) for (const k of ['th', 'hh', 'cg'] as const) e[k] = e[k].map(v => lam(v, le));
  const ct: GocKy['ct'] = {};
  for (const x of r.ct) {
    const tg = soHuu(x.tong), lon = soHuu(x.lon);
    ct[chu(x.ma)] = [lon > 0 ? chu(x.ct) || null : null, tg > 0 && lon > 0 ? lam(Math.min(1, lon / tg), 3) : null];
  }
  const ma = r.ma.map((x): MaKyGoc => [chu(x.ma), chu(x.nhom), chu(x.dvt), lam(x.th0, le), lam(x.th1, le), lam(x.hh0, 2), lam(x.hh1, 2),
    lam(x.sl0, 2), lam(x.sl1, 2), soHuu(x.z)]).filter(m => m[3] || m[4] || m[5] || m[6]);
  ma.sort((a, b) => b[4] - a[4] || b[3] - a[3] || (a[0] < b[0] ? -1 : 1));
  return { kh, n, ma, ct };
};
export const tinhGocKy = async (kh: KhungKy, coGop: boolean, coGia: boolean, chay: Chay): Promise<GocKy> => {
  const nguon = nguonKy(coGop, kh, coGia);
  // Câu mã (nặng nhất) vào hàng trước; chay là hàng đợi (xepHang) thì tự giới hạn số câu chạy
  const [ma, seri, ct] = await Promise.all([doc(chay, sqlMaKy(nguon, coGia)), doc(chay, sqlSeriKy(nguon, coGia)), doc(chay, sqlCtMaKy(nguon))]);
  return dungGocKy(kh, { seri, ma, ct }, coGia);
};
const docTenMa = async (ds: string[], coGop: boolean, ky: KyApi, chay: Chay): Promise<Map<string, string>> => {
  if (!ds.length) return new Map();
  const r = (await chay(sqlTenKy(coGop, ky), [ds])).rows as Dong[];
  return new Map(r.map(x => [chu(x.ma), chu(x.ten)]));
};

/** Tỷ lệ ngưỡng mã theo độ dài: ngưỡng 12 tháng × số ngày ÷ 365 (tối thiểu 1/30 ngưỡng — kỳ vài ngày) */
export const nguongTheoNgay = (nguong12: number, soNgay: number): number => lam(Math.max(nguong12 / 30, (nguong12 * soNgay) / 365), 2);
/** Mã xét hao hụt trong kỳ có Z14 ở ít nhất bấy nhiêu ô của kỳ (≤ SO_THANG_Z14, tối đa nửa số ô — kỳ quý theo tháng chỉ có 3 ô) */
export const zCanKy = (soOKy: number): number => Math.max(1, Math.min(SO_THANG_Z14, Math.ceil(soOKy / 2)));
export interface PhanTichKyTH {
  chuaCo: false; coGia: boolean; homNay: string;
  ky: KyApi; buoc: BuocKy;
  /** Các ô [từ, đến]: kỳ trước rồi kỳ; chia = chỉ số ô đầu của kỳ */
  o: Array<[string, string]>; chia: number;
  /** nhóm => số đo từng ô + số mã có tiêu hao trong kỳ */
  n: Record<string, { th: number[]; hh: number[]; cg: number[]; so: number }>;
  /** Số mã có tiêu hao trong kỳ */
  soMa: number;
  /** Ngưỡng mã (2 đoạn cộng lại) cho khối xu hướng; nguongNhom = nguong ÷ CHIA_NGUONG_NHOM; nguongHh: ngưỡng tiêu hao + hao hụt TRONG KỲ */
  nguong: number; nguongNhom: number; nguongHh: number;
  /** Mã xét hao hụt: có Z14 ở ít nhất zCan ô của kỳ */
  zCan: number;
  /**
   * MaPT dạng KỲ: [0 mã, 1 tên, 2 nhóm, 3 ĐVT, 4 [tiêu hao kỳ trước, tiêu hao kỳ], 5 hao hụt KỲ, 6 hao hụt kỳ trước, 7 hao hụt kỳ,
   *  8 SL kỳ trước, 9 SL kỳ, 10 số ô có Z14 trong kỳ, 11 tỷ phần SL vào CT lớn nhất (kỳ), 12 CT lớn nhất]
   */
  ma: MaPT[];
}
/** Mỗi đoạn của mã đủ dữ liệu trong kỳ có tiêu hao ≥ tỷ phần này của ngưỡng (đo 01/12 Q3 so Q2: không có thì mã 5 tấm → 4.003 tấm
 *  ra +79.960% đứng đầu "nhanh hơn" — thực chất là mã mới theo công trình) */
export const TY_DOAN_MA_DU = 0.05;
/** Mã đủ dữ liệu trong kỳ: tiêu hao ở CẢ 2 đoạn (mỗi đoạn ≥ TY_DOAN_MA_DU ngưỡng) và tổng 2 đoạn ≥ ngưỡng */
export const laMaDuKy = (x: MaPT, nguong: number): boolean =>
  Math.min(x[4][0], x[4][1]) >= nguong * TY_DOAN_MA_DU && x[4][0] > 0 && x[4][0] + x[4][1] >= nguong;
/** % hao hụt TRONG KỲ của mã dạng kỳ */
export const ptHhMaKy = (x: MaPT): number | null => { const t = x[4][1] + x[5]; return t > 0 ? (x[5] / t) * 100 : null; };
export const laMaHhKy = (x: MaPT, nguongHh: number, zCan: number): boolean =>
  x[5] > 0 && x[4][1] + x[5] >= nguongHh && (x[10] >= zCan || (ptHhMaKy(x) ?? 0) > PT_HH_NGHI);
/** Payload /v3/ky từ GocKy (hàm thuần — test): mã đủ dữ liệu / xét hao hụt + SO_MA_NHOM_PT mã lớn nhất mỗi nhóm (như dungPhanTich) */
export const dungPhanTichKy = (
  g: GocKy, ten: Map<string, string>, o: { coGia: boolean; homNay: string },
): Omit<PhanTichKyTH, 'chuaCo' | 'coGia' | 'homNay'> => {
  const { kh } = g, n12 = o.coGia ? NGUONG_MA_PT.gia : NGUONG_MA_PT.dong;
  const nTr = soNgayKy(kh.ky.truocTu, kh.ky.truocDen), nKy = soNgayKy(kh.ky.tu, kh.ky.den);
  const nguong = nguongTheoNgay(n12, nTr + nKy), nguongNhom = lam(nguong / CHIA_NGUONG_NHOM, 2), nguongHh = nguongTheoNgay(n12, nKy);
  const zCan = zCanKy(kh.o.length - kh.chia);
  const soN: Record<string, number> = {};
  let soMa = 0;
  const lay: MaPT[] = [], theoNhom = new Map<string, Array<[MaPT, boolean]>>();
  for (const x of g.ma) {
    if (x[4] > 0) { soMa += 1; soN[x[1]] = (soN[x[1]] ?? 0) + 1; }
    const c = g.ct[x[0]];
    const dong: MaPT = [x[0], (ten.get(x[0]) ?? '').slice(0, 90), x[1], x[2], [x[3], x[4]], x[6], x[5], x[6], x[7], x[8], x[9], c?.[1] ?? null, c?.[0] ?? null];
    const co = laMaDuKy(dong, nguong) || laMaHhKy(dong, nguongHh, zCan);
    if (co) lay.push(dong);
    if (x[3] + x[4] >= nguongNhom) {
      const ds = theoNhom.get(x[1]) ?? [];
      ds.push([dong, co]);
      theoNhom.set(x[1], ds);
    }
  }
  for (const ds of theoNhom.values()) {
    ds.sort((a, b) => tongMang(b[0][4]) - tongMang(a[0][4]) || (a[0][0] < b[0][0] ? -1 : 1));
    for (const [dong, co] of ds.slice(0, SO_MA_NHOM_PT)) if (!co) lay.push(dong);
  }
  lay.sort((a, b) => tongMang(b[4]) - tongMang(a[4]) || (a[0] < b[0] ? -1 : 1));
  const nhom: PhanTichKyTH['n'] = {};
  for (const [m, e] of Object.entries(g.n)) nhom[m] = { ...e, so: soN[m] ?? 0 };
  return { ky: kh.ky, buoc: kh.buoc, o: kh.o, chia: kh.chia, n: nhom, soMa, nguong, nguongNhom, nguongHh, zCan, ma: lay };
};
/** Mã cần tên của payload /v3/ky */
export const maCanTen = (g: GocKy, o: { coGia: boolean; homNay: string }): string[] =>
  dungPhanTichKy(g, new Map(), o).ma.map(x => x[0]);

/** Loại SP của kỳ (hàm thuần — test): th / hh = TRONG KỲ, th1 = kỳ trước, th2 = th (kỳ) */
export const dungLspKy = (rows: Dong[], ten: Map<string, string>, coGia: boolean): LoaiSP[] => {
  const le = coGia ? 1 : 0, L = new Map<string, LoaiSP>();
  const lay = (k: string) => { let o = L.get(k); if (!o) { o = { k, th: 0, hh: 0, th1: 0, th2: 0, nhom: [], ma: [] }; L.set(k, o); } return o; };
  for (const x of rows) {
    const o = lay(chu(x.l) || KHOA_TRONG), th = soHuu(x.th);
    if (x.k === 'n') {
      const hh = soHuu(x.hh), th1 = soHuu(x.th1);
      o.th += th; o.hh += hh; o.th1 += th1;
      o.nhom.push([chu(x.n), lam(th, le), lam(hh, le), lam(th1, le)]);
    } else o.ma.push([chu(x.m), (ten.get(chu(x.m)) ?? '').slice(0, 90), chu(x.n), chu(x.dvt), lam(th, le), lam(x.sl, 2)]);
  }
  return [...L.values()].map(o => ({
    ...o, th: lam(o.th, le), hh: lam(o.hh, le), th1: lam(o.th1, le), th2: lam(o.th, le),
    nhom: o.nhom.filter(n => n[1] > 0 || n[3] > 0).sort((a, b) => b[1] - a[1] || b[3] - a[3] || (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0)),
    ma: o.ma.sort((a, b) => b[4] - a[4] || (a[0] < b[0] ? -1 : 1)),
  })).filter(o => o.th > 0).sort((a, b) => b.th - a.th || (a.k < b.k ? -1 : a.k > b.k ? 1 : 0));
};

/**
 * [0 mã, 1 tên, 2 nhóm, 3 ĐVT, 4 tiêu hao kỳ trước, 5 tiêu hao kỳ, 6 hao hụt kỳ trước, 7 hao hụt kỳ, 8 SL kỳ trước, 9 SL kỳ,
 *  10 tồn | null, 11 ĐVT tồn, 12 bậc, 13 đủ dùng (tháng), 14 đang về [dòng, giá trị, quá hẹn, trễ] | null, 15 kho chung (1)] — tồn / đang về là HIỆN TẠI
 */
export type MaKyTH = [string, string, string, string, number, number, number, number, number, number, number | null, string | null,
  BacTon | null, number | null, [number, number | null, number, number] | null, 0 | 1];
export interface DanhSachMaKyTH {
  chuaCo: false; coGia: boolean; ky: KyApi; buoc: BuocKy; o: Array<[string, string]>; chia: number;
  dong: MaKyTH[]; tong: number;
  /** Cộng của MỌI mã khớp lọc: tiêu hao [trước, kỳ], hao hụt [trước, kỳ] */
  th: [number, number]; hh: [number, number];
  /** Tiêu hao từng ô của các mã đang lọc (chỉ khi lọc mã) */
  seri: number[] | null;
}
/** Lọc + cắt mã của kỳ (hàm thuần — test); xep 'hh': hao hụt trong kỳ nhiều nhất */
export const locMaKy = (ds: MaKyGoc[], nhom: string[], ma: string[], xep: 'th' | 'hh', co: number) => {
  const cn = new Set(nhom), cm = new Set(ma);
  let a = ds.filter(x => (!cn.size || cn.has(x[1])) && (!cm.size || cm.has(x[0])));
  if (xep === 'hh') a = a.filter(x => x[6] > 0).sort((x, y) => y[6] - x[6]);
  else if (!cm.size) a = a.filter(x => x[4] !== 0 || x[6] !== 0);
  const cong = (i: number) => lam(a.reduce((s, x) => s + (x[i] as number), 0));
  return { chon: a.slice(0, co), tong: a.length, th: [cong(3), cong(4)] as [number, number], hh: [cong(5), cong(6)] as [number, number] };
};
export const ghepMaKy = (x: MaKyGoc, ten: string, t: MaTH | undefined): MaKyTH => [
  x[0], ten.slice(0, 90), x[1], x[2], x[3], x[4], x[5], x[6], x[7], x[8],
  t ? t[8] : null, t ? t[9] : null, t ? t[10] : null, t ? t[11] : null, t ? t[12] : null, t ? t[13] : 0,
];

// ---------------------------------------------------------------------------
// CACHE + ROUTE
// ---------------------------------------------------------------------------
const cacheMoc = createCache<MocTH | null>(2);
const cacheGoc = createCache<Goc | null>(2);
const cacheTong = createCache<TongQuanTH | ChuaCoTH>(2);
const cacheCt = createCache<KhoaNhom[]>(2);
const cacheHex = createCache<KhoaNhom[]>(20);
const cacheChungTu = createCache<ChungTuTH>(30);
const cachePt = createCache<PhanTichTH | ChuaCoTH>(2);
// Kỳ: khoá cache gồm quyền giá + khoaKy; giữ vài kỳ gần nhất
const cacheGocKy = createCache<GocKy>(6);
const cacheKy = createCache<PhanTichKyTH | ChuaCoTH>(6);
const cacheLspKy = createCache<{ chuaCo: false; coGia: boolean; ky: KyApi; lsp: LoaiSP[] } | ChuaCoTH>(6);
const cacheCtKy = createCache<KhoaNhom[]>(6);

const giu = <T>(c: ReturnType<typeof createCache<T>>, coGia: boolean, pb: PhienBanVt, homNay: string, tinh: () => Promise<T>, chung = '') =>
  cachedByVersions(c, coGia ? 'gia' : 'dong', [], tinh, `${pb.khoa}|${homNay}`, chung && `${chung}:${coGia ? 'gia' : 'dong'}`, false);

/** Mốc (ngày dữ liệu, chốt tồn, dãy tháng) — không phụ thuộc quyền giá; giữ riêng để tổng quan / phân tích / CT / HEX khỏi đọc lại.
 *  null = chưa có bảng / bảng trống */
const layMoc = (pb: PhienBanVt, homNay: string): Promise<MocTH | null> => !pb.coTieuHao ? Promise.resolve(null)
  : cachedByVersions(cacheMoc, 'moc', [], () => docMoc(homNay, hangVt), `${pb.khoa}|${homNay}`, '', false);

/**
 * Phần dùng chung của 4 API: mốc, mã, đơn đang về, lệnh chưa ghép (+ chưa ghép thuộc lệnh mới của tổng quan, cùng câu: Goc.cgm).
 * null = chưa có bảng / bảng trống. chay mặc định = hàng đợi chung hangVt (mọi API của file xếp chung 1 hàng 2 câu).
 * Mọi câu sau mốc độc lập nhau => gọi cùng lúc, câu quét bảng gốc (dài nhất) vào hàng trước.
 */
const layGoc = (pb: PhienBanVt, homNay: string, coGia: boolean, chay: Chay = hangVt): Promise<Goc | null> => !pb.coTieuHao ? Promise.resolve(null)
  : giu(cacheGoc, coGia, pb, homNay, async () => {
    const moc = await layMoc(pb, homNay);
    if (!moc) return null;
    const n = moc.thang.length - 1;
    const [q, po, ma] = await Promise.all([
      doc(chay, sqlChuaGhep13(moc, soDo(coGia).goc)),
      tinhPo(homNay, `${moc.thang[n - 3]}-01`, `${moc.thang[n]}-01`, coGia, chay),
      docMaTho(moc, pb.coGop, coGia, chay),
    ]);
    const cg = tachChuaGhep13(q);
    return {
      moc, po, cgm: cg.cgm, lenh: gomLenh(moc.thang[n - SO_THANG_LENH + 1], cg.lenh, coGia), ma: ghepMa(ma.xuat, ma.ton, ma.rong, po.po, coGia),
    };
  });

/** Số của kỳ (nhóm × ô, mã, CT lớn nhất của mã) — dùng chung cho /v3/ky, /v3/ma kỳ */
const layGocKy = (pb: PhienBanVt, homNay: string, coGia: boolean, ky: KyApi): Promise<GocKy> =>
  cachedByVersions(cacheGocKy, `${coGia ? 'gia' : 'dong'}${khoaKy(ky)}`, [], () => tinhGocKy(dungKhung(ky), pb.coGop, coGia, hangVt),
    `${pb.khoa}|${homNay}`, '', false);
const canKy = (query: Dong): KyApi => {
  const ky = docKyApi(query);
  if (!ky) throw new LoiThamSo('Kỳ không hợp lệ (kyTu, kyDen, truocTu, truocDen)');
  return ky;
};

const nhomTu = (v: unknown): string[] => {
  const x = docThamSoNhom(v);
  if (!x) throw new LoiThamSo('Nhóm SAP không hợp lệ');
  return x;
};

// Bản tổng quan (~50 KB, 11 truy vấn) giữ thêm ở tầng cache chung trong DB: instance Vercel mới khỏi tính lại.
// 01/12/2026 tối ưu: phần chung (layGoc) và phần riêng (docTongQuan) chạy CÙNG LÚC qua hàng đợi chung hangVt (trước: layGoc xong mới tới
// phần riêng, mỗi phần chờ theo cặp); 2 câu chưa ghép (lệnh + lệnh mới) gộp thành 1 (sqlChuaGhep13). Kết quả không đổi => giữ khoá cache chung.
dangKyVt('v3/tong-quan', [3], ({ homNay, coGia, pb }): Promise<TongQuanTH | ChuaCoTH> =>
  giu<TongQuanTH | ChuaCoTH>(cacheTong, coGia, pb, homNay, async () => {
    const moc = await layMoc(pb, homNay);
    if (!moc) return { chuaCo: true, homNay };
    const [g, r] = await Promise.all([layGoc(pb, homNay, coGia), docTongQuan(moc, pb.coGop, coGia, hangVt)]);
    if (!g) return { chuaCo: true, homNay };
    const capNhat = { vat_tu: pb.capNhat.vat_tu, xuat_tieu_hao_vt: pb.capNhat.xuat_tieu_hao_vt, ton_kho_vt: pb.capNhat.ton_kho_vt };
    return dungTongQuan(g, { ...r, cgm: g.cgm }, { coGia, homNay, capNhat });
  }, 'vt-v3-tong-quan:7')); // :4 (01/12) ẩn mã đối tượng chi phí 9xx; :5 thêm dauBang; :6 (02/12) bỏ ẩn 806 / 4xx / 800 / 9xx; :7 (02/12) tinhPo đọc vat_tu đã quy đổi SL sấy dm³

// Phân tích 12 tháng (~3 câu, câu loại sản phẩm quét bảng gốc): giữ thêm ở tầng cache chung trong DB như tổng quan.
// Chỉ cần mốc (layMoc rẻ) — không gọi layGoc để instance mới khỏi tính mã / lệnh / PO khi tổng quan đã có ở cache chung.
dangKyVt('v3/phan-tich', [3], ({ homNay, coGia, pb }): Promise<PhanTichTH | ChuaCoTH> =>
  giu<PhanTichTH | ChuaCoTH>(cachePt, coGia, pb, homNay, async () => {
    // Kiểm dấu bảng gộp loại SP song song với mốc (khỏi thêm 1 lượt đi-về nối đuôi)
    const [moc, coLsp] = await Promise.all([layMoc(pb, homNay), pb.coTieuHao ? coBangLsp(pb.khoa, hangVt) : Promise.resolve(false)]);
    if (!moc) return { chuaCo: true, homNay };
    return { chuaCo: false, coGia, homNay, ...(await tinhPhanTich(moc, pb.coGop, coGia, hangVt, coLsp)) };
  }, 'vt-v3-phan-tich:6')); // :2 (30/11) thêm mã lớn mỗi nhóm + nguongNhom; :3 (01/12) loại SP đủ nhóm + mã theo loại × nhóm; :4 ẩn mã 9xx
  // :5 (02/12) bảng gộp loại SP cộng numeric => chữ số làm tròn cuối ở biên .x5 đổi (số đúng hơn, ổn định), khoá phụ khi sắp loại / nhóm
  // :6 (02/12) bỏ ẩn 806 / 4xx / 800 / 9xx

// Bộ lọc kỳ (01/12/2026): nhóm × ô + mã của kỳ (kỳ bắt buộc). Tầng cache chung trong DB: SO_O_CHUNG_KY ô / quyền giá (oChungKy).
dangKyVt('v3/ky', [3], ({ query, homNay, coGia, pb }): Promise<PhanTichKyTH | ChuaCoTH> => {
  const ky = canKy(query), kk = khoaKy(ky);
  return cachedByVersions(cacheKy, `${coGia ? 'gia' : 'dong'}${kk}`, [], async (): Promise<PhanTichKyTH | ChuaCoTH> => {
    if (!pb.coTieuHao) return { chuaCo: true, homNay };
    const g = await layGocKy(pb, homNay, coGia, ky), o = { coGia, homNay };
    const ten = await docTenMa(maCanTen(g, o), pb.coGop, ky, hangVt);
    return { chuaCo: false, coGia, homNay, ...dungPhanTichKy(g, ten, o) };
  }, `${pb.khoa}|${homNay}${kk}`, `vt-v3-ky:4:${coGia ? 'gia' : 'dong'}${oChungKy(kk)}` /* :4 (02/12) bỏ ẩn 806 / 4xx / 800 / 9xx */, false);
});

// Loại sản phẩm của kỳ (bảng gốc 2 đoạn) — API riêng để các khối khác khỏi chờ câu này
dangKyVt('v3/ky-lsp', [3], ({ query, homNay, coGia, pb }) => {
  const ky = canKy(query), kk = khoaKy(ky);
  return cachedByVersions(cacheLspKy, `${coGia ? 'gia' : 'dong'}${kk}`, [], async () => {
    if (!pb.coTieuHao) return { chuaCo: true as const, homNay };
    // Chia mảnh ≤ THANG_MOT_MANH_SP tháng (chiaManhSp), 2 câu một lúc (hàng đợi), cộng ở đây: kỳ năm so năm 1 câu quét gần hết bảng gốc (5–15 s lạnh)
    // 02/12/2026: bảng gộp xuat_tieu_hao_vt_lsp khớp dấu => tháng trọn đọc bảng gộp (docLsp: lỗi lớp 42 => câu cũ của mảnh đó)
    const coLsp = await coBangLsp(pb.khoa, hangVt);
    const rows = gopLspManh(await Promise.all(chiaManhSp(ky).map(m =>
      docLsp(hangVt, coLsp, sqlLoaiSpKyManh(ky, coGia, m, true), sqlLoaiSpKyManh(ky, coGia, m)))));
    const ten = await docTenMa([...new Set(rows.filter(x => x.k === 'm').map(x => chu(x.m)))], pb.coGop, ky, hangVt);
    return { chuaCo: false as const, coGia, ky, lsp: dungLspKy(rows, ten, coGia) };
  }, `${pb.khoa}|${homNay}${kk}`, `vt-v3-ky-lsp:5:${coGia ? 'gia' : 'dong'}${oChungKy(kk)}` /* :4 (02/12) như phan-tich :5; :5 bỏ ẩn 806 / 4xx / 800 / 9xx */, false);
});

export interface DanhSachMaTH {
  dong: MaTH[];
  /** Số mã khớp lọc */
  tong: number;
  /** Cộng của MỌI mã khớp lọc: số đo từng tháng (13), hao hụt 12 tháng, hao hụt 6 tháng */
  th: number[]; hh12: number; hh6: number;
}
/** Lọc + sắp xếp + cắt danh sách mã. xep 'hh': mã hao hụt 12 tháng nhiều nhất (bỏ mã không hao hụt) */
export const locMa = (ds: MaTH[], nhom: string[], ma: string[], xep: 'th' | 'hh', co: number): DanhSachMaTH => {
  const cn = new Set(nhom), cm = new Set(ma);
  let a = ds.filter(x => (!cn.size || cn.has(x[2])) && (!cm.size || cm.has(x[0])));
  if (xep === 'hh') a = a.filter(x => x[5] > 0).sort((x, y) => y[5] - x[5]);
  else if (!cm.size) a = a.filter(x => tongKhuc(x[4], 6, 12) !== 0 || x[4][12] !== 0 || x[6] !== 0);
  const th = khong(SO_THANG_VE);
  let hh12 = 0, hh6 = 0;
  for (const x of a) { x[4].forEach((v, i) => { th[i] += v; }); hh12 += x[5]; hh6 += x[6]; }
  return { dong: a.slice(0, co), tong: a.length, th: th.map(v => lam(v)), hh12: lam(hh12), hh6: lam(hh6) };
};
dangKyVt('v3/ma', [3], async ({ query, homNay, coGia, pb }) => {
  const nhom = nhomTu(query.nhom), ma = docThamSoMa(query.ma), xep = query.xep === 'hh' ? 'hh' : 'th';
  if (!ma) throw new LoiThamSo('Danh sách mã vật tư không hợp lệ (tối đa 500 mã)');
  const co = Math.min(SO_MA_TOI_DA, Math.max(1, Math.trunc(soHuu(query.co)) || SO_MA_MAC_DINH));
  const ky = docKyApi(query);
  // Kỳ: phần chung 13 tháng (tồn / bậc / đang về) và số của kỳ tính CÙNG LÚC (01/12/2026 — trước đây nối nhau)
  const [g, gk] = await Promise.all([layGoc(pb, homNay, coGia), ky && pb.coTieuHao ? layGocKy(pb, homNay, coGia, ky) : null]);
  if (ky && g && gk) {
    // Kỳ: số trong kỳ + kỳ trước; tồn / bậc / đang về là hiện tại (từ danh sách mã 13 tháng)
    const l = locMaKy(gk.ma, nhom, ma, xep, co), mTon = new Map(g.ma.ma.map(x => [x[0], x]));
    // Tên mã và hình theo ô của các mã đang lọc độc lập nhau => chạy cùng lúc
    const [ten, rSeri] = await Promise.all([
      docTenMa(l.chon.map(x => x[0]), pb.coGop, ky, hangVt),
      ma.length ? hangVt(sqlSeriMaKy(nguonKy(pb.coGop, gk.kh, coGia), coGia), [ma]) : null,
    ]);
    let seri: number[] | null = null;
    if (rSeri) {
      seri = khong(gk.kh.o.length);
      for (const x of rSeri.rows as Dong[]) {
        const i = gk.kh.khoa[`${x.ky === true ? 1 : 0}|${chu(x.o)}`];
        if (i !== undefined) seri[i] = lam(seri[i] + soHuu(x.th), coGia ? 2 : 0);
      }
    }
    const kq: DanhSachMaKyTH = {
      chuaCo: false, coGia, ky, buoc: gk.kh.buoc, o: gk.kh.o, chia: gk.kh.chia, tong: l.tong, th: l.th, hh: l.hh, seri,
      dong: l.chon.map(x => ghepMaKy(x, ten.get(x[0]) ?? mTon.get(x[0])?.[1] ?? '', mTon.get(x[0]))),
    };
    return kq;
  }
  return g ? { chuaCo: false, coGia, soMa13: g.ma.ma.length, ...locMa(g.ma.ma, nhom, ma, xep, co) } : { chuaCo: true, homNay };
});

// CT / HEX chỉ cần mốc (layMoc) — không bắt tính cả phần chung layGoc (mã, PO, lệnh) khi mở thẳng tab này (01/12/2026)
dangKyVt('v3/ct', [3], async ({ query, homNay, coGia, pb }) => {
  const nhom = new Set(nhomTu(query.nhom));
  const moc = await layMoc(pb, homNay);
  if (!moc) return { chuaCo: true, homNay };
  const ky = docKyApi(query);
  if (ky) {
    // Kỳ: [CT, nhóm, tiêu hao [trước, kỳ], hao hụt [trước, kỳ], số mã trong kỳ]
    const ct = await cachedByVersions(cacheCtKy, `${coGia ? 'gia' : 'dong'}${khoaKy(ky)}`, [], async () => {
      const le = coGia ? 1 : 0;
      // Không cần ô thời gian => luôn chia theo tháng để tháng trọn đọc bảng gộp
      return (await doc(hangVt, sqlCtKy(nguonKy(pb.coGop, { ky, buoc: 'thang' }, coGia), coGia))).map((x): KhoaNhom =>
        [chu(x.k), chu(x.n), [lam(x.th0, le), lam(x.th1, le)], [lam(x.hh0, le), lam(x.hh1, le)], soHuu(x.so)]);
    }, `${pb.khoa}|${homNay}`, '', false);
    return { chuaCo: false, coGia, ky, ct: nhom.size ? ct.filter(x => nhom.has(x[1])) : ct };
  }
  const t7 = moc.thang.slice(-7);
  const ct = await giu(cacheCt, coGia, pb, homNay, () => tinhKhoa(`COALESCE(b.k_ct, '${KHOA_TRONG}')`, t7, t7[0], pb.coGop, coGia, hangVt));
  return { chuaCo: false, coGia, ct: nhom.size ? ct.filter(x => nhom.has(x[1])) : ct };
});

dangKyVt('v3/lenh', [3], async ({ query, homNay, coGia, pb }) => {
  const nhom = new Set(nhomTu(query.nhom));
  const g = await layGoc(pb, homNay, coGia);
  if (!g) return { chuaCo: true, homNay };
  const loc = nhom.size ? g.lenh.lenh.filter(x => nhom.has(x[1])) : g.lenh.lenh;
  // theo=lenh: 1 dòng mỗi lệnh (bảng trang chính); mặc định: 1 dòng mỗi lệnh × nhóm (cửa sổ, file Excel)
  const ds = query.theo === 'lenh' ? gopTheoLenh(loc) : loc;
  const co = Math.min(SO_LENH_TOI_DA, Math.max(1, Math.trunc(soHuu(query.co)) || SO_LENH_MAC_DINH));
  return { chuaCo: false, coGia, tong: ds.length, dong: ds.slice(0, co) };
});

dangKyVt('v3/hex', [3], async ({ query, homNay, coGia, pb }) => {
  const nhom = new Set(nhomTu(query.nhom)), ct = typeof query.ct === 'string' ? query.ct.trim().toUpperCase() : '';
  if (!ct || ct.length > 100) throw new LoiThamSo('Công trình không hợp lệ');
  const moc = await layMoc(pb, homNay);
  if (!moc) return { chuaCo: true, homNay };
  const hex = await cachedByVersions(cacheHex, `${coGia ? 'gia' : 'dong'}|${ct}`, [],
    () => tinhHex(ct, moc.thang.slice(-7), coGia, hangVt), `${pb.khoa}|${homNay}`, '', false);
  return { chuaCo: false, coGia, hex: nhom.size ? hex.filter(x => nhom.has(x[1])) : hex };
});

dangKyVt('v3/chung-tu', [3], async ({ query, homNay, coGia, pb }) => {
  const x = docThamSoChungTu(query);
  if (!pb.coTieuHao) return { chuaCo: true, homNay };
  const tho = x.t.co > CO_CHUNG_TU_CACHE ? await tinhChungTu(x, homNay, hangVt)
    : await cachedByVersions(cacheChungTu, hashKey(x), [], () => tinhChungTu(x, homNay, hangVt), pb.khoa, '', false);
  const chung = { chuaCo: false, coGia, homNay };
  return coGia ? { ...chung, ...tho } : { ...chung, ...tho, tongGt: null, dong: tho.dong.map(d => ({ ...d, giaTri: null })) };
});
