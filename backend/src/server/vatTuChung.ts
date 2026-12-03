import type { Request, Response } from 'express';
import { timedQuery } from '../db.js';
import { app } from './app.js';
import { vnDayKey } from './common.js';
import { userHasPermission, MATERIAL_PRICE_PERMISSION } from './permissions.js';
import {
  BANG_GOP_TIEU_HAO, BANG_TIEU_HAO, KHOA_TRONG, NHOM_BTP, congThang, docPhienBanTH, docTenNhom, laThang, thangDuCuoi, thangTb3,
  type Chay,
} from '../routes/vatTu.js';
import { laNgayHopLe } from '../routes/tonKhoVt.js';

// ============================================================================
// ĐỊNH NGHĨA DÙNG CHUNG CỦA 5 VIEW NHÓM "VẬT TƯ" (23/11/2026)
//   1 Danh mục (vtDanhMuc.ts) · 2 Đặt – Mua (vtDatMua.ts) · 3 Tiêu hao (vtTieuHao.ts) · 4 Tồn kho (vtTonKho.ts) ·
//   5 Dữ liệu PR/PO (vtDuLieu.ts)
// Trạng thái dòng PR, hạn giao, hệ số giá, bảng gộp tiêu hao, TB 3 tháng: KHÔNG viết lại ở đây — nhập thẳng từ
// routes/vatTu.ts (sqlTrangThai, sqlNguon, sqlHan, sqlHeSoGia, sqlGopTieuHao, thangTb3, soThangDuDung, phanTramHaoHut…).
// Ở đây chỉ có phần trước đó chưa có chỗ chung: nhóm SAP của một mã, loại mã, bậc tồn B1–B6, khung
// phiên bản + khung route (quyền xem, quyền giá).
// ============================================================================

/** Trần thời gian truy vấn nặng của nhóm Vật tư (như routes/vatTu.ts) */
export const TIMEOUT_VT_MS = 15000;
export const chayVt: Chay = (text, params) => timedQuery(text, params, { timeoutMs: TIMEOUT_VT_MS, workMemMb: 32 });

// ---------------------------------------------------------------------------
// LOẠI MÃ (chỉ để PHÂN LOẠI / lọc / hiển thị — KHÔNG dùng để loại khỏi số)
// 02/12/2026 người dùng bỏ cơ chế ẩn mặc định (806 Gia công, dải 4xx, mã đầu 800) ở mọi view 2–5: tính đủ như file nguồn.
// Chỉ còn bỏ dòng PR/PO HỦY (trạng thái dòng, ở từng route). Bộ lọc nhóm SAP để người dùng tự chọn nhóm.
// ---------------------------------------------------------------------------
/** Nhóm 3 số thuộc dải 4xx CCDC / thiết bị (401 CCDC, 402 Dao cụ, 410–422) — TRỪ 499 'Vật tư khác' (là vật tư) */
export const laNhom4xx = (n: string | null | undefined): boolean => /^4\d\d$/.test(n ?? '') && n !== '499';
/** Bản SQL của laNhom4xx (bt = biểu thức mã nhóm 3 số) */
export const sqlNhom4xx = (bt: string): string => `(COALESCE(${bt}, '') ~ '^4[0-9]{2}$' AND COALESCE(${bt}, '') <> '499')`;

export type LoaiMa = 'vt' | 'ccdc' | 'gc';
/** Loại mã theo nhóm SAP: 806 = gia công, dải 4xx = CCDC / thiết bị, còn lại = vật tư */
export const loaiMa = (nhom: string | null | undefined): LoaiMa => (nhom === '806' ? 'gc' : laNhom4xx(nhom) ? 'ccdc' : 'vt');
/** Bản SQL của loaiMa (bt = biểu thức mã nhóm 3 số) */
export const sqlLoaiMa = (bt: string): string => `CASE WHEN ${bt} = '806' THEN 'gc' WHEN ${sqlNhom4xx(bt)} THEN 'ccdc' ELSE 'vt' END`;

const danhSachSql = (xs: readonly string[]) => xs.map(x => `'${x}'`).join(',');

// ---------------------------------------------------------------------------
// TRỤC NHÓM SAP
// ---------------------------------------------------------------------------
/** Mã nhóm 3 số từ ô '115 - Phụ kiện' (trống => '-') — cùng biểu thức với ma_nhom của sqlNguon */
export const sqlMaNhom = (cot: string): string => `COALESCE(NULLIF(split_part(btrim(${cot}), ' - ', 1), ''), '${KHOA_TRONG}')`;
/** Khoá mã vật tư chung của mọi bảng: bỏ khoảng trắng + số 0 đầu (cột chữ) */
export const sqlKhoaMa = (cot: string): string => `NULLIF(ltrim(btrim(${cot}::text), '0'), '')`;

