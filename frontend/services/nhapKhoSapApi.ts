import { API_BASE_URL } from './dataService';

// ============================================================================
// API ĐỐI CHIẾU NHẬP KHO SAP (backend/src/routes/nhapKhoSap.ts) — cần quyền 'inventory' (token tự gắn qua authFetch).
// Tiền là TRIỆU ĐỒNG. Ngày là chuỗi 'YYYY-MM-DD' — đọc thẳng chuỗi; chotLuc / capNhatApp là ISO có giờ.
// ============================================================================

export interface DongNhapApp {
  id: string; ngay: string | null; hex: string | null; ct: string | null; ten: string | null; tenChiTiet: string | null;
  dvt: string | null; sl: number | null; tt: number | null; xuong: string | null; ghiChu: string | null;
}

/** Lỗi gọi API; chuaCoQuyen = true khi máy chủ trả 403 */
export class LoiNhapKhoSap extends Error {
  readonly chuaCoQuyen: boolean;
  constructor(thongBao: string, maLoi: number) {
    super(thongBao);
    this.name = 'LoiNhapKhoSap';
    this.chuaCoQuyen = maLoi === 403;
  }
}

const layJson = async (url: string, signal?: AbortSignal) => {
  let r: Response;
  try {
    r = await fetch(url, { signal });
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new LoiNhapKhoSap('Không kết nối được máy chủ, kiểm tra mạng rồi thử lại', 0);
  }
  if (!r.ok) {
    let chu = '';
    if (r.status < 500) {
      const j = await r.json().catch(() => null) as { error?: unknown; message?: unknown } | null;
      chu = typeof j?.error === 'string' ? j.error : typeof j?.message === 'string' ? j.message : '';
    }
    throw new LoiNhapKhoSap(chu || `Máy chủ đang bận hoặc gặp lỗi (${r.status}), hãy thử lại sau ít phút`, r.status);
  }
  try {
    return await r.json();
  } catch (e) {
    if (signal?.aborted) throw e;
    throw new LoiNhapKhoSap('Máy chủ trả số liệu không đọc được, hãy thử lại', r.status);
  }
};

// --- MB51: theo tháng, theo lệnh, cả hai chiều --------------------------------------
export type KetQua = 'khop' | 'lechThang' | 'boPhan' | 'choSap' | 'appNhieu' | 'sapNhieu' | 'chiSap' | 'daHuy' | 'khacDvt' | 'khongLenh';
export interface TongThang {
  thang: string; tt: number; ttKhop: number; ttCho: number; ttKiem: number;
  dem: Record<KetQua, number>;
  /** Phần tiền app sau ngày "den" */
  ttSau: number;
  /** Giá trị SAP cả tháng / sau ngày "den" / 102 tới ngày "den"; null: chưa có giá trị SAP */
  gt: number | null; gtSau: number; gtHuy: number;
  /** Ngày chứng từ SAP cuối của tháng (yyyy-mm-dd) */
  ngaySap?: string | null;
}
export interface DongLenh {
  ketQua: KetQua; phu: 'sapChuaNhap' | 'choApp' | null; ttKhop: number; ttCho: number; ttKiem: number;
  khoa: string; lenh: string | null; idSap: string[]; hex: string[]; ten: string | null; ct: string[]; tenCt: string | null; xuong: string[];
  dvt: string | null; dvtApp: string[];
  /** SAP: 101, 102 (âm), thuần = cộng hai số */
  sap101: number; sap102: number; sap: number; app: number;
  /** Kho − SAP thuần phần tới ngày "den" (SAP gồm cả phần ghi sau bù cho Kho); null: khác ĐVT / không có lệnh */
  chenh: number | null;
  /** Phần sau ngày "den" không tính vào so sánh */
  sapSau: number; appSau: number;
  tt: number; soDong: number; soCt: number;
  /** Phần tiền app sau ngày "den" */
  ttSau: number;
  /** Giá trị SAP tới ngày "den", trong đó 102 (âm), và phần sau ngày "den"; null: tháng chưa có giá trị SAP */
  ttSap: number | null; ttSap102: number | null; ttSapSau: number | null;
}
export interface DoiChieuThang {
  chuaCo: false; thangCo: string[]; thang: string; chotLuc: string | null;
  /** Ngày cuối cả hai bên đều có số liệu */
  den: string;
  capNhatApp: string | null; cacThang: TongThang[]; dong: DongLenh[];
  /** Tiền từng ngày theo DongLenh.khoa, cả tháng: [ngày, Kho, SAP, phần 102]; số 0 ở cuối bỏ */
  ngay: Record<string, number[][]>;
}
export interface ChungTuSap {
  nam: number; soCt: string; dong: number; ngay: string | null; mvt: string; mvtTen: string | null; plant: string; sloc: string | null;
  dvt: string | null; sl: number; tt: number | null;
}

/** chuaCo kèm thang: đã nạp tháng khác nhưng chưa có tháng này */
export const layDoiChieuThang = (thang: string | null, signal?: AbortSignal): Promise<DoiChieuThang | { chuaCo: true; thang?: string }> =>
  layJson(`${API_BASE_URL}/nhap-kho-sap/doi-chieu${thang ? `?thang=${thang}` : ''}`, signal);

export const layChiTietLenh = (lenh: string, signal?: AbortSignal): Promise<{ lenh: string; app: DongNhapApp[]; sap: ChungTuSap[] }> =>
  layJson(`${API_BASE_URL}/nhap-kho-sap/lenh/${encodeURIComponent(lenh)}`, signal);
