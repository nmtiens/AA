import { useEffect, useMemo, useState } from 'react';
import { API_BASE_URL } from '../../services/dataService';
import * as bang from '../shared/bangBaoCao';
import { NHAN_KHU_VUC_SX } from '../../utils/nhanHienThi';
import { dungChiMuc, ghepBanVe, chuTrang, TEN_MUC, type BanVeGhep, type FileBanVe, type MucLuc, type MucGhep } from './core/ghepBanVe';
import { BangNhe, NutLoc, Trong, XemThem, chuSac } from './hoSoKhung';
import { batTatLoc, docLocCu, khopLoc } from './core/locChon';

// Danh sách hạng mục theo tình trạng triển khai bản vẽ (tab Concept của Hồ sơ công trình, 25/11/2026)

interface Dong { hex: string; ten: string | null; tt: string; ngay: string | null; nguoi: string | null; ipo: string | null; xuong: string | null; bop: string | null; tri_gia: number }
const ngay = (s: string | null) => (s ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '');
/** Triệu kiểu Việt: 12.989 (dưới 10 triệu giữ 1 số lẻ: 4,5) */
const tr = (v: number) => (v ? v.toLocaleString('vi-VN', { maximumFractionDigits: Math.abs(v) < 10 ? 1 : 0 }) : '');
/** ĐÃ -> CHƯA -> khác -> (trống), như khối tiến độ ở trang Hồ sơ */
const hangTt = (tt: string) => { const u = tt.toUpperCase(); return /ĐÃ/.test(u) ? 0 : /CHƯA/.test(u) ? 1 : tt === '(trống)' ? 3 : 2; };

