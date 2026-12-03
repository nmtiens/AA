import React, { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { catChu } from '../../../utils/vatTuFormat';
import { meo, vachTruc } from '../chung';
import type { DuBaoH } from './duBaoTon';

// Hình riêng của view 4 Tồn kho (30/11/2026) — chung/ chưa có: đường kèm dải dự đoán, thanh phân kỳ âm / dương.
// Cùng quy ước chung/bieuDo2.tsx: vẽ theo bề rộng thật của khung, chữ 12–14px, bấm bằng chuột / chạm / Enter, rê chuột hiện chú thích.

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
const rongChu = (s: string, co = 13) => s.length * co * 0.58;
const huu = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v);
const Chu: React.FC<{ x: number; y: number; co?: number; dam?: number; mau?: string; neo?: 'start' | 'middle' | 'end'; vien?: boolean; children: ReactNode }> =
  ({ x, y, co = 13, dam = 400, mau = '#0F172A', neo = 'start', vien, children }) => (
    <text x={x} y={y} fontSize={co} fontWeight={dam} fill={mau} textAnchor={neo}
      {...(vien ? { paintOrder: 'stroke', stroke: '#fff', strokeWidth: 4, strokeLinejoin: 'round' as const } : {})}>{children}</text>
  );
const Vung: React.FC<{ x: number; y: number; w: number; h: number; nhan: string; bam?: () => void }> = ({ x, y, w, h, nhan, bam }) => (
  <rect x={x} y={y} width={Math.max(w, 1)} height={Math.max(h, 1)} fill="transparent" {...meo(nhan)}
    {...(bam ? {
      role: 'button', tabIndex: 0, 'aria-label': nhan, onClick: bam,
      className: 'cursor-pointer hover:fill-slate-900/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-slate-900',
      onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); bam(); } },
    } : {})} />
);

// ---------------------------------------------------------------------------
// ĐƯỜNG TUẦN + DẢI DỰ ĐOÁN
// ---------------------------------------------------------------------------
/**
 * Đường 1 màu theo tuần (null = tuần thiếu chốt => đứt), nối tiếp phần dự đoán: mức hiện tại nét đứt + dải mờ cùng màu
 * (p10–p90 thay đổi lịch sử, nội suy 0 → h1 → h2 tuần). nghi = chỉ số điểm nghi file thiếu: chấm rỗng.
 */
export function DuongDuBao({ nhan, v, duBao, mau, f, fTruc, nghi = [], cao = 300, bam, coBam, moTa }: {
  nhan: string[]; v: Array<number | null>; duBao: DuBaoH[]; mau: string; f: (v: number) => string; fTruc?: (v: number) => string;
  // 02/12/2026: coBam = điểm nào bấm được (vd tuần đầu không có lần chốt trước để so thì không bấm)
  nghi?: number[]; cao?: number; bam?: (i: number) => void; coBam?: (i: number) => boolean; moTa?: string;
}) {
  const [ref, w] = useRong();
  const ft = fTruc ?? f;
  let cuoi = -1;
  for (let i = v.length - 1; i >= 0; i--) if (huu(v[i])) { cuoi = i; break; }
  const goc = cuoi >= 0 ? (v[cuoi] as number) : 0;
  const db = cuoi >= 0 ? [...duBao].sort((a, b) => a.h - b.h) : [];
  const xa = db.length ? db[db.length - 1].h : 0;
  const so = v.filter(huu);
  const lo0 = so.length ? Math.min(...so, ...db.map(d => goc + d.p10)) : 0, hi0 = so.length ? Math.max(...so, ...db.map(d => goc + d.p90)) : 1;
  const vach = vachTruc(Math.max(0, lo0 - (hi0 - lo0) * 0.08), hi0 + (hi0 - lo0) * 0.04, 4);
  const lo = vach[0], hi = vach[vach.length - 1];
  const L = Math.max(...vach.map(t => rongChu(ft(t), 12))) + 10, R = db.length ? Math.max(...db.map(d => rongChu(`${f(goc + d.p10)}–${f(goc + d.p90)}`, 12))) / 2 + 8 : 54;
  const T = 14, B = 26, n = v.length + xa, o = (w - L - R) / Math.max(n - 1, 1);
  const x = (i: number) => L + o * i, y = (t: number) => T + ((cao - T - B) * (hi - t)) / (hi - lo || 1);
  const buocNhan = Math.max(1, Math.ceil((n * 46) / Math.max(w - L - R, 1)));
  const doan: string[][] = [[]];
  v.forEach((t, i) => { if (huu(t)) doan[doan.length - 1].push(`${x(i)},${y(t)}`); else if (doan[doan.length - 1].length) doan.push([]); });
  // Dải: điểm gốc (rộng 0) → từng h
  const tren = [[cuoi, goc], ...db.map(d => [cuoi + d.h, goc + d.p90])], duoi = [[cuoi, goc], ...db.map(d => [cuoi + d.h, goc + d.p10])];
  const dai = [...tren, ...duoi.reverse()].map(([i, t]) => `${x(i)},${y(t)}`).join(' ');
  return (
    <div ref={ref} className="w-full">
      <svg width={w} height={cao} viewBox={`0 0 ${w} ${cao}`} role="group" aria-label={moTa} className="block overflow-visible">
        {vach.map(t => (
          <g key={t}>
            <line x1={L} x2={w - R} y1={y(t)} y2={y(t)} stroke="#E2E8F0" />
            <Chu x={L - 6} y={y(t) + 4} co={12} mau="#64748B" neo="end">{ft(t)}</Chu>
          </g>
        ))}
        {cuoi >= 0 && db.length > 0 && (
          <g>
            <rect x={x(cuoi)} y={T} width={x(cuoi + xa) - x(cuoi)} height={cao - T - B} fill="#F8FAFC" />
            <polygon points={dai} fill={mau} fillOpacity={0.16} />
            <line x1={x(cuoi)} x2={x(cuoi + xa)} y1={y(goc)} y2={y(goc)} stroke={mau} strokeWidth={2} strokeDasharray="6 4" />
            {db.map(d => (
              <g key={d.h}>
                <line x1={x(cuoi + d.h)} x2={x(cuoi + d.h)} y1={y(goc + d.p90)} y2={y(goc + d.p10)} stroke={mau} strokeOpacity={0.55} />
                <Chu x={x(cuoi + d.h)} y={y(goc + d.p90) - 6} co={12} dam={700} mau="#334155" neo="middle" vien>{`${f(goc + d.p10)}–${f(goc + d.p90)}`}</Chu>
                <Chu x={x(cuoi + d.h)} y={cao - 7} co={12} mau="#475569" neo="middle">{`+${d.h} tuần`}</Chu>
              </g>
            ))}
          </g>
        )}
        {nhan.map((t, i) => (i === cuoi || (i % buocNhan === 0 && Math.abs(cuoi - i) >= buocNhan)) && (
          <Chu key={i} x={x(i)} y={cao - 7} co={12} mau="#475569" neo="middle">{t}</Chu>
        ))}
        {doan.filter(d => d.length).map((d, j) => <polyline key={j} points={d.join(' ')} fill="none" stroke={mau} strokeWidth={2.25} strokeLinejoin="round" />)}
        {v.map((t, i) => huu(t) && (nghi.includes(i)
          ? <circle key={i} cx={x(i)} cy={y(t)} r={3.5} fill="#fff" stroke={mau} strokeWidth={1.5} />
          : <circle key={i} cx={x(i)} cy={y(t)} r={2.5} fill={mau} />))}
        {cuoi >= 0 && <Chu x={x(cuoi) - 6} y={y(goc) - 8} co={12.5} dam={700} mau="#334155" neo="end" vien>{f(goc)}</Chu>}
        {nhan.map((t, i) => (
          <Vung key={`v${i}`} x={x(i) - o / 2} y={T} w={Math.max(o, 10)} h={cao - T - B}
            nhan={`${t}: ${huu(v[i]) ? f(v[i] as number) : 'không có lần chốt'}${nghi.includes(i) ? ' (nghi file thiếu)' : ''}`} bam={bam && huu(v[i]) && (!coBam || coBam(i)) ? () => bam(i) : undefined} />
        ))}
      </svg>
    </div>
  );
}

