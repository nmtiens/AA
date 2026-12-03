import React, { useState, type ReactNode } from 'react';
import * as bang from '../../shared/bangBaoCao';
import { bamDuoc, CHAM, LOP_RONG, THE, type Rong } from './khai';
import { ChuThich } from './ChuThich';

export interface CotVt<R> {
  ten: ReactNode;
  f: (r: R, i: number) => ReactNode;
  /** Cột số: không xuống dòng, căn như bangBaoCao */
  so?: boolean;
  /** Ô dòng TỔNG (cột đầu luôn là 'TỔNG') */
  tong?: ReactNode;
  /** Lớp thêm cho ô (vd 'max-w-[280px]') */
  lop?: string;
}
export interface BangVtProps<R> {
  cot: CotVt<R>[];
  dong: R[];
  khoa: (r: R, i: number) => string | number;
  bam?: (r: R) => void;
  /** Dòng nào bấm được (mặc định: mọi dòng khi có bam) — dòng gộp / không có gì để mở thì không trông như nút */
  coBam?: (r: R) => boolean;
  tong?: boolean;
  trong?: string;
  /** Vẽ từng đợt ngần này dòng, bấm "Xem thêm" để vẽ tiếp */
  dot?: number;
  /** Lớp chiều cao tối đa của khung cuộn */
  cao?: string;
}
/** Bảng trần (dùng trong cửa sổ): cuộn ngang trong khung, tiêu đề dính trên, TỔNG dính đáy */
export function BangTran<R>({ cot, dong, khoa, bam, coBam, tong, trong = 'Không có dòng nào theo bộ lọc.', dot = 200, cao = 'max-h-[560px]' }: BangVtProps<R>) {
  const [n, datN] = useState(dot);
  const hien = dong.slice(0, n);
  return (
    <div className={`${bang.khung} ${cao}`}>
      <table className={bang.table}>
        <thead className={bang.thead}><tr>{cot.map((c, i) => <th key={i} scope="col" className={`${bang.thC} whitespace-nowrap`}>{c.ten}</th>)}</tr></thead>
        <tbody>
          {hien.map((r, i) => { const duoc = !!bam && (!coBam || coBam(r)); return (
            <tr key={khoa(r, i)} {...(duoc && bam ? bamDuoc(() => bam(r), null) : {})}
              className={`hover:bg-slate-50 ${duoc ? 'cursor-pointer focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-slate-900' : ''}`}>
              {cot.map((c, j) => <td key={j} className={`${c.so ? bang.tdSo : bang.tdB} ${!c.so && j === 0 ? 'whitespace-nowrap' : ''} ${c.lop ?? ''}`}>{c.f(r, i)}</td>)}
            </tr>
          ); })}
          {!dong.length && <tr><td colSpan={cot.length} className={`${bang.tdB} py-6 text-center text-slate-500`}>{trong}</td></tr>}
          {dong.length > n && (
            <tr><td colSpan={cot.length} className={`${bang.tdB} text-center`}>
              <button type="button" onClick={() => datN(x => x + dot)} className={`rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-sm font-semibold hover:bg-slate-50 ${CHAM}`}>
                Xem thêm ({(dong.length - n).toLocaleString('en-US')} dòng)
              </button>
            </td></tr>
          )}
        </tbody>
        {tong && dong.length > 0 && (
          <tfoot className={bang.tfoot}><tr>{cot.map((c, i) => <td key={i} className={c.so ? bang.tdSo : bang.tdB}>{i ? c.tong : 'TỔNG'}</td>)}</tr></tfoot>
        )}
      </table>
    </div>
  );
}

/** Bảng có khung tiêu đề (bang của bản mẫu); dau = phần trên bảng (tab, nút), cuoi = dưới bảng (phân trang).
 *  datLai: đổi giá trị => bảng về đợt đầu ("Xem thêm") mà KHÔNG dựng lại phần dau — ô chọn nhiều đặt trong dau không bị đóng
 *  sau mỗi lần tick (đặt key cho cả BangVatTu thì có). */
export function BangVatTu<R>({ rong = 'c12', tieuDe, nguon, chuThich, dau, cuoi, datLai, ...b }: BangVtProps<R> & {
  rong?: Rong; tieuDe: ReactNode; nguon?: ReactNode; chuThich?: string; dau?: ReactNode; cuoi?: ReactNode; datLai?: string;
}) {
  return (
    <section className={`${LOP_RONG[rong]} ${THE}`}>
      <h2 className="text-lg font-bold leading-[1.3] text-slate-900">{tieuDe}</h2>
      <div className="mb-2 mt-0.5 text-xs text-slate-500">{nguon}{chuThich && <> <ChuThich chu={chuThich} /></>}</div>
      {dau && <div className="mb-2">{dau}</div>}
      <BangTran key={datLai} {...b} />
      {cuoi && <div className="mt-2">{cuoi}</div>}
    </section>
  );
}
