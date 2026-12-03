import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Eye, X, ChevronLeft, ChevronRight, ChevronDown, ChevronRight as ChevronRightIcon, Download } from 'lucide-react';
import { exportDetailRowsToCsv } from '../../utils/csvExport';
import { ModalColumnSetupButton } from '../../../Construction/utils/ModalColumnSetupButton';
import { resolveVisibleModalColumns, ModalColumnDef, getFrozenColumns } from '../../../Construction/utils/tableColumnConfig';
import { fmtInt, fmtQty, fmtTy } from '../../../../utils/format';
import { ModalShell } from '../../../shared/ModalShell';
import * as bang from '../../../shared/bangBaoCao';
import { resolveColumnLabel } from '../../../../services/dataService';
import { laCotNhomSP, nhanNhomSP } from '../../../../utils/nhanHienThi';

const ROWS_PER_PAGE = 200;

// Cột dùng để gom nhóm — nếu tồn tại trong danh sách columns thì bật chế độ group,
// nếu không có (một số bảng chi tiết khác không có HEX) thì fallback về hiển thị phẳng như cũ.
const GROUP_BY_COLUMN = 'hex';

// Các cột CỘNG DỒN khi gom nhóm: số lượng + thành tiền / giá trị của từng dòng (nhiều lần nhập / xuất / lô tồn của
// cùng 1 HEX). Trị giá đơn hàng là của cả hạng mục (lặp lại mỗi dòng) nên KHÔNG cộng.
const isSumColumn = (col: string) => /^so_luong/.test(col) || /^thanh_tien/.test(col) || /^tri_gia/.test(col) || col === 'gia_tri';

interface DetailDataModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  accentColor: string; // mã màu hex dùng cho icon + nút xuất CSV (theme.bar)
  rows: Record<string, any>[];
  columns: string[];
  loading: boolean;
  truncated: boolean;
  fileName?: string; // tên file CSV khi xuất
  // ✅ MỚI: id cấu hình cột riêng cho từng bảng dữ liệu (Sản xuất, Đơn hàng...).
  // Modal này được dùng chung cho nhiều bảng khác nhau (columns đổi theo props),
  // nên mỗi nơi gọi modal nên truyền 1 modalId cố định, riêng biệt (ví dụ trùng
  // với id trong CONFIGURABLE_TABLES: 'production', 'order'...) để cấu hình
  // Setup cột của bảng này không bị lẫn với bảng khác. Nếu không truyền, tự
  // suy ra 1 id ổn định từ fileName/title (kém ổn định hơn khi đổi ngôn ngữ
  // tiêu đề, nên khuyến khích luôn truyền modalId tường minh).
  modalId?: string;
  /** Cột gom nhóm + tên đơn vị đếm ở đầu / cuối bảng. Mặc định theo hạng mục (hex); tồn kho đếm theo mã ID SAP */
  groupBy?: { col: string; label: string };
}

interface GroupedRow {
  key: string;
  rows: Record<string, any>[]; // các dòng gốc thuộc nhóm này
  merged: Record<string, any>; // dòng đại diện đã gộp, dùng để hiển thị ở hàng cha
}

// Cột tiền (gốc triệu đồng) -> hiển thị Tỷ, 2 số lẻ. Xuất CSV vẫn giữ số gốc.
const MONEY_COLUMN_RE = /^(tri_gia|thanh_tien|gia_tri)/;
const isMoneyColumn = (col: string) => MONEY_COLUMN_RE.test(col);
// Tên cột tiếng Việt có dấu — dùng chung bảng tên cột của các trang dữ liệu (services/dataService)
const formatColumnLabel = (col: string) =>
  resolveColumnLabel(col) + (isMoneyColumn(col) ? ' (TỶ)' : '');