/**
 * Nhóm SAP của từng MÃ (bảng ton_kho_vt không có nhóm SAP): vt_master (ZMM60 đủ, 27/11/2026) → ban_vt_master → PR mới nhất (bỏ PR trống nhóm) → chứng từ
 * xuất mới nhất. Trả câu SELECT ra (ma, nhom); mã không tìm thấy ở đâu thì không có dòng (nơi dùng COALESCE '-').
 * coGop = bảng gộp tiêu hao dùng được (docPhienBanVt().coGop); false => bỏ nguồn thứ ba.
 */
export const sqlNhomTheoMa = (coGop: boolean): string => `
  SELECT DISTINCT ON (ma) ma, nhom FROM (
    SELECT ${sqlKhoaMa('z.ma_vat_tu')} AS ma, btrim(z.nhom_sap) AS nhom, -1 AS uu_tien
      FROM vt_master z WHERE NULLIF(btrim(z.nhom_sap), '') IS NOT NULL
    UNION ALL
    SELECT ${sqlKhoaMa('m.ma_vat_tu')} AS ma, btrim(m.nhom_sap) AS nhom, 0 AS uu_tien
      FROM ban_vt_master m WHERE NULLIF(btrim(m.nhom_sap), '') IS NOT NULL
    UNION ALL
    (SELECT DISTINCT ON (v.ma_vat_tu_sap) (v.ma_vat_tu_sap::bigint)::text, ${sqlMaNhom('v.nhom_vt')}, 1
       FROM vat_tu v WHERE v.ma_vat_tu_sap IS NOT NULL AND NULLIF(btrim(v.nhom_vt), '') IS NOT NULL
       ORDER BY v.ma_vat_tu_sap, v.ngay_pr DESC NULLS LAST, v.id DESC)${coGop ? `
    UNION ALL
    (SELECT DISTINCT ON (g.k_ma) g.k_ma, g.k_nhom, 2
       FROM ${BANG_GOP_TIEU_HAO} g WHERE g.k_ma IS NOT NULL AND g.k_nhom NOT IN ('${KHOA_TRONG}', ${danhSachSql(NHOM_BTP)})
       ORDER BY g.k_ma, g.thang DESC)` : ''}
  ) z WHERE ma IS NOT NULL
  ORDER BY ma, uu_tien`;

export interface NhomSap {
  ma: string;
  /** Tên không kèm mã ('Phụ kiện') */
  ten: string;
}
/** '115 - Phụ kiện' => 'Phụ kiện' */
export const boMaNhom = (ma: string, ten: string): string => (ten.startsWith(`${ma} - `) ? ten.slice(ma.length + 3).trim() : ten.trim()) || ma;

/** Danh sách nhóm SAP 3 số từ tên đã đọc (docTenNhom), xếp theo mã, thêm '-' ở đầu (02/12/2026: đủ mọi nhóm, không còn nhóm ẩn) */
export const dungDanhSachNhom = (ten: Record<string, string>): NhomSap[] => [
  { ma: KHOA_TRONG, ten: 'Chưa gắn nhóm' },
  ...Object.keys(ten).filter(m => /^\d{3}$/.test(m)).sort().map(ma => ({ ma, ten: boMaNhom(ma, ten[ma]) })),
];
export const docNhomSap = async (chay: Chay = chayVt): Promise<NhomSap[]> => dungDanhSachNhom(await docTenNhom(chay));

/** Tham số ?nhom= của view: 1 hay nhiều mã nhóm cách dấu phẩy; '' = mọi nhóm; sai => null */
export const docThamSoNhom = (v: unknown): string[] | null => {
  if (v === undefined || v === null || v === '') return [];
  if (typeof v !== 'string' || v.length > 400) return null;
  const ds = [...new Set(v.split(',').map(x => x.trim()).filter(Boolean))].sort();
  return ds.every(n => n === KHOA_TRONG || /^\d{1,5}$/.test(n)) ? ds : null;
};
/** Tham số ?ma=: mã SAP cách dấu phẩy / khoảng trắng / chấm phẩy, bỏ số 0 đầu; '' = mọi mã; sai => null */
export const docThamSoMa = (v: unknown, toiDa = 500): string[] | null => {
  if (v === undefined || v === null || v === '') return [];
  if (typeof v !== 'string' || v.length > 20000) return null;
  const ds = [...new Set(v.split(/[\s,;]+/).map(x => x.trim().replace(/^0+(?=.)/, '')).filter(Boolean))].sort();
  return ds.length <= toiDa && ds.every(m => m.length <= 40) ? ds : null;
};

