import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Eye } from 'lucide-react';
import { extractStage, remainBucketOf } from '../../core/stages';

// ============================================================================
// Thẻ phễu "Tình trạng đơn hàng AATN" (trang Tổng quan) — phương án A (docs/designs/figma-thiet-ke-lai/9a):
// giữ dáng phễu (thanh căn giữa, rộng theo giá trị), bỏ khung tam giác nét đứt; công đoạn gom 3 nhóm có tiêu đề + tổng
// (Chưa sản xuất · Đang trên chuyền · Nhập kho chưa đủ · Trong kho), màu theo nhóm. Nhóm theo remainBucketOf, chỉ
// thanh P022 tồn kho thực tế (đơn vị mã SAP) đứng riêng, không cộng với hạng mục.
// ============================================================================

export interface FunnelCardItem {
  id: string;
  name: string;
  value: number;
  /** Độ rộng thanh theo % (bước lớn nhất = 100) */
  percentage: number;
}

type Nhom = 'chua' | 'chuyen' | 'thieu' | 'kho';
const NHOM: Array<{ key: Nhom; label: string; chu: string }> = [
  { key: 'chua', label: 'Chưa sản xuất', chu: 'text-slate-600' },
  { key: 'chuyen', label: 'Đang trên chuyền', chu: 'text-amber-700' },
  { key: 'thieu', label: 'Nhập kho chưa đủ', chu: 'text-violet-700' },
  { key: 'kho', label: 'Trong kho', chu: 'text-emerald-700' },
];
const nhomCua = (id: string): Nhom => {
  if (id === 'P022') return 'kho';
  const b = remainBucketOf('', extractStage(id));
  return b === 'onLine' ? 'chuyen' : b === 'shortfall' ? 'thieu' : 'chua';
};
// Chưa sản xuất: xám đậm -> nhạt dần theo thứ tự; trên chuyền: cam; kho: xanh (nhập chưa đủ nhạt hơn)
const mauThanh = (id: string, thuTu: number) => {
  const n = nhomCua(id);
  if (n === 'chua') return ['#3f4654', '#5b6170', '#7a8394'][thuTu] ?? '#7a8394';
  if (n === 'chuyen') return '#f7941d';
  return n === 'kho' ? '#12805c' : '#a78bfa';
};
/** "P001. Chưa triển khai" → ["Chưa triển khai", "P001"]; "GCVT (sau P013)" → ["GCVT (sau P013)", ""] */
const tachTen = (name: string): [string, string] => {
  const m = name.match(/^(P\d{3}(?:\/P\d{3})?)\.\s*(.*)$/);
  return m ? [m[2], m[1]] : [name, ''];
};

/** Chú thích nguồn vị trí công đoạn (phễu, Điểm nghẽn): n = số hạng mục đang lấy vị trí từ MRA; 0 => không hiện */
export const chuThichNguonBop = (n: number): string =>
  n > 0 ? `Vị trí P012–P021: MRA cho ${n.toLocaleString('vi-VN')} hạng mục đã triển khai, còn lại theo kiểm tay PC` : '';

interface FunnelCardProps<T extends FunnelCardItem> {
  title?: string;
  subtitle: React.ReactNode;
  /** Đơn vị của con số trên thanh (vd. "Tỷ đồng", "Hạng mục") */
  unit?: string;
  items: T[];
  /** Chữ trên thanh */
  barLabel: (item: T) => string;
  /** Chữ khi rê chuột */
  barTitle: (item: T) => string;
  /** Có giá trị => thanh bấm được (có onBarSelect thì đây là bấm ĐÚP) */
  onBarClick?: (item: T) => void;
  /**
   * Bấm 1 lần vào thanh (người dùng 28/11/2026: bấm 1 lần lọc thẻ Nhóm đơn hàng, bấm đúp mở chi tiết).
   * Không truyền => bấm 1 lần gọi onBarClick như cũ.
   */
  onBarSelect?: (item: T) => void;
  /** Thanh đang chọn (viền đậm, các thanh khác mờ đi) */
  selectedId?: string | null;
  /** Thanh không chọn được bằng bấm 1 lần (vd. tồn kho thực tế không cùng nguồn bảng sản xuất) */
  khongChon?: (item: T) => boolean;
  onDetail: () => void;
  className?: string;
  /** Số hạng mục lấy vị trí từ MRA; không truyền => đọc soPhuMra của trang (App context) */
  soPhuMra?: number;
}

