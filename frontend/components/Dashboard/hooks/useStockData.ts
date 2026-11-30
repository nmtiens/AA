import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DataRow } from '../../../types';
import { projectMatchKey } from '../../../utils/productionMetrics';
import { parseVNDate, toISODateLocal, computeMtdRows } from '../utils/dateHelpers';
import {
  fetchStockDates,
  fetchStockByProject,
  fetchStockByProjectNhom,
  fetchStockTotalCount,
  type StockDateEntry,
  type StockByProjectRow,
  type StockByProjectNhomRow,
} from '../../../services/dataService';
import { docNho } from '../../../services/nhoApi';
import { useMocBang } from '../../../hooks/useMocBang';
import { urlStockDates } from '../../../services/urlTongQuan';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface StockStatsResult {
  count: number;
  value: number;
  date: Date | null;
}

interface UseStockDataParams {
  stockData: DataRow[];
  stockDateKey: string;
  latestUnifiedDate: Date | null;
  overviewMetric: 'COUNT' | 'SUM';
  // SỬA: giữ nguyên type để không phải đổi chỗ gọi ở Dashboard.tsx, nhưng bên
  // trong hook này CHỈ dùng congTrinh/xuong — tinhTrang/tinhTrangIpo KHÔNG áp
  // dụng cho Tồn kho (P022 & Card 6), theo yêu cầu: 2 bộ lọc tình trạng không
  // ăn cho tồn kho, luôn hiển thị toàn bộ kho theo Công trình/Xưởng.
  filters: { congTrinh: string[]; xuong: string[]; tinhTrang: string[]; tinhTrangIpo: string[] };
  // ✅ FIX: danh sách công trình đã setup cho view hiện tại (giống hệt tham số
  // cùng tên trong useOverviewSummary). Optional — hiện không trang nào truyền (nhóm
  // Luồng đỏ / Căn mẫu nằm trong Tổng quan công trình).
  //
  // TRƯỚC ĐÂY: hook này gọi fetchStockDates/fetchStockByProject/fetchStockTotalCount
  // bằng filters.congTrinh THÔ, không hề biết tới whitelist của view. Khi user chưa
  // chọn gì ở dropdown "Tên Công Trình" (filters.congTrinh = []), server hiểu là
  // "không lọc" và trả về tồn kho của TOÀN NHÀ MÁY — sai hoàn toàn với view đang xem.
  // Đây chính là lỗi "Tồn kho chưa ăn theo view/id".
  viewProjectWhitelist?: string[];
}


interface UseStockDataResult {
  stockDates: StockDateEntry[];
  stockByProjectData: StockByProjectRow[];
  latestStockDateAvailable: Date | null;
  closestStockDate: Date | null;
  mtdStockData: DataRow[];
  filteredStockDataForExport: DataRow[];
  latestStockStats: StockStatsResult;
  latestStockStatsPrevMonth: StockStatsResult;
  stockOverviewCardValue: number;
  /** Số mã giá trị 0 ở ngày thẻ Tồn kho, không tính vào thẻ */
  stockOverviewMa0: number;
  loadStockByProject: () => void;
  /** Tồn kho theo công trình × nhóm SP (thẻ Nhóm đơn hàng khi chọn thanh Tồn kho) — tải khi cần */
  /** khoa = ngày + phạm vi đã tải; dangTai khi đang gọi cho phạm vi hiện tại; loi khi lần gọi lỗi */
  stockByProjectNhom: { ds: StockByProjectNhomRow[]; khoa: string; dangTai: boolean; loi: boolean };
  loadStockByProjectNhom: () => void;
  /** Danh sách công trình đang dùng để lọc tồn kho (đã giao với whitelist của view nếu có) */
  stockScopeCongTrinh: string[];
  stockTotalCount: number; // tổng số dòng thật (COUNT(*)) — ĐÃ scope theo view nếu có
}

