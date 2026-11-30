import { useEffect, useMemo, useState } from 'react';
import { API_BASE_URL } from '../../services/dataService';
import * as bang from '../shared/bangBaoCao';
import { BangNhe, DaiSo, NutLoc, Trong, chuSac, type Sac } from './hoSoKhung';
import { khopLoc } from './core/locChon';
import { soSanhThang, TEN_NHOM_SO, type DongKeHoach, type DongNhap, type HangSo, type NhomSo } from './core/soSanhThang';

// Cửa sổ so kế hoạch tháng / kế hoạch tuần / thực nhập của 1 tháng theo hạng mục (Masterplan, 25/11/2026)

const ty = (trieu: number) => ((Math.round(trieu / 10) / 100) || 0).toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const tr = (v: number) => (Math.abs(v) < 0.05 ? '–' : v.toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
const SAC: Record<NhomSo, Sac> = { chua: 'do', thieu: 'vang', dat: 'xanh', ngoai: 'lam' };
const THU_TU: NhomSo[] = ['chua', 'thieu', 'ngoai', 'dat'];

export function CuaSoSoSanhThang({ ma, ten, ym, keHoach, khnk, canhBao, onNhap, onClose }: {
  ma: string; ten: string; ym: string; keHoach: DongKeHoach[]; /** tỷ */ khnk: number; canhBao: string | null; onNhap: () => void; onClose: () => void;
}) {
  const [nhap, setNhap] = useState<DongNhap[] | null>(null);
  const [loi, setLoi] = useState<string | null>(null);
  // Nhóm so sánh: chọn nhiều (vd Chưa nhập + Thiếu, người dùng 28/11/2026), [] = tất cả
  const [loc, setLoc] = useState<NhomSo[]>([]);
  useEffect(() => {
    const ac = new AbortController();
    fetch(`${API_BASE_URL}/khnk-sheet/kho-dong-chuan?${new URLSearchParams({ loai: 'nhap', ma })}`, { signal: ac.signal })
      .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `Lỗi ${r.status}`); return j as { rows: DongNhap[] }; })
      .then(j => setNhap(j.rows)).catch(e => { if (!ac.signal.aborted) setLoi(e instanceof Error ? e.message : String(e)); });
    return () => ac.abort();
  }, [ma]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  const ds = useMemo(() => (nhap ? soSanhThang(keHoach, nhap, ym) : []), [keHoach, nhap, ym]);
  const tong = (k: 'thang' | 'tuan' | 'nhap', x: HangSo[] = ds) => x.reduce((a, d) => a + d[k], 0);
  const hien = loc.length ? ds.filter(d => khopLoc(loc, d.nhom)) : ds;
  const ngoai = ds.filter(d => d.nhom === 'ngoai');
  const thang = `${Number(ym.slice(5, 7))}/${ym.slice(0, 4)}`;
  // KHNK và KH tháng lệch < 0,5% => 1 thẻ "KH tháng (= KHNK)"
  const khThangTr = tong('thang'), khnkTr = khnk * 1000;
  const trungKh = Math.abs(khnkTr - khThangTr) <= 0.005 * Math.max(Math.abs(khnkTr), Math.abs(khThangTr));
  return (
    <div className={`${bang.cuaSoNen} !items-start sm:!pt-[3vh]`} onClick={onClose}>
      <div className={`${bang.cuaSoKhung} !h-auto max-h-[94vh] min-h-[80vh] !max-w-[1760px] overflow-y-auto`} onClick={e => e.stopPropagation()}>
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm text-slate-500">{ten}</p>
            <p className="text-xl font-bold text-slate-900">Tháng {thang}: kế hoạch và thực nhập theo hạng mục</p>
          </div>
          <button type="button" onClick={onNhap} className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">Xem phiếu nhập</button>
          <button type="button" onClick={onClose} className="rounded-lg px-2 py-1 text-xl leading-none text-slate-500 hover:bg-slate-100" aria-label="Đóng">×</button>
        </div>
        {canhBao && <p className="rounded-lg bg-amber-50 px-4 py-2 text-sm text-amber-900">{canhBao}</p>}
        {loi ? <p className="text-red-700">{loi}</p> : !nhap ? <Trong>Đang tải…</Trong> : (<>
          <div className="shrink-0">
            <DaiSo ds={[
              ...(trungKh ? [] : [{ nhan: 'KHNK', so: `${ty(khnkTr)} tỷ`, phu: 'bảng KHNK' }]),
              { nhan: trungKh ? 'KH tháng (= KHNK)' : 'KH sản xuất tháng', so: `${ty(khThangTr)} tỷ`, phu: `${ds.filter(d => d.thang > 0).length} hạng mục` },
              { nhan: 'KH sản xuất tuần', so: `${ty(tong('tuan'))} tỷ`, phu: `${ds.filter(d => d.tuan > 0).length} hạng mục` },
              { nhan: 'Thực nhập', so: `${ty(tong('nhap'))} tỷ`, phu: `${ds.filter(d => d.nhap > 0).length} hạng mục`, sac: 'xanh' },
              { nhan: 'Nhập ngoài KH tháng', so: `${ty(tong('nhap', ngoai))} tỷ`, phu: 'có nhập, không có trong KH tháng', sac: 'lam', bam: () => setLoc(['ngoai']) },
            ]} />
          </div>
          <div className="flex shrink-0 flex-wrap gap-2">
            <NutLoc chon={!loc.length} onClick={() => setLoc([])}>Tất cả {ds.length}</NutLoc>
            {THU_TU.map(k => { const n = ds.filter(d => d.nhom === k).length; return n ? <NutLoc key={k} chon={loc.includes(k)} onClick={() => setLoc(v => (v.includes(k) ? v.filter(x => x !== k) : [...v, k]))}>{TEN_NHOM_SO[k]} {n}</NutLoc> : null; })}
          </div>
          <div className="min-h-[12rem] flex-auto overflow-auto lg:min-h-0">
            {hien.length ? <BangNhe ds={hien} khoa={d => d.hex} toiThieu="min-w-[44rem]" cot={[
              { ten: 'Hạng mục', dam: true, o: d => <>{d.hangMuc}<span className="block text-sm font-normal tabular-nums text-slate-500">{d.hex}</span></> },
              { ten: 'KH tháng (triệu)', phai: true, o: d => tr(d.thang) },
              { ten: 'KH tuần (triệu)', phai: true, o: d => tr(d.tuan) },
              { ten: 'Thực nhập (triệu)', phai: true, o: d => <b className="text-slate-900">{tr(d.nhap)}</b> },
              { ten: 'Nhận xét', o: d => <span className={`font-semibold ${chuSac(SAC[d.nhom])}`}>{TEN_NHOM_SO[d.nhom]}</span> },
            ]} /> : <Trong>Tháng này chưa có kế hoạch sản xuất hay phiếu nhập có tiền.</Trong>}
          </div>
          {hien.length > 0 && (
            <p className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-1 border-t border-slate-300 pt-2 text-sm text-slate-600">
              <b className="text-slate-900">Tổng {hien.length} hạng mục</b>
              {([['KH tháng', 'thang'], ['KH tuần', 'tuan'], ['Thực nhập', 'nhap']] as const).map(([l, k]) => (
                <span key={k} className="inline-flex items-center gap-1.5">{l} <b className="tabular-nums text-slate-900">{tr(tong(k, hien))}</b></span>
              ))}
            </p>
          )}
        </>)}
      </div>
    </div>
  );
}
