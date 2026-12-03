import React, { useMemo, useState, useEffect, useRef } from 'react';
import { collectCancelledHexes } from './Dashboard/utils/cancelledHexes';
import { findColumnKey } from './Dashboard/utils/columnKeyResolver';
import { DataRow, ColumnDefinition } from '../types';
import { XCircle as CloseIcon, AlertTriangle, SlidersHorizontal, X } from 'lucide-react';
import { fetchVuongMacByProject, vuongMacDaNho, type VmByProjectRow } from '../services/vuongMacService';
import { docNho } from '../services/nhoApi';
import { urlRevenue } from '../services/urlTongQuan';
import { NhanSoCu } from './shared/NhanSoCu';
import { fetchRevenue2026, fetchTongQuanSanXuat, type Revenue2026Data } from '../services/dataService';
import type { TongQuanSanXuat } from './Dashboard/core/tongQuanSanXuat';
import { useToast } from '../context/ToastContext';
import { useMocBang } from '../hooks/useMocBang';
import { DashboardFilter } from './Dashboard/components/shared/DashboardFilter';
import { ProductionDonutPanel, type OrderMixSelection } from './Dashboard/components/shared/ProductionDonutPanel';
import { categoryOptions } from './Dashboard/utils/filterMatch';
import { DEFAULT_FILTERS, khoaSanXuat, hamGiaTri, mixTuTonKho, bangTraCongTrinh, statusOf } from './Dashboard/core/tongQuanSanXuat';
import { dwellBucket } from '../utils/productionMetrics';
import { useColumnKeys } from './Dashboard/hooks/useColumnKeys';
import { useDashboardOptions } from './Dashboard/hooks/useDashboardOptions';
import { useDashboardFilters } from './Dashboard/hooks/useDashboardFilters';
import { useUnifiedTimeFilters } from './Dashboard/hooks/useUnifiedTimeFilters';
import { useOverviewSummary } from './Dashboard/hooks/useOverviewSummary';
import { useKhsxSummary } from './Dashboard/hooks/useKhsxSummary';
import { useStockData } from './Dashboard/hooks/useStockData';
import { usePivotTables, projectNameOf } from './Dashboard/hooks/usePivotTables';
import { useExportFlows } from './Dashboard/hooks/useExportFlows';
import { FactoryRevenueSection, type CustomFunnelItem } from './Dashboard/components/sections/FactoryRevenueSection';
import { HexDetailModal, type HexDetailColumnKeys } from './Dashboard/components/modals/HexDetailModal';
import { DanhSachHexProvider } from './Dashboard/components/Dashboards/DanhSachHex';
import { TOTAL_STAGE, extractStage } from './Dashboard/components/modals/OnLineStageDetailModal';
import { resolveFunnelHexTarget, FUNNEL_HEX_COLUMN_LABELS, type FunnelHexColumn } from './Dashboard/utils/funnelHexTarget';
import { diemNghenDau } from './Dashboard/core/chiTietHex';
import { useAuth } from '../context/AuthContext';
import { StockItemsModal } from './Dashboard/components/modals/StockItemsModal';
import { BottleneckSection } from './Dashboard/components/sections/BottleneckSection';
import { ProductionStatusSection } from './Dashboard/components/sections/ProductionStatusSection';
import { KhsxPlanActualSection } from './Dashboard/components/sections/KhsxPlanActualSection';
import { OrderOverviewSection } from './Dashboard/components/sections/OrderOverviewSection';
import { TongQuanDauTrang, type KhoaChiTiet } from './Dashboard/components/sections/TongQuanDauTrang';
import { OrderExportScopeModal } from './Dashboard/components/modals/OrderExportScopeModal';
import { OrderExportColumnModal } from './Dashboard/components/modals/OrderExportColumnModal';
import { OverviewExportScopeModal } from './Dashboard/components/modals/OverviewExportScopeModal';
import { GenericExportScopeModal } from './Dashboard/components/modals/GenericExportScopeModal';
import { GenericExportColumnModal } from './Dashboard/components/modals/GenericExportColumnModal';
import { ProductionExportModal } from './Dashboard/components/modals/ProductionExportModal';
import { laChonHet } from './Dashboard/components/Dashboards/locCuaSo';
import { nhanNhomSP } from '../utils/nhanHienThi';
interface DashboardProps {
  productionData: DataRow[];
  productionColumns: ColumnDefinition[];
  materialData: DataRow[];
  materialColumns: ColumnDefinition[];
  khsxData: DataRow[];
  khsxColumns: ColumnDefinition[];
  inventoryData: DataRow[];
  inventoryColumns: ColumnDefinition[];
  orderData: DataRow[];
  orderColumns: ColumnDefinition[];
  tkbvData: DataRow[];
  tkbvColumns: ColumnDefinition[];
  pthspData: DataRow[];
  pthspColumns: ColumnDefinition[];
  yearlyPlanData: DataRow[];
  yearlyPlanColumns: ColumnDefinition[];
  analysisData: DataRow[];
  analysisColumns: ColumnDefinition[];
  exportData: DataRow[];
  exportColumns: ColumnDefinition[];
  stockData: DataRow[];
  stockColumns: ColumnDefinition[];
  attendanceData: DataRow[];
  attendanceColumns: ColumnDefinition[];
  isSidebarCollapsed: boolean;
  /** Số dòng sản xuất lấy vị trí BOP từ MRA (App context) — chú thích phễu / Điểm nghẽn */
  soPhuMra?: number;
}

