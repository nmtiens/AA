import React, { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { catChu, pt, so, soGon } from '../../../utils/vatTuFormat';
import { MAU, chuTren, maMau, meo, type Mau } from './khai';

// ============================================================================
// 4 hình đơn giản của bản mẫu (thanh, cot, cap, dai100): không trục, số ghi thẳng, ≤ 2–3 màu. Vẽ theo bề rộng THẬT của
// khung (ResizeObserver) nên chữ luôn 12.5–15px — không co theo viewBox. Bấm bằng chuột, chạm, Enter / Cách.
// ============================================================================

/** Bề rộng khung chứa (px) */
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
/** Bề rộng ước tính của chữ (Inter) */
const rongChu = (s: string, co = 14.5) => s.length * co * 0.58;

const Chu: React.FC<{ x: number; y: number; co?: number; dam?: number; mau?: string; neo?: 'start' | 'middle' | 'end'; vien?: boolean; children: ReactNode }> =
  ({ x, y, co = 14, dam = 400, mau = '#0F172A', neo = 'start', vien, children }) => (
    <text x={x} y={y} fontSize={co} fontWeight={dam} fill={mau} textAnchor={neo}
      {...(vien ? { paintOrder: 'stroke', stroke: '#fff', strokeWidth: 5, strokeLinejoin: 'round' as const } : {})}>{children}</text>
  );
/** Vùng bấm trong suốt (to hơn hình để chạm được); không có bam thì chỉ để hiện chú thích */
const Vung: React.FC<{ x: number; y: number; w: number; h: number; nhan: string; bam?: () => void }> = ({ x, y, w, h, nhan, bam }) => (
  <rect x={x} y={y} width={Math.max(w, 1)} height={h} fill="transparent" {...meo(nhan)}
    {...(bam ? {
      role: 'button', tabIndex: 0, 'aria-label': nhan, onClick: bam,
      className: 'cursor-pointer hover:fill-slate-900/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-slate-900',
      onKeyDown: (e: React.KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); bam(); } },
    } : {})} />
);
/** Vùng bấm của dãy mảnh liền nhau: mỗi mảnh rộng ít nhất 24px, mảnh cuối kéo tới `den` (mảnh 1px vẫn chạm được) */
export const vungMoiManh = (manh: Array<{ x: number; rw: number }>, den: number): Array<[number, number]> => {
  let a = manh[0]?.x ?? 0;
  return manh.map((m, i) => {
    const con = manh.length - 1 - i;
    const b = con ? Math.min(Math.max(m.x + m.rw, a + 24), Math.max(a + 1, den - con * 24)) : Math.max(den, a + 1);
    const o: [number, number] = [a, b - a];
    a = b;
    return o;
  });
};
const Khung: React.FC<{ w: number; h: number; nhan?: string; children: ReactNode }> = ({ w, h, nhan, children }) => (
  <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="group" aria-label={nhan} className="block overflow-visible">{children}</svg>
);
const lonNhat = (a: number[]) => a.reduce((m, v) => (v > m ? v : m), 0);
const tongCua = (a: Array<number | null | undefined>) => a.reduce<number>((x, y) => x + Math.max(0, y || 0), 0);

