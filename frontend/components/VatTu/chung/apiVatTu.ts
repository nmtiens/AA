import { useCallback, useEffect, useRef, useState } from 'react';
import { API_BASE_URL } from '../../../services/dataService';
import { LoiVatTu, layJson } from '../../../services/vatTuApi';
import type { NhomDuLieu } from '../../../services/mocDuLieu';
import { useMocBang } from '../../../hooks/useMocBang';

export type ThamSo = Record<string, string | number | null | undefined>;

/** '/api/vat-tu/<duong>?…' — bỏ tham số null / undefined (giữ chuỗi trống) */
export const urlVatTu = (duong: string, q: ThamSo = {}): string => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v !== null && v !== undefined) p.set(k, String(v));
  const s = p.toString();
  return `${API_BASE_URL}/vat-tu/${duong}${s ? `?${s}` : ''}`;
};
export const goiVatTu = <T,>(duong: string, q: ThamSo = {}, signal?: AbortSignal): Promise<T> => layJson(urlVatTu(duong, q), signal);

export interface Tai<T> { du: T | null; dangTai: boolean; loi: string | null; taiLai: () => void }
export const thongBaoLoi = (e: unknown): string => (e instanceof LoiVatTu ? e.message : 'Không tải được số liệu, hãy thử lại');

/** Nhóm dữ liệu mà số của API phụ thuộc: có dữ liệu mới thì gọi lại ngầm (services/mocDuLieu) */
const NHOM_MOI: readonly NhomDuLieu[] = ['material', 'tieuHao', 'tonKhoVt', 'banVt'];
export const nhomCuaUrl = (url: string | null): readonly NhomDuLieu[] =>
  !url ? [] : /\/vat-tu\/du-lieu\//.test(url) ? ['material'] : /\/vat-tu\/danh-muc\//.test(url) ? ['material', 'banVt', 'tieuHao'] : NHOM_MOI;

/** Tải 1 API theo URL; đổi URL thì huỷ lượt cũ. Đang tải lại vẫn giữ số cũ (dangTai = true). url = null: không tải, du = null. */
export function useTaiVatTu<T>(url: string | null): Tai<T> {
  const [st, datSt] = useState<{ url: string | null; du: T | null; loi: string | null }>({ url: null, du: null, loi: null });
  const [lan, datLan] = useState(0);
  // Dữ liệu mới: gọi lại ngầm — giữ số cũ, không vòng chờ; lỗi thì vẫn giữ số cũ
  const moc = useMocBang(nhomCuaUrl(url));
  const xong = useRef<{ url: string; lan: number } | null>(null);
  useEffect(() => {
    if (!url) { xong.current = null; datSt({ url: null, du: null, loi: null }); return; }
    const ac = new AbortController();
    const ngam = xong.current?.url === url && xong.current.lan === lan;
    if (!ngam) { xong.current = null; datSt(s => ({ ...s, url: null, loi: null })); }
    layJson(url, ac.signal)
      .then((du: T) => { if (ac.signal.aborted) return; xong.current = { url, lan }; datSt({ url, du, loi: null }); })
      .catch((e: unknown) => { if (!ac.signal.aborted && !ngam) datSt({ url, du: null, loi: thongBaoLoi(e) }); });
    return () => ac.abort();
  }, [url, lan, moc]);
  return { du: st.du, dangTai: !!url && st.url !== url, loi: st.loi, taiLai: useCallback(() => datLan(n => n + 1), []) };
}

/** Nhóm SAP của ô lọc (02/12/2026: đủ mọi nhóm, không còn cờ ẩn) */
export interface NhomSap { ma: string; ten: string }
let nhomNho: Promise<NhomSap[]> | null = null;
const layNhom = () => {
  nhomNho ??= goiVatTu<{ nhom: NhomSap[] }>('nhom').then(x => x.nhom).catch(e => { nhomNho = null; throw e; });
  return nhomNho;
};
/** Danh sách nhóm SAP (tải 1 lần mỗi phiên mở app). Lỗi => [] (ô lọc chỉ còn "Tất cả" + nhóm đang lọc) */
export const useNhomSap = (): NhomSap[] => {
  const [ds, datDs] = useState<NhomSap[]>([]);
  useEffect(() => {
    let con = true;
    layNhom().then(x => { if (con) datDs(x); }).catch(() => { /* lần mở sau thử lại */ });
    return () => { con = false; };
  }, []);
  return ds;
};
/** '115' => '115 Phụ kiện'; '-' => 'Chưa gắn nhóm' */
export const tenNhom = (ds: NhomSap[], ma: string): string => {
  const n = ds.find(x => x.ma === ma);
  return ma === '-' ? n?.ten ?? 'Chưa gắn nhóm' : n ? `${ma} ${n.ten}` : ma;
};
