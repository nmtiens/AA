import React, { useLayoutEffect, useRef, useState } from 'react';
import { soGon } from '../../../utils/vatTuFormat';
import { CHAM, VIZ, maMau, meo, type Mau } from '../chung';

// ============================================================================
// Hình riêng của Tiêu hao (thiết kế lại 30/11/2026) — chung/ chưa có. Cùng quy ước bieuDo / bieuDo2: 1 màu theo thực thể, chữ 12–15px,
// bấm bằng chuột / chạm / Enter, rê chuột hiện chú thích (meo).
//   ThanhNgang  thanh ngang 1 màu bằng HTML (tên dài xuống dòng, dòng phụ dưới tên), dòng chọn được tô viền
//   ThanhPhanKy thanh phân kỳ quanh 0: dương sang phải (VIZ.mot), âm sang trái (VIZ.loai[1])
//   DuongDuBao  đường tháng thực tế + điểm tháng dở (chấm rỗng) + 3 điểm dự báo nét đứt có dải sai số nhạt
//   CotDuBao    cột tháng thực tế (tháng dở nhạt, viền đứt) + đường mặt bằng + 3 cột dự báo viền đứt có vạch dải thấp–cao
// ============================================================================

/** tat: dòng chỉ để xem, không bấm được dù khối có bam (02/12/2026, vd dòng gộp "Còn lại") */
export interface DongNgang { k: string; ten: string; phu?: string; v: number; phai: string; mau?: Mau; meo?: string; tat?: boolean }
export const ThanhNgang: React.FC<{ dong: DongNgang[]; bam?: (k: string) => void; chon?: string | null; rongPhai?: number }> = ({ dong, bam, chon, rongPhai = 132 }) => {
  const max = Math.max(...dong.map(x => x.v), 1e-9);
  return (
    <ul className="divide-y divide-slate-100">
      {dong.map(x => {
        const noi = (
          <>
            <span className="min-w-0">
              <span className="block text-[0.8125rem] font-semibold leading-snug text-slate-900">{x.ten}</span>
              {x.phu && <span className="block text-xs text-slate-500">{x.phu}</span>}
            </span>
            <span className="flex min-w-0 items-center gap-2">
              <span className="flex h-[16px] min-w-0 flex-1" aria-hidden>
                <span className="rounded-sm" style={{ width: `${Math.max(0, (x.v / max) * 100)}%`, minWidth: x.v > 0 ? 2 : 0, background: maMau(x.mau ?? VIZ.mot) }} />
              </span>
              <span className="shrink-0 text-right text-[0.8125rem] font-bold tabular-nums text-slate-900" style={{ width: rongPhai }}>{x.phai}</span>
            </span>
          </>
        );
        const lop = `grid w-full grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] items-center gap-3 py-1.5 text-left ${chon === x.k ? 'bg-slate-100 ring-1 ring-inset ring-slate-300' : ''}`;
        return (
          <li key={x.k}>
            {bam && !x.tat ? (
              <button type="button" onClick={() => bam(x.k)} {...meo(x.meo)} aria-pressed={chon === undefined ? undefined : chon === x.k}
                className={`${lop} rounded px-1 hover:bg-slate-50 ${CHAM}`}>{noi}</button>
            ) : <div className={`${lop} px-1`} {...meo(x.meo)}>{noi}</div>}
          </li>
        );
      })}
    </ul>
  );
};