export interface Lop { ten: string; mau: Mau }
export interface DongThanh {
  ten: string; v: Array<number | null | undefined>; phai?: string; mau?: Mau | null;
  /** chữ đầy đủ khi rê chuột lên nhãn (tên dài bị cắt) */
  meo?: string;
}
/** Thanh ngang (chồng ≤ 3 lớp), số ở cuối thanh — VT.thanh. Khung hẹp: nhãn nằm trên thanh. */
export function ThanhDonGian<D extends DongThanh>({ dong, lop, dv = '', f = soGon, L, bam, coBam, nhan }: {
  dong: D[]; lop: Lop[]; dv?: string; f?: (v: number) => string; L?: number; bam?: (d: D, k: number) => void; nhan?: string;
  /** Dòng nào bấm được (mặc định mọi dòng khi có bam): dòng gộp "Còn lại / Khác" không có gì để lọc thì chỉ hiện chú thích */
  coBam?: (d: D) => boolean;
}) {
  const [ref, w] = useRong();
  const hep = w < 480;
  const le = hep ? 0 : w >= 800 ? Math.max(L ?? 0, 260) : Math.min(L ?? 170, w * 0.36);
  const phai = (d: D) => d.phai ?? f(tongCua(d.v));
  const R = lonNhat(dong.map(d => rongChu(phai(d), 15))) + 18;
  const cat = Math.max(8, Math.floor((hep ? w : le - 10) / 8.2));
  const h = hep ? 58 : 44, dau = hep ? 22 : 0, vung = Math.max(40, w - le - R);
  const max = lonNhat(dong.map(d => tongCua(d.v))) || 1;
  return (
    <div ref={ref} className="w-full">
      <Khung w={w} h={dong.length * h + 4} nhan={nhan}>
        {dong.map((d, i) => {
          const y = i * h, nhieu = d.v.filter(x => (x || 0) > 0).length > 1;
          const manh: Array<{ v: number; k: number; x: number; rw: number }> = [];
          let a = 0;
          d.v.forEach((v, k) => {
            if (!v || v <= 0) return;
            const rw = (vung * v) / max;
            manh.push({ v, k, x: le + a, rw });
            a += rw;
          });
          const vb = vungMoiManh(manh, w);
          return (
            <g key={i}>
              <g {...meo(d.meo ?? d.ten)}><Chu x={hep ? 0 : le - 10} y={y + (hep ? 17 : 28)} neo={hep ? 'start' : 'end'}>{catChu(d.ten, cat)}</Chu></g>
              <Chu x={le + a + 9} y={y + dau + (hep ? 18 : 28)} co={15} dam={700}>{phai(d)}</Chu>
              {manh.map((m, j) => (
                <React.Fragment key={m.k}>
                  <rect x={m.x} y={y + dau + (hep ? 0 : 9)} width={Math.max(m.rw, 1)} height={26} rx={3} fill={maMau(d.mau ?? lop[m.k]?.mau)} />
                  {nhieu && m.rw > rongChu(f(m.v), 13) + 8 && <Chu x={m.x + m.rw / 2} y={y + dau + (hep ? 18 : 27)} co={13} dam={700} mau={chuTren(d.mau ?? lop[m.k]?.mau)} neo="middle">{f(m.v)}</Chu>}
                  <Vung x={vb[j][0]} y={y + 1} w={vb[j][1]} h={h - 2} nhan={`${d.ten} · ${lop[m.k]?.ten ?? ''}: ${f(m.v)} ${dv}`.trim()} bam={bam && (!coBam || coBam(d)) ? () => bam(d, m.k) : undefined} />
                </React.Fragment>
              ))}
            </g>
          );
        })}
      </Khung>
    </div>
  );
}

/** Trung bình + đường xu hướng (hồi quy tuyến tính bình phương nhỏ nhất) của các cột có số, bỏ cột `bo` (chưa hết tháng).
 *  Ít hơn 2 cột => null. `doc` = thay đổi mỗi cột, `dau`/`cuoi` = giá trị đường xu hướng ở cột đầu / cuối đã tính — hàm thuần */
