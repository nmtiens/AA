import { useMocBang } from './hooks/useMocBang';
import { NHOM_BAO, RANH_SAU_MS, TEN_NHOM, gioVN, nenHoi, nhanMoc, theoDoiMocBang } from './services/mocDuLieu';
import { useMayTinhBang } from './services/mayTinhBang';
// src/App.tsx
import React, { useState, useEffect, useRef, useMemo, useCallback, Suspense } from 'react';
import DesktopModeHint from './components/shared/DesktopModeHint';
import { HashRouter, Routes, Route, Link, useLocation, Navigate, Outlet, useOutletContext } from 'react-router-dom';
import { LayoutDashboard, Table, Menu, RefreshCw, X, Box, Package, LogOut, Shield, BarChart3, Key, Loader, Check, AlertTriangle, Calendar, ShoppingCart, Import, FileText, ClipboardList, TrendingUp, CalendarRange, Upload, Clock, ChevronDown, Settings, Columns, Smartphone, Search, Factory, Hammer, Database, CalendarClock, FolderOpen } from 'lucide-react';
import { dangKyNapBang } from './services/napBang';
import { getCachedData, getCachedVersion, saveToCache, fetchAllDataFromServer, fetchPlanMet, fetchProjectAliases, getCacheGeneration, fetchTongQuanCongTrinhDu, coBangSanXuatLuu, luuKhiRanh, API_BASE_URL, type NguonBanGhiCongTrinh } from './services/dataService';
import { boNho, baoMocDoi, ngayVN as ngayVNNho } from './services/nhoApi';
import { taiFileCongTrinh, ngheFileCongTrinh, fileCongTrinhDaCo, fileCongTrinhCu, coSoFile, ghepDongFile, type DuLieuFileCongTrinh } from './services/congTrinhFile';
import { findColumnKey } from './components/Dashboard/utils/columnKeyResolver';
import { giaiNenBanGhi, type Rec as CongTrinhRec } from './components/Construction/core/banGhiCongTrinh';
import { DataRow, ColumnDefinition, PRODUCTION_DEFAULT_VIEW_COLUMNS, TARGET_COLUMN_NAMES, APP_VIEWS } from './types';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider, useToast } from './context/ToastContext';
import { userService } from './services/userService';
import { useColumnKeys } from './components/Dashboard/hooks/useColumnKeys';
import { resetFilterLists } from './components/Dashboard/components/Dashboards/TrendFilterContext';
import { canonicalizeProjectNames, canonicalizePersonNames, setPlanMet, setServerProjectAliases } from './utils/productionMetrics';
import { loadWorkshopGroups, canonicalizeWorkshops } from './utils/workshopGroups';
// Prefetch + gate cho mapping "view -> danh sách công trình"
import { loadViewMapping, isViewMappingLoaded } from './components/Construction/utils/viewDataConfig';
// Prefetch cho cấu hình "bảng -> danh sách cột được phép / mặc định hiện"
import { loadTableColumnConfig, applyTableColumnConfig } from './components/Construction/utils/tableColumnConfig';
import './index.css';
import { InstallMobileAppModal } from './components/Dashboard/components/modals/InstallMobileAppModal';
import { disablePush } from './services/vuongMacMobileApi';
import { DataUpdateLogModal } from './components/Dashboard/components/modals/DataUpdateLogModal';
import { layDuLieuDen, homNayVN, type DuLieuDen } from './services/duLieuDen';
import { xuongSetupApi } from './services/xuongSetupApi';
import { phuViTriMra, nhanTheoMa, type BanDoMra } from './components/Dashboard/core/viTriMra';
import { ModalShell } from './components/shared/ModalShell';
import { lazyPage } from './utils/chunkReload';
// Áp dụng Lazy Loading: Tách các component ra khỏi bundle ban đầu
const ChartOverview = lazyPage(() => import('./components/Charts/ChartOverview'));
// 7. Tồn kho vật tư (bảng ton_kho_vt): trang riêng 6 biểu đồ theo nhóm KVT, số liệu qua /api/ton-kho-vt/*
const TonKhoVatTu = lazyPage(() => import('./components/Charts/TonKhoVatTu'));
// Danh mục vật tư (bảng ban_vt_*): tra cứu toàn bộ hàng tồn kho vật tư (quản trị nội bộ), số liệu qua /api/ban-vat-tu/*
const BanVatTu = lazyPage(() => import('./components/BanVatTu/BanVatTu'));
// Đặt – Mua vật tư theo nhóm SAP (bảng vat_tu tổng hợp ở máy chủ, /api/vat-tu/dat-mua/*) — module Vật tư đợt 1
const DatMua = lazyPage(() => import('./components/VatTu/DatMua'));
// Xuất tiêu hao vật tư (bảng xuat_tieu_hao_vt, /api/vat-tu/tieu-hao/*) — module Vật tư đợt 4, quyền 'vt_tieu_hao'
const TieuHao = lazyPage(() => import('./components/VatTu/TieuHao'));
// Đối chiếu nhập kho SAP với app (bảng nhap_kho_sap, /api/nhap-kho-sap/*), quyền 'inventory'
const DoiChieuNhapKho = lazyPage(() => import('./components/NhapKhoSap/DoiChieuNhapKho'));
// Hồ sơ công trình (1 công trình theo cây mục — bản thử 20/11/2026), số lấy qua API
const HoSoCongTrinh = lazyPage(() => import('./components/Construction/HoSoCongTrinh'));
const HoiDapPopup = React.lazy(() => import('./components/HoiDap/HoiDapPopup'));
const loadDashboardPage = () => import('./components/Dashboard');
const Dashboard = lazyPage(loadDashboardPage);
const DataGrid = lazyPage(() => import('./components/DataGrid'));
const Login = lazyPage(() => import('./components/Login'));
const UserManagement = lazyPage(() => import('./components/UserManagement'));
const ConstructionSetup = lazyPage(() => import('./components/Construction/ConstructionSetup'));
const NhapBot = lazyPage(() => import('./components/Construction/NhapBot'));
const loadConstructionPage = () => import('./components/Construction/ConstructionOverview');
const ConstructionOverview = lazyPage(loadConstructionPage);
const TableColumnSetup = lazyPage(() => import('./components/Construction/TableColumnSetup'));
const WorkshopGroupSetup = lazyPage(() => import('./components/Construction/WorkshopGroupSetup'));
import type { SetupTab } from './components/Setup/DataSetupPage';
import { LogoAANgang } from './components/LogoAA';
import { CanhBaoFileLoi } from './components/shared/CanhBaoFileLoi';
import { datOCay } from './components/shared/oCaySidebar';
const DataSetupPage = lazyPage(() => import('./components/Setup/DataSetupPage'));
// Thẻ Xưởng trong Setup (mục Xưởng: triển khai, tổ, công đoạn, lịch ca, cần xem) — tải riêng khi mở thẻ
const XuongSetup = React.lazy(() => import('./components/Xuong/XuongSetup'));
// App Xưởng riêng (/xuong; đường cũ /m/xuong của bản đã cài vẫn mở được) — tải riêng
const XuongShell = lazyPage(() => import('./components/Mobile/xuong/XuongShell'));
// Trạm quét chung của tổ (/xuong/tram — docs/designs/xuong-tram-quet.md): token trạm riêng, không vào app tổ trưởng
const TramQuet = lazyPage(() => import('./components/Mobile/xuong/TramQuet'));
// Bản mobile (PWA) chạy tại /m/ — file này phải có `export default`
const MobileApp = lazyPage(() => import('./components/Mobile/VuongMacMobile'));
// Tra cứu hex: dùng chung component với bản mobile (đã có bố cục riêng cho desktop)
const HexLookup = lazyPage(() => import('./components/Mobile/HexLookup'));
// Màn quản lý vướng mắc sản xuất (desktop) — dùng chung sheet chi tiết với app điện thoại
const VuongMacManager = lazyPage(() => import('./components/VuongMac/VuongMacManager'));

// Vòng chờ trong vùng nội dung (giữ menu); label = đang làm bước nào (đọc dữ liệu đã lưu / tính số liệu...)
const ContentLoader: React.FC<{ label?: string }> = ({ label }) => (
  <div className="h-full flex flex-col items-center justify-center gap-3">
    <div className="w-7 h-7 border-[3px] border-slate-200 border-t-wood-600 rounded-full animate-spin"></div>
    {label && <p className="text-sm text-slate-500">{label}</p>}
  </div>
);

// Loading hiển thị trong lúc tải file JS của component
const FullScreenLoader = () => (
  <div className="h-screen flex items-center justify-center bg-wood-50">
    <div className="w-7 h-7 border-[3px] border-slate-200 border-t-wood-600 rounded-full animate-spin"></div>
  </div>
);

// ============================================================
// MỤC CON CỦA CÁC NHÓM MENU (permId = id quyền trong user.permissions)
// Phải khớp với PERMISSION_GROUPS trong types.ts
// ============================================================
const CHART_SUB_ITEMS: { key: string; label: string; path: string; permId: string }[] = [
  { key: 'order', label: '1. Đơn hàng mới (P001)', path: '/charts/order', permId: 'chart_order' },
  { key: 'tkbv', label: '2. Triển khai BV (P002)', path: '/charts/tkbv', permId: 'chart_tkbv' },
  { key: 'pthsp', label: '3. Đã tính phiếu (P012)', path: '/charts/pthsp', permId: 'chart_pthsp' },
  { key: 'inventory', label: '4. Nhập kho (P022)', path: '/charts/inventory', permId: 'chart_inventory' },
  { key: 'export', label: '5. Xuất kho (P025)', path: '/charts/export', permId: 'chart_export' },
  { key: 'stock', label: '6. Tồn kho', path: '/charts/stock', permId: 'chart_stock' },
  { key: 'stock_vt', label: '7. Tồn kho vật tư', path: '/charts/ton-kho-vat-tu', permId: 'chart_stock_vt' },
];

// Nhóm menu "Vật tư": mọi trang liên quan đến vật tư (không lặp ở Biểu đồ / Dữ liệu)
const VAT_TU_CHART_KEYS = ['stock_vt'];
const VAT_TU_VIEW_IDS = ['materials'];
const VAT_TU_PATHS = ['/ban-vat-tu', '/vat-tu/dat-mua', '/vat-tu/tieu-hao', '/charts/ton-kho-vat-tu', '/materials'];

const CONSTRUCTION_PATH = '/cong-trinh/tong-quan';
/** Đối chiếu nhập kho SAP: mục con ngay sau "Nhập kho" trong nhóm Dữ liệu, cùng quyền 'inventory' */
const DOI_CHIEU_NK_PATH = '/doi-chieu-nhap-kho';
// Lúc mở app chờ tối đa bấy nhiêu cho setup gộp xưởng / KH đã đạt / bảng tên công trình trước khi áp dữ liệu
const META_WAIT_MS = 1500;

// Bảng dữ liệu (tải đủ dòng về trình duyệt) mà từng trang cần — trang không có trong danh sách lấy số qua API
// (Tra cứu HEX, Vướng mắc, Biểu đồ, Quản trị user) nên không phải chờ đọc / tải ~440 nghìn dòng. Trang lạ /
// Tổng quan / Setup dữ liệu cần đủ 12 bảng. Bảng đã nạp thì giữ, chuyển trang chỉ nạp thêm bảng còn thiếu.
const ALL_TABLE_ENDPOINTS = ['production', 'material', 'khsx', 'order', 'inventory', 'tkbv', 'pthsp', 'analysis', 'yearly-plan', 'export', 'stock', 'attendance'];
const tablesForPath = (path: string): string[] => {
  const one: Record<string, string> = {
    '/list': 'production', '/yearly-plan': 'yearly-plan', '/orders': 'order', '/inventory': 'inventory', '/export': 'export',
    '/stock': 'stock', '/attendance': 'attendance', '/khsx': 'khsx', '/analysis': 'analysis', '/tkbv': 'tkbv', '/pthsp': 'pthsp',
    '/materials': 'material',
  };
  if (one[path]) return [one[path]];
  // Tổng quan công trình: không chặn — bản ghi gọn do máy chủ dựng sẵn (/api/tong-quan/cong-trinh, cùng code giao diện)
  // nên trang hiện + lọc được ngay; bảng sản xuất (danh sách HEX, cửa sổ công trình) và nhập kho (nhịp nhập kho) tải ngầm
  if (path === '/cong-trinh/tong-quan' || path === '/cong-trinh/ho-so') return [];
  // Tổng quan: không chặn màn hình — số màn đầu do máy chủ tính sẵn (/api/tong-quan/san-xuat, cùng code giao diện;
  // doanh thu, 6 thẻ báo cáo, tồn kho, KHSX tháng vốn đã từ máy chủ). Mọi bảng tải ngầm (tablesNenForPath), có bảng
  // sản xuất thì trang tự tính như cũ (lọc tức thì, danh sách hạng mục, xuất Excel).
  if (path === '/') return [];
  if (path === '/tra-cuu-hex' || path === '/vuong-mac' || path === '/users' || path === '/ban-vat-tu' || path.startsWith('/charts/')) return [];
  if (path === DOI_CHIEU_NK_PATH) return []; // số liệu qua /api/nhap-kho-sap/*
  // Module Vật tư (/vat-tu/*): số liệu tổng hợp ở máy chủ, không tải bảng vat_tu ~30 nghìn dòng
  if (path.startsWith('/vat-tu/')) return [];
  // Setup dữ liệu: theo thẻ đang mở (trangKey) — Xưởng / Gộp xưởng chỉ gọi API; Nhóm công trình cần bảng sản xuất;
  // Cột dữ liệu (và thẻ mặc định chưa rõ) cần cột của đủ 12 bảng
  if (path === '/mra' || path === '/nhap-bot' || path === '/setup?tab=xuong' || path === '/setup?tab=gop-xuong') return [];
  if (path === '/setup?tab=nhom-cong-trinh') return ['production'];
  return ALL_TABLE_ENDPOINTS;
};
// Khoá trang để chọn bảng cần nạp: đường dẫn, riêng Setup dữ liệu kèm thẻ đang mở (?tab=)
const trangKey = (pathname: string, search: string): string =>
  pathname === '/setup' ? `/setup?tab=${new URLSearchParams(search).get('tab') ?? ''}` : pathname;
// Bảng trang cần nhưng không chặn màn đầu: tải ngầm sau khi bảng chính đã hiện (máy mới / người mới đỡ chờ ~60%).
// Tổng quan: order, tkbv, pthsp, khsx, export, stock không tải sẵn — danh sách ngày, năm-tháng-tuần lấy từ
// /api/overview/tuy-chon-thoi-gian, bảng tải khi mở hộp xuất file (services/napBang). tkbv cũng vậy: khối Báo cáo tổng
// quan hiện theo số máy chủ (overviewSummary).
const tablesNenForPath = (path: string): string[] =>
  path === '/' ? ['production', 'material', 'inventory', 'analysis', 'attendance']
    : path === CONSTRUCTION_PATH ? ['production', 'inventory'] : [];
