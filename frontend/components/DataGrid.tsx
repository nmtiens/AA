import React, { useState, useMemo, useEffect, useRef } from 'react';
import { DataRow, ColumnDefinition, TARGET_COLUMN_NAMES, APP_VIEWS } from '../types';
import { useLocation } from 'react-router-dom';
import { Search, Download, ArrowUpDown, ChevronLeft, ChevronRight, Check, Filter, ChevronDown, XCircle, LayoutTemplate, Sigma } from 'lucide-react';
import { exportToCSV } from '../services/dataService';
import { parseNumber } from './Dashboard/utils/numberParsers';
import { fmtInt } from '../utils/format';
import { tachHuy } from '../utils/tachHuyTong';
import { findColumnKey } from './Dashboard/utils/columnKeyResolver';
import * as bang from './shared/bangBaoCao';
import { hienNgay, laCotSoLuongTien, SO_CHU } from '../utils/hienO';
import { nhanNhomSP, laCotNhomSP, doiNhanXuongChinh } from '../utils/nhanHienThi';

interface DataGridProps {
  data: DataRow[];
  columns: ColumnDefinition[];
  defaultVisibleColumns?: string[];
  filterHeaders?: string[];
  primarySearchColumn?: { header: string; label: string };
  additionalSearchColumns?: { header: string; label: string }[];
  exportFileNamePrefix?: string;
  enableAggregation?: boolean;
}

const ROWS_PER_PAGE = 200;

type AggregationType = 'NONE' | 'SUM' | 'COUNT' | 'DISTINCT_COUNT' | 'AVERAGE';

// --- Helper Functions ---
// Dùng chung hàm đọc số với Dashboard để dòng SUM/AVG của bảng khớp số liệu Dashboard.
// (Hàm riêng cũ đọc "1,000" thành 1 trong khi Dashboard đọc thành 1000.)

// Ô số lẻ: tối đa 2 chữ số thập phân (trước hiện nguyên "4.493795899999999"). Số nguyên (mã HEX, năm…) giữ nguyên.
const fmtSoLe = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });
const hienO = (v: unknown, soLuongTien = false): { text: React.ReactNode; so: boolean } => {
  if (typeof v === 'number') return Number.isInteger(v) && !soLuongTien ? { text: v, so: true } : { text: fmtSoLe.format(v), so: true };
  if (typeof v === 'string') {
    const t = v.trim();
    const ngay = hienNgay(t);
    if (ngay) return { text: ngay, so: true };
    // Số lưu dạng chữ ("2927.0" — cột kiểu text) ở cột số lượng / tiền: hiện như số
    if (soLuongTien && SO_CHU.test(t)) return { text: fmtSoLe.format(Number(t)), so: true };
    if (/^-?\d+\.\d{3,}$/.test(t)) return { text: fmtSoLe.format(Number(t)), so: true };
    return { text: v, so: /^-?[\d,]+(\.\d+)?$/.test(t) };
  }
  return { text: v as React.ReactNode, so: false };
};
/** Sắp xếp: 2 giá trị đều là số (kể cả số lưu dạng chữ) thì so theo số — trước so chuỗi nên "10" < "9" */
const soSanh = (a: unknown, b: unknown): number => {
  const na = typeof a === 'number' ? a : typeof a === 'string' && SO_CHU.test(a.trim()) ? Number(a) : NaN;
  const nb = typeof b === 'number' ? b : typeof b === 'string' && SO_CHU.test(b.trim()) ? Number(b) : NaN;
  if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb;
  return (a as string) < (b as string) ? -1 : (a as string) > (b as string) ? 1 : 0;
};

// Tên cột dữ liệu gốc viết HOA hết ("TRỊ GIÁ ĐƠN HÀNG TỔNG") => viết thường, hoa chữ đầu cho dễ đọc
// Nhãn "XƯỞNG CHÍNH" -> "KHU VỰC SẢN XUẤT" (03/12/2026) kể cả khi trang tự đặt nhãn cột
const tenCot = (label: string) => doiNhanXuongChinh(
  label !== label.toLocaleUpperCase('vi') ? label : label.toLocaleLowerCase('vi').replace(/^\p{L}/u, c => c.toLocaleUpperCase('vi')).replace(/\bhex\b/gi, 'HEX'));
