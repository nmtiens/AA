import React, { useEffect, useId, useRef, type ReactNode } from 'react';
import { X } from 'lucide-react';
import { ModalShell } from '../../shared/ModalShell';
import { cuaSoKhung, cuaSoNen } from '../../shared/bangBaoCao';
import { CHAM } from './khai';

/** Các cửa sổ đang mở (trên cùng ở cuối): Esc chỉ đóng cái trên cùng; còn cái nào mở thì khoá cuộn nền */
const chong: Array<{ dong: () => void }> = [];
let cuonCu = '';
const ngheEsc = (e: KeyboardEvent) => {
  if (e.key !== 'Escape' || !chong.length) return;
  e.stopPropagation();
  chong[chong.length - 1].dong();
};

export interface CuaSoProps {
  tieuDe: ReactNode;
  phu?: ReactNode;
  onDong: () => void;
  children: ReactNode;
  /** true = gần kín màn hình (danh sách dài); mặc định vừa nội dung, tối đa 1100px */
  lon?: boolean;
}
/** Cửa sổ nổi: đóng bằng Esc, nút Đóng hoặc bấm nền. Chỉ vẽ khi mở: {mo && <CuaSo …/>} */
export const CuaSo: React.FC<CuaSoProps> = ({ tieuDe, phu, onDong, children, lon = false }) => {
  const id = useId();
  const dong = useRef(onDong);
  useEffect(() => { dong.current = onDong; });
  useEffect(() => {
    const o = { dong: () => dong.current() };
    if (!chong.length) {
      cuonCu = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      document.addEventListener('keydown', ngheEsc);
    }
    chong.push(o);
    return () => {
      chong.splice(chong.indexOf(o), 1);
      if (!chong.length) {
        document.body.style.overflow = cuonCu;
        document.removeEventListener('keydown', ngheEsc);
      }
    };
  }, []);
  return (
    <ModalShell open onClose={onDong} labelledBy={id} closeOnBackdrop overlayClassName={cuaSoNen}
      panelClassName={lon ? cuaSoKhung : 'flex max-h-[92dvh] w-[min(1100px,96vw)] flex-col gap-3 rounded-xl bg-white p-4 shadow-xl sm:p-5'}>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <h2 id={id} className="break-words text-lg font-bold leading-snug text-slate-900">{tieuDe}</h2>
          {phu && <div className="mt-0.5 text-[0.8125rem] text-slate-500">{phu}</div>}
        </div>
        <button type="button" data-autofocus onClick={onDong} className={`inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 ${CHAM}`}>
          Đóng <X size={15} aria-hidden />
        </button>
      </div>
      <div className="min-h-0 flex-1 overflow-auto overscroll-contain custom-scrollbar">{children}</div>
    </ModalShell>
  );
};
