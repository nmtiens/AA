import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { RefreshCw, Plus, Download, Search as SearchIcon, AlertTriangle, Clock, CheckCircle2, Lock, Flame, Siren } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, CartesianGrid } from 'recharts';
import {
  fetchVuongMacDashboard, fetchVuongMacAllStrict, fetchVuongMacItem, fetchHandlerNames, goiYVatTu, UNAUTHORIZED, LOAI_TIEN,
  type VuongMacDashboard, type VuongMacItem, type VmGroupStat, type FiveMCategory, type VmStatus, type VuongMacQuery,
  type GoiYVatTu, type LoaiTien, type HexHit, type ChiTietTien,
} from '../../services/vuongMacService';
import { fetchXuongList } from '../../services/vuongMacMobileApi';
import { useAuth } from '../../context/AuthContext';
import { useMocBang } from '../../hooks/useMocBang';
import { useToast } from '../../context/ToastContext';
import { STATUS_META, PRIORITY_META, CAT_CODE, CAT_NAME, fmtHours, fmtShort, fmtDay, dayKey, displayState, gomBangNhom, DISPLAY_META, botCountdown } from './model';
import * as bang from '../shared/bangBaoCao';
import { fmtInt } from '../../utils/format';
import { DetailSheet, FormSheet, StatusPill, PriorityPill } from './sheets';
import { LOAI_TIEN_META, fmtDong, tenNganTien, tenDayDuTien } from './tienM6';
import { BOP_STAGE_ORDER } from '../../utils/productionMetrics';
import { LocNhieu } from '../shared/LocNhieu';
import { mocChon, giongMot, nhanCongTrinh } from './locDanhSach';

// ============================================================================
// MÀN QUẢN LÝ VƯỚNG MẮC (desktop, /vuong-mac — quyền "vuong_mac"):
//  1. Số liệu kỳ: tồn đọng, quá hạn, chờ xác nhận, báo quản lý, thời gian nhận / xử lý / đóng trung bình
//  2. Xu hướng 12 tuần (báo mới / xử lý xong / đóng), tuổi vướng mắc chưa xong, theo loại 6M
//  3. Theo khu vực SX · công đoạn · người xử lý · công trình (bấm 1 dòng để lọc danh sách)
//  4. Cần xử lý ngay (quá hạn lâu nhất) + danh sách đầy đủ có lọc, xuất Excel, mở chi tiết (cùng sheet với app điện thoại)
// ============================================================================

const todayISO = () => dayKey(new Date());
const daysAgoISO = (n: number) => { const d = new Date(); d.setDate(d.getDate() - n); return dayKey(d); };

type ListTab = 'active' | 'waiting' | 'closed' | 'all';
const LIST_TABS: { key: ListTab; label: string; st: VmStatus[] }[] = [
  { key: 'active', label: 'Chưa xong', st: ['open', 'doing'] },
  { key: 'waiting', label: 'Chờ xác nhận', st: ['done'] },
  { key: 'closed', label: 'Đã đóng', st: ['closed'] },
  { key: 'all', label: 'Tất cả', st: [] },
];

// Bộ lọc chọn nhiều: mảng rỗng = không lọc. Gửi máy chủ: mã nối phẩy, tên (người xử lý / công trình) nối "|"
interface ListFilter {
  tab: ListTab; q: string; cat: FiveMCategory[]; handler: string[]; xuong: string[]; stage: string[]; due: Array<'overdue' | 'soon'>;
  sort: '' | 'bot' | 'oldest' | 'priority'; from: string; to: string; mine: '' | 'assignee' | 'reporter';
  /** Lọc theo tên công trình (tham số congTrinh — chỉ so tên công trình, không lẫn nội dung như ô tìm) */
  congTrinh: string[];
  /** M6: lọc theo loại vấn đề tiền ('none' = M6 chưa phân loại); chỉ dùng khi danh sách loại có money */
  loaiTien: Array<LoaiTien | 'none'>;
}
const DEFAULT_LIST: ListFilter = { tab: 'active', q: '', cat: [], handler: [], xuong: [], stage: [], due: [], sort: 'bot', from: '', to: '', mine: '', congTrinh: [], loaiTien: [] };
// Giá trị người xử lý đặc biệt: vướng mắc chưa giao ai (handler rỗng) — backend hiểu `__none__`
const HANDLER_NONE = '__none__';
const NONE_LABEL = 'Chưa giao';
// Nhóm "Chưa rõ" ở bảng công đoạn / công trình: công đoạn gửi nguyên 'Chưa rõ' (backend STAGE_UNKNOWN),
// công trình gửi `__none__` (vướng mắc không xác định được công trình)
const UNKNOWN_LABEL = 'Chưa rõ';
const CT_NONE = '__none__';
const PAGE = 50;
type NhomTab = 'cat' | 'xuong' | 'stage' | 'handler' | 'project';
const NHOM_TABS: Array<[NhomTab, string]> = [['cat', 'Loại 6M'], ['xuong', 'Khu vực SX'], ['stage', 'Công đoạn'], ['handler', 'Người xử lý'], ['project', 'Công trình']];

