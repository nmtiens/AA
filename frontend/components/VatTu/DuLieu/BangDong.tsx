import React, { useMemo, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, Columns3, Download } from 'lucide-react';
import { useToast } from '../../../context/ToastContext';
import { layHetDong, type KetQuaDong } from '../../../services/vtDuLieuApi';
import { ngayNam, so, soLuong } from '../../../utils/vatTuFormat';
import { BangVatTu, CuaSo, maMau, tenNhom, thongBaoLoi, urlVatTu, useLocVatTu, useTaiVatTu, xuatBang, type CotVt, type NhomSap, type ThamSo } from '../chung';
import { bangXuat, COT_MAC_DINH, cotDuoc, docCotLuu, DS_COT, sangCsv, type CotDl } from './cot';
import { KHOA_CUA_TT, nhanLoi, TEN_TT, TT } from './xuLy';

const CO_TRANG = 100;
// _3: 27/11/2026 lần 2 — mặc định còn 13 cột + Tiền còn lại; bản lưu cũ đọc lại theo mặc định mới
const KHOA_LUU = 'vt_du_lieu_cot_3';
const NUT = 'inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:border-slate-400 disabled:opacity-40 max-lg:min-h-[40px] mtb:!min-h-[40px]';

export type Dong = Record<string, unknown>;
const chu = (v: unknown) => (v === null || v === undefined ? '' : String(v));
const soHoac = (v: unknown): number | null => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));
const ngayO = (v: unknown) => (v ? ngayNam(String(v)) : '');
const maNcc = (v: unknown) => chu(v).split(' - ')[0];
/** Tiền còn lại (triệu): cột tienCon của máy chủ; máy chủ cũ chưa có cột thì tính SL còn lại ≥ 0 × đơn giá */
const tienCon = (r: Dong): number | null => {
  const t = soHoac(r.tienCon);
  if (t !== null) return t;
  const c = soHoac(r.conLai), g = soHoac(r.donGia);
  return c === null || g === null ? null : Math.max(c, 0) * g;
};

/** Tải .xlsx nhiều sheet (sheet đầu có lọc tự động) — SheetJS tải động */
const xuatNhieuSheet = async (tenFile: string, sheet: Array<[string, Array<Array<string | number | null>>]>) => {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  sheet.forEach(([ten, bang], j) => {
    const ws = XLSX.utils.aoa_to_sheet(bang);
    ws['!cols'] = (bang[0] ?? []).map((_, i) => ({ wch: Math.min(50, bang.slice(0, 300).reduce((m, h) => Math.max(m, String(h[i] ?? '').length), 6) + 2) }));
    if (j === 0 && bang.length > 1) ws['!autofilter'] = { ref: XLSX.utils.encode_range({ r: 0, c: 0 }, { r: bang.length - 1, c: bang[0].length - 1 }) };
    XLSX.utils.book_append_sheet(wb, ws, ten);
  });
  XLSX.writeFile(wb, tenFile, { compression: true });
};

export const NhanTt: React.FC<{ t: string }> = ({ t }) => (
  <span className="inline-flex items-center gap-1.5">
    <i aria-hidden className="h-[9px] w-[9px] shrink-0 rounded-full" style={{ background: maMau(KHOA_CUA_TT[t] ? TT[KHOA_CUA_TT[t]].mau : 'xam') }} />{TEN_TT[t] ?? t}
  </span>
);