// ---------------------------------------------------------------------------
// BẬC TỒN B1–B6 (theo xuất ròng 261 − 262, tới NGÀY CHỐT tồn)
// ---------------------------------------------------------------------------
export const BAC_TON = ['B1', 'B2', 'B3', 'B4', 'B5', 'B6'] as const;
export type BacTon = typeof BAC_TON[number];
/** SL xuất ròng nhỏ hơn ngần này coi là 0 (sai số dấu phẩy động khi xuất rồi hoàn trả hết) */
export const SL_GAN_0 = 1e-6;

/**
 * Bậc của 1 mã: sl = tồn, sl3 / sl12 = xuất ròng 3 / 12 tháng tới ngày chốt.
 * B1 không xuất 12 tháng · B2 không xuất 3 tháng · đủ dùng (tồn ÷ TB tháng) > 12: B3 · > 3: B4 · ≥ 1: B5 · còn lại B6.
 */
export const bacTon = (sl: number, sl3: number, sl12: number): BacTon => {
  if (!(sl12 > SL_GAN_0)) return 'B1';
  if (!(sl3 > SL_GAN_0)) return 'B2';
  const k = sl / (sl3 / 3);
  return k > 12 ? 'B3' : k > 3 ? 'B4' : k >= 1 ? 'B5' : 'B6';
};
/** Bản SQL của bacTon (các tham số là biểu thức SQL) */
export const sqlBacTon = (sl: string, sl3: string, sl12: string): string => `CASE
    WHEN NOT COALESCE(${sl12}, 0) > ${SL_GAN_0} THEN 'B1'
    WHEN NOT COALESCE(${sl3}, 0) > ${SL_GAN_0} THEN 'B2'
    WHEN COALESCE(${sl}, 0) / (${sl3} / 3) > 12 THEN 'B3'
    WHEN COALESCE(${sl}, 0) / (${sl3} / 3) > 3 THEN 'B4'
    WHEN COALESCE(${sl}, 0) / (${sl3} / 3) >= 1 THEN 'B5'
    ELSE 'B6' END`;

/** Lùi n tháng giữ ngày, kẹp cuối tháng: luiThang('2026-05-31', 3) = '2026-02-28' */
export const luiThang = (ngay: string, n: number): string => {
  const thang = congThang(ngay.slice(0, 7), -n);
  const cuoi = new Date(Date.UTC(Number(thang.slice(0, 4)), Number(thang.slice(5, 7)), 0)).getUTCDate();
  return `${thang}-${String(Math.min(cuoi, Number(ngay.slice(8, 10)))).padStart(2, '0')}`;
};

/** Các tháng cần đọc để có xuất ròng 12 tháng tới ngày chốt: thangLe = phải đọc theo ngày ở bảng gốc, còn lại đọc gộp */
export const khoangXuat = (chot: string) => {
  const tu3 = luiThang(chot, 3), tu12 = luiThang(chot, 12);
  const thangLe = [...new Set([tu12.slice(0, 7), tu3.slice(0, 7), chot.slice(0, 7)])].sort();
  const thangGop: string[] = [];
  for (let t = congThang(tu12.slice(0, 7), 1); t < chot.slice(0, 7); t = congThang(t, 1)) if (!thangLe.includes(t)) thangGop.push(t);
  return { tu3, tu12, thangLe, thangGop };
};

/**
 * Xuất ròng theo mã tới ngày chốt => (ma, sl3, sl12, gt3, gt12): khoảng (chốt − 3 tháng, chốt] và (chốt − 12 tháng, chốt].
 * Tháng trọn đọc bảng gộp, 3 tháng lẻ ở biên đọc bảng gốc (chỉ mục thang) => không quét cả bảng gốc ~640 nghìn dòng.
 * Ngày nối thẳng vào SQL nên chỉ nhận ngày hợp lệ 'YYYY-MM-DD'.
 */