export interface XuHuong { tb: number; doc: number; i0: number; i1: number; dau: number; cuoi: number; n: number }
export const tinhXuHuong = (v: Array<number | null | undefined>, bo: number[] = []): XuHuong | null => {
  const d = v.flatMap((y, i) => (y === null || y === undefined || bo.includes(i) ? [] : [[i, y] as const]));
  if (d.length < 2) return null;
  const n = d.length, mx = d.reduce((t, [x]) => t + x, 0) / n, my = d.reduce((t, [, y]) => t + y, 0) / n;
  const sxx = d.reduce((t, [x]) => t + (x - mx) ** 2, 0), sxy = d.reduce((t, [x, y]) => t + (x - mx) * (y - my), 0);
  const doc = sxx ? sxy / sxx : 0, i0 = d[0][0], i1 = d[n - 1][0];
  return { tb: my, doc, i0, i1, dau: my + doc * (i0 - mx), cuoi: my + doc * (i1 - mx), n };
};
export const MAU_TB = '#334155';

/** Cột 1 màu, số trên đầu cột — VT.cot. Nhiều cột trên khung hẹp: cuộn ngang trong khung.
 *  `trungBinh` (03/12/2026): vẽ thêm đường trung bình (nét đứt) của các cột đã đủ (bỏ cột `net`), số ghi trong đầu cột. */
export function CotDonGian({ nhan, v, mau = 'xanh', dv = '', f = soGon, net = [], noi = [], moc, cao = 330, bam, moTa, trungBinh, meoCot }: {
  nhan: string[]; v: Array<number | null | undefined>; mau?: Mau; dv?: string; f?: (v: number) => string;
  /** Chỉ số cột nét đứt (chưa hết tháng) */
  net?: number[];
  /** Chỉ số cột tô đỏ */
  noi?: number[];
  moc?: { v: number; ten: string } | null; cao?: number; bam?: (i: number) => void; moTa?: string;
  trungBinh?: boolean;
  /** chú thích rê chuột từng cột (mặc định "nhãn: số") */
  meoCot?: (i: number) => string;
}) {
  const [ref, rong] = useRong();
  const n = nhan.length || 1, T = 34, B = 34;
  // Khung hẹp (12–13 tháng trong nửa trang): thu chữ, bỏ đơn vị lặp ở từng cột (ghi 1 lần góc trái), tháng chỉ ghi năm ở cột đầu
  // và tháng 1 — để thấy đủ mọi tháng; hẹp hơn nữa (điện thoại) mới cho cuộn ngang
  const chuSo = v.map(x => (x === null || x === undefined ? '' : f(x)));
  const can = (a: string[], b: string[], cs: number, cn: number) => lonNhat([...a.map(t => rongChu(t, cs)), ...b.map(t => rongChu(t, cn))]) + 6;
  const chat = can(chuSo, nhan, 15, 13.5) * n > rong;
  const duoi = /\s(tỷ|triệu|mã|dòng|tháng)$/.exec(chuSo.find(t => t) ?? '')?.[0] ?? '';
  const boDuoi = chat && duoi !== '' && chuSo.every(t => !t || t.endsWith(duoi));
  const so2 = boDuoi ? chuSo.map(t => t.slice(0, t.length - duoi.length)) : chuSo;
  const dauNhan = nhan.findIndex(t => t);
  const nhan2 = chat ? nhan.map((t, i) => (i !== dauNhan && /^T(?!1\/)\d+\/\d{2}$/.test(t) ? t.split('/')[0] : t)) : nhan;
  const coSo = chat ? 12.5 : 15, coNhan = chat ? 12 : 13.5;
  // Nhãn kèm năm (cột đầu, tháng 1) được lấn sang khoảng trống cột bên nên không tính vào bề rộng tối thiểu
  const w = Math.max(rong, (can(so2, chat ? nhan2.filter(t => !t.includes('/')) : nhan2, coSo, coNhan) - (chat ? 5 : 0)) * n), o = w / n, bw = Math.min(o * 0.68, 70);
  const max = lonNhat([...v.map(x => x || 0), moc?.v ?? 0]) || 1;
  const y = (x: number) => cao - B - ((cao - T - B) * Math.max(0, x)) / max;
  const xh = trungBinh ? tinhXuHuong(v, net) : null;
  return (
    <div ref={ref} className={`w-full overflow-y-hidden custom-scrollbar ${w > rong + 1 ? 'overflow-x-auto' : 'overflow-x-hidden'}`}>
      <Khung w={w} h={cao} nhan={moTa}>
        <line x1={0} x2={w} y1={cao - B} y2={cao - B} stroke="#94A3B8" />
        {moc && <line x1={0} x2={w} y1={y(moc.v)} y2={y(moc.v)} stroke="#334155" strokeDasharray="6 5" />}
        {nhan.map((t, i) => {
          const x0 = v[i], x = o * i + (o - bw) / 2;
          return (
            <g key={i}>
              {x0 !== null && x0 !== undefined && (
                <>
                  <rect x={x} y={y(x0)} width={bw} height={Math.max(cao - B - y(x0), 1)} rx={3} fill={noi.includes(i) ? MAU.tre : maMau(mau)}
                    {...(net.includes(i) ? { fillOpacity: 0.4, stroke: '#334155', strokeDasharray: '5 4' } : {})} />
                  {!xh && <Chu x={x + bw / 2} y={y(x0) - 8} co={coSo} dam={700} neo="middle" vien>{so2[i]}</Chu>}
                  <Vung x={o * i + 2} y={4} w={o - 4} h={cao - 8} nhan={meoCot ? meoCot(i) : `${t}: ${f(x0)} ${dv}`.trim()} bam={bam ? () => bam(i) : undefined} />
                </>
              )}
              <Chu x={x + bw / 2} y={cao - 10} co={coNhan} mau="#475569" neo="middle">{nhan2[i]}</Chu>
            </g>
          );
        })}
        {xh && (
          <g pointerEvents="none">
            <line x1={0} x2={w} y1={y(xh.tb)} y2={y(xh.tb)} stroke={MAU_TB} strokeWidth={1.5} strokeDasharray="6 5" />
          </g>
        )}
        {/* có đường trung bình (sát đầu cột): ghi số TRONG đầu cột, chữ trắng, khỏi đè đường; cột thấp / cột nét đứt thì ghi trên cột */}
        {xh && v.map((x0, i) => {
          if (x0 === null || x0 === undefined) return null;
          const trong = cao - B - y(x0) >= 30 && !net.includes(i);
          return <Chu key={`s${i}`} x={o * i + o / 2} y={trong ? y(x0) + 18 : y(x0) - 8} co={coSo - 1} dam={700} neo="middle" mau={trong ? '#fff' : '#0F172A'} vien={!trong}>{so2[i]}</Chu>;
        })}
        {boDuoi && <Chu x={0} y={11} co={12} mau="#475569">{`Đơn vị:${duoi}`}</Chu>}
        {moc?.ten && <Chu x={4} y={y(moc.v) - 7} co={13} dam={700} mau="#334155" vien>{moc.ten}</Chu>}
      </Khung>
    </div>
  );
}