/** Nội dung 1 ô bảng */
const oBang = (c: CotDl, r: Dong): ReactNode => {
  const v = r[c.k];
  switch (c.k) {
    case 'ma': return v ? chu(v) : <span className="font-semibold text-[#7B5CC4]">thiếu mã</span>;
    case 'tt': return <NhanTt t={chu(v)} />;
    case 'loi': { const t = nhanLoi(Number(v) || 0); return t ? <span className="text-[0.8125rem] font-semibold text-[#7B5CC4]">{t}</span> : ''; }
    case 'ct': return v ? chu(v) : '— Chưa có mã CT';
    case 'pr': case 'po': return v ? chu(v) : '—';
    case 'ncc': return v ? <span title={chu(v)}>{maNcc(v)}</span> : '—';
    case 'tuoi': return v === null || v === undefined ? '' : <span className={r.tt === 'chuaMua' && Number(v) > 14 ? 'font-bold text-[#D64545]' : ''}>{so(Number(v))}</span>;
    case 'tre': return v === null || v === undefined ? '' : <b className="text-[#D64545]">{so(Number(v))}</b>;
    case 'conLai': return Number(v) < 0 ? <b className="text-[#7B5CC4]">{soLuong(soHoac(v))}</b> : soLuong(soHoac(v));
    case 'line': return chu(v);
    case 'donGia': return v === null || v === undefined ? '' : so(soHoac(v), 3);
    case 'thanhTien': return v === null || v === undefined ? '' : so(soHoac(v), 1);
    case 'tienCon': { const t = tienCon(r); return t === null ? '' : t ? so(t, 1) : <span className="text-slate-400">0</span>; }
  }
  if (c.kieu === 'ngay') return ngayO(v);
  if (c.kieu === 'so') return soHoac(v) === null ? chu(v) : soLuong(soHoac(v));
  const s = chu(v);
  return s.length > 48 ? <span title={s}>{s.slice(0, 47)}…</span> : s;
};

/** Cửa sổ 1 dòng PR */
const CuaSoDong: React.FC<{ r: Dong; nhom: NhomSap[]; coGia: boolean; onDong: () => void }> = ({ r, nhom, coGia, onDong }) => {
  const { di, coView } = useLocVatTu();
  const ma = chu(r.ma), dvt = chu(r.dvt), co = Number(r.co) || 0;
  const loi = nhanLoi(co) || 'Không';
  const ngay = (v: unknown) => ngayO(v) || '—';
  const sl = (v: unknown) => (soHoac(v) === null ? '—' : `${soLuong(soHoac(v))} ${dvt}`);
  const o: Array<[string, ReactNode]> = [
    ['Trạng thái', <NhanTt key="tt" t={chu(r.tt)} />], ['PR / dòng', `${chu(r.pr) || '—'} / ${chu(r.line) || '—'}`], ['PO', chu(r.po) || '—'],
    ...(coGia ? [['NCC', chu(r.ncc) || '—'] as [string, ReactNode]] : []),
    ['Công trình (TrackingNo)', r.ct ? `${chu(r.ct)}${r.tenCt ? ` · ${chu(r.tenCt)}` : ''}` : '— Chưa có mã CT'], ['Nhóm SAP', tenNhom(nhom, chu(r.nhom))],
    ['Ngày PR', ngay(r.ngayPr)], ['Ngày cần', ngay(r.ngayCan)], ['Hạn giao', ngay(r.han)], ['Ngày thực tế về', ngay(r.ngayVe)],
    ['Tuổi PR', soHoac(r.tuoi) === null ? '—' : `${so(soHoac(r.tuoi))} ngày`], ['Số ngày trễ', soHoac(r.tre) === null ? '—' : `${so(soHoac(r.tre))} ngày`],
    ['SL yêu cầu', sl(r.yc)], ['SL đã nhận', sl(r.nhan)], ['SL còn lại', sl(r.conLai)],
    ...(coGia ? [['Đơn giá (triệu đ)', so(soHoac(r.donGia), 3)], ['Thành tiền theo SL yêu cầu (triệu đ)', so(soHoac(r.thanhTien), 1)],
      ['Tiền còn lại (triệu đ)', so(tienCon(r), 1)]] as Array<[string, ReactNode]> : []),
    ['Lỗi dữ liệu', loi],
    ...([['Tình trạng PO', 'ttPo'], ['Ghi chú tình trạng PO', 'ghiChuPo'], ['Ghi chú Team PR', 'teamNote'], ['Item note PR', 'itemNote'],
      ['Mã nhà máy', 'maNm'], ['Người yêu cầu', 'nguoiYc'], ['Người tạo', 'nguoiTao']] as const)
      .filter(([, k]) => r[k]).map(([t, k]): [string, ReactNode] => [t, chu(r[k])]),
  ];
  const nut = 'rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-sm font-semibold text-slate-700 hover:border-slate-400 max-lg:min-h-[40px] mtb:!min-h-[40px]';
  return (
    <CuaSo tieuDe={`${ma ? `${ma} · ` : ''}${chu(r.ten)}`} onDong={onDong}>
      <table className="w-full text-sm"><tbody>
        {o.map(([a, b]) => <tr key={a} className="border-b border-slate-100"><td className="w-[220px] py-1.5 pr-3 align-top text-slate-500">{a}</td><td className="whitespace-pre-wrap break-words py-1.5">{b}</td></tr>)}
      </tbody></table>
      {ma && (
        <div className="mt-3 flex flex-wrap gap-1.5">
          {coView(1) && <button type="button" className={nut} onClick={() => di(1, { ma }, false)}>Hồ sơ mã →</button>}
          {coView(2) && <button type="button" className={nut} onClick={() => di(2, { ma, nhom: chu(r.nhom), tab: r.tt === 'chuaMua' ? 'dat' : 've' })}>Đặt – Mua →</button>}
          {coView(3) && <button type="button" className={nut} onClick={() => di(3, { ma, tab: 'ma' }, false)}>Tiêu hao →</button>}
        </div>
      )}
    </CuaSo>
  );
};

