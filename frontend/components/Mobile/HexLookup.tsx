import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Search } from 'lucide-react';
import {
  FIVE_M_CATEGORIES, FIVE_M_LABELS, UNAUTHORIZED, fetchVuongMacList,
  type FiveMCategory, type VuongMacItem,
} from '../../services/vuongMacService';
import { getToken } from '../../services/userService';
import { useMocBang } from '../../hooks/useMocBang';
import { searchHex, fetchHexNotes, type HexHit } from '../../services/vuongMacMobileApi';
import { NoteContent, dongXuongMra, NhanMra, DongNguonBop } from '../Dashboard/components/modals/HexDetailModal';
import { phuViTriMra, nhanTheoMa, type BanDoMra } from '../Dashboard/core/viTriMra';
import type { DataRow } from '../../types';
import { xuongSetupApi } from '../../services/xuongSetupApi';
import { searchHexBulk } from './hexBulkApi';
import { FormSheet, StatusPill } from '../VuongMac/sheets';
import { TY_UNIT_LABEL, formatTrieuAsTy } from '../../utils/money';
import XuongHexChiTiet from '../Xuong/XuongHexChiTiet';
import { khung, table, thead, thC, tdB, tdSo } from '../shared/bangBaoCao';
import { nhanNhomSP, NHAN_KHU_VUC_SX } from '../../utils/nhanHienThi';

// Các ô ghi chú giống bảng "Chi tiết theo Hex" trên desktop
const NOTE_LABELS: [string, string][] = [
  ['ghi_chu_don_hang_tong', 'Ghi chú đơn hàng tổng'],
  ['ghi_chu_phieu', 'Ghi chú phiếu'],
  ['tong_hop_ghi_chu_nhap_kho', 'Tổng hợp ghi chú nhập kho'],
  ['tong_hop_thong_tin_qc', 'Tổng hợp thông tin QC'],
  ['tong_hop_ghi_chu_xuat_kho', 'Tổng hợp ghi chú xuất kho'],
];

const VM_TEXT: Record<FiveMCategory, string> = {
  man: 'text-blue-700',
  machine: 'text-purple-700',
  material: 'text-amber-700',
  method: 'text-teal-700',
  measurement: 'text-pink-700',
  money: 'text-emerald-700',
};

type Detail = { notes: Record<string, string | null>; items: VuongMacItem[] };
type Counts = Record<string, { open: number; done: number }>;
// Kết quả tìm hàng loạt: số mã đã tìm, số mã tìm thấy, số mã bị bỏ qua do quá giới hạn
type BulkInfo = {
  total: number; found: number; skipped: number;
  duplicates: { code: string; count: number }[];   // mã bị nhập lặp trong chuỗi dán vào
  sameHex: { hex: string; codes: string[] }[];     // nhiều mã khác nhau cùng trỏ về 1 hex
  entered: number;                                  // tổng số mã đã dán (tính cả trùng)
};

const BULK_LIMIT = 200;
// Tìm theo từ khoá: hiện tối đa bấy nhiêu hex (máy chủ trả thêm 1 dòng để biết còn nữa)
const SEARCH_LIMIT = 500;

const fmtTime = (s?: string | null) => (s ? new Date(s).toLocaleString('vi-VN', { hour12: false }) : '');

// Giá trị tiền gốc là triệu đồng (xem utils/money.ts) — hiển thị Tỷ, 2 chữ số thập phân
const toNum = (v: unknown) => {
  const n = typeof v === 'number' ? v : Number(String(v ?? '').replace(/,/g, ''));
  return Number.isFinite(n) ? n : 0;
};
const money = (v: unknown) =>
  formatTrieuAsTy(toNum(v));

// Tách nhiều mã theo dấu phẩy, chấm phẩy hoặc khoảng trắng
const splitCodes = (s: string) =>
  Array.from(new Set(s.split(/[,;\s]+/).map(t => t.trim()).filter(Boolean)));

// Tìm các mã bị nhập lặp trong chuỗi dán vào (mã -> số lần xuất hiện, theo thứ tự xuất hiện đầu tiên)
const findDuplicates = (s: string) => {
  const count = new Map<string, number>();
  s.split(/[,;\s]+/).map(t => t.trim()).filter(Boolean)
    .forEach(t => count.set(t, (count.get(t) ?? 0) + 1));
  return Array.from(count.entries())
    .filter(([, n]) => n > 1)
    .map(([code, n]) => ({ code, count: n }));
};