// File JS (lazy) của trang nặng: tải song song lúc đọc dữ liệu, không đợi dữ liệu xong mới tải
const preloadPageChunk = (path: string) => {
  // Lỗi tải trước (mất mạng / vừa deploy bản mới) bỏ qua: lúc mở trang lazyPage() tự tải lại và báo lỗi nếu có
  if (path === '/') loadDashboardPage().catch(() => {});
  else if (path === CONSTRUCTION_PATH) loadConstructionPage().catch(() => {});
};
const App: React.FC = () => {
  // Vào qua /m hoặc /m/... -> chạy giao diện mobile (PWA), ngược lại chạy app desktop
  const isTramEntry = /^\/xuong\/tram(\/|$)/.test(window.location.pathname);
  const isXuongEntry = /^\/(m\/)?xuong(\/|$)/.test(window.location.pathname);
  const isMobileEntry = window.location.pathname.startsWith('/m');
  // Lưu ý: view-project-mapping + table-column-config giờ được tải trong MainLayout
  // (chỉ chạy sau khi đã đăng nhập), vì backend bắt buộc token cho mọi /api/*.
  // Tải ở đây khi chưa đăng nhập sẽ bị 401 và cache lại cấu hình rỗng.

  return (
    <ToastProvider>
      <AuthProvider>
        {/* Suspense bao bọc để hiển thị Loader trong lúc tải Lazy Component */}
        <Suspense fallback={<FullScreenLoader />}>
          {isTramEntry ? (
            <div className="fixed inset-0 overflow-y-auto"><TramQuet /></div>
          ) : isXuongEntry ? (
            <XuongShell />
          ) : isMobileEntry ? (
            <MobileApp />
          ) : (
            <>
            {/* Điện thoại mở ở chế độ "Trang web cho máy tính" => nhắc cách sửa */}
            <DesktopModeHint />
            <HashRouter>
              <Routes>
                <Route path="/login" element={<Login />} />
                <Route element={<MainLayout />}>
                  {/* --- Tổng quan --- */}
                  <Route path="/" element={<RequirePermission viewId="dashboard"><DashboardWrapper /></RequirePermission>} />
                  <Route path="/tra-cuu-hex" element={<RequirePermission viewId="hex_lookup"><HexLookupWrapper /></RequirePermission>} />
                  <Route path="/vuong-mac" element={<RequirePermission viewId="vuong_mac"><VuongMacManager /></RequirePermission>} />
                  <Route path="/ban-vat-tu" element={<RequirePermission viewId="ban_vat_tu"><BanVatTu /></RequirePermission>} />
                  <Route path="/vat-tu/dat-mua" element={<RequirePermission viewId="materials"><DatMua /></RequirePermission>} />
                  <Route path="/vat-tu/tieu-hao" element={<RequirePermission viewId="vt_tieu_hao"><TieuHao /></RequirePermission>} />

                  {/* --- Nhóm Dữ liệu --- */}
                  <Route path="/list" element={<RequirePermission viewId="production"><DataGridWrapper type="production" /></RequirePermission>} />
                  <Route path="/yearly-plan" element={<RequirePermission viewId="yearly_plan_data"><YearlyPlanDataWrapper /></RequirePermission>} />
                  <Route path="/orders" element={<RequirePermission viewId="orders"><OrderDataWrapper /></RequirePermission>} />
                  <Route path="/inventory" element={<RequirePermission viewId="inventory"><InventoryDataWrapper /></RequirePermission>} />
                  <Route path={DOI_CHIEU_NK_PATH} element={<RequirePermission viewId="inventory"><DoiChieuNhapKho /></RequirePermission>} />
                  <Route path="/export" element={<RequirePermission viewId="export"><ExportDataWrapper /></RequirePermission>} />
                  <Route path="/stock" element={<RequirePermission viewId="stock"><StockDataWrapper /></RequirePermission>} />
                  <Route path="/attendance" element={<RequirePermission viewId="attendance"><AttendanceDataWrapper /></RequirePermission>} />
                  <Route path="/khsx" element={<RequirePermission viewId="khsx"><DataGridWrapper type="khsx" /></RequirePermission>} />
                  <Route path="/analysis" element={<RequirePermission viewId="analysis"><AnalysisDataWrapper /></RequirePermission>} />
                  <Route path="/tkbv" element={<RequirePermission viewId="tkbv"><TkbvDataWrapper /></RequirePermission>} />
                  <Route path="/pthsp" element={<RequirePermission viewId="pthsp"><PthspDataWrapper /></RequirePermission>} />
                  <Route path="/materials" element={<RequirePermission viewId="materials"><DataGridWrapper type="material" /></RequirePermission>} />

                  {/* --- Nhóm Công trình --- */}
                  <Route path="/cong-trinh/tong-quan" element={<RequirePermission viewId="construction_overview"><ConstructionOverviewWrapper /></RequirePermission>} />
                  {/* Luồng đỏ / Căn mẫu không còn là trang riêng: chọn nhóm ngay trong Tổng quan công trình (link cũ chuyển về đó) */}
                  <Route path="/cong-trinh/ho-so" element={<RequirePermission viewId="construction_overview"><HoSoCongTrinh /></RequirePermission>} />
                  <Route path="/cong-trinh/luong-do" element={<Navigate to="/cong-trinh/tong-quan" replace />} />
                  <Route path="/cong-trinh/can-mau" element={<Navigate to="/cong-trinh/tong-quan" replace />} />
                  {/* Setup dữ liệu: 1 trang chung, chọn mục bằng thẻ (?tab=). Đường dẫn cũ của 3 trang setup chuyển về đúng thẻ */}
                  <Route path="/setup" element={<DataSetupWrapper />} />
                  <Route path="/mra" element={<MraWrapper />} />
                  {/* Nhập BOT: mọi tài khoản vào được; trang chỉ hiện công đoạn bộ phận được giao (máy chủ kiểm quyền từng ô) */}
                  <Route path="/nhap-bot" element={<NhapBot />} />
                  <Route path="/cong-trinh/setup" element={<Navigate to="/setup?tab=nhom-cong-trinh" replace />} />

                  {/* --- Nhóm Quản trị (Biểu đồ): mỗi biểu đồ 1 quyền riêng --- */}
                  {CHART_SUB_ITEMS.map(item => (
                    <Route
                      key={item.key}
                      path={item.path}
                      element={
                        <RequirePermission viewId={item.permId}>
                          {/* 7. Tồn kho vật tư: trang riêng (không dùng khung 5 biểu đồ của ChartOverview) */}
                          {item.key === 'stock_vt'
                            ? <TonKhoVatTu />
                            : <ChartOverviewWrapper source={item.key as any} title={item.label} />}
                        </RequirePermission>
                      }
                    />
                  ))}

                  {/* --- Hệ thống --- */}
                  <Route path="/users" element={<RequirePermission viewId="users"><UserManagement /></RequirePermission>} />
                  <Route path="/setup/cot-du-lieu" element={<Navigate to="/setup?tab=cot-du-lieu" replace />} />
                  <Route path="/setup/gop-xuong" element={<Navigate to="/setup?tab=gop-xuong" replace />} />
                </Route>
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </HashRouter>
            </>
          )}
        </Suspense>
      </AuthProvider>
    </ToastProvider>
  );
};

const RequirePermission: React.FC<{ children: React.ReactElement, viewId: string }> = ({ children, viewId }) => {
  const { user, isLoading, hasPermission } = useAuth();
  if (isLoading) return <FullScreenLoader />;
  if (!user) return <Navigate to="/login" replace />;
  if (!hasPermission(viewId)) {
    return (
      <div className="h-full flex flex-col items-center justify-center text-slate-500">
        <Shield className="w-12 h-12 text-slate-300 mb-4" strokeWidth={1.5} />
        <h2 className="text-base font-semibold text-slate-700">Truy cập bị từ chối</h2>
        <p className="text-sm text-slate-400 mt-1">Bạn chưa được cấp quyền xem mục này.</p>
      </div>
    );
  }
  return children;
};

// ------------------------------------------------------------
// Wrapper components
// ------------------------------------------------------------
const DashboardWrapper = () => { const context = useOutletContext<MainLayoutContext>(); return <Dashboard {...context} />; };

// HexLookup vốn viết cho mobile (root dùng min-h-screen) nên cần khung cuộn riêng
// khi đặt vào vùng main của desktop (main đang overflow-hidden).
const HexLookupWrapper = () => (
  <div className="h-full overflow-y-auto">
    <HexLookup />
  </div>
);

// Gate cho tới khi view-project-mapping đã load xong (dùng chung cho 2 trang Công trình)
const useViewMappingReady = () => {
  const [mappingReady, setMappingReady] = useState(isViewMappingLoaded());

  useEffect(() => {
    if (mappingReady) return;
    let cancelled = false;
    loadViewMapping().then(() => {
      if (!cancelled) setMappingReady(true);
    });
    return () => { cancelled = true; };
  }, [mappingReady]);

  return mappingReady;
};

// Trang biểu đồ: nút xem chi tiết mở danh sách hạng mục (HexDetailModal) từ bảng sản xuất — như Báo cáo tổng quan
const ChartOverviewWrapper = ({ source, title }: { source: 'order' | 'tkbv' | 'pthsp' | 'inventory' | 'export' | 'stock'; title: string }) => {
  const context = useOutletContext<MainLayoutContext>();
  const { user } = useAuth();
  return <ChartOverview source={source} title={title} productionData={context.productionData}
    productionColumns={context.productionColumns} currentUser={user?.username ?? ''} />;
};

const ConstructionOverviewWrapper = () => {
  const context = useOutletContext<MainLayoutContext>();
  const { user } = useAuth();
  const mappingReady = useViewMappingReady();
  // Chưa có bảng sản xuất (máy mới / người mới): lấy bản ghi gọn máy chủ dựng sẵn — trang hiện ngay, bảng tải ngầm
  const coBang = context.productionData.length > 0;
  // Bản ghi dựng sẵn đã ghép số theo file công trình (máy chủ dùng chung ghepFileCongTrinh) => hiện ngay đúng số file,
  // bảng tải xong trình duyệt ghép lại ra cùng số (không nhảy số)
  const [banGhiSan, setBanGhiSan] = useState<CongTrinhRec[] | null>(null);
  const [nguonSan, setNguonSan] = useState<NguonBanGhiCongTrinh | null>(null);
  const mocFile = useMocBang(['bot', 'production']);
  const mocSan = useRef(0);
  useEffect(() => {
    if (coBang || (banGhiSan && mocSan.current === mocFile)) return;
    mocSan.current = mocFile;
    let on = true;
    const tai = () => fetchTongQuanCongTrinhDu().then(z => {
      if (!on || !z) return;
      const homNay = new Date(); homNay.setHours(0, 0, 0, 0);
      setBanGhiSan(giaiNenBanGhi(z.banGhi, homNay.getTime()));
      setNguonSan(z.nguon);
    });
    // Máy đã lưu bảng sản xuất: đang đọc, thường xong trong 1 giây => chỉ lấy bản dựng sẵn khi đọc lâu
    const hen = coBangSanXuatLuu() ? setTimeout(tai, 2000) : (void tai(), undefined);
    return () => { on = false; clearTimeout(hen); };
  }, [coBang, mocFile]); // eslint-disable-line react-hooks/exhaustive-deps
  // Số theo FILE CÔNG TRÌNH (services/congTrinhFile.ts): HEX của file + ô file khác dữ liệu app, ghép vào dòng app cùng HEX.
  // Chưa tạo bảng / tool chưa nạp / lỗi => dùng dữ liệu app như cũ (ghi rõ trên trang).
  const [file, setFile] = useState<DuLieuFileCongTrinh | null>(() => fileCongTrinhDaCo());
  const [fileLoi, setFileLoi] = useState(false);
  // Lấy lại khi bảng sản xuất trong máy đổi (tải xong / có bản mới): máy chủ so ô file với bảng sản xuất MỚI NHẤT, nên số
  // file cũ hơn bảng trong máy thì ghép lệch — số file quá 1 phút thì lấy lại (máy chủ có nhớ, nhẹ)
  useEffect(() => {
    if (!fileCongTrinhCu()) return;
    let on = true;
    taiFileCongTrinh().then(d => { if (on) { setFile(d); setFileLoi(false); } }).catch(() => { if (on && !fileCongTrinhDaCo()) setFileLoi(true); }); // đã có số thì giữ
    return () => { on = false; };
  }, [context.productionData, mocFile]);
  useEffect(() => ngheFileCongTrinh(setFile), []);
  const theoFile = coSoFile(file);
  const dataFile = useMemo(
    () => (theoFile && coBang && file ? ghepDongFile(context.productionData, context.productionColumns,
      findColumnKey(context.productionColumns, TARGET_COLUMN_NAMES.HEX) || 'hex', file) : null),
    [theoFile, coBang, file, context.productionData, context.productionColumns]);
  if (!mappingReady) return <FullScreenLoader />;
  // Có bảng sản xuất: chờ số file (thường đã nhớ / ~1–3 giây) rồi ghép ở máy.
  // Chưa có bảng: dùng bản ghi dựng sẵn (máy chủ đã ghép số file) — không phải chờ bảng ~70 giây.
  if (coBang && !file && !fileLoi) return <FullScreenLoader />;
  const fmtGio = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' }) : '');
  const nguon = coBang
    ? (theoFile ? { theoFile: true, capNhat: file.capNhat, soFile: file.soFile } : { theoFile: false })
    : nguonSan;
  const nguonSo = !nguon ? null : nguon.theoFile
    ? <span title={`Theo ${nguon.soFile ?? ''} file công trình (05_PRODUCTION STATUS, như sheet TỔNG HỢP của MASTER_PROJECT_COORDINATION) — cột file không có lấy từ dữ liệu app theo HEX`}>
        Số theo file công trình{nguon.capNhat ? ` · cập nhật ${fmtGio(nguon.capNhat)}` : ''}</span>
    : <span className="font-semibold text-amber-700" title="Chưa có bảng cong_trinh_hang_muc hoặc tool chưa nạp file công trình">Chưa có số theo file công trình — đang hiện số của app</span>;
  // Chờ danh sách công trình của nhóm Luồng đỏ / Căn mẫu (Công trình → Setup) để lọc theo nhóm
  // Nhãn góc dưới, không chiếm chỗ: chỉ hiện khi đang xem số của lần nạp file trước
  const nhan = !coBang ? null : file?.dangCapNhat ? 'Đang cập nhật số mới…' : file?.capNhatLoi ? 'Chưa lấy được số mới nhất' : null;
  return <>
    <ConstructionOverview data={dataFile ?? context.productionData} columns={context.productionColumns} currentUser={user?.username ?? ''}
      inventory={context.inventoryData} banGhiSan={coBang ? null : banGhiSan} nguonSo={nguonSo} />
    {nhan && <div role="status" className="pointer-events-none fixed bottom-8 right-24 z-40 rounded-full border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 shadow-sm">
      {nhan}{file?.capNhat ? ` (đang xem số ${fmtGio(file.capNhat)})` : ''}</div>}
  </>;
};