/** Cột phân loại nhóm sản phẩm: ô hiện "G01. BÀN" thay "01. BÀN" (chỉ hiển thị — lọc / sắp xếp vẫn theo giá trị gốc) */
const laCotNhom = (c: { key: string; label?: string }) => laCotNhomSP(c.key) || laCotNhomSP(c.label ?? '');
/** Chỉ đổi ô chữ (ô trống / số giữ nguyên để hiện "—"/định dạng số như cũ) */
const oNhom = (v: unknown) => (typeof v === 'string' ? nhanNhomSP(v) : v);

const formatAggregationValue = (value: number, type: AggregationType): string => {
  if (type === 'COUNT' || type === 'DISTINCT_COUNT') return fmtInt(value);
  // Tổng / Trung bình: cùng kiểu ô số của bảng (tối đa 2 số lẻ)
  return fmtSoLe.format(value);
};

// --- Helper Components ---
// ... existing ExcelColumnFilter ...


const ExcelColumnFilter = ({
  label,
  options,
  selectedValues,
  onChange,
  nhan = (v: string) => v,
}: {
  label: string;
  options: string[];
  selectedValues: string[];
  onChange: (values: string[]) => void;
  /** Chữ hiện của 1 lựa chọn (giá trị lọc giữ gốc) */
  nhan?: (v: string) => string;
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const dropdownRef = useRef<HTMLDivElement>(null);

  // Close when clicking outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filteredOptions = options.filter(opt =>
    opt.toLowerCase().includes(searchTerm.toLowerCase()) || nhan(opt).toLowerCase().includes(searchTerm.toLowerCase())
  );

  const toggleValue = (val: string) => {
    const newSelected = selectedValues.includes(val)
      ? selectedValues.filter(v => v !== val)
      : [...selectedValues, val];
    onChange(newSelected);
  };

  const handleSelectAll = () => {
    if (selectedValues.length === filteredOptions.length && filteredOptions.length > 0) {
      // Deselect all visible
      const visibleSet = new Set(filteredOptions);
      onChange(selectedValues.filter(v => !visibleSet.has(v)));
    } else {
      // Select all visible
      const currentSet = new Set(selectedValues);
      filteredOptions.forEach(opt => currentSet.add(opt));
      onChange(Array.from(currentSet));
    }
  };

  const isAllSelected = filteredOptions.length > 0 && filteredOptions.every(opt => selectedValues.includes(opt));
  const activeCount = selectedValues.length;

  return (
    <div className="relative" ref={dropdownRef}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className={`flex items-center justify-between w-full min-w-[160px] max-w-[200px] px-3 py-2 text-sm border rounded-lg bg-white hover:bg-slate-50 transition-colors ${activeCount > 0 ? 'border-slate-900 ring-1 ring-slate-300' : 'border-slate-300'}`}
      >
        <div className="flex flex-col items-start truncate mr-2">
          <span className="text-[0.6875rem] text-slate-500">{label}</span>
          <span className="truncate font-medium text-slate-700 w-full text-left">
            {activeCount === 0 ? 'Tất cả' : `${activeCount} đã chọn`}
          </span>
        </div>
        <ChevronDown size={14} className="text-slate-400 shrink-0" />
      </button>

      {isOpen && (
        <div className="absolute top-full left-0 mt-1 w-64 bg-white border border-slate-200 rounded-lg shadow-xl z-50 flex flex-col max-h-[400px]">
          <div className="p-2 border-b border-slate-100">
            <input
              type="text"
              placeholder="Tìm kiếm..."
              className="w-full px-2 py-1.5 text-sm border border-slate-200 rounded focus:outline-none focus:border-slate-500 bg-white"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              autoFocus
            />
          </div>
          <div className="p-2 border-b border-slate-100 bg-slate-50">
            <label className="flex items-center gap-2 cursor-pointer text-sm font-medium text-slate-700 hover:text-slate-900">
              <input
                type="checkbox"
                checked={isAllSelected}
                onChange={handleSelectAll}
                className="rounded border-slate-300 accent-slate-900"
              />
              (Chọn tất cả)
            </label>
          </div>
          <div className="flex-1 overflow-y-auto custom-scrollbar p-1">
            {filteredOptions.length === 0 ? (
              <div className="p-2 text-xs text-slate-400 text-center">Không tìm thấy dữ liệu</div>
            ) : (
              filteredOptions.map(opt => (
                <label key={opt} className="flex items-center gap-2 px-2 py-1.5 cursor-pointer hover:bg-slate-50 rounded text-sm text-slate-700">
                  <input
                    type="checkbox"
                    checked={selectedValues.includes(opt)}
                    onChange={() => toggleValue(opt)}
                    className="rounded border-slate-300 accent-slate-900"
                  />
                  <span className="truncate">{nhan(opt)}</span>
                </label>
              ))
            )}
          </div>
          <div className="p-2 border-t border-slate-100 flex justify-end">
            <button
              onClick={() => setIsOpen(false)}
              className="px-3 py-1 bg-slate-900 text-white text-xs rounded hover:bg-slate-700 transition-colors"
            >
              Đóng
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

// --- Main Component ---

const DataGrid: React.FC<DataGridProps> = ({
  data,
  columns,
  defaultVisibleColumns = [],
  filterHeaders = [],
  primarySearchColumn = { header: TARGET_COLUMN_NAMES.HEX, label: 'Mã HEX (Tìm nhiều)' },
  additionalSearchColumns = [],
  exportFileNamePrefix = 'data',
  enableAggregation = false
}) => {
  const { pathname } = useLocation();
  const tenTrang = APP_VIEWS.find(v => v.path === pathname)?.label ?? 'Dữ liệu';
  // State
  const [searchTerm, setSearchTerm] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [sortConfig, setSortConfig] = useState<{ key: string; direction: 'asc' | 'desc' } | null>(null);

  // View Mode State
  const [isDefaultView, setIsDefaultView] = useState(true);

  // Show/Hide Columns State
  const [hiddenColumns, setHiddenColumns] = useState<string[]>([]);
  const [isColumnMenuOpen, setIsColumnMenuOpen] = useState(false);
  const colMenuRef = useRef<HTMLDivElement>(null);

  // Advanced Filters State
  const [primaryFilterValue, setPrimaryFilterValue] = useState('');
  // State for additional search columns (e.g. SỐ PO)
  const [additionalSearchValues, setAdditionalSearchValues] = useState<Record<string, string>>({});
  const [advancedFilters, setAdvancedFilters] = useState<Record<string, string[]>>({});
  // Aggregation State
  const [aggregationSettings, setAggregationSettings] = useState<Record<string, AggregationType>>({});

  // Auto-set Default Aggregations
  useEffect(() => {
    if (columns.length > 0 && enableAggregation) {
      setAggregationSettings(prev => {
        // Only set defaults if state is empty to avoid overwriting user choices
        if (Object.keys(prev).length > 0) return prev;

        const defaults: Record<string, AggregationType> = {};
        columns.forEach(col => {
          const key = col.key;
          const label = col.label?.toUpperCase() || '';
          const keyUpper = key.toUpperCase();

          if (key === TARGET_COLUMN_NAMES.HEX || key === TARGET_COLUMN_NAMES.CONG_TRINH) {
            defaults[key] = 'DISTINCT_COUNT';
          } else if (
            label.includes('GIÁ TRỊ') ||
            label.includes('TRỊ GIÁ') ||
            label.includes('THÀNH TIỀN') ||
            label.includes('SỐ LƯỢNG') ||
            keyUpper.includes('AMOUNT') ||
            keyUpper.includes('VALUE') ||
            keyUpper.includes('QTY') ||
            keyUpper.includes('QUANTITY')
          ) {
            defaults[key] = 'SUM';
          }
        });
        return defaults;
      });
    }
  }, [columns, enableAggregation]);

  // Generate a stable hash/string for defaultVisibleColumns to avoid infinite loop
  const defaultColsHash = defaultVisibleColumns ? defaultVisibleColumns.join(',') : '';

  // Apply default columns on initial load if columns exist
  useEffect(() => {
    if (columns.length > 0 && isDefaultView) {
      applyDefaultView();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [columns.length, defaultColsHash, isDefaultView]);

  const applyDefaultView = () => {
    setIsDefaultView(true);

    // If no default columns provided, show all
    if (!defaultVisibleColumns || defaultVisibleColumns.length === 0) {
      setHiddenColumns([]);
      return;
    }

    // Find all columns that are NOT in the default list
    const allColumnKeys = columns.map(c => c.key);

    const columnsToHide = allColumnKeys.filter(key => {
      const normalizedKey = key.replace(/\n/g, ' ').trim();
      // Check loosely against the default list
      return !defaultVisibleColumns.some(def => def === key || def.replace(/\n/g, ' ').trim() === normalizedKey);
    });
    setHiddenColumns(columnsToHide);
  };

  // Manual toggle switches off default view mode
  const toggleColumnVisibility = (key: string) => {
    if (isDefaultView) {
      setIsDefaultView(false);
    }
    const newHidden = hiddenColumns.includes(key)
      ? hiddenColumns.filter(k => k !== key)
      : [...hiddenColumns, key];
    setHiddenColumns(newHidden);
  };

  // Close Column Menu on click outside
  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (colMenuRef.current && !colMenuRef.current.contains(event.target as Node)) {
        setIsColumnMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // --- Identify Key Columns ---
  const getColumnKey = (exactName: string) => {
    return columns.find(c => c.key === exactName)?.key || '';
  };

  const primaryKey = useMemo(() => getColumnKey(primarySearchColumn.header), [columns, primarySearchColumn.header]);

  // --- Extract Unique Options for Excel Filters ---
  const getUniqueOptions = (key: string) => {
    if (!key) return [];
    const set = new Set(data.map(d => String(d[key] || '').trim()).filter(Boolean));
    return Array.from(set).sort();
  };

  // --- Data Processing ---
  const visibleColumns = useMemo(() => {
    if (isDefaultView && defaultVisibleColumns.length > 0) {
      // In default view, we enforce the specific order and visibility
      const orderedCols: ColumnDefinition[] = [];
      defaultVisibleColumns.forEach(defKey => {
        const match = columns.find(c => c.key === defKey || c.key.replace(/\n/g, ' ').trim() === defKey.replace(/\n/g, ' ').trim());
        if (match) orderedCols.push(match);
      });
      return orderedCols;
    }
    // In custom view or empty default, we use CSV order but respect hidden columns
    return columns.filter(c => !hiddenColumns.includes(c.key));
  }, [columns, hiddenColumns, isDefaultView, defaultVisibleColumns]);

  const processedData = useMemo(() => {
    let result = [...data];

    // 1. Global Search
    if (searchTerm) {
      const lowerTerm = searchTerm.toLowerCase();
      result = result.filter(row =>
        visibleColumns.some(col => {
          const v = String(row[col.key] || '');
          // Ô ngày hiện dd/mm/yyyy => gõ "21/11/2026" cũng tìm được (dữ liệu gốc dạng 2026-11-21)
          return v.toLowerCase().includes(lowerTerm) || (hienNgay(v) ?? '').includes(lowerTerm);
        })
      );
    }

    // 2. Primary Filter (Multi-search)
    if (primaryFilterValue && primaryKey) {
      const tokens = primaryFilterValue.toLowerCase().split(/[\s,]+/).filter(t => t.trim().length > 0);
      if (tokens.length > 0) {
        result = result.filter(row => {
          const val = String(row[primaryKey] || '').toLowerCase();
          return tokens.some(token => val.includes(token));
        });
      }
    }

    // 3. Additional Search Columns (Multi-search)
    additionalSearchColumns.forEach(colConfig => {
      const term = String(additionalSearchValues[colConfig.header] || '');
      const colKey = getColumnKey(colConfig.header);
      if (term && colKey) {
        const tokens = term.toLowerCase().split(/[\s,]+/).filter(t => t.trim().length > 0);
        if (tokens.length > 0) {
          result = result.filter(row => {
            const val = String(row[colKey] || '').toLowerCase();
            return tokens.some(token => val.includes(token));
          });
        }
      }
    });

    // 4. Dynamic Excel Filters
    Object.entries(advancedFilters).forEach(([header, selectedValues]) => {
      // Safe access to array property
      const safeSelectedValues = selectedValues as unknown as string[];
      if (Array.isArray(safeSelectedValues) && safeSelectedValues.length > 0) {
        const key = getColumnKey(header);
        if (key) {
          result = result.filter(row => safeSelectedValues.includes(String(row[key] || '').trim()));
        }
      }
    });

    // 5. Sort
    if (sortConfig) {
      result.sort((a, b) => {
        const valA = a[sortConfig.key];
        const valB = b[sortConfig.key];
        if (valA === valB) return 0;
        if (valA === null || valA === undefined) return 1;
        if (valB === null || valB === undefined) return -1;
        const comparison = soSanh(valA, valB);
        return sortConfig.direction === 'asc' ? comparison : -comparison;
      });
    }

    return result;
  }, [data, visibleColumns, searchTerm, primaryFilterValue, additionalSearchValues, advancedFilters, sortConfig, primaryKey, additionalSearchColumns]);

  const cotSoLuongTien = useMemo(() => new Set(columns.filter(c => laCotSoLuongTien(c.key, c.label)).map(c => c.key)), [columns]);
  // Tổng tiền bỏ dòng HỦY, hiện riêng 1 dòng; bảng không có cột Tình trạng IPO thì xét cột Trạng thái (bảng vật tư: '4.HỦY'
  // — rà soát 23/11/2026: 2.437 dòng HỦY từng bị cộng vào tổng Thành tiền), không có cả hai thì không đổi
  const ipoKey = useMemo(() => findColumnKey(columns, 'tinh_trang_ipo') || findColumnKey(columns, 'trang_thai'), [columns]);
  const tongHuy = (col: ColumnDefinition, type: AggregationType) => {
    if (type !== 'SUM') return 0;
    return tachHuy(processedData, ipoKey, col.key, col.label).huy.reduce((a, r) => a + parseNumber(r[col.key]), 0);
  };
  const huyTheoCot = enableAggregation ? visibleColumns.map(col => tongHuy(col, aggregationSettings[col.key] || 'NONE')) : [];

  // Calculate Aggregation
  const getAggregationResult = (col: ColumnDefinition, type: AggregationType) => {
    if (type === 'NONE') return null;

    const colKey = col.key;
    // Đếm giữ mọi dòng, Tổng và Trung bình tiền bỏ HỦY
    const rows = type === 'SUM' || type === 'AVERAGE' ? tachHuy(processedData, ipoKey, colKey, col.label).tinh : processedData;
    const values = rows.map(row => row[colKey]);

    if (type === 'COUNT') {
      return values.length;
    }

    // Ô trống (null / "") không tính — trước "undefined" / "" bị đếm là 1 giá trị và kéo trung bình xuống
    const filled = values.filter(v => v !== null && v !== undefined && String(v).trim() !== '');
    // Trung bình chỉ tính ô có số (ô "-", "LẤY"… không phải 0)
    const numericCells = filled.filter(v => typeof v === 'number' || /\d/.test(String(v)));

    if (type === 'DISTINCT_COUNT') {
      return new Set(filled.map(v => String(v).trim())).size;
    }

    // For Sum and Average, we need numbers
    if (type === 'SUM' || type === 'AVERAGE') {
      const numbers = (type === 'AVERAGE' ? numericCells : filled).map(v => parseNumber(v));
      const sum = numbers.reduce((a, b) => a + b, 0);

      if (type === 'SUM') return sum;
      if (type === 'AVERAGE') return numbers.length > 0 ? sum / numbers.length : 0;
    }

    return 0;
  };

  // --- Pagination ---
  const totalPages = Math.ceil(processedData.length / ROWS_PER_PAGE);
  const paginatedData = processedData.slice(
    (currentPage - 1) * ROWS_PER_PAGE,
    currentPage * ROWS_PER_PAGE
  );

  const handleSort = (key: string) => {
    let direction: 'asc' | 'desc' = 'asc';
    if (sortConfig && sortConfig.key === key && sortConfig.direction === 'asc') {
      direction = 'desc';
    }
    setSortConfig({ key, direction });
  };

  const handleExport = () => {
    const fileName = `${exportFileNamePrefix}_${new Date().toISOString().split('T')[0]}.csv`;
    // Export only visible columns
    const exportData = processedData.map(row => {
      const newRow: Record<string, any> = {};
      visibleColumns.forEach(col => {
        newRow[doiNhanXuongChinh(col.label)] = laCotNhom(col) ? oNhom(row[col.key]) : row[col.key];
      });
      return newRow;
    });
    exportToCSV(exportData, fileName);
  };

  const clearAllFilters = () => {
    setSearchTerm('');
    setPrimaryFilterValue('');
    setAdditionalSearchValues({});
    setAdvancedFilters({});
  };

  // Reset page when filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [searchTerm, primaryFilterValue, additionalSearchValues, advancedFilters]);

  return (
    <div className="flex h-full flex-col bg-[#f5f6f8] p-4 md:p-6">
    {/* Tiêu đề trang: tên trang dữ liệu (theo đường dẫn) + số dòng đang xem */}
    <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <h1 className="page-title">{tenTrang}</h1>
      <span className="text-sm text-slate-500">
        {fmtInt(processedData.length)} dòng{processedData.length !== data.length ? ` / ${fmtInt(data.length)} (đang lọc)` : ''}
      </span>
    </div>
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white">
      {/* Toolbar */}
      <div className="p-3 border-b border-slate-200 flex flex-col md:flex-row mtb:flex-wrap gap-3 justify-between items-center">

        {/* Left: Search & Filters */}
        <div className="flex flex-col md:flex-row mtb:flex-wrap gap-2 w-full md:w-auto items-center">
          {/* Primary Search */}
          <div className="relative w-full md:w-64">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
            <input
              type="text"
              placeholder={doiNhanXuongChinh(primarySearchColumn.label)}
              className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-slate-500"
              value={primaryFilterValue}
              onChange={e => setPrimaryFilterValue(e.target.value)}
            />
          </div>

          {/* Additional Search Columns */}
          {additionalSearchColumns.map((colConfig, idx) => (
            <div key={idx} className="relative w-full md:w-48">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
              <input
                type="text"
                placeholder={doiNhanXuongChinh(colConfig.label)}
                className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-slate-500"
                value={additionalSearchValues[colConfig.header] || ''}
                onChange={e => setAdditionalSearchValues(prev => ({ ...prev, [colConfig.header]: e.target.value }))}
              />
            </div>
          ))}

          {/* Global Search */}
          <div className="relative w-full md:w-64">
            <Filter className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
            <input
              type="text"
              placeholder="Lọc trong bảng..."
              className="w-full pl-9 pr-4 py-2 border border-slate-200 rounded-lg text-sm focus:outline-none focus:border-slate-500"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
            />
          </div>

          {/* Clear Filters Button */}
          {(searchTerm || primaryFilterValue || Object.keys(additionalSearchValues).some(k => additionalSearchValues[k]) || Object.keys(advancedFilters).some(k => advancedFilters[k]?.length > 0)) && (
            <button
              onClick={clearAllFilters}
              className="p-2 text-red-500 hover:bg-red-50 rounded-lg border border-red-100 transition-colors"
              title="Xóa tất cả bộ lọc"
            >
              <XCircle size={18} />
            </button>
          )}
        </div>

        {/* Right: Actions */}
        <div className="flex gap-2 mtb:ml-auto mtb:flex-wrap mtb:justify-end">
          {/* Dynamic Column Filters (Excel-style) */}
          {filterHeaders.map(header => {
            // Ensure unique key for dropdown, fallback to header name
            const key = header;
            // Only render if column exists in data
            const colKey = getColumnKey(header);
            if (!colKey) return null;
            const cot = columns.find(c => c.key === colKey);

            return (
              <ExcelColumnFilter
                key={key}
                label={tenCot(cot?.label ?? header)}
                options={getUniqueOptions(colKey)}
                nhan={laCotNhom(cot ?? { key: colKey, label: header }) ? nhanNhomSP : undefined}
                selectedValues={advancedFilters[header] || []}
                onChange={(vals) => setAdvancedFilters(prev => ({ ...prev, [header]: vals }))}
              />
            );
          })}

          {/* Column Visibility Menu */}
          <div className="relative" ref={colMenuRef}>
            <button
              onClick={() => setIsColumnMenuOpen(!isColumnMenuOpen)}
              className="flex items-center gap-2 px-3 py-2 bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors"
            >
              <LayoutTemplate size={16} />
              <span className="hidden sm:inline text-sm font-medium">Cột</span>
            </button>

            {isColumnMenuOpen && (
              <div className="absolute right-0 top-full mt-2 w-64 bg-white border border-slate-200 rounded-xl shadow-xl z-50 flex flex-col max-h-[400px]">
                <div className="p-3 border-b border-slate-100 bg-slate-50 rounded-t-xl flex justify-between items-center">
                  <h4 className="font-bold text-sm text-slate-700">Hiển thị cột</h4>
                  <button
                    onClick={applyDefaultView}
                    className="text-[0.625rem] text-blue-600 hover:underline font-medium"
                  >
                    Mặc định
                  </button>
                </div>
                <div className="flex-1 overflow-y-auto custom-scrollbar p-2 space-y-1">
                  {columns.map(col => (
                    <label key={col.key} className="flex items-center gap-2 px-2 py-1.5 hover:bg-slate-50 rounded cursor-pointer">
                      <div className={`w-4 h-4 rounded border flex items-center justify-center transition-colors ${!hiddenColumns.includes(col.key) ? 'bg-slate-900 border-slate-900 text-white' : 'border-slate-300'}`}>
                        {!hiddenColumns.includes(col.key) && <Check size={12} />}
                      </div>
                      <input
                        type="checkbox"
                        className="hidden"
                        checked={!hiddenColumns.includes(col.key)}
                        onChange={() => toggleColumnVisibility(col.key)}
                      />
                      <span className="text-sm text-slate-700 truncate">{tenCot(col.label)}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>

          <button
            onClick={handleExport}
            className="flex items-center gap-2 px-3 py-2 bg-white border border-slate-300 text-slate-700 rounded-lg hover:bg-slate-50 transition-colors"
          >
            <Download size={16} />
            <span className="hidden sm:inline text-sm font-medium">Xuất CSV</span>
          </button>
        </div>
      </div>

      {/* Table Area */}
      <div className={`${bang.khung} flex-1`}>
        <table className={`${bang.table} text-left min-w-[1000px]`}>
          <thead className={bang.thead}>
            <tr>
              <th className={`${bang.thC} w-12`}>#</th>
              {visibleColumns.map(col => (
                <th
                  key={col.key}
                  className={`${bang.thB} whitespace-nowrap cursor-pointer hover:bg-emerald-200 transition-colors group`}
                  onClick={() => handleSort(col.key)}
                >
                  <div className="flex items-center gap-1" title={tenCot(col.label)}>
                    {tenCot(col.label)}
                    <ArrowUpDown size={12} className={`transition-colors ${sortConfig?.key === col.key ? 'text-slate-900' : 'text-slate-500 group-hover:text-slate-700'}`} />
                    {enableAggregation && (
                      <span className="relative ml-auto inline-flex" onClick={(e) => e.stopPropagation()} title="Phép tính dòng tổng">
                        <Sigma size={13} className={aggregationSettings[col.key] && aggregationSettings[col.key] !== 'NONE' ? 'text-slate-900' : 'text-slate-500'} />
                        <select
                          aria-label={`Phép tính cột ${tenCot(col.label)}`}
                          className="absolute inset-0 w-full cursor-pointer opacity-0"
                          value={aggregationSettings[col.key] || 'NONE'}
                          onChange={(e) => setAggregationSettings(prev => ({ ...prev, [col.key]: e.target.value as AggregationType }))}
                        >
                          <option value="NONE">Không tính</option>
                          <option value="SUM">Tổng</option>
                          <option value="COUNT">Đếm dòng</option>
                          <option value="DISTINCT_COUNT">Đếm khác nhau</option>
                          <option value="AVERAGE">Trung bình</option>
                        </select>
                      </span>
                    )}
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="bg-white">
            {paginatedData.length > 0 ? (
              paginatedData.map((row, index) => (
                <tr key={index} className="hover:bg-slate-50 transition-colors">
                  <td className={`${bang.tdSo} text-slate-500`}>
                    {(currentPage - 1) * ROWS_PER_PAGE + index + 1}
                  </td>
                  {visibleColumns.map(col => {
                    const o = hienO(laCotNhom(col) ? oNhom(row[col.key]) : row[col.key], cotSoLuongTien.has(col.key));
                    return (
                      <td key={col.key} className={o.so ? bang.tdSo : `${bang.tdB} whitespace-nowrap`}>
                        {o.text}
                      </td>
                    );
                  })}
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={visibleColumns.length + 1} className="px-6 py-12 text-center text-slate-400">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <Search size={32} className="opacity-20" />
                    <p>Không tìm thấy dữ liệu phù hợp.</p>
                  </div>
                </td>
              </tr>
            )}
          </tbody>

          {/* Aggregation Footer */}
          {enableAggregation && (
            <tfoot className={bang.tfoot}>
              {huyTheoCot.some(Boolean) && (
                <tr className="text-slate-700 [&_td]:!bottom-[2.35rem] [&_td]:!bg-slate-100">
                  <td className={bang.tdSo}>HỦY</td>
                  {visibleColumns.map((col, i) => (
                    <td key={col.key} className={bang.tdSo}>{huyTheoCot[i] ? formatAggregationValue(huyTheoCot[i], 'SUM') : ''}</td>
                  ))}
                </tr>
              )}
              <tr>
                <td className={bang.tdSo}>TỔNG</td>
                {visibleColumns.map(col => {
                  const type = aggregationSettings[col.key] || 'NONE';
                  const result = getAggregationResult(col, type);

                  return (
                    <td key={col.key} className={bang.tdSo}>
                      {type !== 'NONE' && result !== null ? formatAggregationValue(result, type) : ''}
                    </td>
                  );
                })}
              </tr>
            </tfoot>
          )}
        </table>
      </div>

      {/* Footer / Pagination */}
      <div className="mtb:pr-20 px-4 py-3 border-t border-slate-200 flex flex-col sm:flex-row justify-between items-center gap-4">
        <div className="text-xs text-slate-500">
          Hiển thị <span className="font-bold text-slate-700">{processedData.length > 0 ? (currentPage - 1) * ROWS_PER_PAGE + 1 : 0}</span> đến <span className="font-bold text-slate-700">{Math.min(currentPage * ROWS_PER_PAGE, processedData.length)}</span> trong tổng số <span className="font-bold text-slate-700">{processedData.length}</span> dòng
        </div>

        {totalPages > 1 && (
          <div className="flex items-center gap-2">
            <button
              onClick={() => setCurrentPage(prev => Math.max(prev - 1, 1))}
              disabled={currentPage === 1}
              className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors text-slate-600"
            >
              <ChevronLeft size={16} />
            </button>
            <div className="text-xs font-medium text-slate-700 bg-white border border-slate-200 px-3 py-2 rounded-lg">
              Trang {currentPage} / {totalPages}
            </div>
            <button
              onClick={() => setCurrentPage(prev => Math.min(prev + 1, totalPages))}
              disabled={currentPage === totalPages}
              className="p-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed transition-colors text-slate-600"
            >
              <ChevronRight size={16} />
            </button>
          </div>
        )}
      </div>
    </div>
    </div>
  );
};

export default DataGrid;