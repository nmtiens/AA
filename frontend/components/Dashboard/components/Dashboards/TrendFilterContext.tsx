import { createContext, useContext, useMemo, useState, useEffect, useRef, ReactNode } from 'react';
import { parseVNDate, toISODateLocal } from '../../utils/dateHelpers';
import { useMocBang } from '../../../../hooks/useMocBang';
import { theoDoiMocBang, type NhomDuLieu } from '../../../../services/mocDuLieu';
import { docDsMa, docDsTen, ghiDsMa, ghiDsTen } from './locCuaSo';

export type Granularity = 'day' | 'week' | 'month';
/** Lọc theo kỳ: chọn 1 tuần (thứ Hai–Chủ nhật) / 1 tháng / 1 năm; kỳ đang chạy tính tới ngày mốc (ngày dữ liệu mới nhất) */
export type KyNhanh = 'tuan' | 'thang' | 'nam';
export interface KyChon { ky: KyNhanh; ma: string }
export interface FilterOption { code: string; name: string; }

// Danh sách cho ô lọc (xưởng / công trình / ĐVT / nhóm SP): server quét DISTINCT nhiều bảng lớn — instance Vercel
// mới mất 7–11 giây và chiếm suất request của số liệu chính. Lưu bản gần nhất trên máy: mở trang dùng ngay, làm mới
// ngầm (1 lượt / lần mở app, dùng chung mọi ô lọc trên trang), chờ vài giây để số liệu chính tải trước.
type FilterLists = [FilterOption[], FilterOption[], FilterOption[], FilterOption[]];
const FILTER_LISTS_KEY = 'opsHub_filterLists_v1';
const readSavedFilterLists = (): FilterLists | null => {
  try {
    const v = JSON.parse(localStorage.getItem(FILTER_LISTS_KEY) || 'null');
    return Array.isArray(v) && v.length === 4 ? (v as FilterLists) : null;
  } catch { return null; }
};
let filterListsRequest: Promise<FilterLists> | null = null;
// Bảng mà /api/filters/* đọc. Nghe ngay khi nạp file nên xoá bản nhớ TRƯỚC khi các ô lọc gọi lại => cả trang chỉ 1 lượt tải
const NHOM_O_LOC: NhomDuLieu[] = ['khsx', 'order', 'inventory', 'export', 'tkbv', 'pthsp', 'stock', 'production'];
theoDoiMocBang(doi => { if (NHOM_O_LOC.some(k => doi.has(k))) filterListsRequest = null; });
/** Bấm "Làm mới": lần mở ô lọc kế tiếp tải lại danh sách (ETL thêm công trình / đổi setup gộp xưởng). */
export const resetFilterLists = () => { filterListsRequest = null; };
const loadFilterLists = (delayMs: number): Promise<FilterLists> => {
  if (!filterListsRequest) {
    const get = (u: string) => fetch(u).then(r => (r.ok ? r.json() : [])).catch(() => []);
    const yeuCau: Promise<FilterLists> = new Promise(r => setTimeout(r, delayMs)).then(() => Promise.all([
      get('/api/filters/xuong'),
      get('/api/filters/cong-trinh'),
      get('/api/filters/dvt'),
      get('/api/filters/phan-loai-nhom-san-pham'),
    ]) as Promise<FilterLists>).then(lists => {
      // Lưu khi đủ dữ liệu (lỗi trả [] thì giữ bản cũ, lần mở sau thử lại)
      if (lists.every(l => Array.isArray(l) && l.length > 0)) {
        try { localStorage.setItem(FILTER_LISTS_KEY, JSON.stringify(lists)); } catch { /* bỏ qua */ }
      } else if (filterListsRequest === yeuCau) filterListsRequest = null;
      return lists;
    });
    filterListsRequest = yeuCau;
  }
  return filterListsRequest;
};