const ConstructionSetupWrapper = () => {
  const context = useOutletContext<MainLayoutContext>();

  const { congTrinhKey } = useColumnKeys({
    productionColumns: context.productionColumns,
    materialColumns: context.materialColumns,
    khsxColumns: context.khsxColumns,
    inventoryColumns: context.inventoryColumns,
    exportColumns: context.exportColumns,
    stockColumns: context.stockColumns,
    orderColumns: context.orderColumns,
    tkbvColumns: context.tkbvColumns,
    pthspColumns: context.pthspColumns,
    analysisColumns: context.analysisColumns,
    attendanceColumns: context.attendanceColumns,
  });

  return (
    <ConstructionSetup
      productionData={context.productionData}
      congTrinhKey={congTrinhKey}
      embedded
    />
  );
};

// Setup cột dữ liệu cho toàn bộ các bảng — lấy danh sách cột hiện có của mỗi
// bảng từ context (đã tải sẵn) để đưa vào màn hình chọn cột.
const TableColumnSetupWrapper = () => {
  const context = useOutletContext<MainLayoutContext>();
  const columnsByTable: Record<string, ColumnDefinition[]> = {
    production: context.productionColumns,
    order: context.orderColumns,
    inventory: context.inventoryColumns,
    export: context.exportColumns,
    stock: context.stockColumns,
    attendance: context.attendanceColumns,
    khsx: context.khsxColumns,
    analysis: context.analysisColumns,
    tkbv: context.tkbvColumns,
    pthsp: context.pthspColumns,
    material: context.materialColumns,
    yearlyPlan: context.yearlyPlanColumns,
  };
  return <TableColumnSetup columnsByTable={columnsByTable} embedded />;
};

// Trang chung Setup dữ liệu: mỗi thẻ hiện theo đúng quyền của trang setup cũ tương ứng
//   Nhóm công trình (Luồng đỏ / Căn mẫu): quyền construction_setup · Cột dữ liệu: table_column_setup ·
//   Gộp xưởng: chỉ ADMIN (lưu xong báo MainLayout gộp lại dữ liệu đã tải + tải lại trang). Mục Xưởng => trang MRA (/mra)
const DataSetupWrapper = () => {
  const { user, isLoading, hasPermission } = useAuth();
  const loc = useLocation();
  if (isLoading) return <FullScreenLoader />;
  if (!user) return <Navigate to="/login" replace />;
  // Thẻ "Xưởng" đã thành trang MRA riêng — giữ link cũ (thông báo, dấu trang) chạy được
  if (new URLSearchParams(loc.search).get('tab') === 'xuong') return <Navigate to="/mra" replace />;
  const tabs: SetupTab[] = [];
  if (hasPermission('construction_setup')) tabs.push({
    id: 'nhom-cong-trinh', label: 'Nhóm công trình', desc: 'Công trình thuộc nhóm Luồng đỏ / Căn mẫu',
    icon: <Box size={16} />, render: () => <ConstructionSetupWrapper />,
  });
  if (hasPermission('table_column_setup')) tabs.push({
    id: 'cot-du-lieu', label: 'Cột dữ liệu', desc: 'Cột được hiện & thứ tự cột từng bảng',
    icon: <Columns size={16} />, render: () => <TableColumnSetupWrapper />,
  });
  if (user.role === 'ADMIN') tabs.push({
    id: 'gop-xuong', label: 'Gộp xưởng', desc: 'Gộp mã xưởng nhỏ vào 1 xưởng (chỉ Admin)',
    icon: <Factory size={16} />,
    render: () => <WorkshopGroupSetup embedded onSaved={() => window.dispatchEvent(new Event('workshop-groups-changed'))} />,
  });
  return <DataSetupPage tabs={tabs} />;
};

// MRA: triển khai hạng mục, tổ, công đoạn, lịch ca (trước là thẻ "Xưởng" trong Setup dữ liệu) — ADMIN hoặc xuong_quan_ly
const MraWrapper = () => {
  const { user, isLoading, hasPermission } = useAuth();
  if (isLoading) return <FullScreenLoader />;
  if (!user) return <Navigate to="/login" replace />;
  if (user.role !== 'ADMIN' && !hasPermission('xuong_quan_ly')) return <Navigate to="/" replace />;
  return (
    <div className="flex h-full flex-col overflow-hidden bg-wood-50">
      <div className="shrink-0 border-b border-slate-200 bg-white px-6 py-4">
        <h1 className="text-lg font-bold text-slate-800">MRA</h1>
        <p className="text-xs text-slate-500">Triển khai hạng mục, tổ, công đoạn, lịch ca</p>
      </div>
      <div className="min-h-0 flex-1">
        <Suspense fallback={<div className="flex h-full items-center justify-center text-slate-400"><RefreshCw size={18} className="animate-spin" /></div>}>
          <XuongSetup />
        </Suspense>
      </div>
    </div>
  );
};

// Lọc cột chọn nhiều như các bảng khác (cột không có trong dữ liệu thì DataGrid tự bỏ qua)
const YearlyPlanDataWrapper = () => {
  const context = useOutletContext<MainLayoutContext>();
  const { columns, defaultVisibleColumns } = applyTableColumnConfig(context.yearlyPlanColumns, 'yearlyPlan');
  const primarySearchCol = columns.length > 0 ? { header: columns[0].key, label: 'Tìm kiếm' } : { header: 'ID', label: 'Tìm kiếm' };
  return <DataGrid data={context.yearlyPlanData} columns={columns} defaultVisibleColumns={defaultVisibleColumns} primarySearchColumn={primarySearchCol} filterHeaders={[TARGET_COLUMN_NAMES.CONG_TRINH, TARGET_COLUMN_NAMES.XUONG]} exportFileNamePrefix="du_lieu_ke_hoach_nam" enableAggregation={true} />;
};

const OrderDataWrapper = () => {
  const context = useOutletContext<MainLayoutContext>();
  const { columns, defaultVisibleColumns } = applyTableColumnConfig(context.orderColumns, 'order');
  return <DataGrid data={context.orderData} columns={columns} defaultVisibleColumns={defaultVisibleColumns} primarySearchColumn={{ header: TARGET_COLUMN_NAMES.HEX, label: 'Tìm kiếm (HEX/Mã)' }} filterHeaders={[TARGET_COLUMN_NAMES.CONG_TRINH, TARGET_COLUMN_NAMES.TINH_TRANG]} exportFileNamePrefix="du_lieu_don_hang_tong" enableAggregation={true} />;
};

const InventoryDataWrapper = () => {
  const context = useOutletContext<MainLayoutContext>();
  const { columns, defaultVisibleColumns } = applyTableColumnConfig(context.inventoryColumns, 'inventory');
  return <DataGrid data={context.inventoryData} columns={columns} defaultVisibleColumns={defaultVisibleColumns} primarySearchColumn={{ header: TARGET_COLUMN_NAMES.HEX, label: 'Tìm kiếm (HEX/Mã)' }} filterHeaders={[TARGET_COLUMN_NAMES.CONG_TRINH, TARGET_COLUMN_NAMES.XUONG]} exportFileNamePrefix="du_lieu_nhap_kho" enableAggregation={true} />;
};

const ExportDataWrapper = () => {
  const context = useOutletContext<MainLayoutContext>();
  const { columns, defaultVisibleColumns } = applyTableColumnConfig(context.exportColumns, 'export');
  return <DataGrid data={context.exportData} columns={columns} defaultVisibleColumns={defaultVisibleColumns} primarySearchColumn={{ header: TARGET_COLUMN_NAMES.HEX, label: 'Tìm kiếm (HEX/Mã)' }} filterHeaders={[TARGET_COLUMN_NAMES.CONG_TRINH, TARGET_COLUMN_NAMES.XUONG]} exportFileNamePrefix="du_lieu_xuat_kho" enableAggregation={true} />;
};

const StockDataWrapper = () => {
  const context = useOutletContext<MainLayoutContext>();
  const { columns, defaultVisibleColumns } = applyTableColumnConfig(context.stockColumns, 'stock');
  return <DataGrid data={context.stockData} columns={columns} defaultVisibleColumns={defaultVisibleColumns} primarySearchColumn={{ header: TARGET_COLUMN_NAMES.CONG_TRINH, label: 'Tìm kiếm (Công trình)' }} filterHeaders={[TARGET_COLUMN_NAMES.CONG_TRINH, 'ma_id_sap']} exportFileNamePrefix="du_lieu_ton_kho" enableAggregation={true} />;
};

const AttendanceDataWrapper = () => {
  const context = useOutletContext<MainLayoutContext>();
  const { columns, defaultVisibleColumns } = applyTableColumnConfig(context.attendanceColumns, 'attendance');
  return <DataGrid data={context.attendanceData} columns={columns} defaultVisibleColumns={defaultVisibleColumns} primarySearchColumn={{ header: 'ngay', label: 'Ngày (Tìm kiếm)' }} filterHeaders={[TARGET_COLUMN_NAMES.XUONG, 'nam']} exportFileNamePrefix="du_lieu_diem_danh" enableAggregation={true} />;
};

const TkbvDataWrapper = () => {
  const context = useOutletContext<MainLayoutContext>();
  const { columns, defaultVisibleColumns } = applyTableColumnConfig(context.tkbvColumns, 'tkbv');
  return <DataGrid data={context.tkbvData} columns={columns} defaultVisibleColumns={defaultVisibleColumns} primarySearchColumn={{ header: TARGET_COLUMN_NAMES.HEX, label: 'Tìm kiếm (HEX)' }} filterHeaders={[TARGET_COLUMN_NAMES.CONG_TRINH, TARGET_COLUMN_NAMES.XUONG]} exportFileNamePrefix="du_lieu_tkbv" enableAggregation={true} />;
};

const PthspDataWrapper = () => {
  const context = useOutletContext<MainLayoutContext>();
  const { columns, defaultVisibleColumns } = applyTableColumnConfig(context.pthspColumns, 'pthsp');
  return <DataGrid data={context.pthspData} columns={columns} defaultVisibleColumns={defaultVisibleColumns} primarySearchColumn={{ header: TARGET_COLUMN_NAMES.HEX, label: 'Tìm kiếm (HEX)' }} filterHeaders={[TARGET_COLUMN_NAMES.CONG_TRINH, TARGET_COLUMN_NAMES.XUONG]} exportFileNamePrefix="du_lieu_pthsp" enableAggregation={true} />;
};

const AnalysisDataWrapper = () => {
  const context = useOutletContext<MainLayoutContext>();
  const { columns, defaultVisibleColumns } = applyTableColumnConfig(context.analysisColumns, 'analysis');
  return <DataGrid data={context.analysisData} columns={columns} defaultVisibleColumns={defaultVisibleColumns} primarySearchColumn={{ header: TARGET_COLUMN_NAMES.HEX, label: 'Tìm kiếm (HEX/Mã)' }} filterHeaders={[TARGET_COLUMN_NAMES.CONG_TRINH, TARGET_COLUMN_NAMES.XUONG]} exportFileNamePrefix="du_lieu_phan_tich_kh_th" enableAggregation={true} />;
};

const DataGridWrapper = ({ type }: { type: 'production' | 'material' | 'khsx' }) => {
  const context = useOutletContext<MainLayoutContext>();
  // key theo bảng: 3 trang cùng dựng DataGrid ở cùng vị trí => không có key thì React giữ state (bộ lọc, ô tìm, cách tính
  // dòng TỔNG) của trang trước khi chuyển /list → /materials (rà soát 23/11/2026)
  return <DataGridTheoLoai key={type} type={type} context={context} />;
};
const DataGridTheoLoai = ({ type, context }: { type: 'production' | 'material' | 'khsx'; context: MainLayoutContext }) => {
  if (type === 'production') {
    const { columns, defaultVisibleColumns } = applyTableColumnConfig(context.productionColumns, 'production', PRODUCTION_DEFAULT_VIEW_COLUMNS);
    return <DataGrid data={context.productionData} columns={columns} defaultVisibleColumns={defaultVisibleColumns} filterHeaders={[TARGET_COLUMN_NAMES.CONG_TRINH, TARGET_COLUMN_NAMES.XUONG, TARGET_COLUMN_NAMES.TINH_TRANG]} primarySearchColumn={{ header: TARGET_COLUMN_NAMES.HEX, label: 'Mã HEX (Tìm nhiều)' }} exportFileNamePrefix="production_data" enableAggregation={true} />;
  } else if (type === 'khsx') {
    const { columns, defaultVisibleColumns } = applyTableColumnConfig(context.khsxColumns, 'khsx', PRODUCTION_DEFAULT_VIEW_COLUMNS);
    return <DataGrid data={context.khsxData} columns={columns} defaultVisibleColumns={defaultVisibleColumns} filterHeaders={[TARGET_COLUMN_NAMES.CONG_TRINH, TARGET_COLUMN_NAMES.XUONG, TARGET_COLUMN_NAMES.TINH_TRANG]} primarySearchColumn={{ header: TARGET_COLUMN_NAMES.HEX, label: 'Mã HEX (Tìm nhiều)' }} exportFileNamePrefix="khsx_data" enableAggregation={true} />;
  } else {
    // Chưa setup cột: ẩn sẵn các cột ghi chú dài / người tạo (bật lại qua nút Cột)
    const { columns, defaultVisibleColumns } = applyTableColumnConfig(context.materialColumns, 'material',
      context.materialColumns.map(c => c.key).filter(k => !['ghi_chu_tinh_trang_po', 'item_note_pr', 'team_pr_note', 'nguoi_tao'].includes(k)));
    return <DataGrid data={context.materialData} columns={columns} defaultVisibleColumns={defaultVisibleColumns} primarySearchColumn={{ header: TARGET_COLUMN_NAMES.SO_PR, label: 'Số PR (Tìm nhiều)' }} additionalSearchColumns={[{ header: TARGET_COLUMN_NAMES.SO_PO, label: 'Số PO (Tìm nhiều)' }]} filterHeaders={[TARGET_COLUMN_NAMES.TRACKING_NO, TARGET_COLUMN_NAMES.CONG_TRINH, TARGET_COLUMN_NAMES.TEN_VAT_TU, TARGET_COLUMN_NAMES.NHOM_VT]} exportFileNamePrefix="material_data" enableAggregation={true} />;
  }
};