const CuaSoCot: React.FC<{ ds: CotDl[]; hien: string[]; onDat: (k: string[]) => void; onDong: () => void }> = ({ ds, hien, onDat, onDong }) => (
  <CuaSo tieuDe="Chọn cột" phu="Cột chọn ở đây cũng là cột khi xuất Excel / CSV. Lưu riêng trên trình duyệt này." onDong={onDong}>
    <div className="mb-3 flex flex-wrap gap-1.5">
      <button type="button" className={NUT} onClick={() => onDat(ds.map(c => c.k))}>Hiện tất cả</button>
      <button type="button" className={NUT} onClick={() => onDat(COT_MAC_DINH)}>Về mặc định</button>
    </div>
    <div className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">
      {ds.map(c => (
        <label key={c.k} className="flex min-h-[40px] items-center gap-2 text-sm">
          <input type="checkbox" checked={hien.includes(c.k)} onChange={e => {
            const moi = e.target.checked ? [...hien, c.k] : hien.filter(k => k !== c.k);
            if (moi.some(k => ds.some(x => x.k === k))) onDat(moi);
          }} />{c.ten}
        </label>
      ))}
    </div>
  </CuaSo>
);

/** Bảng TOÀN BỘ dòng theo bộ lọc: phân trang / sắp xếp ở máy chủ, chọn cột, xuất file */
export const BangDong: React.FC<{
  q: ThamSo; coGia: boolean; nhom: NhomSap[]; anHuy: boolean;
  /** Ghi vào sheet "Bộ lọc" của file Excel: [mục, giá trị] */
  moTaLoc?: Array<[string, string]>;
  tieuDe?: string;
}> = ({ q, coGia, nhom, anHuy, moTaLoc = [], tieuDe }) => {
  const { showToast } = useToast();
  // Mặc định: dòng treo nhiều tiền nhất; không có quyền giá thì dòng trễ lâu nhất (máy chủ xếp tiếp theo tuổi PR)
  const [sapChon, datSap] = useState<{ k: string; giam: boolean }>({ k: coGia ? 'tienCon' : 'tre', giam: true });
  const [tr, datTr] = useState({ khoa: '', trang: 1 });
  const [mo, datMo] = useState<Dong | null>(null);
  const [chonCot, datChonCot] = useState(false);
  const [xuat, datXuat] = useState<string | null>(null);
  const [hien, datHien] = useState<string[]>(() => { try { return docCotLuu(localStorage.getItem(KHOA_LUU)); } catch { return COT_MAC_DINH; } });
  const luuCot = (k: string[]) => {
    datHien(k);
    try { localStorage.setItem(KHOA_LUU, JSON.stringify(k)); } catch { /* trình duyệt chặn lưu: chỉ giữ trong phiên */ }
  };
  const ds = cotDuoc(coGia);
  // Cột đang xếp không được xem (quyền giá vừa bị gỡ) => xếp theo số ngày trễ
  const sap = useMemo(() => (!coGia && DS_COT.some(c => c.gia && c.k === sapChon.k) ? { k: 'tre', giam: true } : sapChon), [coGia, sapChon]);
  const loc = useMemo<ThamSo>(() => ({ ...q, sap: sap.k, chieu: sap.giam ? 'giam' : 'tang' }), [q, sap]);
  const khoa = JSON.stringify(loc);
  const trang = tr.khoa === khoa ? tr.trang : 1; // đổi bộ lọc / cách xếp => về trang 1
  const { du, dangTai, loi, taiLai } = useTaiVatTu<KetQuaDong>(urlVatTu('du-lieu/dong', { ...loc, co: CO_TRANG, trang }));
  const dong = useMemo<Dong[]>(() => (du ? du.dong.map(d => Object.fromEntries(du.cot.map((c, i) => [c, d[i]]))) : []), [du]);
  const homNay = du?.homNay ?? '';
  // Đã lưu toàn cột không được xem => dùng cột mặc định
  const cotChon = ds.filter(c => hien.includes(c.k)), cotHien = cotChon.length ? cotChon : ds.filter(c => !c.an);
  const tong = du?.tong ?? 0, trangHien = du?.trang ?? trang, soTrang = Math.max(1, Math.ceil(tong / CO_TRANG));

  const xep = (c: CotDl) => datSap(s => (s.k === c.k ? { k: c.k, giam: !s.giam } : { k: c.k, giam: c.kieu !== 'chu' }));
  const cot: CotVt<Dong>[] = cotHien.map(c => ({
    ten: (
      <button type="button" onClick={() => xep(c)} className="whitespace-nowrap font-bold hover:underline max-lg:py-2.5 mtb:py-2.5" aria-label={`Xếp theo ${c.ten}${sap.k === c.k ? (sap.giam ? ', đang giảm dần' : ', đang tăng dần') : ''}`}>
        {c.ten}{c.kieu === 'tien' ? ' (triệu đ)' : ''}{sap.k === c.k ? (sap.giam ? ' ▼' : ' ▲') : ''}
      </button>
    ),
    so: c.kieu !== 'chu', f: r => oBang(c, r), // Trạng thái xuống dòng được (tên dài nhất "Đang về đúng hẹn (đã về một phần)") cho bảng đỡ rộng
    lop: ['ma', 'pr', 'po', 'ncc', 'ct'].includes(c.k) ? 'whitespace-nowrap' : c.k === 'ten' ? 'min-w-[220px]' : c.k === 'tt' ? 'min-w-[150px]' : '',
  }));

  const xuatFile = async (kieu: 'xlsx' | 'csv') => {
    if (xuat) return;
    datXuat('Đang lấy dữ liệu…');
    try {
      const d = await layHetDong(loc, cotHien.map(c => c.k), (x, t) => datXuat(`Đang lấy ${so(x)} / ${so(t)} dòng…`));
      const b = bangXuat(cotHien, d, TEN_TT, m => tenNhom(nhom, m), co => nhanLoi(co, coGia));
      const ten = `du-lieu-pr-po_${homNay}.${kieu}`;
      if (kieu === 'csv') {
        const url = URL.createObjectURL(new Blob([String.fromCharCode(0xFEFF) + sangCsv(b)], { type: 'text/csv;charset=utf-8;' }));
        const a = document.createElement('a');
        a.href = url; a.download = ten;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 10000);
      } else if (moTaLoc.length) {
        await xuatNhieuSheet(ten, [['Dữ liệu PR PO', b], ['Bộ lọc', [['Mục', 'Giá trị'], ...moTaLoc, ['Số dòng', d.length], ['Xuất lúc', new Date().toLocaleString('vi-VN')]]]]);
      } else await xuatBang(ten, 'Dữ liệu PR PO', b);
    } catch (e) {
      console.error('Lỗi xuất Dữ liệu PR/PO:', e);
      showToast(thongBaoLoi(e), 'error');
    } finally {
      datXuat(null);
    }
  };
  const den = (t: number) => datTr({ khoa, trang: Math.min(soTrang, Math.max(1, t)) });

  return (
    <>
      <BangVatTu<Dong>
        key={trang}
        tieuDe={!du ? (loi ? 'Chưa tải được các dòng PR/PO' : 'Đang tải các dòng PR/PO…') : tong ? (tieuDe ?? `${so(tong)} dòng PR/PO theo bộ lọc`) : 'Không có dòng PR nào theo bộ lọc'}
        nguon="Bấm dòng để xem chi tiết."
        chuThich={`${so(tong)} dòng theo bộ lọc, ${CO_TRANG} dòng mỗi trang${du ? `, ${so(du.soMa)} mã. Tuổi PR và ngày trễ tính tới ${ngayNam(homNay)}` : ''}. Bấm tên cột để xếp; mặc định xếp theo ${coGia ? 'tiền còn lại (SL còn lại × đơn giá)' : 'số ngày trễ, rồi tuổi PR'}. File Excel có thêm sheet "Bộ lọc".${coGia ? ' Cột NCC ghi mã, rê chuột để xem tên.' : ''}`}
        dau={(
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className={NUT} onClick={() => datChonCot(true)}><Columns3 size={15} aria-hidden />Chọn cột ({cotHien.length}/{ds.length})</button>
            <button type="button" className={NUT} disabled={!tong || !!xuat} onClick={() => void xuatFile('xlsx')}><Download size={15} aria-hidden />Excel</button>
            <button type="button" className={NUT} disabled={!tong || !!xuat} onClick={() => void xuatFile('csv')}><Download size={15} aria-hidden />CSV</button>
            <span role="status" className="text-xs text-slate-500">{xuat ?? (dangTai ? 'Đang tải…' : '')}</span>
            {loi && <span role="alert" className="text-sm text-red-700">{loi} <button type="button" className="font-semibold underline" onClick={taiLai}>Thử lại</button></span>}
          </div>
        )}
        cuoi={soTrang > 1 && (
          <div className="flex flex-wrap items-center gap-2 text-sm text-slate-700">
            <button type="button" className={NUT} disabled={trang <= 1} onClick={() => den(trang - 1)} aria-label="Trang trước"><ChevronLeft size={15} /></button>
            <span>Trang <input key={trang} type="number" min={1} max={soTrang} defaultValue={trang} aria-label="Số trang"
              onKeyDown={e => { if (e.key === 'Enter') den(Math.floor(Number(e.currentTarget.value)) || 1); }}
              onBlur={e => { const t = Math.floor(Number(e.target.value)); if (t && t !== trang) den(t); }} className="w-[72px] rounded-lg border border-slate-200 px-2 py-1 text-center" /> / {so(soTrang)}</span>
            <button type="button" className={NUT} disabled={trang >= soTrang} onClick={() => den(trang + 1)} aria-label="Trang sau"><ChevronRight size={15} /></button>
            <span className="text-slate-500">dòng {so((trangHien - 1) * CO_TRANG + 1)}–{so(Math.min(tong, trangHien * CO_TRANG))} / {so(tong)}</span>
          </div>
        )}
        cot={cot} dong={dong} khoa={r => chu(r.id)} bam={datMo} trong={dangTai ? 'Đang tải…' : loi ? 'Chưa tải được.' : anHuy ? 'Không có dòng nào theo bộ lọc. Dòng HỦY đang ẩn: bật "HỦY" ở thanh lọc để xem.' : undefined}
      />
      {mo && <CuaSoDong r={mo} nhom={nhom} coGia={coGia} onDong={() => datMo(null)} />}
      {chonCot && <CuaSoCot ds={ds} hien={hien} onDat={luuCot} onDong={() => datChonCot(false)} />}
    </>
  );
};