export function CuaSoBanVe({ ma, ten, tt: ttDau, files, onMo, onClose }: { ma: string; ten: string; tt: string | readonly string[] | null; /** file thư mục dự án */ files: FileBanVe[]; onMo: (f: FileBanVe) => void; onClose: () => void }) {
  const [ds, setDs] = useState<Dong[] | null>(null);
  const [mucLuc, setMucLuc] = useState<MucLuc[] | null>(null);
  const [mo, setMo] = useState<string | null>(null);
  const [coBv, setCoBv] = useState<'' | 'co' | 'khong'>('');
  const [loi, setLoi] = useState<string | null>(null);
  // Tình trạng: chọn nhiều (người dùng 28/11/2026), [] = tất cả; ttDau (1 giá trị) vẫn nhận như cũ
  const [tt, setTt] = useState<string[]>(() => docLocCu(ttDau));
  const [tim, setTim] = useState('');
  const [tatCa, setTatCa] = useState(false);
  useEffect(() => {
    const ac = new AbortController();
    fetch(`${API_BASE_URL}/ho-so-cong-trinh/${encodeURIComponent(ma)}/ban-ve`, { signal: ac.signal })
      .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `Lỗi ${r.status}`); return j as { rows: Dong[]; mucLuc?: MucLuc[] | null }; })
      .then(j => { setDs(j.rows); setMucLuc(j.mucLuc ?? null); }).catch(e => { if (!ac.signal.aborted) setLoi(e instanceof Error ? e.message : String(e)); });
    return () => ac.abort();
  }, [ma]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('[data-xem-file]')) onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  const dsTt = useMemo(() => [...new Set((ds ?? []).map(d => d.tt))].sort((a, b) => hangTt(a) - hangTt(b)), [ds]);
  // Bản vẽ của từng hạng mục: đúng HEX / theo mã món / gợi ý theo tên
  const banVe = useMemo(() => {
    const cm = dungChiMuc(files, mucLuc ?? []);
    return new Map<string, BanVeGhep[]>((ds ?? []).map(d => [d.hex, ghepBanVe(d.hex, d.ten, cm)]));
  }, [ds, files, mucLuc]);
  const soCo = (x: Dong[]) => x.filter(d => banVe.get(d.hex)?.length).length;
  const demMuc = (x: Dong[], m: MucGhep) => x.filter(d => banVe.get(d.hex)?.[0]?.muc === m).length;
  const t = tim.trim().toUpperCase();
  const theoTt = (ds ?? []).filter(d => khopLoc(tt, d.tt));
  const hien = theoTt.filter(d => (!coBv || (coBv === 'co') === !!banVe.get(d.hex)?.length) && (!t || `${d.hex} ${d.ten ?? ''} ${d.bop ?? ''} ${d.xuong ?? ''} ${d.nguoi ?? ''}`.toUpperCase().includes(t)));
  return (
    <div className={`${bang.cuaSoNen} !items-start sm:!pt-[3vh]`} onClick={onClose}>
      <div className={`${bang.cuaSoKhung} !h-auto max-h-[94vh] min-h-[80vh] !max-w-[1760px] overflow-y-auto`} onClick={e => e.stopPropagation()}>
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm text-slate-500">{ten}</p>
            <p className="text-xl font-bold text-slate-900">Bản vẽ theo hạng mục{ds ? `: ${hien.length}` : ''}</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg px-2 py-1 text-xl leading-none text-slate-500 hover:bg-slate-100" aria-label="Đóng">×</button>
        </div>
        {loi ? <p className="text-red-700">{loi}</p> : !ds ? <Trong>Đang tải…</Trong> : (<>
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <NutLoc chon={!tt.length} onClick={() => setTt([])}>Tất cả {ds.length}</NutLoc>
            {dsTt.map(x => <NutLoc key={x} chon={tt.includes(x)} onClick={() => setTt(v => batTatLoc(v, x))}>{x} {ds.filter(d => d.tt === x).length}</NutLoc>)}
            <span className="mx-1 h-6 w-px bg-slate-200" />
            <NutLoc chon={coBv === 'co'} onClick={() => setCoBv(v => (v === 'co' ? '' : 'co'))}>Có file bản vẽ {soCo(theoTt)}</NutLoc>
            <NutLoc chon={coBv === 'khong'} onClick={() => setCoBv(v => (v === 'khong' ? '' : 'khong'))}>Chưa thấy file {theoTt.length - soCo(theoTt)}</NutLoc>
            <input value={tim} onChange={e => setTim(e.target.value)} placeholder="Tìm HEX, hạng mục, công đoạn" className="ml-auto h-9 w-60 rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-slate-500" />
          </div>
          <p className="shrink-0 text-sm text-slate-600">Trong {theoTt.length} hạng mục: {demMuc(theoTt, 'hex')} đúng HEX, {demMuc(theoTt, 'ma')} theo mã món, {demMuc(theoTt, 'ten')} gợi ý theo tên (cần xem lại).{mucLuc ? '' : ' Chưa đọc nội dung PDF nên mới dò theo tên file.'}</p>
          <div className="min-h-[12rem] flex-auto overflow-auto lg:min-h-0">
            {hien.length ? <BangNhe ds={tatCa ? hien : hien.slice(0, 100)} khoa={(d, i) => `${d.hex}|${i}`} toiThieu="min-w-[56rem]" cot={[
              { ten: 'Hạng mục', dam: true, o: d => <>{d.ten}<span className="block text-sm font-normal tabular-nums text-slate-500">{d.hex}</span></> },
              { ten: 'File bản vẽ', o: d => { const x = banVe.get(d.hex) ?? []; return x.length ? <button type="button" onClick={() => setMo(m => (m === d.hex ? null : d.hex))} className="whitespace-nowrap font-semibold text-blue-700 hover:underline">{mo === d.hex ? 'Ẩn' : `Xem ${x.length} file`}<span className={`block text-left text-sm font-normal ${chuSac(x[0].muc === 'ten' ? 'vang' : 'xanh')}`}>{TEN_MUC[x[0].muc]}</span></button> : <span className="text-slate-400">chưa thấy</span>; } },
              { ten: 'Tình trạng', o: d => <span className={`whitespace-nowrap font-semibold ${chuSac(/ĐÃ/i.test(d.tt) ? 'xanh' : 'do')}`}>{d.tt}</span> },
              { ten: 'Ngày triển khai', phai: true, o: d => ngay(d.ngay) },
              { ten: 'Người triển khai', o: d => d.nguoi },
              { ten: NHAN_KHU_VUC_SX, o: d => d.xuong },
              { ten: 'Công đoạn', o: d => d.bop },
              { ten: 'Trị giá (triệu)', phai: true, o: d => tr(d.tri_gia) },
            ]} chiTiet={d => (mo === d.hex ? (
              <ul className="space-y-1">
                {(banVe.get(d.hex) ?? []).map(b => (
                  <li key={b.file.driveId}>
                    <button type="button" onClick={() => onMo(b.file)} title={b.file.duongDan} className="group block w-full text-left">
                      <span className="font-semibold text-blue-700 group-hover:underline">{b.file.ten}</span>
                      <span className="ml-2 text-sm text-slate-600">{TEN_MUC[b.muc]}{b.trang.length ? `, trang ${chuTrang(b.trang.slice(0, 12))}${b.trang.length > 12 ? '…' : ''}` : ''}, sửa {ngay(b.file.sua)}</span>
                      <span className="block truncate text-sm text-slate-500">{b.file.duongDan.split('/').slice(3, -1).join(' / ')}</span>
                    </button>
                  </li>
                ))}
              </ul>) : null)} /> : <Trong>Không có hạng mục nào.</Trong>}
            {hien.length > 100 && <XemThem onClick={() => setTatCa(v => !v)}>{tatCa ? 'Thu gọn' : `Xem cả ${hien.length} hạng mục`}</XemThem>}
          </div>
        </>)}
      </div>
    </div>
  );
}
