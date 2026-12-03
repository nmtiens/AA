import React, { type ReactNode } from 'react';
import { RefreshCw } from 'lucide-react';
import { bamDuoc, BAC, CHAM, CHAM_O, CHIP, CHIP_LOC, DS_BAC, LOP_RONG, MAU, maMau, meo, NUT_CHU, THE, type Bac, type Mau, type Rong } from './khai';
import { batBac } from './locVatTu';
import { ChuThich } from './ChuThich';

/** Thẻ số (kpi của bản mẫu). so / phu / xh là nội dung tự do; chuThich hiện sau phu */
export const TheSo: React.FC<{
  nhan: string; so: ReactNode; phu?: ReactNode; chuThich?: string; xh?: ReactNode; mau?: Mau; mauXh?: Mau; bam?: (() => void) | null;
}> = ({ nhan, so, phu, chuThich, xh, mau = 'xam', mauXh, bam }) => (
  <div {...bamDuoc(bam)} className={`${LOP_RONG.c3} ${THE} self-stretch ${bam ? 'cursor-pointer hover:border-slate-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-slate-900' : ''}`}>
    <div className="flex items-center gap-[7px] text-xs font-semibold text-slate-500">
      <i aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ background: maMau(mau) }} />{nhan}
    </div>
    <div className="text-[1.6875rem] font-bold leading-tight tabular-nums text-slate-900">{so}</div>
    <div className="text-[0.8125rem] text-slate-600">{phu}{chuThich && <> <ChuThich chu={chuThich} /></>}</div>
    {xh && <div className="mt-0.5 text-xs font-semibold" style={{ color: maMau(mauXh ?? mau) }}>{xh}</div>}
  </div>
);

/** Khối có tiêu đề kết luận + dòng nguồn + ⓘ + chú giải (the của bản mẫu) */
export const KhungBieuDo: React.FC<{
  rong?: Rong; tieuDe: ReactNode; nguon?: ReactNode; chuThich?: string; chuGiai?: ReactNode; children?: ReactNode; className?: string;
}> = ({ rong = 'c6', tieuDe, nguon, chuThich, chuGiai, children, className = '' }) => (
  <section className={`${LOP_RONG[rong]} ${THE} ${className}`}>
    <h2 className="text-lg font-bold leading-[1.3] text-slate-900">{tieuDe}</h2>
    <div className="mb-2 mt-0.5 text-xs text-slate-500">{nguon}{chuThich && <> <ChuThich chu={chuThich} /></>}</div>
    {chuGiai}
    <div className="min-w-0">{children}</div>
  </section>
);

/** Chú giải màu: muc = [màu, chữ][]; them = phần tử thêm cuối dòng */
export const ChuGiai: React.FC<{ muc: Array<[Mau, string]>; them?: ReactNode }> = ({ muc, them }) => (
  <div className="my-1.5 flex flex-wrap gap-x-3.5 gap-y-1 text-sm text-slate-600">
    {muc.map(([m, t]) => <span key={t} className="inline-flex items-center gap-1.5"><i aria-hidden className="h-3.5 w-3.5 rounded-[3px]" style={{ background: maMau(m) }} />{t}</span>)}
    {them}
  </div>
);
/** Chú giải cột nét đứt (tháng chưa hết) */
export const GiaiNetDut: React.FC<{ chu: string }> = ({ chu }) => (
  <span className="inline-flex items-center gap-1.5"><i aria-hidden className="box-border h-3.5 w-3.5 rounded-[3px] border-[1.5px] border-dashed border-slate-700 bg-[#2a78d666]" />{chu}</span>
);

export interface MucChuY { muc: 'do' | 'cam' | 'tim'; vd: ReactNode; vi?: ReactNode; nut?: string; bam?: () => void }
const MAU_CY: Record<MucChuY['muc'], [string, string]> = { do: [MAU.tre, MAU.tre], cam: [MAU.nhuCau, '#B85F16'], tim: [MAU.nhuCau, '#B85F16'] };
/** Cần chú ý: tối đa 3 thẻ (thẻ thứ 4 trở đi bị bỏ) */
export const CanChuY: React.FC<{ ds: MucChuY[]; rong?: Rong; trong?: string }> = ({ ds, rong = 'c4', trong = 'Không có mục nào theo bộ lọc' }) => (
  <section className={`${LOP_RONG[rong]} ${THE}`}>
    <h2 className="text-lg font-bold text-slate-900">Cần chú ý</h2>
    {!ds.length && <p className="mt-2 text-sm text-slate-500">{trong}</p>}
    {ds.slice(0, 3).map((x, i) => (
      <div key={i} className="mt-2.5 rounded-lg border border-l-4 border-slate-200 px-3 py-2" style={{ borderLeftColor: MAU_CY[x.muc][0] }}>
        <b className="block text-sm text-slate-900">{x.vd}</b>
        {x.vi && <small className="block text-xs text-slate-500">{x.vi}</small>}
        {x.nut && x.bam && <button type="button" onClick={x.bam} className={`pt-0.5 text-left text-xs font-semibold hover:underline mtb:text-[0.8125rem] ${CHAM}`} style={{ color: MAU_CY[x.muc][1] }}>{x.nut} →</button>}
      </div>
    ))}
  </section>
);