export const sqlXuatRong = (chot: string, coGop: boolean): string => {
  if (!laNgayHopLe(chot)) throw new Error('Ngày chốt tồn không hợp lệ');
  const { tu3, tu12, thangLe, thangGop } = khoangXuat(chot);
  const le = coGop ? thangLe : [...thangLe, ...thangGop].sort();
  return `
  SELECT ma, COALESCE(SUM(sl) FILTER (WHERE trong3), 0)::float8 AS sl3, COALESCE(SUM(sl), 0)::float8 AS sl12,
         COALESCE(SUM(gt) FILTER (WHERE trong3), 0)::float8 AS gt3, COALESCE(SUM(gt), 0)::float8 AS gt12
  FROM (
    SELECT ${sqlKhoaMa('x.ma_vat_tu')} AS ma, -COALESCE(x.so_luong, 0) AS sl, -COALESCE(x.gia_tri, 0) AS gt, x.ngay > '${tu3}'::date AS trong3
      FROM ${BANG_TIEU_HAO} x
     WHERE x.thang IN (${danhSachSql(le)}) AND x.ngay > '${tu12}'::date AND x.ngay <= '${chot}'::date
       AND upper(btrim(x.mvt::text)) IN ('261','262')${coGop && thangGop.length ? `
    UNION ALL
    SELECT g.k_ma, g.th_sl, g.th_gt, g.thang > '${tu3.slice(0, 7)}'
      FROM ${BANG_GOP_TIEU_HAO} g WHERE g.thang IN (${danhSachSql(thangGop)}) AND g.k_loai = 'TH'` : ''}
  ) z WHERE ma IS NOT NULL GROUP BY ma`;
};

// ---------------------------------------------------------------------------
// MỐC THÁNG
// ---------------------------------------------------------------------------
/** n tháng liên tiếp kết thúc ở `cuoi` ('YYYY-MM'), tăng dần */
export const daySoThang = (cuoi: string, n: number): string[] =>
  laThang(cuoi) ? Array.from({ length: n }, (_, i) => congThang(cuoi, i - n + 1)) : [];
/** Mốc tháng theo ngày dữ liệu mới nhất: tháng đang chạy, tháng đủ cuối, 3 tháng đủ, 13 tháng để vẽ (tháng cuối dở dang) */
export const mocThang = (duLieuToi: string | null) => {
  const thangMoi = duLieuToi ? duLieuToi.slice(0, 7) : null;
  return { thangMoi, thangDu: thangDuCuoi(duLieuToi), tb3: thangTb3(duLieuToi), t13: thangMoi ? daySoThang(thangMoi, 13) : [] };
};

// ---------------------------------------------------------------------------
// PHIÊN BẢN (khoá cache) — 1 câu table_versions cho mọi bảng nhóm Vật tư; giữ 3 giây như docPhienBanTH
// ---------------------------------------------------------------------------
const BANG_PHIEN_BAN = ['vat_tu', 'xuat_tieu_hao_vt', 'xuat_tieu_hao_vt_gop', 'ton_kho_vt', 'ban_vt', 'vat_tu_nhan_ls', 'vt_master'] as const;
export type BangVt = typeof BANG_PHIEN_BAN[number];
export interface PhienBanVt {
  /** Khoá cache đủ mọi bảng (truyền vào extraVersion của cachedByVersions, versionKeys = []) */
  khoa: string;
  /** Lần nạp gần nhất từng bảng (ISO); null = chưa có dòng phiên bản */
  capNhat: Record<BangVt, string | null>;
  /** Có bảng xuat_tieu_hao_vt */
  coTieuHao: boolean;
  /** Bảng gộp tiêu hao có và mới bằng bảng gốc */
  coGop: boolean;
}
const PB_TTL_MS = 3000;
let pbNho: { luc: number; giaTri: PhienBanVt } | null = null;
let pbDangDoc: Promise<PhienBanVt> | null = null;

export const docPhienBanVt = async (): Promise<PhienBanVt> => {
  if (pbNho && Date.now() - pbNho.luc < PB_TTL_MS) return pbNho.giaTri;
  if (pbDangDoc) return pbDangDoc;
  pbDangDoc = (async () => {
    try {
      const [r, th] = await Promise.all([
        timedQuery('SELECT table_name, last_updated FROM table_versions WHERE table_name = ANY($1::text[])', [[...BANG_PHIEN_BAN]]),
        docPhienBanTH(),
      ]);
      const capNhat = Object.fromEntries(BANG_PHIEN_BAN.map(b => [b, null])) as Record<BangVt, string | null>;
      for (const x of r.rows as Array<{ table_name: BangVt; last_updated: unknown }>) {
        const v = x.last_updated;
        capNhat[x.table_name] = v instanceof Date ? v.toISOString() : v === null || v === undefined ? null : String(v);
      }
      const giaTri: PhienBanVt = {
        khoa: `${BANG_PHIEN_BAN.map(b => capNhat[b] ?? '').join('|')}|${th.khoa}`, capNhat, coTieuHao: th.coBang, coGop: th.coGop,
      };
      pbNho = { luc: Date.now(), giaTri };
      return giaTri;
    } finally {
      pbDangDoc = null;
    }
  })();
  return pbDangDoc;
};