// Tìm hàng loạt khi: có dấu phẩy, hoặc đa số các phần là dãy số >= 6 chữ số (và có ít nhất 2 dãy)
// (mã hex 9 số, mã nhà máy 12 số). Một mã gõ sai/thừa dấu cách (vd "25 0301646") không làm hỏng cả lượt tìm.
// Tên công trình có dấu cách vẫn tìm bình thường vì hầu hết các phần không phải số dài.
const isBulk = (s: string) => {
  const t = splitCodes(s);
  if (t.length < 2) return false;
  if (/[,;]/.test(s)) return true;
  const longNums = t.filter(x => /^\d{6,}$/.test(x)).length;
  return longNums >= 2 && longNums >= t.length / 2;
};

// Sắp kết quả theo đúng thứ tự mã người dùng nhập (khớp hex hoặc mã nhà máy).
// Ưu tiên khớp chính xác, sau đó khớp một phần; hex không khớp mã nào xếp cuối, giữ nguyên thứ tự gốc.
const orderByCodes = (hits: HexHit[], codes: string[]) => {
  const rank = (h: HexHit) => {
    const hex = String(h.hex ?? '');
    const nm = String(h.maNhaMay ?? '');
    let i = codes.findIndex(c => c === hex || c === nm);
    if (i < 0) i = codes.findIndex(c => c.length >= 6 && (hex.includes(c) || nm.includes(c)));
    return i < 0 ? Number.MAX_SAFE_INTEGER : i;
  };
  return hits
    .map((h, idx) => ({ h, idx, r: rank(h) }))
    .sort((a, b) => a.r - b.r || a.idx - b.idx)
    .map(x => x.h);
};

// Bản đồ vị trí MRA (GET /api/xuong/vi-tri-bop): tìm HEX đọc bảng PC (hex-search) nên tự phủ như Tổng quan.
// Giữ 1 bản cho cả phiên, hỏi lại kèm ver (máy chủ trả same khi chưa đổi); lỗi => giữ bản cũ / theo PC.
let banMraNho: BanDoMra | null = null;
const taiBanMra = async (): Promise<BanDoMra | null> => {
  const r = await xuongSetupApi.viTriBop(banMraNho?.ver);
  if (r.ok && 'map' in r.data) banMraNho = { ver: r.data.ver, map: r.data.map };
  return banMraNho;
};
/**
 * Dòng BOP đã phủ MRA của 1 kết quả tìm (cùng luật core/viTriMra: bỏ HỦY, P022/P025, GCVT); không phủ => null.
 * nhan: nhãn BOP theo mã lấy từ MỌI kết quả tìm (chuỗi PC thật), để không chỉ dựa vào 1 dòng rồi rơi về nhãn dự phòng.
 */
const dongMra = (h: HexHit, ban: BanDoMra | null, nhan?: Map<string, string>): DataRow | null => {
  if (!ban) return null;
  const r = phuViTriMra([{
    hex: h.hex, bop: h.bop ?? '', tinh_trang: h.tinhTrang ?? '', tinh_trang_ipo: h.tinhTrangIpo ?? '', so_ngay_cd_hien_tai: '',
  }], [], ban, Date.now(), nhan);
  return r.soPhu ? r.rows[0] : null;
};

function Field({ label, value, className = '' }: { label: string; value: ReactNode; className?: string }) {
  return (
    <div className={className}>
      <p className="text-xs font-semibold text-slate-400">{label}</p>
      <p className="break-words text-sm text-slate-800">{value || '—'}</p>
    </div>
  );
}

// Ô ghi chú: mặc định chỉ hiện phần đầu (khoảng 1 mục), dài hơn thì có nút "Xem thêm"
function NoteCell({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  const [overflow, setOverflow] = useState(false);
  const boxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const box = boxRef.current;
    const inner = box?.firstElementChild;
    if (!box || !inner) return;
    const check = () => { if (!expanded) setOverflow(box.scrollHeight > box.clientHeight + 4); };
    check();
    const ro = new ResizeObserver(check);
    ro.observe(inner); // theo dõi nội dung bên trong (ảnh tải xong sẽ đổi chiều cao)
    return () => ro.disconnect();
  }, [text, expanded]);

  return (
    <div>
      <div ref={boxRef} className={`relative ${expanded ? '' : 'max-h-[13rem] overflow-hidden'}`}>
        <div><NoteContent text={text} /></div>
        {!expanded && overflow && (
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-10 bg-gradient-to-t from-white to-transparent" />
        )}
      </div>
      {overflow && (
        <button
          type="button"
          onClick={() => setExpanded(e => !e)}
          className="mt-1 w-full rounded-lg bg-slate-100 py-1.5 text-xs font-medium text-slate-600 active:bg-slate-200"
        >
          {expanded ? 'Thu gọn ▴' : 'Xem thêm ▾'}
        </button>
      )}
    </div>
  );
}