// Ngày "2026-10-10" (kể cả "… 00:00:00" / "…T00:00:00.000Z") -> "10/10/2026" như mọi nơi khác trên web; ngày giờ đầy đủ
// -> "10/10/2026 14:30" giờ VN. Chỉ đổi cách HIỂN THỊ, xuất CSV vẫn giữ giá trị gốc.
const NGAY_RE = /^(\d{4})-(\d{2})-(\d{2})(?:[ T]00:00(?::00(?:\.0+)?)?Z?)?$/;
const NGAY_GIO_RE = /^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}/;
const formatNgay = (s: string): string | null => {
  const m = NGAY_RE.exec(s);
  if (m) return `${m[3]}/${m[2]}/${m[1]}`;
  if (NGAY_GIO_RE.test(s)) {
    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) {
      // Giờ VN (UTC+7), ghép tay để luôn là "ngày giờ" (vi-VN tự đặt giờ lên trước)
      const v = new Date(d.getTime() + 7 * 3600_000).toISOString();
      return `${v.slice(8, 10)}/${v.slice(5, 7)}/${v.slice(0, 4)} ${v.slice(11, 16)}`;
    }
  }
  return null;
};
// Cột MÃ / số thứ tự thời gian: giữ nguyên chữ số, không thêm dấu phân cách nghìn (HEX "251.012.933", năm "2.026" là sai)
const MA_COLUMN_RE = /^(hex|ma_|id|id_|so_pr|so_po|so_phieu|so_ipo|lenh_|pr_line|plant|sloc|nam|thang|ngay|tuan)(_|$)/;
/** Cột số căn giữa: cột cộng được, cột tiền */
const isSoCol = (col: string) => isSumColumn(col) || isMoneyColumn(col);
const formatCellValue = (v: any, col?: string) => {
  if (v === null || v === undefined) return '';
  // Nhóm sản phẩm hiện "G01. BÀN" (giá trị gốc "01. BÀN" giữ nguyên để gom nhóm / xuất)
  if (col && laCotNhomSP(col)) return nhanNhomSP(v);
  // Cột số: 0 để trống như mọi bảng báo cáo
  if (col && isSoCol(col) && v !== '' && Number(v) === 0) return '';
  if (col && isMoneyColumn(col) && v !== '' && Number.isFinite(Number(v))) return fmtTy(Number(v));
  if (col && MA_COLUMN_RE.test(col) && typeof v === 'number') return Number.isInteger(v) ? String(v) : String(Math.round(v));
  if (typeof v === 'number') return fmtQty(v);
  if (typeof v === 'string') { const ngay = formatNgay(v.trim()); if (ngay) return ngay; }
  return String(v);
};

// Chuyển 1 chuỗi bất kỳ (fileName/title) thành slug an toàn để dùng làm modalId
// khi component gọi modal này không truyền modalId tường minh.
const slugify = (s: string) =>
  s
    .toString()
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

/** Dòng TỔNG cộng toàn bộ dòng đã tải, không theo trang */
const tongCot = (rows: Record<string, any>[], col: string) => rows.reduce((s, r) => s + (Number(r[col]) || 0), 0);

// Gộp nhiều dòng có cùng giá trị GROUP_BY_COLUMN thành 1 dòng đại diện:
// - Cột số lượng / thành tiền / giá trị (isSumColumn) => cộng dồn
// - Cột khác: nếu tất cả dòng con giống nhau thì giữ nguyên giá trị đó,
//   nếu khác nhau thì hiển thị "Nhiều giá trị" để không đánh lừa người xem.
// ✅ LƯU Ý: luôn gộp trên TOÀN BỘ `columns` gốc (không phải danh sách cột đang
// hiển thị sau khi setup), để dữ liệu merge luôn đúng dù Admin có ẩn bớt cột
// nào đó khỏi giao diện.
function buildGroups(rows: Record<string, any>[], columns: string[], groupCol: string): GroupedRow[] {
  const map = new Map<string, Record<string, any>[]>();
  const order: string[] = [];

  rows.forEach((row, i) => {
    // Dòng trống cột gom nhóm không gộp chung 1 nhóm rỗng — mỗi dòng 1 nhóm
    const key = String(row[groupCol] ?? '').trim() || `#${i}`;
    if (!map.has(key)) {
      map.set(key, []);
      order.push(key);
    }
    map.get(key)!.push(row);
  });

  return order.map((key) => {
    const groupRows = map.get(key)!;
    const merged: Record<string, any> = {};

    for (const col of columns) {
      if (col === groupCol) {
        merged[col] = groupRows[0][col] ?? '';
        continue;
      }
      if (isSumColumn(col)) {
        merged[col] = groupRows.reduce((sum, r) => sum + (Number(r[col]) || 0), 0);
        continue;
      }
      const firstVal = groupRows[0][col];
      const allSame = groupRows.every((r) => r[col] === firstVal);
      merged[col] = allSame ? firstVal : '— Nhiều giá trị —';
    }

    return { key, rows: groupRows, merged };
  });
}

