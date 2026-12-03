import React, { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { catChu, pt, soGon } from '../../../utils/vatTuFormat';
import { bamDuoc, chuTren, maMau, meo, type Mau } from './khai';
import type { Lop } from './bieuDo';

// ============================================================================
// Hình bổ sung của đợt thiết kế lại 5 view Vật tư (27/11/2026) — cùng quy ước với bieuDo.tsx: vẽ theo bề rộng THẬT của khung,
// chữ 12–15px, mọi phần bấm được bằng chuột / chạm / Enter, rê chuột hiện chú thích (meo). Không màu nền, không lưới dày.
//   CotChong   cột chồng theo tháng / tuần (+ đường TB tuỳ chọn, cột nét đứt = kỳ chưa trọn)
//   DuongNhieu đường nhiều chuỗi có trục trái (%, tiền…), dải tô cảnh báo theo cột
//   BangNhiet  ma trận nhiệt hàng × cột (bảng HTML, ô tô theo thang), cột phải tuỳ ý
//   ChamPhanTan chấm phân tán x × y, cỡ chấm theo r
//   Pareto     đường luỹ kế % giá trị theo % số mục (đã xếp giảm), mốc 80%
//   ThacNuoc   thác nước: mốc đầu → các bước tăng / giảm → mốc cuối
// ============================================================================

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
const rongChu = (s: string, co = 14) => s.length * co * 0.58;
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
const Khung: React.FC<{ w: number; h: number; nhan?: string; children: ReactNode }> = ({ w, h, nhan, children }) => (
  <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} role="group" aria-label={nhan} className="block overflow-visible">{children}</svg>
);
const huu = (v: number | null | undefined): v is number => typeof v === 'number' && Number.isFinite(v);
/** Chỉ số cuối có số (lib ES2022 chưa có findLastIndex) */
const cuoiCo = (a: Array<number | null | undefined>): number => { for (let i = a.length - 1; i >= 0; i--) if (huu(a[i])) return i; return -1; };

/** Bước trục "đẹp" (1, 2, 2.5, 5 × 10^k) cho khoảng [0, max] với ~n vạch — hàm thuần (test bieuDo2.test.ts) */
export const vachTruc = (min: number, max: number, n = 4): number[] => {
  if (!(max > min)) return [min];
  const tho = (max - min) / n, mu = 10 ** Math.floor(Math.log10(tho));
  const buoc = [1, 2, 2.5, 5, 10].map(k => k * mu).find(b => b >= tho) ?? tho;
  const dau = Math.floor(min / buoc) * buoc;
  const ra: number[] = [];
  for (let v = dau; v <= max + buoc * 1e-9; v += buoc) ra.push(Number(v.toFixed(10)));
  if (ra[ra.length - 1] < max - buoc * 1e-9) ra.push(ra[ra.length - 1] + buoc);
  return ra;
};

// ---------------------------------------------------------------------------
// CỘT CHỒNG
// ---------------------------------------------------------------------------
/**
 * Cột chồng: v[i][k] = giá trị lớp k ở cột i (âm coi như 0). Số tổng ghi trên đầu cột; lớp đủ cao ghi số trong lớp.
 * duong = đường tham chiếu theo cột (vd TB 3 tháng). Khung hẹp: cuộn ngang trong khung.
 */