interface TrendFilterState {
  granularity: Granularity;
  dateFrom: string;
  dateTo: string;
  setDateFrom: (d: string) => void;
  setDateTo: (d: string) => void;
  applyGranularity: (g: Granularity) => void;
  applyPreset: (days: number) => void;
  /** Áp 1 kỳ đã chọn: tuISO → denISO (cắt tại ngày mốc); ma = mã kỳ để ô chọn hiện đúng giá trị */
  applyKy: (ky: KyNhanh, tuISO: string, denISO: string, ma: string) => void;
  /** Ngày mốc (ngày dữ liệu mới nhất) — dựng danh sách tuần / tháng / năm */
  layNgayMoc: () => string;
  clearRange: () => void;

  activePresetDays: number | null;
  activeKy: KyChon | null;

  // Chọn nhiều (28/11/2026): giữ đúng chuỗi gửi API, đã sắp xếp (xem locCuaSo.ts) —
  // xuong / dvt / phanLoai 'A,B'; congTrinh 1 tên như cũ, nhiều tên 'A|B|'. Danh sách: docDsMa / docDsTen
  xuong: string;
  setXuong: (v: string) => void;
  congTrinh: string;
  setCongTrinh: (v: string) => void;
  dvt: string;
  setDvt: (v: string) => void;
  phanLoai: string;
  setPhanLoai: (v: string) => void;
  clearExtraFilters: () => void;

  xuongList: FilterOption[];
  congTrinhList: FilterOption[];
  dvtList: FilterOption[];
  phanLoaiList: FilterOption[];

  hasCtWhitelist: boolean;
  ctWhitelistCsv: string;

  // MỚI [DATES FIX]: danh sách CHÍNH XÁC các ngày (yyyy-mm-dd) đang được chọn ở
  // "Bộ lọc ngày chung" bên ngoài modal (overviewDateFilters), khi ở chế độ controlled.
  // '' nếu: không ở chế độ controlled, hoặc chưa chọn ngày nào (nghĩa là "toàn bộ
  // thời gian" — không phải là danh sách ngày rời rạc, nên không gửi tham số 'dates').
  // Mọi chart con (TrendChart, ByXuongChart, ByCongTrinhChart, TrendByCategoryChart)
  // và mọi lời gọi /api/detail PHẢI gửi kèm tham số này
  // (khi khác rỗng) để tôn trọng ĐÚNG các ngày đã chọn, thay vì suy diễn thành
  // khoảng liên tục [min, max] như dateFrom/dateTo vẫn làm.
  selectedDatesCsv: string;
}

const TrendFilterContext = createContext<TrendFilterState | null>(null);

const toISODate = (d: Date) => toISODateLocal(d);
const daysAgo = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return toISODate(d); };

const yesterday = () => daysAgo(1);

const DEFAULT_RANGE_DAYS = 7;

const normalizeCT = (s: string) => s.trim().toUpperCase();

interface TrendFilterProviderProps {
  children: ReactNode;
  overviewDateFilters?: string[];
  setOverviewDateFilters?: (values: string[]) => void;
  unifiedDateOptions?: string[];

  defaultXuong?: string;
  defaultCongTrinh?: string;
  resetKey?: number;

  viewProjectWhitelist?: string[];
  granularityRequest?: { nonce: number; value: Granularity; presetDays?: number } | null;
}

