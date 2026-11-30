import { useEffect, useMemo, useRef, useState } from 'react';
import { Eye, X } from 'lucide-react';
import {
  ComposedChart, Bar, Cell, XAxis, YAxis, CartesianGrid,
  Tooltip as RechartsTooltip, Legend, ResponsiveContainer, LabelList, ReferenceLine,
} from 'recharts';
import { useTrendFilter, Granularity } from './TrendFilterContext';
import DetailDataModal from './DetailDataModal';
import { useMocBang } from '../../../../hooks/useMocBang';
import { fmtPt } from '../../../../utils/format';
import { formatTy, trieuToTy } from '../../../../utils/money';
import { fetchYearPlan } from '../../../../services/dataService';
import { KhongCoSo } from './KhongCoSo';

// Cột "Kế hoạch năm" (bảng khsx_nam) — chỉ hiện khi mở từ ô "Kế hoạch năm"
const PLAN_COLOR = '#f59e0b';
const PLAN_DARK = '#b45309';
type TrendSource = 'order' | 'tkbv' | 'pthsp' | 'inventory' | 'export' | 'stock';
export type DisplayMetric = 'COUNT' | 'SUM';

// [COUNT FIX] distinctTotalCount: số HEX DUY NHẤT trên CẢ KHOẢNG (server tính sẵn,
// xem /api/trend). Optional vì nhánh 'stock' không trả field này.
interface ApiPoint { period: string; total: number; totalCount: number; distinctTotalCount?: number; }
// total = null: kỳ không có dữ liệu (chỉ dùng cho tồn kho — số chụp theo ngày, thiếu ngày thì để trống, không vẽ 0)
interface TrendPoint { period: string; periodKey: string; total: number | null; plan?: number; }

const formatDecimal = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 2 });
const formatShort = (v: number) => v.toLocaleString('en-US', { maximumFractionDigits: 0 });

// Ngày của kỳ theo phần "YYYY-MM-DD" (server trả nửa đêm UTC của ngày đó): new Date(chuỗi) hiểu là giờ UTC rồi
// đọc theo giờ máy => máy ở múi giờ âm lùi 1 ngày, mọi cột thành 0. Đọc thẳng năm / tháng / ngày theo giờ máy.
const localDate = (s: string): Date => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : new Date(s);
};

// Tháng ghi tên tiếng Anh: "Jan 2026" (người dùng 19/11/2026)
const THANG_EN = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const formatLabel = (period: string, granularity: Granularity) => {
  const d = localDate(period);
  if (granularity === 'month') return `${THANG_EN[d.getMonth()]} ${d.getFullYear()}`;
  return d.toLocaleDateString('vi-VN', { day: '2-digit', month: '2-digit' });
};

const toISO = (d: Date) => {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
};

function startOfWeekMonday(d: Date): Date {
  const date = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const day = date.getDay();
  const diff = (day === 0 ? -6 : 1) - day;
  date.setDate(date.getDate() + diff);
  return date;
}

function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

function periodKey(period: string, granularity: Granularity): string {
  const d = localDate(period);
  if (granularity === 'week') return toISO(startOfWeekMonday(d));
  if (granularity === 'month') return toISO(startOfMonth(d));
  return toISO(d);
}

function buildFullPeriodKeys(dateFrom: string, dateTo: string, granularity: Granularity): string[] {
  if (!dateFrom || !dateTo) return [];
  const start = localDate(dateFrom);
  const end = localDate(dateTo);
  if (isNaN(start.getTime()) || isNaN(end.getTime()) || start > end) return [];

  const keys: string[] = [];

  if (granularity === 'day') {
    const cur = new Date(start.getFullYear(), start.getMonth(), start.getDate());
    const last = new Date(end.getFullYear(), end.getMonth(), end.getDate());
    while (cur <= last) {
      keys.push(toISO(cur));
      cur.setDate(cur.getDate() + 1);
    }
  } else if (granularity === 'week') {
    let cur = startOfWeekMonday(start);
    const last = startOfWeekMonday(end);
    while (cur <= last) {
      keys.push(toISO(cur));
      cur = new Date(cur);
      cur.setDate(cur.getDate() + 7);
    }
  } else {
    let cur = startOfMonth(start);
    const last = startOfMonth(end);
    while (cur <= last) {
      keys.push(toISO(cur));
      cur = new Date(cur.getFullYear(), cur.getMonth() + 1, 1);
    }
  }
  return keys;
}