export function FunnelCard<T extends FunnelCardItem>({
  title = 'Tình trạng đơn hàng AATN', unit, items, barLabel, barTitle, onBarClick, onDetail, className = '',
  onBarSelect, selectedId = null, khongChon,
}: FunnelCardProps<T>) {
  // Tách bấm 1 lần / bấm đúp. Bấm chuột lần 1 (detail = 1) chờ 250ms rồi mới lọc; lần 2 (detail ≥ 2) không lọc.
  // Bấm đúp chậm (Windows nhận bấm đúp tới 500ms) mà lần 1 đã kịp lọc => khi mở chi tiết thì trả lại lựa chọn cũ.
  // Bàn phím (detail = 0): Space lọc ngay, Enter mở chi tiết.
  const henBam = useRef<ReturnType<typeof setTimeout> | null>(null);
  const daLoc = useRef<{ id: string; luc: number; truoc: string | null } | null>(null);
  useEffect(() => () => { if (henBam.current) clearTimeout(henBam.current); }, []);
  const chonNgay = (item: T) => {
    if (!onBarSelect || khongChon?.(item)) return;
    daLoc.current = { id: item.id, luc: performance.now(), truoc: selectedId };
    onBarSelect(item);
  };
  const bamMot = (item: T, detail: number) => {
    if (!onBarSelect) { onBarClick?.(item); return; }
    if (detail === 0) { chonNgay(item); return; }
    if (detail >= 2) { if (henBam.current) { clearTimeout(henBam.current); henBam.current = null; } return; }
    if (henBam.current) clearTimeout(henBam.current);
    henBam.current = setTimeout(() => { henBam.current = null; chonNgay(item); }, 250);
  };
  const moChiTiet = (item: T) => {
    if (henBam.current) { clearTimeout(henBam.current); henBam.current = null; }
    const lan1 = daLoc.current;
    if (onBarSelect && lan1 && lan1.id === item.id && performance.now() - lan1.luc < 700) {
      daLoc.current = null;
      // Trả về lựa chọn trước cú bấm đầu: trước đó chọn thanh khác => chọn lại thanh đó; còn lại bấm lại = hoàn tác
      const truoc = lan1.truoc && lan1.truoc !== item.id ? items.find(i => i.id === lan1.truoc) : undefined;
      onBarSelect(truoc ?? item);
    }
    onBarClick?.(item);
  };
  const bamDup = (item: T) => { if (onBarSelect) moChiTiet(item); };
  const coBam = !!(onBarClick || onBarSelect);
  const coChon = !!selectedId && items.some(i => i.id === selectedId);
  // Nhóm có dòng ngay sau "chuyen" (để lấy vạch dưới của khối)
  const coNhom = NHOM.filter(g => items.some(i => nhomCua(i.id) === g.key)).map(g => g.key);
  const sauChuyen = coNhom[coNhom.indexOf('chuyen') + 1] ?? null;
  const cot = 'grid grid-cols-[minmax(0,12rem)_minmax(0,1fr)] items-center gap-4 lg:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]';
  // Nhấn đường kẻ phễu ở đoạn "Đang trên chuyền" (người dùng 19/11/2026): đo vị trí nhóm so với khung SVG phễu
  // => y1..y2 (% chiều cao), vẽ đè hai cạnh đậm hơn ở đoạn đó; không tô nền, phần phễu còn lại giữ nguyên.
  const svgRef = useRef<SVGSVGElement>(null);
  const chuyenRef = useRef<HTMLDivElement>(null);   // vạch đứt đầu nhóm Đang trên chuyền
  const sauChuyenRef = useRef<HTMLDivElement>(null); // vạch đứt đầu nhóm ngay sau (không có => đáy nhóm)
  const nhomChuyenRef = useRef<HTMLDivElement>(null);
  const [doanChuyen, setDoanChuyen] = useState<{ y1: number; y2: number } | null>(null);
  // Thanh lố ra ngoài khung tam giác => tô đỏ (người dùng 28/11/2026). Đo giữa thanh so với 2 cạnh phễu
  // (trái x = y/2, phải x = 100 − y/2 theo % khung SVG); lưu chuỗi id để so tránh vòng lặp setState.
  const thanhRefs = useRef(new Map<string, HTMLElement>());
  const [lo, setLo] = useState('');
  useLayoutEffect(() => {
    const doLo = () => {
      const sv = svgRef.current?.getBoundingClientRect();
      if (!sv || sv.height <= 0 || sv.width <= 0) { setLo(''); return; }
      const ids: string[] = [];
      thanhRefs.current.forEach((el, id) => {
        const r = el.getBoundingClientRect();
        if (r.width <= 0) return;
        const y = Math.max(0, Math.min(100, ((r.top + r.height / 2 - sv.top) / sv.height) * 100));
        const trai = sv.left + sv.width * (y / 2) / 100, phai = sv.left + sv.width * (100 - y / 2) / 100;
        if (r.left < trai - 1 || r.right > phai + 1) ids.push(id);
      });
      const s = ids.sort().join('|');
      setLo(c => (c === s ? c : s));
    };
    doLo();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(doLo) : null;
    if (ro && svgRef.current) ro.observe(svgRef.current);
    // Thanh đổi rộng có hiệu ứng 500ms: theo dõi cả từng thanh để đo lại khi hiệu ứng xong
    if (ro) thanhRefs.current.forEach(el => ro.observe(el));
    return () => ro?.disconnect();
  });
  const loSet = new Set(lo ? lo.split('|') : []);
  useLayoutEffect(() => {
    const do_ = () => {
      const sv = svgRef.current?.getBoundingClientRect(), g = chuyenRef.current?.getBoundingClientRect();
      if (!sv || !g || sv.height <= 0) { setDoanChuyen(null); return; }
      const sau = sauChuyenRef.current?.getBoundingClientRect();
      const day = sau ? sau.top + sau.height / 2 : (nhomChuyenRef.current?.getBoundingClientRect().bottom ?? g.bottom);
      const pt = (v: number) => Math.max(0, Math.min(100, ((v - sv.top) / sv.height) * 100));
      const y1 = pt(g.top + g.height / 2), y2 = pt(day);
      setDoanChuyen(c => (c && Math.abs(c.y1 - y1) < 0.2 && Math.abs(c.y2 - y2) < 0.2 ? c : { y1, y2 }));
    };
    do_();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(do_) : null;
    if (ro && svgRef.current) ro.observe(svgRef.current);
    if (ro && nhomChuyenRef.current) ro.observe(nhomChuyenRef.current);
    return () => ro?.disconnect();
  });

  return (
    <div className={`flex flex-col rounded-2xl border border-slate-200 bg-white p-5 lg:p-6 ${className}`}>
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <h3 className="text-xl font-semibold text-slate-900">
            {title}{unit ? <span className="ml-1.5 text-base font-medium text-slate-600">({unit.toLowerCase().replace('tỷ đồng', 'tỷ')})</span> : null}
          </h3>
        </div>
        <button onClick={onDetail} title="Xem bảng chi tiết"
          className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50">
          <Eye size={15} aria-hidden /> Chi tiết
        </button>
      </div>

      <div className="relative mx-auto mt-2 flex w-full max-w-6xl flex-1 flex-col">
        {/* Khung phễu nét đứt sau các thanh: đáy rộng bằng cột thanh, nhọn dần xuống giữa (nằm cùng lưới với các dòng) */}
        <div className={`${cot} pointer-events-none absolute inset-0 grid-rows-[minmax(0,1fr)] overflow-hidden pb-1 pt-3`} style={{ alignItems: 'stretch' }} aria-hidden>
          <span />
          <svg ref={svgRef} className="block h-full min-h-0 w-full" viewBox="0 0 100 100" preserveAspectRatio="none">
            <polygon points="0,0 100,0 50,100" fill="#fef2f2" fillOpacity="0.45" stroke="#f87171" strokeOpacity="0.7"
              strokeWidth="1.25" strokeDasharray="5 4" vectorEffect="non-scaling-stroke" />
            {/* Khối Đang trên chuyền: viền hình thang đậm — 2 cạnh xiên (trái x = y/2, phải x = 100 − y/2) + vạch trên / dưới */}
            {doanChuyen && (() => {
              const { y1, y2 } = doanChuyen;
              const net = { stroke: '#dc2626', strokeWidth: 3, strokeDasharray: '7 4', vectorEffect: 'non-scaling-stroke' as const };
              return (<>
                <line x1={y1 / 2} y1={y1} x2={y2 / 2} y2={y2} {...net} />
                <line x1={100 - y1 / 2} y1={y1} x2={100 - y2 / 2} y2={y2} {...net} />
                <line x1={y1 / 2} y1={y1} x2={100 - y1 / 2} y2={y1} {...net} />
                <line x1={y2 / 2} y1={y2} x2={100 - y2 / 2} y2={y2} {...net} />
              </>);
            })()}
          </svg>
        </div>
        {NHOM.map(g => {
          const ds = items.filter(i => nhomCua(i.id) === g.key);
          if (!ds.length) return null;
          const tongNhom = ds.reduce((s, i) => s + i.value, 0);
          return (
            // Nhóm giãn theo số dòng => các dòng chia đều chiều cao khung (cao bằng khung Nhóm đơn hàng bên cạnh).
            // Nhãn nhóm "… · tổng" ở vạch đứt: bỏ 19/11/2026, người dùng cho thêm lại 28/11/2026
            <div key={g.key} ref={g.key === 'chuyen' ? nhomChuyenRef : undefined} className="relative flex flex-col" style={{ flexGrow: ds.length + 1 }}
              title={`${g.label}: ${barLabel({ ...ds[0], value: tongNhom })}`}>
              <div ref={g.key === 'chuyen' ? chuyenRef : sauChuyen === g.key ? sauChuyenRef : undefined}
                className="mb-1 mt-3 flex items-center gap-3 pl-[13rem] lg:pl-[17rem]">
                <span className="flex-1 border-t-2 border-dashed border-slate-200" aria-hidden />
                <span className={`relative z-[1] whitespace-nowrap bg-white pl-1 text-sm font-bold lg:text-base ${g.chu}`}>
                  {g.label} · {barLabel({ ...ds[0], value: tongNhom })}
                </span>
              </div>
              {ds.map((item, thuTu) => {
                const [ten, ma] = tachTen(item.name);
                const label = barLabel(item);
                const w = Math.min(100, item.value === 0 ? 6 : item.percentage);
                const style: React.CSSProperties = {
                  width: `${w}%`,
                  minWidth: `${label.length * 0.62 + 1.6}em`, // đủ chỗ cho con số trên thanh
                  backgroundColor: loSet.has(item.id) ? '#dc2626' : mauThanh(item.id, thuTu),
                };
                const ganRef = (el: HTMLElement | null) => {
                  if (el) thanhRefs.current.set(item.id, el); else thanhRefs.current.delete(item.id);
                };
                const ghiChuLo = loSet.has(item.id) ? ' — vượt khung phễu' : '';
                const dangChon = selectedId === item.id;
                const thanhCls = 'flex h-10 items-center justify-center rounded-lg px-2 text-base font-bold tabular-nums text-white whitespace-nowrap transition-all duration-500 lg:h-11 lg:text-lg';
                return (
                  <div key={item.id} className={`${cot} min-h-[3rem] flex-1 py-1`}>
                    <div className="min-w-0 text-right leading-tight">
                      <span className="block truncate text-base font-medium text-slate-900 lg:text-lg" title={item.name}>{ten}</span>
                      {ma && <span className="block text-sm text-slate-600">{ma}</span>}
                    </div>
                    <div className="flex min-w-0 justify-center">
                      {coBam ? (
                        <button type="button" ref={ganRef} onClick={e => bamMot(item, e.detail)} onDoubleClick={() => bamDup(item)}
                          onKeyDown={onBarSelect ? e => { if (e.key === 'Enter') { e.preventDefault(); moChiTiet(item); } } : undefined}
                          style={{ ...style, touchAction: 'manipulation' }}
                          aria-pressed={onBarSelect ? dangChon : undefined}
                          className={`${thanhCls} cursor-pointer hover:brightness-95 hover:ring-2 hover:ring-slate-300 hover:ring-offset-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-500 focus-visible:ring-offset-1 ${dangChon ? 'ring-[3px] ring-sky-500 ring-offset-2' : ''} ${coChon && !dangChon ? 'opacity-45' : ''}`}
                          title={`${barTitle(item)}${ghiChuLo} (${onBarSelect
                            ? `${khongChon?.(item) ? '' : `bấm 1 lần: ${dangChon ? 'bỏ lọc' : 'lọc'} thẻ Nhóm đơn hàng theo bước này; `}bấm đúp: xem chi tiết theo công trình`
                            : 'bấm để xem chi tiết theo công trình'})`}
                          aria-label={onBarSelect
                            ? `${barTitle(item)}. ${khongChon?.(item) ? '' : `Phím cách: ${dangChon ? 'bỏ lọc' : 'lọc'} thẻ Nhóm đơn hàng theo bước này. `}Enter hoặc bấm đúp: xem chi tiết theo công trình`
                            : `${barTitle(item)}. Xem chi tiết theo công trình`}>
                          {label}
                        </button>
                      ) : (
                        <div ref={ganRef} className={thanhCls} style={style} title={`${barTitle(item)}${ghiChuLo}`}>{label}</div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </div>
  );
}
