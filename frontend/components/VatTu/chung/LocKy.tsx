import React from 'react';
import { docKyLoc, ghiKyLoc, kyMacDinh, TEN_KIEU_KY, type KieuKy } from './kyLoc';

// Ô chọn KỲ thời gian trên thanh lọc (01/12/2026): Kiểu [12 tháng đủ | Ngày | Tháng | Quý | Năm] + ô chọn kỳ + dòng "so <kỳ trước>".
// Khoá URL kt — xem kyLoc.ts. Không chọn = 12 tháng đủ (cách tính mặc định của trang).
const O = 'rounded-lg border border-slate-200 bg-white px-2 py-1 text-[0.8125rem] max-lg:min-h-[40px]';

export const LocKy: React.FC<{
  kt: string | undefined;
  /** ngày cuối có dữ liệu (YYYY-MM-DD) — cắt kỳ dở, chặn chọn tương lai */
  denDuLieu: string;
  /** ngày đầu có dữ liệu (YYYY-MM-DD) — giới hạn ô chọn */
  tuDuLieu?: string | null;
  /** nhãn kiểu mặc định (vd '12 tháng đủ') */
  macDinh?: string;
  onDoi: (kt: string | null) => void;
}> = ({ kt, denDuLieu, tuDuLieu, macDinh = '12 tháng đủ', onDoi }) => {
  const k = docKyLoc(kt, denDuLieu);
  const kieu: KieuKy | '' = k?.kieu ?? '';
  const namDau = +(tuDuLieu ?? denDuLieu).slice(0, 4), namCuoi = +denDuLieu.slice(0, 4);
  const dsNam = Array.from({ length: Math.max(namCuoi - namDau + 1, 1) }, (_, i) => String(namCuoi - i));
  const datKieu = (v: string) => onDoi(v ? kyMacDinh(v as KieuKy, denDuLieu) : null);
  const dat = (kieuMoi: KieuKy, v: string) => { const x = ghiKyLoc(kieuMoi, v); if (x) onDoi(x); };
  const nam = k ? k.dau.slice(0, 4) : String(namCuoi);
  const quy = k ? String(Math.ceil(+k.dau.slice(5, 7) / 3)) : '1';
  const minNgay = tuDuLieu ?? undefined;
  return (
    <span className="inline-flex max-w-full flex-wrap items-center gap-1.5">Thời gian
      <select aria-label="Kiểu kỳ" className={O} value={kieu} onChange={e => datKieu(e.target.value)}>
        <option value="">{macDinh}</option>
        {(['d', 'm', 'q', 'y'] as KieuKy[]).map(x => <option key={x} value={x}>{TEN_KIEU_KY[x]}</option>)}
      </select>
      {k?.kieu === 'd' && (
        <>
          <input type="date" aria-label="Từ ngày" className={O} value={k.dau} min={minNgay} max={k.cuoi} onChange={e => e.target.value && dat('d', `${e.target.value}~${k.cuoi}`)} />
          <span aria-hidden>–</span>
          <input type="date" aria-label="Đến ngày" className={O} value={k.cuoi} min={k.dau} max={denDuLieu} onChange={e => e.target.value && dat('d', `${k.dau}~${e.target.value}`)} />
        </>
      )}
      {k?.kieu === 'm' && (
        <input type="month" aria-label="Tháng" className={O} value={k.dau.slice(0, 7)} min={minNgay?.slice(0, 7)} max={denDuLieu.slice(0, 7)}
          onChange={e => e.target.value && dat('m', e.target.value)} />
      )}
      {(k?.kieu === 'q' || k?.kieu === 'y') && (
        <select aria-label="Năm" className={O} value={nam} onChange={e => dat(k.kieu, k.kieu === 'q' ? `${e.target.value}-${quy}` : e.target.value)}>
          {dsNam.map(y => <option key={y} value={y}>{y}</option>)}
        </select>
      )}
      {k?.kieu === 'q' && (
        <select aria-label="Quý" className={O} value={quy} onChange={e => dat('q', `${nam}-${e.target.value}`)}>
          {['1', '2', '3', '4'].map(q => <option key={q} value={q} disabled={`${nam}-${String(+q * 3 - 2).padStart(2, '0')}-01` > denDuLieu}>Q{q}</option>)}
        </select>
      )}
      {k && <span className="text-xs text-slate-500">{k.nhan} · so {k.nhanTruoc}</span>}
    </span>
  );
};
