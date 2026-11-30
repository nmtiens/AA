import React, { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Search, X } from 'lucide-react';
import {
  batTat, boChonDangHien, chonHetDangHien, chuanLuaChon, cuaSoAo, locTheoTu, tomTatChon, type LuaChonVao,
} from './danhSachLoc';

// ============================================================================
// BỘ LỌC CHỌN NHIỀU DÙNG CHUNG CẢ WEB — xem LOC_NHIEU.md cùng thư mục.
// Ô bấm mở danh sách có ô tìm (không dấu), tick nhiều, Chọn tất cả / Bỏ chọn, "Tất cả" khi chưa chọn,
// "A, B" hoặc "3 đã chọn"; Esc / bấm ngoài để đóng; phím ↑ ↓ Enter; màn chạm dòng cao 44px;
// danh sách dài chỉ vẽ phần đang thấy (hàng nghìn mục vẫn mượt).
// DashboardFilter (Dashboard/components/shared) là lớp bọc của thành phần này — giữ nguyên props cũ.
// ============================================================================

export interface LocNhieuProps {
  /** Nhãn nhỏ (kiểu 'khung' hiện trên dòng giá trị; kiểu 'gon' dùng làm aria-label) */
  label?: string;
  options: readonly LuaChonVao[];
  selectedValues: readonly string[];
  onChange: (values: string[]) => void;
  /** Chỉ chọn 1 (bấm là đóng) — cho nơi cần cùng giao diện nhưng giá trị loại trừ nhau */
  singleSelect?: boolean;
  /** Chữ khi chưa chọn gì (mặc định "Tất cả") */
  emptyLabel?: string;
  /** Gọi thay cho onChange([]) khi bấm "Bỏ chọn" lúc không tìm (nơi cần dọn thêm state khác) */
  onClearAll?: () => void;
  /** Hộp chọn bám mép phải nút (khi nút nằm sát mép phải màn hình) */
  canhPhai?: boolean;
  /** 'khung' (mặc định, nhãn + giá trị 2 dòng như DashboardFilter) | 'gon' (1 dòng có icon như SearchableSelect) */
  kieu?: 'khung' | 'gon';
  icon?: React.ReactNode;
  className?: string;
  /** Bề rộng tối đa nút (tailwind, vd 'max-w-[220px]'), chỉ áp kiểu 'gon' */
  widthClass?: string;
  /** Hiện tối đa bấy nhiêu tên trên nút, quá thì "n đã chọn" (mặc định 2) */
  toiDaTen?: number;
  placeholder?: string;
  disabled?: boolean;
}

const LA_CHAM = typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  && (window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0);
const CAO_DONG = LA_CHAM ? 44 : 34;
const CAO_DS_TOI_DA = 300;

