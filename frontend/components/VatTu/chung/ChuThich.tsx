import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

/** Đặt hộp cạnh điểm neo, không tràn màn hình */
const datCho = (h: HTMLElement, x: number, y: number, yTren = y) => {
  const r = h.getBoundingClientRect();
  h.style.left = `${Math.max(8, Math.min(x, window.innerWidth - r.width - 8))}px`;
  h.style.top = `${y + r.height > window.innerHeight - 8 ? Math.max(8, yTren - r.height) : y}px`;
};
const HOP = 'fixed left-0 top-0 z-[10050] max-w-[min(340px,calc(100vw-16px))] whitespace-pre-line rounded-lg bg-slate-900 px-2.5 py-1.5 text-left text-[0.8125rem] font-normal leading-snug text-white shadow-lg';

/** ⓘ giải thích: rê chuột, bấm hoặc chạm đều mở; chạm ra ngoài / cuộn / Esc thì đóng */
export const ChuThich: React.FC<{ chu: string }> = ({ chu }) => {
  const [re, datRe] = useState(false);
  const [ghim, datGhim] = useState(false);
  const nut = useRef<HTMLButtonElement>(null);
  const hop = useRef<HTMLDivElement>(null);
  const id = useId();
  const hien = re || ghim;
  useLayoutEffect(() => {
    if (!hien || !nut.current || !hop.current) return;
    const r = nut.current.getBoundingClientRect();
    datCho(hop.current, r.left - 12, r.bottom + 6, r.top - 6);
  }, [hien, chu]);
  useEffect(() => {
    if (!hien) return;
    const dong = () => { datRe(false); datGhim(false); };
    const ngoai = (e: Event) => { const t = e.target as Node; if (!nut.current?.contains(t) && !hop.current?.contains(t)) dong(); };
    // Bắt ở pha capture của window: Esc đóng chú thích trước, không đóng luôn cửa sổ bên dưới
    const phim = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); dong(); } };
    window.addEventListener('pointerdown', ngoai, true);
    window.addEventListener('scroll', ngoai, true);
    window.addEventListener('keydown', phim, true);
    return () => {
      window.removeEventListener('pointerdown', ngoai, true);
      window.removeEventListener('scroll', ngoai, true);
      window.removeEventListener('keydown', phim, true);
    };
  }, [hien]);
  return (
    <>
      <button ref={nut} type="button" aria-label="Giải thích" aria-expanded={hien} aria-describedby={hien ? id : undefined}
        className="-my-1 inline-flex h-6 w-6 shrink-0 cursor-help items-center justify-center rounded-full align-middle text-[0.9375rem] text-slate-500 hover:text-slate-900 mtb:h-9 mtb:w-9"
        onClick={() => datGhim(g => !g)}
        onPointerEnter={e => { if (e.pointerType === 'mouse') datRe(true); }} onPointerLeave={() => datRe(false)}
        onBlur={() => datGhim(false)}>ⓘ</button>
      {hien && createPortal(<div ref={hop} id={id} role="tooltip" className={HOP}>{chu}</div>, document.body)}
    </>
  );
};

/** Chú thích khi rê / chạm / focus phần tử có data-meo (gắn bằng meo('…')). KhungVatTu đặt sẵn 1 cái cho cả trang. */
export const MeoChuot: React.FC = () => {
  const hop = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const tim = (t: EventTarget | null) => (t instanceof Element ? t.closest('[data-meo]') : null);
    const an = () => { if (hop.current) hop.current.hidden = true; };
    let hen = 0;
    const hien = (el: Element, x: number, y: number) => {
      const h = hop.current;
      if (!h) return;
      h.textContent = el.getAttribute('data-meo');
      h.hidden = false;
      datCho(h, x + 14, y + 14, y - 10);
    };
    const re = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      const el = tim(e.target);
      if (el) hien(el, e.clientX, e.clientY); else an();
    };
    const cham = (e: PointerEvent) => {
      if (e.pointerType === 'mouse') return;
      window.clearTimeout(hen);
      const el = tim(e.target);
      if (!el) { an(); return; }
      hien(el, e.clientX, e.clientY);
      hen = window.setTimeout(an, 2500);
    };
    const vao = (e: FocusEvent) => {
      const el = tim(e.target);
      if (!el || !el.matches(':focus-visible')) return;
      const r = el.getBoundingClientRect();
      hien(el, r.left, r.bottom - 8);
    };
    document.addEventListener('pointermove', re);
    document.addEventListener('pointerdown', cham);
    document.addEventListener('focusin', vao);
    document.addEventListener('focusout', an);
    document.addEventListener('scroll', an, true);
    return () => {
      window.clearTimeout(hen);
      document.removeEventListener('pointermove', re);
      document.removeEventListener('pointerdown', cham);
      document.removeEventListener('focusin', vao);
      document.removeEventListener('focusout', an);
      document.removeEventListener('scroll', an, true);
    };
  }, []);
  return createPortal(<div ref={hop} hidden aria-hidden className={`${HOP} pointer-events-none`} />, document.body);
};