export function CotChong({ nhan, lop, v, net = [], duong, dv = '', f = soGon, cao = 330, bam, moTa, an = [], tongLop, anNhanDuong }: {
  nhan: string[]; lop: Lop[]; v: Array<Array<number | null | undefined>>; net?: number[];
  duong?: { ten: string; v: Array<number | null | undefined>; mau?: Mau } | null;
  dv?: string; f?: (v: number) => string; cao?: number; bam?: (i: number, k: number | null) => void; moTa?: string;
  /** chỉ số lớp không ghi số trong lớp (lớp "Khác") */
  an?: number[];
  /** các lớp cộng vào số trên đỉnh cột (mặc định mọi lớp) — vd chỉ lớp chính, lớp phụ nhạt không ghi */
  tongLop?: number[];
  /** không ghi tên đường tham chiếu trên hình (đã có ở chú giải) */
  anNhanDuong?: boolean;
}) {
  const [ref, rong] = useRong();
  const n = nhan.length || 1, T = 30, B = 34;
  const tong = v.map(c => c.reduce<number>((s, x) => s + Math.max(0, x || 0), 0));
  const tongGhi = tongLop ? v.map(c => tongLop.reduce<number>((s, k) => s + Math.max(0, c[k] || 0), 0)) : tong;
  const chuDu = tongGhi.map(t => f(t));
  const canDu = Math.max(...chuDu.map(t => rongChu(t, 13.5)), ...nhan.map(t => rongChu(t, 12.5)), 30) + 8;
  // Khung chật (13 tháng trong nửa trang): bỏ đơn vị lặp ở từng cột, ghi 1 lần ở góc trái (như CotDonGian)
  const duoi = /\s(tỷ|triệu|mã|dòng|tháng)$/.exec(chuDu.find(t => t) ?? '')?.[0] ?? '';
  const boDuoi = canDu * n > rong && duoi !== '' && chuDu.every(t => !t || t.endsWith(duoi));
  const chuTong = boDuoi ? chuDu.map(t => t.slice(0, t.length - duoi.length)) : chuDu;
  const coSo = boDuoi ? 12.5 : 13.5;
  // Chật: tháng chỉ ghi năm ở cột đầu và tháng 1 ('T5/26' → 'T5'); nhãn kèm năm được lấn sang cột bên
  const chat = canDu * n > rong, dauNhan = nhan.findIndex(t => t);
  const nhanVe = chat ? nhan.map((t, i) => (i !== dauNhan && /^T(?!1\/)\d+\/\d{2}$/.test(t) ? t.split('/')[0] : t)) : nhan;
  const toiThieu = Math.max(...chuTong.map(t => rongChu(t, coSo)), ...nhanVe.filter(t => !chat || !t.includes('/')).map(t => rongChu(t, 12)), 26) + 6;
  const w = Math.max(rong, toiThieu * n), o = w / n, bw = Math.min(o * 0.7, 64);
  const max = Math.max(...tong, ...(duong?.v ?? []).map(x => x || 0), 1);
  const y = (x: number) => cao - B - ((cao - T - B) * Math.max(0, x)) / max;
  const diemDuong = duong ? duong.v.map((x, i) => (huu(x) ? `${o * i + o / 2},${y(x)}` : null)) : [];
  return (
    <div ref={ref} className={`w-full overflow-y-hidden custom-scrollbar ${w > rong + 1 ? 'overflow-x-auto' : 'overflow-x-hidden'}`}>
      <Khung w={w} h={cao} nhan={moTa}>
        <line x1={0} x2={w} y1={cao - B} y2={cao - B} stroke="#94A3B8" />
        {nhan.map((t, i) => {
          const x = o * i + (o - bw) / 2, dut = net.includes(i);
          let dinh = cao - B;
          return (
            <g key={i}>
              {(v[i] ?? []).map((gt, k) => {
                if (!gt || gt <= 0) return null;
                const h = ((cao - T - B) * gt) / max;
                dinh -= h;
                const yk = dinh;
                return (
                  <g key={k}>
                    <rect x={x} y={yk} width={bw} height={Math.max(h - 1, 0.5)} fill={maMau(lop[k]?.mau)}
                      {...(dut ? { fillOpacity: 0.45 } : {})} />
                    {!an.includes(k) && h > 17 && bw > rongChu(f(gt), 11.5) + 4 &&
                      <Chu x={x + bw / 2} y={yk + h / 2 + 4} co={11.5} dam={700} mau={chuTren(lop[k]?.mau)} neo="middle">{f(gt)}</Chu>}
                    <Vung x={x} y={yk} w={bw} h={h} nhan={`${t} · ${lop[k]?.ten ?? ''}: ${f(gt)} ${dv}`.trim()} bam={bam ? () => bam(i, k) : undefined} />
                  </g>
                );
              })}
              {dut && tong[i] > 0 && <rect x={x} y={y(tong[i])} width={bw} height={cao - B - y(tong[i])} fill="none" stroke="#334155" strokeDasharray="5 4" />}
              <Chu x={x + bw / 2} y={cao - 11} co={12} mau="#475569" neo="middle">{nhanVe[i]}</Chu>
              <Vung x={o * i + 2} y={cao - B} w={o - 4} h={B} nhan={`${t}: ${chuTong[i]} ${dv}`.trim()} bam={bam ? () => bam(i, null) : undefined} />
            </g>
          );
        })}
        {boDuoi && <Chu x={0} y={11} co={12} mau="#475569">{`Đơn vị:${duoi}`}</Chu>}
        {duong && (
          <>
            <polyline points={diemDuong.filter(Boolean).join(' ')} fill="none" stroke={maMau(duong.mau ?? '#334155')} strokeWidth={2} strokeDasharray="6 4" />
            {(() => {
              const i = cuoiCo(duong.v);
              return i >= 0 && !anNhanDuong ? <Chu x={Math.min(o * i + o / 2, w - 4)} y={y(duong.v[i] as number) - 8} co={12} dam={700} mau="#334155" neo="end" vien>{duong.ten}</Chu> : null;
            })()}
          </>
        )}
        {/* số trên đỉnh cột vẽ SAU đường tham chiếu để đường không gạch qua chữ */}
        {nhan.map((_, i) => tongGhi[i] > 0 && (
          <Chu key={`s${i}`} x={o * i + o / 2} y={y(tong[i]) - 7} co={coSo} dam={700} neo="middle" vien>{chuTong[i]}</Chu>
        ))}
      </Khung>
    </div>
  );
}

// ---------------------------------------------------------------------------
// ĐƯỜNG NHIỀU CHUỖI
// ---------------------------------------------------------------------------
export interface ChuoiDuong {
  ten: string; mau: Mau; v: Array<number | null | undefined>; net?: boolean;
  /** không vẽ chấm từng điểm (chuỗi dày) */
  khongCham?: boolean;
}
/**
 * Đường nhiều chuỗi, trục trái có vạch. min / max mặc định theo dữ liệu (min 0). dai = chỉ số cột tô nền đỏ nhạt (cảnh báo).
 * cao nhỏ (≤ 160) dùng làm small multiples: bỏ nhãn cột giữa.
 */