interface MainLayoutContext {
  productionData: DataRow[]; productionColumns: ColumnDefinition[];
  materialData: DataRow[]; materialColumns: ColumnDefinition[];
  khsxData: DataRow[]; khsxColumns: ColumnDefinition[];
  orderData: DataRow[]; orderColumns: ColumnDefinition[];
  inventoryData: DataRow[]; inventoryColumns: ColumnDefinition[];
  tkbvData: DataRow[]; tkbvColumns: ColumnDefinition[];
  pthspData: DataRow[]; pthspColumns: ColumnDefinition[];
  analysisData: DataRow[]; analysisColumns: ColumnDefinition[];
  yearlyPlanData: DataRow[]; yearlyPlanColumns: ColumnDefinition[];
  exportData: DataRow[]; exportColumns: ColumnDefinition[];
  stockData: DataRow[]; stockColumns: ColumnDefinition[];
  attendanceData: DataRow[]; attendanceColumns: ColumnDefinition[];
  isSidebarCollapsed: boolean;
  isGlobalLoading: boolean; // Thêm trạng thái loading để truyền cho các component con
  /** Số dòng sản xuất có vị trí BOP lấy từ MRA (nguon_bop = 'MRA'); mraVer = ver bản đồ MRA (null = chưa tải / lỗi) */
  soPhuMra: number; mraVer: string | null;
}

// Cột thêm vào bảng sản xuất khi có dòng phủ vị trí MRA (chỉ trong bộ nhớ)
const COT_PHU_MRA: ColumnDefinition[] = [
  { key: 'nguon_bop', label: 'Nguồn BOP', type: 'string' },
  { key: 'bop_pc', label: 'BOP (PC)', type: 'string' },
  { key: 'so_ngay_pc', label: 'Số ngày CĐ (PC)', type: 'string' },
  { key: 'mra_cd', label: 'Công đoạn MRA', type: 'string' },
];
// Nhịp hỏi bản đồ vị trí MRA (chỉ khi có người dùng, như nhịp hỏi phiên bản dữ liệu)
const MRA_POLL_MS = 120_000;
// Hỏi bản đồ MRA ngoài nhịp (tab hiện lại / quay lại sau khi rảnh) cách lần trước tối thiểu chừng này
const MRA_HOI_TOI_THIEU_MS = 30_000;

const ICON_MAP: Record<string, React.ReactNode> = {
  'LayoutDashboard': <LayoutDashboard size={18} />, 'Table': <Table size={18} />, 'Package': <Package size={18} />,
  'Shield': <Shield size={18} />, 'Calendar': <Calendar size={18} />, 'ShoppingCart': <ShoppingCart size={18} />,
  'Import': <Import size={18} />, 'FileText': <FileText size={18} />, 'ClipboardList': <ClipboardList size={18} />,
  'TrendingUp': <TrendingUp size={18} />, 'CalendarRange': <CalendarRange size={18} />, 'Export': <Upload size={18} />,
  'Clock': <Clock size={18} />, 'Search': <Search size={18} />, 'AlertTriangle': <AlertTriangle size={18} />, 'Box': <Box size={18} />
};

// Các viewId luôn hiển thị riêng lẻ, không gộp vào nhóm "Dữ liệu"
const STANDALONE_VIEW_IDS = ['dashboard', 'hex_lookup', 'vuong_mac', 'users'];

// Cụm trong nhóm "Dữ liệu" trên thanh bên
const CUM_DU_LIEU: Array<{ ten: string; ids: string[] }> = [
  { ten: 'Đơn hàng & sản xuất', ids: ['production', 'orders', 'tkbv', 'pthsp'] },
  { ten: 'Kế hoạch', ids: ['yearly_plan_data', 'khsx', 'analysis'] },
  { ten: 'Kho', ids: ['inventory', 'export', 'stock'] },
  { ten: 'Khác', ids: ['materials', 'attendance'] },
];

const AppLogo = () => <LogoAANgang co="nho" />;

// ------------------------------------------------------------
// Style dùng chung cho sidebar (sáng, tối giản)
// ------------------------------------------------------------
const NAV_ACTIVE = 'bg-aa-50 text-aa-600 font-semibold';
const NAV_IDLE = 'text-slate-600 hover:bg-slate-50 hover:text-slate-900';
/** Chữ viết tắt cho ảnh đại diện: chữ cái đầu của họ + tên ("Nguyễn Minh Tiến" → "NT") */
const vietTat = (ten: string) => {
  const t = ten.trim().split(/\s+/).filter(Boolean);
  return ((t[0]?.[0] ?? '') + (t.length > 1 ? t[t.length - 1][0] : '')).toUpperCase() || '?';
};
const FOOT_BTN = 'flex items-center gap-3 w-full px-3 py-2 text-sm text-slate-500 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition-colors';

