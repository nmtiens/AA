import React from 'react';

// Khung dùng chung của Hồ sơ công trình (thiết kế Figma 25/11/2026): dải số chính, khối trắng, nút lọc, bảng nhẹ.

export type Sac = 'thuong' | 'lam' | 'xanh' | 'vang' | 'do';
const NEN: Record<Sac, string> = { thuong: 'bg-white', lam: 'bg-blue-50', xanh: 'bg-emerald-50', vang: 'bg-amber-50', do: 'bg-red-50' };
const CHU: Record<Sac, string> = { thuong: 'text-slate-900', lam: 'text-blue-700', xanh: 'text-emerald-700', vang: 'text-amber-800', do: 'text-red-700' };
export const chuSac = (s: Sac) => CHU[s];

export interface OSo { nhan: string; so: React.ReactNode; phu?: React.ReactNode; sac?: Sac; bam?: () => void; tip?: string }
/** Dải số chính: các ô liền nhau, bấm được thì có gạch chân khi rê */
export const DaiSo = ({ ds }: { ds: OSo[] }) => (
  <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 md:grid-cols-3 xl:grid-flow-col xl:grid-cols-none xl:auto-cols-fr">
    {ds.map((o, i) => {
      const s = o.sac ?? 'thuong';
      const lop = `${NEN[s]} px-5 py-4 text-left ${ds.length % 2 && i === ds.length - 1 ? 'col-span-2 md:col-span-1' : ''}`;
      const nd = (<>
        <p className="text-sm font-medium text-slate-600">{o.nhan}</p>
        <p className={`text-2xl font-bold tabular-nums ${CHU[s]}`}>{o.so}</p>
        {o.phu != null && <p className="text-[0.8125rem] text-slate-500">{o.phu}</p>}
      </>);
      return o.bam
        ? <button key={o.nhan} type="button" onClick={o.bam} title={o.tip ?? 'Bấm để xem chi tiết'} className={`${lop} transition hover:brightness-[0.97]`}>{nd}</button>
        : <div key={o.nhan} title={o.tip} className={lop}>{nd}</div>;
    })}
  </div>
);

export const Khoi = ({ tieuDe, phu, children, className = '' }: { tieuDe?: React.ReactNode; phu?: React.ReactNode; children: React.ReactNode; className?: string }) => (
  <section className={`min-w-0 rounded-xl border border-slate-200 bg-white px-6 py-5 ${className}`}>
    {(tieuDe || phu) && (
      <div className="mb-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h3 className="text-lg font-bold text-slate-900">{tieuDe}</h3>
        {phu && <div className="text-sm font-medium text-slate-500">{phu}</div>}
      </div>
    )}
    {children}
  </section>
);

export const NutLoc = ({ chon, onClick, children }: { chon: boolean; onClick: () => void; children: React.ReactNode }) => (
  <button type="button" onClick={onClick} aria-pressed={chon}
    className={`rounded-full border px-3.5 py-1.5 text-sm ${chon ? 'border-slate-900 bg-slate-900 font-semibold text-white' : 'border-slate-300 bg-white font-medium text-slate-700 hover:border-slate-500'}`}>{children}</button>
);

export interface CotNhe<T> { ten: string; phai?: boolean; dam?: boolean; rong?: string; o: (r: T) => React.ReactNode }
/** Bảng nhẹ: chỉ kẻ ngang, không nền màu */
export function BangNhe<T>({ cot, ds, khoa, onDong, toiThieu = '', chiTiet }: {
  cot: CotNhe<T>[]; ds: T[]; khoa: (r: T, i: number) => string; onDong?: (r: T) => void; /** lớp min-w của bảng */ toiThieu?: string;
  /** dòng mở rộng ngay dưới dòng r (null = không mở) */ chiTiet?: (r: T, i: number) => React.ReactNode;
}) {
  return (
    <div className="overflow-x-auto custom-scrollbar">
      <table className={`w-full border-collapse text-[0.9375rem] ${toiThieu}`}>
        <thead><tr className="border-b border-slate-300 text-sm text-slate-500">
          {cot.map((c, i) => <th key={i} className={`whitespace-nowrap py-2 font-medium ${i ? 'pl-4' : ''} ${c.phai ? 'text-right' : 'text-left'} ${c.rong ?? ''}`}>{c.ten}</th>)}
        </tr></thead>
        <tbody>{ds.map((r, i) => {
          const ct = chiTiet?.(r, i);
          return (
            <React.Fragment key={khoa(r, i)}>
              <tr onClick={onDong ? () => onDong(r) : undefined} className={`border-b border-slate-100 align-middle last:border-0 ${onDong ? 'cursor-pointer hover:bg-slate-50' : ''}`}>
                {cot.map((c, j) => <td key={j} className={`py-2.5 ${j ? 'pl-4' : ''} ${c.phai ? 'whitespace-nowrap text-right tabular-nums' : ''} ${c.dam ? 'font-semibold text-slate-900' : 'text-slate-700'}`}>{c.o(r)}</td>)}
              </tr>
              {ct && <tr className="border-b border-slate-100 bg-slate-50"><td colSpan={cot.length} className="px-4 py-3">{ct}</td></tr>}
            </React.Fragment>
          );
        })}</tbody>
      </table>
    </div>
  );
}

export const Trong = ({ children }: { children: React.ReactNode }) => <p className="py-2 text-[0.9375rem] text-slate-500">{children}</p>;
/** Khung vàng: chỗ còn thiếu + việc cần làm */
export const ConThieu = ({ tieuDe, children }: { tieuDe: string; children?: React.ReactNode }) => (
  <div className="rounded-lg bg-amber-50 px-4 py-3">
    <p className="font-semibold text-amber-900">{tieuDe}</p>
    {children && <p className="mt-0.5 text-sm text-slate-700">{children}</p>}
  </div>
);
export const XemThem = ({ onClick, children }: { onClick: () => void; children: React.ReactNode }) => (
  <button type="button" onClick={onClick} className="mr-5 mt-2 text-sm font-semibold text-blue-700 hover:underline">{children}</button>
);