export default function DetailDataModal({
  open, onClose, title, accentColor, rows, columns, loading, truncated, fileName, modalId,
  groupBy = { col: GROUP_BY_COLUMN, label: 'hạng mục' },
}: DetailDataModalProps) {
  const groupCol = groupBy.col;
  const [page, setPage] = useState(1);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const canGroup = columns.includes(groupCol);

  // Reset về trang 1 + đóng hết các nhóm đang mở mỗi khi mở modal hoặc đổi tiêu đề (xem số khác).
  // Cùng 1 số được làm mới ngầm (chỉ rows đổi) thì giữ nguyên trang và nhóm đang mở.
  useEffect(() => {
    setPage(1);
    setExpanded(new Set());
  }, [title, open]);

  // ==== Setup cột hiển thị (chỉ Admin) — chọn/ẩn + kéo-thả sắp xếp thứ tự cột.
  // Vì modal này dùng chung cho nhiều bảng dữ liệu khác nhau (columns đổi theo
  // props mỗi lần mở), effectiveModalId đảm bảo mỗi bảng có 1 cấu hình riêng. ====
  const [cfgVersion, setCfgVersion] = useState(0);

  const effectiveModalId = modalId || `modal_detail_${slugify(fileName || title || 'chung')}`;

  const OPTIONAL_COLUMNS: ModalColumnDef[] = useMemo(
    () => columns.map((col) => ({ key: col, label: formatColumnLabel(col) })),
    [columns]
  );

  const visibleCols = useMemo(
    () => resolveVisibleModalColumns(effectiveModalId, OPTIONAL_COLUMNS),
    [effectiveModalId, OPTIONAL_COLUMNS, cfgVersion]
  );

  // ✅ Thứ tự + tập cột thực tế cần hiển thị trong bảng/CSV — lấy trực tiếp từ
  // visibleCols (đã được resolveVisibleModalColumns sắp xếp đúng theo cấu hình
  // Admin đã lưu/kéo-thả). Nếu chưa từng setup, mặc định hiện đủ theo `columns`.
  const orderedColumns = useMemo(
    () => visibleCols.map((c) => c.key),
    [visibleCols]
  );

  // ==== Ghim cột (Setup cột → ghim): trước đây chỉ lưu cấu hình mà bảng không áp => cuộn ngang mất STT/HEX.
  // frozenColumns GỒM 2 cột cố định của nút Setup (STT + cột mở nhóm); phần dư = số cột dữ liệu đầu được ghim.
  // Độ rộng cột tự co theo dữ liệu nên đo thật ở dòng tiêu đề rồi đặt left cho từng cột ghim.
  const dauCot = canGroup ? 2 : 1;
  const soCotGhim = useMemo(() => {
    const f = getFrozenColumns(effectiveModalId);
    if (f <= 0) return 0;
    if (f === 1) return 1;
    return Math.min(dauCot + (f - 2), dauCot + Math.max(orderedColumns.length - 1, 0)); // chừa ít nhất 1 cột cuộn
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [effectiveModalId, cfgVersion, dauCot, orderedColumns.length]);
  const hangTieuDe = useRef<HTMLTableRowElement>(null);
  const [leCot, setLeCot] = useState<number[]>([]);
  useLayoutEffect(() => {
    const tr = hangTieuDe.current;
    const moi: number[] = [];
    if (tr && soCotGhim) {
      const ths = Array.from(tr.children) as HTMLElement[];
      // khung cuộn có lề trái (px-4): sticky tính từ mép trong lề => trừ lề để cột ghim che kín, không lộ chữ cột khác
      const khung = tr.closest('.overflow-auto');
      let x = khung ? -parseFloat(getComputedStyle(khung).paddingLeft || '0') : 0;
      for (let i = 0; i < soCotGhim && i < ths.length; i++) { moi.push(x); x += ths[i].getBoundingClientRect().width; }
    }
    setLeCot(cu => (cu.length === moi.length && cu.every((v, i) => Math.abs(v - moi[i]) < 0.5) ? cu : moi));
  });
  /** class + style ghim cho ô ở vị trí i (0 = STT); bg phải đặc để che nội dung cuộn qua */
  const ghim = (i: number, bg = 'bg-white', z = 'z-10') => (i < leCot.length
    ? { cls: ` sticky ${z} ${bg}${i === leCot.length - 1 ? ' shadow-[2px_0_3px_-1px_rgba(0,0,0,0.18)]' : ''}`, st: { left: leCot[i] } }
    : { cls: '', st: undefined });

  const groups = useMemo(
    () => (canGroup ? buildGroups(rows, columns, groupCol) : []),
    [rows, columns, canGroup, groupCol]
  );

  // Khi có group: phân trang theo SỐ NHÓM (khớp với số lượng HEX hiển thị ngoài biểu đồ).
  // Khi không group: giữ nguyên hành vi cũ, phân trang theo số dòng gốc.
  const totalUnits = canGroup ? groups.length : rows.length;
  const totalPages = Math.max(1, Math.ceil(totalUnits / ROWS_PER_PAGE));
  useEffect(() => { setPage(p => Math.min(p, totalPages)); }, [totalPages]);

  const pagedGroups = useMemo(() => {
    if (!canGroup) return [];
    const start = (page - 1) * ROWS_PER_PAGE;
    return groups.slice(start, start + ROWS_PER_PAGE);
  }, [groups, page, canGroup]);

  const pagedRows = useMemo(() => {
    if (canGroup) return [];
    const start = (page - 1) * ROWS_PER_PAGE;
    return rows.slice(start, start + ROWS_PER_PAGE);
  }, [rows, page, canGroup]);

  if (!open) return null;

  const startIdx = totalUnits === 0 ? 0 : (page - 1) * ROWS_PER_PAGE + 1;
  const endIdx = Math.min(page * ROWS_PER_PAGE, totalUnits);

  const toggleGroup = (key: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  // ✅ Xuất CSV theo đúng tập + thứ tự cột đang hiển thị (orderedColumns), để
  // file tải về khớp với những gì đang thấy trên màn hình.
  const handleExportCsv = () => {
    exportDetailRowsToCsv(fileName ?? 'chi_tiet', orderedColumns, rows);
  };

  return (
    <ModalShell
      open={open}
      onClose={onClose}
      labelledBy="detail-data-title"
      overlayClassName="fixed inset-0 z-[999] bg-black/40 flex items-center justify-center p-4"
      panelClassName="bg-white rounded-xl shadow-xl w-full max-w-[95vw] xl:max-w-[1600px] h-[92vh] flex flex-col focus:outline-none"
    >
      <div className="flex min-h-0 flex-1 flex-col" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-3 border-b border-slate-100 shrink-0">
          <h3 id="detail-data-title" className="font-bold text-slate-700 flex items-center gap-2">
            <Eye size={16} style={{ color: accentColor }} />
            {title}
            {canGroup && (
              <span className="text-[0.8125rem] font-normal text-slate-500">
                ({fmtInt(groups.length)} {groupBy.label} · {fmtInt(rows.length)} dòng)
              </span>
            )}
          </h3>
          <div className="flex items-center gap-3">
            <ModalColumnSetupButton
              modalId={effectiveModalId}
              allColumns={OPTIONAL_COLUMNS}
              onChange={() => setCfgVersion((v) => v + 1)}
            />
            {/* Xuất toàn bộ rows GỐC đang có (không group, không chỉ trang hiện tại) */}
            <button
              onClick={handleExportCsv}
              disabled={loading || rows.length === 0}
              title={
                truncated
                  ? 'File chỉ chứa các dòng đã tải'
                  : 'Xuất ra file .CSV'
              }
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-bold border shadow-sm transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
              style={{
                color: accentColor,
                borderColor: accentColor,
                backgroundColor: `${accentColor}1A`,
              }}
            >
              <Download size={15} />
              <span>Xuất CSV</span>
            </button>
            <button onClick={onClose} aria-label="Đóng" className="text-slate-400 hover:text-slate-700">
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Không đệm phía trên: tiêu đề dính sát mép khung cuộn (đệm trên làm dòng dữ liệu lọt lên phía trên tiêu đề) */}
        <div className="overflow-auto flex-1 px-4">
          {loading ? (
            <div className="text-center text-slate-400 py-10 text-sm">Đang tải...</div>
          ) : rows.length === 0 ? (
            <div className="text-center text-slate-400 py-10 text-sm">Không có dữ liệu chi tiết cho bộ lọc hiện tại</div>
          ) : (
            <table className={`${bang.table} min-w-full`}>
              <thead className={bang.thead}>
                <tr ref={hangTieuDe}>
                  <th className={`${bang.thC} w-10 whitespace-nowrap${ghim(0, 'bg-emerald-300', 'z-30').cls}`} style={ghim(0).st}>STT</th>
                  {canGroup && <th className={`${bang.thB} w-6${ghim(1, 'bg-emerald-300', 'z-30').cls}`} style={ghim(1).st} />}
                  {/* ✅ Header lặp theo orderedColumns (đúng thứ tự + tập cột đã setup)
                      thay vì luôn lặp cố định theo toàn bộ columns gốc. */}
                  {orderedColumns.map((col, j) => (
                    <th
                      key={col}
                      className={`${bang.thB} whitespace-nowrap ${isSoCol(col) ? 'text-center' : 'text-left'}${ghim(dauCot + j, 'bg-emerald-300', 'z-30').cls}`}
                      style={ghim(dauCot + j).st}
                    >
                      {formatColumnLabel(col)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {canGroup
                  ? pagedGroups.map((g, gi) => {
                      const isMulti = g.rows.length > 1;
                      const isOpen = expanded.has(g.key);
                      return (
                        <Fragment key={g.key}>
                          <tr
                            className={
                              isMulti
                                ? 'bg-indigo-50/70 hover:bg-indigo-100/70 cursor-pointer'
                                : 'odd:bg-white even:bg-slate-50/50 hover:bg-indigo-50/40'
                            }
                            onClick={() => isMulti && toggleGroup(g.key)}
                          >
                            <td className={`${bang.tdSo} text-slate-500${ghim(0, isMulti ? 'bg-indigo-50' : 'bg-white').cls}`} style={ghim(0).st}>{(page - 1) * ROWS_PER_PAGE + gi + 1}</td>
                            <td className={`${bang.tdB} !px-1 text-slate-600${ghim(1, isMulti ? 'bg-indigo-50' : 'bg-white').cls}`} style={ghim(1).st}>
                              {isMulti && (isOpen ? <ChevronDown size={14} strokeWidth={2.75} /> : <ChevronRightIcon size={14} strokeWidth={2.75} />)}
                            </td>
                            {/* ✅ Body (hàng cha đã gộp) lặp theo orderedColumns. */}
                            {orderedColumns.map((col, j) => (
                              <td
                                key={col}
                                className={`${isSoCol(col) ? bang.tdSo : `${bang.tdB} whitespace-nowrap`} ${isMulti ? 'font-bold' : ''}${ghim(dauCot + j, isMulti ? 'bg-indigo-50' : 'bg-white').cls}`}
                                style={ghim(dauCot + j).st}
                              >
                                {formatCellValue(g.merged[col], col)}
                                {col === groupCol && isMulti && (
                                  <span className="ml-1.5 inline-block px-1.5 py-0.5 rounded-full text-[0.625rem] font-extrabold bg-indigo-600 text-white shadow-sm">
                                    x{g.rows.length}
                                  </span>
                                )}
                              </td>
                            ))}
                          </tr>
                          {isMulti && isOpen && g.rows.map((row, i) => (
                            <tr key={`${g.key}-${i}`} className="bg-indigo-50/20 text-slate-600">
                              <td className={`${bang.tdB}${ghim(0).cls}`} style={ghim(0).st} />
                              <td className={`${bang.tdB}${ghim(1).cls}`} style={ghim(1).st} />
                              {/* ✅ Body (các dòng con khi mở nhóm) lặp theo orderedColumns. */}
                              {orderedColumns.map((col, j) => (
                                <td key={col} className={`${isSoCol(col) ? bang.tdSo : `${bang.tdB} whitespace-nowrap`}${ghim(dauCot + j).cls}`} style={ghim(dauCot + j).st}>
                                  {formatCellValue(row[col], col)}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </Fragment>
                      );
                    })
                  : pagedRows.map((row, i) => (
                      <tr key={i} className="odd:bg-white even:bg-slate-50/50 hover:bg-indigo-50/40">
                        <td className={`${bang.tdSo} text-slate-500${ghim(0).cls}`} style={ghim(0).st}>{(page - 1) * ROWS_PER_PAGE + i + 1}</td>
                        {/* ✅ Body (chế độ phẳng, không group) lặp theo orderedColumns. */}
                        {orderedColumns.map((col, j) => (
                          <td key={col} className={`${isSoCol(col) ? bang.tdSo : `${bang.tdB} whitespace-nowrap`}${ghim(dauCot + j).cls}`} style={ghim(dauCot + j).st}>
                            {formatCellValue(row[col], col)}
                          </td>
                        ))}
                      </tr>
                    ))}
              </tbody>
              <tfoot className={bang.tfoot}>
                <tr>
                  <td className={`${bang.tdSo}${leCot.length ? ' !z-[3] shadow-[2px_0_3px_-1px_rgba(0,0,0,0.18)]' : ''}`} style={leCot.length ? { left: leCot[0] } : undefined} colSpan={canGroup ? 2 : 1}>{truncated ? 'TỔNG đã tải' : 'TỔNG'}</td>
                  {orderedColumns.map((col, j) => (
                    <td key={col} className={`${bang.tdSo}${dauCot + j < leCot.length ? ' !z-[3]' : ''}`} style={dauCot + j < leCot.length ? { left: leCot[dauCot + j] } : undefined}>{isSumColumn(col) ? formatCellValue(tongCot(rows, col), col) : ''}</td>
                  ))}
                </tr>
              </tfoot>
            </table>
          )}
        </div>

        {/* Thanh phân trang — chỉ hiện khi có dữ liệu */}
        {!loading && rows.length > 0 && (
          <div className="flex items-center justify-between px-5 py-3 border-t border-slate-100 shrink-0 bg-white">
            <span className="text-[0.6875rem] text-slate-500">
              {canGroup
                ? <>{fmtInt(startIdx)}–{fmtInt(endIdx)} / {fmtInt(totalUnits)} {groupBy.label}</>
                : <>{fmtInt(startIdx)}–{fmtInt(endIdx)} / {fmtInt(totalUnits)} dòng</>
              }
            </span>
            {totalPages > 1 && (
              <div className="flex items-center gap-2">
                <button
                  onClick={() => setPage(p => Math.max(1, p - 1))}
                  disabled={page === 1}
                  className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:opacity-30 disabled:cursor-not-allowed"
                >
                  <ChevronLeft size={14} />
                </button>
                <span className="text-xs font-semibold text-slate-600 min-w-[70px] text-center">
                  Trang {page}/{totalPages}
                </span>
                <button
                  onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                  disabled={page === totalPages}
                  className="p-1.5 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 disabled:opacity-30 disabled:cursor-not-allowed"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            )}
          </div>
        )}

        {truncated && (
          <div className="px-5 py-2 text-[0.6875rem] text-amber-600 bg-amber-50 border-t border-amber-100 shrink-0">
            Chỉ tải {fmtInt(rows.length)} dòng đầu, TỔNG chưa đủ. Thu hẹp bộ lọc để xem đủ.
          </div>
        )}
      </div>
    </ModalShell>
  );
}