const MainLayout: React.FC = () => {
  const { user, logout, hasPermission } = useAuth();
  const { showToast } = useToast();

  const [productionData, setProductionData] = useState<DataRow[]>([]); const [productionColumns, setProductionColumns] = useState<ColumnDefinition[]>([]);
  const [materialData, setMaterialData] = useState<DataRow[]>([]); const [materialColumns, setMaterialColumns] = useState<ColumnDefinition[]>([]);
  const [khsxData, setKhsxData] = useState<DataRow[]>([]); const [khsxColumns, setKhsxColumns] = useState<ColumnDefinition[]>([]);
  const [orderData, setOrderData] = useState<DataRow[]>([]); const [orderColumns, setOrderColumns] = useState<ColumnDefinition[]>([]);
  const [inventoryData, setInventoryData] = useState<DataRow[]>([]); const [inventoryColumns, setInventoryColumns] = useState<ColumnDefinition[]>([]);
  const [tkbvData, setTkbvData] = useState<DataRow[]>([]); const [tkbvColumns, setTkbvColumns] = useState<ColumnDefinition[]>([]);
  const [pthspData, setPthspData] = useState<DataRow[]>([]); const [pthspColumns, setPthspColumns] = useState<ColumnDefinition[]>([]);
  const [analysisData, setAnalysisData] = useState<DataRow[]>([]); const [analysisColumns, setAnalysisColumns] = useState<ColumnDefinition[]>([]);
  const [yearlyPlanData, setYearlyPlanData] = useState<DataRow[]>([]); const [yearlyPlanColumns, setYearlyPlanColumns] = useState<ColumnDefinition[]>([]);
  const [exportData, setExportData] = useState<DataRow[]>([]); const [exportColumns, setExportColumns] = useState<ColumnDefinition[]>([]);
  const [stockData, setStockData] = useState<DataRow[]>([]); const [stockColumns, setStockColumns] = useState<ColumnDefinition[]>([]);
  const [attendanceData, setAttendanceData] = useState<DataRow[]>([]); const [attendanceColumns, setAttendanceColumns] = useState<ColumnDefinition[]>([]);

  const [loading, setLoading] = useState(true);
  // Lần đầu trang cần bảng chưa nạp: hiện vòng chờ có chữ (đang làm gì) thay cho trang trống / số 0 rồi đứng hình
  // (tables = các bảng đang nạp: chỉ chặn trang cần tới chúng — chuyển sang trang khác giữa chừng vẫn hiện ngay)
  // Nhiều lượt nạp có thể chạy cùng lúc (chuyển trang giữa chừng) => giữ danh sách, mỗi lượt tự xoá phần của mình
  const [loadStages, setLoadStages] = useState<{ label: string; tables: string[] }[]>([]);
  // Số lượt nạp bảng đang chạy: chỉ tắt trạng thái "đang tải" khi không còn lượt nạp / đồng bộ nào
  const pendingLoadsRef = useRef(0);
  const [error] = useState<string | null>(null);
  const [, setLastUpdated] = useState<Date | null>(null);
  const [duLieuDen, setDuLieuDen] = useState<DuLieuDen | null>(null);
  // Chỉ gọi lúc mở app và khi bấm Làm mới; lỗi thì giữ giá trị cũ
  const taiDuLieuDen = useCallback(() => layDuLieuDen().then(d => { if (d) setDuLieuDen(d); }).catch(() => undefined), []);
  useEffect(() => { void taiDuLieuDen(); }, [taiDuLieuDen]);
  // Có dữ liệu mới: cập nhật "Dữ liệu đến", KH đã đạt và báo tên nguồn vừa cập nhật
  useEffect(() => theoDoiMocBang(doi => {
    const bao = NHOM_BAO.filter(k => doi.has(k));
    if (bao.length) void taiDuLieuDen();
    if (doi.has('production') || doi.has('inventory')) fetchPlanMet().then(d => { setPlanMet(d); setPlanMetVersion(v => v + 1); }).catch(() => undefined);
    const ten = bao.map(k => TEN_NHOM[k]);
    if (ten.length) showToast(`Đã cập nhật dữ liệu mới: ${ten.slice(0, 3).join(', ')}${ten.length > 3 ? ` và ${ten.length - 3} nguồn khác` : ''}`, 'success');
  }), [taiDuLieuDen]); // eslint-disable-line react-hooks/exhaustive-deps

  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  // Máy tính bảng: menu trái mặc định là dải biểu tượng; mở ra thì đè lên trang, chọn trang / chạm ngoài là thu lại
  const mtb = useMayTinhBang();
  const [isCollapsed, setIsCollapsed] = useState(mtb);
  const [moCayHs, setMoCayHs] = useState(true);
  useEffect(() => { setIsCollapsed(mtb); }, [mtb]);

  // Trạng thái đóng/mở của các nhóm menu - mặc định đóng
  const [isChartMenuOpen, setIsChartMenuOpen] = useState(false);
  const [isDataMenuOpen, setIsDataMenuOpen] = useState(false);
  const [isVatTuMenuOpen, setIsVatTuMenuOpen] = useState(false);
  const [isChangePasswordOpen, setIsChangePasswordOpen] = useState(false);
  const [oldPassword, setOldPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  const [isLogoutConfirmOpen, setIsLogoutConfirmOpen] = useState(false);
  const [isInstallOpen, setIsInstallOpen] = useState(false);
  const [isLogOpen, setIsLogOpen] = useState(false);
  // Tăng sau mỗi lần "Làm mới" thủ công để trang hiện tại mount lại và gọi lại API
  const [refreshKey, setRefreshKey] = useState(0);
  // Tăng khi setup gộp xưởng nạp xong / đổi -> gộp lại cột xưởng của dữ liệu đã tải
  const [workshopGroupsVersion, setWorkshopGroupsVersion] = useState(0);
  // Tăng khi nạp xong danh sách "KH nhập kho đã đạt trong kỳ" -> các trang tính lại hạn (BOT)
  const [planMetVersion, setPlanMetVersion] = useState(0);
  // Bảng tên công trình của server đã nạp -> đổi tham chiếu dữ liệu các bảng để mọi bộ lọc theo công trình
  // (Luồng đỏ / Căn mẫu…) tính lại (trước chỉ dữ liệu sản xuất tính lại: trang render trước khi bảng tên về thì
  // thiếu dòng cho tới khi Làm mới)
  const [aliasVersion, setAliasVersion] = useState(0);
  // Bản đồ vị trí công đoạn MRA theo HEX — chỉ giữ trong bộ nhớ (không IndexedDB); phủ lên bop / số ngày CĐ
  const [banMra, setBanMra] = useState<BanDoMra | null>(null);
  const verMraRef = useRef<string | null>(null);
  const dangTaiMraRef = useRef(false);
  // Đổi khi sang ngày mới (giờ VN) -> tính lại số ngày ở công đoạn theo MRA
  const [ngayVN, setNgayVN] = useState(homNayVN);

  const location = useLocation();

  // Tải view-project-mapping + table-column-config sau khi đã đăng nhập (MainLayout chỉ
  // hiển thị nội dung khi có user). Không chặn render; các trang Công trình tự chờ qua
  // useViewMappingReady. Đăng nhập lại (user đổi) thì tải lại cho đúng tài khoản.
  // Lúc mở app: dữ liệu (đọc từ cache trình duyệt) chỉ áp vào trang SAU KHI 3 thứ nhỏ này về (tối đa
  // META_WAIT_MS) — mỗi thứ về sau dữ liệu đều làm mọi trang tính lại toàn bộ 1 lượt (trước 3 lượt / lần mở)
  const metaReadyRef = useRef<Promise<unknown>>(Promise.resolve());
  // Bảng tên công trình: instance server mới có thể trả rỗng (chưa nạp xong) => thử lại sau 20 giây, tối đa 3 lần
  const loadProjectAliases = (attempt = 0): Promise<void> => fetchProjectAliases().then(d => {
    if (d.length > 0) { setServerProjectAliases(d); setAliasVersion(v => v + 1); return; }
    if (attempt < 3) setTimeout(() => { if (mountedRef.current) void loadProjectAliases(attempt + 1); }, 20000);
  });
  useEffect(() => {
    if (!user) return;
    loadViewMapping();
    loadTableColumnConfig();
    metaReadyRef.current = Promise.allSettled([
      loadWorkshopGroups().then(() => setWorkshopGroupsVersion(v => v + 1)),
      fetchPlanMet().then(d => { setPlanMet(d); setPlanMetVersion(v => v + 1); }),
      // Bảng tên công trình của server -> lọc theo công trình phía máy khớp server (đổi version để tính lại)
      loadProjectAliases(),
    ]);
  }, [user?.username]); // eslint-disable-line react-hooks/exhaustive-deps

  // ADMIN vừa lưu setup gộp xưởng (cache đã cập nhật) -> gộp lại dữ liệu, các trang gọi lại API
  useEffect(() => {
    // Số máy chủ tính theo gộp xưởng: bỏ bản lưu số tổng hợp để trang gắn lại không hiện số theo gộp xưởng cũ
    const onChanged = () => { boNho(); setWorkshopGroupsVersion(v => v + 1); setRefreshKey(k => k + 1); };
    window.addEventListener('workshop-groups-changed', onChanged);
    return () => window.removeEventListener('workshop-groups-changed', onChanged);
  }, []);

  const tableVersions = useRef<Record<string, string>>({});
  const initStartedRef = useRef(false);
  // Bảng đang dùng (đã có trang cần) — đồng bộ ngầm / Làm mới chỉ tải các bảng này
  const activeTablesRef = useRef<Set<string>>(new Set());
  // Bảng đã tải, đang chờ lưu vào bộ nhớ trình duyệt (lưu lúc rảnh): endpoint -> phiên bản + thế hệ bộ nhớ lúc tải
  const choLuuRef = useRef(new Map<string, { ver: string; gen: number }>());
  // Còn gắn trên trang hay không — dùng ref (không dùng biến trong effect) vì init chỉ chạy 1 lần: StrictMode bản dev
  // huỷ + gắn lại effect ngay lúc khởi động, biến cục bộ của lượt đầu sẽ thành false dù component vẫn còn.
  const mountedRef = useRef(true);
  useEffect(() => { mountedRef.current = true; return () => { mountedRef.current = false; }; }, []);
  const dataLoadedRef = useRef<Record<string, boolean>>({});

  // Tự mở nhóm menu chứa trang hiện tại
  useEffect(() => {
    if (VAT_TU_PATHS.includes(location.pathname)) { setIsVatTuMenuOpen(true); return; }
    if (CHART_SUB_ITEMS.some(item => item.path === location.pathname)) {
      setIsChartMenuOpen(true);
    }
    if (location.pathname === DOI_CHIEU_NK_PATH) { setIsDataMenuOpen(true); return; }
    const v = APP_VIEWS.find(x => x.path === location.pathname);
    if (v && !STANDALONE_VIEW_IDS.includes(v.id)) setIsDataMenuOpen(true);
  }, [location.pathname]);

  // Mở rộng sidebar trước nếu đang thu gọn, rồi mới đóng/mở nhóm
  const makeGroupToggle = (isOpen: boolean, setOpen: (v: boolean) => void) => () => {
    if (isCollapsed) {
      setIsCollapsed(false);
      setOpen(true);
    } else {
      setOpen(!isOpen);
    }
  };

  // Lượt đồng bộ đang chạy (nếu có). Đồng bộ được gọi từ 3 nơi: hẹn giờ 60s, khi quay lại
  // tab, và nút "Làm mới" — không chặn thì có thể cùng lúc tải /api/all-data nhiều lần.
  const syncInFlightRef = useRef<Promise<boolean> | null>(null);
  const lanHoiRef = useRef(0); // lần gần nhất hỏi /api/check-versions
  // Các bảng lượt đồng bộ gần nhất đã xét (để biết lượt đang chạy có gồm bảng trang mới cần hay không)
  const syncCoveredRef = useRef<Set<string>>(new Set());
  const settleLoading = () => { if (pendingLoadsRef.current === 0 && !syncInFlightRef.current) setLoading(false); };

  // Trả về true nếu đồng bộ thành công, false nếu có lỗi (dùng để báo cho người dùng khi bấm Làm mới)
  const checkAndSync = async (forceAll = false): Promise<boolean> => {
    // Lượt thường: dùng chung kết quả lượt đang chạy NẾU lượt đó đã xét mọi bảng đang dùng — trang vừa mở thêm
    // bảng giữa chừng thì chờ xong rồi chạy lượt mới (trước bảng mới phải chờ tới lần hẹn giờ 60 giây).
    // "Làm mới" (forceAll): chờ xong rồi tải lại.
    let awaited: Promise<boolean> | null = null;
    while (syncInFlightRef.current && syncInFlightRef.current !== awaited) {
      awaited = syncInFlightRef.current;
      const r = await awaited.catch(() => false);
      if (!forceAll && [...activeTablesRef.current].every(t => syncCoveredRef.current.has(t))) return r;
    }
    const run = runSync(forceAll);
    syncInFlightRef.current = run;
    try {
      return await run;
    } finally {
      if (syncInFlightRef.current === run) syncInFlightRef.current = null;
      settleLoading();
    }
  };

  // Lưu ý: hàm này được hẹn giờ (setInterval) giữ lại từ lần render đầu, nên KHÔNG được đọc
  // state trực tiếp (sẽ là giá trị cũ) — chỉ dùng setter, ref và cập nhật dạng hàm.
  const runSync = async (forceAll: boolean, lan = 0): Promise<boolean> => {
    // Cache bị xoá (đăng xuất / đổi người dùng) trong lúc đang tải => bỏ kết quả lượt này: dữ liệu đã lọc theo
    // quyền của người cũ không được ghi vào cache / áp cho người mới
    const gen = getCacheGeneration();
    const stale = () => !mountedRef.current || gen !== getCacheGeneration();
    // Bộ nhớ bị xoá giữa lượt (đăng nhập lần đầu trên máy / đổi mức xem dữ liệu) => chạy lại NGAY theo bộ nhớ mới.
    // Trước đây bỏ lượt rồi chờ lần hẹn giờ 60 giây: máy mới / vừa đăng nhập lại phải chờ ~1 phút mới có bảng.
    const boLuot = (): Promise<boolean> | false => (mountedRef.current && lan < 2 ? runSync(forceAll, lan + 1) : false);
    try {
      lanHoiRef.current = Date.now();
      const verRes = await fetch('/api/check-versions', { cache: 'no-store' });
      if (!verRes.ok) return false;

      const serverVersions = await verRes.json();
      if (stale()) return boLuot();
      // Phiên bản bảng trên máy chủ (hoặc ngày VN) đổi => báo các trang đang mở gọi lại API số tổng hợp; lần đầu chỉ ghi mốc
      const { _moc, ...verBang } = serverVersions;
      baoMocDoi(JSON.stringify(verBang) + '|' + ngayVNNho());
      nhanMoc(serverVersions); // nhóm dữ liệu nào đổi => trang đang nghe tự gọi lại API (hooks/useMocBang)
      if (activeTablesRef.current.size === 0) { syncCoveredRef.current = new Set(); return true; } // trang không dùng bảng thô nào
      syncCoveredRef.current = new Set(activeTablesRef.current);

      // Danh sách endpoint + setter, dùng để biết bảng nào cần cập nhật
      const tableConfigs: { endpoint: string; verKey: string; setData: Function; setCols: Function }[] = [
        { endpoint: 'production', verKey: 'production', setData: setProductionData, setCols: setProductionColumns },
        { endpoint: 'material', verKey: 'material', setData: setMaterialData, setCols: setMaterialColumns },
        { endpoint: 'khsx', verKey: 'khsx', setData: setKhsxData, setCols: setKhsxColumns },
        { endpoint: 'order', verKey: 'order', setData: setOrderData, setCols: setOrderColumns },
        { endpoint: 'inventory', verKey: 'inventory', setData: setInventoryData, setCols: setInventoryColumns },
        { endpoint: 'tkbv', verKey: 'tkbv', setData: setTkbvData, setCols: setTkbvColumns },
        { endpoint: 'pthsp', verKey: 'pthsp', setData: setPthspData, setCols: setPthspColumns },
        { endpoint: 'analysis', verKey: 'analysis', setData: setAnalysisData, setCols: setAnalysisColumns },
        { endpoint: 'yearly-plan', verKey: 'yearlyPlan', setData: setYearlyPlanData, setCols: setYearlyPlanColumns },
        { endpoint: 'export', verKey: 'export', setData: setExportData, setCols: setExportColumns },
        { endpoint: 'stock', verKey: 'stock', setData: setStockData, setCols: setStockColumns },
        { endpoint: 'attendance', verKey: 'attendance', setData: setAttendanceData, setCols: setAttendanceColumns },
      ];

      // Xác định bảng nào cần cập nhật (version đổi, hoặc forceAll, hoặc chưa từng load) — chỉ trong các bảng
      // đang dùng; bảng chưa trang nào cần thì để tới lúc mở trang đó mới đọc / tải
      const toUpdate: typeof tableConfigs = [];
      const toApplyFromCache: typeof tableConfigs = [];

      for (const cfg of tableConfigs.filter(c => activeTablesRef.current.has(c.endpoint))) {
        const serverVer = String(serverVersions[cfg.verKey] || '0');
        // Bảng vừa tải nhưng chưa kịp lưu (lưu lúc rảnh) => coi như đã có phiên bản đó, khỏi tải lại; chỉ tin khi bộ nhớ
        // chưa bị xoá kể từ lúc tải (đổi người / mức xem dữ liệu => gen đổi => tải lại theo quyền mới)
        const choLuu = choLuuRef.current.get(cfg.endpoint);
        const localVer = forceAll ? '0'
          : choLuu && choLuu.gen === getCacheGeneration() ? choLuu.ver
          : String(await getCachedVersion(cfg.endpoint));

        if (serverVer !== localVer || forceAll) {
          toUpdate.push(cfg);
        } else if (!dataLoadedRef.current[cfg.endpoint]) {
          toApplyFromCache.push(cfg);
        }
      }

      let ok = true;
      let hasAnyUpdate = false;

      // Áp dụng cache cho các bảng chưa từng load nhưng không đổi version
      for (const cfg of toApplyFromCache) {
        const cached = await getCachedData(cfg.endpoint);
        if (cached && cached.data && cached.data.length > 0) {
          cfg.setData(cached.data);
          cfg.setCols(cached.columns);
          hasAnyUpdate = true;
        } else {
          toUpdate.push(cfg); // fallback: cache rỗng, gộp vào nhóm cần fetch
        }
        const serverVer = String(serverVersions[cfg.verKey] || '0');
        tableVersions.current[cfg.endpoint] = serverVer;
        dataLoadedRef.current[cfg.endpoint] = true;
      }

      // Nếu có bảng cần cập nhật -> gọi /api/all-data MỘT LẦN thay vì N lần riêng lẻ
      if (toUpdate.length > 0) {
        // Chỉ tải các bảng cần cập nhật (đổi phiên bản / chưa có cache), không tải lại cả 12 bảng
        const allData = await fetchAllDataFromServer(toUpdate.map(cfg => cfg.endpoint));
        if (stale()) return boLuot();
        if (!allData) ok = false;
        // Bảng thuộc nhóm tải lỗi không có trong kết quả: giữ phiên bản cũ => lần đồng bộ sau tự tải lại riêng bảng đó
        if (allData && toUpdate.some(cfg => !allData[cfg.endpoint])) ok = false;
        if (allData) {
          for (const cfg of toUpdate) {
            const res = allData[cfg.endpoint];
            if (res) {
              cfg.setData(res.data);
              cfg.setCols(res.columns);
              const serverVer = String(serverVersions[cfg.verKey] || '0');
              // Lưu bộ nhớ trình duyệt SAU khi trang đã vẽ (structured clone ~0,5 giây / bảng lớn chặn luồng chính) —
              // lúc rảnh, chậm nhất 2 giây; cache bị xoá giữa chừng (đổi người) thì saveToCache tự bỏ qua theo gen
              choLuuRef.current.set(cfg.endpoint, { ver: serverVer, gen });
              luuKhiRanh(() => {
                void saveToCache(cfg.endpoint, serverVer, res, gen).then(() => {
                  if (choLuuRef.current.get(cfg.endpoint)?.ver === serverVer) choLuuRef.current.delete(cfg.endpoint);
                });
              });
              tableVersions.current[cfg.endpoint] = serverVer;
              dataLoadedRef.current[cfg.endpoint] = true;
              hasAnyUpdate = true;
            }
          }
        }
      }

      // Trước đây đọc thẳng `lastUpdated` — trong setInterval giá trị này luôn là null (giá trị
      // cũ), nên mỗi phút đều set lại và vẽ lại cả trang. Cập nhật dạng hàm: giữ nguyên object
      // cũ khi không có gì mới => React bỏ qua, không render lại.
      if (hasAnyUpdate) setLastUpdated(new Date());
      else setLastUpdated(prev => prev ?? new Date());
      return ok;
    } catch (err) {
      console.error("Lỗi đồng bộ ngầm:", err);
      return false;
    }
  };

  const trangHienTai = trangKey(location.pathname, location.search);
  const pathnameRef = useRef(trangHienTai);
  pathnameRef.current = trangHienTai;
  // Vòng chờ của lượt nạp có bảng trang hiện tại cần (lượt mới nhất); trang không cần bảng đang nạp hiện ngay
  const activeStage = (() => {
    const need = tablesForPath(trangHienTai);
    return [...loadStages].reverse().find(st => st.tables.some(t => need.includes(t))) ?? null;
  })();
  // Setter theo bảng — dùng khi áp cache cho các bảng vừa có trang cần
  const tableSetters: Record<string, [Function, Function]> = {
    production: [setProductionData, setProductionColumns], material: [setMaterialData, setMaterialColumns],
    khsx: [setKhsxData, setKhsxColumns], order: [setOrderData, setOrderColumns], inventory: [setInventoryData, setInventoryColumns],
    tkbv: [setTkbvData, setTkbvColumns], pthsp: [setPthspData, setPthspColumns], analysis: [setAnalysisData, setAnalysisColumns],
    'yearly-plan': [setYearlyPlanData, setYearlyPlanColumns], export: [setExportData, setExportColumns],
    stock: [setStockData, setStockColumns], attendance: [setAttendanceData, setAttendanceColumns],
  };
  // Nạp thêm các bảng trang cần mà chưa nạp: đọc cache trình duyệt (song song) -> áp 1 lần -> đồng bộ với server
  // Lượt nạp đang chạy của từng bảng: gọi lại với bảng đang nạp thì chờ lượt đó xong (để tải ngầm bảng phụ thật sự
  // đi sau bảng chính, kể cả khi effect chạy 2 lần / chuyển trang nhanh)
  const tableLoadsRef = useRef(new Map<string, Promise<void>>());
  const loadTables = async (endpoints: string[]) => {
    const fresh = endpoints.filter(e => !activeTablesRef.current.has(e));
    fresh.forEach(e => activeTablesRef.current.add(e));
    if (fresh.length === 0) {
      await Promise.all(endpoints.map(e => tableLoadsRef.current.get(e)));
      settleLoading();
      return;
    }
    const run = loadFreshTables(fresh);
    fresh.forEach(e => tableLoadsRef.current.set(e, run));
    await run;
  };
  const loadFreshTables = async (fresh: string[]) => {
    pendingLoadsRef.current++;
    setLoading(true);
    const stage = (label: string) => setLoadStages(list => [...list.filter(s => s.tables !== fresh), { label, tables: fresh }]);
    // Chỉ xoá vòng chờ của lượt nạp này (lượt nạp khác của trang mới có thể đang chạy)
    const clearStage = () => setLoadStages(list => list.filter(s => s.tables !== fresh));
    try {
      stage('Đang đọc dữ liệu đã lưu trên máy…');
      preloadPageChunk(pathnameRef.current);
      const cached = await Promise.all(fresh.map(e => getCachedData(e)));
      const missing = fresh.some((_, i) => !cached[i]?.data);
      // Có bản lưu: chờ setup gộp xưởng / KH đã đạt / bảng tên công trình (thường đã về trong lúc đọc cache) để chỉ
      // tính 1 lượt. Chưa có (máy mới): tải bảng NGAY, song song — tải vài giây, lúc về thì mấy setup này đã có
      // (trước đây lệnh tải ~3 MB đứng chờ tới 1,5 giây). Setup về sau thì trang tự tính lại.
      if (!missing) await Promise.race([metaReadyRef.current, new Promise(r => setTimeout(r, META_WAIT_MS))]);
      if (!mountedRef.current) return;
      // Áp dữ liệu => trang tính toàn bộ số liệu (vài giây, màn hình đứng yên): vẽ chữ "Đang tính" trước rồi mới áp
      stage(missing ? 'Đang tải dữ liệu từ máy chủ…' : 'Đang tính số liệu…');
      await new Promise(r => setTimeout(r, 30));
      if (!mountedRef.current) return;
      fresh.forEach((e, i) => {
        const c = cached[i];
        // Bảng đã được lượt đồng bộ khác tải bản mới trong lúc chờ => không đè bằng bản cache cũ vừa đọc
        if (c?.data && !dataLoadedRef.current[e]) {
          tableSetters[e][0](c.data);
          tableSetters[e][1](c.columns);
          dataLoadedRef.current[e] = true;
        }
      });
      // Thiếu bảng trong cache (lần đầu dùng máy này / vừa xoá cache): giữ vòng chờ tới khi tải xong từ máy chủ
      if (!missing) clearStage();
      const ok = await checkAndSync();
      if (missing && !ok && mountedRef.current) showToast('Chưa tải được dữ liệu, hệ thống sẽ tự thử lại sau ít phút', 'error');
    } finally {
      pendingLoadsRef.current--;
      if (mountedRef.current) { clearStage(); settleLoading(); }
    }
  };
  // Nạp bảng chính của trang (có vòng chờ), xong thì tải ngầm các bảng phụ (không chặn màn hình)
  const loadForPath = async (path: string) => {
    await loadTables(tablesForPath(path));
    const nen = tablesNenForPath(path);
    if (nen.length && mountedRef.current && pathnameRef.current === path) void loadTables(nen);
  };
  // Hook của trang xin thêm bảng lúc cần (mở hộp xuất file). true = đã có đủ bảng.
  useEffect(() => {
    dangKyNapBang(async bang => {
      await loadTables(bang);
      const du = () => bang.every(e => dataLoadedRef.current[e]);
      if (!du()) await checkAndSync();
      return du();
    });
    return () => dangKyNapBang(null);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Chuyển trang: nạp thêm bảng trang mới cần (bảng đã nạp giữ nguyên)
  useEffect(() => {
    if (!initStartedRef.current) return;
    void loadForPath(trangHienTai);
  }, [trangHienTai]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tải bản đồ vị trí MRA: gửi ver đang có, chỉ đổi state khi có ver mới. Lỗi thì giữ bản cũ, không chặn checkAndSync.
  const taiMra = async () => {
    if (dangTaiMraRef.current) return;
    dangTaiMraRef.current = true;
    try {
      const r = await xuongSetupApi.viTriBop(verMraRef.current ?? undefined);
      if (!r.ok || r.data.same) return;
      if (r.data.ver === verMraRef.current) return;
      verMraRef.current = r.data.ver;
      setBanMra({ ver: r.data.ver, map: r.data.map || {} });
    } catch { /* giữ bản cũ */ } finally {
      dangTaiMraRef.current = false;
    }
  };

  useEffect(() => {
    const init = async () => {
      // Chạy 1 lần (StrictMode ở bản dev gọi effect 2 lần => đọc cache 2 lần song song)
      if (initStartedRef.current) return;
      initStartedRef.current = true;
      if (tablesForPath(pathnameRef.current).length === 0) void checkAndSync(); // ghi mốc ngay, không chờ lượt 60 giây
      await loadForPath(pathnameRef.current);
    };

    init();
    void taiMra();

    // Hỏi phiên bản dữ liệu mỗi 60 giây CHỈ KHI có người dùng: tab đang hiện và có thao tác trong 15 phút gần nhất.
    // Trước đây hỏi cả khi tab ẩn / máy để qua đêm => 1 tab quên đóng cũng giữ DB thức 24/7 (gói miễn phí Layerbase
    // bắt DB ngủ ≥ 25% thời gian, bị tạm dừng 20/10/2026). Quay lại sau khi rảnh => hỏi ngay.
    const POLLING_INTERVAL = 60000;
    // 23/11/2026: màn hình mở mà không ai chạm vẫn hỏi (thưa hơn, chỉ ban ngày) — nhịp ở services/mocDuLieu.nenHoi
    let lanCuoiThaoTac = Date.now();
    const coNguoi = () => document.visibilityState === 'visible' && Date.now() - lanCuoiThaoTac < RANH_SAU_MS;
    const hoiDuoc = () => nenHoi({ hien: document.visibilityState === 'visible', tuLucThaoTac: Date.now() - lanCuoiThaoTac, tuLucHoi: Date.now() - lanHoiRef.current, gioVN: gioVN() });
    // MRA (Supabase) hỏi theo nhịp riêng 2 phút, cùng điều kiện có người
    let lanTaiMra = Date.now();
    const hoiMra = () => {
      if (Date.now() - lanTaiMra < MRA_HOI_TOI_THIEU_MS) return; // chuyển tab liên tục không sinh request thừa
      lanTaiMra = Date.now(); void taiMra();
    };
    const intervalId = setInterval(() => {
      setNgayVN(homNayVN());
      if (hoiDuoc()) checkAndSync();
      if (!coNguoi()) return;
      if (Date.now() - lanTaiMra >= MRA_POLL_MS) hoiMra();
    }, POLLING_INTERVAL);
    const thaoTac = () => {
      const daRanh = Date.now() - lanCuoiThaoTac >= RANH_SAU_MS;
      lanCuoiThaoTac = Date.now();
      if (daRanh && document.visibilityState === 'visible') { checkAndSync(); hoiMra(); }
    };
    const SU_KIEN = ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const;
    SU_KIEN.forEach(e => window.addEventListener(e, thaoTac, { passive: true }));

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') { lanCuoiThaoTac = Date.now(); setNgayVN(homNayVN()); checkAndSync(); hoiMra(); }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      clearInterval(intervalId);
      SU_KIEN.forEach(e => window.removeEventListener(e, thaoTac));
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, []);

  const toggleMobileSidebar = () => setIsMobileSidebarOpen(!isMobileSidebarOpen);
  const closeMobileSidebar = () => { setIsMobileSidebarOpen(false); if (mtb) setIsCollapsed(true); };
  const toggleDesktopSidebar = () => setIsCollapsed(!isCollapsed);

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!oldPassword || !newPassword) {
      showToast('Vui lòng nhập đầy đủ thông tin', 'error');
      return;
    }

    setIsChangingPassword(true);
    const result = await userService.changePassword(user?.username || '', oldPassword, newPassword);
    setIsChangingPassword(false);

    if (result.success) {
      showToast(result.message || 'Đổi mật khẩu thành công', 'success');
      setIsChangePasswordOpen(false);
      setOldPassword('');
      setNewPassword('');
    } else {
      showToast(result.message || 'Đổi mật khẩu thất bại', 'error');
    }
  };

  const handleLogoutClick = () => {
    setIsLogoutConfirmOpen(true);
    closeMobileSidebar();
  };

  const confirmLogout = async () => {
    setIsLogoutConfirmOpen(false);
    await disablePush().catch(() => {}); // gỡ đăng ký thông báo của thiết bị này
    logout();
  };

  const manualRefresh = async () => {
    setLoading(true);
    tableVersions.current = {};
    resetFilterLists();
    closeMobileSidebar();
    try {
      const [ok] = await Promise.all([
        checkAndSync(true),
        loadViewMapping(),
        loadTableColumnConfig(),
        loadWorkshopGroups().then(() => setWorkshopGroupsVersion(v => v + 1)),
        fetchPlanMet().then(d => { setPlanMet(d); setPlanMetVersion(v => v + 1); }),
        // Nhận rỗng (instance mới / lỗi mạng) thì giữ bảng đang có, tự hỏi lại sau — không ghi đè bằng bảng rỗng
        loadProjectAliases(),
        taiDuLieuDen(),
        taiMra(),
      ]);
      if (ok) {
        // Đổi key -> trang hiện tại mount lại, mọi biểu đồ/bộ lọc tự gọi lại API lấy số mới
        // (bỏ bản lưu số tổng hợp trước: trang gắn lại không lấy số cũ làm giá trị đầu)
        boNho();
        setRefreshKey(k => k + 1);
        showToast('Đã cập nhật dữ liệu mới nhất', 'success');
      } else {
        showToast('Không tải được dữ liệu mới, vui lòng thử lại', 'error');
      }
    } catch {
      showToast('Không tải được dữ liệu mới, vui lòng thử lại', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Giữ nguyên object khi dữ liệu không đổi: các trang con (useOutletContext) chỉ render lại
  // khi dữ liệu / trạng thái thật sự đổi, không phải mỗi lần MainLayout render (vd. gõ phím
  // trong ô đổi mật khẩu, mở menu) — tránh DataGrid lọc/sắp xếp lại toàn bộ bảng.
  // Tên công trình chuẩn theo mã (1 mã có thể có nhiều cách viết tên) — làm 1 lần ở đây để mọi
  // trang (Tổng quan, Luồng đỏ, Báo cáo tiến độ, bảng dữ liệu) gom cùng 1 công trình giống nhau.
  // Tên PM / PC cũng gom các cách viết của cùng 1 người (NGỌC SÁU / saudn -> ĐẶNG NGỌC SÁU).
  // Gộp tên công trình / người / xưởng: nặng (~0,5–1 giây trên ~52k dòng) => chỉ chạy lại khi dữ liệu sản xuất hoặc
  // setup gộp xưởng đổi. KH đã đạt / bảng tên server về chỉ cần đổi tham chiếu mảng để các trang tính lại hạn / lọc
  // (trước gộp lại từ đầu mỗi lần => 3 lượt nặng mỗi lần mở app).
  const canonicalProductionBase = useMemo(
    () => canonicalizeWorkshops(
      canonicalizePersonNames(canonicalizeProjectNames(productionData, productionColumns), productionColumns),
      productionColumns
    ),
    [productionData, productionColumns, workshopGroupsVersion] // eslint-disable-line react-hooks/exhaustive-deps
  );
  // Phủ vị trí công đoạn MRA lên bop / so_ngay_cd_hien_tai (hạng mục đã triển khai trên MRA; giữ PC cho P022/P025,
  // GCVT, dòng HỦY). Nhãn BOP lấy theo chuỗi PC phổ biến nhất để mọi bộ lọc / nhóm giữ đúng tên. Không phủ dòng nào
  // thì giữ nguyên tham chiếu mảng.
  const bopKey = useMemo(() => findColumnKey(productionColumns, TARGET_COLUMN_NAMES.BOP) || 'bop', [productionColumns]);
  // Nhãn chỉ cần khi bản đồ có HEX (ver 'off' / chưa tải / rỗng => không phủ, bỏ lượt O(n) thừa). Phụ thuộc cờ có/không,
  // không theo ver, để ver đổi không tính lại nhãn.
  const coMra = !!banMra && Object.keys(banMra.map).length > 0;
  const nhanBop = useMemo(
    () => (coMra ? nhanTheoMa(canonicalProductionBase, bopKey) : undefined),
    [coMra, canonicalProductionBase, bopKey],
  );
  const phuMra = useMemo(() => {
    try {
      return phuViTriMra(canonicalProductionBase, productionColumns, banMra, Date.now(), nhanBop);
    } catch (e) {
      console.warn('Phủ vị trí MRA lỗi, giữ theo PC', e);
      return { rows: canonicalProductionBase, soPhu: 0 };
    }
  }, [canonicalProductionBase, productionColumns, banMra, nhanBop, ngayVN]); // eslint-disable-line react-hooks/exhaustive-deps
  const canonicalProductionData = useMemo(
    // Nạp xong "KH đã đạt" / bảng tên thì đổi tham chiếu mảng để mọi trang tính lại hạn (deadlineOf đọc bộ nhớ chung)
    () => (planMetVersion > 0 || aliasVersion > 0 ? phuMra.rows.slice() : phuMra.rows),
    [phuMra, planMetVersion, aliasVersion]
  );
  // Có dòng phủ MRA thì thêm định nghĩa các cột MRA (bảng dữ liệu, xuất file thấy được)
  const productionColumnsPhu = useMemo(() => {
    if (phuMra.soPhu <= 0) return productionColumns;
    const co = new Set(productionColumns.map(c => c.key));
    const them = COT_PHU_MRA.filter(c => !co.has(c.key));
    return them.length ? [...productionColumns, ...them] : productionColumns;
  }, [productionColumns, phuMra.soPhu]);
  // Cột xưởng các bảng khác cũng theo setup gộp xưởng (bảng không có cột xưởng giữ nguyên)
  /* eslint-disable react-hooks/exhaustive-deps */
  const withAlias = (rows: DataRow[]) => (aliasVersion > 0 ? rows.slice() : rows);
  const wgMaterialData = useMemo(() => withAlias(canonicalizeWorkshops(materialData, materialColumns)), [materialData, materialColumns, workshopGroupsVersion, aliasVersion]);
  const wgKhsxData = useMemo(() => withAlias(canonicalizeWorkshops(khsxData, khsxColumns)), [khsxData, khsxColumns, workshopGroupsVersion, aliasVersion]);
  const wgOrderData = useMemo(() => withAlias(canonicalizeWorkshops(orderData, orderColumns)), [orderData, orderColumns, workshopGroupsVersion, aliasVersion]);
  const wgInventoryData = useMemo(() => withAlias(canonicalizeWorkshops(inventoryData, inventoryColumns)), [inventoryData, inventoryColumns, workshopGroupsVersion, aliasVersion]);
  const wgTkbvData = useMemo(() => withAlias(canonicalizeWorkshops(tkbvData, tkbvColumns)), [tkbvData, tkbvColumns, workshopGroupsVersion, aliasVersion]);
  const wgPthspData = useMemo(() => withAlias(canonicalizeWorkshops(pthspData, pthspColumns)), [pthspData, pthspColumns, workshopGroupsVersion, aliasVersion]);
  const wgAnalysisData = useMemo(() => withAlias(canonicalizeWorkshops(analysisData, analysisColumns)), [analysisData, analysisColumns, workshopGroupsVersion, aliasVersion]);
  const wgYearlyPlanData = useMemo(() => withAlias(canonicalizeWorkshops(yearlyPlanData, yearlyPlanColumns)), [yearlyPlanData, yearlyPlanColumns, workshopGroupsVersion, aliasVersion]);
  const wgExportData = useMemo(() => withAlias(canonicalizeWorkshops(exportData, exportColumns)), [exportData, exportColumns, workshopGroupsVersion, aliasVersion]);
  const wgStockData = useMemo(() => withAlias(canonicalizeWorkshops(stockData, stockColumns)), [stockData, stockColumns, workshopGroupsVersion, aliasVersion]);
  const wgAttendanceData = useMemo(() => withAlias(canonicalizeWorkshops(attendanceData, attendanceColumns)), [attendanceData, attendanceColumns, workshopGroupsVersion, aliasVersion]);
  /* eslint-enable react-hooks/exhaustive-deps */

  const contextValue = useMemo<MainLayoutContext>(() => ({
    productionData: canonicalProductionData, productionColumns: productionColumnsPhu, materialData: wgMaterialData, materialColumns,
    khsxData: wgKhsxData, khsxColumns, orderData: wgOrderData, orderColumns, inventoryData: wgInventoryData, inventoryColumns,
    tkbvData: wgTkbvData, tkbvColumns, pthspData: wgPthspData, pthspColumns, analysisData: wgAnalysisData, analysisColumns,
    yearlyPlanData: wgYearlyPlanData, yearlyPlanColumns, exportData: wgExportData, exportColumns,
    stockData: wgStockData, stockColumns, attendanceData: wgAttendanceData, attendanceColumns, isSidebarCollapsed: isCollapsed || mtb,
    isGlobalLoading: loading,
    soPhuMra: phuMra.soPhu, mraVer: banMra?.ver ?? null,
  }), [
    canonicalProductionData, productionColumnsPhu, phuMra.soPhu, banMra?.ver, wgMaterialData, materialColumns, wgKhsxData, khsxColumns,
    wgOrderData, orderColumns, wgInventoryData, inventoryColumns, wgTkbvData, tkbvColumns, wgPthspData, pthspColumns,
    wgAnalysisData, analysisColumns, wgYearlyPlanData, yearlyPlanColumns, wgExportData, exportColumns,
    wgStockData, stockColumns, wgAttendanceData, attendanceColumns, isCollapsed, mtb, loading,
  ]);

  // ------------------------------------------------------------
  // MENU: chỉ hiện những mục người dùng có quyền
  // ------------------------------------------------------------
  const dashboardView = APP_VIEWS.find(v => v.id === 'dashboard' && hasPermission(v.id));
  const hexLookupView = APP_VIEWS.find(v => v.id === 'hex_lookup' && hasPermission(v.id));
  const vuongMacView = APP_VIEWS.find(v => v.id === 'vuong_mac' && hasPermission(v.id));
  const usersView = APP_VIEWS.find(v => v.id === 'users' && hasPermission(v.id));

  const canSeeConstruction = hasPermission('construction_overview');
  const visibleChartItems = CHART_SUB_ITEMS.filter(i => hasPermission(i.permId) && !VAT_TU_CHART_KEYS.includes(i.key));
  const groupedViews = APP_VIEWS.filter(v => !STANDALONE_VIEW_IDS.includes(v.id) && !VAT_TU_VIEW_IDS.includes(v.id) && hasPermission(v.id));
  const coXuong = user?.role === 'ADMIN' || hasPermission('xuong_quan_ly');
  const coBanVatTu = hasPermission('ban_vat_tu');
  // Nhóm "Vật tư": Danh mục vật tư (tra tồn) + Tồn kho vật tư (biểu đồ) + Dữ liệu vật tư — chỉ mục có quyền
  const vatTuItems = [
    ...(coBanVatTu ? [{ key: 'ban_vat_tu', label: 'Danh mục vật tư', path: '/ban-vat-tu' }] : []),
    ...(hasPermission('materials') ? [{ key: 'vt_dat_mua', label: 'Đặt – Mua', path: '/vat-tu/dat-mua' }] : []),
    ...(hasPermission('vt_tieu_hao') ? [{ key: 'vt_tieu_hao', label: 'Xuất tiêu hao', path: '/vat-tu/tieu-hao' }] : []),
    ...CHART_SUB_ITEMS.filter(i => VAT_TU_CHART_KEYS.includes(i.key) && hasPermission(i.permId))
      .map(i => ({ key: i.key, label: 'Tồn kho vật tư', path: i.path })),
    ...APP_VIEWS.filter(v => VAT_TU_VIEW_IDS.includes(v.id) && hasPermission(v.id))
      .map(v => ({ key: v.id, label: 'Dữ liệu vật tư', path: v.path })),
  ];
  // Mục "Nhập BOT": tài khoản có bộ phận được giao ít nhất 1 công đoạn (Setup phân công) hoặc ADMIN
  const [coNhapBot, setCoNhapBot] = useState(false);
  useEffect(() => {
    if (!user) { setCoNhapBot(false); return; }
    let on = true;
    fetch(`${API_BASE_URL}/bot-cong-doan/quyen`).then(r => (r.ok ? r.json() : null))
      .then(d => { if (on) setCoNhapBot(!!d && (d.admin || (d.congDoan?.length ?? 0) > 0)); }).catch(() => { /* không có quyền / lỗi: ẩn mục */ });
    return () => { on = false; };
  }, [user?.username]); // eslint-disable-line react-hooks/exhaustive-deps
  const canSeeAnySetup = hasPermission('construction_setup') || hasPermission('table_column_setup') || user?.role === 'ADMIN';

  const isChartGroupActive = visibleChartItems.some(i => i.path === location.pathname);

  const handleChartGroupToggle = makeGroupToggle(isChartMenuOpen, setIsChartMenuOpen);

  // Render 1 nhóm menu con dạng chỉ có chữ (Công trình, Biểu đồ)
  const renderSubLinks = (items: { key: string; label: string; path: string }[]) =>
    items.map(item => {
      const active = location.pathname === item.path;
      return (
        <Link
          key={item.key}
          to={item.path}
          onClick={closeMobileSidebar}
          className={`flex items-center py-1.5 px-3 rounded-md text-[0.8125rem] transition-colors duration-150 mtb:py-2.5 mtb:text-sm ${active ? NAV_ACTIVE : NAV_IDLE}`}
        >
          <span className="whitespace-nowrap overflow-hidden">{item.label}</span>
        </Link>
      );
    });

  return (
    <div className="flex h-screen bg-wood-50 overflow-hidden relative">
      {/* Thanh trên cùng cho điện thoại */}
      <div className="md:hidden absolute top-0 left-0 right-0 h-14 bg-white border-b border-slate-200 flex items-center justify-between px-4 z-20">
        <AppLogo />
        <button onClick={toggleMobileSidebar} className="p-2 text-slate-600 hover:bg-slate-100 rounded-md">
          {isMobileSidebarOpen ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>

      {isMobileSidebarOpen && (
        // Nền mờ chỉ để che trang; đóng menu bằng nút X (không đóng khi chạm nền)
        <div className="fixed inset-0 bg-slate-900/40 z-50 md:hidden" />
      )}

      {mtb && !isCollapsed && (
        <>
          {/* Giữ chỗ dải biểu tượng + nền mờ: chạm ra ngoài là thu menu */}
          <div className="w-20 shrink-0" aria-hidden />
          <div className="fixed inset-0 z-[64] bg-slate-900/30" onClick={() => setIsCollapsed(true)} aria-hidden />
        </>
      )}

      <aside className={`
  fixed ${mtb && !isCollapsed ? 'z-[65]' : 'z-[60] md:static'} inset-y-0 left-0 bg-white text-slate-600 border-r border-slate-200
  transform transition-all duration-300 ease-in-out flex flex-col shadow-lg md:shadow-none
  overflow-x-hidden
  ${isMobileSidebarOpen ? 'translate-x-0 w-64' : '-translate-x-full md:translate-x-0'}
  ${isCollapsed ? 'md:w-20' : mtb ? 'md:w-72 md:shadow-2xl' : 'md:w-64'}
`}>
        <div className={`h-16 flex items-center bg-white transition-all duration-300 ${isCollapsed ? 'justify-center px-0' : 'justify-between px-4'}`}>
          <div className={`flex items-center gap-2.5 font-semibold text-slate-900 text-[0.9375rem] tracking-tight overflow-hidden whitespace-nowrap transition-all duration-300 ${isCollapsed ? 'w-0 opacity-0 hidden' : 'w-auto opacity-100'}`}>
            <AppLogo />
          </div>
          <button onClick={toggleDesktopSidebar} className={`hidden md:flex p-2 text-slate-400 hover:text-slate-700 hover:bg-slate-100 rounded-md transition-colors ${isCollapsed ? 'mx-auto' : ''}`}>
            <Menu size={18} />
          </button>
          <button onClick={closeMobileSidebar} aria-label="Đóng" className="md:hidden p-2 text-slate-400 hover:text-slate-700">
            <X size={18} />
          </button>
        </div>

        <nav className={`flex-1 py-3 space-y-0.5 px-3 overflow-y-auto overflow-x-hidden custom-scrollbar ${isCollapsed ? 'mtb:px-1 mtb:py-1 mtb:[scrollbar-width:none] mtb:[&::-webkit-scrollbar]:hidden' : ''}`}>
          {/* Tổng quan - luôn hiển thị riêng, ở đầu */}
          {dashboardView && (
            <NavLink
              key={dashboardView.id}
              to={dashboardView.path}
              icon={ICON_MAP[dashboardView.iconName || 'Table']}
              label="Tổng quan đơn hàng"
              active={location.pathname === dashboardView.path}
              onClick={closeMobileSidebar}
              collapsed={isCollapsed}
            />
          )}

          {/* Tổng quan công trình: 1 mục ngoài cùng (Luồng đỏ / Căn mẫu chọn nhóm ngay trong trang) */}
          {canSeeConstruction && (
            <NavLink
              to={CONSTRUCTION_PATH}
              icon={<Box size={18} className="shrink-0" />}
              label="Tổng quan công trình"
              active={location.pathname === CONSTRUCTION_PATH}
              onClick={closeMobileSidebar}
              collapsed={isCollapsed}
            />
          )}

          {canSeeConstruction && (
            <div className="relative">
              <NavLink
                to="/cong-trinh/ho-so"
                icon={<FolderOpen size={18} className="shrink-0" />}
                label="Hồ sơ công trình"
                active={location.pathname === '/cong-trinh/ho-so'}
                onClick={closeMobileSidebar}
                collapsed={isCollapsed}
              />
              {/* Mũi tên ẩn / hiện cây mục bên dưới, như các nhóm Biểu đồ / Dữ liệu */}
              {location.pathname === '/cong-trinh/ho-so' && !isCollapsed && !mtb && (
                <button type="button" onClick={() => setMoCayHs(v => !v)} aria-expanded={moCayHs} aria-label={moCayHs ? 'Ẩn cây hồ sơ' : 'Hiện cây hồ sơ'}
                  className="absolute right-1.5 top-1/2 hidden -translate-y-1/2 rounded p-1.5 text-slate-400 hover:bg-white/70 hover:text-slate-700 md:block">
                  <ChevronDown size={15} className={`transition-transform duration-200 ${moCayHs ? 'rotate-180' : ''}`} />
                </button>
              )}
            </div>
          )}
          {/* Cây mục của Hồ sơ công trình gắn ngay dưới mục (trang tự đưa vào bằng portal); ẩn bằng mũi tên thì khung vẫn còn (cây không nhảy vào trang);
              menu thu nhỏ / máy tính bảng thì không có khung => cây nằm trong trang */}
          {canSeeConstruction && location.pathname === '/cong-trinh/ho-so' && !isCollapsed && !mtb && <div ref={datOCay} className={moCayHs ? 'hidden md:block' : 'hidden'} />}

          {/* Tra cứu hex - đặt dưới Tổng quan công trình (người dùng 18/11/2026) */}
          {hexLookupView && (
            <NavLink
              key={hexLookupView.id}
              to={hexLookupView.path}
              icon={ICON_MAP[hexLookupView.iconName || 'Table']}
              label={hexLookupView.label}
              active={location.pathname === hexLookupView.path}
              onClick={closeMobileSidebar}
              collapsed={isCollapsed}
            />
          )}

          {/* Biểu đồ (gập/mở như cũ vì nhiều mục) */}
          {visibleChartItems.length > 0 && (
            <NavGroup
              icon={<BarChart3 size={18} className="shrink-0" />}
              label="Biểu đồ"
              collapsed={isCollapsed}
              open={isChartMenuOpen}
              active={isChartGroupActive}
              onToggle={handleChartGroupToggle}
            >
              {renderSubLinks(visibleChartItems)}
            </NavGroup>
          )}

          {/* Dữ liệu: 1 nhóm gập/mở, bên trong chia 4 cụm, tên ngắn (bỏ chữ "Dữ liệu") */}
          {groupedViews.length > 0 && (
            <NavGroup
              icon={<Database size={18} className="shrink-0" />}
              label="Dữ liệu"
              collapsed={isCollapsed}
              open={isDataMenuOpen}
              active={groupedViews.some(v => v.path === location.pathname) || location.pathname === DOI_CHIEU_NK_PATH}
              onToggle={makeGroupToggle(isDataMenuOpen, setIsDataMenuOpen)}
            >
              {CUM_DU_LIEU.map(cum => {
                const ds = cum.ids.map(id => groupedViews.find(v => v.id === id)).filter((v): v is NonNullable<typeof v> => !!v);
                if (!ds.length) return null;
                return (
                  <div key={cum.ten} className="pb-1">
                    <p className="px-3 pb-0.5 pt-1.5 text-[0.625rem] font-semibold uppercase tracking-wider text-slate-400">{cum.ten}</p>
                    {renderSubLinks(ds.flatMap(v => [
                      { key: v.id, label: v.label.replace(/^Dữ liệu\s+/i, '').replace(/^./, c => c.toUpperCase()), path: v.path },
                      ...(v.id === 'inventory' ? [{ key: 'doi_chieu_nhap_kho', label: 'Đối chiếu nhập kho SAP', path: DOI_CHIEU_NK_PATH }] : []),
                    ]))}
                  </div>
                );
              })}
              {/* Trang dữ liệu mới chưa xếp cụm */}
              {renderSubLinks(groupedViews.filter(v => !CUM_DU_LIEU.some(c => c.ids.includes(v.id)))
                .map(v => ({ key: v.id, label: v.label.replace(/^Dữ liệu\s+/i, ''), path: v.path })))}
            </NavGroup>
          )}

          {/* Vật tư: 1 nhóm gập/mở gom mọi trang liên quan đến vật tư */}
          {vatTuItems.length > 0 && (
            <NavGroup
              icon={<Package size={18} className="shrink-0" />}
              label="Vật tư"
              collapsed={isCollapsed}
              open={isVatTuMenuOpen}
              active={vatTuItems.some(i => i.path === location.pathname)}
              onToggle={makeGroupToggle(isVatTuMenuOpen, setIsVatTuMenuOpen)}
            >
              {renderSubLinks(vatTuItems)}
            </NavGroup>
          )}

          {(vuongMacView || coXuong || coNhapBot) && <TieuDeNhom ten="Ứng dụng" collapsed={isCollapsed} />}
          {vuongMacView && (
            <NavLink
              key={vuongMacView.id}
              to={vuongMacView.path}
              icon={ICON_MAP[vuongMacView.iconName || 'Table']}
              label={vuongMacView.label}
              active={location.pathname === vuongMacView.path}
              onClick={closeMobileSidebar}
              collapsed={isCollapsed}
            />
          )}

          {coXuong && (
            <NavLink
              to="/mra"
              icon={<Hammer size={18} />}
              label="MRA"
              active={location.pathname === '/mra'}
              onClick={closeMobileSidebar}
              collapsed={isCollapsed}
            />
          )}

          {coNhapBot && (
            <NavLink
              to="/nhap-bot"
              icon={<CalendarClock size={18} />}
              label="Nhập BOT"
              active={location.pathname === '/nhap-bot'}
              onClick={closeMobileSidebar}
              collapsed={isCollapsed}
            />
          )}

          {(usersView || canSeeAnySetup) && <TieuDeNhom ten="Quản trị" collapsed={isCollapsed} />}
          {canSeeAnySetup && (
            <NavLink
              to="/setup"
              icon={<Settings size={18} />}
              label="Setup dữ liệu"
              active={location.pathname === '/setup'}
              onClick={closeMobileSidebar}
              collapsed={isCollapsed}
            />
          )}
          {usersView && (
            <NavLink
              key={usersView.id}
              to={usersView.path}
              icon={ICON_MAP[usersView.iconName || 'Table']}
              label={usersView.label}
              active={location.pathname === usersView.path}
              onClick={closeMobileSidebar}
              collapsed={isCollapsed}
            />
          )}
        </nav>

        <div className="p-3 border-t border-slate-200 space-y-0.5">
          {user && (
            <div className={`mb-2 flex items-center gap-3 rounded-xl bg-slate-50 p-2.5 ${isCollapsed ? 'justify-center !gap-0 !bg-transparent !p-0' : ''}`}>
              <div className="w-9 h-9 rounded-full bg-aa-600 flex items-center justify-center text-white font-semibold text-xs shrink-0 cursor-help" title={`Permissions: ${user.permissions.length} views`}>
                {vietTat(user.fullName)}
              </div>
              <div className={`min-w-0 overflow-hidden transition-all duration-300 ${isCollapsed ? 'w-0 opacity-0 hidden' : 'flex-1 opacity-100'}`}>
                <div className="text-sm text-slate-900 font-medium truncate">{user.fullName}</div>
                <div className="text-xs text-slate-500 truncate">
                  {user.role === 'ADMIN' ? 'Admin' : (user.department || 'User')}
                </div>
              </div>
              {!isCollapsed && (
                <button onClick={handleLogoutClick} title="Đăng xuất" aria-label="Đăng xuất"
                  className="shrink-0 rounded-lg p-2 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-600">
                  <LogOut size={18} />
                </button>
              )}
            </div>
          )}

          {user?.role === 'USER' && (
            <button
              onClick={() => { setIsChangePasswordOpen(true); closeMobileSidebar(); }}
              className={`${FOOT_BTN} ${isCollapsed ? 'justify-center !gap-0 mtb:hidden' : ''}`}
              title="Đổi mật khẩu"
            >
              <Key size={18} />
              <span className={`whitespace-nowrap transition-all duration-300 ${isCollapsed ? 'w-0 opacity-0 overflow-hidden' : 'w-auto opacity-100'}`}>Đổi mật khẩu</span>
            </button>
          )}

          <button
            onClick={handleLogoutClick}
            className={`${FOOT_BTN} hover:!text-red-600 hover:!bg-red-50 ${isCollapsed ? 'justify-center !gap-0 mtb:hidden' : 'hidden'}`}
            title="Đăng xuất"
          >
            <LogOut size={18} />
            <span className={`whitespace-nowrap transition-all duration-300 ${isCollapsed ? 'w-0 opacity-0 overflow-hidden' : 'w-auto opacity-100'}`}>Đăng xuất</span>
          </button>

          <button
            onClick={() => { setIsInstallOpen(true); closeMobileSidebar(); }}
            className={`${FOOT_BTN} ${isCollapsed ? 'justify-center !gap-0 mtb:hidden' : ''}`}
            title="Tải ứng dụng điện thoại"
          >
            <Smartphone size={18} />
            <span className={`whitespace-nowrap transition-all duration-300 ${isCollapsed ? 'w-0 opacity-0 overflow-hidden' : 'w-auto opacity-100'}`}>Tải app điện thoại</span>
          </button>

          {hasPermission('data_log') && (
            <button
              onClick={() => { setIsLogOpen(true); closeMobileSidebar(); }}
              className={`${FOOT_BTN} ${isCollapsed ? 'justify-center !gap-0 mtb:hidden' : ''}`}
              title="Nhật ký cập nhật dữ liệu"
            >
              <Clock size={18} />
              <span className={`whitespace-nowrap transition-all duration-300 ${isCollapsed ? 'w-0 opacity-0 overflow-hidden' : 'w-auto opacity-100'}`}>Nhật ký cập nhật</span>
            </button>
          )}

          {duLieuDen && (
            <button
              type="button"
              disabled={!hasPermission('data_log')}
              onClick={() => { setIsLogOpen(true); closeMobileSidebar(); }}
              title={duLieuDen.chiTiet}
              className={`w-full text-[0.8125rem] font-medium text-center transition-all duration-300 pt-2 disabled:cursor-default ${duLieuDen.cu ? 'text-red-600' : 'text-slate-600'} ${isCollapsed ? 'opacity-0 h-0 overflow-hidden' : 'opacity-100'}`}
            >
              Dữ liệu đến {duLieuDen.nhan}
            </button>
          )}

          <button
            onClick={manualRefresh}
            className={`flex items-center justify-center w-full gap-2 py-2 mt-1 bg-wood-600 hover:bg-wood-700 rounded-lg transition-colors text-sm font-medium text-white
             ${loading ? 'opacity-50 cursor-not-allowed' : ''} ${isCollapsed ? 'px-0 !gap-0' : 'px-4'}`}
            disabled={loading}
          >
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
            <span className={`whitespace-nowrap overflow-hidden transition-all duration-300 ${isCollapsed ? 'w-0 opacity-0' : 'w-auto opacity-100'}`}>
              {loading ? 'Đang tải...' : 'Làm mới'}
            </span>
          </button>
        </div>
      </aside>

      <main className="flex-1 flex flex-col min-h-0 pt-14 md:pt-0 h-full overflow-hidden w-full transition-all duration-300 relative">
        {/* ADMIN: báo file công trình lỗi (BÁO CÁO BOT đang dùng số cũ của file đó) */}
        {user?.role === 'ADMIN' && <CanhBaoFileLoi />}
        {error ? (
          <div className="flex flex-col items-center justify-center h-full p-6 text-center">
            <div className="w-14 h-14 bg-red-50 rounded-full flex items-center justify-center mb-4">
              <AlertTriangle className="w-7 h-7 text-red-500" />
            </div>
            <h3 className="text-lg font-semibold text-slate-900 mb-1">Đã xảy ra lỗi</h3>
            <p className="text-sm text-slate-500 max-w-md">{error}</p>
            <button onClick={manualRefresh} className="mt-6 px-5 py-2 bg-wood-600 text-white text-sm font-medium rounded-lg hover:bg-wood-700 transition-colors">Thử lại</button>
          </div>
        ) : (
          /* HIỂN THỊ LUÔN OUTLET (Giao diện trang con), không chặn chờ data nữa.
             Tải file JS của trang (lazy): vòng chờ chỉ trong vùng nội dung, menu / khung giữ nguyên
             (trước dùng Suspense ngoài cùng => mỗi lần đổi trang cả màn hình thành vòng xoay) */
          activeStage ? <ContentLoader label={activeStage.label} /> : (
            <Suspense fallback={<ContentLoader label="Đang mở trang…" />}>
              <Outlet key={refreshKey} context={contextValue} />
            </Suspense>
          )
        )}
      </main>

      {/* Hỏi số liệu (nút tròn góc phải dưới) — tải riêng khi cần */}
      <Suspense fallback={null}><HoiDapPopup /></Suspense>

      {/* Change Password Modal */}
      <ModalShell
        open={isChangePasswordOpen}
        onClose={() => setIsChangePasswordOpen(false)}
        labelledBy="change-password-title"
        overlayClassName="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4"
        panelClassName="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-md overflow-hidden animate-in fade-in zoom-in duration-200 focus:outline-none"
      >
        <div className="px-6 py-4 border-b border-slate-200 flex justify-between items-center">
          <h3 id="change-password-title" className="font-semibold text-slate-900 flex items-center gap-2">
            <Key className="text-slate-500" size={16} />
            Đổi mật khẩu
          </h3>
          <button type="button" onClick={() => setIsChangePasswordOpen(false)} aria-label="Đóng" className="text-slate-400 hover:text-slate-700">
            <X size={18} />
          </button>
        </div>
        <form onSubmit={handleChangePassword} className="p-6 space-y-4">
          <div>
            <label htmlFor="old-password" className="text-xs font-medium text-slate-600 block mb-1.5">Mật khẩu cũ</label>
            <input id="old-password" type="password" autoComplete="current-password" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-wood-600/15 focus:border-wood-600 outline-none" value={oldPassword} onChange={e => setOldPassword(e.target.value)} />
          </div>
          <div>
            <label htmlFor="new-password" className="text-xs font-medium text-slate-600 block mb-1.5">Mật khẩu mới</label>
            <input id="new-password" type="password" autoComplete="new-password" className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:ring-2 focus:ring-wood-600/15 focus:border-wood-600 outline-none" value={newPassword} onChange={e => setNewPassword(e.target.value)} />
          </div>
          <div className="pt-2 flex gap-3">
            <button type="button" onClick={() => setIsChangePasswordOpen(false)} className="flex-1 py-2 text-sm border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 font-medium">Hủy</button>
            <button type="submit" disabled={isChangingPassword} className="flex-1 py-2 text-sm bg-wood-600 text-white rounded-lg hover:bg-wood-700 font-medium flex items-center justify-center gap-2 disabled:opacity-70">
              {isChangingPassword ? <Loader size={16} className="animate-spin" /> : <Check size={16} />} Xác nhận
            </button>
          </div>
        </form>
      </ModalShell>

      {/* Logout Confirmation Modal */}
      <ModalShell
        open={isLogoutConfirmOpen}
        onClose={() => setIsLogoutConfirmOpen(false)}
        labelledBy="logout-confirm-title"
        overlayClassName="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/40 backdrop-blur-sm p-4"
        panelClassName="bg-white rounded-xl shadow-2xl border border-slate-200 w-full max-w-sm overflow-hidden animate-in fade-in zoom-in duration-200 focus:outline-none"
      >
        <div className="relative p-6 text-center">
          <button type="button" onClick={() => setIsLogoutConfirmOpen(false)} aria-label="Đóng" className="absolute right-3 top-3 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700">
            <X size={18} />
          </button>
          <div className="w-11 h-11 bg-red-50 rounded-full flex items-center justify-center mx-auto mb-4">
            <AlertTriangle className="w-5 h-5 text-red-600" />
          </div>
          <h3 id="logout-confirm-title" className="text-base font-semibold text-slate-900 mb-1.5">Xác nhận đăng xuất</h3>
          <p className="text-sm text-slate-500 mb-6">Bạn có chắc chắn muốn đăng xuất khỏi hệ thống?</p>

          <div className="flex gap-3">
            {/* Focus mặc định vào "Hủy bỏ" để lỡ bấm Enter không đăng xuất nhầm */}
            <button type="button" data-autofocus onClick={() => setIsLogoutConfirmOpen(false)} className="flex-1 py-2 text-sm border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 font-medium">Hủy bỏ</button>
            <button type="button" onClick={confirmLogout} className="flex-1 py-2 text-sm bg-red-600 text-white rounded-lg hover:bg-red-700 font-medium">Đăng xuất</button>
          </div>
        </div>
      </ModalShell>

      <InstallMobileAppModal isOpen={isInstallOpen} onClose={() => setIsInstallOpen(false)} />
      <DataUpdateLogModal isOpen={isLogOpen} onClose={() => setIsLogOpen(false)} />
    </div>
  );
};

// ------------------------------------------------------------
// Nhóm menu có thể đóng/mở (dùng cho Công trình, Quản trị, Dữ liệu)
// ------------------------------------------------------------
interface NavGroupProps {
  icon: React.ReactNode;
  label: string;
  tooltip?: string;
  collapsed: boolean;
  open: boolean;
  active: boolean;
  onToggle: () => void;
  children: React.ReactNode;
}

/** Máy tính bảng: tên ngắn dưới biểu tượng của dải menu thu gọn (không có chuột để xem chú thích) */
const TEN_DAI: Record<string, string> = {
  'Tổng quan đơn hàng': 'Đơn hàng', 'Tổng quan công trình': 'Công trình', 'Hồ sơ công trình': 'Hồ sơ CT',
  'Setup dữ liệu': 'Setup', 'Quản trị User': 'User',
};
const NhanDai: React.FC<{ ten: string }> = ({ ten }) => (
  <span className="mt-0.5 hidden w-full truncate text-center text-[0.6875rem] font-medium leading-tight mtb:block">{TEN_DAI[ten] ?? ten}</span>
);

const NavGroup: React.FC<NavGroupProps> = ({ icon, label, tooltip, collapsed, open, active, onToggle, children }) => (
  <div>
    <button
      onClick={onToggle}
      title={collapsed ? (tooltip || label) : undefined}
      className={`flex items-center w-full py-2 rounded-lg text-sm transition-colors duration-150
        ${collapsed ? 'justify-center gap-0 px-2 mtb:flex-col mtb:px-0.5 mtb:py-1.5' : 'gap-3 px-3 mtb:py-2.5'}
        ${active ? 'text-aa-600 font-semibold' : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'}`}
    >
      {icon}
      {collapsed && <NhanDai ten={label} />}
      {/* Thu gọn: bỏ hẳn chữ (flex-1 dù rộng 0 vẫn chiếm chỗ trống, đẩy icon lệch trái) */}
      <span className={`text-left whitespace-nowrap overflow-hidden transition-all duration-300 ${collapsed ? 'hidden' : 'flex-1 w-auto opacity-100'}`}>
        {label}
      </span>
      {!collapsed && (
        <ChevronDown
          size={15}
          className={`transition-transform duration-200 shrink-0 text-slate-400 ${open ? 'rotate-180' : ''}`}
        />
      )}
    </button>

    {!collapsed && (
      <div className={`overflow-hidden transition-all duration-300 ${open ? 'max-h-[2000px] opacity-100 mt-1' : 'max-h-0 opacity-0'}`}>
        <div className="pl-3 ml-5 border-l border-slate-200 space-y-0.5">
          {children}
        </div>
      </div>
    )}
  </div>
);

/** Tiêu đề nhóm trên thanh bên (thu gọn: chỉ 1 vạch ngăn) */
const TieuDeNhom: React.FC<{ ten: string; collapsed: boolean }> = ({ ten, collapsed }) =>
  collapsed
    ? <div className="mx-3 my-2 border-t border-slate-200" aria-hidden />
    : <div className="px-3 pb-1 pt-4 text-[0.6875rem] font-semibold uppercase tracking-wider text-slate-400">{ten}</div>;

interface NavLinkProps {
  to: string;
  icon: React.ReactNode;
  label: string;
  active: boolean;
  onClick: () => void;
  collapsed: boolean;
}

const NavLink: React.FC<NavLinkProps> = ({ to, icon, label, active, onClick, collapsed }) => (
  <Link
    to={to}
    onClick={onClick}
    title={collapsed ? label : undefined}
    className={`flex items-center py-2 rounded-lg text-sm transition-colors duration-150 group relative
      ${collapsed ? 'justify-center gap-0 px-2 mtb:flex-col mtb:px-0.5 mtb:py-1.5' : 'gap-3 px-3 mtb:py-2.5'}
      ${active ? NAV_ACTIVE : NAV_IDLE}
    `}
  >
    <div className="shrink-0">{icon}</div>
    <span className={`whitespace-nowrap overflow-hidden transition-all duration-300 ${collapsed ? 'w-0 opacity-0 mtb:hidden' : 'w-auto opacity-100'}`}>
      {label}
    </span>
    {collapsed && <NhanDai ten={label} />}
    {collapsed && (
      <div className="absolute left-full ml-2 px-2 py-1 bg-slate-800 text-white text-xs rounded opacity-0 group-hover:opacity-100 pointer-events-none whitespace-nowrap z-50 transition-opacity shadow-lg">
        {label}
      </div>
    )}
  </Link>
);

export default App;