// ---------------------------------------------------------------------------
// KHUNG ROUTE
// ---------------------------------------------------------------------------
export const QUYEN_VIEW = { 1: 'ban_vat_tu', 2: 'materials', 3: 'vt_tieu_hao', 4: 'chart_stock_vt', 5: 'materials' } as const;
export type ViewVt = keyof typeof QUYEN_VIEW;

export interface NguCanhVt {
  req: Request;
  query: Record<string, unknown>;
  /** Ngày hôm nay giờ VN 'YYYY-MM-DD' (đưa vào khoá cache khi kết quả phụ thuộc ngày) */
  homNay: string;
  /** Có quyền xem giá (MATERIAL_PRICE_PERMISSION) — cắt tiền / NCC SAU cache hoặc đưa vào khoá cache */
  coGia: boolean;
  pb: PhienBanVt;
}
/** Lỗi tham số của người gọi => 400 kèm câu tiếng Việt */
export class LoiThamSo extends Error {}

/**
 * Đăng ký GET /api/vat-tu/<duong>: kiểm quyền xem của view (chỉ cần MỘT trong các quyền), đọc quyền giá + phiên bản, bắt lỗi.
 * xuLy ném LoiThamSo => 400.
 */
export const dangKyVt = (duong: string, views: ViewVt[], xuLy: (c: NguCanhVt) => Promise<unknown>): void => {
  const quyen = [...new Set(views.map(v => QUYEN_VIEW[v]))];
  app.get(`/api/vat-tu/${duong}`, async (req: Request, res: Response) => {
    try {
      const co = await Promise.all([...quyen, MATERIAL_PRICE_PERMISSION].map(q => userHasPermission(req, q)));
      const coGia = co[co.length - 1];
      if (!co.slice(0, -1).some(Boolean)) return res.status(403).json({ error: 'Bạn chưa có quyền xem trang vật tư này' });
      const pb = await docPhienBanVt();
      res.json(await xuLy({ req, query: req.query as Record<string, unknown>, homNay: vnDayKey(new Date()), coGia, pb }));
    } catch (error) {
      if (error instanceof LoiThamSo) return res.status(400).json({ error: error.message });
      console.error(`Lỗi vat-tu/${duong}:`, error);
      res.status(500).json({ error: 'Internal Server Error' });
    }
  });
};

// ---------------------------------------------------------------------------
// KỲ THỜI GIAN (01/12/2026) — tham số kyTu / kyDen / truocTu / truocDen do trang gửi (frontend chung/kyLoc thamSoKy).
// Đặt – Mua (view 2) + Tiêu hao (view 3): số trong kỳ, so kỳ liền trước cùng độ dài. Thiếu / hỏng => null = cách tính mặc định.
// ---------------------------------------------------------------------------
export interface KyApi { tu: string; den: string; truocTu: string; truocDen: string }
const LA_NGAY_KY = /^\d{4}-\d{2}-\d{2}$/;
const ngayHopLe = (v: unknown): v is string =>
  typeof v === 'string' && LA_NGAY_KY.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`)) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
/** Đọc 4 tham số kỳ; tu ≤ den, truocTu ≤ truocDen < tu; tối đa 6 năm mỗi đoạn. null = không lọc kỳ */
export const docKyApi = (q: Record<string, unknown>): KyApi | null => {
  const { kyTu: tu, kyDen: den, truocTu, truocDen } = q;
  if (!ngayHopLe(tu) || !ngayHopLe(den) || !ngayHopLe(truocTu) || !ngayHopLe(truocDen)) return null;
  if (tu > den || truocTu > truocDen || truocDen >= tu) return null;
  const dai = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 86400000;
  if (dai(tu, den) > 6 * 366 || dai(truocTu, truocDen) > 6 * 366) return null;
  return { tu, den, truocTu, truocDen };
};
/** Phần khoá cache của kỳ ('' = mặc định) */
export const khoaKy = (k: KyApi | null): string => (k ? `|ky:${k.tu}~${k.den}~${k.truocTu}~${k.truocDen}` : '');