export function DuongNhieu({ nhan, chuoi, f = soGon, fTruc, min = 0, max, cao = 280, dai = [], bam, moTa, ghiCuoi = true, dangDo }: {
  nhan: string[]; chuoi: ChuoiDuong[]; f?: (v: number) => string; fTruc?: (v: number) => string; min?: number; max?: number;
  cao?: number; dai?: number[]; bam?: (i: number) => void; moTa?: string; ghiCuoi?: boolean;
  /** chỉ số điểm CHƯA HẾT KỲ (tháng đang chạy): nối nét đứt, chấm rỗng; nhãn cuối ghi ở điểm đủ kỳ trước đó */
  dangDo?: number;
}) {
  const [ref, w] = useRong();
  const nho = cao <= 160, ft = fTruc ?? f;
  const tat = chuoi.flatMap(c => c.v.filter(huu));
  const vach = vachTruc(Math.min(min, ...tat), max ?? Math.max(...tat, min + 1), nho ? 2 : 4);
  const lo = vach[0], hi = vach[vach.length - 1];
  const L = Math.max(...vach.map(v => rongChu(ft(v), 12))) + 10, T = 14, B = 26;
  // không ghi số cuối: chừa nửa nhãn trục cuối để khỏi cắt mép phải (03/12/2026)
  const R = ghiCuoi ? 54 : Math.max(10, rongChu(nhan[nhan.length - 1] ?? '', 12) / 2 + 4);
  const n = Math.max(nhan.length, 1), o = (w - L - R) / Math.max(n - 1, 1);
  const x = (i: number) => (n === 1 ? L + (w - L - R) / 2 : L + o * i);
  const y = (v: number) => T + ((cao - T - B) * (hi - v)) / (hi - lo || 1);
  const buocNhan = nho ? Math.max(1, Math.ceil(n / 4)) : Math.max(1, Math.ceil((n * 46) / Math.max(w - L - R, 1)));
  return (
    <div ref={ref} className="w-full">
      <Khung w={w} h={cao} nhan={moTa}>
        {dai.map(i => <rect key={`d${i}`} x={x(i) - o / 2} y={T} width={Math.max(o, 8)} height={cao - T - B} fill="#FDECEC" />)}
        {vach.map(v => (
          <g key={v}>
            <line x1={L} x2={w - R} y1={y(v)} y2={y(v)} stroke={v === 0 ? '#94A3B8' : '#E2E8F0'} />
            <Chu x={L - 6} y={y(v) + 4} co={12} mau="#64748B" neo="end">{ft(v)}</Chu>
          </g>
        ))}
        {/* nhãn cuối luôn ghi; nhãn theo bước sát nhãn cuối (cách < 1 bước) thì bỏ để khỏi chồng chữ */}
        {nhan.map((t, i) => (i === n - 1 || (i % buocNhan === 0 && n - 1 - i >= buocNhan)) && (
          <Chu key={i} x={x(i)} y={cao - 7} co={12} mau="#475569" neo="middle">{t}</Chu>
        ))}
        {chuoi.map(c => {
          // ngắt đường ở chỗ thiếu số
          const doan: string[][] = [[]];
          const vDu = dangDo === undefined ? c.v : c.v.map((v, i) => (i >= dangDo ? null : v));
          vDu.forEach((v, i) => { if (huu(v)) doan[doan.length - 1].push(`${x(i)},${y(v)}`); else if (doan[doan.length - 1].length) doan.push([]); });
          const cuoi = cuoiCo(vDu), dd = dangDo !== undefined && huu(c.v[dangDo]) && cuoi >= 0 ? dangDo : -1;
          return (
            <g key={c.ten}>
              {doan.filter(d => d.length).map((d, j) => (
                <polyline key={j} points={d.join(' ')} fill="none" stroke={maMau(c.mau)} strokeWidth={2.25} strokeLinejoin="round"
                  {...(c.net ? { strokeDasharray: '6 4' } : {})} />
              ))}
              {dd >= 0 && <polyline points={`${x(cuoi)},${y(c.v[cuoi] as number)} ${x(dd)},${y(c.v[dd] as number)}`} fill="none" stroke={maMau(c.mau)} strokeWidth={2} strokeDasharray="4 4" />}
              {!c.khongCham && vDu.map((v, i) => huu(v) && <circle key={i} cx={x(i)} cy={y(v)} r={nho ? 2 : 3} fill={maMau(c.mau)} />)}
              {dd >= 0 && <circle cx={x(dd)} cy={y(c.v[dd] as number)} r={nho ? 2 : 3} fill="#fff" stroke={maMau(c.mau)} strokeWidth={1.5} />}
              {ghiCuoi && cuoi >= 0 && <Chu x={x(cuoi) + 6} y={y(c.v[cuoi] as number) + 4} co={12.5} dam={700} mau="#334155" vien>{f(c.v[cuoi] as number)}</Chu>}
            </g>
          );
        })}
        {nhan.map((t, i) => (
          <Vung key={`v${i}`} x={x(i) - o / 2} y={T} w={Math.max(o, 12)} h={cao - T - B}
            nhan={`${t}\n${chuoi.map(c => `${c.ten}: ${huu(c.v[i]) ? f(c.v[i] as number) : '—'}`).join('\n')}`} bam={bam ? () => bam(i) : undefined} />
        ))}
      </Khung>
    </div>
  );
}