export interface DongPhanKy { k: string; ten: string; phu?: string; v: number; phai: string; meo?: string }
/** v = chênh (điểm %); dương = nhanh hơn mốc (VIZ.mot, sang phải), âm = chậm hơn / giảm (VIZ.loai[1], sang trái) */
export const ThanhPhanKy: React.FC<{ dong: DongPhanKy[]; bam?: (k: string) => void; chon?: string | null; nhanTrai: string; nhanPhai: string }> = ({ dong, bam, chon, nhanTrai, nhanPhai }) => {
  const max = Math.max(...dong.map(x => Math.abs(x.v)), 1e-9);
  return (
    <div>
      <div className="mb-1 grid grid-cols-[minmax(0,0.9fr)_minmax(0,1.5fr)_92px] gap-3 text-xs text-slate-500">
        <span />
        <span className="grid grid-cols-2"><span className="pr-1 text-right">← {nhanTrai}</span><span className="pl-1">{nhanPhai} →</span></span>
        <span />
      </div>
      <ul className="divide-y divide-slate-100">
        {dong.map(x => {
          const w = `${(Math.abs(x.v) / max) * 100}%`;
          return (
            <li key={x.k}>
              <button type="button" disabled={!bam} onClick={() => bam?.(x.k)} {...meo(x.meo)} aria-pressed={chon === undefined ? undefined : chon === x.k}
                className={`grid w-full grid-cols-[minmax(0,0.9fr)_minmax(0,1.5fr)_92px] items-center gap-3 rounded px-1 py-1.5 text-left enabled:hover:bg-slate-50 ${chon === x.k ? 'bg-slate-100 ring-1 ring-inset ring-slate-300' : ''} ${CHAM}`}>
                <span className="min-w-0">
                  <span className="block text-[0.8125rem] font-semibold leading-snug text-slate-900">{x.ten}</span>
                  {x.phu && <span className="block text-xs text-slate-500">{x.phu}</span>}
                </span>
                <span className="grid h-[16px] grid-cols-2" aria-hidden>
                  <span className="flex justify-end border-r border-slate-400">{x.v < 0 && <span className="rounded-l-sm" style={{ width: w, minWidth: 2, background: VIZ.loai[1] }} />}</span>
                  <span className="flex">{x.v > 0 && <span className="rounded-r-sm" style={{ width: w, minWidth: 2, background: VIZ.mot }} />}</span>
                </span>
                <span className="text-right text-[0.8125rem] font-bold tabular-nums text-slate-900">{x.phai}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
};

const useRong = () => {
  const ref = useRef<HTMLDivElement>(null);
  const [w, datW] = useState(640);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const doRong = () => { if (el.clientWidth > 0) datW(el.clientWidth); };
    doRong();
    const ro = new ResizeObserver(doRong);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
};
/** Bước trục đẹp cho [0, max] */
const vach = (max: number, k = 4): number[] => {
  if (!(max > 0)) return [0];
  const tho = max / k, mu = 10 ** Math.floor(Math.log10(tho)), b = [1, 2, 2.5, 5, 10].map(x => x * mu).find(x => x >= tho) ?? tho;
  const ra: number[] = [];
  for (let v = 0; v <= max + b * 1e-9; v += b) ra.push(Number(v.toFixed(10)));
  if (ra[ra.length - 1] < max) ra.push(ra[ra.length - 1] + b);
  return ra;
};

/**
 * Đường thực tế (tháng đủ) + tháng dở (chấm rỗng, nét đứt mảnh) + dự báo 3 tháng (nét đứt) trong dải [thap, cao] tô nhạt.
 * Dải nối từ điểm thực tế cuối (độ rộng 0) để thấy dự báo bắt đầu từ đâu.
 */
export const DuongDuBao: React.FC<{
  nhan: string[]; v: number[]; nay?: { nhan: string; v: number } | null;
  du: { nhan: string[]; v: number; thap: number; cao: number }; f?: (v: number) => string; fTruc?: (v: number) => string; cao?: number; moTa?: string;
}> = ({ nhan, v, nay, du, f = soGon, fTruc, cao = 280, moTa }) => {
  const [ref, w] = useRong();
  const ft = fTruc ?? f;
  const tat = [...nhan, ...(nay ? [nay.nhan] : []), ...du.nhan];
  const N = tat.length, iNay = nay ? nhan.length : -1, iDu = nhan.length + (nay ? 1 : 0);
  const ys = vach(Math.max(...v, nay?.v ?? 0, du.cao, 1));
  const hi = ys[ys.length - 1];
  const L = Math.max(...ys.map(x => ft(x).length * 7)) + 12, R = 64, T = 12, B = 26;
  const o = (w - L - R) / Math.max(N - 1, 1);
  const x = (i: number) => L + o * i, y = (val: number) => T + ((cao - T - B) * (hi - val)) / (hi || 1);
  const cuoi = v.length - 1;
  const buoc = Math.max(1, Math.ceil((N * 44) / Math.max(w - L - R, 1)));
  // Nhãn trục tự né nhau (30/11: khung hẹp chồng 'T11/26 T12/26 T2/27'): ưu tiên tháng cuối, tháng dự báo đầu, tháng đang chạy,
  // rồi các tháng theo bước; nhãn nào cách nhãn đã chọn < 46px thì bỏ (rê chuột vẫn xem được tháng).
  const nhanTruc = (() => {
    const uu = [N - 1, iDu, ...(iNay >= 0 ? [iNay] : []), ...tat.map((_, i) => i).filter(i => i < iDu && i % buoc === 0)];
    const chon: number[] = [];
    for (const i of uu) if (i >= 0 && i < N && !chon.includes(i) && chon.every(j => Math.abs(x(i) - x(j)) >= 46)) chon.push(i);
    return new Set(chon);
  })();
  const dai = [`${x(cuoi)},${y(v[cuoi])}`, ...du.nhan.map((_, k) => `${x(iDu + k)},${y(du.cao)}`), ...du.nhan.map((_, k) => `${x(iDu + du.nhan.length - 1 - k)},${y(du.thap)}`)].join(' ');
  const mau = VIZ.mot;
  return (
    <div ref={ref} className="w-full">
      <svg width={w} height={cao} viewBox={`0 0 ${w} ${cao}`} role="img" aria-label={moTa} className="block overflow-visible">
        {ys.map(t => (
          <g key={t}>
            <line x1={L} x2={w - R} y1={y(t)} y2={y(t)} stroke={t === 0 ? '#94A3B8' : '#E2E8F0'} />
            <text x={L - 6} y={y(t) + 4} fontSize={12} fill="#64748B" textAnchor="end">{ft(t)}</text>
          </g>
        ))}
        {tat.map((t, i) => nhanTruc.has(i) && (
          <text key={i} x={x(i)} y={cao - 7} fontSize={12} fill={i >= iDu ? '#1e3a5f' : '#475569'} fontWeight={i >= iDu ? 700 : 400} textAnchor="middle">{t}</text>
        ))}
        <polygon points={dai} fill={mau} fillOpacity={0.14} />
        <polyline points={v.map((val, i) => `${x(i)},${y(val)}`).join(' ')} fill="none" stroke={mau} strokeWidth={2.25} strokeLinejoin="round" />
        {v.map((val, i) => <circle key={i} cx={x(i)} cy={y(val)} r={3} fill={mau} />)}
        <polyline points={[`${x(cuoi)},${y(v[cuoi])}`, ...du.nhan.map((_, k) => `${x(iDu + k)},${y(du.v)}`)].join(' ')} fill="none" stroke={mau} strokeWidth={2} strokeDasharray="6 5" />
        {du.nhan.map((_, k) => <circle key={k} cx={x(iDu + k)} cy={y(du.v)} r={3.5} fill="#fff" stroke={mau} strokeWidth={2} />)}
        {nay && (
          <>
            <circle cx={x(iNay)} cy={y(nay.v)} r={4} fill="#fff" stroke="#64748B" strokeWidth={1.75} />
            <text x={x(iNay)} y={y(nay.v) + 18} fontSize={11.5} fill="#475569" textAnchor="middle" paintOrder="stroke" stroke="#fff" strokeWidth={4}>
              {`${f(nay.v)} · chưa hết tháng`}
            </text>
          </>
        )}
        <text x={x(N - 1) + 8} y={y(du.v) + 4} fontSize={12.5} fontWeight={700} fill="#334155">{f(du.v)}</text>
        <text x={x(N - 1) + 8} y={y(du.cao) + 4} fontSize={11.5} fill="#64748B">{f(du.cao)}</text>
        <text x={x(N - 1) + 8} y={y(du.thap) + 4} fontSize={11.5} fill="#64748B">{f(du.thap)}</text>
        <text x={x(cuoi)} y={y(v[cuoi]) - 9} fontSize={12.5} fontWeight={700} fill="#334155" textAnchor="middle" paintOrder="stroke" stroke="#fff" strokeWidth={4}>{f(v[cuoi])}</text>
        {tat.map((t, i) => {
          const val = i < v.length ? f(v[i]) : i === iNay && nay ? `${f(nay.v)} (tháng chưa hết)` : `dự báo ${f(du.v)} (${f(du.thap)}–${f(du.cao)})`;
          return <rect key={`v${i}`} x={x(i) - o / 2} y={T} width={Math.max(o, 10)} height={cao - T - B} fill="transparent" {...meo(`${t}: ${val}`)} />;
        })}
      </svg>
    </div>
  );
};

/**
 * Gộp "tiêu hao theo tháng" và "dự báo" (30/11/2026, người dùng: 2 biểu đồ trùng 12 tháng) thành 1 hình cột:
 * v = các tháng thực tế (tháng cuối có thể dở: iDo), matBang = đường đứt theo cột thực tế (null = không vẽ),
 * du = 3 tháng dự báo cùng một mức v, vạch dải [thap, cao]. Số đỉnh cột ghi gọn bằng f; đơn vị ghi 1 lần ở góc.
 */
export const CotDuBao: React.FC<{
  nhan: string[]; v: number[]; iDo?: number | null; matBang?: Array<number | null> | null;
  du?: { nhan: string[]; v: number; thap: number; cao: number } | null;
  f?: (v: number) => string; donVi?: string; cao?: number; moTa?: string; bam?: (i: number) => void; meoCot?: (i: number) => string;
  /** Bộ lọc kỳ (01/12/2026): các cột trước chỉ số này là KỲ TRƯỚC — tô màu nhạt + vạch đứng chia 2 kỳ. Không truyền = như cũ */
  nhat?: number;
}> = ({ nhan, v, iDo = null, matBang, du, f = soGon, donVi, cao = 300, moTa, bam, meoCot, nhat }) => {
  const [ref, w] = useRong();
  const nDu = du ? du.nhan.length : 0, N = nhan.length + nDu;
  const T = 26, B = 28, L = 4, R = 4;
  const hi = Math.max(...v, du?.cao ?? 0, ...(matBang ?? []).map(x => x ?? 0), 1) * 1.04;
  const o = (w - L - R) / Math.max(N, 1), bw = Math.min(o * 0.66, 52);
  const cx = (i: number) => L + o * i + o / 2;
  const y = (val: number) => T + ((cao - T - B) * (hi - Math.max(0, val))) / (hi || 1);
  const day = cao - B;
  const tat = [...nhan, ...(du?.nhan ?? [])];
  // nhãn trục: rút 'T5/26' → 'T5' trừ cột đầu, tháng 1 và cột dự báo đầu; nhãn sát nhau (< 40px) thì bỏ theo thứ tự ưu tiên
  const ngan = tat.map((t, i) => (i === 0 || i >= nhan.length || /^T1\//.test(t) ? t : t.replace(/\/\d{2}$/, ''))); // cột dự báo luôn ghi năm
  const uu = [N - 1, nhan.length, ...(iDo !== null ? [iDo] : []), ...tat.map((_, i) => i)];
  const chon: number[] = [];
  for (const i of uu) if (i >= 0 && i < N && !chon.includes(i) && chon.every(j => Math.abs(cx(i) - cx(j)) >= Math.max(30, ngan[i].length * 7 + 6))) chon.push(i);
  // số đỉnh cột: bỏ khi cột quá hẹp so với chữ
  const ghiSo = o >= 30;
  return (
    <div ref={ref} className="w-full">
      <svg width={w} height={cao} viewBox={`0 0 ${w} ${cao}`} role="img" aria-label={moTa} className="block overflow-visible">
        {donVi && <text x={0} y={11} fontSize={12} fill="#475569">{`Đơn vị: ${donVi}`}</text>}
        <line x1={0} x2={w} y1={day} y2={day} stroke="#94A3B8" />
        {du && <rect x={L + o * nhan.length} y={T - 6} width={o * nDu} height={day - T + 6} fill="#F1F5F9" />}
        {nhat !== undefined && nhat > 0 && nhat < v.length && (
          <line x1={L + o * nhat} x2={L + o * nhat} y1={T - 10} y2={day} stroke="#64748B" strokeWidth={1} strokeDasharray="2 3" />
        )}
        {v.map((val, i) => {
          const dut = i === iDo, x0 = cx(i) - bw / 2;
          return (
            <g key={i}>
              <rect x={x0} y={y(val)} width={bw} height={Math.max(day - y(val), 0.5)} rx={2} fill={nhat !== undefined && i < nhat ? VIZ.bac3[0] : VIZ.mot} fillOpacity={dut ? 0.38 : 1}
                {...(dut ? { stroke: '#334155', strokeDasharray: '4 3' } : {})} />
            </g>
          );
        })}
        {matBang && (() => {
          const d: string[][] = [[]];
          matBang.forEach((m, i) => { if (m === null || m === undefined) { if (d[d.length - 1].length) d.push([]); } else d[d.length - 1].push(`${cx(i) - o / 2 + 4},${y(m)} ${cx(i) + o / 2 - 4},${y(m)}`); });
          return d.filter(x => x.length).map((x, k) => <polyline key={k} points={x.join(' ')} fill="none" stroke="#334155" strokeWidth={1.75} strokeDasharray="6 4" />);
        })()}
        {du && du.nhan.map((_, k) => {
          const i = nhan.length + k, x0 = cx(i) - bw / 2;
          return (
            <g key={`d${k}`}>
              <rect x={x0} y={y(du.v)} width={bw} height={Math.max(day - y(du.v), 0.5)} rx={2} fill={VIZ.mot} fillOpacity={0.14} stroke={VIZ.mot} strokeWidth={1.5} strokeDasharray="5 4" />
              <line x1={cx(i)} x2={cx(i)} y1={y(du.cao)} y2={y(du.thap)} stroke="#334155" strokeWidth={1.5} />
              <line x1={cx(i) - 6} x2={cx(i) + 6} y1={y(du.cao)} y2={y(du.cao)} stroke="#334155" strokeWidth={1.5} />
              <line x1={cx(i) - 6} x2={cx(i) + 6} y1={y(du.thap)} y2={y(du.thap)} stroke="#334155" strokeWidth={1.5} />
            </g>
          );
        })}
        {ghiSo && v.map((val, i) => (
          <text key={`s${i}`} x={cx(i)} y={y(val) - 7} fontSize={12.5} fontWeight={700} fill={i === iDo ? '#475569' : '#0F172A'} textAnchor="middle"
            paintOrder="stroke" stroke="#fff" strokeWidth={4}>{f(val)}</text>
        ))}
        {du && (
          <text x={cx(nhan.length + Math.floor((nDu - 1) / 2))} y={y(du.cao) - 8} fontSize={12.5} fontWeight={700} fill="#1e3a5f" textAnchor="middle"
            paintOrder="stroke" stroke="#fff" strokeWidth={4}>{`~${f(du.v)}`}</text>
        )}
        {tat.map((t, i) => chon.includes(i) && (
          <text key={`n${i}`} x={cx(i)} y={cao - 9} fontSize={12} fill={i >= nhan.length ? '#1e3a5f' : '#475569'} fontWeight={i >= nhan.length ? 700 : 400} textAnchor="middle">{ngan[i]}</text>
        ))}
        {tat.map((t, i) => {
          const chu = i < v.length ? (meoCot ? meoCot(i) : `${t}: ${f(v[i])}${i === iDo ? ' (chưa hết tháng)' : ''}`)
            : du ? `${t}: dự báo ~${f(du.v)} (${f(du.thap)}–${f(du.cao)})` : t;
          const coBam = bam && i < v.length;
          return (
            <rect key={`v${i}`} x={L + o * i} y={T - 6} width={o} height={day - T + 6 + B} fill="transparent" {...meo(chu)}
              {...(coBam ? {
                role: 'button', tabIndex: 0, 'aria-label': chu, onClick: () => bam(i),
                className: 'cursor-pointer hover:fill-slate-900/5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-slate-900',
                onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); bam(i); } },
              } : {})} />
          );
        })}
      </svg>
    </div>
  );
};
