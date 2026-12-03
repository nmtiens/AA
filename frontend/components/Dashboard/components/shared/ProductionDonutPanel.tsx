import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { PieChart, Pie, Cell, Tooltip } from 'recharts';
import { DataRow, ColumnDefinition } from '../../../../types';
import { exportOrderMixExcel, type MixExportRec } from '../../utils/orderMixExport';
import { Download, Info, Loader2, XCircle } from 'lucide-react';
import { formatTy } from '../../../../utils/money';
import { NO_DATA_LABEL } from '../../utils/filterMatch';
import { LocNhieu } from '../../../shared/LocNhieu';
import { projectMatchKey } from '../../../../utils/productionMetrics';
import {
  OTHERS, mixRecords, mixMatching, mixBuild, danhSachNam, locTheoNam, mixSummary, TOP_CUSTOMERS, mixTuJson,
  type CoCauJson,
  type DKey, type MixMetric, type MixRec, type MixItem, type MixSummary, type OrderMixSelection,
} from '../../core/tongQuanSanXuat';
import { batTat } from '../../../shared/danhSachLoc';
import { nhanNhomSP } from '../../../../utils/nhanHienThi';

// Phần gom số của biểu đồ nằm ở core/tongQuanSanXuat.ts (dùng chung với máy chủ tính sẵn màn đầu); xuất lại
// các tên cũ cho nơi khác đang dùng (Tổng quan công trình…)
export { OTHERS, TOP_CUSTOMERS, aggregateMix, summarizeMix, groupTopN, orderMix } from '../../core/tongQuanSanXuat';
export type { MixItem, MixSummary, OrderMixSelection } from '../../core/tongQuanSanXuat';

type Metric = MixMetric;
type Rec = MixRec;

const PALETTE = ['#1f2a44', '#2563eb', '#60a5fa', '#94a3b8', '#d97706', '#16a34a', '#a78bfa', '#cbd5e1'];
const OTHERS_COLOR = '#64748b';
export const pickMixColor = (name: string, i: number) => (name === OTHERS ? OTHERS_COLOR : PALETTE[i % PALETTE.length]);

const fmtInt = (n: number) => Math.round(n).toLocaleString('en-US');
const fmtTy = formatTy;

/**
 * Khoá dùng để ĐẾM / gom công trình: tên chuẩn theo quy tắc chung (utils/productionMetrics.projectMatchKey —
 * gộp các cách viết của cùng mã, tên dùng cho nhiều mã thì "chốt theo tên", vd. ARHAUS nhiều mã EM… vẫn là
 * 1 công trình). Trước tự gom theo mã => gộp nhầm các tên khác nhau dùng chung 1 mã (STAR GRAND / START
 * GRAND…, AKA / NHÀ XINH) và lệch với Luồng đỏ / tồn kho / server. maKey giữ để không đổi chỗ gọi.
 */
export function projectKeyResolver(_rows: DataRow[], _maKey: string, tenKey: string): (row: DataRow) => string {
  return (row: DataRow) => projectMatchKey(row[tenKey]);
}

// ---------------------------------------------------------------------------
// Nhãn % cho MỌI lát: lát đủ lớn => chữ trắng nằm trong lát; lát nhỏ => chữ ngoài vòng có đường nối.
// Chống chồng chéo:
//   - nhãn ở vùng TRÊN / DƯỚI vòng xếp thành 1 hàng ngang (giãn theo chiều ngang),
//   - nhãn ở 2 BÊN xếp thành cột dọc (giãn theo chiều dọc),
//   giữ đúng thứ tự các lát => các đường nối không cắt nhau.
// ---------------------------------------------------------------------------
const RAD = Math.PI / 180;
const INSIDE_MIN = 0.06;      // lát từ 6% trở lên ghi bên trong
// Vòng bắt đầu ở 3 giờ: lát nhỏ (cuối danh sách) nằm ngay trên 3 giờ => nhãn xếp cột dọc bên phải,
// nằm ngang đúng lát. Bắt đầu 12 giờ thì lát nhỏ dồn ở đỉnh, hàng nhãn ngang phải giãn lệch khỏi lát.
const START_ANGLE = 0;

type LabelZone = 'inside' | 'top' | 'bottom' | 'side';
interface SliceLabel { zone: LabelZone; text: string; mid: number; x: number; y: number; side: 1 | -1 }

/**
 * Giãn các vị trí (đã sắp tăng dần) để cách nhau tối thiểu `gap`, mỗi cụm nhãn sát nhau được
 * CĂN GIỮA vào trung bình vị trí lý tưởng của nó (không đẩy lệch về 1 phía), rồi kẹp trong [lo, hi].
 */
function spreadCentered(ideal: number[], gap: number, lo: number, hi: number): number[] {
  type Cluster = { start: number; ids: number[]; sum: number };
  const clusters: Cluster[] = [];
  const place = (c: Cluster) => {
    const k = c.ids.length;
    c.start = c.sum / k - ((k - 1) * gap) / 2;
    c.start = Math.min(Math.max(c.start, lo), hi - (k - 1) * gap);
  };
  ideal.forEach((v, i) => {
    let c: Cluster = { start: v, ids: [i], sum: v };
    place(c);
    // Gộp với cụm trước khi chồng lên nhau, lặp tới khi hết chồng
    while (clusters.length) {
      const prev = clusters[clusters.length - 1];
      if (prev.start + prev.ids.length * gap <= c.start) break;
      clusters.pop();
      c = { start: 0, ids: [...prev.ids, ...c.ids], sum: prev.sum + c.sum };
      place(c);
    }
    clusters.push(c);
  });
  const out = new Array<number>(ideal.length);
  clusters.forEach(c => c.ids.forEach((id, j) => { out[id] = c.start + j * gap; }));
  return out;
}