export default function VuongMacManager() {
  const { user } = useAuth();
  const { showToast } = useToast();
  // showToast của ToastContext đổi mỗi lần render => không đưa vào deps của useCallback (từng gây vòng lặp
  // tải lại danh sách liên tục); giữ trong ref và flash luôn ổn định
  const toastRef = useRef(showToast);
  toastRef.current = showToast;
  const flash = useCallback((m: string) => toastRef.current(m, 'info'), []);

  // ---- kỳ + xưởng cho số liệu ----
  const [from, setFrom] = useState(daysAgoISO(29));
  const [to, setTo] = useState(todayISO());
  const [xuong, setXuong] = useState<string[]>([]);
  const [xuongs, setXuongs] = useState<string[]>([]);
  const [handlers, setHandlers] = useState<string[]>([]);
  const [dash, setDash] = useState<VuongMacDashboard | null>(null);
  const [dashLoading, setDashLoading] = useState(false);
  const [dashErr, setDashErr] = useState('');

  // lan*: chỉ nhận kết quả của lần gọi mới nhất. im = làm mới ngầm: không bật vòng chờ, lỗi thì giữ số cũ
  const lanDash = useRef(0);
  const loadDash = useCallback(async (im = false) => {
    const id = ++lanDash.current;
    if (!im) { setDashLoading(true); setDashErr(''); }
    try {
      const d = await fetchVuongMacDashboard({ from, to, xuong });
      if (id === lanDash.current) { setDash(d); setDashErr(''); }
    } catch (e: any) {
      if (id === lanDash.current && !im) setDashErr(e.message === UNAUTHORIZED ? 'Phiên đăng nhập đã hết hạn' : e.message);
    } finally { if (id === lanDash.current) setDashLoading(false); }
  }, [from, to, xuong]);
  useEffect(() => { loadDash(); }, [loadDash]);
  useEffect(() => {
    fetchXuongList().then(setXuongs).catch(() => {});
    fetchHandlerNames().then(setHandlers).catch(() => {});
  }, []);

  // ---- danh sách ----
  const [f, setF] = useState<ListFilter>(DEFAULT_LIST);
  // Lần bấm dòng bảng nhóm gần nhất: bấm lại ĐÚNG dòng đó mới bỏ lọc; đổi bộ lọc tay => quên
  type PickDim = 'xuong' | 'stage' | 'handler' | 'congTrinh';
  const [lastPick, setLastPick] = useState<{ dim: PickDim; value: string } | null>(null);
  const set = (p: Partial<ListFilter>) => { setF(x => ({ ...x, ...p })); setLastPick(null); };
  // Bấm ô số / dòng ở các bảng nhóm => lọc danh sách rồi cuộn xuống danh sách (trước không có phản hồi gì)
  const listRef = useRef<HTMLDivElement>(null);
  // Dựng bộ lọc MỚI từ mặc định (không dính lọc cũ: người xử lý, loại, tìm, "của tôi", ngày…) để số ở ô
  // khớp số dòng danh sách; chỉ giữ khu vực SX đang chọn ở số liệu (KPI / bảng nhóm tính theo xưởng đó —
  // trừ khi p tự đặt xuong) và cách sắp xếp
  const pick = (p: Partial<ListFilter>, label?: string) => {
    setF({ ...DEFAULT_LIST, sort: f.sort, ...(xuong.length ? { xuong } : {}), ...p });
    setLastPick(null);
    setQInput('');
    setTimeout(() => listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50);
    if (label) flash(`Đã lọc danh sách: ${label}`);
  };
  // Bấm dòng bảng nhóm: luôn lọc theo dòng; chỉ bỏ lọc khi bấm lại đúng dòng vừa bấm qua bảng (trước so với
  // f — giá trị chọn ở dropdown trùng dòng thì bấm dòng lại thành bỏ lọc)
  const pickRow = (dim: PickDim, v: string, label: string, unLabel: string) => {
    const again = lastPick?.dim === dim && lastPick.value === v && giongMot(f[dim], v);
    pick({ [dim]: again ? [] : [v], tab: 'active' }, again ? unLabel : label);
    setLastPick(again ? null : { dim, value: v });
  };
  const [rows, setRows] = useState<VuongMacItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [listLoading, setListLoading] = useState(false);
  const [detail, setDetail] = useState<VuongMacItem | null>(null);
  const [creating, setCreating] = useState(false);
  // "Báo M6" từ gợi ý: mở form điền sẵn HEX + loại vat_tu_vuot_gia
  const [baoM6, setBaoM6] = useState<{ preset: HexHit; tien: ChiTietTien } | null>(null);
  // HEX vừa báo M6 "vật tư vượt giá" trong phiên này (gợi ý hiện "Đã báo #id" ngay, khỏi chờ tải lại)
  const [vuaBaoM6, setVuaBaoM6] = useState<Record<string, number>>({});
  const [qInput, setQInput] = useState('');
  const [nhomTab, setNhomTab] = useState<NhomTab>('cat');
  // Giữ nguyên object khi q không đổi (vd. pick vừa xoá ô tìm) => không tải lại danh sách thừa
  useEffect(() => { const t = setTimeout(() => setF(x => (x.q === qInput ? x : { ...x, q: qInput })), 400); return () => clearTimeout(t); }, [qInput]);

  const query = useCallback((p: number, size = PAGE): VuongMacQuery => {
    const tab = LIST_TABS.find(t => t.key === f.tab)!;
    return {
      status: f.tab === 'all' ? 'all' : undefined, st: tab.st.length ? tab.st : '', q: f.q, category: f.cat, handler: f.handler,
      xuong: f.xuong, stage: f.stage, due: f.due, sort: f.sort, from: f.from, to: f.to, mine: f.mine, congTrinh: f.congTrinh,
      loaiTien: f.cat.includes('money') ? f.loaiTien : [],
      page: p, pageSize: size,
    };
  }, [f]);
  const lanList = useRef(0);
  const trangXin = useRef(1);   // trang của lần gọi mới nhất
  const loadList = useCallback(async (p = 1, im = false) => {
    const id = ++lanList.current;
    trangXin.current = p;
    if (!im) setListLoading(true);
    try {
      let trang = p;
      let r = await fetchVuongMacAllStrict(query(p));
      // Dữ liệu mới ít trang hơn => về trang cuối còn dòng (máy chủ trả tổng 0 khi quá trang => trang 1)
      if (im && p > 1 && !r.data.length && id === lanList.current) {
        trang = Math.min(p - 1, Math.max(1, Math.ceil(r.total / PAGE)));
        r = await fetchVuongMacAllStrict(query(trang));
      }
      if (id !== lanList.current) return;
      trangXin.current = trang;
      setRows(r.data); setTotal(r.total); setPage(trang);
    } catch (e: any) {
      if (id === lanList.current && !im) flash(e.message === UNAUTHORIZED ? 'Phiên đăng nhập đã hết hạn' : e.message);
    } finally {
      if (id === lanList.current) setListLoading(false);
    }
  }, [query, flash]);
  useEffect(() => { loadList(1); }, [loadList]);

  // Có dữ liệu mới => gọi lại ngầm (đang tải thật thì gọi lại như tải thật để vòng chờ / báo lỗi vẫn đúng)
  const moc = useMocBang(['vuongMac', 'production', 'inventory']);
  useEffect(() => {
    if (!moc) return;
    loadDash(!dashLoading);
    loadList(trangXin.current, !listLoading);
    const cu = detail;
    // Chi tiết đang mở: chỉ thay khi nó chưa đổi trong lúc gọi (form đang sửa giữ bản riêng — DetailSheet)
    if (cu) fetchVuongMacItem(cu.id).then(it => setDetail(d => (d === cu ? it : d))).catch(() => { /* giữ bản cũ */ });
  }, [moc]); // eslint-disable-line react-hooks/exhaustive-deps

  // Lọc loại vấn đề tiền (loaiTien) làm ở máy chủ (/api/vuong-mac/all) => tổng + phân trang đúng theo bộ lọc
  const shownRows = rows;
  const refreshAll = () => { loadDash(); loadList(page); };
  const applyChange = (next: VuongMacItem | null, msg: string) => {
    flash(msg);
    if (next === null) { setRows(rs => rs.filter(r => r.id !== detail?.id)); setDetail(null); }
    else { setRows(rs => rs.map(r => (r.id === next.id ? next : r))); setDetail(next); }
    loadDash(); loadList(trangXin.current, true);   // bỏ lượt danh sách đang bay (đọc trước lúc ghi), lấy lại ngầm
  };

  // Xuất Excel: tải tối đa 2000 dòng theo bộ lọc hiện tại
  const [exporting, setExporting] = useState(false);
  const exportExcel = async () => {
    setExporting(true);
    try {
      const all: VuongMacItem[] = [];
      for (let p = 1; p <= 10; p++) {
        const r = await fetchVuongMacAllStrict(query(p, 200));
        all.push(...r.data);
        if (all.length >= r.total || r.data.length === 0) break;
      }
      const XLSX = await import('xlsx');
      const data = all.map((v, i) => ({
        STT: i + 1, ID: v.id, HEX: v.hex, 'Công trình': v.congTrinh ?? '', 'Hạng mục': v.hangMuc ?? '', 'Khu vực SX': v.xuong ?? '',
        'Công đoạn lúc báo': v.stage ?? '', 'Công đoạn hiện tại': v.bop ?? '', 'Loại': `${CAT_CODE[v.category]} · ${CAT_NAME[v.category]}`,
        'Trạng thái': STATUS_META[v.status].label, 'Hiển thị': DISPLAY_META[displayState(v)].label, 'Ưu tiên': PRIORITY_META[v.priority].label,
        'Nội dung': v.content, 'Giải pháp': v.solution ?? '', 'Ghi chú': v.note ?? '', 'Người báo': v.createdBy, 'Phòng ban báo': v.createdDepartment ?? '',
        'Ngày báo': fmtShort(v.createdAt), 'Người xử lý': v.handler ?? '', 'Nhận xử lý lúc': fmtShort(v.acceptedAt), 'BOT': v.bot ?? '',
        'Hạn nhập kho hạng mục': fmtDay(v.deadline), 'Xử lý xong lúc': fmtShort(v.resolvedAt), 'Nội dung đã xử lý': v.resolvedNote ?? '',
        'Đóng lúc': fmtShort(v.closedAt), 'Người đóng': v.closedBy ?? '', 'Số lần gia hạn': v.extensions?.length ?? 0,
        'Đã báo quản lý': v.escalatedAt ? 'Có' : '', 'Số ảnh': v.photos?.length ?? 0,
        'Vấn đề tiền (M6)': v.category === 'money' && v.chiTiet?.loai ? tenDayDuTien(v.chiTiet) : '',
        'HEX cùng sản phẩm': v.chiTiet?.hexTrung?.join(', ') ?? '',
        'Chi phí GCVT (đ)': v.chiTiet?.chiPhiGcvt ?? '',
        'Giải trình': v.chiTiet?.giaiTrinh ?? '',
        'Ghi chú tiền': v.chiTiet?.ghiChu ?? '',
      }));
      const ws = XLSX.utils.json_to_sheet(data);
      ws['!cols'] = [5, 6, 11, 30, 30, 10, 10, 14, 16, 14, 14, 10, 50, 30, 24, 12, 12, 16, 20, 16, 34, 14, 16, 40, 16, 12, 8, 10, 6, 30, 30, 14, 40, 30].map(wch => ({ wch }));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Vuong mac');
      XLSX.writeFile(wb, `vuong_mac_${todayISO()}.xlsx`);
    } catch (e: any) {
      flash(e.message || 'Không xuất được Excel');
    } finally {
      setExporting(false);
    }
  };

  const t = dash?.totals;
  const stages = useMemo(() => {
    const base: string[] = [...BOP_STAGE_ORDER];
    const extra = (dash?.byStage ?? []).map(x => x.name).filter(n => n !== UNKNOWN_LABEL && !base.includes(n)).sort();
    return [...base, ...extra];
  }, [dash]);
  const me = user ? { username: user.username, fullName: user.fullName } : undefined;
  // Lựa chọn của các ô lọc chọn nhiều (giữ cả giá trị đang chọn mà danh sách nguồn chưa có / đã mất)
  const catOpts = useMemo(() => (Object.keys(CAT_CODE) as FiveMCategory[]).map(c => ({ value: c, label: `${CAT_CODE[c]} · ${CAT_NAME[c]}` })), []);
  const tienOpts = useMemo(() => [
    ...LOAI_TIEN.map(l => ({ value: l, label: `${LOAI_TIEN_META[l].icon} ${LOAI_TIEN_META[l].label}` })),
    { value: 'none', label: 'Chưa phân loại' },
  ], []);
  const xuongOpts = useMemo(() => mocChon(xuongs, [...xuong, ...f.xuong]), [xuongs, xuong, f.xuong]);
  const stageOpts = useMemo(() => mocChon([...stages, UNKNOWN_LABEL], f.stage), [stages, f.stage]);
  const handlerOpts = useMemo(() => [{ value: HANDLER_NONE, label: NONE_LABEL },
    ...mocChon(handlers, f.handler.filter(h => h !== HANDLER_NONE)).map(h => ({ value: h, label: h }))], [handlers, f.handler]);
  const ctOpts = useMemo(() => {
    // Bỏ dòng gộp "Khác" (máy chủ cộng các công trình ngoài top 15 — gopKhac) — không phải tên công trình,
    // chọn nó sẽ thành congTrinh=Khác => ILIKE '%Khác%' (sai)
    const ten = (dash?.byProject ?? []).map(x => x.name).filter(n => n !== UNKNOWN_LABEL && n !== 'Khác');
    return [{ value: CT_NONE, label: UNKNOWN_LABEL }, ...mocChon(ten, f.congTrinh.filter(c => c !== CT_NONE)).map(c => ({ value: c, label: c }))];
  }, [dash, f.congTrinh]);
  const dueOpts = [{ value: 'overdue', label: 'Quá hạn xử lý' }, { value: 'soon', label: 'Sắp đến hạn' }];

  return (
    // <main> của bố cục máy tính là overflow-hidden => trang tự có vùng cuộn riêng (giống trang Tra cứu)
    <div className="h-full overflow-y-auto custom-scrollbar">
    <div className="mx-auto max-w-[1600px] space-y-5 p-4 md:p-6">
      {/* Tiêu đề + kỳ */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="page-title">Vướng mắc sản xuất</h1>
          <p className="text-sm text-slate-500">
            Quy trình: Mới → Đang xử lý → Chờ xác nhận → Đã đóng. Số "trong kỳ" tính theo ngày báo / xử lý / đóng trong khoảng đã chọn.
            {dash && !dash.workflow && <span className="ml-1 font-medium text-amber-700">Máy chủ chưa chạy file SQL quy trình (2026-10-10).</span>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <label className="flex items-center gap-1 text-slate-600">Từ <input type="date" value={from} max={to} onChange={e => setFrom(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1.5" /></label>
          <label className="flex items-center gap-1 text-slate-600">đến <input type="date" value={to} min={from} max={todayISO()} onChange={e => setTo(e.target.value)} className="rounded-lg border border-slate-300 px-2 py-1.5" /></label>
          {[['7 ngày', 6], ['30 ngày', 29], ['90 ngày', 89]].map(([l, n]) => {
            const on = from === daysAgoISO(Number(n)) && to === todayISO();
            return (
              <button key={String(l)} onClick={() => { setFrom(daysAgoISO(Number(n))); setTo(todayISO()); }} aria-pressed={on}
                className={`rounded-full border px-3 py-1.5 font-medium ${on ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>{l}</button>
            );
          })}
          <LocNhieu kieu="gon" label="Khu vực SX (số liệu)" emptyLabel="Mọi khu vực SX" options={xuongOpts} selectedValues={xuong}
            onChange={setXuong} widthClass="w-44" canhPhai />
          <button onClick={refreshAll} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-slate-700 hover:bg-slate-50">
            <RefreshCw size={14} className={dashLoading || listLoading ? 'animate-spin' : ''} /> Làm mới
          </button>
          <button onClick={() => setCreating(true)} className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 font-medium text-white hover:bg-slate-800">
            <Plus size={15} /> Báo vướng mắc
          </button>
        </div>
      </div>
      {dashErr && <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{dashErr}</p>}

      {/* 1. KPI: 4 thẻ chính (bấm => lọc danh sách) + dòng chỉ số phụ */}
      <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">
        <Kpi icon={<Clock size={16} />} label="Chưa xong" pham="Hiện tại" value={t?.open} tone="text-slate-900"
          sub={t ? `${t.open - t.doing} mới · ${t.doing} đang xử lý` : ''} onClick={() => pick({ tab: 'active', due: [] }, 'chưa xong')} />
        <Kpi icon={<AlertTriangle size={16} />} label="Quá hạn xử lý" pham="Hiện tại" value={t?.overdue} tone={t?.overdue ? 'text-red-600' : 'text-slate-900'}
          sub={t?.soon ? `${t.soon} sắp đến hạn` : ''}
          subTone={t?.soon ? 'text-amber-700' : undefined} onClick={() => pick({ tab: 'active', due: ['overdue'] }, 'quá hạn xử lý')} />
        <Kpi icon={<CheckCircle2 size={16} />} label="Chờ xác nhận" pham="Hiện tại" value={t?.waiting} tone="text-slate-900"
          onClick={() => pick({ tab: 'waiting', due: [] }, 'chờ xác nhận')} />
        <Kpi icon={<Plus size={16} />} label="Báo mới" pham="Trong kỳ" value={t?.created} tone="text-slate-900"
          sub={t ? `xử lý xong ${t.done} · đóng ${t.closed}` : ''} />
      </div>
      {t && (
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm text-slate-600">
          <span className="inline-flex items-center gap-1.5"><Lock size={14} className="text-slate-400" />TG xử lý TB <b className="font-semibold text-slate-900">{fmtHours(t.avgDoneHours)}</b></span>
          <span>nhận việc TB <b className="font-semibold text-slate-900">{fmtHours(t.avgAcceptHours)}</b></span>
          <span>đóng TB <b className="font-semibold text-slate-900">{fmtHours(t.avgCloseHours)}</b></span>
          <span className="inline-flex items-center gap-1.5"><Flame size={14} className={t.urgent ? 'text-orange-600' : 'text-slate-400'} />Khẩn <b className={`font-semibold ${t.urgent ? 'text-orange-600' : 'text-slate-900'}`}>{fmtInt(t.urgent)}</b></span>
          <span className="inline-flex items-center gap-1.5"><Siren size={14} className={t.escalated ? 'text-red-600' : 'text-slate-400'} />Đã báo quản lý <b className={`font-semibold ${t.escalated ? 'text-red-600' : 'text-slate-900'}`}>{fmtInt(t.escalated)}</b> </span>
          {(t.noBot ?? 0) > 0 && <span className="text-amber-700">Chưa có hạn: <b className="font-semibold">{fmtInt(t.noBot)}</b></span>}
        </div>
      )}

      {/* 2. Xu hướng + tuổi + loại */}
      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="12 tuần gần nhất" sub="báo mới · xử lý xong · đóng (theo tuần, thứ Hai)" className="lg:col-span-2">
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={(dash?.weekly ?? []).map(w => ({ ...w, name: fmtDay(w.start).slice(0, 5) }))} margin={{ top: 8, right: 8, left: -16, bottom: 0 }} barGap={2} barCategoryGap="18%">
                <CartesianGrid stroke="#eef0f3" vertical={false} />
                <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#5b6170' }} tickLine={false} axisLine={{ stroke: '#d5d9e0' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#8a90a0' }} tickLine={false} axisLine={false} />
                <Tooltip cursor={{ fill: '#f5f6f8' }} labelFormatter={l => `Tuần từ ${l}`} contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0' }} />
                {/* Chữ chú thích màu mực (ô màu bên cạnh đã cho biết cột nào) */}
                <Legend wrapperStyle={{ fontSize: 12 }} formatter={(v: string) => <span className="text-slate-600">{v}</span>} />
                {/* Bộ 3 màu xanh dương (báo mới) / xanh lá sáng (xử lý xong) / xám (đã đóng — đã kết thúc) tách được
                    cả với người mù màu đỏ–lục (đã kiểm bằng công cụ mô phỏng). Trước teal / xanh lá gần như trùng nhau */}
                <Bar dataKey="created" name="Báo mới" fill="#2563eb" radius={[4, 4, 0, 0]} maxBarSize={18} />
                <Bar dataKey="done" name="Xử lý xong" fill="#22c55e" radius={[4, 4, 0, 0]} maxBarSize={18} />
                <Bar dataKey="closed" name="Đã đóng" fill="#94a3b8" radius={[4, 4, 0, 0]} maxBarSize={18} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Panel>
        <Panel title="Tuổi vướng mắc chưa xong" sub="từ lúc báo đến nay">
          {dash && (
            <Bars rows={[
              ['≤ 1 ngày', dash.aging.d1, 'bg-emerald-500'], ['1–3 ngày', dash.aging.d3, 'bg-lime-500'], ['3–7 ngày', dash.aging.d7, 'bg-amber-500'],
              ['7–14 ngày', dash.aging.d14, 'bg-orange-500'], ['> 14 ngày', dash.aging.more, 'bg-red-500'],
            ]} />
          )}
        </Panel>
      </div>

      {/* 3. Theo nhóm: 1 khung có thẻ (trước 5 bảng nhỏ chật) + Cần xử lý ngay */}
      <div className="grid gap-4 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title="Phân tích theo nhóm" sub="bấm 1 dòng để lọc danh sách"
          right={
            <div className="flex flex-wrap gap-1" role="tablist">
              {NHOM_TABS.map(([k, l]) => (
                <button key={k} type="button" role="tab" aria-selected={nhomTab === k} onClick={() => setNhomTab(k)}
                  className={`rounded-full border px-3 py-1 text-sm ${nhomTab === k ? 'border-slate-900 bg-slate-900 font-medium text-white' : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'}`}>{l}</button>
              ))}
            </div>
          }>
          {nhomTab === 'cat' && <GroupTable rows={dash?.byCategory ?? []} label={n => `${CAT_CODE[n] ?? ''} ${CAT_NAME[n] ?? n}`}
            onPick={n => pick({ cat: [n as FiveMCategory], tab: 'active' }, `${CAT_CODE[n] ?? ''} ${CAT_NAME[n] ?? n}`)} active={f.cat} />}
          {nhomTab === 'xuong' && <GroupTable rows={dash?.byXuong ?? []} onPick={n => pickRow('xuong', n, `khu vực ${n}`, 'bỏ lọc khu vực')} active={f.xuong} />}
          {nhomTab === 'stage' && <>
            <GroupTable rows={dash?.byStage ?? []} onPick={n => pickRow('stage', n, `công đoạn ${n}`, 'bỏ lọc công đoạn')} active={f.stage} />
          </>}
          {nhomTab === 'handler' && <GroupTable rows={dash?.byHandler ?? []} onPick={n => {
              // "Chưa giao" = handler rỗng => lọc bằng giá trị đặc biệt (trước bỏ lọc nên hiện tất cả)
              const v = n === NONE_LABEL ? HANDLER_NONE : n;
              pickRow('handler', v, `người xử lý ${n}`, 'bỏ lọc người xử lý');
            }} active={f.handler.map(h => (h === HANDLER_NONE ? NONE_LABEL : h))} showAvg />}
          {nhomTab === 'project' && <GroupTable rows={dash?.byProject ?? []} onPick={n => {
              const v = n === UNKNOWN_LABEL ? CT_NONE : n;
              pickRow('congTrinh', v, `công trình ${n}`, 'bỏ lọc công trình');
            }} active={f.congTrinh.map(c => (c === CT_NONE ? UNKNOWN_LABEL : c))} />}
        </Panel>
        <Panel title="Cần xử lý ngay" sub="chưa xong, quá hạn lâu nhất / tuổi lớn nhất · bấm 1 dòng để mở chi tiết">
          <ul className="max-h-80 divide-y divide-slate-100 overflow-auto">
            {(dash?.oldest ?? []).map(o => (
              <li key={o.id}>
                <button onClick={() => openById(o.id)} title="Bấm để mở chi tiết" className="group flex w-full items-start gap-3 rounded-lg px-1 py-2 text-left hover:bg-slate-50">
                  <span className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${o.due === 'overdue' ? 'bg-red-500' : o.due === 'soon' ? 'bg-amber-500' : 'bg-slate-300'}`} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm text-slate-800"><b>HEX {o.hex}</b> · {o.project}</span>
                    <span className="line-clamp-1 block text-sm text-slate-600">{o.content}</span>
                    <span className="block text-xs text-slate-500">
                      {o.handler ? `👤 ${o.handler}` : <span className="text-amber-700">Chưa giao</span>} · {o.xuong} · {STATUS_META[o.status].label}
                      {o.escalated && <span className="ml-1 text-red-600">🚨 đã báo QL</span>}
                    </span>
                  </span>
                  <span className="shrink-0 text-right text-xs">
                    <span className={`block font-semibold ${o.due === 'overdue' ? 'text-red-600' : 'text-slate-700'}`}>{o.due === 'overdue' ? 'Quá hạn' : o.due === 'none' ? 'Không BOT' : 'Còn hạn'}</span>
                    <span className="block text-slate-500">{fmtInt(o.ageHours / 24)} ngày tuổi</span>
                    <span className="block text-blue-600 opacity-0 group-hover:opacity-100">Xem chi tiết ›</span>
                  </span>
                </button>
              </li>
            ))}
            {dash && dash.oldest.length === 0 && <li className="py-6 text-center text-sm text-slate-400">Không còn vướng mắc chưa xong 🎉</li>}
          </ul>
        </Panel>
      </div>

      {/* Gợi ý M6: tổng vật tư > trị giá sản phẩm (admin / quản lý vướng mắc) */}
      <GoiYM6Panel daBao={vuaBaoM6} onMo={openById} onBao={g => setBaoM6({
        preset: { hex: g.hex, hangMuc: g.tenHangMuc, congTrinh: g.tenCongTrinh },
        tien: { loai: 'vat_tu_vuot_gia' },
      })} />

      {/* 4. Danh sách */}
      <div ref={listRef} className="scroll-mt-4" />
      <Panel title="Danh sách vướng mắc" sub={`${fmtInt(total)} mục · bấm 1 dòng để mở chi tiết (nhận xử lý, báo xong, xác nhận đóng, trao đổi)`}
        right={
          <button onClick={exportExcel} disabled={exporting || total === 0} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50 disabled:opacity-40">
            <Download size={14} /> {exporting ? 'Đang xuất…' : 'Xuất Excel'}
          </button>
        }>
        <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          <div className="flex rounded-lg bg-slate-100 p-0.5">
            {LIST_TABS.map(tb => (
              <button key={tb.key} onClick={() => set({ tab: tb.key, due: tb.key === 'active' ? f.due : [] })}
                className={`rounded-md px-3 py-1.5 ${f.tab === tb.key ? 'bg-white font-medium text-slate-900 shadow-sm' : 'text-slate-500'}`}>{tb.label}</button>
            ))}
          </div>
          <div className="relative">
            <SearchIcon size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
            <input value={qInput} onChange={e => setQInput(e.target.value)} placeholder="Tìm nội dung, HEX, công trình, người…" className="w-64 rounded-lg border border-slate-300 py-1.5 pl-8 pr-2" />
          </div>
          <LocNhieu kieu="gon" label="Loại 6M" emptyLabel="Mọi loại" options={catOpts} selectedValues={f.cat} widthClass="w-40"
            onChange={v => set({ cat: v as FiveMCategory[], loaiTien: v.includes('money') ? f.loaiTien : [] })} />
          {f.cat.includes('money') && (
            <LocNhieu kieu="gon" label="Loại vấn đề tiền (M6)" emptyLabel="Mọi vấn đề tiền" options={tienOpts} selectedValues={f.loaiTien}
              onChange={v => set({ loaiTien: v as ListFilter['loaiTien'] })} widthClass="w-44" />
          )}
          <LocNhieu kieu="gon" label="Khu vực SX" emptyLabel="Mọi khu vực SX" options={xuongOpts} selectedValues={f.xuong}
            onChange={v => set({ xuong: v })} widthClass="w-40" />
          <LocNhieu kieu="gon" label="Công đoạn" emptyLabel="Mọi công đoạn" options={stageOpts} selectedValues={f.stage}
            onChange={v => set({ stage: v })} widthClass="w-40" />
          <LocNhieu kieu="gon" label="Người xử lý" emptyLabel="Mọi người xử lý" options={handlerOpts} selectedValues={f.handler}
            onChange={v => set({ handler: v })} widthClass="w-44" />
          <LocNhieu kieu="gon" label="Công trình" emptyLabel="Mọi công trình" options={ctOpts} selectedValues={f.congTrinh}
            onChange={v => set({ congTrinh: v })} widthClass="w-48" placeholder="Tìm công trình…" />
          {f.congTrinh.length > 0 && (
            <button onClick={() => set({ congTrinh: [] })} title="Bỏ lọc công trình" className="inline-flex max-w-[260px] items-center gap-1 truncate rounded-full bg-slate-900 px-2.5 py-1 text-xs text-white hover:bg-slate-700">
              Công trình: {nhanCongTrinh(f.congTrinh, CT_NONE, UNKNOWN_LABEL)} ×
            </button>
          )}
          <select value={f.mine} onChange={e => set({ mine: e.target.value as ListFilter['mine'] })} className="rounded-lg border border-slate-300 px-2 py-1.5">
            <option value="">Mọi người</option><option value="assignee">Tôi xử lý</option><option value="reporter">Tôi báo</option>
          </select>
          {f.tab === 'active' && (
            <LocNhieu kieu="gon" label="Hạn" emptyLabel="Mọi hạn" options={dueOpts} selectedValues={f.due}
              onChange={v => set({ due: v as ListFilter['due'] })} widthClass="w-36" />
          )}
          <select value={f.sort} onChange={e => set({ sort: e.target.value as ListFilter['sort'] })} className="rounded-lg border border-slate-300 px-2 py-1.5">
            <option value="bot">Hạn BOT gần nhất</option><option value="">Mới báo trước</option><option value="oldest">Cũ nhất trước</option><option value="priority">Ưu tiên trước</option>
          </select>
          <label className="flex items-center gap-1 text-slate-600">Báo từ <input type="date" value={f.from} onChange={e => set({ from: e.target.value })} className="rounded-lg border border-slate-300 px-2 py-1" /></label>
          <label className="flex items-center gap-1 text-slate-600">đến <input type="date" value={f.to} onChange={e => set({ to: e.target.value })} className="rounded-lg border border-slate-300 px-2 py-1" /></label>
          {JSON.stringify({ ...f, q: '' }) !== JSON.stringify({ ...DEFAULT_LIST, q: '' }) && (
            <button onClick={() => { setF(DEFAULT_LIST); setQInput(''); setLastPick(null); }} className="text-slate-500 underline">Bỏ lọc</button>
          )}
        </div>
        <div className={bang.khung}>
          <table className={`${bang.table} min-w-[1100px]`}>
            <thead className={bang.thead}>
              <tr>
                {['Trạng thái', 'HEX · Công trình · Hạng mục', 'Vướng mắc', 'Loại', 'Khu vực · Công đoạn', 'Người xử lý', 'BOT / hạn', 'Người báo'].map(h => (
                  <th key={h} className={`${bang.thC} whitespace-nowrap`}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shownRows.map(v => {
                const cd = botCountdown(v);
                const mine = me && v.handler && v.handler.trim().toLowerCase() === (me.fullName ?? '').trim().toLowerCase();
                return (
                  <tr key={v.id} onClick={() => setDetail(v)} title="Bấm để mở chi tiết" className="group cursor-pointer align-top hover:bg-blue-50/40">
                    <td className={bang.tdB}><div className="flex flex-col items-start gap-1"><StatusPill v={v} /><PriorityPill p={v.priority} />{v.escalatedAt && v.status !== 'closed' && <span className="text-xs text-red-600">🚨 báo QL</span>}</div></td>
                    <td className={`${bang.tdB} max-w-[260px]`}>
                      <p className="font-semibold text-blue-700 underline-offset-2 group-hover:underline">HEX {v.hex}</p>
                      <p className="truncate text-slate-700" title={v.congTrinh ?? ''}>{v.congTrinh || '—'}</p>
                      <p className="truncate text-xs text-slate-500" title={v.hangMuc ?? ''}>{v.hangMuc || ''}</p>
                    </td>
                    <td className={`${bang.tdB} max-w-[360px]`}><p className="line-clamp-3 text-slate-800">{v.content}</p>{(v.photos?.length ?? 0) > 0 && <span className="text-xs text-slate-400">📷 {v.photos!.length}</span>}</td>
                    <td className={bang.tdSo}>
                      {CAT_CODE[v.category]}
                      {v.category === 'money' && v.chiTiet?.loai && <span className="block whitespace-nowrap text-xs text-slate-500" title={tenDayDuTien(v.chiTiet)}>{tenNganTien(v.chiTiet)}</span>}
                    </td>
                    <td className={`${bang.tdB} whitespace-nowrap`}>{v.xuong || '—'}<br /><span className="text-xs text-slate-500">{v.stage || '—'}{v.bop && v.stage && !String(v.bop).toUpperCase().startsWith(v.stage) ? ` → ${String(v.bop).slice(0, 4)}` : ''}</span></td>
                    <td className={`${bang.tdB} whitespace-nowrap`}>{v.handler ? <span className={mine ? 'font-medium text-indigo-700' : 'text-slate-700'}>{v.handler}</span> : <span className="text-amber-700">Chưa giao</span>}</td>
                    <td className={`${bang.tdB} whitespace-nowrap`}>
                      {v.bot ? <span className="block text-xs">{v.bot.split(' - ')[1] ?? v.bot}</span> : <span className="text-sm text-slate-500">Chưa có hạn</span>}
                      {cd && <span className={`block text-xs font-medium ${cd.cls}`}>{cd.text}</span>}
                      {v.deadline && <span className="block text-xs text-slate-400">NK hạng mục {fmtDay(v.deadline)}</span>}
                    </td>
                    <td className={`${bang.tdB} whitespace-nowrap`}>{v.createdBy}<br />{fmtShort(v.createdAt)}</td>
                  </tr>
                );
              })}
              {!listLoading && shownRows.length === 0 && <tr><td colSpan={8} className="px-3 py-8 text-center text-slate-400">Không có vướng mắc nào khớp bộ lọc.</td></tr>}
            </tbody>
          </table>
        </div>
        <div className="mt-3 flex items-center justify-between text-sm text-slate-600">
          <span>{listLoading ? 'Đang tải…' : `Trang ${page}/${Math.max(1, Math.ceil(total / PAGE))}`}</span>
          <div className="flex gap-2">
            <button disabled={page <= 1 || listLoading} onClick={() => loadList(page - 1)} className="rounded-lg border border-slate-300 px-3 py-1 disabled:opacity-40">‹ Trước</button>
            <button disabled={page * PAGE >= total || listLoading} onClick={() => loadList(page + 1)} className="rounded-lg border border-slate-300 px-3 py-1 disabled:opacity-40">Sau ›</button>
          </div>
        </div>
      </Panel>

      {baoM6 && (
        <FormSheet preset={baoM6.preset} presetTien={baoM6.tien} onClose={() => setBaoM6(null)}
          onDone={(item, msg) => {
            if (item.category === 'money' && item.chiTiet?.loai === 'vat_tu_vuot_gia') setVuaBaoM6(m => ({ ...m, [item.hex]: item.id }));
            setBaoM6(null); flash(msg); setDetail(item); loadDash(); loadList(1);
          }} />
      )}
      {detail && !creating && !baoM6 && <DetailSheet v={detail} onClose={() => setDetail(null)} onChanged={applyChange} flash={flash} />}
      {creating && <FormSheet onClose={() => setCreating(false)} onDone={(item, msg) => { setCreating(false); flash(msg); setDetail(item); loadDash(); loadList(1); }} />}
    </div>
    </div>
  );

  // Mở chi tiết từ danh sách "cần xử lý ngay" (có thể không nằm trong trang danh sách hiện tại)
  async function openById(id: number) {
    const inList = rows.find(r => r.id === id);
    if (inList) { setDetail(inList); return; }
    try {
      setDetail(await fetchVuongMacItem(id));
    } catch (e: any) { flash(e.message); }
  }
}

function Kpi({ icon, label, pham, value, display, tone, sub, subTone, onClick }: {
  icon: ReactNode; label: string; pham?: string; value: number | null | undefined; display?: string; tone: string; sub?: string; subTone?: string; onClick?: () => void;
}) {
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag onClick={onClick} title={onClick ? 'Bấm để lọc danh sách' : undefined}
      className={`group flex flex-col rounded-2xl border border-slate-200 bg-white px-5 py-4 text-left ${onClick ? 'transition hover:border-slate-400' : ''}`}>
      <span className="flex items-center gap-1.5 text-base text-slate-700"><span className="text-slate-400">{icon}</span>{label}
        {pham && <span className="rounded border border-slate-300 px-1.5 text-[0.8125rem] text-slate-600">{pham}</span>}
        {onClick && <SearchIcon size={14} className="ml-auto text-slate-300 group-hover:text-slate-600" aria-hidden />}</span>
      <span className={`mt-1 text-[2rem] font-bold leading-tight tabular-nums ${tone}`}>{display ?? (value === null || value === undefined ? '–' : fmtInt(value))}</span>
      {sub && <span className={`mt-1 truncate text-sm ${subTone ?? 'text-slate-500'}`} title={sub}>{sub}</span>}
    </Tag>
  );
}

function Panel({ title, sub, right, className = '', children }: { title: string; sub?: string; right?: ReactNode; className?: string; children: ReactNode }) {
  return (
    <section className={`rounded-2xl border border-slate-200 bg-white p-5 ${className}`}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
        <div><h2 className="text-lg font-semibold text-slate-900">{title}</h2>{sub && <p className="mt-0.5 text-sm text-slate-500">{sub}</p>}</div>
        {right}
      </div>
      {children}
    </section>
  );
}

function Bars({ rows }: { rows: [string, number, string][] }) {
  const max = Math.max(1, ...rows.map(r => r[1]));
  return (
    <div className="space-y-1.5">
      {rows.map(([label, v, cls]) => (
        <div key={label} className="flex items-center gap-2 text-sm">
          <span className="w-20 shrink-0 text-slate-600">{label}</span>
          <div className="h-3 flex-1 overflow-hidden rounded bg-slate-100"><div className={`h-full ${cls}`} style={{ width: `${(v / max) * 100}%` }} /></div>
          <span className="w-8 text-right tabular-nums text-slate-800">{v}</span>
        </div>
      ))}
    </div>
  );
}

function GroupTable({ rows, label, onPick, active, showAvg }: {
  /** active: các dòng đang lọc (bộ lọc chọn nhiều => tô đậm mọi dòng đã chọn) */
  rows: VmGroupStat[]; label?: (name: string) => string; onPick?: (name: string) => void; active?: readonly string[]; showAvg?: boolean;
}) {
  const { hien, khac, tong } = useMemo(() => gomBangNhom(rows, 15), [rows]);
  const cot = showAvg ? 6 : 5;
  const so = (v: number) => bang.trong0(v, fmtInt);
  const tdChu = `${bang.tdB} max-w-[280px] truncate`;
  return (
    <div className={`${bang.khung} max-h-[480px]`}>
      <table className={bang.table}>
        <thead className={bang.thead}>
          <tr>
            <th className={`${bang.thB} text-left`}>Nhóm</th>
            <th className={bang.thC}>Chưa xong</th>
            <th className={bang.thC}>Quá hạn</th>
            <th className={bang.thC}>Chờ XN</th>
            <th className={bang.thC}>Mới kỳ</th>
            {showAvg && <th className={bang.thC}>TG xử lý</th>}
          </tr>
        </thead>
        <tbody>
          {hien.map(r => (
            <tr key={r.name} onClick={onPick ? () => onPick(r.name) : undefined}
              className={`${onPick ? 'cursor-pointer hover:bg-slate-50' : ''} ${active?.includes(r.name) ? 'bg-slate-100 font-bold' : ''}`}>
              <td className={tdChu} title={r.name}>{label ? label(r.name) : r.name}</td>
              <td className={bang.tdSo}>{so(r.open)}</td>
              <td className={`${bang.tdSo} ${r.overdue ? 'font-bold text-red-600' : ''}`}>{so(r.overdue)}</td>
              <td className={bang.tdSo}>{so(r.waiting)}</td>
              <td className={bang.tdSo}>{so(r.created)}</td>
              {showAvg && <td className={bang.tdSo}>{fmtHours(r.avgDoneHours)}</td>}
            </tr>
          ))}
          {khac && (
            <tr>
              <td className={tdChu}>Khác</td>
              <td className={bang.tdSo}>{so(khac.open)}</td>
              <td className={bang.tdSo}>{so(khac.overdue)}</td>
              <td className={bang.tdSo}>{so(khac.waiting)}</td>
              <td className={bang.tdSo}>{so(khac.created)}</td>
              {showAvg && <td className={bang.tdSo} />}
            </tr>
          )}
          {hien.length === 0 && <tr><td colSpan={cot} className={`${bang.tdB} text-center text-slate-500`}>Không có dữ liệu</td></tr>}
        </tbody>
        {hien.length > 0 && (
          <tfoot className={bang.tfoot}>
            <tr>
              <td className={bang.tdB}>TỔNG</td>
              <td className={bang.tdSo}>{so(tong.open)}</td>
              <td className={bang.tdSo}>{so(tong.overdue)}</td>
              <td className={bang.tdSo}>{so(tong.waiting)}</td>
              <td className={bang.tdSo}>{so(tong.created)}</td>
              {showAvg && <td className={bang.tdSo} />}
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

// ---------------- Gợi ý M6: giá vật tư > giá sản phẩm ----------------
// Chỉ tải khi bấm mở (không gọi DB mỗi lần vào trang); máy chủ trả 403 với người không có quyền quản lý => ẩn hẳn
const GOI_Y_TRANG = 30;
function GoiYM6Panel({ onBao, onMo, daBao }: {
  onBao: (g: GoiYVatTu) => void;
  /** Mở chi tiết vướng mắc đã báo */
  onMo: (id: number) => void;
  /** HEX -> id vướng mắc vừa báo trong phiên (bổ sung cho daBaoId máy chủ trả) */
  daBao: Record<string, number>;
}) {
  const [open, setOpen] = useState(false);
  const [ds, setDs] = useState<GoiYVatTu[] | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState('');
  const [hidden, setHidden] = useState(false);
  const [q, setQ] = useState('');
  const [n, setN] = useState(GOI_Y_TRANG);

  const lan = useRef(0);
  const load = useCallback(async (im = false) => {
    const id = ++lan.current;
    if (!im) { setLoading(true); setErr(''); }
    try {
      const d = await goiYVatTu();
      if (id === lan.current) { setDs(d); setErr(''); }
    } catch (e: any) {
      if (im || id !== lan.current) return;
      const m = String(e?.message ?? '');
      if (/403|quyền/i.test(m)) setHidden(true);
      else setErr(m === UNAUTHORIZED ? 'Phiên đăng nhập đã hết hạn' : (m || 'Không tải được gợi ý'));
    } finally { if (id === lan.current) setLoading(false); }
  }, []);
  const daTai = useRef(false);
  useEffect(() => { if (open && !daTai.current) { daTai.current = true; load(); } }, [open, load]);
  // Có dữ liệu mới: đang mở thì gọi lại ngầm, đang thu gọn thì để lần mở sau tải lại
  const moc = useMocBang(['material', 'production', 'vuongMac']);
  useEffect(() => {
    if (!moc || !daTai.current) return;
    if (open) load(!loading);
    else daTai.current = false;
  }, [moc]); // eslint-disable-line react-hooks/exhaustive-deps

  const loc = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (ds ?? []).filter(g => !t || [g.hex, g.tenHangMuc, g.tenCongTrinh].some(x => String(x ?? '').toLowerCase().includes(t)));
  }, [ds, q]);
  if (hidden) return null;

  return (
    <Panel title="💰 Gợi ý M6: giá vật tư > giá sản phẩm"
      sub="Hạng mục (không huỷ) có tổng tiền vật tư lớn hơn trị giá sản phẩm, chênh nhiều nhất lên đầu (dòng vật tư mua chung nhiều HEX chia đều). Bấm Báo M6 để mở form điền sẵn; HEX đã có M6 chưa đóng hiện “Đã báo #id”."
      right={
        <div className="flex items-center gap-2 text-sm">
          {open && (
            <button onClick={() => load()} disabled={loading} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-slate-700 hover:bg-slate-50 disabled:opacity-40">
              <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Tải lại
            </button>
          )}
          <button onClick={() => setOpen(o => !o)} aria-expanded={open} className="rounded-lg border border-slate-300 px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50">
            {open ? 'Thu gọn' : `Xem gợi ý${ds ? ` (${fmtInt(ds.length)})` : ''}`}
          </button>
        </div>
      }>
      {open && (
        <>
          {err && <p className="mb-2 rounded-lg bg-red-50 p-3 text-sm text-red-700">{err}</p>}
          <div className="mb-2 flex flex-wrap items-center gap-2 text-sm">
            <div className="relative">
              <SearchIcon size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
              <input value={q} onChange={e => { setQ(e.target.value); setN(GOI_Y_TRANG); }} placeholder="Tìm HEX, hạng mục, công trình…" className="w-64 rounded-lg border border-slate-300 py-1.5 pl-8 pr-2" />
            </div>
            {ds && <span className="text-slate-500">{fmtInt(loc.length)} hạng mục{ds.length >= 300 ? ' (máy chủ trả tối đa 300)' : ''}</span>}
          </div>
          <div className={`${bang.khung} max-h-[480px]`}>
            <table className={`${bang.table} min-w-[820px]`}>
              <thead className={bang.thead}>
                <tr>
                  {['HEX · Hạng mục', 'Công trình', 'Trị giá SP', 'Tổng vật tư', 'Chênh', ''].map((h, i) => <th key={i} className={`${bang.thC} whitespace-nowrap`}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {loc.slice(0, n).map(g => (
                  <tr key={g.hex} className="align-top hover:bg-slate-50">
                    <td className={`${bang.tdB} max-w-[300px]`}>
                      <p className="font-semibold text-slate-900">HEX {g.hex}</p>
                      <p className="truncate text-xs text-slate-500" title={g.tenHangMuc ?? ''}>{g.tenHangMuc || '—'}</p>
                    </td>
                    <td className={`${bang.tdB} max-w-[260px] truncate`} title={g.tenCongTrinh ?? ''}>{g.tenCongTrinh || '—'}</td>
                    <td className={`${bang.tdSo} whitespace-nowrap`}>{fmtDong(g.triGia)}</td>
                    <td className={`${bang.tdSo} whitespace-nowrap`}>{fmtDong(g.tongVatTu)}</td>
                    <td className={`${bang.tdSo} whitespace-nowrap font-semibold text-red-600`}>{g.chenh !== null && g.chenh !== undefined ? `+${fmtDong(g.chenh)}` : '—'}</td>
                    <td className={`${bang.tdB} whitespace-nowrap text-right`}>
                      {(() => {
                        // Đã có M6 "vật tư vượt giá" chưa đóng cho HEX này => mở cái đã báo, không tạo trùng
                        const id = daBao[g.hex] ?? g.daBaoId;
                        return id
                          ? <button onClick={() => onMo(id)} title="Mở vướng mắc đã báo" className="rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-1 text-sm font-medium text-emerald-800 hover:bg-emerald-100">Đã báo #{id}</button>
                          : <button onClick={() => onBao(g)} className="rounded-lg bg-slate-900 px-3 py-1 text-sm font-medium text-white hover:bg-slate-700">Báo M6</button>;
                      })()}
                    </td>
                  </tr>
                ))}
                {ds && loc.length === 0 && (
                  <tr><td colSpan={6} className="px-3 py-6 text-center text-slate-400">{ds.length ? 'Không có hạng mục khớp ô tìm.' : 'Không có hạng mục nào có tiền vật tư vượt giá sản phẩm.'}</td></tr>
                )}
                {!ds && loading && <tr><td colSpan={6} className="px-3 py-6 text-center text-slate-400">Đang tải…</td></tr>}
              </tbody>
            </table>
          </div>
          {loc.length > n && (
            <button onClick={() => setN(x => x + GOI_Y_TRANG)} className="mt-2 text-sm text-blue-700 underline">
              Xem thêm {fmtInt(Math.min(GOI_Y_TRANG, loc.length - n))} dòng
            </button>
          )}
        </>
      )}
    </Panel>
  );
}