export function TrendFilterProvider({
  children,
  overviewDateFilters,
  setOverviewDateFilters,
  unifiedDateOptions = [],
  defaultXuong = '',
  defaultCongTrinh = '',
  resetKey = 0,
  viewProjectWhitelist,
  granularityRequest,
}: TrendFilterProviderProps) {
  const isControlled = overviewDateFilters !== undefined && setOverviewDateFilters !== undefined;

  const [granularity, setGranularity] = useState<Granularity>('day');

  const [uncontrolledFrom, setUncontrolledFrom] = useState(daysAgo(DEFAULT_RANGE_DAYS));
  const [uncontrolledTo, setUncontrolledTo] = useState(yesterday());

  const [activePresetDays, setActivePresetDays0] = useState<number | null>(null);
  const [activeKy, setActiveKy] = useState<KyChon | null>(null);
  // Mọi thao tác đổi khoảng ngày khác đều bỏ chọn nút kỳ (tuần / tháng / năm này)
  const setActivePresetDays = (v: number | null) => { setActivePresetDays0(v); setActiveKy(null); kyCho.current = null; };
  // Kỳ (tuần / tháng / năm) đang chọn: danh sách ngày (unifiedDateOptions) tải xong SAU khi chọn thì áp lại kỳ —
  // trước đây chọn sớm thì ô kỳ tô đậm mà số liệu vẫn của ngày cũ
  const kyCho = useRef<{ tu: string; den: string } | null>(null);
  const lastGranularityNonce = useRef<number | null>(null);
   useEffect(() => {
    if (!granularityRequest || granularityRequest.nonce === lastGranularityNonce.current) return;
    lastGranularityNonce.current = granularityRequest.nonce;
    setGranularity(granularityRequest.value);
    setActivePresetDays(granularityRequest.presetDays ?? null);
  }, [granularityRequest]);
  // Mọi giá trị đi qua chuẩn hoá (bỏ trùng + sắp xếp): cùng tập chọn => cùng chuỗi => cùng khoá cache;
  // giá trị cũ 1 xưởng / 1 công trình vẫn đọc được nguyên
  const [xuong, setXuong0] = useState(() => ghiDsMa(docDsMa(defaultXuong)));
  const [congTrinh, setCongTrinh0] = useState(() => ghiDsTen(docDsTen(defaultCongTrinh)));
  const [dvt, setDvt0] = useState('');
  const [phanLoai, setPhanLoai0] = useState('');
  const setXuong = (v: string) => setXuong0(ghiDsMa(docDsMa(v)));
  const setCongTrinh = (v: string) => setCongTrinh0(ghiDsTen(docDsTen(v)));
  const setDvt = (v: string) => setDvt0(ghiDsMa(docDsMa(v)));
  const setPhanLoai = (v: string) => setPhanLoai0(ghiDsMa(docDsMa(v)));

  const isFirstRun = useRef(true);
  useEffect(() => {
    if (isFirstRun.current) { isFirstRun.current = false; return; }
    setXuong(defaultXuong);
    setCongTrinh(defaultCongTrinh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey]);

  const [saved] = useState(readSavedFilterLists);
  const [xuongList, setXuongList] = useState<FilterOption[]>(saved?.[0] ?? []);
  const [rawCongTrinhList, setRawCongTrinhList] = useState<FilterOption[]>(saved?.[1] ?? []);
  const [dvtList, setDvtList] = useState<FilterOption[]>(saved?.[2] ?? []);
  const [phanLoaiList, setPhanLoaiList] = useState<FilterOption[]>(saved?.[3] ?? []);

  const mocLoc = useMocBang(NHOM_O_LOC);
  useEffect(() => {
    let cancelled = false;
    // Có bản đã lưu: làm mới sau 4 giây (số liệu chính tải trước); chưa có thì tải ngay
    loadFilterLists(saved || mocLoc ? 4000 : 0).then(([xuongData, ctData, dvtData, plData]) => {
      if (cancelled) return;
      if (xuongData.length) setXuongList(xuongData);
      if (ctData.length) setRawCongTrinhList(ctData);
      if (dvtData.length) setDvtList(dvtData);
      if (plData.length) setPhanLoaiList(plData);
    });
    return () => { cancelled = true; };
  }, [saved, mocLoc]);

  const congTrinhList = useMemo(() => {
    if (viewProjectWhitelist === undefined) return rawCongTrinhList;
    const wl = new Set(viewProjectWhitelist.map(normalizeCT));
    return rawCongTrinhList.filter(o => wl.has(normalizeCT(o.name)) || wl.has(normalizeCT(o.code)));
  }, [rawCongTrinhList, viewProjectWhitelist]);

  const hasCtWhitelist = viewProjectWhitelist !== undefined;
  const ctWhitelistCsv = useMemo(
    // Ngăn bằng "|": tên công trình có thể chứa dấu phẩy
    () => (viewProjectWhitelist ?? []).map(normalizeCT).join('|') + '|', // luôn có "|" để server không tách theo dấu phẩy
    [viewProjectWhitelist]
  );

  const controlledRange = useMemo(() => {
    if (!isControlled || !overviewDateFilters || overviewDateFilters.length === 0) {
      return { dateFrom: '', dateTo: '' };
    }
    const parsed = overviewDateFilters
      .map(d => parseVNDate(d))
      .filter((d): d is Date => d !== null);
    if (parsed.length === 0) return { dateFrom: '', dateTo: '' };
    const min = new Date(Math.min(...parsed.map(d => d.getTime())));
    const max = new Date(Math.max(...parsed.map(d => d.getTime())));
    return { dateFrom: toISODate(min), dateTo: toISODate(max) };
  }, [isControlled, overviewDateFilters]);

  const dateFrom = isControlled ? controlledRange.dateFrom : uncontrolledFrom;
  const dateTo = isControlled ? controlledRange.dateTo : uncontrolledTo;

  // MỚI [DATES FIX]: danh sách ngày CHÍNH XÁC (yyyy-mm-dd, đã dedupe + sort) khi
  // controlled và người dùng đã chọn ít nhất 1 ngày. Đây khác controlledRange ở chỗ:
  // controlledRange chỉ giữ lại MIN/MAX (mất thông tin "ngày nào ở giữa KHÔNG được
  // chọn"), còn selectedDatesCsv giữ NGUYÊN VẸN tập ngày người dùng đã tick.
  const selectedDatesCsv = useMemo(() => {
    if (!isControlled || !overviewDateFilters || overviewDateFilters.length === 0) return '';
    const parsed = overviewDateFilters
      .map(d => parseVNDate(d))
      .filter((d): d is Date => d !== null);
    if (parsed.length === 0) return '';
    const ds = Array.from(new Set(parsed.map(toISODate))).sort();
    // Đủ mọi ngày liền nhau từ ngày đầu tới ngày cuối (vd. chọn Năm 2026 = 330 ngày) => chỉ cần dateFrom/dateTo, không
    // gửi danh sách (địa chỉ gọi dài 4–5 KB, nhân 4 biểu đồ; 28/11/2026)
    const dau = new Date(`${ds[0]}T00:00:00Z`).getTime(), cuoi = new Date(`${ds[ds.length - 1]}T00:00:00Z`).getTime();
    if (Math.round((cuoi - dau) / 86400000) + 1 === ds.length) return '';
    return ds.join(',');
  }, [isControlled, overviewDateFilters]);

  const latestAvailableDate = useMemo(() => {
    if (!unifiedDateOptions || unifiedDateOptions.length === 0) return null;
    const parsed = unifiedDateOptions.map(d => parseVNDate(d)).filter((d): d is Date => d !== null);
    if (parsed.length === 0) return null;
    return new Date(Math.max(...parsed.map(d => d.getTime())));
  }, [unifiedDateOptions]);

  const presetAnchorISO = (): string => {
    if (isControlled && latestAvailableDate) return toISODate(latestAvailableDate);
    return yesterday();
  };

  const applyRange = (fromISO: string, toISO: string) => {
    if (isControlled) {
      if (!fromISO || !toISO) { setOverviewDateFilters!([]); return; }
      const fromD = new Date(fromISO); fromD.setHours(0, 0, 0, 0);
      const toD = new Date(toISO); toD.setHours(0, 0, 0, 0);
      const matched = unifiedDateOptions.filter(opt => {
        const d = parseVNDate(opt);
        return d && d.getTime() >= fromD.getTime() && d.getTime() <= toD.getTime();
      });
      setOverviewDateFilters!(matched);
    } else {
      setUncontrolledFrom(fromISO);
      setUncontrolledTo(toISO);
    }
  };

  // Bỏ nút Ngày / Tuần / Tháng (người dùng 19/11/2026): chọn ngày tay thì tự chia theo độ dài khoảng
  // (≤ 31 ngày: ngày, ≤ 6 tháng: tuần, dài hơn: tháng)
  const tuChia = (tu: string, den: string) => {
    if (!tu || !den) return;
    const ngay = (new Date(den).getTime() - new Date(tu).getTime()) / 864e5 + 1;
    setGranularity(ngay <= 31 ? 'day' : ngay <= 186 ? 'week' : 'month');
  };

  const setDateFrom = (d: string) => {
    setActivePresetDays(null);
    if (!d && dateTo) { applyRange('', ''); return; }
    applyRange(d, dateTo);
    tuChia(d, dateTo);
  };

  const setDateTo = (d: string) => {
    setActivePresetDays(null);
    if (!d && dateFrom) { applyRange('', ''); return; }
    applyRange(dateFrom, d);
    tuChia(dateFrom, d);
  };

  const applyGranularity = (g: Granularity) => {
    setGranularity(g);
    setActivePresetDays(null);
    const rangeDays = g === 'day' ? 30 : g === 'week' ? 90 : 365;
    const anchorISO = presetAnchorISO();
    const anchor = new Date(anchorISO);
    const from = new Date(anchor);
    from.setDate(from.getDate() - (rangeDays - 1));
    applyRange(toISODate(from), anchorISO);
  };

  const applyPreset = (days: number) => {
    const anchorISO = presetAnchorISO();
    const anchor = new Date(anchorISO);
    const from = new Date(anchor);
    from.setDate(from.getDate() - (days - 1));
    applyRange(toISODate(from), anchorISO);

    setActivePresetDays(days);

    if (days <= 30) setGranularity('day');
    else if (days <= 180) setGranularity('week');
    else setGranularity('month');
  };

  const applyKy = (ky: KyNhanh, tuISO: string, denISO: string, ma: string) => {
    const moc = presetAnchorISO();
    const den = denISO > moc ? moc : denISO;
    applyRange(tuISO, den);
    setActivePresetDays(null);
    setActiveKy({ ky, ma });
    kyCho.current = { tu: tuISO, den };
    setGranularity(ky === 'nam' ? 'month' : 'day');
  };

  useEffect(() => {
    if (kyCho.current && isControlled && unifiedDateOptions.length) applyRange(kyCho.current.tu, kyCho.current.den);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unifiedDateOptions]);

  const clearRange = () => {
    setActivePresetDays(null);
    const anchorISO = presetAnchorISO();
    applyRange(anchorISO, anchorISO);
  };

  const clearExtraFilters = () => { setXuong(''); setCongTrinh(''); setDvt(''); setPhanLoai(''); };

  return (
    <TrendFilterContext.Provider
      value={{
        granularity, dateFrom, dateTo, setDateFrom, setDateTo, applyGranularity, applyPreset, applyKy, clearRange,
        layNgayMoc: presetAnchorISO,
        activePresetDays, activeKy,
        xuong, setXuong, congTrinh, setCongTrinh, dvt, setDvt, phanLoai, setPhanLoai, clearExtraFilters,
        xuongList, congTrinhList, dvtList, phanLoaiList,
        hasCtWhitelist, ctWhitelistCsv,
        selectedDatesCsv, // ✅ MỚI
      }}
    >
      {children}
    </TrendFilterContext.Provider>
  );
}

export function useTrendFilter() {
  const ctx = useContext(TrendFilterContext);
  if (!ctx) throw new Error('useTrendFilter phải được dùng bên trong <TrendFilterProvider>');
  return ctx;
}