// ---------------------------------------------------------------------------
// Hook
// ---------------------------------------------------------------------------
export function useStockData({
  stockData,
  stockDateKey,
  latestUnifiedDate,
  overviewMetric,
  filters,
  viewProjectWhitelist, // ✅ FIX
}: UseStockDataParams): UseStockDataResult {
  const [stockByProjectData, setStockByProjectData] = useState<StockByProjectRow[]>([]);
  const [stockTotalCount, setStockTotalCount] = useState<number>(0);

  // ✅ FIX: công thức giao whitelist — PHẢI GIỐNG HỆT getEffectiveCongTrinh() trong
  // useOverviewSummary.ts, nếu không 2 nơi sẽ lọc lệch nhau.
  // - viewProjectWhitelist === undefined -> không scope theo view (Dashboard tổng) ->
  //   dùng nguyên filters.congTrinh, giữ đúng hành vi cũ.
  // - viewProjectWhitelist là mảng (kể cả []) -> đang ở trang theo view -> áp whitelist:
  //   chưa chọn gì ở dropdown thì mặc định dùng ĐÚNG whitelist của view (không phải
  //   "tất cả"); đã chọn thì giao với whitelist.
  const effectiveCongTrinh = useMemo((): string[] => {
    if (viewProjectWhitelist === undefined) {
      return filters.congTrinh;
    }
    if (filters.congTrinh.length > 0) {
      // Giao với danh sách công trình của view theo tên chuẩn (whitelist có thể lưu cách viết khác)
      const wl = new Set(viewProjectWhitelist.map(projectMatchKey));
      return filters.congTrinh.filter(ct => wl.has(projectMatchKey(ct)));
    }
    return viewProjectWhitelist;
  }, [filters.congTrinh, viewProjectWhitelist]);

  // Đang ở 1 view (whitelist tồn tại) nhưng giao ra rỗng (0 công trình khớp) ->
  // không được gọi API với congTrinh=[] (server sẽ hiểu là "không lọc" = toàn bộ),
  // phải set thẳng kết quả = rỗng.
  const isScopedWithNoProjects = viewProjectWhitelist !== undefined && effectiveCongTrinh.length === 0;

  // Khai báo SAU effectiveCongTrinh vì giá trị khởi tạo cần đúng phạm vi công trình lúc gắn.
  // Mở lại trang trong ngày: hiện ngay danh sách ngày tồn kho lần trước của đúng bộ lọc này (đọc đồng bộ từ RAM,
  // cùng chuỗi URL với fetchStockDates); effect bên dưới vẫn gọi thật và thay khi số về.
  const [stockDates, setStockDates] = useState<StockDateEntry[]>(() =>
    isScopedWithNoProjects
      ? []
      : docNho<StockDateEntry[]>(urlStockDates({ congTrinh: effectiveCongTrinh, xuong: filters.xuong })) ?? []
  );

  // Có dữ liệu mới: gọi lại, số cũ giữ tới khi số mới về
  const moc = useMocBang(['stock', 'production']);
  const khoaDem = useRef('');
  useEffect(() => {
    // SỬA: KHÔNG truyền tinhTrang/tinhTrangIpo — Tồn kho chỉ lọc theo
    // congTrinh/xuong, bất kể bộ lọc tổng có chọn Tình Trạng/Tình Trạng IPO hay không.
    if (isScopedWithNoProjects) {
      setStockDates([]);
      setStockTotalCount(0);
      return;
    }

    // ✅ FIX: dùng effectiveCongTrinh (đã giao với whitelist nếu có) thay vì
    // filters.congTrinh trần — đây là chỗ gây lỗi tồn kho không lọc theo view.
    // Bộ lọc đổi thì bỏ phản hồi của bộ lọc cũ: lời gọi trùng URL dùng chung 1 request (nhoApi), nên đổi A → B → A
    // nhanh thì A (request đầu) về trước, B về sau — không chốt thì danh sách ngày của B đè lên bộ lọc A đang xem
    let on = true;
    fetchStockDates({
      congTrinh: effectiveCongTrinh,
      xuong: filters.xuong,
    }).then(result => { if (on && result !== null) setStockDates(result); });

    // ✅ FIX: fetchStockTotalCount() trước đây KHÔNG nhận tham số filter nào —
    // luôn trả COUNT(*) của toàn bộ bảng ton_kho bất kể đang ở view nào.
    // Cần áp dụng PATCH tương ứng ở dataService.ts (xem dataService_patch.ts)
    // để hàm này nhận opts và backend đọc được congTrinh/xuong query param.
    fetchStockTotalCount({
      congTrinh: effectiveCongTrinh,
      xuong: filters.xuong,
    }).then(n => {
      if (!on) return;
      const khoa = `${effectiveCongTrinh.join('|')}#${filters.xuong.join('|')}`;
      if (!n && khoaDem.current === khoa) return; // làm mới lỗi (0): giữ số đang có
      khoaDem.current = khoa;
      setStockTotalCount(n);
    });
    return () => { on = false; };
  }, [effectiveCongTrinh, filters.xuong, isScopedWithNoProjects, moc]);

  const latestStockDateAvailable = useMemo<Date | null>(() => {
    if (stockDates.length === 0) return null;
    return parseVNDate(stockDates[0].date) || new Date(stockDates[0].date);
  }, [stockDates]);

  const closestStockDate = useMemo<Date | null>(() => {
    if (!latestUnifiedDate || stockDates.length === 0) return null;
    const match = stockDates.find(s => {
      const d = parseVNDate(s.date) || new Date(s.date);
      return d.getTime() <= latestUnifiedDate.getTime();
    });
    return match ? (parseVNDate(match.date) || new Date(match.date)) : null;
  }, [stockDates, latestUnifiedDate]);

  const mtdStockData = useMemo(
    () => computeMtdRows(stockData, stockDateKey, latestUnifiedDate),
    [stockData, stockDateKey, latestUnifiedDate]
  );

  // Tồn kho: phạm vi "Theo bộ lọc ngày" = đúng ngày tồn kho gần nhất (closestStockDate)
  const filteredStockDataForExport = useMemo(() => {
    if (!closestStockDate || !stockDateKey) return stockData;
    return stockData.filter(row => {
      const d = parseVNDate(String(row[stockDateKey] || '').trim());
      return d && toISODateLocal(d) === toISODateLocal(closestStockDate);
    });
  }, [stockData, stockDateKey, closestStockDate]);

  const latestStockStats = useMemo<StockStatsResult>(() => {
    if (!latestUnifiedDate) return { count: 0, value: 0, date: null };
    const currentMonthRef = new Date(latestUnifiedDate.getFullYear(), latestUnifiedDate.getMonth(), 1);
    // Ảnh chụp mới nhất trong tháng nhưng KHÔNG sau ngày đang lọc (stockDates xếp mới → cũ) — trước có thể
    // lấy ngày sau ngày lọc, lệch số chính của thẻ (closestStockDate)
    const limit = new Date(latestUnifiedDate.getFullYear(), latestUnifiedDate.getMonth(), latestUnifiedDate.getDate(), 23, 59, 59).getTime();
    const entry = stockDates.find(s => {
      const d = parseVNDate(s.date) || new Date(s.date);
      return d.getFullYear() === currentMonthRef.getFullYear() && d.getMonth() === currentMonthRef.getMonth() && d.getTime() <= limit;
    });
    if (!entry) return { count: 0, value: 0, date: null };
    const d = parseVNDate(entry.date) || new Date(entry.date);
    return { count: entry.count, value: entry.value, date: d };
  }, [stockDates, latestUnifiedDate]);

  const latestStockStatsPrevMonth = useMemo<StockStatsResult>(() => {
    if (!latestUnifiedDate) return { count: 0, value: 0, date: null };
    const prevMonthRef = new Date(latestUnifiedDate.getFullYear(), latestUnifiedDate.getMonth() - 1, 1);
    const entry = stockDates.find(s => {
      const d = parseVNDate(s.date) || new Date(s.date);
      return d.getFullYear() === prevMonthRef.getFullYear() && d.getMonth() === prevMonthRef.getMonth();
    });
    if (!entry) return { count: 0, value: 0, date: null };
    const d = parseVNDate(entry.date) || new Date(entry.date);
    return { count: entry.count, value: entry.value, date: d };
  }, [stockDates, latestUnifiedDate]);

  const stockOverviewEntry = useMemo(() => {
    if (!closestStockDate) return undefined;
    const dateStr = toISODateLocal(closestStockDate);
    return stockDates.find(s => {
      const sDate = parseVNDate(s.date) || new Date(s.date);
      return toISODateLocal(sDate) === dateStr;
    });
  }, [stockDates, closestStockDate]);
  const stockOverviewCardValue = !stockOverviewEntry ? 0 : overviewMetric === 'COUNT' ? stockOverviewEntry.count : stockOverviewEntry.value;
  const stockOverviewMa0 = stockOverviewEntry?.count0 ?? 0;

// moc trong deps: có dữ liệu mới thì hàm đổi, cửa sổ đang mở gọi lại
const byProject = useRef({ id: 0, khoa: '' });
const [stockByProjectNhom, setStockByProjectNhom] = useState<{ ds: StockByProjectNhomRow[]; khoa: string; dangTai: boolean; loi: boolean }>(
  { ds: [], khoa: '', dangTai: false, loi: false });
const byProjectNhom = useRef(0);
const loadStockByProjectNhom = useCallback(() => {
    const id = ++byProjectNhom.current;
    if (isScopedWithNoProjects || !closestStockDate) { setStockByProjectNhom({ ds: [], khoa: 'rong', dangTai: false, loi: false }); return; }
    const ngay = toISODateLocal(closestStockDate);
    const khoa = `${ngay}#${effectiveCongTrinh.join('|')}#${filters.xuong.join('|')}`;
    // Phạm vi đổi => không hiện số của phạm vi cũ trong lúc chờ
    setStockByProjectNhom(c => (c.khoa === khoa && !c.loi ? c : { ds: [], khoa, dangTai: true, loi: false }));
    fetchStockByProjectNhom(ngay, { congTrinh: effectiveCongTrinh, xuong: filters.xuong })
      .then(ds => {
        if (id !== byProjectNhom.current) return;
        setStockByProjectNhom(ds ? { ds, khoa, dangTai: false, loi: false } : { ds: [], khoa, dangTai: false, loi: true });
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isScopedWithNoProjects, closestStockDate, effectiveCongTrinh, filters.xuong, moc]);

const loadStockByProject = useCallback(() => {
    const id = ++byProject.current.id;
    if (isScopedWithNoProjects) {
      byProject.current.khoa = '';
      setStockByProjectData([]);
      return;
    }
    if (closestStockDate) {
      const ngay = toISODateLocal(closestStockDate);
      const khoa = `${effectiveCongTrinh.join('|')}#${filters.xuong.join('|')}#${ngay}`;
      fetchStockByProject(ngay, {
        congTrinh: effectiveCongTrinh,
        xuong: filters.xuong,
      }).then(ds => {
        if (id !== byProject.current.id) return;
        if (!ds.length && byProject.current.khoa === khoa) return; // làm mới lỗi ([]): giữ số đang hiện
        byProject.current.khoa = khoa;
        setStockByProjectData(ds);
      });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isScopedWithNoProjects, closestStockDate, effectiveCongTrinh, filters.xuong, moc]);

 return {
    stockDates,
    stockByProjectData,
    stockScopeCongTrinh: effectiveCongTrinh,
    latestStockDateAvailable,
    closestStockDate,
    mtdStockData,
    filteredStockDataForExport,
    latestStockStats,
    latestStockStatsPrevMonth,
    stockOverviewCardValue,
    stockOverviewMa0,
    loadStockByProject,
    stockByProjectNhom,
    loadStockByProjectNhom,
    stockTotalCount,
  };
}