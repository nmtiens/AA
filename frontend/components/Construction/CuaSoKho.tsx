import { useEffect, useMemo, useRef, useState } from 'react';
import { API_BASE_URL } from '../../services/dataService';
import { useMocBang } from '../../hooks/useMocBang';
import * as bang from '../shared/bangBaoCao';
import { gomLyDo, LY_DO_DU_LIEU, tinhLechKho } from './core/lechKho';
import { batTatLoc, khopLoc } from './core/locChon';

// ============================================================================
// Cửa sổ chung NHẬP / XUẤT / TỒN của 1 công trình (người dùng 20/11/2026): 3 bảng kho cùng 1 bộ cột
//   STT · Ngày · HEX · Hạng mục · Công trình · Số lượng · Giá trị — chuyển qua lại bằng 3 nút trên đầu.
// Số từ GET /api/khnk-sheet/kho-dong-chuan (nhập / xuất lũy kế, tồn ngày mới nhất) — cùng cách cộng với cột Bảng KHNK.
// Dùng ở Bảng KHNK (Tổng quan công trình) và Hồ sơ công trình.
// ============================================================================

export type LoaiKho = 'nhap' | 'xuat' | 'ton';
type Dong = { ngay: string | null; hex: string | null; hang_muc: string | null; cong_trinh: string | null; so_luong: number | null; dvt: string | null; gia_tri: number | null; ghi_chu?: string | null };
type DuLieu = { rows: Dong[]; cat: boolean; ngayTon: string | null };
const ngay = (s: string | null) => (s && /^\d{4}-\d{2}-\d{2}/.test(s) ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '');
const tr1 = (v: number) => (v || 0).toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const ty = (trieu: number) => ((Math.round((trieu || 0) / 10) / 100) || 0).toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const thieuGia = (r: Dong) => (r.so_luong ?? 0) > 0 && !r.gia_tri;
const sl = (v: number | null) => (v == null ? '' : v.toLocaleString('vi-VN', { maximumFractionDigits: 3 }));
export function CuaSoKho({ ma, ten, loai: loaiDau, thang: thangDau, onClose }: { ma: string; ten?: string; loai: LoaiKho; thang?: string; onClose: () => void }) {
  const [loai, setLoai] = useState<LoaiKho>(loaiDau);
  // thang = 'YYYY-MM': chỉ xem dòng nhập / xuất của tháng đó (tồn kho không lọc tháng)
  const [thang, setThang] = useState<string | undefined>(thangDau);
  useEffect(() => { setThang(thangDau); }, [thangDau, ma]);
  const [du, setDu] = useState<Partial<Record<LoaiKho, DuLieu | { loi: string }>>>({});
  const [tim, setTim] = useState('');
  // Mở ra là thấy ngay phần chênh (25/11/2026); bấm từ biểu đồ 1 tháng thì mở đúng bảng của tháng đó
  const [xemLech, setXemLech] = useState(!thangDau);
  // Lý do lệch: chọn nhiều (người dùng 28/11/2026), [] = tất cả
  const [lyDo, setLyDo] = useState<string[]>([]);
  const [moGhiChu, setMoGhiChu] = useState<ReadonlySet<string>>(new Set());
  const batGhiChu = (hex: string) => setMoGhiChu(x => { const y = new Set(x); if (!y.delete(hex)) y.add(hex); return y; });
  useEffect(() => { setLoai(loaiDau); setXemLech(!thangDau); setLyDo([]); }, [loaiDau, ma, thangDau]);
  // Tải cả 3 bảng 1 lần để thẻ chuyển hiện sẵn tổng
  // Có dữ liệu kho mới => gọi lại ngầm, số đang hiện giữ tới khi số mới về
  const moc = useMocBang(['inventory', 'export', 'stock']);
  const maTai = useRef('');
  useEffect(() => {
    const ac = new AbortController();
    if (maTai.current !== ma) setDu({});
    maTai.current = ma;
    (['nhap', 'xuat', 'ton'] as LoaiKho[]).forEach(l => {
      fetch(`${API_BASE_URL}/khnk-sheet/kho-dong-chuan?${new URLSearchParams({ loai: l, ma })}`, { signal: ac.signal })
        .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `Lỗi ${r.status}`); return j as DuLieu; })
        .then(d => { if (!ac.signal.aborted) setDu(x => ({ ...x, [l]: d })); })
        .catch(e => { if (!ac.signal.aborted) setDu(x => { const c = x[l]; return c && !('loi' in c) ? x : { ...x, [l]: { loi: e instanceof Error ? e.message : String(e) } }; }); });
    });
    return () => ac.abort();
  }, [ma, moc]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  const cur = du[loai];
  const rows = useMemo(() => {
    if (!cur || 'loi' in cur) return [];
    const t = tim.trim().toUpperCase();
    const theoThang = thang && loai !== 'ton' ? cur.rows.filter(r => (r.ngay ?? '').startsWith(thang)) : cur.rows;
    return t ? theoThang.filter(r => `${r.hex ?? ''} ${r.hang_muc ?? ''} ${r.cong_trinh ?? ''}`.toUpperCase().includes(t)) : theoThang;
  }, [cur, tim, thang, loai]);
  const soHex = new Set(rows.map(r => r.hex)).size;
  // Dòng nhập có số lượng nhưng thành tiền 0 / trống (người dùng 21/11/2026 "mâu thuẫn": CT26-143 nhập 0.09 tỷ mà tồn 0.25 tỷ —
  // bảng nhập kho P022 có 2 HEX nhập 17/11 thành tiền 0, bảng tồn P023 lại định giá 159 tr). Không bù số, chỉ chỉ ra chỗ thiếu.
  const canhBaoNhap = useMemo(() => {
    const n = du.nhap, t = du.ton;
    if (!n || 'loi' in n) return null;
    const dong = n.rows.filter(r => thieuGia(r) && (!thang || (r.ngay ?? '').startsWith(thang)));
    if (!dong.length) return null;
    const hex = new Set(dong.map(r => r.hex).filter(Boolean));
    const giaTon = t && !('loi' in t) ? t.rows.filter(r => r.hex && hex.has(r.hex)).reduce((s, r) => s + (r.gia_tri || 0), 0) : 0;
    return { soDong: dong.length, soHex: hex.size, giaTon };
  }, [du, thang]);
  // Chênh nhập − xuất − tồn theo HEX (luôn lũy kế, không theo bộ lọc tháng); thiếu 1 bảng hoặc bị cắt dòng thì không tính
  const lech = useMemo(() => {
    const { nhap: n, xuat: x, ton: t } = du;
    if (!n || !x || !t || 'loi' in n || 'loi' in x || 'loi' in t || n.cat || x.cat || t.cat) return null;
    const tong = (rs: Dong[]) => rs.reduce((s, r) => s + (r.gia_tri || 0), 0);
    const ds = tinhLechKho(n.rows, x.rows, t.rows);
    const nhapT = tong(n.rows), xuatT = tong(x.rows), tonT = tong(t.rows);
    const tongHex = new Set([...n.rows, ...x.rows, ...t.rows].map(r => r.hex).filter(Boolean)).size;
    return { ds, nhom: gomLyDo(ds), nhapT, xuatT, tonT, conLai: nhapT - xuatT, chenh: nhapT - xuatT - tonT, tongHex,
      le: nhapT - xuatT - tonT - ds.reduce((s, d) => s + d.chenh, 0) };
  }, [du]);
  const dsLech = useMemo(() => {
    const t = tim.trim().toUpperCase();
    return (lech?.ds ?? []).filter(d => khopLoc(lyDo, d.lyDo) && (!t || `${d.hex} ${d.hangMuc} ${d.lyDo} ${d.ghiChu.join(' ')}`.toUpperCase().includes(t)));
  }, [lech, tim, lyDo]);
  const coLech = !!lech?.ds.length;
  const hienLech = xemLech && coLech;
  const tongLuyKe = (l: LoaiKho) => { const d = du[l]; return !d || 'loi' in d ? null : d.rows.reduce((s, x) => s + (x.gia_tri || 0), 0); };
  const tongLech = (f: (d: (typeof dsLech)[number]) => number) => dsLech.reduce((s, d) => s + f(d), 0);
  const nutTab = (chon: boolean) => `-mb-px whitespace-nowrap border-b-2 px-1 py-2.5 text-sm transition ${chon ? 'border-slate-900 font-bold text-slate-900' : 'border-transparent font-medium text-slate-500 hover:text-slate-900'}`;
  return (
    <div className={`${bang.cuaSoNen} !items-start sm:!pt-[3vh]`} onClick={onClose}>
      <div className={`${bang.cuaSoKhung} !h-auto max-h-[94vh] min-h-[80vh] !max-w-[1760px] !gap-0 overflow-y-auto !p-0`} onClick={e => e.stopPropagation()}>
        <div className="flex shrink-0 items-start gap-3 px-6 pt-5">
          <div className="min-w-0 flex-1">
            <p className="text-sm text-slate-500">{ten || 'Nhập · Xuất · Tồn kho'}</p>
            <p className="text-xl font-bold text-slate-900">Kho {ma}{!lech ? '' : !coLech ? <span className="text-emerald-700">: nhập, xuất, tồn khớp nhau</span>
              : Math.abs(lech.chenh) < 5 ? <span className="text-amber-700">: tổng khớp nhưng có {lech.ds.length} hạng mục lệch</span>
                : <>: tồn trên sổ <span className={lech.chenh > 0 ? 'text-red-700' : 'text-amber-700'}>{lech.chenh > 0 ? 'thiếu' : 'dư'} {ty(Math.abs(lech.chenh))} tỷ</span></>}</p>
            {/* Phần lệch do dữ liệu (phiếu / tồn chưa có giá, tồn chưa trừ xuất) — không phải mất / thừa hàng (người dùng 28/11/2026) */}
            {lech && coLech && Math.abs(lech.chenh) >= 5 && (() => {
              const dl = lech.ds.filter(d => LY_DO_DU_LIEU.includes(d.lyDo)).reduce((a, d) => a + d.chenh, 0);
              if (Math.abs(dl) < 5) return null;
              const het = Math.abs(lech.chenh - dl) < 5;
              return <p className="mt-0.5 text-[0.9375rem] text-slate-600">{het ? 'Toàn bộ do dữ liệu kho: phiếu hoặc tồn chưa có giá, tồn chưa trừ phiếu xuất. Không phải mất hay thừa hàng.'
                : <>Trong đó <b className="tabular-nums text-slate-900">{ty(Math.abs(dl))} tỷ</b> do dữ liệu kho (phiếu hoặc tồn chưa có giá, tồn chưa trừ phiếu xuất), còn <b className="tabular-nums text-slate-900">{ty(Math.abs(lech.chenh - dl))} tỷ</b> cần kiểm.</>}</p>;
            })()}
          </div>
          <button type="button" onClick={onClose} className="rounded-lg px-2 py-1 text-xl leading-none text-slate-500 hover:bg-slate-100" aria-label="Đóng">×</button>
        </div>
        {/* Nhập − Xuất = phải còn, đặt cạnh tồn trên sổ: 1 dải, đọc trái sang phải */}
        <div className="mx-6 mt-4 grid shrink-0 grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 sm:grid-cols-5">
          {([
            ['Nhập', tongLuyKe('nhap'), 'lũy kế', 'bg-white', 'text-slate-900'],
            ['Xuất', tongLuyKe('xuat'), 'lũy kế', 'bg-white', 'text-slate-900'],
            ['Phải còn', lech?.conLai ?? null, 'nhập trừ xuất', 'bg-blue-50', 'text-blue-800'],
            ['Tồn trên sổ', tongLuyKe('ton'), du.ton && !('loi' in du.ton) && du.ton.ngayTon ? `ngày ${ngay(du.ton.ngayTon)}` : 'mới nhất', 'bg-emerald-50', 'text-emerald-800'],
            [!lech || Math.abs(lech.chenh) < 5 ? 'Chênh' : lech.chenh > 0 ? 'Tồn thiếu' : 'Tồn dư', lech ? Math.abs(lech.chenh) : null, lech ? `${lech.ds.length} trong ${lech.tongHex} HEX` : '',
              !lech || Math.abs(lech.chenh) < 5 ? 'bg-slate-50' : lech.chenh > 0 ? 'bg-red-50' : 'bg-amber-50', !lech || Math.abs(lech.chenh) < 5 ? 'text-slate-700' : lech.chenh > 0 ? 'text-red-700' : 'text-amber-800'],
          ] as [string, number | null, string, string, string][]).map(([t, v, phu, nen, chu], i) => (
            <div key={t} className={`${nen} px-4 py-3 ${i === 4 ? 'col-span-2 sm:col-span-1' : ''}`}>
              <p className="text-sm font-medium text-slate-600">{t}</p>
              <p className={`text-2xl font-bold tabular-nums ${chu}`}>{v == null ? '…' : ty(v)} <span className="text-sm font-medium">tỷ</span></p>
              <p className="text-xs text-slate-500">{phu}</p>
            </div>
          ))}
        </div>
        <div className="mx-6 mt-3 flex shrink-0 flex-wrap items-center gap-x-6 border-b border-slate-200">
          {coLech && <button type="button" aria-pressed={hienLech} onClick={() => setXemLech(true)} className={nutTab(hienLech)}>Hạng mục lệch ({lech?.ds.length})</button>}
          {(['nhap', 'xuat', 'ton'] as LoaiKho[]).map(l => {
            const d = du[l];
            return (
              <button key={l} type="button" onClick={() => { setLoai(l); setXemLech(false); }} aria-pressed={!hienLech && loai === l} className={nutTab(!hienLech && loai === l)}>
                Phiếu {l === 'ton' ? 'tồn' : l === 'nhap' ? 'nhập' : 'xuất'} {!d ? '' : 'loi' in d ? '(lỗi)' : `(${d.rows.filter(r => !thang || l === 'ton' || (r.ngay ?? '').startsWith(thang)).length})`}
              </button>
            );
          })}
          <input value={tim} onChange={e => setTim(e.target.value)} placeholder="Tìm HEX, hạng mục"
            className="mb-1.5 ml-auto h-9 w-52 rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-slate-500" />
        </div>
        {((hienLech && (lech?.nhom.length ?? 0) > 1) || (thang && !hienLech)) && (
          <div className="mx-6 mt-3 flex shrink-0 flex-wrap gap-2">
            {hienLech && lech?.nhom.map(g => (
              <button key={g.lyDo} type="button" aria-pressed={lyDo.includes(g.lyDo)} onClick={() => setLyDo(v => batTatLoc(v, g.lyDo))}
                className={`rounded-full border px-3 py-1 text-sm ${lyDo.includes(g.lyDo) ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700 hover:border-slate-500'}`}>
                {g.lyDo} ({g.so}): <b className="tabular-nums">{g.chenh > 0 ? 'thiếu' : 'dư'} {ty(Math.abs(g.chenh))} tỷ</b>
              </button>
            ))}
            {hienLech && lyDo.length > 1 && <button type="button" onClick={() => setLyDo([])} className="rounded-full px-2 py-1 text-sm text-slate-500 underline hover:text-slate-900">Bỏ chọn {lyDo.length} lý do</button>}
            {thang && !hienLech && <button type="button" onClick={() => setThang(undefined)} className="rounded-full bg-blue-50 px-3 py-1 text-sm font-semibold text-blue-700 hover:bg-blue-100" title="Bỏ lọc tháng, xem lũy kế">
              Tháng {Number(thang.slice(5, 7))}/{thang.slice(0, 4)} ×</button>}
          </div>
        )}
        {canhBaoNhap && !hienLech && loai === 'nhap' && (
          <p className="mx-6 mt-3 shrink-0 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            ⚠ Bảng nhập kho (P022) có <b>{canhBaoNhap.soDong} dòng · {canhBaoNhap.soHex} HEX</b> có số lượng nhưng <b>thành tiền = 0</b>, nên tổng nhập thấp hơn thực tế
            {canhBaoNhap.giaTon > 0 ? <> — bảng tồn kho định giá các HEX này <b>{tr1(canhBaoNhap.giaTon)} triệu</b>, vì vậy tồn có thể lớn hơn nhập</> : ''}.
          </p>
        )}
        {hienLech ? (
          <div className="mt-2 min-h-[14rem] flex-auto overflow-auto px-6 pb-5 lg:min-h-0">
            <table className="w-full min-w-[64rem] border-collapse text-base">
              <thead className="sticky top-0 z-10 bg-white"><tr className="border-b border-slate-300 text-left text-sm text-slate-500">
                <th className="py-2 pr-4 font-medium">Hạng mục</th>
                <th className="px-4 py-2 text-right font-medium">Nhập</th>
                <th className="px-4 py-2 text-right font-medium">Xuất</th>
                <th className="px-4 py-2 text-right font-medium">Phải còn</th>
                <th className="px-4 py-2 text-right font-medium">Tồn</th>
                <th className="px-4 py-2 text-right font-medium">Tồn lệch</th>
                <th className="py-2 pl-4 font-medium">Ghi chú nhập kho</th>
              </tr></thead>
              <tbody>{dsLech.map(d => {
                return (
                  <tr key={d.hex} className="border-b border-slate-100 align-middle hover:bg-slate-50">
                    <td className="py-3 pr-4"><p className="font-semibold text-slate-900">{d.hangMuc}</p><p className="text-sm tabular-nums text-slate-500">{d.hex}</p></td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-700">{d.nhap ? tr1(d.nhap) : "–"}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-slate-700">{d.xuat ? tr1(d.xuat) : "–"}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900">{tr1(d.nhap - d.xuat)}</td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900">{d.ton ? tr1(d.ton) : "–"}</td>
                    <td className={`whitespace-nowrap px-4 py-3 text-right tabular-nums ${d.chenh > 0 ? 'text-red-700' : 'text-amber-800'}`}><span className="text-sm">{d.chenh > 0 ? 'thiếu' : 'dư'}</span> <b className="text-lg">{tr1(Math.abs(d.chenh))}</b></td>
                    <td className="w-[30rem] py-3 pl-4 text-slate-700" title={d.ghiChu.join('\n')}>{d.ghiChu.length ? (
                      moGhiChu.has(d.hex) || (d.ghiChu.length === 1 && d.ghiChu[0].length <= 140) ? <>
                        <span className="block space-y-2">{d.ghiChu.map(g => <span key={g} className="block">{g}</span>)}</span>
                        {moGhiChu.has(d.hex) && <button type="button" onClick={() => batGhiChu(d.hex)} className="mt-1 text-sm font-semibold text-blue-700 hover:underline">Thu gọn</button>}
                      </> : <>
                        <span className="line-clamp-2">{d.ghiChu[0]}</span>
                        <button type="button" onClick={() => batGhiChu(d.hex)} className="mt-0.5 text-sm font-semibold text-blue-700 hover:underline">{d.ghiChu.length > 1 ? `Xem cả ${d.ghiChu.length} ghi chú` : 'Xem đủ'}</button>
                      </>) : '–'}</td>
                  </tr>);
              })}
                {!dsLech.length && <tr><td colSpan={7} className="py-8 text-center text-slate-500">Không có hạng mục nào.</td></tr>}
              </tbody>
              {dsLech.length > 1 && <tfoot><tr className="border-t border-slate-300 font-bold text-slate-900">
                <td className="py-3 pr-4">Tổng {dsLech.length} hạng mục</td>
                <td className="px-4 py-3 text-right tabular-nums">{tr1(tongLech(d => d.nhap))}</td>
                <td className="px-4 py-3 text-right tabular-nums">{tr1(tongLech(d => d.xuat))}</td>
                <td className="px-4 py-3 text-right tabular-nums">{tr1(tongLech(d => d.nhap - d.xuat))}</td>
                <td className="px-4 py-3 text-right tabular-nums">{tr1(tongLech(d => d.ton))}</td>
                <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums">{tongLech(d => d.chenh) > 0 ? 'thiếu' : 'dư'} {tr1(Math.abs(tongLech(d => d.chenh)))}</td>
                <td />
              </tr></tfoot>}
            </table>
            {lech && Math.abs(lech.le) >= 5 && <p className="pt-2 text-sm text-slate-500">Còn {ty(Math.abs(lech.le))} tỷ {lech.le > 0 ? 'thiếu' : 'dư'} từ dòng không có HEX và làm tròn.</p>}
          </div>
        ) : !cur ? <p className="px-6 py-8 text-sm text-slate-500">Đang tải…</p> : 'loi' in cur ? <p className="px-6 py-8 text-sm text-red-600">{cur.loi}</p> : (
          <div className={`${bang.khung} mx-6 mb-5 mt-3 min-h-[14rem] flex-auto lg:min-h-0`}>
            <table className={`${bang.table} ${bang.cuaSoBang}`}>
              <thead className={bang.thead}><tr>
                {['STT', 'Ngày', 'HEX', 'Hạng mục', 'Công trình', 'Số lượng', 'Giá trị (triệu)'].map(h => <th key={h} className={`${bang.thC} whitespace-nowrap`}>{h}</th>)}
              </tr></thead>
              <tbody>{rows.map((r, i) => (
                <tr key={i} className={thieuGia(r) ? 'bg-amber-50 hover:bg-amber-100' : 'hover:bg-slate-50'}>
                  <td className={bang.tdSo}>{i + 1}</td>
                  <td className={bang.tdSo}>{ngay(r.ngay)}</td>
                  <td className={bang.tdSo}>{r.hex ?? ''}</td>
                  <td className={`${bang.tdB} min-w-[16rem]`}>{r.hang_muc ?? ''}</td>
                  <td className={`${bang.tdB} min-w-[12rem] text-sm`}>{r.cong_trinh ?? ''}</td>
                  <td className={bang.tdSo}>{sl(r.so_luong)}{r.dvt ? <span className="ml-1 text-xs text-slate-500">{r.dvt}</span> : null}</td>
                  <td className={`${bang.tdSo} ${(r.gia_tri ?? 0) < 0 ? 'text-red-600' : ''}`}>{r.gia_tri ? tr1(r.gia_tri) : thieuGia(r) ? <span className="text-xs font-semibold text-amber-700">chưa có thành tiền</span> : ''}</td>
                </tr>))}
                {!rows.length && <tr><td colSpan={7} className={`${bang.tdB} py-6 text-center text-slate-500`}>Không có dòng nào.</td></tr>}
              </tbody>
              <tfoot className={bang.tfoot}><tr>
                <td colSpan={5} className={`${bang.tdB} text-center`}>TỔNG ({rows.length} dòng · {soHex} HEX){cur.cat ? ' · đã giới hạn 20.000 dòng' : ''}</td>
                <td className={bang.tdSo} />
                <td className={bang.tdSo}>{tr1(rows.reduce((s, r) => s + (r.gia_tri || 0), 0))}</td>
              </tr></tfoot>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
