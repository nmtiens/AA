import React, { useEffect, useRef, useState, type FormEvent } from 'react';
import { ChevronLeft, ChevronRight, Download, Search } from 'lucide-react';
import type { ChuaCoTH, ChungTuTH } from '../../../services/vtTieuHaoApi';
import { useToast } from '../../../context/ToastContext';
import { so, soLuong } from '../../../utils/vatTuFormat';
import { tenFileAnToan } from '../xuLyDatMua';
import { bangExcelChungTu, chuOChungTu, cotChungTuHien } from '../xuLyTieuHao';
import { BangTran, CuaSo, DangTai, goiVatTu, LoiTai, urlVatTu, useTaiVatTu, xuatBang, type CotVt } from '../chung';
import type { SoDo, YcChungTu } from './xuLy';

// Danh sách chứng từ của 1 ô số (CuaSoChungTu của trang cũ TieuHao.tsx) + nút Xuất Excel của view 3
const CO_TRANG = 200;
/** Excel tải từng lượt (giới hạn cỡ trả của Vercel), tối đa ngần này dòng */
const CO_LUOT = 4000;
const CO_EXCEL = 60000;
const NUT = 'inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50';

/** onXuat nhận hàm báo tiến độ; trả chữ = thông báo sau khi xuất (vd file bị cắt) */
export const NutExcel: React.FC<{ onXuat: (bao: (chu: string) => void) => Promise<string | void>; tat?: boolean }> = ({ onXuat, tat }) => {
  const [dang, datDang] = useState<string | null>(null);
  const { showToast } = useToast();
  const bam = async () => {
    datDang('');
    try {
      const chu = await onXuat(datDang);
      if (chu) showToast(chu, 'info');
    } catch (e) {
      console.error('Lỗi xuất Excel Tiêu hao:', e);
      showToast('Không xuất được file Excel, hãy thử lại', 'error');
    } finally { datDang(null); }
  };
  return (
    <button type="button" className={NUT} disabled={tat || dang !== null} onClick={() => void bam()}>
      <Download size={15} aria-hidden />{dang === null ? 'Xuất Excel' : `Đang xuất… ${dang}`}
    </button>
  );
};

/** Ô tìm: Enter hoặc nút kính lúp */
export const OTim: React.FC<{ dau?: string; nhac: string; onTim: (q: string) => void }> = ({ dau = '', nhac, onTim }) => {
  const [q, datQ] = useState(dau);
  const gui = (e: FormEvent) => { e.preventDefault(); onTim(q.trim()); };
  return (
    <form role="search" onSubmit={gui} className="flex min-w-0 max-w-full items-center rounded-lg border border-slate-300 bg-white focus-within:border-slate-500">
      <input type="search" value={q} maxLength={200} aria-label={nhac} placeholder={nhac} onChange={e => datQ(e.target.value)}
        className="min-h-10 w-64 min-w-0 rounded-lg px-3 text-sm outline-none [@media(pointer:coarse)]:text-base" />
      <button type="submit" aria-label="Tìm" className="inline-flex min-h-10 min-w-10 items-center justify-center text-slate-500 hover:text-slate-900"><Search size={16} aria-hidden /></button>
    </form>
  );
};