// ---------------------------------------------------------------------------
// THANH PHÂN KỲ (âm / dương quanh 0)
// ---------------------------------------------------------------------------
export interface DongPhanKy { ten: string; v: number; meo?: string; phai?: string }
/** Thanh ngang quanh trục 0: dương sang phải 1 màu, âm sang trái 1 màu; số ghi ở đầu thanh. Khung hẹp: nhãn trên thanh. */
export function ThanhPhanKy<D extends DongPhanKy>({ dong, mauDuong, mauAm, f, bam, chon, moTa }: {
  dong: D[]; mauDuong: string; mauAm: string; f: (v: number) => string; bam?: (d: D) => void; chon?: string | null; moTa?: string;
}) {
  const [ref, w] = useRong();
  const hep = w < 480, h = hep ? 50 : 34, dau = hep ? 18 : 0;
  const le = hep ? 0 : Math.min(190, w * 0.32);
  const chu = (d: D) => d.phai ?? f(d.v);
  const sR = Math.max(0, ...dong.filter(d => d.v > 0).map(d => rongChu(chu(d)))) + 10, sL = Math.max(0, ...dong.filter(d => d.v < 0).map(d => rongChu(chu(d)))) + 10;
  const maxD = Math.max(0, ...dong.map(d => d.v)), maxA = Math.max(0, ...dong.map(d => -d.v)), tong = maxD + maxA || 1;
  const vung = Math.max(60, w - le - sR - sL);
  const x0 = le + sL + (vung * maxA) / tong, k = vung / tong;
  const cat = Math.max(8, Math.floor((hep ? w : le - 10) / 7.6));
  return (
    <div ref={ref} className="w-full">
      <svg width={w} height={dong.length * h + 4} viewBox={`0 0 ${w} ${dong.length * h + 4}`} role="group" aria-label={moTa} className="block overflow-visible">
        <line x1={x0} x2={x0} y1={0} y2={dong.length * h} stroke="#94A3B8" />
        {dong.map((d, i) => {
          const y = i * h, rw = Math.max(Math.abs(d.v) * k, 1), duong = d.v >= 0, dc = chon === d.ten;
          return (
            <g key={d.ten}>
              <g {...meo(d.meo ?? d.ten)}>
                <Chu x={hep ? 0 : le - 10} y={y + (hep ? 14 : 22)} neo={hep ? 'start' : 'end'} dam={dc ? 700 : 400}>{catChu(d.ten, cat)}</Chu>
              </g>
              <rect x={duong ? x0 : x0 - rw} y={y + dau + (hep ? 2 : 7)} width={rw} height={20} rx={3} fill={duong ? mauDuong : mauAm}
                stroke={dc ? '#0F172A' : 'none'} strokeWidth={dc ? 1.5 : 0} />
              <Chu x={duong ? x0 + rw + 6 : x0 - rw - 6} y={y + dau + (hep ? 17 : 22)} co={13} dam={700} neo={duong ? 'start' : 'end'}>{chu(d)}</Chu>
              <Vung x={0} y={y} w={w} h={h} nhan={`${d.meo ?? d.ten}: ${chu(d)}`} bam={bam ? () => bam(d) : undefined} />
            </g>
          );
        })}
      </svg>
    </div>
  );
}