// ---------------------------------------------------------------------------
// BẢNG NHIỆT
// ---------------------------------------------------------------------------
/** Màu ô theo t ∈ [0, 1] trên thang 2 đầu (thấp → cao); hàm thuần */
/** Mặc định thang 2 đầu đỏ (xấu) ↔ xám ↔ xanh dương (tốt) — không dùng đỏ–xanh lá (người mù màu đỏ–lục không phân biệt) */
export const mauThang = (t: number, thap = [208, 59, 59], cao = [42, 120, 214], giua = [240, 239, 236]): string => {
  const k = Math.max(0, Math.min(1, t));
  const a = k < 0.5 ? thap : giua, b = k < 0.5 ? giua : cao, u = k < 0.5 ? k * 2 : (k - 0.5) * 2;
  return `rgb(${a.map((c, j) => Math.round(c + (b[j] - c) * u)).join(',')})`;
};
/**
 * tong = hàng tổng (không tô màu, chữ đậm, có gạch dưới); chon = hàng đang chọn (tên đậm xanh); khongBam = tên hàng không bấm được;
 * bamO = ô của hàng tổng vẫn bấm được (mặc định ô hàng tổng không bấm); oChon = chỉ số cột của ô đang chọn (viền đậm)
 */
export interface HangNhiet {
  ten: string; v: Array<number | null | undefined>; phai?: ReactNode[]; xam?: boolean[]; tong?: boolean; chon?: boolean; khongBam?: boolean;
  bamO?: boolean; oChon?: number;
}
/**
 * Ma trận nhiệt (bảng HTML để đọc được bằng trình đọc màn hình, cuộn ngang khi hẹp). thang(v) => t ∈ [0, 1] (0 = xấu);
 * ô null hoặc xam[j] = ô xám (mẫu quá nhỏ). cotPhai = tiêu đề các cột số bên phải (phai của từng hàng).
 */