function formatChartData(
  points: ApiPoint[],
  granularity: Granularity,
  metric: DisplayMetric,
  dateFrom: string,
  dateTo: string,
  selectedDates: string[] = [], // ✅ [DATES FIX] danh sách ngày CHÍNH XÁC đã chọn (chỉ áp dụng khi granularity = 'day')
  missingAsNull = false, // tồn kho: kỳ không có ảnh chụp tồn kho => null (để trống), không phải 0
): TrendPoint[] {
  const pickValue = (p: ApiPoint) => (metric === 'COUNT' ? p.totalCount : p.total);

  const dataMap = new Map<string, number>();
  points.forEach(p => {
    dataMap.set(periodKey(p.period, granularity), pickValue(p));
  });

  // [DATES FIX] Nếu người dùng đã chọn 1 tập ngày RỜI RẠC (không liên tục) ở granularity
  // 'day', chỉ vẽ ĐÚNG các ngày đó — không suy ra khoảng liên tục [min, max] như trước,
  // tránh vẽ thêm cột cho ngày KHÔNG được chọn (ví dụ chọn 16,18,19 thì KHÔNG vẽ 17).
  const fullKeys = (granularity === 'day' && selectedDates.length > 0)
    ? selectedDates
    : buildFullPeriodKeys(dateFrom, dateTo, granularity);

  return fullKeys.map(key => ({
    period: formatLabel(key, granularity),
    periodKey: key,
    total: dataMap.has(key) ? dataMap.get(key)! : (missingAsNull ? null : 0),
  }));
}

const THEME: Record<TrendSource, { bar: string; barDark: string; label: string; unitValue: string }> = {
  order:     { bar: '#ec4899', barDark: '#be185d', label: 'Đơn hàng',    unitValue: 'Giá trị (tỷ)' },
  tkbv:      { bar: '#3b82f6', barDark: '#1d4ed8', label: 'Triển khai BV',    unitValue: 'Giá trị (tỷ)' },
  pthsp:     { bar: '#a855f7', barDark: '#7e22ce', label: 'Tính phiếu',       unitValue: 'Giá trị (tỷ)' },
  inventory: { bar: '#14b8a6', barDark: '#0f766e', label: 'Nhập kho',         unitValue: 'Giá trị (tỷ)' },
  export:    { bar: '#f59e0b', barDark: '#b45309', label: 'Xuất kho',         unitValue: 'Giá trị (tỷ)' },
  stock:     { bar: '#64748b', barDark: '#334155', label: 'Tồn kho',          unitValue: 'Giá trị (tỷ)' },
};

interface DetailResponse { rows: Record<string, any>[]; columns: string[]; truncated: boolean; }