/** Tính vị trí nhãn cho từng lát — khớp cách Recharts chia góc (bắt đầu 3 giờ, theo chiều kim đồng hồ). */
function layoutSliceLabels(
  values: number[], cx: number, cy: number, inner: number, outer: number, width: number, height: number, padAngle: number,
): SliceLabel[] {
  const sum = values.reduce((a, b) => a + b, 0) || 1;
  const n = values.filter(v => v > 0).length;
  const usable = 360 - (n > 1 ? n * padAngle : 0);
  let start = START_ANGLE;
  const ROW = 0.8;    // |sin| lớn hơn => thuộc vùng trên / dưới (gần đỉnh / đáy), còn lại xếp cột 2 bên
  const out: SliceLabel[] = values.map(v => {
    const ang = (usable * v) / sum;
    const mid = start - ang / 2;
    start -= ang + (n > 1 ? padAngle : 0);
    const pct = (v / sum) * 100;
    const text = pct > 0 && pct < 1 ? '<1%' : `${pct.toFixed(0)}%`;
    const cos = Math.cos(mid * RAD), sin = -Math.sin(mid * RAD);
    const side: 1 | -1 = cos >= 0 ? 1 : -1;
    if (pct / 100 >= INSIDE_MIN) {
      const r = inner + (outer - inner) / 2;
      return { zone: 'inside', text, mid, x: cx + r * cos, y: cy + r * sin, side };
    }
    const r = outer + 14;
    const zone: LabelZone = sin < -ROW ? 'top' : sin > ROW ? 'bottom' : 'side';
    return { zone, text, mid, x: cx + r * cos, y: cy + r * sin, side };
  });

  // Hàng ngang trên / dưới: cùng 1 độ cao, giãn ngang tối thiểu HGAP, không ra khỏi khung
  const HGAP = 24, EDGE = 14;
  for (const zone of ['top', 'bottom'] as const) {
    const row = out.filter(l => l.zone === zone).sort((a, b) => a.x - b.x);
    if (!row.length) continue;
    const y = zone === 'top' ? Math.max(8, cy - outer - 16) : Math.min(height - 8, cy + outer + 16);
    const xs = spreadCentered(row.map(l => l.x), HGAP, EDGE, width - EDGE);
    row.forEach((l, i) => { l.x = xs[i]; l.y = y; });
  }

  // Cột 2 bên: giãn dọc tối thiểu VGAP, không ra khỏi khung
  const VGAP = 16;   // > chiều cao chữ để không đè (nhãn bản to 12.5px)
  for (const side of [1, -1] as const) {
    const list = out.filter(l => l.zone === 'side' && l.side === side).sort((a, b) => a.y - b.y);
    const ys = spreadCentered(list.map(l => l.y), VGAP, 6, height - 6);
    // Nhãn bám theo vòng tròn (ngay ngoài mép vòng ở đúng độ cao của nhãn), không kéo ra 1 cột thẳng
    const R = outer + 10;
    list.forEach((l, i) => {
      l.y = ys[i];
      const dy = l.y - cy;
      l.x = cx + side * (Math.sqrt(Math.max(R * R - dy * dy, 0)) + 4);
    });
  }
  return out;
}

/** Chữ hiện mặc định = đúng tên lát */
const tenGoc = (name: string) => name;

// Tooltip: đủ 3 chỉ số của lát đang trỏ
const MixTooltip: React.FC<{ active?: boolean; payload?: any[]; sum: number; metric: Metric; nhan?: (name: string) => string }> = ({ active, payload, sum, metric, nhan = tenGoc }) => {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload as MixItem;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg min-w-[180px]">
      <p className="font-semibold text-slate-900 mb-1">
        {nhan(d.name)} <span className="font-normal text-slate-500">· {((d.value / (sum || 1)) * 100).toFixed(1)}% {metric === 'count' ? 'hạng mục' : 'giá trị'}</span>
      </p>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 tabular-nums">
        <dt className="text-slate-500">Công trình</dt><dd className="text-right text-slate-800">{fmtInt(d.cts.size)}</dd>
        <dt className="text-slate-500">Hạng mục</dt><dd className="text-right text-slate-800">{fmtInt(d.items)}</dd>
        <dt className="text-slate-500">Giá trị</dt><dd className="text-right text-slate-800">{fmtTy(d.totalTy)} Tỷ</dd>
      </dl>
      {d.name !== OTHERS && <p className="mt-1.5 text-[0.625rem] text-slate-400">Bấm để lọc cả trang</p>}
    </div>
  );
};

interface DonutProps {
  title: string;
  data: MixItem[];
  /** Các lát đang chọn (rỗng = không chọn) */
  selected: string[];
  onSelect: (name: string) => void;
  colorOf: (name: string, index: number) => string;
  metric: Metric;
  /** Bản to hơn (dùng khi thẻ nằm trong cột rộng, không bị giới hạn chiều cao) */
  large?: boolean;
  /** Ẩn tiêu đề (tiêu đề đã nằm trên tab) */
  hideTitle?: boolean;
  /** Đường kính vòng ngoài (px) do nơi dùng tự tính (so sánh nhiều năm); không truyền => theo large */
  kichThuoc?: number;
  /** Chiều cao tối đa của chú thích (px) khi tự tính kích thước */
  caoChuThich?: number;
  /** Ẩn chú thích (so sánh nhiều năm dùng 1 chú thích chung) */
  anChuThich?: boolean;
  /** Ẩn số tổng ở giữa vòng (tổng đã ghi to ở đầu ô) — vẫn hiện khi đang chọn lát */
  anGiua?: boolean;
  /** Chữ hiện của 1 lát (vd nhóm SP "01. BÀN" -> "G01. BÀN"); name gốc vẫn dùng để bấm lọc / tô màu */
  nhan?: (name: string) => string;
}

// Chỗ chừa quanh vòng tròn cho nhãn % ngoài khi kích thước do nơi dùng tự tính (so sánh nhiều năm)
const LE_NGANG = 72, LE_DOC = 30;