export function LocNhieu({
  label,
  options,
  selectedValues,
  onChange,
  singleSelect = false,
  emptyLabel = 'Tất cả',
  onClearAll,
  canhPhai,
  kieu = 'khung',
  icon,
  className = '',
  widthClass = 'max-w-[220px]',
  toiDaTen = 2,
  placeholder = 'Tìm kiếm...',
  disabled,
}: LocNhieuProps) {
  const [mo, setMo] = useState(false);
  const [tu, setTu] = useState('');
  const [dangChi, setDangChi] = useState(0); // dòng đang trỏ bằng phím
  const [cuon, setCuon] = useState(0);
  const gocRef = useRef<HTMLDivElement>(null);
  const nutRef = useRef<HTMLButtonElement>(null);
  const timRef = useRef<HTMLInputElement>(null);
  const dsRef = useRef<HTMLDivElement>(null);
  const id = useId();

  const ds = useMemo(() => chuanLuaChon(options), [options]);
  const nhanTheoMa = useMemo(() => new Map(ds.map(o => [o.value, o.label])), [ds]);
  const daChon = useMemo(() => new Set(selectedValues), [selectedValues]);
  const dangHien = useMemo(() => locTheoTu(ds, tu), [ds, tu]);
  const dangTim = tu.trim() !== '';

  const dong = useCallback((veNut = false) => {
    setMo(false);
    setTu('');
    if (veNut) nutRef.current?.focus();
  }, []);

  // Bấm / chạm ngoài => đóng
  useEffect(() => {
    if (!mo) return;
    const ngoai = (e: PointerEvent) => {
      if (gocRef.current && !gocRef.current.contains(e.target as Node)) dong();
    };
    document.addEventListener('pointerdown', ngoai);
    return () => document.removeEventListener('pointerdown', ngoai);
  }, [mo, dong]);

  // Esc chỉ đóng hộp chọn, không đóng luôn cửa sổ (ModalShell nghe keydown ở document) => chặn ngay tại gốc
  useEffect(() => {
    const goc = gocRef.current;
    if (!mo || !goc) return;
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      dong(true);
    };
    goc.addEventListener('keydown', esc);
    return () => goc.removeEventListener('keydown', esc);
  }, [mo, dong]);

  // Mở: về đầu danh sách, đặt con trỏ; màn chạm không tự mở bàn phím ảo
  useEffect(() => {
    if (!mo) return;
    setDangChi(0);
    setCuon(0);
    if (dsRef.current) dsRef.current.scrollTop = 0;
    requestAnimationFrame(() => (LA_CHAM ? dsRef.current : timRef.current)?.focus());
  }, [mo]);

  useEffect(() => { setDangChi(0); setCuon(0); if (dsRef.current) dsRef.current.scrollTop = 0; }, [tu]);

  const chon = (v: string) => {
    onChange(batTat(selectedValues, v, singleSelect));
    if (singleSelect) dong(true);
  };

  const boChon = () => {
    if (!dangTim && onClearAll) onClearAll();
    else onChange(boChonDangHien(selectedValues, dangHien, dangTim));
  };

  const keoToi = (i: number) => {
    const el = dsRef.current;
    if (!el) return;
    const tren = i * CAO_DONG;
    if (tren < el.scrollTop) el.scrollTop = tren;
    else if (tren + CAO_DONG > el.scrollTop + el.clientHeight) el.scrollTop = tren + CAO_DONG - el.clientHeight;
  };
  const diChuyen = (buoc: number) => {
    if (!dangHien.length) return;
    const i = Math.max(0, Math.min(dangHien.length - 1, dangChi + buoc));
    setDangChi(i);
    keoToi(i);
  };

  const phim = (e: React.KeyboardEvent) => {
    if (!mo) {
      if (e.target === nutRef.current && (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ')) {
        e.preventDefault();
        setMo(true);
      }
      return;
    }
    switch (e.key) {
      case 'ArrowDown': e.preventDefault(); diChuyen(1); break;
      case 'ArrowUp': e.preventDefault(); diChuyen(-1); break;
      case 'PageDown': e.preventDefault(); diChuyen(10); break;
      case 'PageUp': e.preventDefault(); diChuyen(-10); break;
      case 'Enter': {
        if (e.target === nutRef.current) return; // Enter trên nút => trình duyệt bấm nút (đóng)
        e.preventDefault();
        const o = dangHien[dangChi];
        if (o) chon(o.value);
        break;
      }
      case ' ':
        if (e.target === dsRef.current) { e.preventDefault(); const o = dangHien[dangChi]; if (o) chon(o.value); }
        break;
      case 'Tab': dong(); break;
    }
  };

  const nhanCua = (v: string) => nhanTheoMa.get(v) ?? v;
  const tomTat = tomTatChon(selectedValues, nhanCua, emptyLabel, toiDaTen);
  const soChon = selectedValues.length;
  const caoDs = Math.min(CAO_DS_TOI_DA, Math.max(1, dangHien.length) * CAO_DONG);
  const { dau, cuoi } = cuaSoAo(cuon, caoDs, CAO_DONG, dangHien.length);
  const nutCham = LA_CHAM ? 'min-h-[44px]' : '';
  const idDong = (i: number) => `${id}-o${i}`;

  return (
    <div ref={gocRef} className={`relative ${kieu === 'gon' ? 'inline-block' : ''} ${className}`} onKeyDown={phim}>
      <button
        ref={nutRef}
        type="button"
        disabled={disabled}
        onClick={() => (mo ? dong() : setMo(true))}
        aria-haspopup="listbox"
        aria-expanded={mo}
        aria-label={label ? `${label}: ${tomTat}` : tomTat}
        title={soChon > toiDaTen ? selectedValues.map(nhanCua).join(', ') : undefined}
        className={kieu === 'gon'
          ? `flex w-full items-center gap-2 rounded-lg border bg-white px-3 py-1.5 text-sm shadow-sm transition-colors hover:bg-slate-50 disabled:opacity-50 ${widthClass} ${nutCham} ${soChon ? 'border-slate-900 ring-1 ring-slate-300' : 'border-slate-200'}`
          : `flex w-full min-w-[150px] items-center justify-between rounded-lg border bg-white px-3 py-1.5 text-sm shadow-sm transition-colors hover:bg-slate-50 disabled:opacity-50 ${nutCham} ${soChon ? 'border-slate-900 ring-1 ring-slate-300' : 'border-slate-200'}`}
      >
        {kieu === 'gon' ? (
          <>
            {icon && <span className="shrink-0 text-slate-500">{icon}</span>}
            <span className="min-w-0 flex-1 truncate text-left font-medium text-slate-700">{tomTat}</span>
          </>
        ) : (
          <div className="mr-2 flex min-w-0 flex-col items-start">
            {label && <span className="text-xs font-semibold text-slate-600">{label}</span>}
            <span className="w-full truncate text-left font-medium text-slate-700">{tomTat}</span>
          </div>
        )}
        <ChevronDown size={14} className={`shrink-0 text-slate-500 transition-transform ${mo ? 'rotate-180' : ''}`} />
      </button>

      {mo && (
        <div className={`absolute top-full ${canhPhai ? 'right-0' : 'left-0'} z-50 mt-1 flex w-72 max-w-[calc(100vw-2rem)] flex-col rounded-lg border border-slate-200 bg-white shadow-xl`}>
          <div className="border-b border-slate-100 p-2">
            <div className="relative">
              <Search size={14} className="pointer-events-none absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                ref={timRef}
                type="text"
                value={tu}
                onChange={e => setTu(e.target.value)}
                placeholder={placeholder}
                aria-label={`Tìm ${label ?? ''}`.trim()}
                aria-controls={`${id}-ds`}
                aria-activedescendant={dangHien.length ? idDong(dangChi) : undefined}
                className={`w-full rounded border border-slate-200 bg-white py-1.5 pl-7 pr-7 text-sm focus:border-wood-400 focus:outline-none ${nutCham}`}
              />
              {tu && (
                <button type="button" onClick={() => { setTu(''); timRef.current?.focus(); }} aria-label="Xoá chữ tìm"
                  className={`absolute right-0 top-1/2 flex -translate-y-1/2 items-center justify-center px-2 text-slate-400 hover:text-slate-600 ${LA_CHAM ? 'h-11 w-11' : 'h-7 w-7'}`}>
                  <X size={14} />
                </button>
              )}
            </div>
            <div className="mt-1.5 flex gap-1.5">
              {!singleSelect && (
                <button type="button" onClick={() => onChange(chonHetDangHien(selectedValues, dangHien))}
                  disabled={!dangHien.length || dangHien.every(o => daChon.has(o.value))}
                  className={`flex-1 rounded px-2 py-1 text-sm font-medium text-slate-600 hover:bg-slate-100 disabled:text-slate-300 ${nutCham}`}>
                  {dangTim ? 'Chọn mục khớp' : 'Chọn tất cả'}
                </button>
              )}
              <button type="button" onClick={boChon} disabled={!soChon}
                className={`flex-1 rounded px-2 py-1 text-sm font-medium text-slate-600 hover:bg-slate-100 disabled:text-slate-300 ${nutCham}`}>
                {dangTim && !singleSelect ? 'Bỏ mục khớp' : 'Bỏ chọn'}
              </button>
            </div>
          </div>

          {dangHien.length === 0 ? (
            <div className="p-3 text-center text-sm text-slate-500">Không tìm thấy</div>
          ) : (
            <div
              ref={dsRef}
              id={`${id}-ds`}
              role="listbox"
              aria-multiselectable={!singleSelect}
              aria-label={label}
              aria-activedescendant={idDong(dangChi)}
              tabIndex={LA_CHAM ? 0 : -1}
              onScroll={e => setCuon(e.currentTarget.scrollTop)}
              className="custom-scrollbar relative overflow-y-auto p-0 outline-none"
              style={{ height: caoDs }}
            >
              <div style={{ height: dangHien.length * CAO_DONG, position: 'relative' }}>
                {dangHien.slice(dau, cuoi).map((o, k) => {
                  const i = dau + k;
                  const co = daChon.has(o.value);
                  return (
                    <div
                      key={o.value}
                      id={idDong(i)}
                      role="option"
                      aria-selected={co}
                      title={o.label}
                      onMouseDown={e => e.preventDefault()} // giữ con trỏ ở ô tìm
                      onMouseEnter={() => setDangChi(i)}
                      onClick={() => { setDangChi(i); chon(o.value); }}
                      className={`absolute inset-x-1 flex cursor-pointer select-none items-center gap-2 rounded px-2 text-sm text-slate-700 ${i === dangChi ? 'bg-wood-50' : ''}`}
                      style={{ top: i * CAO_DONG, height: CAO_DONG }}
                    >
                      <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${co ? 'border-wood-600 bg-wood-600 text-white' : 'border-slate-300 bg-white'} ${singleSelect ? 'rounded-full' : ''}`}>
                        {co && <Check size={12} strokeWidth={3} />}
                      </span>
                      <span className="truncate">{o.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {!singleSelect && (
            <div className="flex items-center justify-between border-t border-slate-100 px-2 py-1.5 text-xs text-slate-500">
              <span>{soChon ? `${soChon}/${ds.length} đã chọn` : `${ds.length} mục`}</span>
              <button type="button" onClick={() => dong(true)}
                className={`rounded px-3 py-1 text-sm font-semibold text-slate-700 hover:bg-slate-100 ${nutCham}`}>
                Xong
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default LocNhieu;