interface PinnedPopoverProps {
  money: boolean;
  x: number;
  y: number;
  containerWidth: number;
  label: string;
  value: number;
  unit: string;
  onViewDetail: () => void;
  onClose: () => void;
}
function PinnedPopover({ x, y, containerWidth, label, value, unit, money, onViewDetail, onClose }: PinnedPopoverProps) {
  const POPOVER_WIDTH = 220;
  const clampedLeft = Math.min(Math.max(x, POPOVER_WIDTH / 2 + 8), containerWidth - POPOVER_WIDTH / 2 - 8);

  return (
    <div
      className="absolute z-50"
      style={{
        left: clampedLeft,
        top: y,
        transform: 'translate(-50%, -100%)',
        marginTop: -12,
        width: POPOVER_WIDTH,
      }}
    >
      <div className="bg-white rounded-xl shadow-lg border border-slate-100 px-4 py-3 text-sm">
        <p className="text-slate-600">Kỳ: <span className="font-semibold text-slate-800">{label}</span></p>
        <p className="text-pink-600 font-semibold mt-0.5">{unit}: {money ? formatTy(value) : formatDecimal(value)}</p>
        <div className="mt-2.5 flex items-center justify-between gap-2 bg-indigo-50 rounded-full pl-3 pr-1.5 py-1.5">
          <button
            onClick={onViewDetail}
            className="flex items-center gap-1.5 text-indigo-600 hover:text-indigo-800 text-sm font-semibold"
          >
            <Eye size={13} /> Xem chi tiết
          </button>
          <button
            onClick={onClose}
            className="p-1 rounded-full text-slate-400 hover:text-red-500 hover:bg-white transition-colors"
            title="Đóng"
          >
            <X size={13} />
          </button>
        </div>
      </div>
    </div>
  );
}

/** "Đơn hàng mới" -> "đơn hàng mới" khi đứng sau chữ khác (không viết hoa giữa câu) */
const chuThuongDau = (t: string) => (t ? t[0].toLocaleLowerCase('vi') + t.slice(1) : t);

interface TrendChartProps {
  source: TrendSource;
  embedded?: boolean;
  /** Số thứ tự trên tiêu đề: "1. Xu hướng …" (người dùng 19/11/2026) */
  stt?: number;
  displayMode: DisplayMetric;
  /** Vẽ thêm cột Kế hoạch năm (khsx_nam) — chỉ khi xem theo Tháng, chế độ Giá trị */
  planOverlay?: boolean;
}

