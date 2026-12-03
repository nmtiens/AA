import React, { useState } from 'react';
import { layCongTrinh, type CongTrinh } from '../../../services/vtDuLieuApi';
import { so } from '../../../utils/vatTuFormat';
import { gonDan, timCt } from './xuLy';

const O_NHAP = 'min-w-0 rounded-lg border border-slate-200 bg-white px-2 py-1.5 leading-5 max-lg:min-h-[40px] mtb:min-h-[40px]';

/** Ô nhập dán được nhiều dòng từ Excel; Enter hoặc rời ô thì lọc */
export const ONhap: React.FC<{ nhan: string; giaTri: string; goi: string; rong: string; onDat: (s: string | null) => void }> = ({ nhan, giaTri, goi, rong, onDat }) => {
  const dat = (s: string) => { const g = gonDan(s); if (g !== giaTri) onDat(g || null); };
  return (
    <label className="inline-flex max-w-full items-center gap-1.5">{nhan}
      <textarea key={giaTri} rows={1} defaultValue={giaTri} placeholder={goi} className={`${O_NHAP} ${rong} resize-none overflow-hidden`}
        onBlur={e => dat(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); dat(e.currentTarget.value); } }} />
    </label>
  );
};

/** Ô lọc công trình: gõ / dán / chọn mã CT, thêm nhiều lần được (danh sách gợi ý tải khi bấm vào ô) */
export const OCongTrinh: React.FC<{ onThem: (ct: string[]) => void }> = ({ onThem }) => {
  const [ds, datDs] = useState<CongTrinh[] | null>(null);
  const [go, datGo] = useState('');
  const tai = () => { if (!ds) layCongTrinh().then(datDs).catch(() => { /* không có gợi ý, vẫn gõ tay được */ }); };
  const them = (s: string) => {
    const x = timCt(s, ds);
    if (!x.length) return;
    datGo('');
    onThem(x);
  };
  return (
    <label className="inline-flex max-w-full items-center gap-1.5">Công trình
      <input list="vt5-ct" value={go} placeholder="gõ mã / tên CT" className={`${O_NHAP} w-[150px]`} onFocus={tai} onBlur={() => them(go)}
        onChange={e => {
          const v = e.target.value, kieu = (e.nativeEvent as InputEvent).inputType;
          // Chọn từ danh sách gợi ý (không phải gõ từng chữ): lọc ngay
          if ((!kieu || kieu === 'insertReplacementText') && ds?.some(x => x.ct === v)) them(v); else datGo(v);
        }}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); them(go); } }} />
      <datalist id="vt5-ct">{ds?.map(x => <option key={x.ct} value={x.ct}>{x.ct === '-' ? 'Chưa có mã CT' : x.ten ?? ''} ({so(x.n)} dòng)</option>)}</datalist>
    </label>
  );
};