export interface DongCap { ten: string; a: number | null | undefined; b: number | null | undefined }
/** 2 thanh mỗi dòng để so 2 số — VT.cap */
export function CapThanh<D extends DongCap>({ dong, ta, tb, dv = '', f = soGon, L, bam, nhan }: {
  dong: D[]; ta: Lop; tb: Lop; dv?: string; f?: (v: number) => string; L?: number; bam?: (d: D) => void; nhan?: string;
}) {
  const [ref, w] = useRong();
  const hep = w < 480, le = hep ? 0 : Math.min(L ?? 150, w * 0.36), dau = hep ? 22 : 0, h = hep ? 80 : 58;
  const R = lonNhat(dong.flatMap(d => [rongChu(f(d.a ?? 0), 14), rongChu(f(d.b ?? 0), 14)])) + 18;
  const vung = Math.max(40, w - le - R), max = lonNhat(dong.flatMap(d => [d.a ?? 0, d.b ?? 0])) || 1;
  const cat = Math.max(8, Math.floor((hep ? w : le - 10) / 8.2));
  return (
    <div ref={ref} className="w-full">
      <Khung w={w} h={dong.length * h} nhan={nhan}>
        {dong.map((d, i) => {
          const y = i * h;
          const hai: Array<[number, Lop, number]> = [[d.a ?? 0, ta, 6], [d.b ?? 0, tb, 28]];
          return (
            <g key={i}>
              <g {...meo(d.ten)}><Chu x={hep ? 0 : le - 10} y={y + (hep ? 17 : 34)} neo={hep ? 'start' : 'end'}>{catChu(d.ten, cat)}</Chu></g>
              {hai.map(([v, c, dy]) => {
                const rw = (vung * Math.max(0, v)) / max, yy = y + dau + dy;
                return (
                  <React.Fragment key={c.ten}>
                    <rect x={le} y={yy} width={Math.max(rw, 1)} height={20} rx={3} fill={maMau(c.mau)} />
                    <Chu x={le + rw + 8} y={yy + 15} co={14} dam={700}>{f(v)}</Chu>
                  </React.Fragment>
                );
              })}
              <Vung x={le} y={y + dau + 2} w={w - le} h={h - dau - 4} nhan={`${d.ten} · ${ta.ten}: ${f(d.a ?? 0)} ${dv} · ${tb.ten}: ${f(d.b ?? 0)} ${dv}`.trim()} bam={bam ? () => bam(d) : undefined} />
            </g>
          );
        })}
      </Khung>
    </div>
  );
}