export default function TrendChart({ source, embedded = false, stt, displayMode, planOverlay = false }: TrendChartProps) {
  const {
    granularity, dateFrom, dateTo, xuong, congTrinh, dvt, phanLoai,
    hasCtWhitelist, ctWhitelistCsv, selectedDatesCsv, // ✅ MỚI: selectedDatesCsv
  } = useTrendFilter();

  const [raw, setRaw] = useState<ApiPoint[]>([]);
  // Gọi lỗi (mạng / máy chủ) khác với không có số: báo lỗi + nút thử lại, không ghi "Không có ... nào"
  const [loiTai, setLoiTai] = useState(false);
  const [lanThu, setLanThu] = useState(0);
  const [loading, setLoading] = useState(true);
  // Dữ liệu mới: gọi lại ngầm, số đang hiện giữ tới khi số mới về
  const moc = useMocBang([source, 'production']);
  const daTai = useRef('');   // bộ tham số của số đang hiện

  const chartWrapRef = useRef<HTMLDivElement>(null);
  const [wrapWidth, setWrapWidth] = useState(0);

  const [pinned, setPinned] = useState<{ point: TrendPoint; x: number; y: number } | null>(null);

  const [detailOpen, setDetailOpen] = useState(false);
  // Nút xem chi tiết: bảng dữ liệu NGUỒN của biểu đồ (vd. từng dòng nhập kho), không phải danh sách hạng mục
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailRows, setDetailRows] = useState<Record<string, any>[]>([]);
  const [detailColumns, setDetailColumns] = useState<string[]>([]);
  const [detailTruncated, setDetailTruncated] = useState(false);

  const theme = THEME[source];
  // Tồn kho đếm theo mã SAP (ma_id_sap), không theo HEX
  const unit = displayMode === 'COUNT' ? (source === 'stock' ? 'Số mã SAP' : 'Số hạng mục') : theme.unitValue;
  // Giá trị: API trả triệu đồng -> đổi sang Tỷ, hiển thị 2 số lẻ.
  const isMoney = displayMode !== 'COUNT';
  const fmt = (v: number) => (isMoney ? formatTy(v) : formatDecimal(v));
  const fmtShort = (v: number) => (isMoney ? formatTy(v) : formatShort(v));
  const isStock = source === 'stock';

  const hasValidRange = Boolean(dateFrom && dateTo);

  // ✅ [DATES FIX] Danh sách ngày RỜI RẠC áp dụng cho biểu đồ này. Tồn kho là bảng
  // snapshot theo ngày (không có khái niệm "gộp nhiều ngày rời rạc") nên KHÔNG áp dụng.
  const selectedDates = useMemo(
    () => (!isStock && selectedDatesCsv ? selectedDatesCsv.split(',') : []),
    [selectedDatesCsv, isStock]
  );

  useEffect(() => {
    if (!chartWrapRef.current) return;
    const el = chartWrapRef.current;
    const ro = new ResizeObserver(entries => {
      for (const entry of entries) setWrapWidth(entry.contentRect.width);
    });
    ro.observe(el);
    setWrapWidth(el.getBoundingClientRect().width);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!hasValidRange) {
      daTai.current = '';
      setRaw([]);
      setLoading(false);
      setPinned(null);
      return;
    }

    let cancelled = false;
    const params = new URLSearchParams({ source, granularity });
    params.set('dateFrom', dateFrom);
    params.set('dateTo', dateTo);
    if (xuong) params.set('xuong', xuong);
    if (congTrinh) params.set('congTrinh', congTrinh);
    if (dvt) params.set('dvt', dvt);
    if (phanLoai) params.set('phanLoai', phanLoai);
    if (hasCtWhitelist) params.set('ctWhitelist', ctWhitelistCsv);
    if (selectedDatesCsv) params.set('dates', selectedDatesCsv); // ✅ [DATES FIX]
    const khoa = `/api/trend?${params.toString()}`;
    const ngam = daTai.current === khoa;
    if (!ngam) {
      daTai.current = '';
      setLoading(true);
      setLoiTai(false);
      setPinned(null);
    }
    fetch(khoa)
      .then(r => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then(d => {
        if (cancelled) return;
        daTai.current = khoa;
        setLoiTai(false);
        setRaw(Array.isArray(d) ? d : []);
      })
      .catch(err => {
        console.error(`Lỗi fetch /api/trend (${source}):`, err);
        if (!cancelled && !ngam) { setRaw([]); setLoiTai(true); }
      })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
    // ✅ [DATES FIX] thêm selectedDatesCsv vào deps — nếu không, đổi tập ngày rời rạc
    // (mà dateFrom/dateTo min/max không đổi) sẽ KHÔNG kích hoạt fetch lại.
  }, [source, granularity, dateFrom, dateTo, xuong, congTrinh, dvt, phanLoai, hasValidRange,
      hasCtWhitelist, ctWhitelistCsv, selectedDatesCsv, moc, lanThu]);

  // Kế hoạch năm theo tháng (đơn vị Tỷ) — chỉ tải khi được yêu cầu
  const showPlan = planOverlay && isMoney && granularity === 'month' && source === 'inventory';
  const [planByMonth, setPlanByMonth] = useState<Record<string, number>>({});
  const mocKH = useMocBang(['yearlyPlan']);
  const khDaTai = useRef('');
  useEffect(() => {
    if (!planOverlay || !hasValidRange) { khDaTai.current = ''; setPlanByMonth({}); return; }
    let cancelled = false;
    const khoa = `${dateFrom}|${dateTo}|${xuong}`;
    fetchYearPlan(dateFrom.slice(0, 7), dateTo.slice(0, 7), xuong || undefined).then(d => {
      if (cancelled || (!d && khDaTai.current === khoa)) return;   // lỗi khi gọi lại: giữ số cũ
      khDaTai.current = d ? khoa : '';
      const m: Record<string, number> = {};
      (d?.byMonth ?? []).forEach(p => { m[`${p.period}-01`] = p.value; });
      setPlanByMonth(m);
    });
    return () => { cancelled = true; };
  }, [planOverlay, hasValidRange, dateFrom, dateTo, xuong, mocKH]);

  const chartData = useMemo(() => {
    if (!hasValidRange) return [];
    const points = isMoney ? raw.map(p => ({ ...p, total: trieuToTy(p.total) })) : raw;
    const data = formatChartData(points, granularity, displayMode, dateFrom, dateTo, selectedDates, isStock);
    return showPlan ? data.map(p => ({ ...p, plan: planByMonth[p.periodKey] ?? 0 })) : data;
  }, [raw, granularity, displayMode, dateFrom, dateTo, hasValidRange, selectedDates, isMoney, showPlan, planByMonth]);
  const planTotal = useMemo(
    () => (showPlan ? chartData.reduce((s, p) => s + (p.plan ?? 0), 0) : 0),
    [chartData, showPlan]
  );

  const avgAll = useMemo(() => {
    // Tồn kho: chỉ tính các kỳ có ảnh chụp tồn kho
    const pointsForAvg = source === 'stock'
      ? chartData.filter(p => p.total != null && p.total > 0)
      : chartData;

    if (pointsForAvg.length === 0) return 0;
    const sum = pointsForAvg.reduce((s, p) => s + (p.total ?? 0), 0);
    return Number((sum / pointsForAvg.length).toFixed(2));
  }, [chartData, source]);

  // Tồn kho là số chụp tại từng ngày => cộng các ngày lại vô nghĩa; ô tổng hiện số của kỳ MỚI NHẤT có dữ liệu
  const stockLatest = useMemo(() => {
    if (!isStock) return null;
    for (let i = chartData.length - 1; i >= 0; i--) if (chartData[i].total != null) return chartData[i];
    return null;
  }, [chartData, isStock]);
  const stockMissing = useMemo(() => (isStock ? chartData.filter(p => p.total == null).length : 0), [chartData, isStock]);

  // ✅ [COUNT FIX] Ở chế độ Số lượng, dùng distinctTotalCount do server tính sẵn
  // (HEX duy nhất trên CẢ KHOẢNG) thay vì cộng dồn totalCount của từng cột — tránh
  // đếm trùng 1 HEX xuất hiện ở nhiều ngày/kỳ khác nhau. Ở chế độ Giá trị, cộng dồn
  // vẫn đúng (tiền không bị "trùng" theo cách này), nên giữ nguyên cách tính cũ.
  const totalAll = useMemo(() => {
    if (displayMode === 'COUNT') {
      const distinct = raw.find(p => p.distinctTotalCount != null)?.distinctTotalCount;
      if (distinct != null) return distinct;
    }
    return Number(chartData.reduce((s, p) => s + (p.total ?? 0), 0).toFixed(2));
  }, [raw, chartData, displayMode]);

  // Cả khoảng đều 0 (vd chọn "Hôm qua" mà nguồn chưa ghi gì ngày đó — đơn hàng 25/11/2026): báo bằng chữ thay vì vẽ
  // một đường 0.00 trông như lỗi (người dùng 26/11/2026). Tồn kho là ảnh chụp, có KH chồng lên thì vẫn vẽ.
  const rongKhoang = !isStock && !showPlan && chartData.length > 0 && chartData.every(p => !p.total);

  const lanChiTiet = useRef(0);
  const openDetailForPinned = async (ngam = false) => {
    if (!pinned) return;
    const lan = ++lanChiTiet.current;
    if (!ngam) {
      setDetailOpen(true);
      setDetailLoading(true);
    }
    try {
      const params = new URLSearchParams({
        source,
        dimension: 'period',
        value: pinned.point.periodKey,
        granularity,
      });
      // Khoảng ngày đang xem — cột đầu / cuối chỉ gồm phần kỳ nằm trong khoảng (khớp số trên cột)
      params.set('dateFrom', dateFrom);
      params.set('dateTo', dateTo);
      if (xuong) params.set('xuong', xuong);
      if (congTrinh) params.set('congTrinh', congTrinh);
      if (dvt) params.set('dvt', dvt);
      if (phanLoai) params.set('phanLoai', phanLoai);
      if (hasCtWhitelist) params.set('ctWhitelist', ctWhitelistCsv);
      if (selectedDatesCsv) params.set('dates', selectedDatesCsv); // ✅ [DATES FIX]
      const r = await fetch(`/api/detail?${params.toString()}`);
      if (!r.ok) throw new Error(`HTTP ${r.status}`);
      const data: DetailResponse = await r.json();
      if (lan !== lanChiTiet.current) return;
      setDetailRows(data.rows || []);
      setDetailColumns(data.columns || []);
      setDetailTruncated(!!data.truncated);
    } catch (err) {
      console.error('Lỗi fetch /api/detail:', err);
      if (ngam || lan !== lanChiTiet.current) return;
      setDetailRows([]);
      setDetailColumns([]);
      setDetailTruncated(false);
    } finally {
      if (lan === lanChiTiet.current) setDetailLoading(false);
    }
  };
  // Cửa sổ chi tiết đang mở cũng lấy số mới (đang tải dở thì tải lại)
  useEffect(() => {
    if (moc && detailOpen) void openDetailForPinned(!detailLoading);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [moc]);

  const handleChartClick = (state: any, event: React.MouseEvent) => {
    if (!state || !state.activePayload || state.activePayload.length === 0) return;
    const point: TrendPoint = state.activePayload[0].payload;
    if (!point?.periodKey || !chartWrapRef.current) return;

    const rect = chartWrapRef.current.getBoundingClientRect();
    setPinned({
      point,
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    });
  };

  return (
    <div className={embedded ? 'mb-8' : 'p-6 space-y-4 h-full overflow-auto'}>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-3">
        <h4 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
          {stt ? `${stt}. ` : ''}Xu hướng {chuThuongDau(theme.label)}
        </h4>
      </div>

      <div
        ref={chartWrapRef}
        className={`relative bg-white rounded-2xl border border-slate-200 flex flex-col ${embedded ? 'p-3 h-[320px]' : 'p-4 h-[480px]'}`}
      >
        {!hasValidRange ? (
          <div className="h-full flex items-center justify-center text-slate-400 text-sm">
            Chọn khoảng ngày
          </div>
        ) : loading ? (
          <div className="h-full flex items-center justify-center text-slate-400 text-sm">Đang tải...</div>
        ) : rongKhoang ? (
          <KhongCoSo nhan={theme.label} dateFrom={dateFrom} dateTo={dateTo} loi={loiTai} onThuLai={() => setLanThu(n => n + 1)} />
        ) : chartData.length > 0 ? (
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart
              data={chartData}
              margin={{ top: embedded ? 40 : 48, right: 16, left: 0, bottom: 0 }}
              onClick={handleChartClick}
            >
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
              <XAxis dataKey="period" tick={{ fontSize: 12, fill: '#475569' }} interval="preserveStartEnd" minTickGap={12} />
              <YAxis
                tickFormatter={fmt}
                tick={{ fontSize: 12, fill: '#475569' }}
                width={55}
                domain={[0, (dataMax: number) => Math.ceil(dataMax * 1.15)]}
              />
              <RechartsTooltip
                formatter={(v: number, name: string) => [fmt(v), name]}
                labelFormatter={(l) => `Kỳ: ${l}`}
                contentStyle={{ fontSize: 12, borderRadius: 8 }}
              />
              <Legend verticalAlign="top" height={embedded ? 28 : 36} wrapperStyle={{ fontSize: 13 }} />
              <Bar
                dataKey="total"
                name={unit}
                fill={theme.bar}
                radius={[4, 4, 0, 0]}
                maxBarSize={embedded ? 22 : 30}
                cursor="pointer"
              >
                {chartData.map(entry => (
                  <Cell
                    key={entry.periodKey}
                    fill={pinned?.point.periodKey === entry.periodKey ? theme.barDark : theme.bar}
                  />
                ))}
                {chartData.length <= 31 && (
                  <LabelList
                    dataKey="total"
                    position="top"
                    offset={10}
                    formatter={(v: number | null) => (v == null ? '' : fmt(v))}
                    fontSize={12}
                    fontWeight={700}
                    fill={theme.barDark}
                  />
                )}
              </Bar>
              {showPlan && (
                <Bar dataKey="plan" name="Kế hoạch (tỷ)" fill={PLAN_COLOR} radius={[4, 4, 0, 0]} maxBarSize={embedded ? 22 : 30}>
                  <LabelList
                    dataKey="plan"
                    position="top"
                    offset={10}
                    formatter={(v: number) => (v > 0 ? fmt(v) : '')}
                    fontSize={12}
                    fontWeight={700}
                    fill={PLAN_DARK}
                  />
                </Bar>
              )}
              {chartData.length > 0 && (
                <ReferenceLine
                  y={avgAll}
                  stroke="#7c3aed"
                  strokeWidth={2}
                  strokeDasharray="6 4"
                />
              )}
            </ComposedChart>
          </ResponsiveContainer>
        ) : (
          <KhongCoSo nhan={theme.label} dateFrom={dateFrom} dateTo={dateTo} loi={loiTai} onThuLai={() => setLanThu(n => n + 1)} />
        )}

        {chartData.length > 0 && !loading && !rongKhoang && (
          <div
            title={isStock
              ? `Tồn kho là số chụp tại từng ngày nên không cộng các ngày — hiện số của ngày mới nhất có dữ liệu.${stockMissing ? ` ${stockMissing} ngày không có dữ liệu tồn kho (để trống).` : ''}`
              : displayMode === 'COUNT' ? 'Số HEX duy nhất trong khoảng — 1 HEX nhập ở nhiều ngày chỉ tính 1' : undefined}
            className="absolute top-3 right-4 z-10 rounded-full px-4 py-1.5 text-base font-bold text-white shadow-md tabular-nums"
            // Nổi bật (người dùng 19/11/2026): nền màu đậm của biểu đồ, chữ trắng
            style={{ backgroundColor: theme.barDark }}
          >
            {isStock
              ? (stockLatest ? `${stockLatest.period}: ${fmt(stockLatest.total ?? 0)}` : 'Không có dữ liệu')
              // TB = tổng ÷ số kỳ (ngày / tuần / tháng) — khác TB của biểu đồ theo khu vực / công trình (÷ số cột)
              : `Tổng: ${fmt(totalAll)}${isMoney ? ' tỷ' : ''} · TB: ${fmtShort(avgAll)}${isMoney ? ' tỷ' : ''}/${granularity === 'month' ? 'tháng' : granularity === 'week' ? 'tuần' : 'ngày'}`}
            {showPlan && (
              <span className="text-amber-200">
                {' '}· KH: {fmt(planTotal)} · Đạt <span className={totalAll > 0 ? '' : 'text-red-200'}>{fmtPt(planTotal > 0 ? (totalAll / planTotal) * 100 : 0)}</span>
              </span>
            )}
          </div>
        )}

        {pinned && (
          <PinnedPopover
            money={isMoney}
            x={pinned.x}
            y={pinned.y}
            containerWidth={wrapWidth}
            label={pinned.point.period}
            value={chartData.find(p => p.periodKey === pinned.point.periodKey)?.total ?? pinned.point.total ?? 0}
            unit={unit}
            onViewDetail={() => void openDetailForPinned()}
            onClose={() => setPinned(null)}
          />
        )}
      </div>

      <DetailDataModal
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        title={`Chi tiết ${chuThuongDau(theme.label)} — Kỳ: ${pinned?.point.period ?? ''}`}
        accentColor={theme.bar}
        rows={detailRows}
        columns={detailColumns}
        loading={detailLoading}
        truncated={detailTruncated}
      />
    </div>
  );
}