import { hanPhienBan } from '../server/data.js';
import type { Request, Response } from 'express';
import { timedQuery } from '../db.js';
import { app } from '../server/app.js';
import { createCache, cachedByVersions } from '../server/cache.js';
import { vnDayKey } from '../server/common.js';
import { userHasPermission } from '../server/permissions.js';
import { workshopGroupOf, workshopGroupsVersion } from '../server/workshopGroups.js';
import {
  dungDongThang, dungNgay, laThang, mocThang, SQL_LENH_APP, SQL_LENH_SAP, taiDongThang, tinhMaTran,
  type Chay, type DongLenh, type FileThang, type MaTran, type MucNgay, type TongThang,
} from '../server/doiChieuMb51.js';

// ============================================================================
// ĐỐI CHIẾU NHẬP KHO SAP — trang /doi-chieu-nhap-kho (quyền 'inventory' như Dữ liệu Nhập kho)
//   GET /api/nhap-kho-sap/doi-chieu?thang=YYYY-MM   theo tháng, theo lệnh, cả hai chiều (bảng nhap_kho_mb51) + tổng các tháng đã nạp
//   GET /api/nhap-kho-sap/lenh/:lenh                dòng app và chứng từ SAP của 1 lệnh (mọi tháng)
// Chưa tạo bảng nhap_kho_mb51 (backend/sql/2026-11-24_nhap_kho_mb51.sql), chưa nạp tháng nào hoặc chưa nạp tháng được hỏi
// => { chuaCo: true }. Chưa có cột gia_tri (…_gia_tri.sql) hoặc tháng chưa nạp lại => tiền SAP null. Cache theo phiên bản nhap_kho ('inventory') + table_versions 'nhap_kho_mb51' + gộp xưởng.
// ============================================================================

const QUYEN = 'inventory';
const LOI_QUYEN = { error: 'Bạn chưa có quyền xem dữ liệu Nhập kho' };
const TIMEOUT_MS = 15000;
const chay: Chay = (text, params) => timedQuery(text, params, { timeoutMs: TIMEOUT_MS, workMemMb: 32, gopThamSo: true });
const laThieuBang = (e: unknown) => (e as { code?: string })?.code === '42P01';
const luc = (v: unknown): string | null => {
  if (v === null || v === undefined) return null;
  const d = v instanceof Date ? v : new Date(String(v));
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
};
const ngayChu = (v: unknown): string => String(v ?? '').slice(0, 10);

interface PhienBan { tv: string; capNhatApp: string | null; ngayApp: string; coGia: boolean; file: (FileThang & { chotLuc: string | null })[] }
const TTL_MS = 30_000;
let nho: { at: number; pb: PhienBan | null } | null = null;
let dangDoc: Promise<PhienBan | null> | null = null;
/** null = chưa có bảng / chưa nạp tháng nào */
const docPhienBan = async (): Promise<PhienBan | null> => {
  if (nho && Date.now() - nho.at < hanPhienBan(TTL_MS)) return nho.pb;
  dangDoc ??= (async () => {
    try {
      let pb: PhienBan | null = null;
      try {
        const r = await timedQuery(
          `SELECT m.thang, MAX(m.ngay)::text AS ngay_cuoi, MAX(m.chot_luc) AS chot,
                  (SELECT MAX(last_updated) FROM table_versions WHERE table_name = 'nhap_kho_mb51') AS tv,
                  (SELECT MAX(last_updated) FROM table_versions WHERE table_name = 'nhap_kho') AS app,
                  (SELECT MAX(date_parsed)::text FROM nhap_kho) AS ngay_app,
                  EXISTS (SELECT 1 FROM pg_attribute WHERE attrelid = 'nhap_kho_mb51'::regclass AND attname = 'gia_tri' AND NOT attisdropped) AS co_gia
           FROM nhap_kho_mb51 m GROUP BY m.thang ORDER BY m.thang DESC`);
        const ds = r.rows as Record<string, unknown>[];
        if (ds.length) {
          pb = {
            tv: luc(ds[0].tv) ?? '', capNhatApp: luc(ds[0].app), ngayApp: ngayChu(ds[0].ngay_app), coGia: ds[0].co_gia === true,
            file: ds.map(x => {
              const chotLuc = luc(x.chot);
              return { thang: String(x.thang), ngayCuoi: ngayChu(x.ngay_cuoi), chotLuc, ngayChot: vnDayKey(chotLuc ? new Date(chotLuc) : new Date()) };
            }),
          };
        }
      } catch (e) {
        if (!laThieuBang(e)) throw e;
      }
      // Chưa có bảng / chưa nạp: không nhớ, để "Kiểm tra lại" thấy ngay sau khi nạp
      nho = pb ? { at: Date.now(), pb } : null;
      return pb;
    } finally {
      dangDoc = null;
    }
  })();
  return dangDoc;
};