export function BangNhiet({ cot, hang, f = soGon, thang, cotPhai = [], bam, bamHang, chuGoc = 'Nhóm' }: {
  cot: string[]; hang: HangNhiet[]; f?: (v: number) => string; thang: (v: number) => number; cotPhai?: string[];
  bam?: (i: number, j: number) => void; bamHang?: (i: number) => void; chuGoc?: string;
}) {
  return (
    <div className="w-full overflow-x-auto custom-scrollbar">
      <table className="w-full border-separate border-spacing-[2px] text-[0.8125rem] tabular-nums">
        <thead>
          <tr className="text-xs text-slate-500">
            <th className="sticky left-0 z-10 bg-white px-1.5 text-left font-semibold">{chuGoc}</th>
            {cot.map(c => <th key={c} className="px-1 text-center font-semibold">{c}</th>)}
            {cotPhai.map(c => <th key={c} className="px-1.5 text-right font-semibold">{c}</th>)}
          </tr>
        </thead>
        <tbody>
          {hang.map((h, i) => (
            <tr key={h.ten} className={h.tong ? '[&>*]:border-b [&>*]:border-slate-300' : ''}>
              <th scope="row" {...bamDuoc(bamHang && !h.tong && !h.khongBam ? () => bamHang(i) : null)} {...meo(h.ten)}
                className={`sticky left-0 z-10 max-w-[13rem] truncate bg-white px-1.5 text-left ${h.tong ? 'font-bold text-slate-900' : h.chon ? 'font-bold text-blue-700' : 'font-medium text-slate-800'} ${bamHang && !h.tong && !h.khongBam ? 'cursor-pointer hover:text-blue-700' : ''}`}>
                {catChu(h.ten, 28)}
              </th>
              {cot.map((c, j) => {
                const v = h.v[j], xam = !huu(v) || h.xam?.[j];
                const nen = h.tong ? 'transparent' : xam ? '#F1F5F9' : mauThang(thang(v as number));
                const toi = !h.tong && !xam && (thang(v as number) < 0.18 || thang(v as number) > 0.85);
                const bamDc = !!bam && huu(v) && (!h.tong || !!h.bamO);
                return (
                  <td key={c} {...bamDuoc(bamDc ? () => bam(i, j) : null)} {...meo(`${h.ten} · ${c}: ${huu(v) ? f(v) : 'không có'}${h.xam?.[j] ? ' (mẫu nhỏ)' : ''}`)}
                    className={`h-8 min-w-[2.6rem] rounded px-1 text-center ${h.tong ? 'font-bold' : ''} ${bamDc ? 'cursor-pointer select-none hover:outline hover:outline-1 hover:outline-slate-500' : ''} ${h.oChon === j ? 'outline outline-2 -outline-offset-1 outline-slate-900' : ''}`}
                    style={{ background: nen, color: xam && !h.tong ? '#94A3B8' : toi ? '#fff' : '#0F172A' }}>
                    {huu(v) && !h.xam?.[j] ? f(v) : '·'}
                  </td>
                );
              })}
              {(h.phai ?? []).map((p, k) => <td key={`p${k}`} className="whitespace-nowrap px-1.5 text-right text-slate-800">{p}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// ---------------------------------------------------------------------------
// CHẤM PHÂN TÁN
// ---------------------------------------------------------------------------
export interface Cham { ten: string; x: number; y: number; r?: number; mau?: Mau; ghi?: boolean }
/** Chấm x × y; r = giá trị cho cỡ chấm (căn bậc hai, 4–22px); ghi = ghi tên cạnh chấm. Đường gióng tuỳ chọn ở xMoc / yMoc. */
export function ChamPhanTan<C extends Cham>({ diem, tx, ty, fx = soGon, fy = soGon, xMin, xMax, yMin = 0, yMax, xMoc, cao = 320, bam, moTa }: {
  diem: C[]; tx: string; ty: string; fx?: (v: number) => string; fy?: (v: number) => string;
  xMin?: number; xMax?: number; yMin?: number; yMax?: number; xMoc?: { v: number; ten: string } | null; cao?: number;
  bam?: (d: C) => void; moTa?: string;
}) {
  const [ref, w] = useRong();
  const xs = diem.map(d => d.x), ys = diem.map(d => d.y);
  const vx = vachTruc(xMin ?? Math.min(...xs, 0), xMax ?? Math.max(...xs, 1), 4), vy = vachTruc(yMin, yMax ?? Math.max(...ys, 1), 4);
  const L = Math.max(...vy.map(v => rongChu(fy(v), 12))) + 12, R = 16, T = 12, B = 40;
  const x0 = vx[0], x1 = vx[vx.length - 1], y0 = vy[0], y1 = vy[vy.length - 1];
  const X = (v: number) => L + ((w - L - R) * (v - x0)) / (x1 - x0 || 1);
  const Y = (v: number) => T + ((cao - T - B) * (y1 - v)) / (y1 - y0 || 1);
  const rMax = Math.max(...diem.map(d => d.r ?? 0), 1);
  const ban = (d: C) => (d.r === undefined ? 6 : 4 + 18 * Math.sqrt(Math.max(0, d.r) / rMax));
  return (
    <div ref={ref} className="w-full">
      <Khung w={w} h={cao} nhan={moTa}>
        {vy.map(v => <g key={`y${v}`}><line x1={L} x2={w - R} y1={Y(v)} y2={Y(v)} stroke="#E2E8F0" /><Chu x={L - 6} y={Y(v) + 4} co={12} mau="#64748B" neo="end">{fy(v)}</Chu></g>)}
        {vx.map(v => <Chu key={`x${v}`} x={X(v)} y={cao - 22} co={12} mau="#64748B" neo="middle">{fx(v)}</Chu>)}
        <Chu x={(L + w - R) / 2} y={cao - 4} co={12} dam={600} mau="#475569" neo="middle">{tx}</Chu>
        <Chu x={L} y={T - 2} co={12} dam={600} mau="#475569">{ty}</Chu>
        {xMoc && <><line x1={X(xMoc.v)} x2={X(xMoc.v)} y1={T} y2={cao - B} stroke="#334155" strokeDasharray="5 4" />
          <Chu x={X(xMoc.v) + 4} y={T + 12} co={12} dam={700} mau="#334155" vien>{xMoc.ten}</Chu></>}
        {[...diem].sort((a, b) => (b.r ?? 0) - (a.r ?? 0)).map(d => (
          <g key={d.ten}>
            <circle cx={X(d.x)} cy={Y(d.y)} r={ban(d)} fill={maMau(d.mau ?? 'xanh')} fillOpacity={0.55} stroke={maMau(d.mau ?? 'xanh')} />
            {d.ghi && <Chu x={X(d.x) + ban(d) + 3} y={Y(d.y) + 4} co={12} dam={600} vien>{catChu(d.ten, 22)}</Chu>}
            <Vung x={X(d.x) - Math.max(ban(d), 10)} y={Y(d.y) - Math.max(ban(d), 10)} w={Math.max(ban(d), 10) * 2} h={Math.max(ban(d), 10) * 2}
              nhan={`${d.ten}\n${tx}: ${fx(d.x)} · ${ty}: ${fy(d.y)}`} bam={bam ? () => bam(d) : undefined} />
          </g>
        ))}
      </Khung>
    </div>
  );
}

// ---------------------------------------------------------------------------
// PARETO
// ---------------------------------------------------------------------------
/** Điểm luỹ kế (% số mục, % giá trị) của dãy đã xếp giảm, tối đa `toiDa` điểm; hàm thuần */
export const diemPareto = (v: number[], toiDa = 120): Array<[number, number]> => {
  const s = [...v].filter(x => x > 0).sort((a, b) => b - a), tong = s.reduce((a, b) => a + b, 0), n = s.length;
  if (!n || !tong) return [];
  const ra: Array<[number, number]> = [[0, 0]];
  const buoc = Math.max(1, Math.floor(n / toiDa));
  let luy = 0;
  s.forEach((x, i) => { luy += x; if ((i + 1) % buoc === 0 || i === n - 1) ra.push([((i + 1) / n) * 100, (luy / tong) * 100]); });
  return ra;
};
/** % số mục đầu tiên chiếm `moc`% giá trị (vd 10% mã = 80% tiền); hàm thuần */
export const phanMucChiem = (v: number[], moc = 80): { soMuc: number; ptMuc: number } => {
  const s = [...v].filter(x => x > 0).sort((a, b) => b - a), tong = s.reduce((a, b) => a + b, 0);
  let luy = 0;
  for (let i = 0; i < s.length; i++) { luy += s[i]; if (luy >= (tong * moc) / 100) return { soMuc: i + 1, ptMuc: ((i + 1) / s.length) * 100 }; }
  return { soMuc: s.length, ptMuc: 100 };
};
/** Đường luỹ kế Pareto + vạch tại mốc (mặc định 80% giá trị) */
export function Pareto({ v, moc = 80, dvMuc = 'mã', cao = 240, moTa, nhanGiaTri = 'giá trị', xToiDa = 100 }: {
  v: number[]; moc?: number; dvMuc?: string; cao?: number; moTa?: string;
  /** chữ của giá trị ('tiền mua') */
  nhanGiaTri?: string;
  /** cắt trục ngang tới % số mục này (đường thường phẳng sau 20–30% đầu) */
  xToiDa?: number;
}) {
  const [ref, w] = useRong();
  const d = diemPareto(v), { soMuc, ptMuc } = phanMucChiem(v, moc);
  const L = 40, R = 12, T = 10, B = 28;
  const xm = Math.max(5, Math.min(100, xToiDa)), d2 = [...d.filter(([a]) => a <= xm), ...d.filter(([a]) => a > xm).slice(0, 1)];
  const X = (p: number) => L + ((w - L - R) * Math.min(p, xm)) / xm, Y = (p: number) => T + ((cao - T - B) * (100 - p)) / 100;
  return (
    <div ref={ref} className="w-full">
      <Khung w={w} h={cao} nhan={moTa}>
        {[0, 25, 50, 75, 100].map(p => <g key={p}><line x1={L} x2={w - R} y1={Y(p)} y2={Y(p)} stroke="#E2E8F0" /><Chu x={L - 6} y={Y(p) + 4} co={12} mau="#64748B" neo="end">{`${p}%`}</Chu></g>)}
        {vachTruc(0, xm, 4).filter(p => p <= xm).map(p => <Chu key={`x${p}`} x={X(p)} y={cao - 8} co={12} mau="#64748B" neo="middle">{`${p}%`}</Chu>)}
        <polygon points={`${X(0)},${Y(0)} ${d2.map(([a, b]) => `${X(a)},${Y(b)}`).join(' ')} ${X(xm)},${Y(0)}`} fill="#5B7DB1" fillOpacity={0.14} />
        <polyline points={d2.map(([a, b]) => `${X(a)},${Y(b)}`).join(' ')} fill="none" stroke="#2F6FDE" strokeWidth={2.25} />
        {d.length > 0 && <>
          <line x1={X(ptMuc)} x2={X(ptMuc)} y1={Y(moc)} y2={Y(0)} stroke="#334155" strokeDasharray="5 4" />
          <line x1={L} x2={X(ptMuc)} y1={Y(moc)} y2={Y(moc)} stroke="#334155" strokeDasharray="5 4" />
          <Chu x={X(ptMuc) + 6} y={Y(moc) + 16} co={13} dam={700} mau="#334155" vien>{`${soGon(soMuc)} ${dvMuc} (${pt(ptMuc)}) = ${moc}% ${nhanGiaTri}`}</Chu>
          <Vung x={L} y={T} w={w - L - R} h={cao - T - B} nhan={`${soGon(soMuc)} / ${soGon(v.filter(x => x > 0).length)} ${dvMuc} đầu (${pt(ptMuc)}) chiếm ${moc}% ${nhanGiaTri}`} />
        </>}
      </Khung>
    </div>
  );
}

// ---------------------------------------------------------------------------
// THÁC NƯỚC
// ---------------------------------------------------------------------------
export interface BuocThac { ten: string; v: number; tong?: boolean; t?: string }
/** Mốc (tong = true, cột đặc từ 0) và bước (+ xanh / − đỏ, nối từ mức trước); hàm thuần đi kèm: mucThac */
export const mucThac = (buoc: BuocThac[]): Array<{ a: number; b: number }> => {
  let muc = 0;
  return buoc.map(s => {
    if (s.tong) { muc = s.v; return { a: 0, b: s.v }; }
    const a = muc; muc += s.v;
    return { a, b: muc };
  });
};
export function ThacNuoc({ buoc, f = soGon, dv = '', cao = 300, bam, moTa, mauTang = '#D64545', mauGiam = '#2E9E5B', mauMoc = '#2a78d6' }: {
  buoc: BuocThac[]; f?: (v: number) => string; dv?: string; cao?: number; bam?: (i: number) => void; moTa?: string;
  /** Tồn: tăng = đỏ (thêm tiền nằm kho), giảm = xanh — đổi được */
  mauTang?: string; mauGiam?: string;
  /** màu cột mốc đầu / cuối kỳ (mặc định VIZ.mot) */
  mauMoc?: string;
}) {
  const [ref, rong] = useRong();
  const m = mucThac(buoc), n = buoc.length || 1;
  const w = Math.max(rong, n * 50), o = w / n, bw = Math.min(o * 0.62, 70), T = 28, B = 40;
  const lo = Math.min(0, ...m.map(x => Math.min(x.a, x.b))), hi = Math.max(1, ...m.map(x => Math.max(x.a, x.b)));
  // Mốc lớn hơn nhiều so với bước: cắt trục dưới để bước còn thấy (ghi rõ "trục bắt đầu từ …")
  const buocLon = Math.max(...buoc.filter(s => !s.tong).map(s => Math.abs(s.v)), 0);
  const cat = buoc.some(s => s.tong) && buocLon > 0 && buocLon * 6 < hi ? Math.max(lo, Math.min(...m.map(x => Math.min(x.a, x.b)).filter((_, i) => !buoc[i].tong), hi) - buocLon * 1.5) : lo;
  const Y = (v: number) => T + ((cao - T - B) * (hi - Math.max(v, cat))) / (hi - cat || 1);
  return (
    <div ref={ref} className={`w-full overflow-y-hidden custom-scrollbar ${w > rong + 1 ? 'overflow-x-auto' : 'overflow-x-hidden'}`}>
      <Khung w={w} h={cao} nhan={moTa}>
        <line x1={0} x2={w} y1={Y(Math.max(cat, 0))} y2={Y(Math.max(cat, 0))} stroke="#94A3B8" />
        {cat > lo && <Chu x={2} y={cao - B + 14} co={11.5} mau="#64748B">{`trục từ ${f(cat)}`}</Chu>}
        {buoc.map((s, i) => {
          const { a, b } = m[i], x = o * i + (o - bw) / 2, y1 = Y(Math.max(a, b)), y2 = Y(Math.min(a, b));
          const mau = s.tong ? mauMoc : s.v >= 0 ? mauTang : mauGiam;
          const chu = s.tong ? f(s.v) : `${s.v >= 0 ? '+' : '−'}${f(Math.abs(s.v))}`;
          return (
            <g key={i}>
              <rect x={x} y={y1} width={bw} height={Math.max(y2 - y1, 1)} rx={2} fill={mau} />
              {s.tong && cat > lo && <path d={`M${x - 2},${y2 - 9} l${bw / 4 + 1},-5 l${bw / 4},5 l${bw / 4},-5 l${bw / 4 + 1},5`} fill="none" stroke="#fff" strokeWidth={3} />}
              {i < n - 1 && <line x1={x + bw} x2={o * (i + 1) + (o - bw) / 2} y1={Y(b)} y2={Y(b)} stroke="#94A3B8" strokeDasharray="3 3" />}
              <Chu x={x + bw / 2} y={y1 - 7} co={13} dam={700} neo="middle" vien>{chu}</Chu>
              <Chu x={x + bw / 2} y={cao - 22} co={12} mau="#475569" neo="middle">{catChu(s.ten, Math.max(6, Math.floor(o / 7)))}</Chu>
              <Vung x={o * i + 2} y={T - 20} w={o - 4} h={cao - T} nhan={`${s.ten}: ${chu} ${dv}${s.t ? `\n${s.t}` : ''}`.trim()} bam={bam ? () => bam(i) : undefined} />
            </g>
          );
        })}
      </Khung>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Trục giá dùng chung cho biểu đồ giá
// ---------------------------------------------------------------------------
const VIZ_MOT = '#2a78d6'; // = VIZ.mot (khai.ts)
const VIZ_TOT = '#0ca30c'; // = VIZ.tot
/** Khoảng trục đứng cho giá: bám [thấp, cao] + đệm 25% khoảng (giá không đổi: ±2%) — hàm thuần */
export const khoangGia = (thap: number, cao: number): [number, number] => {
  const dem = cao > thap ? (cao - thap) * 0.25 : Math.max(thap * 0.02, 1e-6);
  return [Math.max(0, thap - dem), cao + dem];
};

// ---------------------------------------------------------------------------
// GIÁ THEO THÁNG (03/12/2026, thay biểu đồ chấm theo ngày trong hồ sơ mã): mỗi tháng 1 cột khoảng giá thấp → cao,
// chấm = giá bình quân các dòng trong tháng (nối thành đường), dưới trục ghi số dòng. Tháng không mua để trống.
// ---------------------------------------------------------------------------
export interface ThangGia { thang: string; n: number; lo: number; hi: number; bq: number }
/** Gom [ngày, giá] theo tháng 'YYYY-MM', đủ các tháng từ tháng đầu tới tháng cuối (tháng không mua n = 0) — hàm thuần */
export const gomGiaThang = (diem: Array<[string, number]>): ThangGia[] => {
  if (!diem.length) return [];
  const m = new Map<string, { n: number; lo: number; hi: number; t: number }>();
  for (const [d, v] of diem) {
    const k = d.slice(0, 7), c = m.get(k);
    if (c) { c.n++; c.lo = Math.min(c.lo, v); c.hi = Math.max(c.hi, v); c.t += v; } else m.set(k, { n: 1, lo: v, hi: v, t: v });
  }
  const ks = [...m.keys()].sort(), ra: ThangGia[] = [];
  let y = Number(ks[0].slice(0, 4)), mo = Number(ks[0].slice(5, 7));
  for (;;) {
    const k = `${y}-${String(mo).padStart(2, '0')}`, c = m.get(k);
    ra.push(c ? { thang: k, n: c.n, lo: c.lo, hi: c.hi, bq: c.t / c.n } : { thang: k, n: 0, lo: 0, hi: 0, bq: 0 });
    if (k >= ks[ks.length - 1]) return ra;
    if (++mo > 12) { mo = 1; y++; }
  }
};

export function GiaTheoThang({ diem, f, fMeo, cao = 280, moTa }: {
  /** [ngày 'YYYY-MM-DD', giá] */
  diem: Array<[string, number]>;
  /** ghi số (đã đổi đơn vị) */
  f: (v: number) => string;
  /** chú thích rê chuột 1 tháng */
  fMeo: (t: ThangGia) => string;
  cao?: number; moTa?: string;
}) {
  const [ref, w] = useRong();
  const ds = gomGiaThang(diem), co = ds.filter(t => t.n > 0);
  const thap = Math.min(...co.map(t => t.lo)), caoNhat = Math.max(...co.map(t => t.hi));
  const [a, b] = khoangGia(thap, caoNhat);
  const tat = vachTruc(a, b, 5), trong = tat.filter(g => g >= a - 1e-9 && g <= b + 1e-9);
  const du = trong.length >= 2, vach = du ? trong : tat, lo = du ? a : tat[0], hi = du ? b : tat[tat.length - 1];
  const L = Math.max(...vach.map(x => rongChu(f(x), 12))) + 12, R = 96, T = 12, B = 40;
  const o = (w - L - R) / Math.max(ds.length, 1), xg = (i: number) => L + o * (i + 0.5);
  const y = (g: number) => T + ((cao - T - B) * (hi - g)) / (hi - lo || 1);
  const yThap = y(thap), rc = Math.max(6, Math.min(18, o * 0.38));
  const vachVe = vach.filter(g => Math.abs(y(g) - yThap) >= 10);
  // đường bình quân nối các tháng có mua (tháng trống thì đứt)
  const duong = ds.map((t, i) => (t.n ? `${i && ds[i - 1].n ? 'L' : 'M'}${xg(i)},${y(t.bq)}` : '')).join('');
  const cuoi = co[co.length - 1], iCuoi = ds.indexOf(cuoi), yCuoi = y(cuoi.bq);
  const ghiCuoi = Math.abs(yCuoi - yThap) >= 14;
  const buoc = Math.max(1, Math.ceil(40 / Math.max(o, 1)));
  return (
    <div ref={ref} className="w-full">
      <Khung w={w} h={cao} nhan={moTa}>
        {vachVe.map(g => (
          <g key={g}>
            <line x1={L} x2={w - R} y1={y(g)} y2={y(g)} stroke="#E2E8F0" />
            <Chu x={L - 6} y={y(g) + 4} co={12} mau="#64748B" neo="end">{f(g)}</Chu>
          </g>
        ))}
        <line x1={L} x2={w - R} y1={cao - B} y2={cao - B} stroke="#94A3B8" />
        <line x1={L} x2={w - R} y1={yThap} y2={yThap} stroke={VIZ_TOT} strokeOpacity={0.7} strokeDasharray="6 4" />
        <Chu x={w - R + 6} y={yThap + 4} co={12} mau="#15803D">thấp nhất {f(thap)}</Chu>
        {ds.map((t, i) => t.n > 0 && (
          <rect key={`k${t.thang}`} x={xg(i) - rc / 2} y={y(t.hi) - 3} width={rc} height={Math.max(6, y(t.lo) - y(t.hi) + 6)} rx={3}
            fill={VIZ_MOT} fillOpacity={0.18} />
        ))}
        <path d={duong} fill="none" stroke={VIZ_MOT} strokeWidth={2} strokeLinejoin="round" />
        {ghiCuoi && <Chu x={w - R + 6} y={yCuoi + 4} co={12.5} dam={700} mau="#0F172A">tháng cuối {f(cuoi.bq)}</Chu>}
        {ds.map((t, i) => {
          const [nam, thg] = t.thang.split('-');
          return (
            <g key={t.thang} {...(t.n ? meo(fMeo(t)) : {})}>
              <rect x={L + o * i} y={T} width={o} height={cao - T - B} fill="transparent" />
              {t.n > 0 && <circle cx={xg(i)} cy={y(t.bq)} r={4.5} fill={Math.abs(t.bq - thap) < 1e-9 ? VIZ_TOT : VIZ_MOT} stroke="#fff" strokeWidth={1.5} />}
              {t.n > 0 && t.lo < t.bq - 1e-9 && Math.abs(t.lo - thap) < 1e-9 && <circle cx={xg(i)} cy={y(t.lo)} r={3} fill={VIZ_TOT} />}
              {(i % buoc === 0 || i === iCuoi) && <Chu x={xg(i)} y={cao - B + 15} co={12} mau="#475569" neo="middle">{`T${Number(thg)}/${nam.slice(2)}`}</Chu>}
              <Chu x={xg(i)} y={cao - B + 31} co={11} mau={t.n ? '#64748B' : '#CBD5E1'} neo="middle">{t.n ? `${t.n} dòng` : '—'}</Chu>
            </g>
          );
        })}
      </Khung>
    </div>
  );
}