const Dashboard: React.FC<DashboardProps> = ({
  productionData,
  productionColumns,
  materialData,
  materialColumns,
  khsxData,
  khsxColumns,
  inventoryData,
  inventoryColumns,
  orderData,
  orderColumns,
  tkbvData,
  tkbvColumns,
  pthspData,
  pthspColumns,
  analysisData,
  analysisColumns,
  exportData,
  exportColumns,
  stockData,
  stockColumns,
  attendanceData,
  attendanceColumns,
  isSidebarCollapsed,
  soPhuMra: _soPhuMra = 0,
}) => {
  // ... (Same state and refs) ...
  const factoryRevenueRef = useRef<HTMLDivElement>(null);
  const productionStatusRef = useRef<HTMLDivElement>(null);
  const pivotWorkshopRef = useRef<HTMLDivElement>(null);
  const inventorySectionRef = useRef<HTMLDivElement>(null);
  const orderOverviewRef = useRef<HTMLDivElement>(null);


  const {
   hexKey, tinhTrangKey, tinhTrangIpoKey, valueKey, realValueKey, congTrinhKey,
  khachHangKey, khuVucDuAnKey, phanLoaiNhomSanPhamKey,
  xuongKey, hangMucKey, daysAtCurrentStageKey, bopKey, triGiaDonHangTongKey,
  thanhTienTinhPhieuKey, thanhTienNhapKhoKey,
  matCongTrinhKey, matNhomVtKey, matSlYeuCauKey, matSlDaNhanKey, matStatusKey,
  khsxNamKey, khsxThangKey, khsxNgayKey, khsxTuanKey,
  invThanhTienKey, invXuongKey, invCongTrinhKey, invNamKey, invThangKey,
  invNgayKey, invDateKey, invTuanKey,
  expDateKey, expXuongKey, expCongTrinhKey,
  stockDateKey, 
  orderDateKey, 
  tkbvDateKey, 
  pthspDateKey, 
  analysisXuongKey, analysisCongTrinhKey, analysisPlanKey, analysisActualKey,
  analysisWeekKey, analysisDungKhKey, analysisThucHienDungKh1PhanKey,
  analysisRotKhKey, analysisThucHienRotKh1PhanKey, analysisNhapKhoTruocKhKey,
  analysisVuotKhKey, analysisNhapKhoNgoaiKhKey,
  attXuongKey, attSoLuongCnKey, attGioCongHcKey, attGioCongTcKey, attTuanKey,
  attNamKey, attThangKey, attNgayKey, attDinhBienKey,
} = useColumnKeys({
  productionColumns, materialColumns, khsxColumns, inventoryColumns,
  exportColumns, stockColumns, orderColumns, tkbvColumns, pthspColumns,
  analysisColumns, attendanceColumns,
});


// Màn đầu khi trình duyệt CHƯA có bảng sản xuất (người mới / máy mới / vừa xoá bộ nhớ): máy chủ tính sẵn bằng
// cùng code (core/tongQuanSanXuat.ts) — trang hiện số ngay, bảng ~3 MB tải ngầm; tải xong thì tự tính như cũ.
const coBangSanXuat = productionData.length > 0;
const [sanTuMayChu, setSanTuMayChu] = useState<TongQuanSanXuat | null>(null);
const [sanLoi, setSanLoi] = useState(false);
const san = coBangSanXuat ? null : sanTuMayChu;

const {
  filters,
  appliedFilters,
  isFilterPending,
  effectiveFilters,
  scopedProjects,
  setFilters,
  hasActiveFilters,
  clearFilters,
  filteredProductionData,
  funnelProductionData,
  crossFilterBaseData,
  pheuChoTheData,
  filteredMaterialData,
  displayedMaterialData,
} = useDashboardFilters({
  productionData,
  materialData,
  congTrinhKey,
  xuongKey,
  tinhTrangKey,
  tinhTrangIpoKey,
  khachHangKey,
  khuVucDuAnKey,
  phanLoaiKey: phanLoaiNhomSanPhamKey,
  matCongTrinhKey,
  matNhomVtKey,
  // Đổi bộ lọc tổng: ô chọn phản hồi ngay, phần lọc/tính nặng chạy hoãn ở nền (kết quả cuối không đổi)
  deferCalc: true,
  sanTuMayChu: san,
});

// HEX thuộc đơn HỦY — tính 1 lần, dùng chung cho bộ lọc nhập kho và file xuất
const cancelledHexInfo = useMemo(
  () => collectCancelledHexes(productionData, productionColumns),
  [productionData, productionColumns]
);

// Biểu đồ "Cơ cấu đơn hàng" đọc/ghi thẳng vào bộ lọc tổng: bấm 1 lát => cả trang lọc theo
const orderMixSelection = useMemo<OrderMixSelection>(
  () => ({ kv: filters.khuVucDuAn, kh: filters.khachHang, pl: filters.phanLoai }),
  [filters.khuVucDuAn, filters.khachHang, filters.phanLoai]
);
const setOrderMixSelection = (next: OrderMixSelection) =>
  setFilters(prev => ({ ...prev, khuVucDuAn: next.kv, khachHang: next.kh, phanLoai: next.pl }));
const phanLoaiOptions = useMemo(
  () => san?.luaChon.phanLoaiOptions ?? categoryOptions(productionData, phanLoaiNhomSanPhamKey),
  [san, productionData, phanLoaiNhomSanPhamKey]
);

const {
  unifiedTimeFilters,
  setUnifiedTimeFilters,
  viewMode,
  setViewMode,
  filteredInventoryData,
  filteredAnalysisData,
} = useUnifiedTimeFilters({
  cancelled: cancelledHexInfo, inventoryColumns,
  inventoryData,
  analysisData,
 filters: effectiveFilters,
  invCongTrinhKey,
  invXuongKey,
  invNamKey,
  invThangKey,
  invNgayKey,
  invTuanKey,
  analysisCongTrinhKey,
  analysisXuongKey,
});
const [stockMetric] = useState<'COUNT' | 'SUM'>('SUM');

// Năm đang được chọn ở "LỌC NĂM" trong bộ lọc thống nhất (unifiedTimeFilters.nam).
// Biểu đồ "Phân bổ Kế hoạch theo Xưởng" CHỈ phụ thuộc vào năm này — không phụ thuộc
// thang/tuan/ngay — nên effect chỉ re-run khi giá trị năm thay đổi.
const selectedRevenueYear = unifiedTimeFilters.nam[0] || String(new Date().getFullYear());
// Số đã lưu trong ngày của đúng năm đang chọn hiện ngay lượt vẽ đầu (chỉ ở giá trị khởi tạo); effect dưới vẫn gọi mạng
const [revenue2026, setRevenue2026] = useState<Revenue2026Data | null>(
  () => docNho<Revenue2026Data>(urlRevenue(selectedRevenueYear)) ?? null,
);
// Yêu cầu mở modal "Chi tiết Nhập Kho" theo cả năm (khi bấm ô "Thực hiện lũy kế").
// nonce tăng mỗi lần bấm để OrderOverviewSection biết có yêu cầu mới.
const [inventoryOpenRequest, setInventoryOpenRequest] = useState<{ nonce: number; year: number; withPlan?: boolean } | null>(null);
const mocDoanhSo = useMocBang(['yearlyPlan', 'inventory', 'production']);
useEffect(() => {
  // Đổi năm thì bỏ phản hồi của năm cũ: lời gọi trùng URL dùng chung 1 request (nhoApi), nên đổi năm A → B → A nhanh
  // thì A về trước, B về sau — không chốt thì số năm B đè lên năm A đang chọn
  let on = true;
  fetchRevenue2026(selectedRevenueYear).then(data => { if (on && data) setRevenue2026(data); });
  return () => { on = false; };
}, [selectedRevenueYear, mocDoanhSo]);
 
const {
  congTrinhOptions: congTrinhOptionsMay,
  xuongOptions: xuongOptionsMay,
  tinhTrangOptions: tinhTrangOptionsMay,
  tinhTrangIpoOptions: tinhTrangIpoOptionsMay,
  khachHangOptions: khachHangOptionsMay,
  khuVucDuAnOptions: khuVucDuAnOptionsMay,
  unifiedNamOptions,
  unifiedThangOptions,
  unifiedNgayOptions,
  unifiedTuanOptions,
  unifiedDateOptions,
  sanSang,
  ngayDaXacNhan,
} = useDashboardOptions({
  productionData,
  khsxData,
  inventoryData,
  orderData,
  tkbvData,
  pthspData,
  congTrinhKey,
  xuongKey,
  tinhTrangKey,
  tinhTrangIpoKey,
  khachHangKey,
  khuVucDuAnKey,
  khsxNamKey,
  khsxThangKey,
  khsxNgayKey,
  khsxTuanKey,
  invNamKey,
  invThangKey,
  invNgayKey,
  invTuanKey,
  orderDateKey,
  tkbvDateKey,
  pthspDateKey,
  invDateKey,
});
// Lựa chọn bộ lọc theo bảng sản xuất: chưa có bảng thì lấy danh sách máy chủ gửi kèm
const congTrinhOptions = san?.luaChon.congTrinhOptions ?? congTrinhOptionsMay;
const xuongOptions = san?.luaChon.xuongOptions ?? xuongOptionsMay;
const tinhTrangOptions = san?.luaChon.tinhTrangOptions ?? tinhTrangOptionsMay;
const tinhTrangIpoOptions = san?.luaChon.tinhTrangIpoOptions ?? tinhTrangIpoOptionsMay;
const khachHangOptions = san?.luaChon.khachHangOptions ?? khachHangOptionsMay;
const khuVucDuAnOptions = san?.luaChon.khuVucDuAnOptions ?? khuVucDuAnOptionsMay;

const {
  overviewSummary,
  overviewDateFilters,
  setOverviewDateFilters,
  overviewMetric,
  setOverviewMetric,
  showDateWarning,
  setShowDateWarning,
  getContextLabel,
  overviewDateRangeDisplay,
  latestUnifiedDate,
  filteredOrderData,
  filteredTkbvData,
  filteredPthspData,
  filteredInventoryOverviewData,
  filteredExportOverviewData,
  mtdOrderData,
  mtdTkbvData,
  mtdPthspData,
  mtdInventoryData,
  mtdExportKhoData,
  groupAnalysisCache,
  loadGroupAnalysis,
  toAnalysisItems,
  getGroupAnalysisFilterKey,
} = useOverviewSummary({
  orderData,
  tkbvData,
  pthspData,
  inventoryData,
  exportData,
  orderDateKey,
  tkbvDateKey,
  pthspDateKey,
  invDateKey,
  expDateKey,
  expCongTrinhKey,
  expXuongKey,
 filters: effectiveFilters,
  unifiedDateOptions,
  sanSang,
  ngayDaXacNhan,
});

const {
  totalKhsxAmount,
  weeklyKhFallback,
  totalKhDau,
  totalInventoryAmount,
  totalInventoryPlanAmount,
  completionRate,
  combinedWorkshopData,
  combinedProjectData,
  weeklyPlanVsActualData,
  productivityAnalysisData,
} = useKhsxSummary({
  unifiedTimeFilters,
  viewMode,
 filters: effectiveFilters,
  filteredAnalysisData,
  hexHuy: cancelledHexInfo.hexes,
  analysisXuongKey, analysisPlanKey, analysisActualKey, analysisWeekKey,
  analysisDungKhKey, analysisThucHienDungKh1PhanKey, analysisRotKhKey,
  analysisThucHienRotKh1PhanKey, analysisNhapKhoTruocKhKey, analysisVuotKhKey,
  analysisNhapKhoNgoaiKhKey,
  attendanceData,
  attXuongKey, attNamKey, attThangKey, attTuanKey, attNgayKey,
  attSoLuongCnKey, attGioCongHcKey, attGioCongTcKey, attDinhBienKey,
  filteredInventoryData, invXuongKey, invThanhTienKey,
});

const {
  stockDates,
  stockByProjectData,
  stockScopeCongTrinh,
  loadStockByProject, 
  stockByProjectNhom,
  loadStockByProjectNhom,
  closestStockDate,
  mtdStockData,
  filteredStockDataForExport,
  latestStockStats,
  latestStockStatsPrevMonth,
  stockOverviewCardValue,
  stockOverviewMa0,
  stockTotalCount, // MỚI
} = useStockData({
  stockData,
  stockDateKey,
  latestUnifiedDate,
  overviewMetric,
filters: effectiveFilters,
});

const {
  workshopMetric, setWorkshopMetric,
  projectMetric,
  projectSummaryMetric,
  excludeFabrics,
  expandedBops, setExpandedBops,
  bottleneckViewMode, setBottleneckViewMode,

  cardMetrics,
  pivotWorkshopData,
  pivotFunnelData,
  customFunnelData,
  funnelBreakdownByBop,
  funnelHexRowsByColumn,
  bottleneckData,
  topBottlenecks,
} = usePivotTables({
  filteredProductionData,
  filteredMaterialData,
  funnelProductionData, // THÊM
  displayedMaterialData,
  stockDates,        // MỚI: thay cho stockData/stockDateKey/stockValueKey/stockSapIdKey
  closestStockDate,
  tinhTrangKey, tinhTrangIpoKey, xuongKey, bopKey, valueKey, realValueKey, hexKey,
  congTrinhKey, hangMucKey, daysAtCurrentStageKey,
  triGiaDonHangTongKey, thanhTienTinhPhieuKey, thanhTienNhapKhoKey,
  matNhomVtKey, matSlYeuCauKey, matSlDaNhanKey, matStatusKey,
  // XÓA: stockDateKey, stockValueKey, stockSapIdKey, selectedCongTrinh: filters.congTrinh
  sanTuMayChu: san,
});

// Chưa có bảng sản xuất: hỏi máy chủ số của đúng bộ lọc + các nút đang chọn (đổi thì hỏi lại)
const mocSanXuat = useMocBang(['production']);
const khoaSan = useRef(''); // bộ lọc + nút của số đang hiện: làm mới lỗi thì giữ số, không báo lỗi
useEffect(() => {
  if (coBangSanXuat) return;
  const khoa = JSON.stringify([appliedFilters, workshopMetric, projectMetric, projectSummaryMetric, excludeFabrics, bottleneckViewMode]);
  const ctl = new AbortController();
  const t = setTimeout(() => {
    fetchTongQuanSanXuat({
      filters: appliedFilters,
      tuyChon: { workshopMetric, projectMetric, projectSummaryMetric, excludeFabrics, bottleneckViewMode },
    }, ctl.signal).then(d => {
      if (ctl.signal.aborted) return;
      if (d) { khoaSan.current = khoa; setSanTuMayChu(d); setSanLoi(false); } else if (khoaSan.current !== khoa) setSanLoi(true);
    });
  }, 120);
  return () => { clearTimeout(t); ctl.abort(); };
}, [coBangSanXuat, appliedFilters, workshopMetric, projectMetric, projectSummaryMetric, excludeFabrics, bottleneckViewMode, mocSanXuat]);

const {
  selectedExportColumns, setSelectedExportColumns,
  isProductionExportModalOpen, setIsProductionExportModalOpen,
  isOrderExportScopeModalOpen, setIsOrderExportScopeModalOpen,
  orderExportScope, setOrderExportScope,
  isOrderExportModalOpen, setIsOrderExportModalOpen,
  selectedOrderExportColumns, setSelectedOrderExportColumns,
  genericExportFlow, 
  genericExportScope, setGenericExportScope,
  isGenericExportScopeModalOpen, setIsGenericExportScopeModalOpen,
  isGenericExportColumnModalOpen, setIsGenericExportColumnModalOpen,
  genericExportSelectedColumns, setGenericExportSelectedColumns,
  isOverviewExportScopeModalOpen, setIsOverviewExportScopeModalOpen,
  overviewExportScope, setOverviewExportScope,

  // --- MỚI: checklist mốc thời gian tồn kho dùng cho GenericExportScopeModal ---
  selectedStockExportDates,
  setSelectedStockExportDates,

  effectiveOrderColumns,

  handleOpenOverviewExport,
  handleOverviewExportConfirm,
  handleExportProductionStatus,
  handleOpenOrderExport,
  getExportFlowConfig,
  handleOpenGenericExport,
  handleGenericExportContinue,
  handleGenericExportConfirm,
  handleExportBottlenecks,
  selectedExportMonth, setSelectedExportMonth,
} = useExportFlows({
    stockScope: { congTrinh: stockScopeCongTrinh, xuong: appliedFilters.xuong },
  orderColumns, orderData,
  tkbvColumns, tkbvData,
  pthspColumns, pthspData,
  inventoryColumns, inventoryData,
  exportColumns, exportData,
  stockColumns, stockData,
  productionColumns,
  cancelled: cancelledHexInfo,

  // MỚI: date keys để lọc theo tháng bất kỳ
  orderDateKey,
  tkbvDateKey,
  pthspDateKey,
  invDateKey,
  expDateKey,

  stockDateKey,
  stockDates,
  stockTotalCount,

  overviewSummary,
  overviewDateFilters,
  groupAnalysisCache,
  latestUnifiedDate,

  filteredOrderData,
  filteredTkbvData,
  filteredPthspData,
  filteredInventoryOverviewData,
  filteredExportOverviewData,
  filteredStockDataForExport,
  mtdOrderData,
  mtdTkbvData,
  mtdPthspData,
  mtdInventoryData,
  mtdExportKhoData,
  mtdStockData,
  stockByProjectData,
  closestStockDate,
  stockMetric,  
  bottleneckData,
});

  // Xuất "Đơn hàng mới" (CSV riêng): bỏ dòng thuộc đơn HỦY như số trên thẻ và các file xuất khác.
  // Chỉ tính khi đang mở hộp xuất (lọc ~100k dòng).
  const orderExportOpen = isOrderExportScopeModalOpen || isOrderExportModalOpen;
  const orderExportRows = useMemo(() => {
    if (!orderExportOpen) return null;
    const hexes = cancelledHexInfo.hexes;
    const hexKey = findColumnKey(orderColumns, 'hex') || 'hex';
    const drop = (rows: DataRow[]) => (hexes.size === 0 ? rows : rows.filter(r => !hexes.has(String(r[hexKey] ?? '').trim())));
    return { all: drop(orderData), filtered: drop(filteredOrderData), mtd: drop(mtdOrderData) };
  }, [orderExportOpen, cancelledHexInfo, orderColumns, orderData, filteredOrderData, mtdOrderData]);

  // Các khu phía dưới gom vào 1 khung tab (chỉ vẽ tab đang mở). Nút neo trên đầu trang: chọn tab rồi cuộn tới khung.
  type TabDuoi = 'sx' | 'nghen' | 'kh';
  const [tabDuoi, setTabDuoi] = useState<TabDuoi>('sx');
  const scrollToRef = (ref: React.RefObject<HTMLDivElement | null>) => {
    if (ref.current) ref.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  const moTab = (t: TabDuoi) => {
    setTabDuoi(t);
    requestAnimationFrame(() => scrollToRef(productionStatusRef));
  };
  const TAB_DUOI: Array<[TabDuoi, string]> = [
    // Bỏ tab Công trình / Vật tư (người dùng 28/11/2026): đã có trang Tổng quan công trình và nhóm Vật tư riêng
    ['sx', 'Tình trạng sản xuất'], ['nghen', 'Điểm nghẽn'], ['kh', 'Kế hoạch, Nhập kho & Phân tích'],
  ];

  // Bộ lọc tổng: nhãn đang lọc (bấm ✕ bỏ) + nút "Bộ lọc" mở bảng chọn
  const [moBoLoc, setMoBoLoc] = useState(false);
  type KhoaLoc = keyof typeof filters;
  const BO_LOC: Array<{ k: KhoaLoc; label: string; options: string[]; co: boolean }> = [
    { k: 'tinhTrangIpo', label: 'Tình trạng IPO', options: tinhTrangIpoOptions, co: !!tinhTrangIpoKey },
    { k: 'khachHang', label: 'Khách hàng', options: khachHangOptions, co: !!khachHangKey },
    { k: 'khuVucDuAn', label: 'Khu vực dự án', options: khuVucDuAnOptions, co: !!khuVucDuAnKey },
    { k: 'phanLoai', label: 'Nhóm sản phẩm', options: phanLoaiOptions, co: phanLoaiOptions.length > 0 },
    { k: 'congTrinh', label: 'Công trình', options: scopedProjects ? congTrinhOptions.filter(c => scopedProjects.has(c)) : congTrinhOptions, co: !!congTrinhKey },
    { k: 'xuong', label: 'Khu vực sản xuất', options: xuongOptions, co: !!xuongKey },
    { k: 'tinhTrang', label: 'Tình trạng', options: tinhTrangOptions, co: !!tinhTrangKey },
  ];
  const datLoc = (k: KhoaLoc, vals: string[]) => setFilters(prev => ({ ...prev, [k]: vals }));
  const [moChiTiet, setMoChiTiet] = useState<{ nonce: number; k: KhoaChiTiet } | null>(null);
  // Thẻ dòng chảy chỉ lọc theo công trình + xưởng: áp IPO mặc định 01 thì nhập kho tháng mất gần nửa (T10: 154.48 còn 86.03 tỷ)
  const khongTheoLoc = [
    appliedFilters.tinhTrangIpo.length > 0 && 'Tình trạng IPO',
    appliedFilters.phanLoai.length > 0 && 'Nhóm SP',
    appliedFilters.tinhTrang.length > 0 && 'Tình trạng',
  ].filter((x): x is string => !!x);

  // Thẻ "Vướng mắc đang mở": cộng theo công trình (lọc theo công trình nếu đang chọn)
  const [vmRows, setVmRows] = useState<VmByProjectRow[]>(() => vuongMacDaNho() ?? []);
  const mocVm = useMocBang(['vuongMac', 'production']);
  useEffect(() => { let on = true; fetchVuongMacByProject().then(r => { if (on) setVmRows(r); }); return () => { on = false; }; }, [mocVm]);
  const vm = useMemo(() => {
    const chon = effectiveFilters.congTrinh;
    const ds = chon.length ? vmRows.filter(r => chon.includes(r.ten) || chon.includes(r.ma)) : vmRows;
    return ds.reduce((a, r) => ({ open: a.open + r.open, overdue: a.overdue + r.overdue }), { open: 0, overdue: 0 });
  }, [vmRows, effectiveFilters.congTrinh]);

const handleContinueToOrderColumnStep = () => {
    setIsOrderExportScopeModalOpen(false);
    setSelectedOrderExportColumns(effectiveOrderColumns.map(c => c.key));
    setIsOrderExportModalOpen(true);
  };

  const targetRevenue2026 = revenue2026?.targetRevenue2026 ?? 0;
  const quarterlyTargets = revenue2026?.quarterlyTargets ?? { q1: 0, q2: 0, q3: 0, q4: 0 };
  const factoryRevenueStats = {
    actual: revenue2026?.actual.value ?? 0,
    percent: revenue2026?.actual.percent ?? 0,
  };
  const yearlyPlan2026WorkshopChartData = revenue2026?.byWorkshop ?? [];

  const factoryRevenueChartData = useMemo(() => [{
    name: 'Năm 2026',
    thucHien: factoryRevenueStats.actual,
    conLai: Math.max(0, targetRevenue2026 - factoryRevenueStats.actual),
    fullTarget: targetRevenue2026,
  }], [factoryRevenueStats.actual, targetRevenue2026]);

  // ---------------------------------------------------------------------------
  // Phễu "Tình trạng đơn hàng AATN" bấm được (giống Luồng đỏ / Căn mẫu):
  // bấm 1 thanh -> bảng chi tiết THEO CÔNG TRÌNH của bước đó (P022 lấy tồn kho theo công trình);
  // bấm 1 con số -> danh sách HEX đúng cột / công đoạn.
  // ---------------------------------------------------------------------------
  const { user } = useAuth();
  const [activeFunnelItem, setActiveFunnelItem] = useState<CustomFunnelItem | null>(null);
  // Bước phễu bấm 1 lần => thẻ Nhóm đơn hàng tính ĐÚNG như thanh đó (cùng hạng mục, cùng cách tính, mọi năm):
  // P001–P021/GCVT: phần CÒN LẠI chưa nhập kho của hạng mục ở bước đó (funnelValue, như phễu);
  // P022 "Tồn kho thực tế": bảng tồn kho theo mã SAP từng công trình (cùng nguồn thanh P022).
  // Chỉ giữ id; tên / ngày lấy từ thanh hiện tại. Thanh biến mất (đổi IPO, đổi Hạng mục/Giá trị) => tự bỏ chọn
  const [buocPheuId, setBuocPheuId] = useState<string | null>(null);
  const [soNamSoSanh, setSoNamSoSanh] = useState(0);
  const buocPheu = useMemo(
    () => (buocPheuId ? customFunnelData.find(i => i.id === buocPheuId) ?? null : null), [buocPheuId, customFunnelData]);
  useEffect(() => {
    if (buocPheuId && customFunnelData.length && !customFunnelData.some(i => i.id === buocPheuId)) setBuocPheuId(null);
  }, [buocPheuId, customFunnelData]);
  const khoaPheu = useMemo(() => khoaSanXuat(productionColumns), [productionColumns]);
  // Tra khu vực / khách hàng của công trình còn tồn: bảng sản xuất CHƯA lọc (kể cả HỦY / hoàn thành)
  const traCongTrinhTon = useMemo(
    () => (buocPheuId === 'P022' ? bangTraCongTrinh(productionData, productionColumns) : new Map<string, { kv: string; kh: string }>()),
    [buocPheuId, productionData, productionColumns]);
  const locBuocPheu = useMemo(() => {
    if (!buocPheu) return null;
    const onBo = () => setBuocPheuId(null);
    if (buocPheu.id === 'P022') {
      const { ds, dangTai, loi } = stockByProjectNhom;
      return {
        nhan: `${buocPheu.name} — bảng tồn kho theo mã SAP, như thanh: không theo Tình trạng IPO / khách hàng / khu vực / nhóm SP`,
        onBo,
        banGhi: mixTuTonKho(ds, traCongTrinhTon),
        boQuaChon: true,
        thongBao: dangTai ? 'Đang tải tồn kho…' : loi ? 'Không tải được tồn kho theo nhóm, bấm lại thanh để thử lại' : undefined,
      };
    }
    const { funnelValue } = hamGiaTri(khoaPheu);
    const ma = new Set(buocPheu.id === 'P022_SHORT' ? ['P022', 'P025'] : [buocPheu.id]);
    return {
      nhan: buocPheu.name,
      onBo,
      dataBuoc: pheuChoTheData,
      khop: (row: DataRow) => ma.has(extractStage(row[khoaPheu.bopKey]) ?? '') && funnelValue(row, workshopMetric) > 0,
      giaTri: (row: DataRow) => funnelValue(row, 'SUM_GT_DON_HANG'),
    };
  }, [buocPheu, khoaPheu, workshopMetric, stockByProjectNhom, traCongTrinhTon, pheuChoTheData]);
  useEffect(() => {
    if (buocPheuId === 'P022') loadStockByProjectNhom();
  }, [buocPheuId, loadStockByProjectNhom]);

  useEffect(() => {
    if (activeFunnelItem?.id === 'P022') loadStockByProject();
  }, [activeFunnelItem, loadStockByProject]);

  const activeFunnelPivotData = useMemo(() => {
    if (!activeFunnelItem) return pivotFunnelData; // chưa chọn bước nào -> tổng theo BOP
    if (activeFunnelItem.id === 'P022') {
      // Chế độ Hạng mục: lấy số mã tồn (count, mã SAP) — value là triệu đồng, không được in như số đếm
      const isCount = workshopMetric === 'COUNT_HEX';
      const data = stockByProjectData.map(r => ({ name: r.name, value: isCount ? r.count : r.value }));
      return { data, total: data.reduce((sum, r) => sum + r.value, 0) };
    }
    return funnelBreakdownByBop[activeFunnelItem.id] ?? { data: [], total: 0 };
  }, [activeFunnelItem, pivotFunnelData, funnelBreakdownByBop, stockByProjectData, workshopMetric]);

  const [stockItems, setStockItems] = useState<{ open: boolean; projectName: string | null }>({ open: false, projectName: null });
  const [funnelHex, setFunnelHex] = useState<{
    open: boolean; column: FunnelHexColumn | null; projectName: string | null; stage: string | null; stages: string[] | null;
  }>({ open: false, column: null, projectName: null, stage: null, stages: null });

  const { showToast } = useToast();
  const handleFunnelPivotValueClick = (name: string | null, item: CustomFunnelItem | null) => {
    // Tồn kho (P022): mở danh sách từng mã tồn kho (của 1 công trình, hoặc tất cả ở dòng Tổng cộng / dòng P022)
    // (dòng "P022" khi chưa chọn thanh nào là hạng mục sản xuất P022 chưa nhập đủ — mở danh sách HEX, không phải tồn kho)
    if (item?.id === 'P022') {
      setStockItems({ open: true, projectName: item ? name : null });
      return;
    }
    const target = resolveFunnelHexTarget(name, item?.id ?? null);
    if (!target) return; // vd. bước P022 (Tồn kho) không có dữ liệu hex gốc
    // Số đang là của máy chủ tính sẵn — danh sách hạng mục cần bảng sản xuất (đang tải ngầm)
    if (!coBangSanXuat) { showToast('Đang tải chi tiết hạng mục, bấm lại sau ít giây', 'info'); return; }
    setFunnelHex({ open: true, ...target });
  };

  // Bảng "Tình trạng × Xưởng": bấm 1 số => hạng mục của ô đó (cùng nguồn + cách tính của bảng: tinhPivotWorkshop)
  const [xuongHex, setXuongHex] = useState<{ open: boolean; bop: string | null; status: string | null; xuong: string | null }>(
    { open: false, bop: null, status: null, xuong: null });
  const xuongHexRows = useMemo(() => {
    if (!xuongHex.open) return [];
    const k = khoaSanXuat(productionColumns);
    const { calculateMetricValue } = hamGiaTri(k);
    const s = (row: DataRow, key: string) => String(row[key] || '').trim();
    return filteredProductionData.filter(row => {
      const st = s(row, k.tinhTrangKey), w = s(row, k.xuongKey);
      if (!st || !w) return false;
      if (xuongHex.bop !== null && s(row, k.bopKey) !== xuongHex.bop) return false;
      if (xuongHex.status !== null && st !== xuongHex.status) return false;
      if (xuongHex.xuong !== null && w !== xuongHex.xuong) return false;
      return calculateMetricValue(row, workshopMetric) > 0;
    });
  }, [xuongHex, filteredProductionData, productionColumns, workshopMetric]);
  const xuongHexTitle = [xuongHex.bop ?? 'Tất cả BOP', xuongHex.status, xuongHex.xuong ? `Xưởng ${xuongHex.xuong}` : null]
    .filter(Boolean).join(' · ');

  // Bảng "Điểm nghẽn": bấm 1 số => hạng mục của ô (cùng nguồn + điều kiện tinhBottleneck: chưa nhập đủ, nhóm số ngày)
  const [nghenHex, setNghenHex] = useState<{ open: boolean; name: string | null; dwell: string | null }>(
    { open: false, name: null, dwell: null });
  const nghenHexRows = useMemo(() => {
    if (!nghenHex.open) return [];
    const k = khoaSanXuat(productionColumns);
    const { funnelValue } = hamGiaTri(k);
    return filteredProductionData.filter(row => {
      const st = statusOf(row, k, bottleneckViewMode);
      if (!st || !funnelValue(row, 'COUNT_HEX')) return false;
      if (nghenHex.name !== null && st !== nghenHex.name) return false;
      return nghenHex.dwell === null || dwellBucket(row[k.daysAtCurrentStageKey]) === nghenHex.dwell;
    });
  }, [nghenHex, filteredProductionData, productionColumns, bottleneckViewMode]);
  const nghenHexTitle = `Điểm nghẽn · ${[nghenHex.name ?? 'Tất cả', nghenHex.dwell ?? 'mọi thời gian'].join(' · ')}`;

  const funnelHexRows = useMemo(() => {
    if (!funnelHex.open || !funnelHex.column) return [];
    // Danh sách cho phễu: cùng nguồn + nút Giá trị / Hạng mục của phễu (khớp số trong ô)
    // Bấm 1 thanh / công đoạn: hạng mục còn lại có BOP thuộc thanh đó (cùng cách thanh phễu đếm — xem funnelHexTarget)
    const stageSet = funnelHex.stages && bopKey ? new Set(funnelHex.stages) : null;
    let source = stageSet
      ? funnelHexRowsByColumn.remaining.filter(row => stageSet.has(String(row[bopKey] ?? '').trim()))
      : funnelHexRowsByColumn[funnelHex.column] ?? [];
    if (funnelHex.projectName && congTrinhKey) {
      // Tên trống = dòng 'Chưa xác định' của phễu
      source = source.filter(row => projectNameOf(row[congTrinhKey]) === funnelHex.projectName);
    }
    if (!stageSet && funnelHex.stage && funnelHex.stage !== TOTAL_STAGE && bopKey) {
      source = source.filter(row => extractStage(row[bopKey]) === funnelHex.stage);
    }
    return source;
  }, [funnelHex, funnelHexRowsByColumn, congTrinhKey, bopKey]);

  // Bấm 1 số ở bảng chi tiết theo Xưởng / Công trình / biểu đồ (Báo cáo tổng quan): danh sách hạng mục qua
  // DanhSachHexProvider (HexDetailModal như phễu); Tồn kho => StockItemsModal như bước P022
  const handleOpenStockItems = (projectName: string) => setStockItems({ open: true, projectName });

  const funnelHexColumnKeys: HexDetailColumnKeys = useMemo(() => ({
    hexKey, congTrinhKey, hangMucKey, xuongKey, bopKey, tinhTrangKey,
    phanLoaiNhomSanPhamKey, triGiaDonHangTongKey, thanhTienTinhPhieuKey, thanhTienNhapKhoKey,
  }), [
    hexKey, congTrinhKey, hangMucKey, xuongKey, bopKey, tinhTrangKey,
    phanLoaiNhomSanPhamKey, triGiaDonHangTongKey, thanhTienTinhPhieuKey, thanhTienNhapKhoKey,
  ]);

  // Không có bảng nào và máy chủ cũng không tính được => mới báo không có dữ liệu (đang chờ số máy chủ thì vẫn vẽ trang)
  if (productionData.length === 0 && materialData.length === 0 && khsxData.length === 0 && sanLoi) {
    return (
      <div className="flex items-center justify-center h-full text-slate-500">
        Không có dữ liệu để hiển thị.
      </div>
    );
  }

  return (
    <div className="space-y-6 overflow-y-auto h-full custom-scrollbar pb-24 bg-wood-50">
     {showDateWarning && (
  <div className="fixed top-8 left-1/2 -translate-x-1/2 z-[9999] animate-in fade-in slide-in-from-top-4 duration-300">
    <div className="flex items-center gap-4 bg-white border-2 border-red-500 shadow-[0_0_20px_rgba(239,68,68,0.4)] rounded-2xl px-6 py-4 min-w-[340px]">
      <div className="flex-shrink-0 w-12 h-12 rounded-full bg-red-100 flex items-center justify-center animate-pulse">
        <AlertTriangle size={24} className="text-red-600" />
      </div>
      <div className="flex-1">
        <p className="text-base font-bold text-red-600">Vui lòng chọn ít nhất 1 ngày báo cáo</p>
      </div>
      <button
        onClick={() => setShowDateWarning(false)}
        className="flex-shrink-0 p-1 text-gray-400 hover:text-red-600 transition-colors"
      >
        <CloseIcon size={20} />
      </button>
    </div>
  </div>
)}
      {/* Đầu trang (docs/designs/figma-thiet-ke-lai/9-tong-quan): tiêu đề + nút neo; hàng nhãn bộ lọc đang áp + nút "Bộ lọc" */}
      <div className="sticky top-0 z-40 border-b border-slate-200 bg-[#f5f6f8]/90 px-4 py-3 backdrop-blur md:px-8">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex shrink-0 items-baseline gap-3">
            <h2 className="page-title">Tổng quan</h2>
            <NhanSoCu />
          </div>
          <nav className="ml-auto flex min-w-0 gap-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" aria-label="Đến khu">
            {([['Đơn hàng AATN', () => scrollToRef(factoryRevenueRef)]] as Array<[string, () => void]>)
              .concat(TAB_DUOI.map(([t, l]) => [l, () => moTab(t)] as [string, () => void]))
              .map(([l, f]) => (
                <button key={l} type="button" onClick={f}
                  className="shrink-0 whitespace-nowrap rounded-lg px-3 py-1.5 text-sm text-slate-600 hover:bg-white hover:text-slate-900">
                  {l}
                </button>
              ))}
          </nav>
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {BO_LOC.filter(f => f.co && filters[f.k].length > 0).map(f => {
            const macDinh = [...filters[f.k]].sort().join('|') === [...DEFAULT_FILTERS[f.k]].sort().join('|');
            return (
            <span key={f.k} title={macDinh ? 'Lọc mặc định của trang' : undefined}
              className={`inline-flex max-w-full items-center gap-1 rounded-full border py-1 pl-3 pr-1 text-sm ${macDinh ? 'border-slate-300 bg-white text-slate-700' : 'border-red-200 bg-red-50 text-red-700'}`}>
              <span className="truncate">{f.label}: {filters[f.k].length > 2 ? `${filters[f.k].length} mục` : (f.k === 'phanLoai' ? filters[f.k].map(nhanNhomSP) : filters[f.k]).join(', ')}</span>
              <button type="button" onClick={() => datLoc(f.k, [])} className={`rounded-full p-0.5 ${macDinh ? 'hover:bg-slate-100' : 'hover:bg-red-100'}`} aria-label={`Bỏ lọc ${f.label}`}>
                <X size={14} />
              </button>
            </span>
            );
          })}
          <button type="button" onClick={() => setMoBoLoc(v => !v)} aria-expanded={moBoLoc}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-sm font-medium ${moBoLoc ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>
            <SlidersHorizontal size={14} aria-hidden /> Bộ lọc
          </button>
          {hasActiveFilters && (
            <button type="button" onClick={clearFilters} className="text-sm text-slate-600 underline-offset-2 hover:text-slate-900 hover:underline">Về mặc định</button>
          )}
        </div>
        {moBoLoc && (
          <div className="mt-2 flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3">
            {BO_LOC.filter(f => f.co).map(f => (
              // Công trình: "Chọn tất cả" (~2.000 tên) => [] = Tất cả — gửi nguyên danh sách thì URL > 100 KB, máy chủ trả 431
              // Nhóm SP: giá trị lọc giữ gốc "01. BÀN", chỉ chữ hiện là "G01. BÀN"
              <DashboardFilter key={f.k} label={f.label} selectedValues={filters[f.k]}
                options={f.k === 'phanLoai' ? f.options.map(v => ({ value: v, label: nhanNhomSP(v) })) : f.options}
                onChange={vals => datLoc(f.k, f.k === 'congTrinh' && laChonHet(vals, f.options) ? [] : vals)} />
            ))}
          </div>
        )}
      </div>

      {/* Đang chờ số liệu theo bộ lọc mới (giá trị hoãn chưa kịp) -> làm mờ nhẹ khu vực số liệu */}
      <div
        className="px-4 md:px-8 space-y-6 transition-opacity duration-150"
        style={isFilterPending ? { opacity: 0.55 } : undefined}
        aria-busy={isFilterPending || undefined}
      >

        <TongQuanDauTrang
          unifiedDateOptions={unifiedDateOptions}
          setOverviewDateFilters={setOverviewDateFilters}
          congTrinh={effectiveFilters.congTrinh}
          xuong={appliedFilters.xuong}
          khongTheoLoc={khongTheoLoc}
          vm={vm}
          chuaTheSX={cardMetrics.chuaTheSX}
          vuongSL={cardMetrics.vuongSL}
          chuaTrienKhai={cardMetrics.chuaTrienKhai}
          // Giá trị đơn hàng đang ở P001 (chưa triển khai) — đúng số thanh P001 của phễu; phễu đang đếm hạng mục thì không có
          giaTriP001={workshopMetric === 'COUNT_HEX' ? null : customFunnelData.find(i => i.id === 'P001')?.value ?? null}
          diemNghen={diemNghenDau(topBottlenecks)}
          onMoChiTiet={k => setMoChiTiet(r => ({ nonce: (r?.nonce ?? 0) + 1, k }))}
          metric={overviewMetric}
          setMetric={setOverviewMetric}
          onXuatExcel={handleOpenOverviewExport}
          tonKho={stockOverviewCardValue}
          tonNgay={closestStockDate}
          tonCuoiThangTruoc={latestStockStatsPrevMonth}
          onMoTab={moTab}
          onKeHoachNam={year => setInventoryOpenRequest(r => ({ nonce: (r?.nonce ?? 0) + 1, year, withPlan: true }))}
          onThucHienNam={year => setInventoryOpenRequest(r => ({ nonce: (r?.nonce ?? 0) + 1, year }))}
        />

                     <FactoryRevenueSection
  sectionRef={factoryRevenueRef}
  factoryRevenueChartData={factoryRevenueChartData}
  quarterlyTargets={quarterlyTargets}
  targetRevenue2026={targetRevenue2026}
  factoryRevenueStats={factoryRevenueStats}
  customFunnelData={customFunnelData}
  pivotFunnelData={activeFunnelPivotData}
  workshopMetric={workshopMetric}
  onFunnelItemClick={setActiveFunnelItem}
  // Bấm 1 lần: lọc thẻ Nhóm đơn hàng theo bước (bấm lại bỏ); bấm đúp: mở chi tiết (người dùng 28/11/2026)
  onFunnelItemSelect={item => setBuocPheuId(c => (c === item.id ? null : item.id))}
  funnelSelectedId={buocPheuId}
  // Bảng sản xuất chưa tải (màn đầu dùng số máy chủ) => chưa lọc thẻ theo bước được, chỉ bấm đúp xem chi tiết
  funnelKhongChon={() => productionData.length === 0}
  onFunnelModalClose={() => setActiveFunnelItem(null)}
  onPivotValueClick={handleFunnelPivotValueClick}
  namLabel={revenue2026?.year ? String(revenue2026.year) : selectedRevenueYear}
  chiPheu
  // So sánh ≥ 2 năm ở thẻ Nhóm đơn hàng => phễu co lại, thẻ rộng ra (người dùng 30/11/2026)
  sideRong={soNamSoSanh >= 2}
  sideContent={
    <ProductionDonutPanel
      data={crossFilterBaseData}
      columns={productionColumns}
      coCauSan={san?.coCau ?? null}
      locBuoc={locBuocPheu}
      onSoNamSoSanh={setSoNamSoSanh}
      selection={orderMixSelection}
      onSelectionChange={setOrderMixSelection}
      // Nút Hạng mục / Giá trị dùng chung với phễu bên cạnh
      metric={workshopMetric === 'COUNT_HEX' ? 'count' : 'value'}
      onMetricChange={m => setWorkshopMetric(m === 'count' ? 'COUNT_HEX' : 'SUM_GT_DON_HANG')}
      scopeNote={appliedFilters.tinhTrangIpo.length ? `Tình trạng IPO: ${appliedFilters.tinhTrangIpo.join(', ')}` : 'Tình trạng IPO: tất cả'}
    />
  }
  onActualClick={() =>
    setInventoryOpenRequest(r => ({
      nonce: (r?.nonce ?? 0) + 1,
      year: Number(selectedRevenueYear) || new Date().getFullYear(),
    }))
  }
  // Ô "Kế hoạch năm": cùng biểu đồ nhập kho theo năm, kèm cột kế hoạch năm
  onPlanClick={() =>
    setInventoryOpenRequest(r => ({
      nonce: (r?.nonce ?? 0) + 1,
      year: Number(selectedRevenueYear) || new Date().getFullYear(),
      withPlan: true,
    }))
  }
/>

        {/* --- MOVED SECTION: ORDER OVERVIEW (RENAMED TO BÁO CÁO TỔNG QUAN) --- */}
        {/* ... (Order Overview content unchanged) ... */}
    <DanhSachHexProvider rows={productionData} columnKeys={funnelHexColumnKeys} currentUser={user?.username ?? ''}>
    <OrderOverviewSection
  sectionRef={orderOverviewRef}
  isSidebarCollapsed={isSidebarCollapsed}
  hasAnyData={!!overviewSummary || orderData.length > 0 || tkbvData.length > 0 || pthspData.length > 0}
   filters={effectiveFilters}   // bộ lọc đã áp (hoãn, công trình gồm Khách hàng + Khu vực) — khớp với số liệu đang hiện
  openInventoryRequest={inventoryOpenRequest}
  moChiTietRequest={moChiTiet}
  anDai  // MỚI — filters đã tồn tại sẵn ở Dashboard.tsx (từ useDashboardFilters)
  overviewMetric={overviewMetric}
  setOverviewMetric={setOverviewMetric}
  getContextLabel={getContextLabel}
  overviewDateRangeDisplay={overviewDateRangeDisplay}
  unifiedDateOptions={unifiedDateOptions}
  overviewDateFilters={overviewDateFilters}
  setOverviewDateFilters={setOverviewDateFilters}
  setShowDateWarning={setShowDateWarning}
  handleOpenOverviewExport={handleOpenOverviewExport}
  overviewSummary={overviewSummary}
  latestUnifiedDate={latestUnifiedDate}
  closestStockDate={closestStockDate}
  stockOverviewCardValue={stockOverviewCardValue}
  stockOverviewMa0={stockOverviewMa0}
  latestStockStats={latestStockStats}
  latestStockStatsPrevMonth={latestStockStatsPrevMonth}
  stockByProjectData={stockByProjectData}
  stockScopeCongTrinh={stockScopeCongTrinh}
  groupAnalysisCache={groupAnalysisCache}
  toAnalysisItems={toAnalysisItems}
  loadGroupAnalysis={loadGroupAnalysis}   
  handleOpenOrderExport={handleOpenOrderExport}
  handleOpenGenericExport={handleOpenGenericExport}
  loadStockByProject={loadStockByProject}  
  getGroupAnalysisFilterKey={getGroupAnalysisFilterKey}
  onOpenStockItems={handleOpenStockItems}
/>
    </DanhSachHexProvider>

        {/* --- Các khu phía dưới: 1 khung tab, chỉ vẽ tab đang mở (thay 7 khu xếp dọc) --- */}
        <div ref={productionStatusRef} className="scroll-mt-28 space-y-4">
          <div className="flex gap-1 overflow-x-auto rounded-2xl border border-slate-200 bg-white px-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" role="tablist">
            {TAB_DUOI.map(([t, l]) => (
              <button key={t} type="button" role="tab" aria-selected={tabDuoi === t} onClick={() => setTabDuoi(t)}
                className={`shrink-0 whitespace-nowrap border-b-2 px-4 py-3 text-[0.9375rem] transition ${tabDuoi === t ? 'border-slate-900 font-semibold text-slate-900' : 'border-transparent text-slate-600 hover:text-slate-900'}`}>
                {l}
              </button>
            ))}
          </div>
          <div className="space-y-6" role="tabpanel">
            {tabDuoi === 'sx' && (<>
        <ProductionStatusSection
  sectionRef={null}
  pivotWorkshopRef={pivotWorkshopRef}
  pivotWorkshopData={pivotWorkshopData}
  workshopMetric={workshopMetric}
  setWorkshopMetric={setWorkshopMetric}
  expandedBops={expandedBops}
  setExpandedBops={setExpandedBops}
  handleExportProductionStatus={handleExportProductionStatus}
  onCellClick={o => {
    if (!coBangSanXuat) { showToast('Đang tải chi tiết hạng mục, bấm lại sau ít giây', 'info'); return; }
    setXuongHex({ open: true, ...o });
  }}
/>
            </>)}
            {tabDuoi === 'nghen' && (<>
        <BottleneckSection
          sectionRef={null}
          bottleneckData={bottleneckData}
          topBottlenecks={topBottlenecks}
          bottleneckViewMode={bottleneckViewMode}
          setBottleneckViewMode={setBottleneckViewMode}
          handleExportBottlenecks={handleExportBottlenecks}
          onCellClick={o => {
            if (!coBangSanXuat) { showToast('Đang tải chi tiết hạng mục, bấm lại sau ít giây', 'info'); return; }
            setNghenHex({ open: true, ...o });
          }}
        />
            </>)}
            {tabDuoi === 'kh' && (<>
         <KhsxPlanActualSection
  locCongTrinh={effectiveFilters.congTrinh.length > 0}
  sectionRef={null}
  inventorySectionRef={inventorySectionRef}
  khsxDataLength={khsxData.length}
  inventoryDataLength={inventoryData.length}
  unifiedTimeFilters={unifiedTimeFilters}
  setUnifiedTimeFilters={setUnifiedTimeFilters}
  viewMode={viewMode}
  setViewMode={setViewMode}
  unifiedNamOptions={unifiedNamOptions}
  unifiedThangOptions={unifiedThangOptions}
  unifiedTuanOptions={unifiedTuanOptions}
  unifiedNgayOptions={unifiedNgayOptions}
  totalKhsxAmount={totalKhsxAmount}
  weeklyKhFallback={weeklyKhFallback}
  totalKhDau={totalKhDau}
  completionRate={completionRate}
  totalInventoryAmount={totalInventoryAmount}
  totalInventoryPlanAmount={totalInventoryPlanAmount}
  combinedWorkshopData={combinedWorkshopData}
  combinedProjectData={combinedProjectData}
  weeklyPlanVsActualData={weeklyPlanVsActualData}
  productivityAnalysisData={productivityAnalysisData}
yearlyPlan2026WorkshopChartData={yearlyPlan2026WorkshopChartData}
  selectedRevenueYearLabel={revenue2026?.year ? String(revenue2026.year) : selectedRevenueYear}
/>
            </>)}
          </div>
        </div>

      </div>

        <ProductionExportModal
     isOpen={isProductionExportModalOpen}
     onClose={() => setIsProductionExportModalOpen(false)}
     productionColumns={productionColumns}
     selectedExportColumns={selectedExportColumns}
     setSelectedExportColumns={setSelectedExportColumns}
     filteredProductionData={filteredProductionData}
   />

        <OrderExportScopeModal
     isOpen={isOrderExportScopeModalOpen}
     onClose={() => setIsOrderExportScopeModalOpen(false)}
     orderExportScope={orderExportScope}
     setOrderExportScope={setOrderExportScope}
     filteredOrderData={orderExportRows?.filtered ?? []}
     mtdOrderData={orderExportRows?.mtd ?? []}
     orderData={orderExportRows?.all ?? []}
     latestUnifiedDate={latestUnifiedDate}
     overviewDateFilters={overviewDateFilters}
     onContinue={handleContinueToOrderColumnStep}
   />

   <OrderExportColumnModal
     isOpen={isOrderExportModalOpen}
     onClose={() => setIsOrderExportModalOpen(false)}
     onBack={() => { setIsOrderExportModalOpen(false); setIsOrderExportScopeModalOpen(true); }}
     orderExportScope={orderExportScope}
     effectiveOrderColumns={effectiveOrderColumns}
     selectedOrderExportColumns={selectedOrderExportColumns}
     setSelectedOrderExportColumns={setSelectedOrderExportColumns}
     orderData={orderExportRows?.all ?? []}
     filteredOrderData={orderExportRows?.filtered ?? []}
     mtdOrderData={orderExportRows?.mtd ?? []}
     latestUnifiedDate={latestUnifiedDate}
   />
       <OverviewExportScopeModal
  isOpen={isOverviewExportScopeModalOpen}
  onClose={() => setIsOverviewExportScopeModalOpen(false)}
  overviewExportScope={overviewExportScope}
  setOverviewExportScope={setOverviewExportScope}
  overviewDateFilters={overviewDateFilters}
  latestUnifiedDate={latestUnifiedDate}
  onConfirm={handleOverviewExportConfirm}
  selectedExportMonth={selectedExportMonth}
  setSelectedExportMonth={setSelectedExportMonth}
/>
       <GenericExportScopeModal
     isOpen={isGenericExportScopeModalOpen}
     onClose={() => setIsGenericExportScopeModalOpen(false)}
     genericExportFlow={genericExportFlow}
     genericExportScope={genericExportScope}
     setGenericExportScope={setGenericExportScope}
     getExportFlowConfig={getExportFlowConfig}
     overviewDateFilters={overviewDateFilters}
     latestUnifiedDate={latestUnifiedDate}
     onContinue={handleGenericExportContinue}
     stockDates={stockDates}
     selectedStockDates={selectedStockExportDates}
     setSelectedStockDates={setSelectedStockExportDates}
   />

   <GenericExportColumnModal
     isOpen={isGenericExportColumnModalOpen}
     onClose={() => setIsGenericExportColumnModalOpen(false)}
     onBack={() => { setIsGenericExportColumnModalOpen(false); setIsGenericExportScopeModalOpen(true); }}
     genericExportFlow={genericExportFlow}
     genericExportScope={genericExportScope}
     getExportFlowConfig={getExportFlowConfig}
     genericExportSelectedColumns={genericExportSelectedColumns}
     setGenericExportSelectedColumns={setGenericExportSelectedColumns}
     onConfirmExport={handleGenericExportConfirm}
   />

      {/* Danh sách HEX khi bấm 1 con số trong bảng chi tiết của phễu */}
      <HexDetailModal
        isOpen={funnelHex.open}
        onClose={() => setFunnelHex(prev => ({ ...prev, open: false }))}
        title={funnelHex.column
          ? (funnelHex.stage && funnelHex.stage !== TOTAL_STAGE ? `Còn lại · ${funnelHex.stage}` : FUNNEL_HEX_COLUMN_LABELS[funnelHex.column])
          : ''}
        projectName={funnelHex.projectName}
        rows={funnelHexRows}
        columnKeys={funnelHexColumnKeys}
        currentUser={user?.username ?? ''}
      />

      {/* Danh sách hạng mục khi bấm 1 số trong bảng Điểm nghẽn */}
      <HexDetailModal
        isOpen={nghenHex.open}
        onClose={() => setNghenHex(prev => ({ ...prev, open: false }))}
        title={nghenHexTitle}
        projectName={null}
        rows={nghenHexRows}
        columnKeys={funnelHexColumnKeys}
        currentUser={user?.username ?? ''}
      />

      {/* Danh sách hạng mục khi bấm 1 số trong bảng Tình trạng × Xưởng */}
      <HexDetailModal
        isOpen={xuongHex.open}
        onClose={() => setXuongHex(prev => ({ ...prev, open: false }))}
        title={xuongHexTitle}
        projectName={null}
        rows={xuongHexRows}
        columnKeys={funnelHexColumnKeys}
        currentUser={user?.username ?? ''}
      />

      {/* Danh sách mã tồn kho khi bấm số của bước "P022. TỒN KHO" */}
      <StockItemsModal
        open={stockItems.open}
        onClose={() => setStockItems(s => ({ ...s, open: false }))}
        date={closestStockDate ?? null}
        projectName={stockItems.projectName}
        congTrinh={stockScopeCongTrinh}
        xuong={appliedFilters.xuong}
      />
    </div>
  );
};

export default Dashboard;