interface KetQuaThang {
  chuaCo: false; thangCo: string[]; thang: string; chotLuc: string | null; den: string; capNhatApp: string | null;
  cacThang: TongThang[]; dong: DongLenh[]; ngay: Record<string, MucNgay[]>;
}
const cacheMaTran = createCache<MaTran>(2);
const cacheThang = createCache<KetQuaThang>(14);

app.get('/api/nhap-kho-sap/doi-chieu', async (req: Request, res: Response) => {
  try {
    if (!(await userHasPermission(req, QUYEN))) return res.status(403).json(LOI_QUYEN);
    const q = req.query.thang;
    if (q !== undefined && q !== '' && !laThang(q)) return res.status(400).json({ error: 'Tháng không hợp lệ (YYYY-MM)' });
    const pb = await docPhienBan();
    if (!pb) return res.json({ chuaCo: true });
    const thang = laThang(q) ? q : pb.file[0].thang;
    const f = pb.file.find(x => x.thang === thang);
    if (!f) return res.json({ chuaCo: true, thang });
    const moc = pb.file.map(x => mocThang(x, pb.ngayApp));
    const khoaPb = `${pb.tv}|${pb.capNhatApp ?? ''}|${JSON.stringify(moc)}|${pb.coGia ? 1 : 0}`;
    res.json(await cachedByVersions(cacheThang, thang, ['inventory', 'production'], async () => {
      const [mt, d] = await Promise.all([
        cachedByVersions(cacheMaTran, 'tatCa', ['inventory', 'production'], () => tinhMaTran(moc, chay, pb.coGia), khoaPb, '', false),
        taiDongThang(thang, chay, pb.coGia),
      ]);
      const { den } = mocThang(f, pb.ngayApp), coGt = mt.cacThang.some(t => t.thang === thang && t.gt !== null);
      return {
        chuaCo: false as const, thangCo: pb.file.map(x => x.thang), thang, chotLuc: f.chotLuc,
        den, capNhatApp: pb.capNhatApp, // đủ mọi năm cho cột Theo năm (28/11/2026); SAP chỉ tính nhà máy, không gia công (30/11/2026)
        cacThang: mt.cacThang.map(t => {
          // ngaySap: chứng từ SAP cuối của tháng (số SAP hiện tại tính tới ngày này, người dùng 30/11/2026)
          const ngaySap = pb.file.find(x => x.thang === t.thang)?.ngayCuoi ?? null;
          return { ...t, ngaySap };
        }),
        dong: dungDongThang(mt.theoThang.get(thang) ?? new Map(), d.app, d.sap, workshopGroupOf, coGt, den),
        ngay: dungNgay(d.app, d.sap, coGt),
      };
    }, `${khoaPb}|${workshopGroupsVersion()}`, '', false));
  } catch (error) {
    if (laThieuBang(error)) { nho = null; return res.json({ chuaCo: true }); }
    console.error('Lỗi nhap-kho-sap/doi-chieu:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

app.get('/api/nhap-kho-sap/lenh/:lenh', async (req: Request, res: Response) => {
  try {
    if (!(await userHasPermission(req, QUYEN))) return res.status(403).json(LOI_QUYEN);
    const lenh = String(req.params.lenh ?? '');
    if (!/^[1-9]\d{0,14}$/.test(lenh)) return res.status(400).json({ error: 'Số lệnh không hợp lệ' });
    const [a, s] = await Promise.all([chay(SQL_LENH_APP, [lenh]), chay(SQL_LENH_SAP, [lenh])]);
    const ngay = (v: unknown) => (v === null ? null : ngayChu(v));
    res.json({
      lenh,
      app: (a.rows as Record<string, unknown>[]).map(x => ({
        id: x.id, ngay: ngay(x.ngay), hex: x.hex, ct: x.ct, ten: x.ten, tenChiTiet: x.ten_chi_tiet,
        dvt: x.dvt, sl: x.sl, tt: x.tt, xuong: x.xuong ? workshopGroupOf(String(x.xuong)) : null, ghiChu: x.ghi_chu,
      })),
      sap: (s.rows as Record<string, unknown>[]).map(x => ({
        nam: x.nam_ct, soCt: x.so_ct, dong: x.dong, ngay: ngay(x.ngay), mvt: x.mvt, mvtTen: x.mvt_ten, plant: x.plant, sloc: x.sloc, dvt: x.dvt, sl: x.sl, tt: x.tt,
      })),
    });
  } catch (error) {
    if (laThieuBang(error)) return res.status(404).json({ error: 'Chưa có dữ liệu MB51' });
    console.error('Lỗi nhap-kho-sap/lenh:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});