// Khai báo ở module scope (không đặt trong component cha) để không bị mount lại mỗi lần render
const Donut: React.FC<DonutProps> = ({
  title, data, selected, onSelect, colorOf, metric, large = false, hideTitle = false, kichThuoc, caoChuThich, anChuThich = false, anGiua = false,
  nhan = tenGoc,
}) => {
  const sum = data.reduce((s, d) => s + d.value, 0);
  // Khung vẽ rộng hơn vòng tròn để có chỗ cho nhãn ngoài. kichThuoc = đường kính vòng ngoài => khung theo tỷ lệ bản to
  const OUTER = kichThuoc ? Math.round(kichThuoc / 2) : large ? 112 : 62;
  const INNER = kichThuoc ? Math.round(OUTER * 0.61) : large ? 68 : 36, PAD = 1;
  const W = kichThuoc ? kichThuoc + LE_NGANG : large ? 360 : 200, H = kichThuoc ? kichThuoc + LE_DOC : large ? 290 : 168;
  const to = kichThuoc ? OUTER >= 90 : large;   // cỡ chữ theo bản to / nhỏ
  const labels = useMemo(
    () => layoutSliceLabels(data.map(d => d.value), W / 2, H / 2, INNER, OUTER, W, H, PAD),
    [data, W, H, INNER, OUTER],
  );
  const renderLabel = (p: any) => {
    const l = labels[p.index];
    if (!l) return null;
    const dim = selected.length > 0 && !selected.includes(data[p.index]?.name);
    if (l.zone === 'inside') {
      return (
        <text x={l.x} y={l.y} fill="#ffffff" textAnchor="middle" dominantBaseline="central"
              fontSize={to ? 13 : 10} fontWeight={700} opacity={dim ? 0.5 : 1} pointerEvents="none">
          {l.text}
        </text>
      );
    }
    // Đường nối: mép lát -> ra ngoài -> tới nhãn (hàng trên/dưới: tới mép chữ; 2 bên: ngang tới chữ)
    // Góc giữa lát lấy đúng từ Recharts (p.midAngle) => chấm luôn nằm TRÊN lát thật, kể cả lát rất mỏng
    const cx = p.cx ?? W / 2, cy = p.cy ?? H / 2;
    const midA = typeof p.midAngle === 'number' ? p.midAngle : l.mid;
    const cos = Math.cos(midA * RAD), sin = -Math.sin(midA * RAD);
    const p1 = [cx + (OUTER - 4) * cos, cy + (OUTER - 4) * sin];   // chấm nằm trong lát, sát mép ngoài
    // 2 bên: nối thẳng mép lát -> chữ; trên / dưới: mép lát -> ra ngoài -> chân chữ
    const p2 = [cx + (OUTER + 4) * cos, cy + (OUTER + 4) * sin];
    const p3 = l.zone === 'side' ? [l.x - l.side * 2, l.y] : [l.x, l.y + (l.zone === 'top' ? 6 : -6)];
    const anchor = l.zone === 'side' ? (l.side === 1 ? 'start' : 'end') : 'middle';
    return (
      <g opacity={dim ? 0.4 : 1} pointerEvents="none">
        <polyline points={`${p1.join(',')} ${p2.join(',')} ${p3.join(',')}`} fill="none" stroke={p.fill} strokeWidth={1} />
        <circle cx={p1[0]} cy={p1[1]} r={2} fill={p.fill} stroke="#ffffff" strokeWidth={0.75} />
        <text x={l.x} y={l.y} textAnchor={anchor} dominantBaseline="central"
              fontSize={to ? 12.5 : 9.5} fontWeight={700} fill="#1e293b">
          {l.text}
        </text>
      </g>
    );
  };
  const picked = data.filter(d => selected.includes(d.name));
  const pickedSum = picked.reduce((s, d) => s + d.value, 0);
  const maxVal = Math.max(...data.map(d => d.value), 0);
  const isPicked = (n: string) => selected.length === 0 || selected.includes(n);

  return (
    <div className="flex-1 flex flex-col min-h-0 py-3 first:pt-0 last:pb-0">
      {!hideTitle && <p className="text-xs font-semibold text-slate-700 mb-2">{title}</p>}
      {data.length === 0 ? (
        <p className="flex-1 flex items-center justify-center text-sm text-slate-500">Không có dữ liệu</p>
      ) : (
        // flex-wrap + chú thích rộng tối thiểu 8rem: khung hẹp thì chú thích xuống dưới vòng tròn thay vì bị bóp mất tên
        <div className="flex-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          {/* Biểu đồ tròn: chạy theo chiều kim đồng hồ từ 3 giờ (các lát nhỏ cuối danh sách dồn về bên phải, nhãn xếp cột dọc ngang đúng lát), cùng thứ tự với chú thích */}
          {/* [&_*]:outline-none: bỏ khung đen trình duyệt vẽ quanh lát vừa bấm */}
          <div className="relative shrink-0 [&_*]:outline-none" style={{ width: W, height: H }}>
              <PieChart width={W} height={H}>
                <Pie
                  data={data}
                  dataKey="value"
                  nameKey="name"
                  cx={W / 2}
                  cy={H / 2}
                  startAngle={START_ANGLE}
                  endAngle={START_ANGLE - 360}
                  innerRadius={INNER}
                  outerRadius={OUTER}
                  paddingAngle={PAD}
                  stroke="none"
                  label={renderLabel}
                  labelLine={false}
                  isAnimationActive={false}
                  onClick={(d: any) => onSelect(d.name)}
                >
                  {data.map((d, i) => (
                    <Cell
                      key={d.name}
                      fill={colorOf(d.name, i)}
                      cursor={d.name === OTHERS ? 'default' : 'pointer'}
                      opacity={isPicked(d.name) ? 1 : 0.25}
                    />
                  ))}
                </Pie>
                <Tooltip content={<MixTooltip sum={sum} metric={metric} nhan={nhan} />} wrapperStyle={{ zIndex: 20 }} />
              </PieChart>

            {/* Giữa vòng: tổng, hoặc phần đang chọn + tỷ lệ. Đơn vị "Tỷ" xuống dòng dưới và cỡ chữ giảm theo
                độ dài số — trước "1,959.19 Tỷ" rộng hơn lỗ giữa nên bị các lát che */}
            {!(anGiua && picked.length === 0) && <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="flex flex-col items-center text-center" style={{ maxWidth: INNER * 2 - 6 }}>
                {(() => {
                  const v = picked.length ? pickedSum : sum;
                  const txt = metric === 'count' ? fmtInt(v) : fmtTy(v);
                  const size = txt.length <= 6 ? (to ? 24 : 12) : txt.length <= 8 ? (to ? 21 : 11) : (to ? 18 : 10);
                  return (
                    <span className="font-semibold tabular-nums text-slate-900 leading-tight" style={{ fontSize: size }}>
                      {txt}
                    </span>
                  );
                })()}
                <span className={`${to ? 'text-sm' : 'text-[0.625rem]'} font-medium text-slate-600 leading-tight`}>
                  {picked.length
                    ? `${metric === 'count' ? '' : 'Tỷ · '}đã chọn ${((pickedSum / (sum || 1)) * 100).toFixed(1)}%`
                    : metric === 'count' ? 'hạng mục' : 'Tỷ'}
                </span>
              </div>
            </div>}
          </div>

          {/* Chú thích: đủ mọi lát, cùng thứ tự với vòng tròn, kèm số hạng mục / giá trị (Tỷ) theo chế độ đang xem */}
          {!anChuThich && <ul className={`flex-1 min-w-[10rem] space-y-1 overflow-y-auto pr-1 custom-scrollbar ${caoChuThich ? '' : large ? 'max-h-80' : 'max-h-48'}`}
              style={caoChuThich ? { maxHeight: caoChuThich } : undefined}>
            {data.map((d, i) => (
              <li key={d.name}>
                <button
                  type="button"
                  onClick={() => onSelect(d.name)}
                  title={`${nhan(d.name)}: ${fmtInt(d.cts.size)} công trình · ${fmtInt(d.items)} hạng mục · ${fmtTy(d.totalTy)} Tỷ`}
                  className={`w-full flex items-center gap-2 rounded-md px-1.5 py-1 text-left ${to ? 'text-base' : 'text-xs'} hover:bg-slate-50 ${selected.includes(d.name) ? 'bg-slate-100 font-semibold' : ''} ${isPicked(d.name) ? '' : 'opacity-50'} ${d.name === OTHERS ? 'cursor-default' : ''}`}
                >
                  <span className="w-2.5 h-2.5 rounded-sm shrink-0" style={{ background: colorOf(d.name, i) }} />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate flex-1 text-slate-700">{nhan(d.name)}</span>
                      <span className="tabular-nums font-semibold text-slate-900">{metric === 'count' ? fmtInt(d.value) : fmtTy(d.value)}</span>
                      <span className={`${to ? 'w-12' : 'w-9'} text-right tabular-nums text-slate-600`}>
                        {sum > 0 ? ((d.value / sum) * 100 < 1 && d.value > 0 ? '<1%' : `${Math.round((d.value / sum) * 100)}%`) : '—'}
                      </span>
                    </span>
                    {/* Thanh nhỏ: so sánh nhanh với lát lớn nhất */}
                    <span className="mt-0.5 block h-1 overflow-hidden rounded-full bg-slate-100" aria-hidden>
                      <span className="block h-full rounded-full" style={{ width: `${maxVal > 0 ? (d.value / maxVal) * 100 : 0}%`, background: colorOf(d.name, i) }} />
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>}
        </div>
      )}
    </div>
  );
};

interface Props {
  /**
   * Dữ liệu sản xuất đã áp các bộ lọc tổng KHÁC (công trình, xưởng, tình trạng...), nhưng CHƯA lọc
   * Khu vực / Khách hàng / Nhóm sản phẩm — 3 tiêu chí này biểu đồ tự lọc chéo theo `selection`.
   */
  data: DataRow[];
  columns: ColumnDefinition[];
  /** Lựa chọn hiện tại = chính bộ lọc tổng Khu vực dự án / Khách hàng / Nhóm sản phẩm của trang */
  selection: OrderMixSelection;
  /** Bấm lát/chú thích -> trang cập nhật bộ lọc tổng => phễu, bảng, KPI... cùng đổi theo */
  onSelectionChange: (next: OrderMixSelection) => void;
  /**
   * Chế độ Hạng mục / Giá trị do trang giữ (để phễu "Tình trạng đơn hàng AATN" đổi cùng lúc).
   * Không truyền => thẻ tự giữ trạng thái riêng.
   */
  metric?: Metric;
  onMetricChange?: (m: Metric) => void;
  /** Bộ lọc phạm vi đang áp (vd. "Tình trạng IPO: 01. ĐANG SẢN XUẤT") — hiện ở dải tóm tắt */
  scopeNote?: string;
  /**
   * Số máy chủ tính sẵn (khi trình duyệt chưa có bảng sản xuất) — cùng lựa chọn / chế độ đang xem. Có thì vẽ
   * theo số này; nút xuất Excel chờ bảng tải xong.
   */
  /** Bước phễu đang chọn (bấm 1 lần vào thanh phễu): chỉ tính các hạng mục ở bước đó */
  locBuoc?: {
    nhan: string;
    onBo: () => void;
    /** Bảng sản xuất cùng tập với phễu (chưa lọc KH / KV / Nhóm SP theo dòng) — thay cho `data` khi có bước */
    dataBuoc?: DataRow[];
    /** Hạng mục thuộc bước (bảng sản xuất) */
    khop?: (row: DataRow) => boolean;
    /** Giá trị (triệu) của 1 hạng mục — cùng cách tính thanh phễu */
    giaTri?: (row: DataRow) => number;
    /** Bản ghi dựng sẵn từ nguồn khác (tồn kho thực tế) */
    banGhi?: Rec[];
    /** Thanh không theo lựa chọn Khu vực / Khách hàng / Nhóm SP (tồn kho) => thẻ cũng bỏ qua để số khớp thanh */
    boQuaChon?: boolean;
    /** Có => chưa có số (đang tải / lỗi): hiện câu này thay cho số */
    thongBao?: string;
  } | null;
  /** Báo số năm đang so sánh (≥ 2 = đang có nhiều biểu đồ) để trang nới chỗ cho thẻ */
  onSoNamSoSanh?: (n: number) => void;
  coCauSan?: (CoCauJson & { nams?: string[]; theoNam?: Record<string, CoCauJson> }) | null;
}


export const ProductionDonutPanel: React.FC<Props> = ({
  data, columns, selection, onSelectionChange, metric: metricProp, onMetricChange, scopeNote, coCauSan = null, locBuoc = null, onSoNamSoSanh,
}) => {
  const [metricState, setMetricState] = useState<Metric>('value');
  const metric = metricProp ?? metricState;
  const setMetric = (m: Metric) => { setMetricState(m); onMetricChange?.(m); };

  const recordsSx = useMemo<Rec[]>(() => mixRecords(data, columns), [data, columns]);
  // Đang chọn 1 bước phễu: thẻ tính ĐÚNG như thanh phễu (cùng hạng mục, cùng cách tính giá trị, mọi năm) để số
  // trên thẻ khớp số trên thanh; bỏ chọn bước thì về lại tính theo năm.
  const khopBuoc = locBuoc?.khop, giaTriBuoc = locBuoc?.giaTri, banGhiBuoc = locBuoc?.banGhi, dataBuoc = locBuoc?.dataBuoc;
  const recordsAll = useMemo<Rec[]>(() => {
    if (banGhiBuoc) return banGhiBuoc;
    if (!khopBuoc && !giaTriBuoc) return recordsSx;
    const nguon = dataBuoc ?? data;
    return mixRecords(khopBuoc ? nguon.filter(khopBuoc) : nguon, columns, giaTriBuoc);
  }, [data, dataBuoc, columns, recordsSx, khopBuoc, giaTriBuoc, banGhiBuoc]);
  // Tồn kho: thanh không theo lựa chọn KV / KH / Nhóm SP => thẻ tính như chưa chọn gì
  const chon: OrderMixSelection = useMemo(
    () => (locBuoc?.boQuaChon ? { kv: [], kh: [], pl: [] } : selection), [locBuoc?.boQuaChon, selection]);
  // Năm nhận đơn từ PM: số trên thẻ chỉ tính 1 năm (mặc định năm mới nhất); '' = mọi năm; null = chưa chọn => mặc định
  const nams = useMemo(() => (recordsSx.length ? danhSachNam(recordsSx) : coCauSan?.nams ?? []), [recordsSx, coCauSan]);
  // Chọn NHIỀU năm (người dùng 28/11/2026): [] = mọi năm gộp; 1 năm = như cũ; ≥ 2 năm = mỗi năm 1 biểu đồ để so sánh.
  // null = chưa chọn => năm mới nhất. Đang theo bước phễu => mọi năm (khớp thanh).
  const [namChon, setNamChon] = useState<string[] | null>(null);
  const namMd = nams.find(n => n !== NO_DATA_LABEL) ?? '';
  const dsNam = useMemo(
    () => (locBuoc ? [] : namChon === null ? (namMd ? [namMd] : []) : namChon.filter(n => nams.includes(n))),
    [locBuoc, namChon, namMd, nams]);
  const nam = dsNam.length === 1 ? dsNam[0] : '';
  useEffect(() => { onSoNamSoSanh?.(dsNam.length); }, [dsNam.length, onSoNamSoSanh]);   // 1 năm (dùng bản máy chủ của năm đó); '' = mọi năm / nhiều năm
  const records = useMemo<Rec[]>(() => {
    if (dsNam.length <= 1) return locTheoNam(recordsAll, nam);
    const set = new Set(dsNam);
    return recordsAll.filter(r => set.has(r.nam));
  }, [recordsAll, dsNam, nam]);
  // Bản máy chủ tính sẵn của đúng năm đang xem (bản cũ chưa có theoNam => chỉ dùng khi xem mọi năm)
  // Đang lọc theo bước phễu => máy chủ không có bản tính sẵn, tính từ bảng
  const sanNam: CoCauJson | null = coCauSan && !locBuoc && dsNam.length <= 1 ? (nam ? coCauSan.theoNam?.[nam] ?? null : coCauSan) : null;

  // Bấm 1 lát: thêm lát đó vào lựa chọn; bấm lại lát đang chọn => bỏ riêng lát đó (chọn nhiều, người dùng 28/11/2026).
  // Trước đây bấm thay cả mảng bằng [v] => mất các giá trị đã chọn nhiều ở bảng Bộ lọc tổng
  const toggle = (k: DKey, v: string) => {
    if (v === OTHERS) return; // "Khác" là nhóm gộp, không lọc được
    onSelectionChange({ ...selection, [k]: batTat(selection[k], v) });
  };

  // Các dòng khớp lựa chọn của mọi biểu đồ, trừ `exclude` (lọc chéo: mỗi biểu đồ bỏ qua lựa chọn của chính nó)
  const matching = (exclude?: DKey) => mixMatching(records, chon, exclude);

  const san = useMemo(() => (sanNam
    ? { kv: mixTuJson(sanNam.kv), kh: mixTuJson(sanNam.kh), pl: mixTuJson(sanNam.pl) }
    : null), [sanNam]);
  const kvData = useMemo(() => san?.kv ?? mixBuild(records, chon, 'kv', metric), [san, records, chon, metric]);
  const khData = useMemo(() => san?.kh ?? mixBuild(records, chon, 'kh', metric, TOP_CUSTOMERS), [san, records, chon, metric]);
  const plData = useMemo(() => san?.pl ?? mixBuild(records, chon, 'pl', metric), [san, records, chon, metric]);
  const summary = useMemo(() => sanNam?.summary ?? mixSummary(records, chon), [sanNam, records, chon]);

  // So sánh nhiều năm: mỗi năm 3 biểu đồ (khu vực / khách hàng / nhóm SP) + tóm tắt; năm mới nhất trước
  const soSanhNam = useMemo(() => {
    if (dsNam.length < 2) return undefined;
    return [...dsNam].sort((a, b) => b.localeCompare(a)).map(n => {
      const sn = coCauSan?.theoNam?.[n];
      const rs = recordsSx.length ? locTheoNam(recordsAll, n) : null;
      const lay = (k: 'kv' | 'kh' | 'pl') =>
        (rs ? mixBuild(rs, chon, k, metric, k === 'kh' ? TOP_CUSTOMERS : undefined) : sn ? mixTuJson(sn[k]) : []);
      return {
        nam: n,
        summary: rs ? mixSummary(rs, chon) : sn?.summary ?? { cts: 0, items: 0, totalTy: 0 },
        charts: [lay('kv'), lay('kh'), lay('pl')],
      };
    });
  }, [dsNam, coCauSan, recordsSx.length, recordsAll, chon, metric]);

  const hasSel = selection.kv.length + selection.kh.length + selection.pl.length > 0;

  const handleExport = () => {
    const toExport = (rs: Rec[]): MixExportRec[] =>
      rs.map(r => ({ ctKey: r.ct, kv: r.kv, kh: r.kh, pl: r.pl, total: r.total, row: r.row }));
    const picked = [...selection.kv, ...selection.kh, ...selection.pl.map(nhanNhomSP)];
    return exportOrderMixExcel({
      fileName: `co_cau_don_hang_${new Date().toISOString().slice(0, 10)}`,
      scopeLabel: [dsNam.length ? `Năm nhận đơn ${dsNam.join(', ')}` : '', picked.length ? picked.join(' · ') : 'Tất cả (theo bộ lọc tổng của trang)'].filter(Boolean).join(' · '),
      byDim: { kv: toExport(matching('kv')), kh: toExport(matching('kh')), pl: toExport(matching('pl')) },
      scopeRows: toExport(matching()),
      columns,
    });
  };

  return (
    <OrderMixCard
      metric={metric}
      onMetricChange={setMetric}
      onClear={hasSel ? () => onSelectionChange({ kv: [], kh: [], pl: [] }) : undefined}
      // Đang chọn bước phễu: số là phần còn lại / tồn kho, khác cột của file xuất => ẩn nút xuất
      onExport={coCauSan || locBuoc ? undefined : handleExport}
      summary={summary}
      scopeNote={scopeNote}
      boLocNam={{ nams, chon: dsNam, onChon: setNamChon, theoPheu: !!locBuoc, onBo: namChon !== null && !locBuoc ? () => setNamChon(null) : undefined }}
      soSanhNam={soSanhNam}
      boLocBuoc={locBuoc ? { nhan: locBuoc.nhan, onBo: locBuoc.onBo, thongBao: locBuoc.thongBao } : undefined}
      charts={[
        { title: 'Theo khu vực', data: kvData, selected: selection.kv, onSelect: n => toggle('kv', n) },
        { title: 'Theo khách hàng', data: khData, selected: selection.kh, onSelect: n => toggle('kh', n) },
        { title: 'Theo nhóm sản phẩm', data: plData, selected: selection.pl, onSelect: n => toggle('pl', n), nhan: nhanNhomSP },
      ]}
    />
  );
};

// ============================================================================
// Thẻ "Cơ cấu đơn hàng" dùng chung (Tổng quan, Luồng đỏ, Căn mẫu, Báo cáo tiến độ công trình):
// tiêu đề + nút Hạng mục/Giá trị + dải tóm tắt + 3 biểu đồ tròn xếp dọc. Dữ liệu và lọc do nơi dùng tự tính.
// ============================================================================
export interface OrderMixChart {
  title: string;
  data: MixItem[];
  selected?: string[];
  onSelect: (name: string) => void;
  colorOf?: (name: string, index: number) => string;
  /** Chữ hiện của 1 lát (tooltip / chú thích / "Đang chọn"); name gốc vẫn là giá trị lọc */
  nhan?: (name: string) => string;
}

interface OrderMixCardProps {
  metric: Metric;
  onMetricChange: (m: Metric) => void;
  /** Có giá trị => hiện nút X "Bỏ lọc" */
  onClear?: () => void;
  charts: OrderMixChart[];
  /** Số công trình / hạng mục / giá trị của phạm vi đang chọn (khớp mọi lát đã chọn) */
  summary?: MixSummary;
  /** Có giá trị => hiện nút "Xuất Excel" (có thể trả Promise để hiện trạng thái đang xuất) */
  onExport?: () => void | Promise<void>;
  className?: string;
  /** Biểu đồ tròn cỡ lớn (mặc định). false = bản gọn cho chỗ hẹp */
  large?: boolean;
  /** Bộ lọc phạm vi đang áp (vd. "Tình trạng IPO: 01. ĐANG SẢN XUẤT") — hiện ở dải tóm tắt */
  scopeNote?: string;
  /** Chọn năm nhận đơn (số trên thẻ chỉ tính năm đang chọn); '' = mọi năm */
  /** Chọn năm nhận đơn (chọn nhiều): chon [] = mọi năm */
  boLocNam?: { nams: string[]; chon: string[]; onChon: (nams: string[]) => void; theoPheu?: boolean; onBo?: () => void };
  /** ≥ 2 năm: mỗi năm 1 biểu đồ (theo tab đang mở, cùng thứ tự charts) + bảng tóm tắt từng năm */
  soSanhNam?: { nam: string; summary: MixSummary; charts: MixItem[][] }[];
  /** Bước phễu đang lọc thẻ (bấm 1 lần vào phễu) + nút bỏ */
  boLocBuoc?: { nhan: string; onBo: () => void; thongBao?: string };
}

// Giải thích phạm vi số liệu: KHÁC "Đơn hàng mới" (đơn nhận từ PM trong kỳ, bảng Đơn hàng tổng)
const MIX_SCOPE_HELP =
  'Tính trên các hạng mục đang theo dõi trong bảng sản xuất, theo bộ lọc tổng của trang '
  + '(Tình trạng IPO, công trình, xưởng…) — KHÔNG lọc theo ngày.\n'
  + 'Khác với "Đơn hàng mới (P001)": đó là đơn nhận từ PM trong khoảng ngày đang chọn (bảng Đơn hàng tổng), '
  + 'nên hai con số không cần bằng nhau.';

// So sánh nhiều năm: lưới các vòng tròn TỰ CĂN theo khung còn trống (người dùng 28/11/2026: "tự căn chỉnh kích
// thước"). Khung cao theo thẻ (thẻ cao bằng phễu bên cạnh) => thử số cột 1..n, chọn cách cho vòng tròn to nhất mà
// vẫn vừa khung; chú thích nằm cạnh vòng khi ô đủ rộng, không thì xuống dưới và giới hạn chiều cao.
const SoSanhNamLuoi: React.FC<{
  soSanhNam: { nam: string; summary: MixSummary; charts: MixItem[][] }[];
  chart: OrderMixChart; iTab: number; metric: Metric;
}> = ({ soSanhNam, chart, iTab, metric }) => {
  const khungRef = useRef<HTMLDivElement>(null);
  const [khung, setKhung] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    const el = khungRef.current;
    if (!el) return;
    const doKhung = () => {
      const r = el.getBoundingClientRect();
      setKhung(c => (Math.abs(c.w - r.width) < 2 && Math.abs(c.h - r.height) < 2 ? c : { w: r.width, h: r.height }));
    };
    doKhung();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(doKhung) : null;
    ro?.observe(el);
    return () => ro?.disconnect();
  }, []);
  const n = soSanhNam.length;
  // Mỗi ô chỉ còn vòng tròn (chú thích chung ở trên) => vòng to hơn. Khung vẽ = 1.6 × 1.3 đường kính (chỗ cho nhãn %)
  // Tiêu đề năm nằm đè góc trên ô (góc khung vẽ vốn trống) => chỉ trừ 1 phần chiều cao
  const GAP = 8, TIEU_DE = 12, VIEN = 6, D_MIN = 110, D_MAX = 340;
  const bo = useMemo(() => {
    let tot = { cot: Math.min(n, 2), d: D_MIN };
    if (!khung.w) return tot;
    let totD = -1;
    for (let cot = 1; cot <= n; cot++) {
      const hang = Math.ceil(n / cot);
      const oW = (khung.w - GAP * (cot - 1)) / cot - VIEN;
      const oH = khung.h > 0 ? (khung.h - GAP * (hang - 1)) / hang - TIEU_DE - VIEN : Infinity;
      const d = Math.min(oW - LE_NGANG, oH - LE_DOC, D_MAX);
      if (d > totD + 2) { totD = d; tot = { cot, d: Math.max(D_MIN, d) }; }
    }
    return tot;
  }, [khung, n]);
  // Cùng 1 màu cho cùng 1 nhóm ở mọi năm: thứ tự màu theo tổng các năm đang so
  const thuTu = useMemo(() => {
    const tong = new Map<string, number>();
    soSanhNam.forEach(y => (y.charts[iTab] ?? []).forEach(d => tong.set(d.name, (tong.get(d.name) ?? 0) + d.value)));
    return [...tong.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t);
  }, [soSanhNam, iTab]);
  const mau = (name: string) => (chart.colorOf ?? pickMixColor)(name, Math.max(0, thuTu.indexOf(name)));
  const chon = chart.selected ?? [];
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      {/* Chú thích chung cho mọi năm (bấm = lọc như bấm lát); số từng năm xem khi rê chuột vào lát */}
      <ul className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
        {thuTu.map(t => (
          <li key={t}>
            <button type="button" onClick={() => chart.onSelect(t)}
              className={`inline-flex items-center gap-1.5 rounded px-1 py-0.5 hover:bg-slate-100 ${chon.includes(t) ? 'bg-slate-100 font-semibold' : ''} ${chon.length && !chon.includes(t) ? 'opacity-50' : ''}`}>
              <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: mau(t) }} />
              <span className="text-slate-700">{(chart.nhan ?? tenGoc)(t)}</span>
            </button>
          </li>
        ))}
      </ul>
      {/* Khung cao theo thẻ (absolute bên trong => nội dung không đẩy thẻ cao thêm); thẻ không bị giới hạn thì tối thiểu 20rem */}
      <div ref={khungRef} className="relative min-h-[20rem] flex-1">
        <div className="absolute inset-0 grid content-start overflow-y-auto custom-scrollbar"
             style={{ gap: GAP, gridTemplateColumns: `repeat(${bo.cot}, minmax(0, 1fr))` }}>
          {khung.w > 0 && soSanhNam.map(y => (
            <div key={y.nam} className="relative flex min-w-0 flex-col items-center justify-center rounded-xl border border-slate-200 p-0.5">
              <p className="pointer-events-none absolute inset-x-2 top-1 z-[1] flex items-baseline justify-between">
                <span className="text-sm font-bold text-slate-900">{y.nam}</span>
                <span className="text-lg font-bold tabular-nums text-slate-900">
                  {metric === 'count' ? fmtInt(y.summary.items) : fmtTy(y.summary.totalTy)}
                  <span className="ml-1 text-xs font-medium text-slate-500">{metric === 'count' ? 'hạng mục' : 'tỷ'}</span>
                </span>
              </p>
              <Donut title={y.nam} data={y.charts[iTab] ?? []} selected={chon} onSelect={chart.onSelect}
                     colorOf={mau} metric={metric} hideTitle kichThuoc={Math.round(bo.d)} anChuThich anGiua nhan={chart.nhan} />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export const OrderMixCard: React.FC<OrderMixCardProps> = ({
  metric, onMetricChange, onClear, charts, summary, onExport, className = 'flex-1', large = true, scopeNote, boLocNam, boLocBuoc, soSanhNam,
}) => {
  const picked = charts.flatMap(c => (c.selected ?? []).map(c.nhan ?? tenGoc));
  // 1 biểu đồ mỗi lúc (tab Khu vực / Khách hàng / Nhóm SP) thay vì 3 biểu đồ xếp chồng — khung thấp, cao bằng phễu
  const [tab, setTab] = useState(0);
  const chart = charts[Math.min(tab, charts.length - 1)];
  const [exporting, setExporting] = useState(false);
  const runExport = async () => {
    if (!onExport || exporting) return;
    setExporting(true);
    try {
      await onExport();
    } catch (err) {
      console.error('Lỗi xuất Excel cơ cấu đơn hàng:', err);
      alert('Không xuất được file Excel, vui lòng thử lại.');
    } finally {
      setExporting(false);
    }
  };
  return (
    <div className={`${className} flex flex-col bg-white rounded-2xl border border-slate-200 p-5 lg:p-6 min-h-0`}>
      {/* Tiêu đề: cùng kiểu với thẻ phễu bên trái */}
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
        <h3 className="flex items-center gap-1.5 text-lg font-semibold text-slate-900">
          Nhóm đơn hàng
          <span title={MIX_SCOPE_HELP} aria-label={MIX_SCOPE_HELP} className="inline-flex cursor-help text-slate-400 hover:text-slate-600">
            <Info size={14} />
          </span>
        </h3>
        <div className="flex items-center gap-2 shrink-0">
          {boLocNam && boLocNam.nams.length > 0 && (
            <LocNhieu
              kieu="gon"
              canhPhai
              label="Năm nhận đơn"
              placeholder="Năm nhận đơn"
              emptyLabel="Tất cả năm"
              widthClass="w-44"
              options={boLocNam.nams.map(n => ({ value: n, label: n }))}
              selectedValues={boLocNam.chon}
              onChange={v => boLocNam.onChon(v)}
              disabled={boLocNam.theoPheu}
            />
          )}
          {/* Bỏ lọc năm: về mặc định (năm nhận đơn mới nhất) */}
          {boLocNam?.onBo && (
            <button type="button" onClick={boLocNam.onBo}
              title="Bỏ lọc năm (về năm mới nhất)" aria-label="Bỏ lọc năm"
              className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg transition-colors">
              <XCircle size={18} />
            </button>
          )}
          {onClear && (
            <button
              onClick={onClear}
              title="Bỏ lọc"
              aria-label="Bỏ lọc"
              className="p-1.5 text-red-500 hover:bg-red-50 rounded-lg transition-colors"
            >
              <XCircle size={18} />
            </button>
          )}
          {onExport && (
            <button
              type="button"
              onClick={runExport}
              disabled={exporting}
              title="Xuất Excel: tóm tắt, cơ cấu theo khu vực / khách hàng / nhóm SP và danh sách hạng mục của phạm vi đang chọn"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              {exporting ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}
              {exporting ? 'Đang xuất...' : 'Xuất Excel'}
            </button>
          )}
        </div>
      </div>

      {/* Dải tóm tắt phạm vi đang chọn — đổi ngay khi bấm vào lát */}
      {summary && (
        <div className={`mb-4 rounded-xl px-3 py-2.5 ${picked.length || boLocBuoc ? 'bg-blue-50 ring-1 ring-blue-200' : 'bg-slate-50'}`}>
          {boLocBuoc && (
            <p className="flex items-center gap-1.5 text-sm text-slate-600">
              <span className="min-w-0 truncate" title={boLocBuoc.nhan}>
                Bước phễu: <span className="font-semibold text-sky-700">{boLocBuoc.nhan}</span>
              </span>
              <button type="button" onClick={boLocBuoc.onBo} title="Bỏ lọc theo bước phễu" aria-label="Bỏ lọc theo bước phễu"
                className="shrink-0 rounded p-0.5 text-slate-500 hover:bg-white hover:text-red-600">
                <XCircle size={15} />
              </button>
            </p>
          )}
          {picked.length > 0 && (
            <p className="text-sm text-slate-600 truncate" title={picked.join(' · ')}>
              Đang chọn: <span className="font-semibold text-slate-800">{picked.join(' · ')}</span>
            </p>
          )}
          {(() => {
            const ghi = [
              boLocNam && boLocNam.nams.length > 0
                ? `Năm nhận đơn: ${boLocNam.chon.length ? boLocNam.chon.join(', ') : 'tất cả'}${boLocNam.theoPheu ? ' (theo phễu)' : ''}` : '',
              scopeNote && !/:\s*tất cả$/i.test(scopeNote) ? scopeNote : '',
            ].filter(Boolean).join(' · ');
            return ghi ? <p className="text-sm text-slate-600 truncate" title={ghi}>{ghi}</p> : null;
          })()}
          {soSanhNam ? (
            <table className="mt-1.5 w-full text-sm tabular-nums">
              <thead>
                <tr className="text-slate-600">
                  <th className="py-0.5 text-left font-medium">Năm</th>
                  <th className="py-0.5 text-right font-medium">Công trình</th>
                  <th className="py-0.5 text-right font-medium">Hạng mục</th>
                  <th className="py-0.5 text-right font-medium">Giá trị (tỷ)</th>
                </tr>
              </thead>
              <tbody>
                {soSanhNam.map(y => (
                  <tr key={y.nam} className="border-t border-slate-200">
                    <td className="py-1 font-semibold text-slate-900">{y.nam}</td>
                    <td className="py-1 text-right">{fmtInt(y.summary.cts)}</td>
                    <td className="py-1 text-right">{fmtInt(y.summary.items)}</td>
                    <td className="py-1 text-right font-semibold text-slate-900">{fmtTy(y.summary.totalTy)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          ) : boLocBuoc?.thongBao ? (
            <p className="mt-1.5 flex items-center justify-center gap-2 py-2 text-sm text-slate-600" role="status">
              {boLocBuoc.thongBao.endsWith('…') && <Loader2 size={15} className="animate-spin" aria-hidden />} {boLocBuoc.thongBao}
            </p>
          ) : (
          <div className="mt-1.5 grid grid-cols-3 divide-x divide-slate-200 text-center">
            {[
              { label: 'Công trình', value: fmtInt(summary.cts) },
              { label: 'Hạng mục', value: fmtInt(summary.items) },
              { label: 'Giá trị', value: fmtTy(summary.totalTy), unit: 'Tỷ' },
            ].map(s => (
              <div key={s.label} className="px-1">
                <p className="text-sm text-slate-600">{s.label}</p>
                <p className="text-xl font-bold tabular-nums text-slate-900 leading-tight">
                  {s.value}{s.unit && <span className="ml-0.5 text-sm font-medium text-slate-600">{s.unit}</span>}
                </p>
              </div>
            ))}
          </div>
          )}
        </div>
      )}

      {/* Tab: Khu vực / Khách hàng / Nhóm SP (chấm = tab đó đang lọc) + nút Hạng mục / Giá trị */}
      <div className="mb-3 flex flex-wrap items-center gap-2 border-b border-slate-200">
        <div className="flex gap-1" role="tablist">
          {charts.map((c, i) => (
            <button key={c.title} type="button" role="tab" aria-selected={chart === c} onClick={() => setTab(i)}
              className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm transition ${chart === c ? 'border-slate-900 font-semibold text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-900'}`}>
              {c.title.replace(/^Theo /, '').replace(/^\w/, ch => ch.toUpperCase())}
              {(c.selected?.length ?? 0) > 0 && <i className="h-1.5 w-1.5 rounded-full bg-blue-600" aria-label="đang lọc" />}
            </button>
          ))}
        </div>
        <div className="ml-auto pb-1.5">
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-sm">
              {(['count', 'value'] as const).map(m => (
                <button
                  key={m}
                  type="button"
                  onClick={() => onMetricChange(m)}
                  className={`px-3 py-1 rounded-md font-medium ${metric === m ? 'bg-slate-900 text-white' : 'text-slate-500 hover:text-slate-900'}`}
                >
                  {m === 'count' ? 'Hạng mục' : 'Giá trị'}
                </button>
              ))}
            </div>
        </div>
      </div>
      <div className="flex-1 flex flex-col min-h-0">
        {chart && soSanhNam && (
          <SoSanhNamLuoi soSanhNam={soSanhNam} chart={chart} iTab={charts.indexOf(chart)} metric={metric} />
        )}
        {chart && !soSanhNam && !boLocBuoc?.thongBao && (
          <Donut key={chart.title} title={chart.title} data={chart.data} selected={chart.selected ?? []} onSelect={chart.onSelect} nhan={chart.nhan}
                 colorOf={chart.colorOf ?? pickMixColor} metric={metric} large={large} hideTitle />
        )}
      </div>
    </div>
  );
};