export interface Phan { ten: string; mau: Mau; v: number; t?: string }
/** Dải 100% bấm được — VT.dai100. Phần hẹp không ghi được tên: đặt chú giải dưới dải (như view 5 bản mẫu). */
export function Dai100<P extends Phan>({ phan, dv = 'dòng', bam, nhan, fSo = so, anNhan }: {
  phan: P[]; dv?: string; bam?: (p: P) => void; nhan?: string;
  /** cách ghi số trong mảnh (kèm đơn vị, vd v => `${ty(v)} tỷ`) */
  fSo?: (v: number) => string;
  /** không ghi tên + % dưới dải (đã có danh sách / chú giải riêng) */
  anNhan?: boolean;
}) {
  const [ref, w] = useRong();
  const co = phan.filter(p => p.v > 0), t = tongCua(co.map(p => p.v)) || 1;
  const manh: Array<{ p: P; x: number; rw: number }> = [];
  let a = 0;
  for (const p of co) { const rw = (w * p.v) / t; manh.push({ p, x: a, rw }); a += rw; }
  const vb = vungMoiManh(manh, w);
  return (
    <div ref={ref} className="w-full">
      <Khung w={w} h={anNhan ? 52 : 94} nhan={nhan}>
        {manh.map(({ p, x, rw }, j) => {
          const ptChu = pt((p.v / t) * 100), ghi = rw > rongChu(p.ten, 13) + 8;
          return (
            <g key={p.ten}>
              <rect x={x} y={8} width={Math.max(rw - 2, 1)} height={40} rx={4} fill={maMau(p.mau)} />
              {rw > rongChu(fSo(p.v), 15) + 16 && <Chu x={x + 8} y={33} co={15} dam={700} mau={chuTren(p.mau)}>{fSo(p.v)}</Chu>}
              {ghi && !anNhan && <><Chu x={x + 2} y={68} co={13} dam={600}>{p.ten}</Chu><Chu x={x + 2} y={86} co={12.5} mau="#475569">{ptChu}</Chu></>}
              <Vung x={vb[j][0]} y={6} w={vb[j][1]} h={44} nhan={`${p.ten}: ${fSo(p.v)} ${dv} (${ptChu})${p.t ? `\n${p.t}` : ''}`} bam={bam ? () => bam(p) : undefined} />
            </g>
          );
        })}
      </Khung>
    </div>
  );
}