/** Dải sức khoẻ dữ liệu (mục không có bam chỉ là chữ) */
/** Mục không có bam là chữ thường (không trông như nút); meo = câu giải thích khi rê chuột (thay cho cửa sổ chỉ chứa chữ) */
export const SucKhoe: React.FC<{ ds: Array<{ ten: string; bam?: () => void; meo?: string }> }> = ({ ds }) => {
  const lop = 'rounded-full border border-[#D8CCF2] bg-[#F6F2FF] px-3 py-1 text-left text-xs font-semibold text-[#5B3FA8]';
  return (
    <section className={`${LOP_RONG.c12} ${THE}`}>
      <div className="flex flex-wrap items-center gap-2 text-sm"><b>Sức khoẻ dữ liệu:</b>
        {ds.map(x => x.bam
          ? <button key={x.ten} type="button" onClick={x.bam} className={`${lop} ${CHAM} hover:border-[#5B3FA8]`}>{x.ten}</button>
          : <span key={x.ten} className={lop} {...meo(x.meo)}>{x.ten}{x.meo ? ' ⓘ' : ''}</span>)}
      </div>
    </section>
  );
};

export const Chip: React.FC<{ onClick: () => void; chon?: boolean; title?: string; children: ReactNode }> = ({ onClick, chon, title, children }) => (
  <button type="button" onClick={onClick} aria-pressed={chon} {...meo(title)} className={chon ? CHIP_LOC : CHIP}>{children}</button>
);
/** Nút chữ trong ô bảng: có đích thì bấm được, không có (vd không có quyền sang view đó) thì chỉ là chữ */
export const NutChu: React.FC<{ onClick?: (() => void) | null; children: ReactNode }> = ({ onClick, children }) =>
  onClick ? <button type="button" onClick={onClick} className={`${NUT_CHU} ${CHAM_O}`}>{children}</button> : <>{children}</>;
/** Dãy nút chọn 1 (tab của bản mẫu) */
export function NutTab<K extends string>({ ds, chon, onChon }: { ds: Array<[K, string]>; chon: K; onChon: (k: K) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {ds.map(([k, t]) => (
        <button key={k} type="button" aria-pressed={k === chon} onClick={() => onChon(k)}
          className={`rounded-lg border px-3.5 py-1.5 text-sm font-semibold ${CHAM} ${k === chon ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-white text-slate-700 hover:border-slate-400'}`}>{t}</button>
      ))}
    </div>
  );
}
/** Chip lọc bậc B1–B6 (vùng lọc riêng); chon = chuỗi 'B1' hoặc 'B1,B2'. Chọn nhiều (28/11/2026): mỗi chip bật / tắt bậc của nó */
export const LocBac: React.FC<{ chon?: string; onChon: (b: string | null) => void }> = ({ chon, onChon }) => {
  const c = chon ? chon.split(',') : [];
  return (
    <>
      <span className="text-xs text-slate-500">Bậc:</span>
      {DS_BAC.map(b => (
        <button key={b} type="button" aria-pressed={c.includes(b)} aria-label={`${b} ${BAC[b]}`} {...meo(`${BAC[b]}\nBấm để ${c.includes(b) ? 'bỏ' : 'thêm'} bậc này (chọn được nhiều bậc)`)} onClick={() => onChon(batBac(chon, b))}
          className={`${CHIP} ${c.includes(b) ? 'ring-2 ring-slate-900' : ''}`}><i aria-hidden className="h-2 w-2 rounded-full" style={{ background: MAU[b] }} />{b}</button>
      ))}
    </>
  );
};
export const NhanBac: React.FC<{ bac: string | null | undefined }> = ({ bac }) => {
  if (!bac || !(bac in BAC)) return <>—</>;
  const b = bac as Bac;
  return <span {...meo(BAC[b])} className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-bold ${/B[345]/.test(b) ? 'text-slate-900' : 'text-white'}`} style={{ background: MAU[b] }}>{b}</span>;
};
/** Thanh nhỏ trong ô bảng */
export const ThanhO: React.FC<{ v: number; max: number; mau?: Mau }> = ({ v, max, mau = 'xam' }) => (
  <span aria-hidden className="ml-1.5 inline-block h-2 rounded-sm align-middle" style={{ width: max > 0 && v > 0 ? Math.max(2, Math.min(60, (v / max) * 60)) : 0, background: maMau(mau) }} />
);
/** Đường tia nhỏ trong thẻ số */
export const Tia: React.FC<{ ds: number[]; mau?: string }> = ({ ds, mau = '#64748B' }) => {
  if (ds.length < 2) return null;
  const lo = Math.min(...ds), x = Math.max(...ds) - lo || 1;
  return (
    <svg aria-hidden viewBox="0 0 90 22" className="mr-1.5 inline-block h-[22px] w-[90px] align-middle">
      <polyline fill="none" stroke={mau} strokeWidth="1.8" points={ds.map((v, i) => `${(i * 90) / (ds.length - 1)},${20 - ((v - lo) / x) * 18}`).join(' ')} />
    </svg>
  );
};
export const DangTai: React.FC<{ chu?: string }> = ({ chu = 'Đang tải số liệu…' }) => (
  <div role="status" className="col-span-12 flex items-center justify-center gap-2 py-16 text-sm text-slate-500"><RefreshCw size={16} className="animate-spin" aria-hidden />{chu}</div>
);
export const LoiTai: React.FC<{ chu: string; onThuLai?: () => void }> = ({ chu, onThuLai }) => (
  <div role="alert" className="col-span-12 rounded-xl border border-red-200 bg-red-50 px-4 py-6 text-center text-sm text-red-800">
    <p>{chu}</p>
    {onThuLai && <button type="button" onClick={onThuLai} className="mt-3 rounded-lg border border-red-300 bg-white px-4 py-1.5 font-semibold hover:bg-red-100">Thử lại</button>}
  </div>
);