function VmItemCard({ v }: { v: VuongMacItem }) {
  return (
    <div className={`rounded-lg border p-2 ${v.isResolved ? 'border-emerald-200 bg-emerald-50' : 'border-red-200 bg-red-50'}`}>
      <div className="mb-1"><StatusPill v={v} /></div>
      <p className="whitespace-pre-wrap break-words">{v.content}</p>
      <p className="mt-1 text-xs text-slate-500">
        {v.handler ? `Xử lý: ${v.handler} · ` : ''}{v.bot ? `BOT: ${v.bot} · ` : ''}{v.createdBy} · {fmtTime(v.createdAt)}
      </p>
    </div>
  );
}

export default function HexLookup({ presetQ = '' }: { presetQ?: string } = {}) {
  const [q, setQ] = useState(presetQ);
  // Mở từ nơi khác với mã có sẵn (vd. nút "Tra cứu" trong chi tiết vướng mắc)
  useEffect(() => { if (presetQ) setQ(presetQ); }, [presetQ]);
  const [hits, setHits] = useState<HexHit[]>([]);
  const [missing, setMissing] = useState<string[]>([]);
  const [bulkInfo, setBulkInfo] = useState<BulkInfo | null>(null);
  // Tìm theo từ khoá (công trình / hạng mục…) có hơn SEARCH_LIMIT hex => chỉ hiện SEARCH_LIMIT hex đầu
  const [truncated, setTruncated] = useState(false);
  const [counts, setCounts] = useState<Counts>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [openHex, setOpenHex] = useState<string | null>(null);
  const [details, setDetails] = useState<Record<string, Detail | 'loading'>>({});
  const [xuongMo, setXuongMo] = useState<Set<string>>(new Set());
  // Vị trí công đoạn ở xưởng (MRA) theo hex: chuỗi ngắn, null = không có, 'loi' = chưa tải được
  const [mra, setMra] = useState<Record<string, string | null | 'loi'>>({});
  const [banMra, setBanMra] = useState<BanDoMra | null>(banMraNho);
  // Nhãn BOP theo mã từ các kết quả tìm (chuỗi PC phổ biến nhất) — chỉ tính khi bản đồ MRA đang bật
  const nhanHits = useMemo(
    () => (banMra && banMra.ver !== 'off' && hits.length ? nhanTheoMa(hits.map(x => ({ bop: x.bop ?? '' })), 'bop') : undefined),
    [hits, banMra],
  );
  useEffect(() => {
    let huy = false;
    taiBanMra().then(b => { if (!huy) setBanMra(b); }, () => { /* lỗi mạng: theo PC */ });
    return () => { huy = true; };
  }, []);
  const [addFor, setAddFor] = useState<HexHit | null>(null);
  const [toast, setToast] = useState('');
  const reqId = useRef(0);
  // Có dữ liệu mới => tìm lại ngầm đúng chuỗi đang hiện (giữ kết quả cũ tới khi có số mới, lỗi thì giữ)
  const moc = useMocBang(['production', 'inventory', 'vuongMac']);
  const daTim = useRef<string | null>(null);
  const lanCt = useRef(0);
  const ctMoi = useRef<Record<string, number>>({}); // lần gọi chi tiết mới nhất của từng hex

  const flash = (m: string) => { setToast(m); setTimeout(() => setToast(''), 2500); };

  useEffect(() => {
    const raw = q.trim();
    const bulk = isBulk(raw);

    const im = daTim.current === raw;
    if (!im) daTim.current = null;
    if (!getToken()) { if (!im) { setError(UNAUTHORIZED); setLoading(false); } return; }
    if (!bulk && raw.length < 2) {
      reqId.current++;
      setHits([]); setCounts({}); setMissing([]); setBulkInfo(null); setTruncated(false); setError(''); setLoading(false);
      return;
    }

    const id = ++reqId.current;
    const t = setTimeout(async () => {
      if (!im) { setLoading(true); setError(''); }
      try {
        let r: HexHit[];
        let miss: string[] = [];
        let info: BulkInfo | null = null;
        let cut = false;
        if (bulk) {
          const all = splitCodes(raw);
          const used = all.slice(0, BULK_LIMIT);
          // Mã quá ngắn (vd "25" do gõ cách nhầm) không thể là hex/mã nhà máy: báo "không tìm thấy", không gửi lên API
          const valid = used.filter(c => c.length >= 4);
          const b = await searchHexBulk(valid, []);
          r = orderByCodes(b.hits, used);
          miss = [...used.filter(c => c.length < 4), ...b.missing]
            .sort((x, y) => used.indexOf(x) - used.indexOf(y));
                    const sameHex = r
            .map(h => ({
              hex: String(h.hex ?? ''),
              codes: used.filter(c => c === String(h.hex ?? '') || c === String(h.maNhaMay ?? '')),
            }))
            .filter(x => x.codes.length > 1);
          info = {
            total: used.length,
            found: Math.max(0, used.length - miss.length),
            skipped: all.length - used.length,
            duplicates: findDuplicates(raw),
            sameHex,
            entered: raw.split(/[,;\s]+/).map(t => t.trim()).filter(Boolean).length,
          };
        } else {
          // Xin thêm 1 dòng để biết kết quả có bị cắt không
          r = await searchHex(raw, '', SEARCH_LIMIT + 1);
          cut = r.length > SEARCH_LIMIT;
          if (cut) r = r.slice(0, SEARCH_LIMIT);
        }
        if (id !== reqId.current) return;
        daTim.current = raw;
        setHits(r); setMissing(miss); setBulkInfo(info); setTruncated(cut);

        const map = await fetchVuongMacList(r.map(h => h.hex), im);
        if (id !== reqId.current) return;
        const c: Counts = {};
        r.forEach(h => {
          const l = map[h.hex] || [];
          c[h.hex] = { open: l.filter(v => !v.isResolved).length, done: l.filter(v => v.isResolved).length };
        });
        setCounts(c);
      } catch (e: any) {
        if (id === reqId.current && !im) setError(e.message || 'Không tìm được');
      } finally {
        if (id === reqId.current) setLoading(false);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [q, moc]);

  const loadDetail = useCallback(async (hex: string, im = false) => {
    const lan = ++lanCt.current;
    ctMoi.current[hex] = lan;
    if (!im) setDetails(d => ({ ...d, [hex]: 'loading' }));
    try {
      const [notes, map] = await Promise.all([fetchHexNotes(hex), fetchVuongMacList([hex], im)]);
      if (ctMoi.current[hex] !== lan) return;
      const items = map[hex] || [];
      setDetails(d => ({ ...d, [hex]: { notes, items } }));
      setCounts(c => ({
        ...c,
        [hex]: { open: items.filter(v => !v.isResolved).length, done: items.filter(v => v.isResolved).length },
      }));
    } catch (e: any) {
      if (im || ctMoi.current[hex] !== lan) return;
      setDetails(d => { const n = { ...d }; delete n[hex]; return n; });
      flash(e.message === UNAUTHORIZED ? 'Phiên đăng nhập đã hết hạn' : (e.message || 'Không tải được chi tiết'));
    }
  }, []);

  // Cửa sổ chi tiết: openHex = hex đang xem, idx = vị trí trong danh sách kết quả
  const modalBodyRef = useRef<HTMLDivElement>(null);
  const idx = openHex ? hits.findIndex(h => h.hex === openHex) : -1;

  // Có dữ liệu mới: hex đang xem gọi lại ngầm, các hex khác bỏ bản nhớ (mở lại thì tải)
  useEffect(() => {
    if (!moc) return;
    const x = openHex ? details[openHex] : undefined;
    ctMoi.current = {};
    setDetails(openHex && x ? { [openHex]: x } : {});
    if (openHex && x) loadDetail(openHex, x !== 'loading');
  }, [moc]); // eslint-disable-line react-hooks/exhaustive-deps

  const openDetail = (hex: string) => {
    setOpenHex(hex);
    if (!details[hex]) loadDetail(hex);
    if (!(hex in mra) || mra[hex] === 'loi') {
      xuongSetupApi.tomTat([hex]).then(r => setMra(m => ({ ...m, [hex]: r.ok ? dongXuongMra(r.data.tomTat[hex]) : 'loi' })));
    }
  };

  const go = (delta: number) => {
    const n = idx + delta;
    if (idx < 0 || n < 0 || n >= hits.length) return;
    openDetail(hits[n].hex);
  };

  // Phím tắt: ← trước, → sau; chỉ đóng bằng nút ✕ (bỏ qua khi đang gõ chữ hoặc đang mở form thêm vướng mắc)
  useEffect(() => {
    if (!openHex) return;
    const onKey = (e: KeyboardEvent) => {
      if (addFor) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === 'ArrowRight') go(1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openHex, addFor, idx, hits]); // eslint-disable-line react-hooks/exhaustive-deps

  // Chuyển hex thì cuộn nội dung về đầu; tìm kiếm mới làm hex đang xem biến mất thì đóng cửa sổ
  useEffect(() => { modalBodyRef.current?.scrollTo({ top: 0 }); }, [openHex]);
  useEffect(() => { if (openHex && idx === -1) setOpenHex(null); }, [openHex, idx]);

  const goLogin = () => {
    sessionStorage.setItem('after_login', '/m?tab=lookup');
    window.location.href = '/';
  };

  const hint = !error && !loading && hits.length === 0
    ? (q.trim().length < 2
        ? 'Nhập mã hex, mã nhà máy, công trình hoặc hạng mục (từ 2 ký tự). Dán nhiều mã cách nhau bằng dấu phẩy hoặc dấu cách để tìm hàng loạt.'
        : 'Không tìm thấy hex nào phù hợp.')
    : '';

  // Badge tồn đọng / đã xử lý, dùng chung cho thẻ (mobile) và bảng (desktop)
  const badges = (hex: string) => {
    const c = counts[hex];
    if (!c || (!c.open && !c.done)) return null;
    return (
      <div className="flex shrink-0 flex-wrap gap-1 text-xs font-medium">
        {c.open > 0 && <span className="rounded-full bg-red-100 px-2 py-0.5 text-red-600">{c.open} tồn đọng</span>}
        {c.done > 0 && <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-emerald-700">{c.done} đã xử lý</span>}
      </div>
    );
  };

  // Phần chi tiết khi mở một hex (dùng chung 2 kiểu hiển thị)
  const renderDetail = (h: HexHit) => {
    const d = details[h.hex];
    const m = dongMra(h, banMra, nhanHits);
    // Có bản đồ MRA (đang bật) => dòng không phủ ghi rõ "theo kiểm tay PC"
    const mraBat = !!banMra && banMra.ver !== 'off';
    return (
      <div className="space-y-4 pt-3 text-sm text-slate-700">
        {/* Các cột thông tin, xếp ngang */}
        <div className="grid grid-cols-2 gap-x-4 gap-y-3 rounded-lg bg-slate-50 p-3 sm:grid-cols-[repeat(auto-fill,minmax(180px,1fr))]">
          <Field label="Công trình" value={h.congTrinh} className="col-span-full" />
          <Field label="Hạng mục" value={h.hangMuc} className="col-span-full" />
          <Field label="Mã nhà máy" value={h.maNhaMay} />
          <Field label={NHAN_KHU_VUC_SX} value={h.xuong} />
          <Field label="BOP" value={m ? (
            <>{String(m.bop || '')}<NhanMra row={m} className="ml-1" /><DongNguonBop row={m} /></>
          ) : h.bop ? (
            <>{h.bop}<DongNguonBop row={null} hienPc={mraBat} /></>
          ) : null} />
          {mra[h.hex] === 'loi'
            ? <Field label="Ở xưởng" value={<span className="text-slate-400">chưa tải được</span>} />
            : mra[h.hex] && <Field label="Ở xưởng" value={<span className="text-emerald-700">{mra[h.hex]}</span>} />}
          <Field label="Tình trạng" value={h.tinhTrang} />
          <Field label="Phân loại nhóm SP" value={h.phanLoai ? nhanNhomSP(h.phanLoai) : h.phanLoai} />
          <Field label="Trị giá đơn hàng tổng" value={money(h.triGia)} />
          <Field label="Thành tiền tính phiếu" value={money(h.thanhTienPhieu)} />
          <Field label="Thành tiền nhập kho" value={<span className="font-medium text-indigo-700">{money(h.thanhTienKho)}</span>} />
          <p className="col-span-full text-xs text-slate-400">Đơn vị tiền: {TY_UNIT_LABEL}</p>
        </div>

        {d === 'loading' || !d ? (
          <p className="text-slate-400">Đang tải chi tiết...</p>
        ) : (
          <>
            {/* Ghi chú: mỗi ô chỉ hiện phần đầu, bấm "Xem thêm" để mở đủ; máy tính là bảng 5 cột */}
            <div className="space-y-3 md:hidden">
              {NOTE_LABELS.map(([key, label]) => (
                <div key={key} className="min-w-0">
                  <p className="mb-1 font-semibold text-slate-500">{label}</p>
                  {d.notes[key]
                    ? <NoteCell text={d.notes[key] as string} />
                    : <p className="text-slate-300">—</p>}
                </div>
              ))}
            </div>
            <div className={`${khung} hidden md:block`}>
              <table className={`${table} min-w-[1000px] table-fixed`}>
                <thead className={thead}>
                  <tr>
                    {NOTE_LABELS.map(([key, label]) => (
                      <th key={key} className={thC}>{label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    {NOTE_LABELS.map(([key]) => (
                      <td key={key} className={`${tdB} min-w-0 align-top`}>
                        {d.notes[key]
                          ? <NoteCell text={d.notes[key] as string} />
                          : <span className="text-slate-300">—</span>}
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>

            {/* Vướng mắc 6M */}
            <div className="space-y-2">
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-slate-500">Vướng mắc 6M ({d.items.length})</p>
                <button
                  type="button"
                  onClick={() => setAddFor(h)}
                  className="shrink-0 rounded-full bg-red-600 px-3 py-1.5 text-sm font-medium text-white shadow-sm active:scale-95"
                >
                  + Thêm vướng mắc
                </button>
              </div>

              {/* Điện thoại: xếp dọc theo từng loại */}
              <div className="space-y-2 md:hidden">
                {FIVE_M_CATEGORIES.map(cat => {
                  const list = d.items.filter(v => v.category === cat);
                  return (
                    <div key={cat} className="min-w-0 rounded-lg border border-slate-200 p-2">
                      <p className={`text-xs font-semibold ${VM_TEXT[cat]}`}>{FIVE_M_LABELS[cat]} ({list.length})</p>
                      {list.length === 0 ? (
                        <p className="text-slate-300">—</p>
                      ) : (
                        <div className="mt-1 space-y-1.5">{list.map(v => <VmItemCard key={v.id} v={v} />)}</div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Máy tính: bảng 6 cột (mỗi loại 6M một cột) */}
              <div className={`${khung} hidden md:block`}>
                <table className={`${table} min-w-[1200px] table-fixed`}>
                  <thead className={thead}>
                    <tr>
                      {FIVE_M_CATEGORIES.map(cat => (
                        <th key={cat} className={thC}>
                          {FIVE_M_LABELS[cat]} ({d.items.filter(v => v.category === cat).length})
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      {FIVE_M_CATEGORIES.map(cat => {
                        const list = d.items.filter(v => v.category === cat);
                        return (
                          <td key={cat} className={`${tdB} min-w-0 align-top`}>
                            {list.length === 0
                              ? <span className="text-slate-300">—</span>
                              : <div className="space-y-1.5">{list.map(v => <VmItemCard key={v.id} v={v} />)}</div>}
                          </td>
                        );
                      })}
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Tiến độ ở xưởng (mục Xưởng — quyết định 6A); chỉ tải khi mở */}
            <details className="rounded-lg border border-slate-200" onToggle={e => {
              const mo = (e.currentTarget as HTMLDetailsElement).open;
              setXuongMo(s => { const t = new Set(s); if (mo) t.add(h.hex); else t.delete(h.hex); return t; });
            }}>
              <summary className="cursor-pointer px-3 py-2 font-semibold text-slate-600">Tiến độ ở xưởng (công đoạn, giờ công)</summary>
              {xuongMo.has(h.hex) && <div className="border-t border-slate-200 p-2"><XuongHexChiTiet hex={h.hex} /></div>}
            </details>
          </>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-[calc(env(safe-area-inset-bottom)+72px)]">
      <header className="sticky top-0 z-10 space-y-2 border-b border-slate-200 bg-white px-4 pb-3 pt-[calc(env(safe-area-inset-top)+12px)] md:px-6 md:pb-4 md:pt-5">
        <div className="flex items-baseline justify-between gap-3">
          <h1 className="text-lg font-semibold text-slate-900 md:text-xl">Tra cứu HEX</h1>
          <span className="text-sm text-slate-500">{loading ? 'Đang tìm...' : hits.length ? `${truncated ? 'hơn ' : ''}${hits.length} hex` : ''}</span>
        </div>

        <div className="relative">
          <Search size={18} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
          <input
            value={q}
            onChange={e => setQ(e.target.value)}
            placeholder="Mã HEX / mã nhà máy (nhiều mã cách nhau bằng dấu phẩy hoặc dấu cách), công trình, hạng mục…"
            className="h-11 w-full rounded-xl border border-slate-300 bg-white pl-10 pr-3 text-base text-slate-900 placeholder:text-slate-400 focus:border-slate-500 focus:outline-none"
            inputMode="search"
            autoFocus
          />
        </div>
      </header>

      <main className="mx-auto max-w-[1800px] space-y-3 p-4">
        {error === UNAUTHORIZED ? (
          <div className="space-y-2 rounded-lg bg-red-100 p-3 text-base text-red-700">
            <p>Bạn chưa đăng nhập hoặc phiên đã hết hạn.</p>
            <button onClick={goLogin} className="rounded-lg bg-red-600 px-3 py-1.5 text-sm font-medium text-white">Đăng nhập</button>
          </div>
        ) : error ? (
          <p className="rounded-lg bg-red-100 p-3 text-base text-red-700">{error}</p>
        ) : null}

        {/* Kết quả tìm hàng loạt: tìm thấy bao nhiêu mã, không tìm thấy bao nhiêu mã */}
        {bulkInfo && !loading && !error && (
          <div className="space-y-2">
            <p
              className={`rounded-lg p-3 text-base ${
                bulkInfo.found === 0 ? 'bg-red-100 text-red-700' : 'bg-emerald-100 text-emerald-800'
              }`}
            >
              {bulkInfo.found === 0 ? '❌' : '✅'} Tìm thấy <b>{bulkInfo.found}</b>/{bulkInfo.total} mã
              {missing.length > 0 && <> · không tìm thấy <b>{missing.length}</b> mã</>}
            </p>

            {missing.length > 0 && (
              <div className="rounded-lg bg-amber-100 p-3 text-base text-amber-800">
                <p className="font-medium">⚠️ {missing.length} mã không tìm thấy:</p>
                <p className="mt-1 max-h-32 overflow-y-auto break-words text-sm">{missing.join(', ')}</p>
              </div>
            )}

            {bulkInfo.skipped > 0 && (
              <p className="rounded-lg bg-slate-200 p-3 text-sm text-slate-700">
                ℹ️ Mỗi lần chỉ tìm tối đa {BULK_LIMIT} mã, đã bỏ qua {bulkInfo.skipped} mã cuối.
              </p>
            )}
                        {bulkInfo.duplicates.length > 0 && (
              <div className="rounded-lg bg-amber-100 p-3 text-base text-amber-800">
                <p className="font-medium">
                  ⚠️ Có {bulkInfo.duplicates.length} mã bị nhập trùng, đã gộp thành 1 kết quả
                  (đã dán {bulkInfo.entered} mã, còn {bulkInfo.total} mã khác nhau):
                </p>
                <p className="mt-1 max-h-24 overflow-y-auto break-words text-sm">
                  {bulkInfo.duplicates.map(d => `${d.code} (×${d.count})`).join(', ')}
                </p>
              </div>
            )}

            {bulkInfo.sameHex.length > 0 && (
              <div className="rounded-lg bg-amber-100 p-3 text-base text-amber-800">
                <p className="font-medium">
                  ⚠️ {bulkInfo.sameHex.length} hex được nhập bằng nhiều mã khác nhau (hex và mã nhà máy cùng một dòng):
                </p>
                <ul className="mt-1 max-h-24 overflow-y-auto space-y-0.5 text-sm">
                  {bulkInfo.sameHex.map(x => (
                    <li key={x.hex}>Hex {x.hex}: {x.codes.join(' = ')}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {truncated && !loading && !error && (
          <p className="rounded-lg bg-amber-100 p-3 text-base text-amber-800">
            ⚠️ Có hơn {SEARCH_LIMIT} hex khớp — đang hiện {SEARCH_LIMIT} hex đầu (theo mã hex). Gõ cụ thể hơn (tên hạng mục, mã hex…) để thu hẹp.
          </p>
        )}

        {hint && <p className="py-12 text-center text-base text-slate-400">{hint}</p>}

        {/* ===== ĐIỆN THOẠI: thẻ xếp dọc ===== */}
             {/* ===== ĐIỆN THOẠI: thẻ xếp dọc, bấm để mở cửa sổ chi tiết ===== */}
        <div className="space-y-3 md:hidden">
          {hits.map((h, i) => (
            <article key={h.hex} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
              <button className="w-full text-left" onClick={() => openDetail(h.hex)}>
                <div className="flex items-start justify-between gap-2">
                  <p className="text-base font-semibold text-slate-900">
                    <span className="mr-2 text-sm font-medium tabular-nums text-slate-400">{i + 1}.</span>{h.hex}
                  </p>
                  {badges(h.hex)}
                </div>
                <p className="mt-0.5 text-sm text-slate-600">{h.congTrinh || '—'}{h.hangMuc ? ` · ${h.hangMuc}` : ''}</p>
                <div className="flex flex-wrap gap-x-3 text-xs text-slate-400">
                  {h.maNhaMay && <span>Mã NM {h.maNhaMay}</span>}
                  {h.xuong && <span>Xưởng {h.xuong}</span>}
                </div>
              </button>
            </article>
          ))}
        </div>

        {/* ===== MÁY TÍNH: bảng ngang, bấm dòng để mở cửa sổ chi tiết ===== */}
        {hits.length > 0 && (
          <div className={`${khung} hidden bg-white md:block`}>
            <table className={`${table} min-w-[900px]`}>
              <thead className={thead}>
                <tr>
                  {['STT', 'Hex', 'Mã nhà máy', 'Công trình', 'Hạng mục', NHAN_KHU_VUC_SX, 'Tình trạng', 'Vướng mắc'].map(t => (
                    <th key={t} className={`${thC} whitespace-nowrap`}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {hits.map((h, i) => (
                  <tr
                    key={h.hex}
                    onClick={() => openDetail(h.hex)}
                    className={`cursor-pointer hover:bg-slate-50 ${openHex === h.hex ? 'bg-slate-100' : ''}`}
                  >
                    <td className={`${tdSo} text-slate-500`}>{i + 1}</td>
                    <td className={`${tdB} whitespace-nowrap tabular-nums`}>{h.hex}</td>
                    <td className={`${tdB} whitespace-nowrap tabular-nums`}>{h.maNhaMay || '—'}</td>
                    <td className={tdB}>{h.congTrinh || '—'}</td>
                    <td className={tdB}>{h.hangMuc || '—'}</td>
                    <td className={`${tdB} whitespace-nowrap`}>{h.xuong || '—'}</td>
                    <td className={`${tdB} whitespace-nowrap`}>{h.tinhTrang || '—'}</td>
                    <td className={tdB}>{badges(h.hex) ?? <span className="text-slate-300">—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

    
      </main>

           {openHex && idx >= 0 && (() => {
        const h = hits[idx];
        const arrowCls =
          'absolute top-1/2 z-10 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full ' +
          'border border-slate-200 bg-white text-lg text-slate-700 shadow-lg transition ' +
          'hover:bg-slate-100 active:scale-95 disabled:cursor-not-allowed disabled:opacity-30 disabled:hover:bg-white';

        return createPortal(
          <div
            className="fixed inset-0 z-[55] flex items-end justify-center bg-black/40 md:items-center md:px-20 md:py-6"
          >
            {/* Khung ngoài (relative) để đặt 2 nút tới/lui nằm ngoài hai mép cửa sổ */}
            <div
              className="relative w-full md:max-w-[1600px]"
              onClick={e => e.stopPropagation()}
            >
              <button
                type="button"
                onClick={() => go(-1)}
                disabled={idx <= 0}
                title="Hex trước (←)"
                aria-label="Hex trước"
                className={`${arrowCls} left-2 md:-left-16`}
              >
                ◀
              </button>
              <button
                type="button"
                onClick={() => go(1)}
                disabled={idx >= hits.length - 1}
                title="Hex sau (→)"
                aria-label="Hex sau"
                className={`${arrowCls} right-2 md:-right-16`}
              >
                ▶
              </button>

              {/* Cửa sổ */}
              <div className="flex max-h-[94vh] w-full flex-col overflow-hidden rounded-t-2xl bg-white shadow-xl md:h-[90vh] md:max-h-none md:rounded-2xl">
                {/* Thanh tiêu đề: số thứ tự, hex, đóng */}
                <div className="flex items-center gap-3 border-b border-slate-200 px-5 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="text-base font-semibold text-slate-900">
                      <span className="mr-2 rounded-full bg-slate-100 px-2 py-0.5 text-sm font-medium tabular-nums text-slate-600">
                        {idx + 1}/{hits.length}
                      </span>
                      Hex {h.hex}
                    </p>
                    <p className="truncate text-sm text-slate-500">
                      {h.congTrinh || '—'}{h.hangMuc ? ` · ${h.hangMuc}` : ''}
                    </p>
                  </div>

                  {badges(h.hex)}
                  <button
                    type="button"
                    onClick={() => setOpenHex(null)}
                    aria-label="Đóng"
                    title="Đóng"
                    className="px-2 text-xl leading-none text-slate-400 hover:text-slate-700"
                  >
                    ✕
                  </button>
                </div>

                {/* Nội dung chi tiết */}
                <div ref={modalBodyRef} className="flex-1 overflow-y-auto px-5 pb-[calc(env(safe-area-inset-bottom)+16px)]">
                  {renderDetail(h)}
                </div>
              </div>
            </div>
          </div>,
          document.body
        );
      })()}

      {addFor && (
        <FormSheet
          preset={addFor}
          onClose={() => setAddFor(null)}
          onDone={(_item, msg) => { const hex = addFor.hex; setAddFor(null); flash(msg); loadDetail(hex); }}
        />
      )}

      {toast && createPortal(
        <div className="fixed bottom-[calc(env(safe-area-inset-bottom)+6rem)] left-1/2 z-[90] max-w-[90vw] -translate-x-1/2 rounded-full bg-slate-900 px-4 py-2 text-sm text-white shadow-lg">
          {toast}
        </div>,
        document.body
      )}
    </div>
  );
}