type Dong = ChungTuTH['dong'][number];
export const CuaChungTu: React.FC<{ yc: YcChungTu; sd: SoDo; onDong: () => void }> = ({ yc, sd, onDong }) => {
  const [trang, datTrang] = useState(1);
  const [q, datQ] = useState(String(yc.loc.q ?? ''));
  const { showToast } = useToast();
  const loc = { ...yc.loc, q: q || undefined };
  const url = (t: number) => urlVatTu('v3/chung-tu', { ...loc, trang: t, co: CO_TRANG });
  // Trang 1 giữ suốt: tổng của mọi dòng chỉ trả ở trang 1
  const t1 = useTaiVatTu<ChungTuTH | ChuaCoTH>(url(1));
  const tn = useTaiVatTu<ChungTuTH | ChuaCoTH>(trang > 1 ? url(trang) : null);
  const t = trang > 1 ? tn : t1;
  const dau = t1.du && !t1.du.chuaCo && !t1.dangTai ? t1.du : null, du = t.du && !t.du.chuaCo ? t.du : null;
  const coGia = sd.coGia && dau?.coGia === true, soTrang = dau ? Math.max(1, Math.ceil(dau.tong / CO_TRANG)) : 1;
  const con = useRef(true);
  useEffect(() => { con.current = true; return () => { con.current = false; }; }, []);

  const xuat = async (bao: (chu: string) => void): Promise<string | void> => {
    const ds: Dong[] = [];
    let tong = 0, gia = false, ngay = '';
    for (let i = 1; i === 1 || ds.length < Math.min(tong, CO_EXCEL); i++) {
      const x = await goiVatTu<ChungTuTH | ChuaCoTH>('v3/chung-tu', { ...loc, trang: i, co: CO_LUOT });
      if (!con.current) return; // đã đóng cửa sổ
      if (x.chuaCo || (i > 1 && x.tong !== tong) || (!x.dong.length && x.tong > 0)) throw new Error('Dữ liệu vừa đổi trong lúc xuất');
      tong = x.tong; gia = x.coGia; ngay = x.homNay;
      ds.push(...x.dong);
      if (tong > CO_LUOT) bao(`${so(ds.length)}/${so(Math.min(tong, CO_EXCEL))}`);
    }
    await xuatBang(`tieu-hao_${tenFileAnToan(yc.tieuDe)}_${ngay}.xlsx`, 'Chứng từ xuất', bangExcelChungTu(ds, gia));
    if (tong > ds.length) return `File chỉ có ${so(ds.length)} / ${so(tong)} dòng đầu, hãy lọc bớt để lấy đủ`;
  };
  const tim = (x: string) => {
    if (yc.loc.q && !x) { showToast('Nhập HEX, lệnh, mã hoặc tên cần tìm', 'info'); return; }
    datTrang(1);
    datQ(x);
  };
  const cot: CotVt<Dong>[] = [
    { ten: 'STT', so: true, f: (_, i) => (trang - 1) * CO_TRANG + i + 1 },
    ...cotChungTuHien(coGia).map((c): CotVt<Dong> => ({
      ten: c.nhan, so: c.kieu !== 'chu' && c.kieu !== 'nhomSp', lop: c.rong,
      f: d => {
        const chu = chuOChungTu(c, d);
        if ((c.kieu === 'so' || c.kieu === 'tien') && Number(d[c.khoa]) < 0) return <span className="text-emerald-700">{chu}</span>;
        return c.kieu === 'mvt' && d.mvt === 'Z14' ? <span className="text-rose-700">{chu}</span> : chu;
      },
    })),
  ];
  const phu = dau && [
    `${so(dau.tong)} dòng chứng từ`, ...(coGia && dau.tongGt !== null ? [sd.f(dau.tongGt)] : []),
    ...(dau.tongSl !== null ? [`SL ${soLuong(dau.tongSl)} ${dau.dong[0]?.dvt ?? ''}`] : []), 'số âm = hoàn trả',
  ].join(' · ');
  return (
    <CuaSo tieuDe={q && q !== yc.loc.q ? `${yc.tieuDe} · tìm ${q}` : yc.tieuDe} phu={phu} onDong={onDong} lon>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <OTim dau={q} nhac="HEX, lệnh SX, số chứng từ, mã, tên" onTim={tim} />
        <NutExcel onXuat={xuat} tat={!dau?.tong} />
        {soTrang > 1 && (
          <span className="ml-auto inline-flex items-center gap-1.5 text-sm">
            <button type="button" aria-label="Trang trước" className={NUT} disabled={trang <= 1 || t.dangTai} onClick={() => datTrang(trang - 1)}><ChevronLeft size={16} /></button>
            {so(trang)} / {so(soTrang)}
            <button type="button" aria-label="Trang sau" className={NUT} disabled={trang >= soTrang || t.dangTai} onClick={() => datTrang(trang + 1)}><ChevronRight size={16} /></button>
          </span>
        )}
      </div>
      {t.loi ? <LoiTai chu={t.loi} onThuLai={t.taiLai} /> : t.dangTai || !du ? <DangTai />
        : <BangTran cao="" cot={cot} dong={du.dong} khoa={(_, i) => i} trong="Không có chứng từ nào." />}
    </CuaSo>
  );
};
