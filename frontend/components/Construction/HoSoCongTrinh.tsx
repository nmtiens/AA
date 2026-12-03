import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useOCay } from '../shared/oCaySidebar';
import { ResponsiveContainer, ComposedChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid, ReferenceLine, Customized } from 'recharts';
import { ChevronDown, ChevronRight, FileText, Folder, FolderOpen } from 'lucide-react';
import { API_BASE_URL } from '../../services/dataService';
import { useMocBang } from '../../hooks/useMocBang';
import SearchableSelect from '../Dashboard/components/Dashboards/SearchableSelect';
import { parseNvlStatus, nvlLinePending, type NvlStatusLine } from '../../utils/nvlParse';
import { CuaSoKho, type LoaiKho } from './CuaSoKho';
import { CuaSoSoSanhThang } from './CuaSoSoSanhThang';
import { CuaSoBanVe } from './CuaSoBanVe';
import { CONG_DOAN_BOT, TEN_CONG_DOAN_BOT } from './core/botCongDoan';
import { dungChiMuc, ghepBanVe, type MucGhep, type MucLuc } from './core/ghepBanVe';
import { docMoc, keHoachCu } from './core/soSanhThang';
import { AnhNoiBoImg, XemAnhNoiBo } from '../BanVatTu/AnhNoiBo';
import type { AnhNoiBo } from '../../services/banVatTuApi';
import * as bang from '../shared/bangBaoCao';
import { BangNhe, ConThieu, DaiSo, Khoi, NutLoc, Trong, XemThem, chuSac, type CotNhe, type Sac } from './hoSoKhung';
import { LocNhieu } from '../shared/LocNhieu';
import { batTatLoc, khopLoc } from './core/locChon';
import { fileRac, khongXemTruoc, linkTai, pdfCungBo } from './core/fileDrive';
import { chuHan, hanVatTu, soNgayToiVn, tinhViec, type MucHoSo } from './core/hoSoViec';
import { nhanNhomSP, NHAN_KHU_VUC_SX } from '../../utils/nhanHienThi';

// ============================================================================
// HỒ SƠ CÔNG TRÌNH (người dùng 20/11/2026) — 1 công trình theo cây mục:
//   1 Tổng quan · 2 Concept · 3 Vật liệu · 4 Masterplan · 5 BOP, BOM, BOT · 6 Biên bản họp · 7 Rủi ro — mỗi mục 1 tab (thiết kế Figma
//   25/11/2026), đầu trang ghim: tên công trình, PM, PC, BOT + dải tab có chấm màu.
// Số từ GET /api/ho-so-cong-trinh/:ma (backend/src/routes/hoSoCongTrinh.ts). Tiền DB = triệu đồng => hiện tỷ;
// PR (vat_tu.thanh_tien) = đồng. Mục chưa có dữ liệu trong app (Concept, Biên bản họp) ghi rõ nguồn đang nằm ở đâu.
// ============================================================================

type Nguoi = { ten: string; n: number };
interface HoSo {
  ma: string;
  thongTin: {
    ten: string; khachHang: string | null; khuVuc: string | null; nhomCt: string | null; tinhTrangDuAn: string | null;
    botDuAn: string | null; botDuAnKhnk: string | null; nhanTuPm: string | null; nhanTuPmCuoi: string | null;
    soHex: number; giaTri: number; daNhapHm: number; tinhPhieu: number; pm: Nguoi[]; pc: Nguoi[];
    ipo: { ipo: string; soHex: number; giaTri: number }[];
    kho: { nhap: number; xuat: number; ton: number; ngayTon: string | null;
      /** dòng xuất có SL mà thành tiền 0 */ xuatKhongGia?: number;
      /** phiếu nhập có SL mà thành tiền 0 (vd điều chỉnh tem từ HEX công trình khác): số dòng, HEX, giá trị ước theo tồn các HEX đó (triệu) */
      nhapKhongGia?: { so: number; hex: string[]; uoc: number } };
  };
  masterplan: {
    khsx: { loai: string; nam: number; thang: number; tuan: number | null; soHex: number; giaTri: number }[];
    khsxDong?: KhsxDong[];
    nhapTheoThang: { thang: string; giaTri: number; soHex: number }[];
    khnk: { nhan: string; v: number }[];
    /** công trình có dòng trong sheet KHNK đang nạp không; sheetKhnk = tên sheet (vd '2027') */
    coDongKhnk?: boolean; sheetKhnk?: string | null;
    tkbv: { tt: string; soHex: number; tu: string | null; den: string | null }[];
  };
  bopBomBot: {
    bop: { bop: string; soHex: number; giaTri: number; conLai: number }[];
    bom: { vatLieu: number; hex: number; napLuc?: string | null };
    bot: { canGiaoTu: string | null; canGiaoDen: string | null; soHex: number; conLai: number };
    botCongDoan: { congDoan: string; soHex: number; tu: string | null; den: string | null }[];
  };
  vatLieu: {
    coGia: boolean;
    pr: { tt: string; soDong: number; soPr: number; coGia: number; thanhTien: number | null }[];
    prTong: number;
    /** số dòng PR route /:ma/pr trả (tối đa 500) — dòng PR tải sau bằng usePrDong */
    prSoTai: number;
    /** dòng PR còn lại > 0 (trong prSoTai dòng) gộp theo trạng thái + ngày dự kiến về => đếm "PR quá ngày về" khi chưa tải dòng */
    prMo: { tt: string | null; ngay: string | null; n: number }[];
    /** ảnh vật liệu (ban_vt_anh): theo mã SAP / theo code VL của chính công trình */
    anhTheoMa?: Record<string, AnhNoiBo[]>;
    anhTheoCode?: Record<string, AnhNoiBo[]>;
    /** danh mục vật liệu sheet 03_MATERIALS (tool nap_danh_muc_vl.py); null = chưa nạp */
    danhMuc?: { rows: DongVl[]; file: { ten_file: string; sua_luc: string; nap_luc: string; loi: string | null } | null } | null;
    tonKhoVt: { ngay: string; ma_vat_tu: string; ten_vat_tu: string; nhom_vat_tu: string; so_luong: number; dvt: string; gia_tri: number | null }[];
  };
  ruiRo: { nvl: Record<string, string | null>[]; vuongMac: Record<string, string | number | boolean | null>[] };
  /** Thư mục dự án trên Drive (tool quet_tai_lieu_ct.py): gốc + số file từng nhóm NHOM_TL (đếm ở máy chủ); danh sách file tải sau
   *  bằng useFilesTl (route /:ma/tai-lieu, 28/11/2026: 525 file CT26-041 = 202 KB). null = chưa nạp */
  taiLieu: { thuMuc: string | null; driveId: string | null; quetLuc: string | null; soFile: Record<string, number> } | null;
  /** Mỗi HEX 1 dòng (IPO / BOP / phân loại / ĐVT / tình trạng phiếu / BOP-M2 / ngày cần giao PC) — dựng 3 pivot mục 5 */
  hangMuc: HangMuc[];
  /** Ý biên bản họp gắn với công trình (tool nap_bien_ban_hop.py); null = chưa nạp */
  bienBanHop: BienBan[] | null;
}
interface BienBan { loai: string; ngay: string | null; ten_file: string; drive_id: string | null; y_id: string; chu_de: string | null;
  noi_dung: string | null; de_xuat: string | null; nguoi: string | null; han: string | null; khop: string | null }
interface HangMuc { hex: string; ipo: string; bop: string; pl: string; dvt: string; phieu: string; bom: string; ngay_giao: string | null;
  ten: string | null; pc: string | null; xuong: string | null; tri_gia: number; da_nhap: number; tinh_phieu: number;
  /** IPO theo bảng sản xuất (PRODUCTION STATUS); ipo ở trên ưu tiên file công trình */ ipo_ps?: string;
  /** BOP-M2 theo nhóm vật liệu { 'GỖ': 'M008', … } (cột 'BOP-M2 <nhóm>' sheet 02, nạp bằng nap_bop_m2.py) */ bom_nhom?: Record<string, string> | null }
interface TaiLieu { duongDan: string; nhom: string; ten: string; laThuMuc: boolean; driveId: string | null; mime: string | null; kichThuoc: number | null; sua: string | null }
const linkDrive = (id: string | null, thuMuc = false) => (id ? (thuMuc ? `https://drive.google.com/drive/folders/${id}` : `https://drive.google.com/open?id=${id}`) : null);
/** Xem ngay trong app (người dùng 20/11/2026): file => trang xem trước của Drive, thư mục => danh sách nhúng.
 *  Cần đăng nhập tài khoản Google có quyền vào Shared Drive (như xem ảnh QC). */
type Xem = { id: string; ten: string; thuMuc: boolean; /** file CAD: PDF cùng bộ để mở thay */ pdf?: { trungTen: boolean; ds: { id: string; ten: string; duongDan: string }[] }; /** đang xem PDF thay cho file này */ tu?: Xem;
  /** Thư mục dự án: đường dẫn đang mở + mọi file của dự án => duyệt ngay trong app (Drive nhúng không cho vào thư mục con) */
  duong?: string; files?: TaiLieu[]; /** thư mục: đang tải / không tải được danh sách file */ dangTai?: boolean; loiTai?: boolean };
let moXemToanCuc: React.Dispatch<React.SetStateAction<Xem | null>> | null = null;
const xemTrongApp = (x: Xem | ((cu: Xem | null) => Xem | null)) => moXemToanCuc?.(x);
const CuaSoXem = () => {
  const [x, setX] = useState<Xem | null>(null);
  useEffect(() => { moXemToanCuc = setX; return () => { moXemToanCuc = null; }; }, []);
  useEffect(() => {
    if (!x) return;
    // mở chồng lên cửa sổ danh sách: Esc chỉ đóng cửa sổ này
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); setX(null); } };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [x]);
  if (!x) return null;
  if (x.thuMuc && (x.files || x.dangTai || x.loiTai)) return <DuyetThuMuc x={x} setX={setX} />;
  const src = x.thuMuc ? `https://drive.google.com/embeddedfolderview?id=${x.id}#list` : `https://drive.google.com/file/d/${x.id}/preview`;
  return (
    <div data-xem-file className="fixed inset-0 z-[9995] flex items-center justify-center bg-slate-900/50 p-2 sm:p-4" onClick={() => setX(null)}>
      <div className="flex h-[94vh] w-[96vw] flex-col overflow-hidden rounded-xl bg-white shadow-xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-3 border-b border-slate-200 px-4 py-2.5">
          {x.tu && <button type="button" onClick={() => setX(x.tu ?? null)} className="shrink-0 rounded-lg border border-slate-300 px-3 py-1 text-sm font-semibold text-slate-700 hover:bg-slate-50">← {x.tu.ten.length > 32 ? `${x.tu.ten.slice(0, 32)}…` : x.tu.ten}</button>}
          <p className="min-w-0 flex-1 truncate font-semibold text-slate-900" title={x.ten}>{x.thuMuc ? '📁 ' : ''}{x.ten}</p>
          <a href={linkDrive(x.id, x.thuMuc) ?? undefined} target="_blank" rel="noreferrer" className="shrink-0 rounded-lg border border-slate-300 px-3 py-1 text-sm font-semibold text-slate-700 hover:bg-slate-50">Mở trên Drive ↗</a>
          <button type="button" onClick={() => setX(null)} className="shrink-0 rounded-lg px-2 py-1 text-xl leading-none text-slate-500 hover:bg-slate-100" aria-label="Đóng">×</button>
        </div>
        {!x.thuMuc && khongXemTruoc(x.ten) ? (
          <div className="min-h-0 flex-1 overflow-y-auto bg-slate-50 px-4 py-8">
            <div className="mx-auto max-w-3xl rounded-xl border border-slate-200 bg-white px-6 py-5">
              <p className="text-lg font-bold text-slate-900">File {/\.(dwg|dxf)$/i.test(x.ten) ? 'CAD' : 'này'} không xem trực tiếp được</p>
              {x.pdf?.ds.length ? (<>
                <p className="mt-1 text-slate-600">{x.pdf.trungTen ? 'Có bản PDF cùng tên:' : 'Không có PDF cùng tên. Các PDF nằm cùng bộ bản vẽ:'}</p>
                <ul className="mt-2 divide-y divide-slate-100">
                  {x.pdf.ds.map(f => (
                    <li key={f.id}>
                      <button type="button" onClick={() => setX({ id: f.id, ten: f.ten, thuMuc: false, tu: x })} title={f.duongDan} className="block w-full rounded-lg px-3 py-2.5 text-left hover:bg-slate-50">
                        <span className="block font-semibold text-blue-700">{f.ten}</span>
                        <span className="block truncate text-sm text-slate-500">{f.duongDan.split('/').slice(-3, -1).join(' / ')}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              </>) : <p className="mt-1 text-slate-600">Không tìm thấy bản PDF nào cùng bộ. Tải file về để mở bằng phần mềm trên máy.</p>}
              <div className="mt-4 flex flex-wrap gap-3">
                <a href={linkTai(x.id)} target="_blank" rel="noreferrer" className="rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white hover:bg-slate-700">Tải file gốc</a>
              </div>
            </div>
          </div>
        ) : <iframe key={src} src={src} title={x.ten} className="min-h-0 flex-1 bg-slate-50" allow="autoplay" />}
        <p className="border-t border-slate-100 px-4 py-1.5 text-xs text-slate-500">Không hiện nội dung? Đăng nhập Google bằng tài khoản có quyền vào Shared Drive, hoặc bấm “Mở trên Drive”.</p>
      </div>
    </div>
  );
};
/** Bấm số trên trang (người dùng 20/11/2026) => cửa sổ danh sách hạng mục (HEX) của đúng ô đó */
type DsHex = { tieuDe: string; dong: HangMuc[]; ipoPs?: boolean };
let moDsHexToanCuc: ((x: DsHex) => void) | null = null;
const moDsHex = (tieuDe: string, dong: HangMuc[], ipoPs = false) => moDsHexToanCuc?.({ tieuDe, dong, ipoPs });
const trieu1 = (v: number) => (Math.abs(v) < 0.05 ? '' : v.toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
type CtDs = { ma: string; ten: string; pm: string | null; pcs: string[]; soHex: number; giaTri: number; bot: string | null };
const tenGonCt = (x: { ma: string; ten: string }) => x.ten.replace(new RegExp(`[_\\s-]*${x.ma}\\s*$`), '');
/** Các công trình PC đang theo (người dùng 20/11/2026) — bấm 1 công trình => cả trang chuyển sang công trình đó. */
const CuaSoCtPc = ({ pc, ds, ma, onChon, onClose }: { pc: string; ds: CtDs[]; ma: string; onChon: (m: string) => void; onClose: () => void }) => {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  const dong = ds.filter(x => x.pcs.includes(pc)).sort((p1, p2) => Number(!p1.ma.startsWith('CT')) - Number(!p2.ma.startsWith('CT')));   // CT lên trước
  return (
    <div className={bang.cuaSoNen} onClick={onClose}>
      <div className={`${bang.cuaSoKhung} !max-w-4xl`} onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-3">
          <p className="min-w-0 flex-1 text-lg font-bold text-slate-900">Công trình PC {pc} đang theo <span className="text-sm font-medium text-slate-500">· {dong.length} công trình · bấm để chuyển sang</span></p>
          <button type="button" onClick={onClose} className="rounded-lg px-2 py-1 text-xl leading-none text-slate-500 hover:bg-slate-100" aria-label="Đóng">×</button>
        </div>
        <div className={`${bang.khung} min-h-0 flex-1`}>
          <table className={`${bang.table} ${bang.cuaSoBang}`}>
            <thead className={bang.thead}><tr>
              {['STT', 'Mã', 'Công trình', 'Hạng mục', 'Giá trị (tỷ)', 'BOT dự án'].map(h => <th key={h} className={`${bang.thC} whitespace-nowrap`}>{h}</th>)}
            </tr></thead>
            <tbody>{dong.map((x, i) => (
              <tr key={x.ma} onClick={() => onChon(x.ma)} className={`cursor-pointer ${x.ma === ma ? 'bg-blue-50 font-semibold' : 'hover:bg-slate-50'}`}>
                <td className={bang.tdSo}>{i + 1}</td>
                <td className={`${bang.tdSo} whitespace-nowrap text-blue-700`}>{x.ma}</td>
                <td className={`${bang.tdB} min-w-[18rem]`}>{tenGonCt(x)}</td>
                <td className={bang.tdSo}>{x.soHex}</td>
                <td className={bang.tdSo}>{ty(x.giaTri)}</td>
                <td className={bang.tdSo}>{x.bot ? ngay(x.bot.slice(0, 10)) : ''}</td>
              </tr>))}</tbody>
          </table>
        </div>
      </div>
    </div>
  );
};

type CotDsHex = 'hex' | 'ten' | 'ipo' | 'ipo_ps' | 'pl' | 'xuong' | 'bop' | 'bom' | 'ngay_giao' | 'phieu' | 'tri_gia' | 'tinh_phieu' | 'da_nhap';
const CuaSoDsHex = () => {
  const [x, setX] = useState<DsHex | null>(null);
  const [tim, setTim] = useState('');
  // Bấm tiêu đề cột để sắp xếp (bấm lại đổi chiều); mặc định trị giá lớn trước
  const [sx, setSx] = useState<{ k: CotDsHex; giam: boolean }>({ k: 'tri_gia', giam: true });
  useEffect(() => { moDsHexToanCuc = v => { setTim(''); setSx({ k: 'tri_gia', giam: true }); setX(v); }; return () => { moDsHexToanCuc = null; }; }, []);
  useEffect(() => {
    if (!x) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setX(null); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [x]);
  if (!x) return null;
  const t = tim.trim().toUpperCase();
  const ds = (t ? x.dong.filter(h => `${h.hex} ${h.ten ?? ''} ${h.pl} ${nhanNhomSP(h.pl)} ${h.bop}`.toUpperCase().includes(t)) : x.dong)
    .slice().sort((a, b) => {
      const p = a[sx.k], q = b[sx.k];
      const kq = typeof p === 'number' || typeof q === 'number' ? (Number(p) || 0) - (Number(q) || 0)
        : p == null || p === '' ? (q == null || q === '' ? 0 : 1) : q == null || q === '' ? -1 : String(p).localeCompare(String(q), 'vi', { numeric: true });
      // ô trống luôn xuống cuối, chiều nào cũng vậy
      return (p == null || p === '') !== (q == null || q === '') ? kq : sx.giam ? -kq : kq;
    });
  const tong = (k: 'tri_gia' | 'tinh_phieu' | 'da_nhap') => ds.reduce((s0, h) => s0 + (h[k] || 0), 0);
  return (
    <div className={bang.cuaSoNen} onClick={() => setX(null)}>
      <div className={bang.cuaSoKhung} onClick={e => e.stopPropagation()}>
        <div className="flex flex-wrap items-center gap-3">
          <p className="min-w-0 flex-1 text-lg font-bold text-slate-900">{x.tieuDe} <span className="text-sm font-medium text-slate-500">· {x.dong.length} hạng mục</span></p>
          <input value={tim} onChange={e => setTim(e.target.value)} placeholder="Tìm HEX / hạng mục" className="h-9 w-56 rounded-lg border border-slate-300 px-3 text-sm outline-none" />
          <button type="button" onClick={() => setX(null)} className="rounded-lg px-2 py-1 text-xl leading-none text-slate-500 hover:bg-slate-100" aria-label="Đóng">×</button>
        </div>
        <div className={`${bang.khung} min-h-0 flex-1`}>
          <table className={`${bang.table} ${bang.cuaSoBang}`}>
            <thead className={bang.thead}><tr>
              {([['STT', null], ['HEX', 'hex'], ['Hạng mục', 'ten'], [x.ipoPs ? 'IPO file PC' : 'Tình trạng IPO', 'ipo'], ...(x.ipoPs ? [['IPO bảng sản xuất', 'ipo_ps']] : []), ['Phân loại', 'pl'], [NHAN_KHU_VUC_SX, 'xuong'], ['BOP', 'bop'], ['BOP-M2', 'bom'],
                ['Ngày cần giao', 'ngay_giao'], ['Tình trạng phiếu', 'phieu'], ['Trị giá (triệu)', 'tri_gia'], ['Tính phiếu (triệu)', 'tinh_phieu'], ['Đã nhập (triệu)', 'da_nhap']] as [string, CotDsHex | null][])
                .map(([h, k]) => (
                  <th key={h} className={`${bang.thC} whitespace-nowrap`} aria-sort={k && sx.k === k ? (sx.giam ? 'descending' : 'ascending') : undefined}>
                    {k ? <button type="button" onClick={() => setSx(v => ({ k, giam: v.k === k ? !v.giam : k === 'tri_gia' || k === 'tinh_phieu' || k === 'da_nhap' }))}
                      className="inline-flex items-center gap-1 font-bold hover:underline" title="Bấm để sắp xếp">{h}<span className={sx.k === k ? 'text-slate-900' : 'text-slate-500'}>{sx.k === k ? (sx.giam ? '▼' : '▲') : '↕'}</span></button> : h}
                  </th>))}
            </tr></thead>
            <tbody>{ds.map((h, i) => (
              <tr key={h.hex} className={/HỦY|HUỶ/.test(h.ipo.toUpperCase()) ? 'text-slate-400' : 'hover:bg-slate-50'}>
                <td className={bang.tdSo}>{i + 1}</td><td className={bang.tdSo}>{h.hex}</td>
                <td className={`${bang.tdB} min-w-[16rem]`}>{h.ten ?? ''}</td>
                <td className={`${bang.tdB} whitespace-nowrap text-sm`}>{h.ipo}</td>{x.ipoPs && <td className={`${bang.tdB} whitespace-nowrap text-sm text-red-700`}>{h.ipo_ps}</td>}<td className={`${bang.tdB} whitespace-nowrap text-sm`}>{nhanNhomSP(h.pl)}</td>
                <td className={bang.tdSo}>{h.xuong ?? ''}</td><td className={bang.tdSo}>{h.bop}</td><td className={bang.tdSo}>{h.bom}</td>
                <td className={bang.tdSo}>{h.ngay_giao ? ngay(h.ngay_giao) : ''}</td><td className={`${bang.tdB} whitespace-nowrap text-sm`}>{h.phieu}</td>
                <td className={bang.tdSo}>{trieu1(h.tri_gia)}</td><td className={bang.tdSo}>{trieu1(h.tinh_phieu)}</td><td className={bang.tdSo}>{trieu1(h.da_nhap)}</td>
              </tr>))}</tbody>
            <tfoot className={bang.tfoot}><tr>
              <td colSpan={x.ipoPs ? 11 : 10} className={`${bang.tdB} text-center`}>TỔNG ({ds.length} hạng mục)</td>
              <td className={bang.tdSo}>{trieu1(tong('tri_gia'))}</td><td className={bang.tdSo}>{trieu1(tong('tinh_phieu'))}</td><td className={bang.tdSo}>{trieu1(tong('da_nhap'))}</td>
            </tr></tfoot>
          </table>
        </div>
      </div>
    </div>
  );
};
/** Nhập / xuất / tồn: cửa sổ chung CuaSoKho (cùng Bảng KHNK) — 3 bảng kho cùng bộ cột, chuyển qua lại */
type KhoDong = { tieuDe?: string; loai: LoaiKho; ma: string; ten?: string; thang?: string };
let moKhoToanCuc: ((x: KhoDong) => void) | null = null;
const moKho = (x: KhoDong) => moKhoToanCuc?.(x);
const CuaSoKhoTrang = () => {
  const [x, setX] = useState<KhoDong | null>(null);
  useEffect(() => { moKhoToanCuc = setX; return () => { moKhoToanCuc = null; }; }, []);
  return x ? <CuaSoKho ma={x.ma} ten={x.ten} loai={x.loai} thang={x.thang} onClose={() => setX(null)} /> : null;
};
const coMb = (b: number | null) => (b == null ? '' : b >= 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
/** Nhóm thư mục dự án => mục hồ sơ (theo cây thư mục chuẩn 005_PROJECT) */
const NHOM_TL: { k: string; ten: string; khop: RegExp }[] = [
  { k: 'concept', ten: 'Concept', khop: /01_HỒ SƠ ĐẦU VÀO\/02_CONCEPT/i },
  { k: 'khoi-cong', ten: 'Lệnh khởi công & SĐTC', khop: /01_HỒ SƠ ĐẦU VÀO\/01_/i },
  { k: 'boq', ten: 'BOQ', khop: /01_HỒ SƠ ĐẦU VÀO\/03_BOQ/i },
  { k: 'masterplan', ten: 'Masterplan dự án', khop: /02_MASTERPLAN/i },
  { k: 'ban-ve', ten: 'Bản vẽ PM triển khai', khop: /04_BẢN VẼ PM/i },
  { k: 'thay-doi', ten: 'Hồ sơ quản lý sự thay đổi', khop: /07_HỒ SƠ QUẢN LÝ SỰ THAY ĐỔI/i },
];
const fileNhom = (files: TaiLieu[], k: string) => {
  const n = NHOM_TL.find(x => x.k === k)!;
  return files.filter(f => !f.laThuMuc && !fileRac(f.ten) && n.khop.test(f.duongDan));
};
/** Số file 1 nhóm — máy chủ đếm sẵn (cùng biểu thức NHOM_TL + fileRac: backend TL_NHOM / TL_RAC) nên cây / màu mục đúng khi chưa tải file */
const soNhom = (hs: HoSo, k: string) => hs.taiLieu?.soFile?.[k] ?? 0;
type DsTaiLieu = { thuMuc: string | null; driveId: string | null; quetLuc: string | null; files: TaiLieu[] } | null;
/** Danh sách file thư mục dự án: tải 1 lần mỗi mã + lần quét trong phiên, các ô dùng chung 1 lượt gọi */
const tlDangTai = new Map<string, Promise<TaiLieu[]>>();
const tlDaCo = new Map<string, TaiLieu[]>();
const khoaTl = (hs: HoSo) => `${hs.ma}|${hs.taiLieu?.quetLuc ?? ''}`;
const taiFilesTl = (hs: HoSo): Promise<TaiLieu[]> => {
  const k = khoaTl(hs);
  let p = tlDangTai.get(k);
  if (!p) {
    p = fetch(`${API_BASE_URL}/ho-so-cong-trinh/${encodeURIComponent(hs.ma)}/tai-lieu?q=${encodeURIComponent(hs.taiLieu?.quetLuc ?? '')}`)
      .then(async r => { if (!r.ok) throw new Error(`Lỗi ${r.status}`); return ((await r.json()) as DsTaiLieu)?.files ?? []; })
      .then(f => { tlDaCo.set(k, f); return f; })
      .catch((e: unknown) => { tlDangTai.delete(k); throw e; });
    tlDangTai.set(k, p);
    if (tlDangTai.size > 20) { const k0 = tlDangTai.keys().next().value as string; tlDangTai.delete(k0); tlDaCo.delete(k0); }
  }
  return p;
};
/** files = null khi đang tải; chưa quét thư mục (taiLieu null) => [] */
const useFilesTl = (hs: HoSo): { files: TaiLieu[] | null; loi: string | null } => {
  const k = khoaTl(hs);
  const [st, setSt] = useState<{ k: string; files: TaiLieu[] | null; loi: string | null }>(() => ({ k, files: tlDaCo.get(k) ?? null, loi: null }));
  useEffect(() => {
    if (!hs.taiLieu) return;
    const co = tlDaCo.get(k);
    if (co) { setSt(s0 => (s0.k === k && s0.files === co ? s0 : { k, files: co, loi: null })); return; }
    let huy = false;
    taiFilesTl(hs).then(f => { if (!huy) setSt({ k, files: f, loi: null }); },
      (e: unknown) => { if (!huy) setSt({ k, files: null, loi: e instanceof Error ? e.message : String(e) }); });
    return () => { huy = true; };
  }, [hs, k]);
  if (!hs.taiLieu) return { files: [], loi: null };
  return st.k === k ? st : { files: tlDaCo.get(k) ?? null, loi: null };
};
const DangTaiFile = ({ loi }: { loi: string | null }) => <Trong>{loi ? `Không tải được danh sách file (${loi}).` : 'Đang tải danh sách file…'}</Trong>;
/** Mở 1 file trong app; CAD thì kèm PDF cùng bộ, chỉ có 1 PDF thì mở luôn PDF đó (nút ← về file gốc để tải) */
const xemFile = (files: TaiLieu[], f: TaiLieu, tu?: Xem): Xem | null => {
  if (!f.driveId) return null;
  const x: Xem = { id: f.driveId, ten: f.ten, thuMuc: false, tu };
  if (!khongXemTruoc(f.ten)) return x;
  const kq = pdfCungBo(f, files.filter(y => !y.laThuMuc));
  x.pdf = { trungTen: kq.trungTen, ds: kq.ds.map(y => ({ id: y.driveId!, ten: y.ten, duongDan: y.duongDan })) };
  return x.pdf.ds.length === 1 ? { ...x.pdf.ds[0], thuMuc: false, tu: x } : x;
};
const moFile = (files: TaiLieu[], f: TaiLieu) => { const x = xemFile(files, f); if (x) xemTrongApp(x); };
/** Mở thư mục dự án trong trình duyệt thư mục của app (đường dẫn tương đối, '' = gốc dự án); chưa có danh sách file thì mở
 *  cửa sổ "Đang tải danh sách file…" rồi điền khi tải xong (đã đóng / đổi cửa sổ thì thôi) */
const moThuMuc = (hs: HoSo, duong: string, ten?: string) => {
  const tenTm = ten ?? (duong || hs.taiLieu?.thuMuc || hs.ma);
  const dung = (files: TaiLieu[]): Xem => {
    const tm = duong ? files.find(f => f.laThuMuc && f.duongDan === duong) : null;
    return { id: tm?.driveId ?? hs.taiLieu?.driveId ?? '', ten: tenTm, thuMuc: true, duong, files };
  };
  const co = tlDaCo.get(khoaTl(hs));
  if (co) { xemTrongApp(dung(co)); return; }
  const cho: Xem = { id: hs.taiLieu?.driveId ?? '', ten: tenTm, thuMuc: true, duong, dangTai: true };
  xemTrongApp(cho);
  taiFilesTl(hs).then(f => xemTrongApp(x => (x === cho ? dung(f) : x)), () => xemTrongApp(x => (x === cho ? { ...cho, dangTai: false, loiTai: true } : x)));
};
/** Trình duyệt thư mục trong app: thư mục con (số file, ngày sửa) + file; bấm file xem ngay, nút ← quay lại thư mục */
const DuyetThuMuc = ({ x, setX }: { x: Xem; setX: (v: Xem | null) => void }) => {
  const files = x.files ?? [], duong = x.duong ?? '';
  const tienTo = duong ? `${duong}/` : '';
  const con = new Map<string, { n: number; sua: string }>();
  const fileO: TaiLieu[] = [];
  for (const f of files) {
    if (f.laThuMuc || !f.duongDan.startsWith(tienTo) || fileRac(f.ten)) continue;
    const phan = f.duongDan.slice(tienTo.length).split('/');
    if (phan.length === 1) { fileO.push(f); continue; }
    const g = con.get(phan[0]) ?? { n: 0, sua: '' };
    g.n += 1; if ((f.sua ?? '') > g.sua) g.sua = f.sua ?? '';
    con.set(phan[0], g);
  }
  const di = (d: string) => setX({ ...x, duong: d, ten: d.split('/').pop() || x.ten, id: files.find(f => f.laThuMuc && f.duongDan === d)?.driveId ?? x.id });
  const cap = duong ? duong.split('/') : [];
  const idDrive = files.find(f => f.laThuMuc && f.duongDan === duong)?.driveId ?? x.id;
  return (
    <div data-xem-file className="fixed inset-0 z-[9995] flex items-center justify-center bg-slate-900/50 p-2 sm:p-4" onClick={() => setX(null)}>
      <div className="flex h-[94vh] w-[96vw] max-w-[1400px] flex-col overflow-hidden rounded-xl bg-white shadow-xl" onClick={e => e.stopPropagation()}>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 border-b border-slate-200 px-5 py-3">
          <FolderOpen className="h-5 w-5 shrink-0 text-amber-600" aria-hidden />
          <nav aria-label="Đường dẫn" className="flex min-w-0 flex-1 flex-wrap items-center gap-x-1 text-[0.9375rem]">
            <button type="button" onClick={() => di('')} className={`font-semibold hover:underline ${cap.length ? 'text-blue-700' : 'text-slate-900'}`}>Thư mục dự án</button>
            {cap.map((c, i) => (
              <React.Fragment key={i}><span className="text-slate-400">›</span>
                <button type="button" onClick={() => di(cap.slice(0, i + 1).join('/'))} className={`font-semibold hover:underline ${i < cap.length - 1 ? 'text-blue-700' : 'text-slate-900'}`}>{c.replace(/^\d+_/, '')}</button>
              </React.Fragment>
            ))}
          </nav>
          {idDrive && <a href={linkDrive(idDrive, true) ?? undefined} target="_blank" rel="noreferrer" className="shrink-0 rounded-lg border border-slate-300 px-3 py-1 text-sm font-semibold text-slate-700 hover:bg-slate-50">Mở trên Drive ↗</a>}
          <button type="button" onClick={() => setX(null)} className="shrink-0 rounded-lg px-2 py-1 text-xl leading-none text-slate-500 hover:bg-slate-100" aria-label="Đóng">×</button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-2 custom-scrollbar">
          {duong && <button type="button" onClick={() => di(cap.slice(0, -1).join('/'))} className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left text-slate-600 hover:bg-slate-50">← Lên thư mục trên</button>}
          {[...con].sort((a, b) => b[1].sua.localeCompare(a[1].sua) || a[0].localeCompare(b[0], 'vi', { numeric: true })).map(([ten, v]) => (
            <button key={ten} type="button" onClick={() => di(tienTo + ten)} className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left hover:bg-slate-50">
              <Folder className="h-5 w-5 shrink-0 fill-amber-100 text-amber-600" aria-hidden />
              <span className="min-w-0 flex-1 truncate font-semibold text-slate-900">{ten}</span>
              <span className="shrink-0 text-sm text-slate-600">{v.n} file</span>
              <span className="w-24 shrink-0 text-right text-sm tabular-nums text-slate-500">{ngay(v.sua)}</span>
            </button>
          ))}
          {fileO.sort((a, b) => (b.sua ?? '').localeCompare(a.sua ?? '')).map(f => (
            <button key={f.duongDan} type="button" disabled={!f.driveId} onClick={() => { const v = xemFile(files, f, x); if (v) setX(v); }}
              className="flex w-full items-center gap-3 rounded-lg px-2 py-2.5 text-left hover:bg-slate-50 disabled:opacity-50">
              <FileText className="h-5 w-5 shrink-0 text-slate-400" aria-hidden />
              <span className="min-w-0 flex-1 truncate text-blue-700 hover:underline">{f.ten}</span>
              <span className="shrink-0 text-sm text-slate-500">{coMb(f.kichThuoc)}</span>
              <span className="w-24 shrink-0 text-right text-sm tabular-nums text-slate-500">{ngay(f.sua)}</span>
            </button>
          ))}
          {x.dangTai ? <p className="px-2 py-6 text-slate-500">Đang tải danh sách file…</p>
            : x.loiTai ? <p className="px-2 py-6 text-red-700">Không tải được danh sách file. Đóng cửa sổ rồi mở lại để thử lại.</p>
            : !con.size && !fileO.length && <p className="px-2 py-6 text-slate-500">Thư mục trống.</p>}
        </div>
        <p className="border-t border-slate-100 px-5 py-1.5 text-xs text-slate-500">Danh sách theo lần quét thư mục dự án gần nhất. Bấm file để xem ngay; file CAD mở bản PDF cùng bộ nếu có.</p>
      </div>
    </div>
  );
};
/** Danh sách file của 1 hay nhiều nhóm thư mục, mới sửa lên trước */
const DanhSachFile = ({ hs, ks, toiDa = 8 }: { hs: HoSo; ks: string[]; toiDa?: number }) => {
  const [mo, setMo] = useState(false);
  const { files, loi } = useFilesTl(hs);
  if (!files) return <DangTaiFile loi={loi} />;
  const ds = ks.flatMap(k => fileNhom(files, k)).sort((a, b) => (b.sua ?? '').localeCompare(a.sua ?? ''));
  const hien = mo ? ds : ds.slice(0, toiDa);
  return (<>
    <ul className="divide-y divide-slate-100">
      {hien.map(f => (
        <li key={f.duongDan} className="flex items-baseline gap-3 py-2 text-[0.9375rem]">
          <a href={linkDrive(f.driveId) ?? undefined} target="_blank" rel="noreferrer" title={`${f.duongDan}${f.kichThuoc ? ` (${coMb(f.kichThuoc)})` : ''}\nBấm để xem ngay trong app (Ctrl + bấm: mở tab Drive)`}
            onClick={e => { if (!f.driveId || e.ctrlKey || e.metaKey || e.shiftKey) return; e.preventDefault(); moFile(files, f); }}
            className="min-w-0 flex-1 truncate font-semibold text-slate-900 hover:text-blue-700 hover:underline">{f.ten}</a>
          <span className="shrink-0 text-sm tabular-nums text-slate-500">{ngay(f.sua)}</span>
        </li>
      ))}
    </ul>
    {ds.length > toiDa && <XemThem onClick={() => setMo(m => !m)}>{mo ? 'Thu gọn' : `Xem đủ ${ds.length} file`}</XemThem>}
  </>);
};

const ty = (trieu: number) => ((Math.round((trieu || 0) / 10) / 100) || 0).toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Bảng từng dòng: triệu đồng 1 số lẻ (làm tròn tỷ thì nhiều dòng thành 0.00) */
const trieu = (v: number) => (v || 0).toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const ngay = (s: string | null | undefined) => (s && /^\d{4}-\d{2}-\d{2}/.test(s) ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}` : '—');
const soNgayToi = (s: string | null) => (s ? Math.round((new Date(`${s.slice(0, 10)}T00:00:00`).getTime() - new Date(new Date().toDateString()).getTime()) / 86_400_000) : null);

const MUC: { k: MucHoSo; ten: string }[] = [
  { k: 'thong-tin', ten: 'Tổng quan' }, { k: 'concept', ten: 'Concept' }, { k: 'vat-lieu', ten: 'Vật liệu' }, { k: 'masterplan', ten: 'Masterplan' },
  { k: 'bop-bom-bot', ten: 'BOP, BOM, BOT' }, { k: 'bien-ban', ten: 'Biên bản họp' }, { k: 'rui-ro', ten: 'Rủi ro' },
];
const CHAM: Record<Sac, string> = { thuong: 'bg-slate-300', lam: 'bg-blue-600', xanh: 'bg-emerald-600', vang: 'bg-amber-500', do: 'bg-red-600' };
const laHuyIpo = (ipo: string) => /HỦY|HUỶ/.test(ipo.toUpperCase());
/** Phần đã nhập của hạng mục, 0 ≤ nhập ≤ trị giá */
const nhapHm = (h: HangMuc) => Math.min(Math.max(h.da_nhap || 0, 0), Math.max(h.tri_gia || 0, 0));
const conLaiHm = (h: HangMuc) => Math.max((h.tri_gia || 0) - nhapHm(h), 0);
type DongNvl = NvlStatusLine & { hex: string | null; hm: string | null; bop: string | null; con: number | null };
/** Số dùng chung cho tab, Tổng quan và Rủi ro — 1 chỗ tính để các tab không lệch nhau */
const tinhHoSo = (hs: HoSo) => {
  const nay = new Date();
  const t = hs.thongTin, hm = hs.hangMuc ?? [], coHm = hm.length > 0;
  const khongHuy = hm.filter(h => !laHuyIpo(h.ipo));
  // Cùng nguồn với cửa sổ danh sách HEX + pivot mục 5 (21/11/2026): theo FILE công trình; chưa có hạng mục thì dùng số tổng máy chủ
  const giaTri = coHm ? khongHuy.reduce((x, h) => x + (h.tri_gia || 0), 0) : t.giaTri;
  const daNhap = coHm ? khongHuy.reduce((x, h) => x + nhapHm(h), 0) : t.daNhapHm;
  const ipoTheoHm = [...hm.reduce((m, h) => {
    const x = m.get(h.ipo) ?? { ipo: h.ipo, soHex: 0, giaTri: 0 };
    x.soHex += 1; x.giaTri += h.tri_gia || 0; m.set(h.ipo, x); return m;
  }, new Map<string, { ipo: string; soHex: number; giaTri: number }>()).values()].sort((a, b) => a.ipo.localeCompare(b.ipo, 'vi', { numeric: true }));
  const dsIpo = coHm ? ipoTheoHm : t.ipo;
  const soHuy = dsIpo.filter(x => laHuyIpo(x.ipo)).reduce((x, y) => x + y.soHex, 0);
  const nvl: DongNvl[] = hs.ruiRo.nvl.flatMap(x => {
    const ds = parseNvlStatus(x);
    // Cột GCN chưa về hay ghi lại vật tư mà cột NVL khác / kính đá / sofa của cùng hạng mục đã về đủ => bỏ để khỏi đếm phồng
    const daVe = new Set(ds.filter(l => l.source !== 'gcn' && l.left === 0).map(l => l.name.trim().toUpperCase()));
    return ds.filter(l => nvlLinePending(l) && !(l.source === 'gcn' && daVe.has(l.name.trim().toUpperCase()))
      // còn lại < 1% yêu cầu: sai số làm tròn, không tính rủi ro
      && !(l.req != null && l.req > 0 && (l.left ?? 0) / l.req < 0.01))
      // hạn: ngày dự kiến PMH, TEAM PR NOTE hẹn ngày muộn hơn thì theo ngày hẹn (CT26-143 ROCK WOOL hẹn 15/11, note '11/30/2026')
      .map(l => ({ ...l, hex: x.hex, hm: x.ten_hang_muc, bop: x.bop, con: hanVatTu(l.due, l.note, nay) }));
  })
    .sort((a, b) => (a.con ?? 9999) - (b.con ?? 9999));
  const prMo = (x: Record<string, unknown>) => !/ĐÃ NHẬP|HỦY|HUỶ|ĐÓNG/.test(String(x.trang_thai ?? '').toUpperCase()) && Number(x.so_luong_con_lai ?? 0) > 0;
  const laPrQua = (x: Record<string, unknown>) => prMo(x) && (soNgayToiVn(x.ngay_du_kien as string | null, nay) ?? 1) < 0;
  // Số dòng PR quá ngày về: từ tóm tắt máy chủ (dòng còn lại > 0 gộp theo trạng thái + ngày dự kiến, trên cùng 500 dòng bảng
  // Mua hàng) => đúng như đếm từng dòng mà không phải tải dòng PR
  const prQua = (hs.vatLieu.prMo ?? []).filter(g => laPrQua({ trang_thai: g.tt, so_luong_con_lai: 1, ngay_du_kien: g.ngay })).reduce((x, g) => x + g.n, 0);
  const tongBv = hs.masterplan.tkbv.reduce((x, y) => x + y.soHex, 0);
  const daBv = hs.masterplan.tkbv.filter(x => /ĐÃ/.test(x.tt.toUpperCase())).reduce((x, y) => x + y.soHex, 0);
  const vmMo = hs.ruiRo.vuongMac.filter(v => !v.is_resolved);
  const chenhKho = t.kho.nhap - t.kho.xuat - t.kho.ton;
  // Tồn nhiều hơn nhập − xuất vì phiếu nhập có SL mà thành tiền 0 (điều chỉnh tem từ HEX công trình khác): phần đó đã giải thích được
  const nkg = t.kho.nhapKhongGia, tonKhongGia = nkg?.so ? nkg.uoc : 0;
  const chenhCon = chenhKho < 0 ? Math.min(chenhKho + tonKhongGia, 0) : chenhKho;
  // 1 vật tư mua gộp được chép vào từng HEX => đếm theo tên | ngày | SL (bấm vẫn ra đủ dòng)
  const soVt = new Set(nvl.map(l => `${l.name.trim().toUpperCase()}|${l.due}|${l.req}|${l.left}`)).size;
  const vtQua = new Set(nvl.filter(l => l.con !== null && l.con < 0).map(l => `${l.name.trim().toUpperCase()}|${l.due}|${l.req}|${l.left}`)).size;
  const conBot = soNgayToi(t.botDuAn);
  const thangSau = new Date(nay.getFullYear(), nay.getMonth() + 1, 1);
  const ymSau = `${thangSau.getFullYear()}-${String(thangSau.getMonth() + 1).padStart(2, '0')}`;
  const khThang = thangKeHoach(hs);
  const soThangKh = khThang.filter(x => x.khnk > 0.005).length;
  const viec = tinhViec({
    conBot, conLaiTy: Math.max(giaTri - daNhap, 0) / 1000,
    // khác năm thì ghi đủ năm (CT26-129: SX 30/11/2027 · KHNK 30/11/2026 — cắt năm thì 2 ngày trông như nhau)
    botLech: t.botDuAnKhnk && t.botDuAn && t.botDuAnKhnk !== t.botDuAn
      ? (([a, b]) => `SX ${a} · KHNK ${b}`)(t.botDuAn.slice(0, 4) === t.botDuAnKhnk.slice(0, 4)
        ? [ngay(t.botDuAn).slice(0, 5), ngay(t.botDuAnKhnk).slice(0, 5)] : [ngay(t.botDuAn), ngay(t.botDuAnKhnk)]) : null,
    nvl: { so: nvl.length, vt: soVt, hm: new Set(nvl.map(x => x.hex)).size, qua: vtQua },
    prQua, banVe: { da: daBv, tong: tongBv }, chenhKho: chenhCon, xuatKhongGia: t.kho.xuatKhongGia ?? 0, vuongMac: vmMo.length,
    coKhnk: soThangKh > 0, ngoaiSheetKhnk: hs.masterplan.coDongKhnk === false && hs.masterplan.sheetKhnk ? hs.masterplan.sheetKhnk : null,
    thieuKhThangSau: soThangKh && !khThang.some(x => x.thang === ymSau && x.khnk > 0) ? nhanThang(ymSau) : null,
  });
  const sac: Record<MucHoSo, Sac> = {
    'thong-tin': viec.some(x => x.muc === 'thong-tin') ? 'vang' : 'xanh',
    concept: ['concept', 'khoi-cong', 'boq', 'ban-ve'].some(k => soNhom(hs, k)) ? (daBv < tongBv ? 'vang' : 'xanh') : daBv ? 'vang' : 'thuong',
    'vat-lieu': prQua ? 'do' : hs.vatLieu.pr.length || hs.vatLieu.danhMuc?.rows.length ? 'xanh' : 'thuong',
    // chỉ tháng có KHNK mới tính là có kế hoạch (tháng chỉ có thực nhập / KH SX không tính)
    masterplan: conBot !== null && conBot < 0 && giaTri - daNhap > 5 ? 'do' : soThangKh ? 'xanh' : giaTri - daNhap > 5 ? 'vang' : 'thuong',
    'bop-bom-bot': !t.botDuAn && giaTri - daNhap > 5 ? 'do' : hs.bopBomBot.bom.vatLieu ? 'xanh' : 'vang',
    // ý khớp "có thể" (≈) không tính là đã có biên bản
    'bien-ban': yChacChan(hs.bienBanHop).length ? 'xanh' : 'thuong',
    'rui-ro': nvl.some(x => x.con !== null && x.con < 0) || vmMo.length ? 'do' : nvl.length ? 'vang' : 'xanh',
  };
  return { hm, coHm, khongHuy, giaTri, daNhap, dsIpo, soHuy, soHm: (coHm ? hm.length : t.soHex) - soHuy, nvl, prQua, prMo, laPrQua, tongBv, daBv, vmMo, chenhKho, tonKhongGia, conBot, viec, sac, khThang, soThangKh };
};
type Tinh = ReturnType<typeof tinhHoSo>;
/** Mục đang xem: mục cha + mục con (vd nhóm vật liệu, bảng BOM) — lưu trên địa chỉ để gửi link */
type Chon = { k: MucHoSo; con: string | null };
const mucTuHash = (): Chon => {
  const q = new URLSearchParams(window.location.hash.split('?')[1] ?? '');
  const k = q.get('muc');
  return chuanChon(MUC.some(m => m.k === k) ? k as MucHoSo : 'thong-tin', q.get('con'));
};
/** Mục 5 không có trang riêng: bấm mục cha / link cũ không có con => BOP công đoạn (cây là nơi chọn bảng) */
const chuanChon = (k: MucHoSo, con: string | null): Chon => ({ k, con: k === 'bop-bom-bot' && con !== 'bom' && con !== 'bot' ? 'bop' : con });
const ghiHash = (ma: string, c: Chon) => {
  const goc = window.location.hash.split('?')[0];
  const q = new URLSearchParams({ ma });
  if (c.k !== 'thong-tin') q.set('muc', c.k);
  if (c.con) q.set('con', c.con);
  window.history.replaceState(null, '', `${goc}?${q.toString()}`);
};

export default function HoSoCongTrinh() {
  const [ds, setDs] = useState<CtDs[]>([]);
  const [pcXem, setPcXem] = useState<string | null>(null);
  const [ma, setMa] = useState<string>(() => new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('ma') ?? '');
  const [hs, setHs] = useState<HoSo | null>(null);
  const [loi, setLoi] = useState<string | null>(null);
  const [dangTai, setDangTai] = useState(false);
  const [chon, setChon] = useState<Chon>(mucTuHash);
  const mucMo = chon.k;
  const mucRef = useRef(chon);
  mucRef.current = chon;
  // Link dán vào / Back-Forward: đọc lại ma, muc, con từ địa chỉ (ghiHash dùng replaceState nên không gây vòng lặp)
  useEffect(() => {
    const goc = window.location.hash.split('?')[0];
    const doc = () => {
      if (window.location.hash.split('?')[0] !== goc) return;   // đã sang trang khác
      const m = new URLSearchParams(window.location.hash.split('?')[1] ?? '').get('ma');
      const c = mucTuHash();
      if (m) setMa(x => (x === m ? x : m));
      setChon(x => (x.k === c.k && x.con === c.con ? x : c));
    };
    window.addEventListener('hashchange', doc);
    return () => window.removeEventListener('hashchange', doc);
  }, []);

  // Có dữ liệu mới => gọi lại ngầm, nội dung đang hiện giữ tới khi bản mới về
  const mocDs = useMocBang(['production']);
  const mocHs = useMocBang(['production', 'inventory', 'export', 'stock', 'khsx', 'material', 'bot', 'khnk', 'bom', 'tonKhoVt', 'hoSo', 'banVt', 'vuongMac']);
  const maCo = useRef('');   // mã của hồ sơ đang hiện
  const coDs = useRef(false);
  useEffect(() => {
    const ac = new AbortController();
    fetch(`${API_BASE_URL}/ho-so-cong-trinh/danh-sach`, { signal: ac.signal }).then(r => (r.ok ? r.json() : Promise.reject(new Error(`Lỗi ${r.status}`))))
      .then((d: { ds: typeof ds }) => {
        if (ac.signal.aborted) return;
        coDs.current = true;
        const hop = (d.ds ?? []).filter(x => /^[A-Z]{2,3}\d{2}-[0-9A-Z]{1,12}$/.test(x.ma));
        setDs(hop);
        setMa(m => m || hop.find(x => x.ma.startsWith('CT'))?.ma || '');
      })
      .catch(e => { if (!ac.signal.aborted && !coDs.current) setLoi(e instanceof Error ? e.message : String(e)); });
    return () => ac.abort();
  }, [mocDs]);
  useEffect(() => {
    if (!ma) return;
    const ac = new AbortController();
    if (maCo.current !== ma) {
      maCo.current = '';
      setDangTai(true); setLoi(null); setHs(null);
      // giữ mã trên địa chỉ để gửi link
      ghiHash(ma, mucRef.current);
    }
    fetch(`${API_BASE_URL}/ho-so-cong-trinh/${encodeURIComponent(ma)}`, { signal: ac.signal })
      .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `Lỗi ${r.status}`); return j as HoSo; })
      .then(h => { if (ac.signal.aborted) return; maCo.current = ma; setLoi(null); setHs(h); })
      .catch(e => { if (!ac.signal.aborted && maCo.current !== ma) { setHs(null); setLoi(e instanceof Error ? e.message : String(e)); } })
      .finally(() => { if (!ac.signal.aborted) setDangTai(false); });
    return () => ac.abort();
  }, [ma, mocHs]);

  const tinh = useMemo(() => (hs ? tinhHoSo(hs) : null), [hs]);
  const cuon = useRef<HTMLDivElement | null>(null);
  const den = useCallback((k: MucHoSo, con0: string | null = null) => {
    const c = chuanChon(k, con0);
    setChon(c);
    if (ma) ghiHash(ma, c);
    cuon.current?.scrollTo({ top: 0 });
  }, [ma]);
  const tt = hs?.thongTin;
  // Cây mục nằm trong menu chính khi menu đang mở trên máy tính (khung có hiện: md trở lên); còn lại cây trong trang như cũ
  const oCay = useOCay();
  const [mayTinh, setMayTinh] = useState(() => typeof window !== 'undefined' && window.matchMedia('(min-width: 768px)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const doi = () => setMayTinh(mq.matches);
    mq.addEventListener('change', doi);
    return () => mq.removeEventListener('change', doi);
  }, []);
  const cayTrongMenu = !!oCay && mayTinh;
  return (
    <div ref={cuon} className="h-full overflow-y-auto custom-scrollbar">
    <CuaSoXem />
    <CuaSoDsHex key={ma} />{/* đổi công trình => đóng danh sách HEX của công trình cũ */}
    <CuaSoKhoTrang />
    <CuaSoKhsx />
    {pcXem && <CuaSoCtPc pc={pcXem} ds={ds} ma={ma} onChon={m => { setPcXem(null); setMa(m); cuon.current?.scrollTo({ top: 0 }); }} onClose={() => setPcXem(null)} />}
    {/* Đầu trang: chọn công trình; tên + người + ngày; 4 số chính bên phải (bố cục cây thư mục 26/11/2026) */}
    <header className="border-b border-slate-200 bg-white px-4 py-3 md:px-8">
      <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-3">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <h2 className="page-title flex shrink-0 items-center gap-2"><FolderOpen className="h-6 w-6 text-slate-500" aria-hidden />Hồ sơ công trình</h2>
          <SearchableSelect value={ma} onChange={v => v && setMa(v)} allLabel="Chọn công trình" widthClass="w-[26rem] max-w-full"
            options={ds.map(x => ({ code: x.ma, name: `${x.ma} · ${tenGonCt(x)}` }))}
            className="text-base font-semibold [&>button]:h-11 [&>button]:rounded-lg [&>button]:px-3" />
          {dangTai && <span className="text-sm text-slate-500">Đang tải…</span>}
        </div>
        {/* 4 số chính chỉ hiện ở mục có số tiền; mục 1 đã có dải số riêng, mục khác không cần */}
        {tt && hs && tinh && (mucMo === 'vat-lieu' || mucMo === 'masterplan' || mucMo === 'bop-bom-bot') && (
          <dl className="flex min-w-0 flex-wrap gap-x-6 gap-y-2 sm:gap-x-8">
            {([
              ['Giá trị', `${ty(tinh.giaTri)} tỷ`, () => moDsHex('Giá trị đơn hàng (không tính HỦY)', tinh.khongHuy)],
              ['Hạng mục', String(tinh.soHm), () => moDsHex('Hạng mục (không tính HỦY)', tinh.khongHuy)],
              ['Đã nhập kho', `${ty(tinh.daNhap)} tỷ`, () => moKho({ loai: 'nhap', ma: hs.ma, ten: tt.ten })],
              ['Tồn kho', `${ty(tt.kho.ton)} tỷ`, () => moKho({ loai: 'ton', ma: hs.ma, ten: tt.ten })],
            ] as [string, string, () => void][]).map(([k, v, bam]) => (
              <button key={k} type="button" onClick={bam} title="Bấm để xem chi tiết" className="rounded-lg text-left hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
                <dt className="text-sm text-slate-500">{k}</dt><dd className="text-xl font-bold tabular-nums text-slate-900">{v}</dd>
              </button>
            ))}
          </dl>
        )}
      </div>
      {tt && tinh && (
        <dl className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm">
          {([
            ['Khu vực', tt.khuVuc ?? '—'], ['Khách hàng', tt.khachHang ?? '—'], ['PM', tt.pm[0]?.ten ?? '—'], ['PC', tt.pc[0]?.ten ?? '—'], ['Nhận đơn', ngay(tt.nhanTuPm)],
            // mục 1 đã có ô BOT dự án trên dải số => bỏ BOT ở dòng này
            ...(mucMo === 'thong-tin' ? [] : [['BOT dự án', tt.botDuAn ? `${ngay(tt.botDuAn)}${tinh.conBot != null ? `, ${chuHan(tinh.conBot)}` : ''}` : 'chưa có']]),
          ] as [string, string][]).map(([k, v]) => (
            <div key={k} className="flex gap-1.5">
              <dt className="text-slate-500">{k}</dt>
              <dd className={`font-semibold ${k === 'BOT dự án' && (!tt.botDuAn || (tinh.conBot ?? 0) < 0) ? 'text-red-700' : 'text-slate-900'}`}>
                {k === 'PC' && tt.pc[0] ? <button type="button" onClick={() => setPcXem(tt.pc[0].ten)} className="font-semibold text-blue-700 hover:underline" title="Xem các công trình PC đang theo">{v}</button> : v}</dd>
            </div>
          ))}
        </dl>
      )}
    </header>
    <div className="px-4 py-5 md:px-8 md:py-6">
      {loi && <p className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{loi}</p>}
      {hs && tinh && (
        <div key={hs.ma} className={cayTrongMenu ? '' : 'grid items-start gap-4 lg:grid-cols-[20rem_minmax(0,1fr)]'}>
          {cayTrongMenu ? createPortal(<CayHoSo hs={hs} t={tinh} chon={chon} den={den} trongMenu />, oCay!) : <CayHoSo hs={hs} t={tinh} chon={chon} den={den} />}
          <div className="min-w-0 space-y-4">
            {chon.con && <p className="text-sm text-slate-500">{MUC.findIndex(m => m.k === chon.k) + 1}. {TEN_CAY[chon.k]}  ›  <b className="font-semibold text-slate-700">{tenCon(hs, chon)}</b></p>}
            {mucMo === 'thong-tin' && <TongQuan hs={hs} t={tinh} den={den} />}
            {mucMo === 'concept' && <Concept key={chon.con ?? ''} hs={hs} t={tinh} con={chon.con} />}
            {mucMo === 'vat-lieu' && (chon.con !== null ? <VatLieuNhom key={chon.con} hs={hs} nhom={chon.con} /> : <VatLieu hs={hs} t={tinh} />)}
            {mucMo === 'masterplan' && <Masterplan hs={hs} t={tinh} />}
            {mucMo === 'bop-bom-bot' && <BopBomBot key={chon.con ?? ''} hs={hs} t={tinh} bang={chon.con === 'bom' || chon.con === 'bot' ? chon.con : 'bop'} />}
            {mucMo === 'bien-ban' && <BienBanHop hs={hs} />}
            {mucMo === 'rui-ro' && <RuiRo hs={hs} t={tinh} />}
          </div>
        </div>
      )}
    </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
const TEN_CAY: Record<MucHoSo, string> = { 'thong-tin': 'Thông tin dự án', concept: 'Concept', 'vat-lieu': 'Danh mục vật liệu', masterplan: 'Masterplan',
  'bop-bom-bot': 'BOP, BOM, BOT', 'bien-ban': 'Biên bản họp', 'rui-ro': 'Rủi ro, vướng mắc' };
const TEN_CON: Record<string, string> = { 'dau-vao': 'Hồ sơ đầu vào', concept: 'File concept', 'ban-ve': 'Bản vẽ triển khai', bop: 'BOP công đoạn', bom: 'BOM vật tư', bot: 'BOT ngày giao' };
/** Tên nhóm vật liệu kèm số nhóm SAP (như nút lọc danh mục): '101 - Gỗ', '102, 103, 104 - Tấm/ Ván' */
const tenNhomVl = (n: string) => (n ? nhomSap(n) : '(chưa ghi nhóm)');
const tenCon = (hs: HoSo, c: Chon) => (c.k === 'vat-lieu' ? tenNhomVl(c.con ?? '') : TEN_CON[c.con ?? ''] ?? c.con ?? '');
const MAU_CHU: Record<Sac, string> = { thuong: 'text-slate-500', lam: 'text-blue-700', xanh: 'text-emerald-700', vang: 'text-amber-700', do: 'text-red-700' };
type NutCay = { con: string | null; ten: string; ghi: string; sac: Sac };
/** Cây hồ sơ bên trái: 7 mục + mục con, số / tình trạng bên phải, màu theo tình trạng; máy nhỏ thu gọn */
const CayHoSo = ({ hs, t, chon, den, trongMenu = false }: { hs: HoSo; t: Tinh; chon: Chon; den: (k: MucHoSo, con?: string | null) => void; trongMenu?: boolean }) => {
  // Mục có mục con: chỉ mở mục đang xem, các mục khác thu lại; bấm mũi tên để mở / thu (người dùng 26/11/2026)
  const [mo, setMo] = useState<Set<MucHoSo>>(() => new Set([chon.k]));
  useEffect(() => { setMo(new Set([chon.k])); }, [chon.k]);
  const doiMo = (k: MucHoSo) => setMo(x => { const y = new Set(x); if (y.has(k)) y.delete(k); else y.add(k); return y; });
  const nf = (ks: string[]) => ks.reduce((x, k) => x + soNhom(hs, k), 0);
  const dm = hs.vatLieu.danhMuc?.rows ?? [];
  const nhom = [...new Set(dm.map(r => r.nhom ?? ''))].sort();
  const coNgay = t.khongHuy.filter(h => h.ngay_giao).length, tinhPhieu = t.khongHuy.filter(h => h.tinh_phieu > 0).length;
  const sanBom = t.khongHuy.filter(bomSan).length, ganBom = t.khongHuy.filter(ganGiaoChuaSan).length, treBot = t.khongHuy.filter(laTreBot).length;
  const soHop = gomHop(yChacChan(hs.bienBanHop)).length;
  const tuSac = (s: Sac) => (s === 'xanh' ? 'đủ' : s === 'do' ? 'thiếu' : s === 'vang' ? 'một phần' : 'chưa có');
  const cay: { k: MucHoSo; ghi: string; con: NutCay[] }[] = [
    { k: 'thong-tin', ghi: tuSac(t.sac['thong-tin']), con: [] },
    { k: 'concept', ghi: tuSac(t.sac.concept), con: [
      { con: 'dau-vao', ten: 'Hồ sơ đầu vào', ghi: `${nf(['khoi-cong', 'boq'])} file`, sac: nf(['khoi-cong', 'boq']) ? 'thuong' : 'do' },
      { con: 'concept', ten: 'File concept', ghi: `${nf(['concept'])} file`, sac: nf(['concept']) ? 'thuong' : 'do' },
      { con: 'ban-ve', ten: 'Bản vẽ triển khai', ghi: t.tongBv ? `${t.daBv} / ${t.tongBv}` : 'chưa có', sac: t.tongBv && t.daBv >= t.tongBv ? 'xanh' : 'thuong' },
    ] },
    { k: 'vat-lieu', ghi: dm.length ? String(dm.length) : 'chưa có', con: nhom.map(n => ({ con: n, ten: tenNhomVl(n), ghi: String(dm.filter(r => (r.nhom ?? '') === n).length), sac: 'thuong' as Sac })) },
    { k: 'masterplan', ghi: t.soThangKh ? `${t.soThangKh} tháng` : 'chưa có KHNK', con: [] },
    { k: 'bop-bom-bot', ghi: hs.thongTin.botDuAn ? tuSac(t.sac['bop-bom-bot']) : 'chưa có BOT', con: [
      { con: 'bop', ten: 'BOP công đoạn', ghi: `${tinhPhieu} / ${t.khongHuy.length}`, sac: 'thuong' },
      { con: 'bom', ten: 'BOM vật tư', ghi: `${sanBom} / ${t.khongHuy.length} sẵn sàng`, sac: ganBom ? 'do' : 'thuong' },
      { con: 'bot', ten: 'BOT ngày giao', ghi: coNgay < t.khongHuy.length ? `thiếu ${t.khongHuy.length - coNgay}` : treBot ? `trễ ${treBot}` : `${coNgay} / ${t.khongHuy.length}`,
        sac: coNgay < t.khongHuy.length || treBot ? 'do' : 'thuong' },
    ] },
    { k: 'bien-ban', ghi: String(soHop), con: [] },
    { k: 'rui-ro', ghi: String(t.nvl.length), con: [] },
  ];
  const Nut = ({ k, con, ten, ghi, sac, cap }: { k: MucHoSo; con: string | null; ten: string; ghi: string; sac: Sac; cap: 0 | 1 }) => {
    const dang = chon.k === k && chon.con === con;
    return (
      <button type="button" onClick={() => den(k, con)} aria-current={dang ? 'page' : undefined} title={trongMenu ? ten : undefined}
        className={`flex w-full items-center gap-2 rounded-lg pr-2 text-left transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${trongMenu ? `py-1.5 text-sm ${cap ? 'pl-7' : 'pl-1'}` : `py-2 ${cap ? 'pl-12' : 'pl-1'}`} ${dang ? 'bg-blue-50' : 'hover:bg-slate-50'}`}>
        {trongMenu ? null : cap ? <FileText className="h-4 w-4 shrink-0 text-slate-400" aria-hidden /> : <Folder className="h-4 w-4 shrink-0 fill-amber-100 text-amber-600" aria-hidden />}
        <span className={`min-w-0 flex-1 ${trongMenu ? 'leading-snug' : 'truncate'} ${cap ? (trongMenu ? '' : 'text-[0.9375rem]') : 'font-semibold'} ${dang ? 'text-blue-700' : cap && trongMenu ? 'text-slate-600' : 'text-slate-900'}`}>{ten}</span>
        {/* Trong menu hẹp: tình trạng bằng chữ (đủ / một phần / thiếu / chưa có) đổi thành chấm màu, rê chuột xem chữ; số vẫn hiện */}
        {trongMenu && !/\d/.test(ghi)
          ? <span title={ghi} className={`h-2 w-2 shrink-0 rounded-full ${CHAM[sac]}`}><span className="sr-only">{ghi}</span></span>
          : <span className={`shrink-0 text-sm font-medium tabular-nums ${MAU_CHU[sac]}`}>{ghi}</span>}
      </button>
    );
  };
  const noiDung = (
    <nav aria-label="Cây hồ sơ" className="space-y-0.5">
      {cay.map((m, i) => (
        <div key={m.k}>
          <div className="flex items-center">
            {m.con.length
              ? <button type="button" onClick={() => doiMo(m.k)} aria-expanded={mo.has(m.k)} aria-label={`${mo.has(m.k) ? 'Thu' : 'Mở'} ${TEN_CAY[m.k]}`}
                  className="flex h-7 w-5 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
                  {mo.has(m.k) ? <ChevronDown className="h-4 w-4" aria-hidden /> : <ChevronRight className="h-4 w-4" aria-hidden />}
                </button>
              : <span className="w-5 shrink-0" aria-hidden />}
            <div className="min-w-0 flex-1"><Nut k={m.k} con={null} ten={`${i + 1}. ${TEN_CAY[m.k]}`} ghi={m.ghi} sac={t.sac[m.k]} cap={0} /></div>
          </div>
          {mo.has(m.k) && m.con.map(c => <Nut key={c.con} k={m.k} con={c.con} ten={c.ten} ghi={c.ghi} sac={c.sac} cap={1} />)}
        </div>
      ))}
    </nav>
  );
  // Trong menu chính: thụt vào dưới mục "Hồ sơ công trình", có vạch dọc như nhánh cây
  if (trongMenu) return <div className="mb-1 ml-5 mt-0.5 border-l border-slate-200 pl-1.5">{noiDung}</div>;
  return (
    <aside className="rounded-xl border border-slate-200 bg-white p-3 lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:overflow-y-auto custom-scrollbar">
      <p className="px-2 pb-2 text-sm font-bold text-slate-900">Hồ sơ công trình</p>
      <div className="hidden lg:block">{noiDung}</div>
      <details className="lg:hidden"><summary className="cursor-pointer px-2 py-1 text-sm font-semibold text-blue-700">{MUC.findIndex(x => x.k === chon.k) + 1}. {TEN_CAY[chon.k]}{chon.con ? ` › ${tenCon(hs, chon)}` : ''} (bấm để chọn mục)</summary><div className="mt-2">{noiDung}</div></details>
    </aside>
  );
};
const ChuaCo = ({ nguon, can }: { nguon: string; can: string }) => <ConThieu tieuDe="Chưa có trong app">Đang nằm ở: {nguon}. {can}</ConThieu>;

// 1 ---------------------------------------------------------------------------
const tyVn = (trieu: number) => ty(trieu);
/** Số tiền (triệu) ghi kiểu Việt: < 0,1 tỷ ghi triệu, còn lại tỷ */
const tienVn = (tr: number) => (Math.abs(tr) < 100 ? `${Math.round(tr).toLocaleString('vi-VN')} triệu` : `${tyVn(tr)} tỷ`);
/** Ô bấm được: viền khi rê / khi chọn bằng bàn phím */
const oBam = 'rounded-lg text-left transition hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500';
const TongQuan = ({ hs, t, den }: { hs: HoSo; t: Tinh; den: (k: MucHoSo, con?: string | null) => void }) => {
  const k = hs.thongTin.kho, ten = hs.thongTin.ten;
  const pt = t.giaTri > 0 ? (t.daNhap / t.giaTri) * 100 : 0;
  const conLai = Math.max(t.giaTri - t.daNhap, 0);
  const botCon = t.conBot, coBot = !!hs.thongTin.botDuAn;
  const bot = hs.bopBomBot.bot;
  // Khối kế hoạch bên phải chỉ khi công trình có KHNK (không có => 1 việc "Chưa có kế hoạch nhập kho" ở Cần xử lý, rà soát 28/11/2026)
  const coKh = t.soThangKh > 0;
  const homNay = new Date();
  const ymNay = `${homNay.getFullYear()}-${String(homNay.getMonth() + 1).padStart(2, '0')}`;
  const ymBot = hs.thongTin.botDuAn?.slice(0, 7) ?? null;
  const thangToi = t.khThang.filter(x => x.thang >= ymNay && (x.khnk > 0.005 || x.nhap > 0.005)).slice(0, 3);
  const maxThang = Math.max(0.01, ...thangToi.map(x => Math.max(x.khnk, x.nhap)));
  // KHNK còn phải nhập (tỷ) từ tháng này tới tháng BOT (chưa có BOT: tới hết); tháng này chỉ tính phần KH chưa nhập (phần đã nhập đã trừ khỏi "Cần nhập")
  const khTu = (den0: string | null) => t.khThang.filter(x => x.thang >= ymNay && (!den0 || x.thang <= den0))
    .reduce((a, x) => a + (x.thang === ymNay ? Math.max(x.khnk - x.nhap, 0) : x.khnk), 0);
  const khDenBot = khTu(ymBot);
  const soThangCon = t.khThang.filter(x => x.thang >= ymNay && x.khnk > 0.005).length;
  const hutBot = ymBot ? conLai / 1000 - khDenBot : 0;
  // Phân bổ IPO gọn dưới Giá trị đơn hàng: "350 đang SX · 7 xong · 87 hủy (51,09 tỷ)"
  const tenIpo = (ipo: string) => (laHuyIpo(ipo) ? 'hủy' : /HOÀN THÀNH/i.test(ipo) ? 'xong' : /ĐANG/i.test(ipo) ? 'đang SX' : /NGƯNG/i.test(ipo) ? 'tạm ngưng' : ipo.replace(/^\d+\.\s*/, '').toLowerCase());
  const ipoGon = t.dsIpo.length ? (
    <span className="block text-sm text-slate-500">
      {t.dsIpo.map((x, i) => (
        <span key={x.ipo}>{i > 0 && ' · '}
          <button type="button" onClick={() => moDsHex(`Tình trạng IPO: ${x.ipo}`, t.hm.filter(h => h.ipo === x.ipo))} title="Xem hạng mục"
            className="rounded tabular-nums hover:text-blue-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
            {x.soHex} {tenIpo(x.ipo)}{laHuyIpo(x.ipo) && x.giaTri > 5 ? ` (${tyVn(x.giaTri)} tỷ)` : ''}
          </button>
        </span>
      ))}
    </span>
  ) : null;
  // File PC và bảng sản xuất ghi tình trạng IPO khác nhau (hủy / xong / đang SX) => báo lệch; khác HỦY thì giá trị cũng lệch (đỏ)
  const coPs = t.hm.some(h => h.ipo_ps);
  const lechPs = coPs ? t.hm.filter(h => h.ipo_ps && tenIpo(h.ipo) !== tenIpo(h.ipo_ps)) : [];
  const lechHuy = lechPs.some(h => laHuyIpo(h.ipo) !== laHuyIpo(h.ipo_ps ?? ''));
  const giaTriPs = t.hm.reduce((a, h) => a + (h.ipo_ps && !laHuyIpo(h.ipo_ps) ? h.tri_gia || 0 : 0), 0);
  const nhomPs = [...t.hm.reduce((m, h) => (h.ipo_ps ? m.set(tenIpo(h.ipo_ps), (m.get(tenIpo(h.ipo_ps)) ?? 0) + 1) : m), new Map<string, number>())]
    .sort((a, b) => b[1] - a[1]).map(([n, so]) => `${so} ${n}`).join(' · ');
  const dongLech = lechPs.length ? (
    <button type="button" onClick={() => moDsHex(`${lechPs.length} HEX: file PC và bảng sản xuất ghi tình trạng IPO khác nhau`, lechPs, true)}
      title="File công trình của PC ghi khác bảng sản xuất (PRODUCTION STATUS). Trang này theo file PC. Bấm xem HEX lệch."
      className={`mt-1 block rounded text-left text-sm font-medium hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${lechHuy ? 'text-red-700' : 'text-amber-700'}`}>
      Bảng sản xuất: {lechHuy ? `${tyVn(giaTriPs)} tỷ · ` : ''}{nhomPs}, lệch {lechPs.length} HEX
    </button>
  ) : null;
  // Tồn có hàng nhập bằng phiếu điều chỉnh tem (SL có, thành tiền 0): ghi rõ để khỏi tưởng kho sai
  const nkg = k.nhapKhongGia;
  const hexKhongGia = nkg?.so ? t.hm.filter(h => nkg.hex.includes(h.hex)) : [];
  const dongTem = t.tonKhongGia >= 5 && t.chenhKho < 0 ? (
    <button type="button" onClick={() => moDsHex(`${nkg?.hex.length ?? 0} HEX có phiếu nhập chưa có giá (điều chỉnh tem)`, hexKhongGia)}
      title="Phiếu nhập có số lượng nhưng thành tiền 0 (thường là điều chỉnh tem từ HEX công trình khác): giá trị nhập nằm ở công trình cũ, tồn nằm ở công trình này. Bấm xem HEX."
      className="mt-0.5 block rounded text-left text-sm text-amber-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
      gồm {tienVn(t.tonKhongGia)} nhập chưa có giá ({nkg?.so} phiếu)
    </button>
  ) : null;
  const xuatKhongGia = k.xuatKhongGia ?? 0;
  // Ô BOT dự án: chỗ DUY NHẤT nói về ngày BOT (bấm sang BOT ngày giao)
  const conHang = conLai > 5;
  const oBot = coBot
    ? { so: botCon === null ? '—' : botCon < 0 ? `quá ${-botCon} ngày` : `${botCon} ngày`, phu: `BOT ${ngay(hs.thongTin.botDuAn)}`,
        mau: botCon !== null && botCon < 0 ? 'text-red-700' : 'text-slate-900',
        nen: botCon !== null && botCon < 0 && conHang ? 'bg-red-50' : botCon !== null && botCon <= 30 && conHang ? 'bg-amber-50' : 'bg-white' }
    : { so: 'chưa có', phu: bot.canGiaoTu ? `giao PC ${ngay(bot.canGiaoTu)} – ${ngay(bot.canGiaoDen)}` : 'cần nhập ngày BOT',
        mau: conHang ? 'text-red-700' : 'text-slate-500', nen: conHang ? 'bg-red-50' : 'bg-white' };
  type O = { nhan: string; so: string; donVi?: boolean; phu?: string; phuNut?: React.ReactNode; mau: string; nen?: string; bam: () => void; thanh?: number; ghi?: string };
  const oSo: O[] = [
    { nhan: 'Giá trị đơn hàng', so: tyVn(t.giaTri), phuNut: <>{ipoGon}{dongLech}</>, mau: 'text-slate-900', bam: () => moDsHex('Giá trị đơn hàng (không tính HỦY)', t.khongHuy) },
    { nhan: 'Đã nhập kho', so: tyVn(t.daNhap), phu: `${pt.toFixed(1).replace('.', ',')}%`, mau: 'text-blue-700', bam: () => moKho({ loai: 'nhap', ma: hs.ma, ten }), thanh: pt },
    { nhan: 'Đã xuất', so: tyVn(k.xuat), phu: xuatKhongGia ? `lũy kế · ${xuatKhongGia} dòng chưa có giá` : 'lũy kế', mau: Math.abs(k.xuat) < 5 ? 'text-slate-400' : 'text-slate-900',
      bam: () => moKho({ loai: 'xuat', ma: hs.ma, ten }), ghi: xuatKhongGia ? 'Có dòng xuất có số lượng nhưng thành tiền 0 (chưa có giá) — bấm xem' : undefined },
    { nhan: 'Tồn trên sổ', so: tyVn(k.ton), phu: `ngày ${ngay(k.ngayTon)}`, phuNut: dongTem, mau: 'text-slate-900', bam: () => moKho({ loai: 'ton', ma: hs.ma, ten }) },
    { nhan: 'BOT dự án', so: oBot.so, donVi: false, phu: oBot.phu, mau: oBot.mau, nen: oBot.nen, bam: () => den('bop-bom-bot', 'bot'),
      ghi: coBot ? 'BOT dự án theo bảng sản xuất — bấm xem BOT ngày giao' : 'Bảng sản xuất chưa ghi BOT dự án; ngày giao PC theo file tổng hợp BOT — bấm xem' },
  ];
  return (<>
    {/* Dải 5 số (người dùng 26/11/2026 "đơn giản thôi"); ô nào cũng bấm được. Lệch tồn nằm ở Cần xử lý, không lặp ở đây (28/11/2026) */}
    <section className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-slate-200 bg-slate-200 md:grid-cols-5" aria-label="Tiền đơn hàng">
      {oSo.map((o, i) => {
        const vo = `${o.nen ?? 'bg-white'} px-5 py-4 text-left ${i === 4 ? 'col-span-2 md:col-span-1' : ''}`;
        const nut = 'transition hover:brightness-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500';
        const than = (<>
          <span className="block text-sm font-medium text-slate-500">{o.nhan}</span>
          <span className={`block text-2xl font-bold tabular-nums ${o.mau}`}>{o.so}{o.donVi !== false && <span className="ml-1 text-sm font-semibold text-slate-500">tỷ</span>}</span>
          {o.thanh !== undefined && <span className="my-1.5 block h-1.5 overflow-hidden rounded-full bg-slate-200"><span className="block h-full rounded-full bg-blue-700" style={{ width: `${Math.min(100, o.thanh)}%`, minWidth: o.thanh > 0 ? 3 : 0 }} /></span>}
          {o.phu && <span className="block text-sm text-slate-500">{o.phu}</span>}
        </>);
        // ô có chữ phụ bấm được (IPO, phiếu chưa có giá): nút chỉ bọc tên + số, chữ phụ là các nút riêng (không lồng nút)
        return o.phuNut ? (
          <div key={o.nhan} className={vo}>
            <button type="button" onClick={o.bam} title={o.ghi} className={`${nut} -m-1 block rounded p-1 text-left`}>{than}</button>
            {o.phuNut}
          </div>
        ) : (
          <button key={o.nhan} type="button" onClick={o.bam} title={o.ghi} className={`${vo} ${nut} flex flex-col justify-start`}>{than}</button>
        );
      })}
    </section>
    <div className={coKh ? 'grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(22rem,28rem)]' : ''}>
      <Khoi tieuDe="Cần xử lý" phu={t.viec.length ? `${t.viec.length} việc` : undefined}>
        {t.viec.length ? (
          <ul className={`-mx-2 ${coKh ? '' : 'lg:grid lg:grid-cols-2 lg:gap-x-6'}`}>
            {t.viec.map(x => (
              <li key={x.viec}>
                <button type="button" onClick={() => (x.muc === 'thong-tin' ? moKho({ loai: 'ton', ma: hs.ma, ten }) : den(x.muc))} title={x.ghi}
                  className={`${oBam} flex w-full items-center gap-3 px-2 py-3`}>
                  <span className={`min-h-9 w-1.5 shrink-0 self-stretch rounded-full ${x.nang ? 'bg-red-600' : 'bg-amber-500'}`} aria-label={x.nang ? 'gấp' : 'cần xem'} />
                  {/* dưới xl: mức độ xuống dưới câu việc để chữ khỏi gãy từng từ khi cột hẹp */}
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5 xl:flex-row xl:items-center xl:gap-4">
                    <span className="min-w-0 flex-1">
                      <span className="block font-semibold text-slate-900">{x.viec}</span>
                      {x.phu && <span className="block text-sm text-slate-500">{x.phu}</span>}
                    </span>
                    <b className={`shrink-0 tabular-nums xl:text-right ${x.nang ? 'text-red-700' : 'text-amber-800'}`}>{x.muc_do}</b>
                  </span>
                  <span className="shrink-0 text-sm font-medium text-blue-700"><span className="hidden xl:inline">{x.tenMuc} </span>›</span>
                </button>
              </li>
            ))}
          </ul>
        ) : <p className="py-3 font-semibold text-emerald-700">Không có việc cần xử lý.</p>}
      </Khoi>
      {coKh && (
        <Khoi tieuDe={coBot ? 'Nhập kho tới BOT' : 'Kế hoạch nhập kho'}>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" onClick={() => moDsHex('Hạng mục chưa nhập đủ', t.khongHuy.filter(h => conLaiHm(h) > 0))} title="Giá trị đơn hàng trừ đã nhập kho — bấm xem hạng mục chưa nhập đủ"
              className="rounded-lg bg-slate-50 px-3 py-2.5 text-left transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
              <span className="block text-sm text-slate-500">Cần nhập</span>
              <span className="block text-lg font-bold tabular-nums text-slate-900">{tyVn(conLai)} tỷ</span>
              <span className="block text-sm text-slate-500">{t.giaTri > 0 ? Math.round((conLai / t.giaTri) * 100) : 0}% giá trị chưa nhập</span>
            </button>
            <button type="button" onClick={() => den('masterplan')}
              title={coBot ? 'Tổng KHNK từ tháng này tới tháng BOT (tháng này tính phần KH chưa nhập)' : 'Tổng KHNK từ tháng này trở đi (tháng này tính phần KH chưa nhập)'}
              className="rounded-lg bg-slate-50 px-3 py-2.5 text-left transition hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">
              <span className="block text-sm text-slate-500">{coBot ? 'KH đến BOT' : 'KHNK còn lại'}</span>
              <span className="block text-lg font-bold tabular-nums text-slate-900">{tyVn((coBot ? khDenBot : khTu(null)) * 1000)} tỷ</span>
              {coBot
                ? (hutBot > 0.005 ? <span className="block text-sm font-semibold text-red-700">hụt {tyVn(hutBot * 1000)} tỷ</span> : <span className="block text-sm font-semibold text-emerald-700">đủ</span>)
                : <span className="block text-sm text-slate-500">{soThangCon} tháng</span>}
            </button>
          </div>
          <button type="button" onClick={() => den('masterplan')} className={`${oBam} -mx-2 mt-4 block w-[calc(100%+1rem)] px-2 py-1.5`}>
            <span className="flex justify-between text-sm font-semibold text-slate-700"><span>{thangToi.length ? `${thangToi.length} tháng tới (tỷ)` : 'Tháng tới'}</span><span className="text-blue-700">Masterplan ›</span></span>
            {thangToi.length ? thangToi.map(x => {
              const coKhT = x.khnk > 0.005;
              return (
                <span key={x.thang} className="mt-3 block">
                  <span className="flex justify-between text-sm"><span className="font-medium text-slate-700">{nhanThang(x.thang)}{ymBot && x.thang > ymBot && <span className="ml-1.5 font-normal text-slate-400">sau BOT</span>}</span>
                    {coKhT
                      ? <span className={`font-semibold tabular-nums ${x.nhap >= x.khnk && x.nhap > 0 ? 'text-emerald-700' : 'text-slate-700'}`}>{x.nhap > 0.005 ? `nhập ${x.nhap.toFixed(2).replace('.', ',')} / ` : ''}KH {x.khnk.toFixed(2).replace('.', ',')}</span>
                      : <span className="text-amber-700">chưa có KH</span>}
                  </span>
                  {coKhT && (
                    <span className="relative mt-1 block h-2.5 rounded-full bg-slate-100">
                      <span className="absolute inset-y-0 left-0 rounded-full bg-slate-300" style={{ width: `${(x.khnk / maxThang) * 100}%` }} />
                      <span className="absolute inset-y-0 left-0 rounded-full bg-emerald-600" style={{ width: `${Math.min(100, (x.nhap / maxThang) * 100)}%` }} />
                    </span>
                  )}
                </span>
              );
            }) : <span className="mt-2 block text-sm text-slate-500">Không còn kế hoạch nhập kho từ tháng này.</span>}
          </button>
        </Khoi>
      )}
    </div>
  </>);
};

// 2 ---------------------------------------------------------------------------
const Concept = ({ hs, t, con = null }: { hs: HoSo; t: Tinh; /** dau-vao | concept | ban-ve | null = cả mục */ con?: string | null }) => {
  const [xemBv, setXemBv] = useState<{ tt: string | null } | null>(null);
  const { files: dsFile } = useFilesTl(hs);
  const bvFiles = useMemo(() => (dsFile ?? []).filter(f => !f.laThuMuc && f.driveId).map(f => ({ driveId: f.driveId!, ten: f.ten, duongDan: f.duongDan, sua: f.sua })), [dsFile]);
  const pt = t.tongBv ? (t.daBv / t.tongBv) * 100 : 0;
  const linkThuMuc = hs.taiLieu ? <button type="button" onClick={() => moThuMuc(hs, '')} className="text-sm font-semibold text-blue-700 hover:underline">Mở thư mục dự án ›</button> : null;
  const khoiConcept = (
    <Khoi tieuDe="File concept" phu={`${soNhom(hs, 'concept')} file`}>
      {soNhom(hs, 'concept') ? <DanhSachFile hs={hs} ks={['concept']} toiDa={con === 'concept' ? 40 : 6} />
        : <ConThieu tieuDe="Chưa có file concept">Đưa file concept, phối cảnh vào 02_SẢN XUẤT / 01_HỒ SƠ ĐẦU VÀO / 02_CONCEPT thì app tự hiện.</ConThieu>}
    </Khoi>
  );
  if (con === 'concept') return (<>{khoiConcept}{linkThuMuc}</>);
  if (con === 'dau-vao') return (<>
    <Khoi tieuDe="Hồ sơ đầu vào" phu={`${soNhom(hs, 'khoi-cong') + soNhom(hs, 'boq')} file`}>
      {soNhom(hs, 'khoi-cong') + soNhom(hs, 'boq') ? <DanhSachFile hs={hs} ks={['khoi-cong', 'boq']} toiDa={40} />
        : <ConThieu tieuDe="Chưa có hồ sơ đầu vào">Lệnh khởi công, sơ đồ tổ chức, BOQ đưa vào 02_SẢN XUẤT / 01_HỒ SƠ ĐẦU VÀO thì app tự hiện.</ConThieu>}
    </Khoi>
    {linkThuMuc}
  </>);
  // Tình trạng triển khai: ĐÃ -> CHƯA -> khác -> (trống)
  const hangTt = (tt: string) => { const u = tt.toUpperCase(); return /ĐÃ/.test(u) ? 0 : /CHƯA/.test(u) ? 1 : tt === '(trống)' ? 3 : 2; };
  const tenTt = (tt: string) => ['Đã', 'Chưa', tt, tt][hangTt(tt)];
  const dsTt = [...hs.masterplan.tkbv].filter(x => x.soHex > 0).sort((a, b) => hangTt(a.tt) - hangTt(b.tt) || b.soHex - a.soHex);
  return (<>
    <Khoi tieuDe={t.tongBv ? `Đã triển khai bản vẽ ${t.daBv} / ${t.tongBv} hạng mục` : 'Chưa có dữ liệu triển khai bản vẽ'} phu={t.tongBv ? <b className={chuSac(pt < 50 ? 'do' : pt < 100 ? 'vang' : 'xanh')}>{pt.toFixed(0)}%</b> : undefined}>
      {t.tongBv > 0 && (<>
        <button type="button" onClick={() => setXemBv({ tt: null })} title="Xem từng hạng mục" className="flex h-3.5 w-full overflow-hidden rounded bg-slate-200">
          <span className="block h-full bg-blue-600" style={{ width: `${pt}%` }} />
        </button>
        <p className="mt-2 flex flex-wrap items-baseline gap-x-1.5 text-sm text-slate-500">
          {dsTt.map((x, i) => (
            <span key={x.tt} className="flex items-baseline gap-x-1.5">
              {i > 0 && <span>·</span>}
              <button type="button" onClick={() => setXemBv({ tt: x.tt })} title={`Xem ${x.soHex} hạng mục ${x.tt}`} className="rounded font-medium text-slate-700 hover:text-blue-700 hover:underline">
                {tenTt(x.tt)} <b className={`tabular-nums ${hangTt(x.tt) === 0 ? 'text-blue-700' : 'text-slate-900'}`}>{x.soHex}</b>
              </button>
            </span>
          ))}
        </p>
      </>)}
    </Khoi>
    {hs.taiLieu ? (con === 'ban-ve' ? (<><GoiBanVe hs={hs} />{linkThuMuc}</>) : (
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(20rem,28rem)]">
        <GoiBanVe hs={hs} />
        <div className="space-y-4">{khoiConcept}<ThuMucDuAn hs={hs} /></div>
      </div>
    )) : <ChuaCo nguon={`Drive: 005_PROJECT\\NĂM 20${hs.ma.slice(2, 4)}\\${hs.ma} …`} can="Chưa quét thư mục dự án." />}
    {xemBv && <CuaSoBanVe ma={hs.ma} ten={hs.thongTin.ten} tt={xemBv.tt} files={bvFiles} onMo={f => xemTrongApp({ id: f.driveId, ten: f.ten, thuMuc: false })} onClose={() => setXemBv(null)} />}
  </>);
};

const RE_GOI = /04_BẢN VẼ PM TRIỂN KHAI\/02_BẢN VẼ TÍNH PHIẾU\/([^/]+)\//i;
/** Gói bản vẽ tính phiếu (thư mục TKSX CT_PC_nn …): số PDF, ngày sửa, số hạng mục có bản vẽ trong gói — cùng hạng mục, cùng file
 *  và cùng cách ghép (ghepBanVe đủ 3 mức hex / ma / ten) với cửa sổ CuaSoBanVe */
const GoiBanVe = ({ hs }: { hs: HoSo }) => {
  const [bv, setBv] = useState<{ rows: { hex: string; ten: string | null }[]; mucLuc: MucLuc[] } | null>(null);
  const [mo, setMo] = useState<string | null>(null);
  const [tatCa, setTatCa] = useState(false);
  const { files: dsFile, loi: loiFile } = useFilesTl(hs);
  useEffect(() => {
    const ac = new AbortController();
    fetch(`${API_BASE_URL}/ho-so-cong-trinh/${encodeURIComponent(hs.ma)}/ban-ve`, { signal: ac.signal }).then(x => (x.ok ? x.json() : null))
      .then((j: { rows?: { hex: string; ten: string | null }[]; mucLuc?: MucLuc[] | null } | null) => { if (!ac.signal.aborted) setBv({ rows: j?.rows ?? [], mucLuc: j?.mucLuc ?? [] }); })
      .catch(() => { if (!ac.signal.aborted) setBv({ rows: [], mucLuc: [] }); });
    return () => ac.abort();
  }, [hs.ma]);
  const goi = useMemo(() => {
    const files = (dsFile ?? []).filter(f => !f.laThuMuc && f.driveId && RE_GOI.test(f.duongDan) && !fileRac(f.ten));
    const m = new Map<string, { ten: string; files: TaiLieu[]; pdf: number; sua: string; hex: Map<string, MucGhep> }>();
    for (const f of files) {
      const g = RE_GOI.exec(f.duongDan)![1];
      const x = m.get(g) ?? { ten: g, files: [], pdf: 0, sua: '', hex: new Map<string, MucGhep>() };
      x.files.push(f); if (/\.pdf$/i.test(f.ten)) x.pdf += 1; if ((f.sua ?? '') > x.sua) x.sua = f.sua ?? '';
      m.set(g, x);
    }
    if (bv) {
      // Như cửa sổ: chỉ mục dựng trên cả file dự án, mỗi hạng mục lấy tối đa 10 file chắc nhất; mức của gói = mức chắc nhất
      const tatCaFile = (dsFile ?? []).filter(f => !f.laThuMuc && f.driveId).map(f => ({ driveId: f.driveId!, ten: f.ten, duongDan: f.duongDan, sua: f.sua }));
      const cm = dungChiMuc(tatCaFile, bv.mucLuc);
      for (const h of bv.rows) for (const b of ghepBanVe(h.hex, h.ten, cm)) {
        const x = m.get(RE_GOI.exec(b.file.duongDan)?.[1] ?? '');
        if (x && !x.hex.has(h.hex)) x.hex.set(h.hex, b.muc);
      }
    }
    return [...m.values()].sort((a, b) => b.sua.localeCompare(a.sua));
  }, [dsFile, bv]);
  const demMuc = (g: { hex: Map<string, MucGhep> }, k: MucGhep) => [...g.hex.values()].filter(x => x === k).length;
  const tenGon = (g: string) => g.replace(/^TKSX\s+CT_?/i, '').replace(/\s+/g, ' ').trim();
  if (!dsFile) return <Khoi tieuDe="Gói bản vẽ tính phiếu (TKSX)"><DangTaiFile loi={loiFile} /></Khoi>;
  return (
    <Khoi tieuDe="Gói bản vẽ tính phiếu (TKSX)" phu={goi.length ? `${goi.length} gói · mới sửa lên trước` : undefined}>
      {goi.length ? (<>
        <BangNhe ds={tatCa ? goi : goi.slice(0, 10)} khoa={g => g.ten} onDong={g => setMo(x => (x === g.ten ? null : g.ten))} cot={[
          { ten: 'Gói', dam: true, o: g => <span title={g.ten}>{tenGon(g.ten)}</span> },
          { ten: 'Hạng mục', phai: true, o: g => (bv === null ? '…' : g.hex.size ? <span title={`${demMuc(g, 'hex')} đúng HEX, ${demMuc(g, 'ma')} theo mã món, ${demMuc(g, 'ten')} theo tên`}>{g.hex.size}</span> : <span className="text-slate-400">–</span>) },
          { ten: 'File PDF', phai: true, o: g => g.pdf },
          { ten: 'Sửa gần nhất', phai: true, o: g => ngay(g.sua).slice(0, 5) },
        ]} chiTiet={g => (mo === g.ten ? (
          <ul className="space-y-1">{[...g.files].sort((a, b) => (b.sua ?? '').localeCompare(a.sua ?? '')).map(f => (
            <li key={f.duongDan} className="flex items-baseline gap-3">
              <button type="button" onClick={() => moFile(dsFile, f)} className="min-w-0 flex-1 truncate text-left font-semibold text-blue-700 hover:underline" title={f.duongDan}>{f.ten}</button>
              <span className="shrink-0 text-sm tabular-nums text-slate-500">{ngay(f.sua)}</span>
            </li>))}</ul>) : null)} />
        {goi.length > 10 && <XemThem onClick={() => setTatCa(v => !v)}>{tatCa ? 'Thu gọn' : `Xem cả ${goi.length} gói`}</XemThem>}
        <p className="mt-2 text-sm text-slate-500">Hạng mục: có bản vẽ trong gói, đếm như cửa sổ bản vẽ{bv && !bv.mucLuc.length ? ' (mới dò theo tên file)' : ''}.</p>
      </>) : <ConThieu tieuDe="Chưa có gói bản vẽ tính phiếu">Thư mục 04_BẢN VẼ PM TRIỂN KHAI / 02_BẢN VẼ TÍNH PHIẾU chưa có file.</ConThieu>}
    </Khoi>
  );
};
/** Thư mục dự án: số file từng thư mục cấp 2, ngày sửa mới nhất; thiếu concept thì báo đỏ */
const ThuMucDuAn = ({ hs }: { hs: HoSo }) => {
  const { files: dsFile, loi } = useFilesTl(hs);
  if (!dsFile) return <Khoi tieuDe="Thư mục dự án"><DangTaiFile loi={loi} /></Khoi>;
  const all = dsFile;
  const nhom = new Map<string, { n: number; sua: string }>();
  for (const f of all) {
    if (f.laThuMuc || fileRac(f.ten)) continue;
    const k = f.duongDan.split('/').slice(0, /01_HỒ SƠ ĐẦU VÀO\/[^/]+\//i.test(f.duongDan) ? 3 : 2).join('/');
    if (!k.includes('/')) continue;
    const x = nhom.get(k) ?? { n: 0, sua: '' };
    x.n += 1; if ((f.sua ?? '') > x.sua) x.sua = f.sua ?? '';
    nhom.set(k, x);
  }
  const ds = [...nhom].sort((a, b) => a[0].localeCompare(b[0], 'vi', { numeric: true }));
  const tenTm = (k: string) => k.split('/').slice(1).map(x => x.replace(/^\d+_/, '')).join(' / ');
  const thuMuc = (k: string) => all.find(f => f.laThuMuc && f.duongDan === k && f.driveId);
  return (
    <Khoi tieuDe="Thư mục dự án" phu={`${ds.reduce((x, [, v]) => x + v.n, 0)} file`}>
      <ul className="-mx-2">
        {ds.map(([k, v]) => {
          const tm = thuMuc(k);
          return (
            <li key={k}>
              <button type="button" onClick={() => moThuMuc(hs, k)}
                className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-slate-50 disabled:cursor-default disabled:hover:bg-transparent" title={tm ? 'Mở thư mục' : k}>
                <i className="inline-block h-2 w-2 shrink-0 rounded-full bg-emerald-600" />
                <span className="min-w-0 flex-1 truncate font-semibold text-slate-900">{tenTm(k)}</span>
                <span className="shrink-0 text-sm font-medium text-slate-700">{v.n} file</span>
                <span className="w-12 shrink-0 text-right text-sm tabular-nums text-slate-500">{ngay(v.sua).slice(0, 5)}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {hs.taiLieu && <XemThem onClick={() => moThuMuc(hs, '')}>Xem cả thư mục dự án</XemThem>}
    </Khoi>
  );
};

// 3 ---------------------------------------------------------------------------
type DongPr = Record<string, string | number | null>;
/** Dòng PR bảng Mua hàng (route /:ma/pr, 28/11/2026 tách khỏi route chính): nhớ trong phiên theo mã, tải lại khi tóm tắt PR đổi */
const prDaTai = new Map<string, { ky: string; p: Promise<DongPr[]> }>();
const kyPr = (hs: HoSo) => `${hs.vatLieu.coGia ? 1 : 0}|${hs.vatLieu.prTong}|${hs.vatLieu.prSoTai}|${JSON.stringify(hs.vatLieu.prMo ?? [])}`;
const taiPr = (hs: HoSo): Promise<DongPr[]> => {
  const ky = kyPr(hs), x = prDaTai.get(hs.ma);
  if (x && x.ky === ky) return x.p;
  const p = fetch(`${API_BASE_URL}/ho-so-cong-trinh/${encodeURIComponent(hs.ma)}/pr`)
    .then(async r => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || `Lỗi ${r.status}`); return (j.prDong ?? []) as DongPr[]; });
  p.catch(() => { if (prDaTai.get(hs.ma)?.p === p) prDaTai.delete(hs.ma); });
  prDaTai.set(hs.ma, { ky, p });
  if (prDaTai.size > 20) prDaTai.delete(prDaTai.keys().next().value as string);
  return p;
};
/** rows = null khi đang tải; công trình không có PR => [] (không gọi) */
const usePrDong = (hs: HoSo): { rows: DongPr[] | null; loi: string | null } => {
  const [st, setSt] = useState<{ ma: string; rows: DongPr[] | null; loi: string | null }>({ ma: hs.ma, rows: null, loi: null });
  const coPr = hs.vatLieu.prSoTai > 0;
  useEffect(() => {
    if (!coPr) return;
    let huy = false;
    taiPr(hs).then(rows => { if (!huy) setSt({ ma: hs.ma, rows, loi: null }); },
      // lỗi khi tải lại cùng mã => giữ dòng đang hiện
      (e: unknown) => { if (!huy) setSt(s0 => ({ ma: hs.ma, rows: s0.ma === hs.ma ? s0.rows : null, loi: e instanceof Error ? e.message : String(e) })); });
    return () => { huy = true; };
  }, [hs, coPr]);
  if (!coPr) return { rows: [], loi: null };
  return st.ma === hs.ma ? st : { rows: null, loi: null };
};
type DongVl = {
  dong: number; nhom: string | null; code: string | null; mo_ta: string | null; tt_mau: string | null; ngay_duyet: string | null;
  nhu_cau: string | null; vi_tri: string | null; dvt_qs: string | null; sl_qs: string | null; ma_sap: string | null; ten_vt: string | null;
  tt_pr: string | null; tt_vat_tu: string | null; bop_m2: string | null; anh: string[];
};
/** Ảnh mẫu vật liệu (ct_vl_anh): API cần token => fetch -> blob -> objectURL; chỉ tải khi gần vào màn hình */
const anhVlCache = new Map<string, Promise<string>>();
const taiAnhVl = (h: string) => {
  let p = anhVlCache.get(h);
  if (!p) {
    p = fetch(`${API_BASE_URL}/ho-so-cong-trinh/anh-vl/${h}`).then(r => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status))))).then(b => URL.createObjectURL(b));
    p.catch(() => anhVlCache.delete(h));
    anhVlCache.set(h, p);
  }
  return p;
};
const AnhVl = ({ hash, alt, className }: { hash: string; alt: string; className: string }) => {
  const ref = useRef<HTMLDivElement | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [loi, setLoi] = useState(false);
  useEffect(() => {
    setUrl(null); setLoi(false);
    const el = ref.current;
    let song = true;
    const tai = () => taiAnhVl(hash).then(u => { if (song) setUrl(u); }).catch(() => { if (song) setLoi(true); });
    if (!el || typeof IntersectionObserver === 'undefined') { tai(); return () => { song = false; }; }
    const ob = new IntersectionObserver(es => { if (es.some(e => e.isIntersecting)) { ob.disconnect(); tai(); } }, { rootMargin: '400px 0px' });
    ob.observe(el);
    return () => { song = false; ob.disconnect(); };
  }, [hash]);
  if (url) return <img src={url} alt={alt} decoding="async" className={`${className} object-cover`} />;
  return <div ref={ref} className={`${className} ${loi ? 'bg-slate-100' : 'animate-pulse bg-slate-200'}`} />;
};
const boSo = (t: string | null) => (t ?? '').replace(/^\d+\.\s*/, '');
/** '01. ĐÃ VỀ ĐỦ\n…' => 'Đã về đủ' (dòng đầu) */
const vietThuong = (x: string | null) => { const y = boSo(x).split('\n')[0].trim().toLowerCase(); return y.charAt(0).toUpperCase() + y.slice(1); };
/** SL theo QS: ô ghi liền số + đơn vị ('1794.9561m2') => '1.794,96 m2' */
function slQsVn(sl: string | null, dvt: string | null) {
  const m = /^(-?\d+(?:\.\d+)?)\s*(.*)$/.exec(String(sl ?? '').trim());
  return m ? `${Number(m[1]).toLocaleString('vi-VN', { maximumFractionDigits: 2 })} ${m[2] || dvt || ''}`.trim() : `${sl ?? ''} ${dvt ?? ''}`.trim();
}
/** Cửa sổ 1 vật liệu: ảnh lớn + toàn bộ thông tin dòng sheet 03 */
/** PR của 1 vật liệu: khớp CODE VẬT LIỆU hoặc 1 trong các mã SAP của dòng sheet 03 */
const prCuaVl = (v: DongVl, pr: DongPr[]) => {
  const ma = (v.ma_sap ?? '').split('\n').map(x => x.trim()).filter(Boolean), code = (v.code ?? '').trim().toUpperCase();
  return pr.filter(x => (code && String(x.code_vat_lieu ?? '').trim().toUpperCase() === code) || ma.includes(String(x.ma_vat_tu_sap ?? '').trim()));
};
/** Cửa sổ 1 vật liệu (thiết kế lại 28/11/2026): ảnh + thông tin gọn bên trái, các mốc ngày (duyệt mẫu, PR, dự kiến giao,
 *  về đợt đầu / cuối, thực tế) + team PR note + bảng từng dòng PR bên phải — ngày lấy từ dòng PR khớp code / mã SAP */
const CuaSoVl = ({ v, hs, onClose }: { v: DongVl; hs: HoSo; onClose: () => void }) => {
  const [i, setI] = useState(0);
  const { rows: prTai, loi } = usePrDong(hs);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); if (e.key === 'ArrowRight') setI(x => Math.min(x + 1, v.anh.length - 1)); if (e.key === 'ArrowLeft') setI(x => Math.max(x - 1, 0)); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose, v.anh.length]);
  const pr = prTai ? prCuaVl(v, prTai).sort((a, b) => String(a.ngay_pr ?? '').localeCompare(String(b.ngay_pr ?? ''))) : null;
  const ds = (k: string) => (pr ?? []).map(x => x[k] as string | null).filter((x): x is string => !!x).sort();
  const ve = ds('ngay_ve'), dk = ds('ngay_du_kien'), ngPr = ds('ngay_pr');
  const conLai = (pr ?? []).reduce((a, x) => a + (Number(x.so_luong_con_lai) || 0), 0);
  const daVeHet = !!pr?.length && conLai <= 0;
  const nDk = dk.length ? soNgayToiVn(dk[dk.length - 1], new Date()) : null;
  const tre = !daVeHet && nDk !== null && nDk < 0;
  const ghiChu = [...new Set((pr ?? []).map(x => String(x.team_pr_note ?? '').trim()).filter(Boolean))];
  const b = buocVl(v), [, nen, maB] = buocInfo(b);
  const thongTin: [string, string | null][] = [['Tình trạng mẫu', boSo(v.tt_mau)], ['Nhu cầu đặt mua', boSo(v.nhu_cau)], ['Tình trạng PR', boSo(v.tt_pr)],
    ['Vị trí dùng', v.vi_tri], ['SL theo QS', /^#(VALUE!|REF!|N\/A|DIV\/0!)/i.test((v.sl_qs ?? '').trim()) || !(v.sl_qs ?? '').trim() ? '' : slQsVn(v.sl_qs, v.dvt_qs)],
    ['Mã SAP', v.ma_sap], ['Tên vật tư SAP', v.ten_vt]];
  const moc: [string, string | null, string?][] = [
    ['Duyệt mẫu', v.ngay_duyet ?? null],
    ['Ngày PR', ngPr[0] ? ngay(ngPr[0]) : null],
    ['Dự kiến giao (PMH)', dk.length ? ngay(dk[dk.length - 1]) : null, tre ? `trễ ${-(nDk as number)} ngày` : undefined],
    ['Về đợt đầu', ve[0] ? ngay(ve[0]) : null],
    ['Về đợt cuối', ve.length > 1 || daVeHet ? (ve.length ? ngay(ve[ve.length - 1]) : null) : null, ve.length && !daVeHet ? 'còn thiếu' : undefined],
    ['Thực tế về', daVeHet && ve.length ? ngay(ve[ve.length - 1]) : null],
  ];
  const so = (x: unknown) => (x == null || x === '' ? '–' : Number(x).toLocaleString('vi-VN', { maximumFractionDigits: 2 }));
  return (
    <div className={bang.cuaSoNen} onClick={onClose}>
      <div className={`${bang.cuaSoKhung} !max-w-6xl`} onClick={e => e.stopPropagation()}>
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-2 text-xl font-bold text-slate-900">{v.code || '—'}
              <span className="text-base font-medium text-slate-500">· {boSo(v.nhom)}</span>
              <span style={{ background: nen }} className="rounded px-2 py-0.5 text-sm font-semibold text-slate-800">{maB && maB !== 'HỦY' ? `${maB} · ` : ''}{vietThuong(b).replace(/^\d{2}\.\s*/, '').replace(/\b(pr|po|pc)\b/gi, m => m.toUpperCase())}</span>
            </p>
            <p className="mt-0.5 whitespace-pre-line text-[0.9375rem] text-slate-700">{v.mo_ta}</p>
          </div>
          <button type="button" onClick={onClose} className="rounded-lg px-2 py-1 text-xl leading-none text-slate-500 hover:bg-slate-100" aria-label="Đóng">×</button>
        </div>
        <div className="grid min-h-0 flex-1 gap-5 overflow-y-auto md:grid-cols-[20rem_minmax(0,1fr)]">
          <div className="space-y-3">
            {v.anh.length ? <AnhVl key={v.anh[i]} hash={v.anh[i]} alt={v.code ?? ''} className="max-h-72 w-full rounded-lg !object-contain bg-slate-50" />
              : <div className="flex h-40 items-center justify-center rounded-lg bg-slate-50 text-sm text-slate-400">Chưa có ảnh mẫu</div>}
            {v.anh.length > 1 && <div className="flex flex-wrap gap-2">{v.anh.map((h, j) => (
              <button key={h} type="button" onClick={() => setI(j)} className={`overflow-hidden rounded-md border-2 ${j === i ? 'border-blue-500' : 'border-transparent'}`}>
                <AnhVl hash={h} alt="" className="h-12 w-12" /></button>))}</div>}
            <dl className="space-y-2 text-sm">
              {thongTin.filter(([, x]) => x).map(([k, x]) => (
                <div key={k}><dt className="text-xs font-semibold text-slate-500">{k}</dt><dd className="whitespace-pre-line text-slate-800">{x}</dd></div>
              ))}
            </dl>
          </div>
          <div className="min-w-0 space-y-4">
            <div>
              <p className="mb-2 text-sm font-bold text-slate-900">Mốc ngày</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {moc.map(([k, x, phu]) => (
                  <div key={k} className={`rounded-lg border px-3 py-2 ${phu && phu.startsWith('trễ') ? 'border-red-200 bg-red-50' : 'border-slate-200 bg-white'}`}>
                    <p className="text-xs font-medium text-slate-500">{k}</p>
                    <p className={`text-base font-bold tabular-nums ${x ? 'text-slate-900' : 'text-slate-300'}`}>{x || (pr === null && k !== 'Duyệt mẫu' ? '…' : '–')}</p>
                    {phu && <p className={`text-xs font-semibold ${phu.startsWith('trễ') ? 'text-red-700' : 'text-amber-700'}`}>{phu}</p>}
                  </div>
                ))}
              </div>
            </div>
            {ghiChu.length > 0 && (
              <div>
                <p className="mb-1 text-sm font-bold text-slate-900">Team PR note</p>
                <ul className="space-y-1 text-sm text-slate-700">{ghiChu.map(g => <li key={g} className="whitespace-pre-line rounded-md bg-amber-50 px-3 py-1.5">{g}</li>)}</ul>
              </div>
            )}
            <div>
              <p className="mb-1 text-sm font-bold text-slate-900">Dòng PR {pr ? <span className="font-medium text-slate-500">· {pr.length}</span> : null}</p>
              {loi ? <p className="text-sm text-red-700">{loi}</p> : pr === null ? <p className="text-sm text-slate-500">Đang tải dòng PR…</p> : !pr.length ? <p className="text-sm text-slate-500">Chưa có PR khớp code / mã SAP của vật liệu này.</p> : (
                <div className="overflow-x-auto custom-scrollbar">
                  <table className="w-full min-w-[46rem] text-sm">
                    <thead><tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                      {['Số PR', 'Mã SAP', 'Yêu cầu', 'Còn lại', 'Ngày PR', 'Dự kiến giao', 'Thực tế về', 'Trạng thái'].map(h => <th key={h} className={`py-1.5 pr-3 font-medium ${['Yêu cầu', 'Còn lại'].includes(h) ? 'text-right' : ''}`}>{h}</th>)}
                    </tr></thead>
                    <tbody>{pr.map((x, k) => (
                      <tr key={`${x.so_pr}-${x.pr_line}-${k}`} className="border-b border-slate-100 align-top">
                        <td className="py-1.5 pr-3 tabular-nums">{x.so_pr}{x.pr_line ? <span className="text-slate-400">/{x.pr_line}</span> : null}</td>
                        <td className="py-1.5 pr-3 tabular-nums">{x.ma_vat_tu_sap ?? '–'}</td>
                        <td className="py-1.5 pr-3 text-right tabular-nums">{so(x.so_luong_yeu_cau)} <span className="text-slate-400">{x.dvt ?? ''}</span></td>
                        <td className={`py-1.5 pr-3 text-right tabular-nums ${Number(x.so_luong_con_lai) > 0 ? 'font-semibold text-slate-900' : 'text-slate-400'}`}>{so(x.so_luong_con_lai)}</td>
                        <td className="py-1.5 pr-3 tabular-nums">{x.ngay_pr ? ngay(String(x.ngay_pr)) : '–'}</td>
                        <td className="py-1.5 pr-3 tabular-nums">{x.ngay_du_kien ? ngay(String(x.ngay_du_kien)) : '–'}</td>
                        <td className="py-1.5 pr-3 tabular-nums">{x.ngay_ve ? ngay(String(x.ngay_ve)) : '–'}</td>
                        <td className="py-1.5 pr-3">{x.trang_thai ?? ''}</td>
                      </tr>))}</tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
// Nhóm sheet 03 => số nhóm SAP (đối chiếu mã SAP với vat_tu.nhom_vt 25/11/2026; 1 nhóm của file có thể gồm nhiều nhóm SAP).
// VẬT TƯ KHÁC gồm nhiều nhóm lẻ nên không gắn số.
const SO_SAP: Record<string, string> = {
  'GỖ': '101', 'TẤM/VÁN': '102, 103, 104', 'VẢI/DA/MÂY': '106, 107, 109', 'KIM LOẠI': '105', 'KÍNH': '110', 'ĐÁ': '111', 'PHỤ KIỆN': '115', 'GIA CÔNG': '806',
};
const nhomSap = (n: string): string => {
  const ten = boSo(n).trim(), so = SO_SAP[ten.toUpperCase()];
  if (!ten) return '(chưa ghi nhóm)';
  const dep = ten.split('/').map(x => { const y = x.trim().toLowerCase(); return y.charAt(0).toUpperCase() + y.slice(1); }).join('/ ');
  return so ? `${so} - ${dep}` : dep;
};
/** Bước của vật liệu theo vòng đời (cột TÌNH TRẠNG VẬT TƯ sheet 03; trống thì theo tình trạng mẫu) */
// 8 bước + HỦY theo bảng chuẩn TÌNH TRẠNG VẬT LIỆU / BOP-M2 của file công trình (người dùng 26/11/2026): giữ đúng số thứ tự 01..08.
// Màu: bước mẫu (01–04, 08) tím nhạt, lập PR vàng, lập PO xanh dương, đã nhập kho xanh lá, HỦY xám. Màu dùng style vì lớp Tailwind động dễ bị lược.
const BUOC_CHUAN: [string, string, string][] = [
  ['01', 'M001', '#e0e7ff'], ['02', 'M002', '#e0e7ff'], ['03', 'M003', '#c7d2fe'], ['04', 'M004', '#c7d2fe'],
  ['05', 'M005', '#fde68a'], ['06', 'M006', '#bfdbfe'], ['07', 'M007', '#a7f3d0'], ['08', 'M008', '#ddd6fe'],
];
const TEN_BUOC_CHUAN: Record<string, string> = { '01': '01. CHƯA TRÌNH MẪU', '02': '02. ĐANG TRÌNH MẪU', '03': '03. ĐÃ DUYỆT MẪU', '04': '04. PC ĐÃ NHẬN MẪU',
  '05': '05. LẬP PR', '06': '06. LẬP PO', '07': '07. ĐÃ NHẬP KHO', '08': '08. CHỈ ĐỊNH HOÀN THIỆN BỀ MẶT' };
const buocInfo = (b: string): [number, string, string] => {
  const x = BUOC_CHUAN.find(z => z[0] === b.slice(0, 2));
  return x ? [Number(x[0]), x[2], x[1]] : /HỦY|HUỶ/i.test(b) ? [90, '#e2e8f0', 'HỦY'] : [99, '#f1f5f9', ''];
};
const buocVl = (r: DongVl): string => {
  const x = (r.tt_vat_tu || r.tt_mau || '').split('\n')[0].trim();
  // cùng số bước thì quy về đúng tên chuẩn (file có chỗ viết thường / thiếu dấu)
  return TEN_BUOC_CHUAN[x.slice(0, 2)] ?? (x || '(chưa ghi)');
};
/** Các bước để vẽ: đủ 8 bước chuẩn + HỦY / bước lạ nếu có vật liệu */
const dsBuoc = (rows: DongVl[]) => [...new Set([...Object.values(TEN_BUOC_CHUAN), ...rows.map(buocVl)])]
  .sort((a, b) => buocInfo(a)[0] - buocInfo(b)[0] || a.localeCompare(b, 'vi', { numeric: true }));
/** '05. LẬP PR' -> '05. Lập PR' (giữ số bước như bảng chuẩn của file) */
const tenBuoc = (b: string) => { const so = /^\d{2}\./.test(b) ? `${b.slice(0, 2)}. ` : ''; return so + vietThuong(b).replace(/\b(pr|po|pc)\b/gi, m => m.toUpperCase()); };
/** Màu chữ nhãn bước: 07 xanh lá, 06 xanh dương, 05 vàng, còn lại xám */
const mauBuoc = (b: string) => (b.startsWith('07') ? 'text-emerald-700' : b.startsWith('06') ? 'text-blue-700' : b.startsWith('05') ? 'text-amber-700' : 'text-slate-700');
/** Bảng nhóm × bước: mỗi ô = số vật liệu, bấm để lọc danh mục bên dưới */
const VongDoiVl = ({ rows, onChon }: { rows: DongVl[]; onChon: (x: { nhom: string; tt: string; n: number }) => void }) => {
  // vật liệu ghi bước kiểu khác (vd '07. Đã nhập kho' viết thường) gộp vào bước chuẩn cùng số; chỉ vẽ bước có mã
  const tatCa = dsBuoc(rows);
  const buoc = tatCa.filter(b => rows.some(r => buocVl(r) === b));
  const trong = tatCa.filter(b => !buoc.includes(b)).map(b => buocInfo(b)[2] || tenBuoc(b));
  const nhom = [...new Set(rows.map(r => r.nhom ?? ''))].sort();
  const dem = (n: string, b: string) => rows.filter(r => (r.nhom ?? '') === n && buocVl(r) === b).length;
  return (
    <div className="overflow-x-auto custom-scrollbar">
      <table className={`w-full table-fixed border-separate border-spacing-1 ${buoc.length > 4 ? 'min-w-[48rem]' : 'min-w-[32rem]'}`}>
        <thead><tr className="text-sm text-slate-500"><th className="w-56 py-1 text-left font-medium">Nhóm</th>
          {buoc.map(b => <th key={b} className="px-1 py-1 text-center align-bottom text-xs font-medium leading-tight">{tenBuoc(b) || b}{buocInfo(b)[2] && <span className="mt-0.5 block font-semibold text-slate-400">{buocInfo(b)[2]}</span>}</th>)}<th className="w-16 py-1 text-right font-medium">Tổng</th></tr></thead>
        <tbody>{nhom.map(n => (
          <tr key={n}>
            <td className="whitespace-nowrap py-1 pr-3 font-semibold text-slate-900">{n ? nhomSap(n) : '(chưa ghi nhóm)'}</td>
            {buoc.map(b => { const x = dem(n, b); return (
              <td key={b} className="p-0"><button type="button" disabled={!x} onClick={() => onChon({ nhom: n, tt: b, n: x })}
                style={x ? { background: buocInfo(b)[1] } : undefined} className={`block w-full rounded-lg py-2.5 text-center font-bold tabular-nums ${x ? 'text-slate-900 hover:ring-2 hover:ring-slate-400' : 'border border-slate-200 font-normal text-slate-300'}`}>{x || '–'}</button></td>
            ); })}
            <td className="py-1 text-right font-bold tabular-nums text-slate-900">{rows.filter(r => (r.nhom ?? '') === n).length}</td>
          </tr>
        ))}</tbody>
        <tfoot><tr className="text-slate-900">
          <td className="border-t border-slate-300 py-1.5 pr-3 font-semibold">Tổng</td>
          {buoc.map(b => <td key={b} className="border-t border-slate-300 py-1.5 text-center font-bold tabular-nums">{rows.filter(r => buocVl(r) === b).length}</td>)}
          <td className="border-t border-slate-300 py-1.5 text-right font-bold tabular-nums">{rows.length}</td>
        </tr></tfoot>
      </table>
      {trong.length > 0 && <p className="mt-1 text-xs text-slate-400">Không có mã ở {trong.join(', ')}.</p>}
    </div>
  );
};
/** Danh mục vật liệu đang dùng ở công trình (sheet 03_MATERIALS) dạng thẻ ảnh — lọc nhóm, tìm, bấm thẻ xem chi tiết */
const DanhMucVl = ({ hs, loc }: { hs: HoSo; /** bấm ô bảng vòng đời => lọc nhóm + bước */ loc?: { nhom: string; tt: string; n: number } | null }) => {
  const dm = hs.vatLieu.danhMuc;
  const [nhom, setNhom] = useState('');
  const [tt, setTt] = useState('');
  useEffect(() => { if (loc) { setNhom(loc.nhom); setTt(loc.tt); setMoHet(true); } }, [loc]);
  const [tim, setTim] = useState('');
  const [xem, setXem] = useState<DongVl | null>(null);
  // Mặc định chỉ hiện 1 dòng thẻ (thiết kế 25/11/2026), "Xem tất cả" để sổ hết; số cột đọc từ lưới (đổi theo bề rộng)
  const [moHet, setMoHet] = useState(false);
  const [soCot, setSoCot] = useState(6);
  const quan = useRef<ResizeObserver | null>(null);
  const gridRef = useCallback((el: HTMLDivElement | null) => {
    quan.current?.disconnect();
    if (!el) return;
    const doc = () => setSoCot(Math.max(1, getComputedStyle(el).gridTemplateColumns.split(' ').filter(Boolean).length));
    doc();
    quan.current = new ResizeObserver(doc);
    quan.current.observe(el);
  }, []);
  useEffect(() => { if (!loc) setMoHet(false); }, [nhom, tim, loc]);
  if (dm === undefined || dm === null) return <ChuaCo nguon="sheet 03_MATERIALS file Production Status" can="Chưa nạp — chạy nap_danh_muc_vl.py." />;
  if (!dm.rows.length) return <p className="text-sm text-slate-500">File công trình chưa có dòng vật liệu nào ở sheet 03_MATERIALS{dm.file?.loi ? ` (${dm.file.loi})` : ''}.</p>;
  const t = tim.trim().toUpperCase();
  const rows = dm.rows.filter(r => (!nhom || (r.nhom ?? '') === nhom) && (!tt || buocVl(r) === tt) && (!t || `${r.code ?? ''} ${r.mo_ta ?? ''} ${r.vi_tri ?? ''} ${r.ten_vt ?? ''}`.toUpperCase().includes(t)));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {/* chọn nhóm ở cây bên trái; ở đây chỉ còn chip bộ lọc đang bật (từ bảng bước) */}
        {loc && nhom && <button type="button" onClick={() => setNhom('')} className="rounded-full bg-blue-50 px-3 py-1.5 text-sm font-semibold text-blue-700 hover:bg-blue-100">{nhomSap(nhom)} ×</button>}
        {tt && <button type="button" onClick={() => setTt('')} className="rounded-full bg-blue-50 px-3 py-1.5 text-sm font-semibold text-blue-700 hover:bg-blue-100">{tenBuoc(tt)} ×</button>}
        <input value={tim} onChange={e => setTim(e.target.value)} placeholder="Tìm code / mô tả / vị trí" className="ml-auto h-9 w-56 rounded-lg border border-slate-300 px-3 text-sm outline-none" />
      </div>
      <div ref={gridRef} className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-6">
        {(moHet ? rows : rows.slice(0, soCot)).map(r => (
          <button key={r.dong} type="button" onClick={() => setXem(r)} className="group overflow-hidden rounded-lg bg-white text-left">
            <div className="relative">
              {r.anh.length ? <AnhVl hash={r.anh[0]} alt={r.code ?? ''} className="aspect-[16/9] w-full rounded-lg" />
                : <div className="flex aspect-[16/9] w-full items-center justify-center rounded-lg bg-slate-100 text-sm text-slate-400">Chưa có ảnh</div>}
              {r.anh.length > 1 && <span className="absolute bottom-1 right-1 rounded bg-slate-900/70 px-1.5 text-[10px] font-semibold text-white">{r.anh.length} ảnh</span>}
            </div>
            <div className="pt-2">
              <p className="line-clamp-2 text-[0.9375rem] font-semibold text-slate-900" title={r.mo_ta ?? ''}>{r.code || '—'} {(r.mo_ta ?? '').split('\n')[0]}</p>
              {r.vi_tri && <p className="truncate text-[0.8125rem] text-slate-500" title={r.vi_tri}>{r.vi_tri.replace(/\n/g, ', ')}</p>}
              <p className={`text-sm font-semibold ${mauBuoc(buocVl(r))}`}>{tenBuoc(buocVl(r))}</p>
            </div>
          </button>
        ))}
      </div>
      {rows.length > soCot && (
        <button type="button" onClick={() => setMoHet(v => !v)} aria-expanded={moHet}
          className="text-sm font-semibold text-blue-700 hover:underline">
          {moHet ? 'Thu gọn' : `Xem cả ${rows.length} vật liệu`}
        </button>
      )}
      {!rows.length && <p className="text-sm text-slate-500">Không có vật liệu khớp.</p>}
      {dm.file && <p className="text-[11px] text-slate-400">Nguồn: {dm.file.ten_file} · sửa {dm.file.sua_luc}</p>}
      {xem && <CuaSoVl v={xem} hs={hs} onClose={() => setXem(null)} />}
    </div>
  );
};

/** 1 nhóm vật liệu: số mã theo bước (bấm để lọc) + danh sách ảnh, code, tên, vị trí, cần, ngày về, tình trạng */
const VatLieuNhom = ({ hs, nhom }: { hs: HoSo; nhom: string }) => {
  // Bước: bấm nhiều ô để gộp (vd 05 + 06 chưa về, người dùng 28/11/2026), [] = tất cả
  const [tt, setTt] = useState<string[]>([]);
  const [tim, setTim] = useState('');
  const [xem, setXem] = useState<DongVl | null>(null);
  const rows = (hs.vatLieu.danhMuc?.rows ?? []).filter(r => (r.nhom ?? '') === nhom);
  const buoc = dsBuoc(rows).filter(b => rows.some(r => buocVl(r) === b));
  // Ngày về: dòng PR cùng code vật liệu / cùng mã SAP — đã về thì ngày thực tế, chưa thì ngày dự kiến
  const homNay = new Date();
  const { rows: prDong } = usePrDong(hs);
  const ngayVe = (r: DongVl): React.ReactNode => {
    if (!prDong) return <span className="text-slate-400" title="Đang tải dòng PR">…</span>;
    const ma = (r.ma_sap ?? '').split('\n').map(x => x.trim()).filter(Boolean), code = (r.code ?? '').trim().toUpperCase();
    const pr = prDong.filter(x => (code && String(x.code_vat_lieu ?? '').trim().toUpperCase() === code) || ma.includes(String(x.ma_vat_tu_sap ?? '').trim()));
    const ve = pr.map(x => x.ngay_ve as string | null).filter(Boolean).sort().pop();
    if (ve) return <span className="whitespace-nowrap text-slate-700" title="Ngày thực tế về"><span className="font-bold text-emerald-600">✓</span> {ngay(ve).slice(0, 5)}</span>;
    const dk = pr.map(x => x.ngay_du_kien as string | null).filter(Boolean).sort()[0];
    if (!dk) return <span className="text-slate-400">–</span>;
    const n = soNgayToiVn(dk, homNay);
    return n !== null && n < 0
      ? <span className="whitespace-nowrap font-semibold text-red-700" title="Đã qua ngày dự kiến về, chưa về">dk {ngay(dk).slice(0, 5)}<span className="block text-xs">trễ {-n} ngày</span></span>
      : <span className="whitespace-nowrap text-slate-500" title="Ngày dự kiến về">dk {ngay(dk).slice(0, 5)}</span>;
  };
  // Ô Cần lỗi công thức ở sheet 03 => '–'; cột Cần / Vị trí trống > 80% số mã thì ẩn
  const loiCt = (x: string | null | undefined) => /^#(VALUE!|REF!|N\/A|DIV\/0!)/i.test(String(x ?? '').trim());
  const oCan = (r: DongVl): React.ReactNode => (loiCt(r.sl_qs) || loiCt(r.dvt_qs)
    ? <span className="text-slate-400" title="Lỗi công thức ở sheet 03">–</span>
    : String(r.sl_qs ?? '').trim() ? slQsVn(r.sl_qs, r.dvt_qs) : '–');
  const itQua = (f: (r: DongVl) => boolean) => rows.length > 0 && rows.filter(f).length / rows.length > 0.8;
  const anCan = itQua(r => loiCt(r.sl_qs) || !String(r.sl_qs ?? '').trim());
  const anViTri = itQua(r => !String(r.vi_tri ?? '').trim());
  const tk = tim.trim().toUpperCase();
  const hien = rows.filter(r => khopLoc(tt, buocVl(r)) && (!tk || `${r.code ?? ''} ${r.mo_ta ?? ''} ${r.vi_tri ?? ''}`.toUpperCase().includes(tk)));
  const daNhap = rows.filter(r => buocVl(r).startsWith('07')).length;
  return (
    <Khoi>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="text-xl font-bold text-slate-900">{tenNhomVl(nhom)}: {rows.length} mã{rows.length && daNhap === rows.length ? ', đã nhập kho đủ' : daNhap ? `, ${daNhap} đã nhập kho` : ''}</h3>
        <input value={tim} onChange={e => setTim(e.target.value)} placeholder="Tìm code, mô tả, vị trí" className="h-9 w-64 rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-slate-500" />
      </div>
      <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4">
        {buoc.map(b => {
          const n = rows.filter(r => buocVl(r) === b).length;
          return (
            <button key={b} type="button" onClick={() => setTt(x => batTatLoc(x, b))} aria-pressed={tt.includes(b)}
              style={{ background: buocInfo(b)[1] }} className={`flex items-center justify-between rounded-lg px-4 py-2.5 text-left ${tt.includes(b) ? 'ring-2 ring-slate-900' : 'hover:brightness-95'}`}>
              <span className="font-medium text-slate-800">{tenBuoc(b)}</span><b className="text-xl tabular-nums text-slate-900">{n}</b>
            </button>
          );
        })}
      </div>
      <BangNhe ds={hien} khoa={r => String(r.dong)} onDong={setXem} toiThieu="min-w-[52rem]" cot={[
        { ten: '', rong: 'w-24', o: r => (r.anh.length ? <AnhVl hash={r.anh[0]} alt={r.code ?? ''} className="h-14 w-20 rounded-md" /> : <span className="block h-14 w-20 rounded-md bg-slate-100" />) },
        { ten: 'Code', dam: true, rong: 'w-24', o: r => r.code || '—' },
        { ten: 'Tên vật liệu', o: r => (r.mo_ta ?? '').split('\n')[0] },
        ...(anViTri ? [] : [{ ten: 'Vị trí', o: (r: DongVl) => <span className="line-clamp-2 text-sm">{(r.vi_tri ?? '').replace(/\n/g, ', ')}</span> }]),
        ...(anCan ? [] : [{ ten: 'Cần', phai: true, o: oCan }]),
        { ten: 'Ngày về', phai: true, o: ngayVe },
        { ten: 'Tình trạng', phai: true, o: r => { const b = buocVl(r); return <b className={mauBuoc(b)}>{tenBuoc(b)}</b>; } },
      ]} />
      {!hien.length && <Trong>Không có vật liệu khớp.</Trong>}
      {xem && <CuaSoVl v={xem} hs={hs} onClose={() => setXem(null)} />}
    </Khoi>
  );
};

/** Ô ảnh vật liệu: ảnh nhỏ (lấy theo mã SAP, không có thì theo code VL của công trình); bấm xem ảnh lớn */
const OAnhVl = ({ ds, vl, ten, onXem, onXemVl }: { ds: AnhNoiBo[] | undefined; vl?: DongVl; ten: string; onXem: (ds: AnhNoiBo[], ten: string) => void; onXemVl: (v: DongVl) => void }) => {
  // Ưu tiên ảnh sheet 03 của chính công trình (dòng vật liệu khớp mã SAP / code VL), không có mới lấy kho ảnh vật tư
  if (vl?.anh.length) return (
    <button type="button" onClick={() => onXemVl(vl)} className="relative mx-auto block h-12 w-12 overflow-hidden rounded-md border border-slate-200 hover:ring-2 hover:ring-blue-400"
      title={`${vl.code ?? ''} — xem vật liệu`}>
      <AnhVl hash={vl.anh[0]} alt={ten} className="h-12 w-12" />
    </button>
  );
  if (!ds?.length) return <span className="text-xs text-slate-300">—</span>;
  return (
    <button type="button" onClick={() => onXem(ds, ten)} className="relative mx-auto block h-12 w-12 overflow-hidden rounded-md border border-slate-200 hover:ring-2 hover:ring-blue-400"
      title={`Xem ảnh${ds.length > 1 ? ` (${ds.length})` : ''}`}>
      <AnhNoiBoImg anh={ds[0]} alt={ten} className="h-12 w-12" duPhong={<span className="text-xs text-slate-300">—</span>} />
      {ds.length > 1 && <span className="absolute bottom-0 right-0 rounded-tl bg-slate-900/70 px-1 text-[10px] font-semibold text-white">{ds.length}</span>}
    </button>
  );
};

const VatLieu = ({ hs, t }: { hs: HoSo; t: Tinh }) => {
  const v = hs.vatLieu;
  const [moHet, setMoHet] = useState(false);
  // [] = tất cả, 'qua' = quá hạn, còn lại = trạng thái PR; chọn nhiều (người dùng 28/11/2026), dòng khớp 1 trong các mục là hiện
  const [loc, setLoc] = useState<string[]>([]);
  const [locVl, setLocVl] = useState<{ nhom: string; tt: string; n: number } | null>(null);
  const danhMucRef = useRef<HTMLDivElement | null>(null);
  const [moDong, setMoDong] = useState<string | null>(null);
  const [xemAnh, setXemAnh] = useState<{ ds: AnhNoiBo[]; ten: string } | null>(null);
  const [xemVl, setXemVl] = useState<DongVl | null>(null);
  // Dòng sheet 03 (có ảnh) theo mã SAP (ô nhiều mã) và theo code VL
  const vlTheo = useMemo(() => {
    const ma = new Map<string, DongVl>(), code = new Map<string, DongVl>();
    for (const d of v.danhMuc?.rows ?? []) {
      if (!d.anh.length) continue;
      for (const m of (d.ma_sap ?? '').split('\n').map(x => x.trim()).filter(Boolean)) if (!ma.has(m)) ma.set(m, d);
      const c = (d.code ?? '').trim().toUpperCase();
      if (c && !code.has(c)) code.set(c, d);
    }
    return { ma, code };
  }, [v.danhMuc]);
  const vlCua = (maSap: unknown, code: unknown) => (maSap != null ? vlTheo.ma.get(String(maSap).trim()) : undefined)
    ?? (code != null ? vlTheo.code.get(String(code).trim().toUpperCase()) : undefined);
  const anhCua = (maSap: unknown, code: unknown) => {
    const m = maSap != null ? v.anhTheoMa?.[String(maSap).trim()] : undefined;
    if (m?.length) return m;
    return code != null && String(code).trim() ? v.anhTheoCode?.[String(code).trim().toUpperCase()] : undefined;
  };
  const xem = (ds: AnhNoiBo[], ten: string) => setXemAnh({ ds, ten });
  const nay = new Date();
  const { rows: prTai, loi: loiPr } = usePrDong(hs);
  const prDong = prTai ?? [];
  const quaHan = new Set(prDong.filter(t.laPrQua));
  // Thứ tự mặc định: quá ngày về (trễ nhiều trước) -> đang mua (dự kiến gần trước) -> chưa mua -> đã nhập / hủy
  const hangPr = (x: Record<string, string | number | null>) => {
    const tt = String(x.trang_thai ?? '').toUpperCase();
    return quaHan.has(x) ? 0 : /ĐÃ NHẬP|HỦY|HUỶ|ĐÓNG/.test(tt) ? 3 : /ĐANG/.test(tt) ? 1 : 2;
  };
  const dkPr = (x: Record<string, string | number | null>) => String(x.ngay_du_kien ?? '').slice(0, 10) || '9999';
  const locDong = prDong.filter(x => !loc.length || (loc.includes('qua') && quaHan.has(x)) || loc.includes(String(x.trang_thai ?? '')))
    .map((x, i) => ({ x, i, h: hangPr(x) }))
    .sort((a, b) => a.h - b.h || (a.h < 3 ? dkPr(a.x).localeCompare(dkPr(b.x)) : 0) || a.i - b.i)
    .map(z => z.x);
  // cột Code hầu như trống (>= 90% dòng PR) thì bỏ
  const coCode = prDong.filter(x => String(x.code_vat_lieu ?? '').trim()).length > prDong.length * 0.1;
  const dong = moHet ? locDong : locDong.slice(0, 12);
  const khoaPr = (x: Record<string, string | number | null>, i: number) => `${x.so_pr ?? ''}|${x.pr_line ?? ''}|${x.so_po ?? ''}|${i}`;
  const tinhTrang = (x: Record<string, string | number | null>): [string, Sac] => {
    const tt = String(x.trang_thai ?? ''), n = t.prMo(x) ? soNgayToiVn(x.ngay_du_kien as string | null, nay) : null;
    if (n !== null && n < 0) return [chuHan(n), 'do'];
    return [vietThuong(tt) || '—', /ĐÃ NHẬP/i.test(tt) ? 'xanh' : /ĐANG/i.test(tt) ? 'lam' : /CHƯA/i.test(tt) ? 'vang' : 'thuong'];
  };
  const so = (x: unknown) => (x == null || x === '' ? '' : Number.isFinite(Number(x)) ? Number(x).toLocaleString('vi-VN', { maximumFractionDigits: 3 }) : String(x));
  const dmRows = v.danhMuc?.rows ?? [];
  const cotPr: CotNhe<Record<string, string | number | null>>[] = [
    { ten: 'Ảnh', rong: 'w-14', o: x => <span onClick={e => e.stopPropagation()}><OAnhVl ds={anhCua(x.ma_vat_tu_sap, x.code_vat_lieu)} vl={vlCua(x.ma_vat_tu_sap, x.code_vat_lieu)} ten={String(x.ten_vat_tu ?? '')} onXem={xem} onXemVl={setXemVl} /></span> },
    { ten: 'Vật tư', dam: true, o: x => <>{String(x.ten_vat_tu ?? '')}<span className="block text-sm font-normal tabular-nums text-slate-500">{x.ma_vat_tu_sap ?? ''}</span></> },
    ...(coCode ? [{ ten: 'Code', o: (x: Record<string, string | number | null>) => String(x.code_vat_lieu ?? '') }] : []),
    { ten: 'Số PR', o: x => <span className="whitespace-nowrap tabular-nums">{x.so_pr ?? ''}{x.pr_line ? `/${x.pr_line}` : ''}</span> },
    { ten: 'Cần', phai: true, o: x => `${so(x.so_luong_yeu_cau)} ${String(x.dvt ?? '')}` },
    { ten: 'Còn lại', phai: true, o: x => so(x.so_luong_con_lai) },
    { ten: 'Dự kiến về', phai: true, o: x => (x.ngay_du_kien ? ngay(x.ngay_du_kien as string) : 'chưa có') },
    { ten: 'Tình trạng', phai: true, o: x => { const [c, m] = tinhTrang(x); return <b className={chuSac(m)}>{c}</b>; } },
  ];
  return (<>
    {/* số mã theo bước 05/06/07 đã có ở dòng Tổng của bảng bước bên dưới nên không lặp ở đây */}
    <DaiSo ds={[
      { nhan: 'Mã vật liệu', so: dmRows.length, phu: dmRows.length ? 'theo sheet 03_MATERIALS' : 'chưa có danh mục' },
      { nhan: 'PR quá ngày về', so: t.prQua, phu: v.prTong > v.prSoTai ? `trong ${v.prSoTai} dòng PR` : 'dòng PR', sac: t.prQua ? 'do' : 'thuong', bam: () => { setLoc(['qua']); setMoHet(false); }, tip: 'Lọc bảng mua hàng' },
    ]} />
    {dmRows.length > 0 && (
      <Khoi tieuDe="Vật liệu đang ở bước nào" phu="bấm ô để xem vật liệu">
        <VongDoiVl rows={dmRows} onChon={x => { setLocVl({ ...x }); setTimeout(() => danhMucRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50); }} />
      </Khoi>
    )}
    <div ref={danhMucRef} className="scroll-mt-32"><Khoi><DanhMucVl hs={hs} loc={locVl} /></Khoi></div>
    <Khoi tieuDe={`Mua hàng: ${v.prTong} dòng PR`} phu={v.coGia ? v.pr.filter(x => x.thanhTien).map(x => `PR ${vietThuong(x.tt).toLowerCase()} ${tienVn((x.thanhTien ?? 0) / 1e6)}`).join(' · ') : undefined}>
      {v.prSoTai && !prTai ? <Trong>{loiPr ? `Không tải được danh sách PR (${loiPr}).` : 'Đang tải danh sách PR…'}</Trong> : prDong.length ? (<>
        <div className="mb-2 flex flex-wrap gap-2">
          <NutLoc chon={!loc.length} onClick={() => setLoc([])}>Tất cả</NutLoc>
          {v.pr.map(x => <NutLoc key={x.tt} chon={loc.includes(x.tt)} onClick={() => { setLoc(l => batTatLoc(l, x.tt)); setMoHet(false); }}>{vietThuong(x.tt)} {x.soDong}</NutLoc>)}
          {t.prQua > 0 && <NutLoc chon={loc.includes('qua')} onClick={() => { setLoc(l => batTatLoc(l, 'qua')); setMoHet(false); }}>Quá ngày về {t.prQua}</NutLoc>}
        </div>
        <BangNhe cot={cotPr} ds={dong} khoa={khoaPr} toiThieu="min-w-[62rem]" onDong={x => { const k = khoaPr(x, dong.indexOf(x)); setMoDong(m => (m === k ? null : k)); }}
          chiTiet={(x, i) => (moDong === khoaPr(x, i) ? (
            <dl className="flex flex-wrap gap-x-8 gap-y-1 text-sm">
              {([['Nhà cung cấp', x.nha_cung_cap], ['Số PO', x.so_po], ['Ngày PR', x.ngay_pr ? ngay(x.ngay_pr as string) : ''], ['Ngày cần', x.ngay_can ? ngay(x.ngay_can as string) : ''], ['Thực tế về', x.ngay_ve ? ngay(x.ngay_ve as string) : ''],
                ['Thành tiền', v.coGia && x.thanh_tien ? tienVn(Number(x.thanh_tien) / 1e6) : ''], ['Ghi chú', x.team_pr_note]] as [string, unknown][]).filter(([, y]) => y).map(([k, y]) => (
                <div key={k}><dt className="text-slate-500">{k}</dt><dd className="font-semibold text-slate-900">{String(y)}</dd></div>))}
            </dl>) : null)} />
        {!locDong.length && <Trong>Không có dòng nào.</Trong>}
        {locDong.length > 12 && <XemThem onClick={() => setMoHet(m => !m)}>{moHet ? 'Thu gọn' : `Xem ${locDong.length} dòng${v.prTong > v.prSoTai ? ` (tải ${v.prSoTai} / ${v.prTong})` : ''}`}</XemThem>}
      </>) : <Trong>Chưa có PR nào ghi mã {hs.ma}.</Trong>}
    </Khoi>
    {v.tonKhoVt.length > 0 && (
      <Khoi tieuDe={`Tồn kho vật tư (ngày ${ngay(v.tonKhoVt[0].ngay)})`} phu={v.coGia ? `giá trị ${tienVn(v.tonKhoVt.reduce((a, x) => a + (x.gia_tri ?? 0), 0))}` : undefined}>
        <BangNhe ds={v.tonKhoVt} khoa={(x, i) => `${x.ma_vat_tu}|${i}`} toiThieu="min-w-[40rem]" cot={[
          { ten: 'Ảnh', rong: 'w-14', o: x => <OAnhVl ds={anhCua(x.ma_vat_tu, null)} vl={vlCua(x.ma_vat_tu, null)} ten={String(x.ten_vat_tu ?? '')} onXem={xem} onXemVl={setXemVl} /> },
          { ten: 'Vật tư', dam: true, o: x => <>{x.ten_vat_tu}<span className="block text-sm font-normal tabular-nums text-slate-500">{x.ma_vat_tu}</span></> },
          { ten: 'Nhóm', o: x => x.nhom_vat_tu },
          { ten: 'Số lượng', phai: true, o: x => `${x.so_luong?.toLocaleString('vi-VN') ?? ''} ${x.dvt ?? ''}` },
          ...(v.coGia ? [{ ten: 'Giá trị (triệu)', phai: true, o: (x: (typeof v.tonKhoVt)[number]) => (x.gia_tri != null ? trieu(x.gia_tri) : '') }] : []),
        ]} />
      </Khoi>
    )}
    {xemVl && <CuaSoVl v={xemVl} hs={hs} onClose={() => setXemVl(null)} />}
    {xemAnh && <XemAnhNoiBo ds={xemAnh.ds} start={0} ten={xemAnh.ten} coQuyenSua={false} dangDoi={null} onDoi={() => undefined} onDong={() => setXemAnh(null)} />}
  </>);
};

// 4 ---------------------------------------------------------------------------
const nhanThang = (ym: string) => `T${Number(ym.slice(5, 7))}/${ym.slice(2, 4)}`;
/** Tuần ISO (thứ 2 đầu tuần) — đánh dấu "tuần này" trong KH tuần */
const tuanIso = (d0: Date) => {
  const d = new Date(Date.UTC(d0.getFullYear(), d0.getMonth(), d0.getDate()));
  d.setUTCDate(d.getUTCDate() + 4 - (d.getUTCDay() || 7));
  return Math.ceil(((d.getTime() - Date.UTC(d.getUTCFullYear(), 0, 1)) / 86400000 + 1) / 7);
};
/** "2026-09" => "Tháng 9/2026" */
const tenThangVn = (ym: string) => `Tháng ${Number(ym.slice(5, 7))}/${ym.slice(0, 4)}`;
/** Trục tháng 2 dòng: "Tháng 9" + năm nhỏ bên dưới */
const MpTickThang = ({ x, y, payload, du }: { x?: number; y?: number; payload?: { index: number }; du: { thang: string }[] }) => {
  const d = payload ? du[payload.index] : undefined;
  if (x == null || y == null || !d) return null;
  return (
    <g transform={`translate(${x},${y})`}>
      <text y={12} textAnchor="middle" fontSize={11.5} fontWeight={600} fill="#334155">Tháng {Number(d.thang.slice(5, 7))}</text>
      <text y={25} textAnchor="middle" fontSize={10} fill="#94a3b8">{d.thang.slice(0, 4)}</text>
    </g>
  );
};
// Số trên biểu đồ (người dùng 20/11/2026): cả 3 số ghi giữa cột, mỗi số ngay trên đỉnh của nó; số nào sát nhau thì đẩy
// số cao hơn lên 1 dòng => không bao giờ đè nhau / đè lên trục tháng.
/** 2 chữ số thập phân, dấu phẩy kiểu Việt */
const so2 = (v: number) => v.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Danh sách KH tuần (triệu): < 0,1 tỷ ghi triệu, còn lại tỷ (đầu khối đã ghi đơn vị tỷ) */
const tyGon = (tr: number) => (Math.abs(tr) < 100 ? `${Math.round(tr).toLocaleString('vi-VN')} triệu` : tyVn(tr));
type TrucMap = Record<string, { scale: ((v: string | number) => number) & { bandwidth?: () => number } }>;
const MpNhanSo = ({ du, xAxisMap, yAxisMap }: { du: { ten: string; khnk: number; khsx: number; nhap: number }[]; xAxisMap?: TrucMap; yAxisMap?: TrucMap }) => {
  const xa = xAxisMap?.kh, ya = yAxisMap ? Object.values(yAxisMap)[0] : undefined;
  if (!xa || !ya) return null;
  const bw = xa.scale.bandwidth?.() ?? 0;
  return (
    <g>
      {du.map(d => {
        const cx = xa.scale(d.ten) + bw / 2;
        const ds = ([[d.khnk, '#475569', 600], [d.khsx, '#7c3aed', 600], [d.nhap, '#047857', 700]] as [number, string, number][])
          .filter(([v]) => v >= 0.005)
          .map(([v, mau, dam]) => ({ v, mau, dam, y: ya.scale(v) - 6 }))
          .sort((p, q) => q.y - p.y);   // thấp nhất (y lớn) trước
        for (let i = 1; i < ds.length; i++) if (ds[i].y > ds[i - 1].y - 13) ds[i].y = ds[i - 1].y - 13;
        return ds.map(n => <text key={n.mau} x={cx} y={n.y} textAnchor="middle" fontSize={11} fontWeight={n.dam} fill={n.mau}
          stroke="#fff" strokeWidth={3} paintOrder="stroke">{so2(n.v)}</text>);
      })}
    </g>
  );
};
type KhsxDong = { loai: string; nam: number; thang: number; tuan: number | null; ngay: string | null; hex: string; ten_hang_muc: string | null; xuong: string | null; dvt: string | null; sl: string | null; gia_tri: number };
let moKhsxToanCuc: ((v: { tieuDe: string; dong: KhsxDong[] }) => void) | null = null;
const moKhsx = (tieuDe: string, dong: KhsxDong[]) => moKhsxToanCuc?.({ tieuDe, dong });
/** Cửa sổ chi tiết KH sản xuất (dòng file KHSX) — bấm tháng / tuần ở mục Masterplan */
const CuaSoKhsx = () => {
  const [x, setX] = useState<{ tieuDe: string; dong: KhsxDong[] } | null>(null);
  useEffect(() => { moKhsxToanCuc = setX; return () => { moKhsxToanCuc = null; }; }, []);
  useEffect(() => {
    if (!x) return;
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setX(null); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [x]);
  if (!x) return null;
  const tong = x.dong.reduce((a, d) => a + d.gia_tri, 0);
  return (
    <div className={bang.cuaSoNen} onClick={() => setX(null)}>
      <div className={bang.cuaSoKhung} onClick={e => e.stopPropagation()}>
        <div className="flex items-center gap-3">
          <p className="min-w-0 flex-1 text-lg font-bold text-slate-900">{x.tieuDe} <span className="text-sm font-medium text-slate-500">· {new Set(x.dong.map(d => d.hex)).size} hạng mục · {x.dong.length} dòng</span></p>
          <button type="button" onClick={() => setX(null)} className="rounded-lg px-2 py-1 text-xl leading-none text-slate-500 hover:bg-slate-100" aria-label="Đóng">×</button>
        </div>
        <div className={`${bang.khung} min-h-0 flex-1`}>
          <table className={`${bang.table} ${bang.cuaSoBang}`}>
            <thead className={bang.thead}><tr>
              {['STT', 'Loại KH', 'Tuần', 'Ngày', 'HEX', 'Hạng mục', NHAN_KHU_VUC_SX, 'SL KH', 'Giá trị KH (triệu)'].map(h => <th key={h} className={`${bang.thC} whitespace-nowrap`}>{h}</th>)}
            </tr></thead>
            <tbody>{x.dong.map((d, i) => (
              <tr key={i} className="hover:bg-slate-50">
                <td className={bang.tdSo}>{i + 1}</td>
                <td className={bang.tdSo}>{d.loai === 'TUẦN' ? 'Tuần' : 'Tháng'}</td>
                <td className={bang.tdSo}>{d.tuan ?? ''}</td>
                <td className={bang.tdSo}>{d.ngay && /^\d{4}-\d{2}-\d{2}/.test(d.ngay) ? ngay(d.ngay.slice(0, 10)) : (d.ngay ?? '')}</td>
                <td className={bang.tdSo}>{d.hex}</td>
                <td className={`${bang.tdB} min-w-[18rem]`}>{d.ten_hang_muc ?? ''}</td>
                <td className={bang.tdSo}>{d.xuong ?? ''}</td>
                <td className={bang.tdSo}>{d.sl ?? ''}{d.dvt ? <span className="ml-1 text-xs text-slate-500">{d.dvt}</span> : null}</td>
                <td className={bang.tdSo}>{trieu1(d.gia_tri)}</td>
              </tr>))}</tbody>
            <tfoot className={bang.tfoot}><tr>
              <td colSpan={8} className={`${bang.tdB} text-center`}>TỔNG</td>
              <td className={bang.tdSo}>{trieu1(tong)}</td>
            </tr></tfoot>
          </table>
        </div>
      </div>
    </div>
  );
};
type MpDong = { ten: string; thang: string; khnk: number; khsx: number; nhap: number };
/** Tooltip biểu đồ masterplan: KHNK / KH SX / thực nhập + % đạt so KHNK */
const MpTip = ({ active, payload }: { active?: boolean; payload?: { payload: MpDong }[] }) => {
  const x = active ? payload?.[0]?.payload : undefined;
  if (!x) return null;
  const dong: [string, string, number][] = [['#94a3b8', 'KHNK', x.khnk], ['#8b5cf6', 'KH sản xuất', x.khsx], ['#059669', 'Thực nhập', x.nhap]];
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-lg">
      <p className="mb-1 text-sm font-bold text-slate-900">{tenThangVn(x.thang)}</p>
      {dong.map(([m, t, v]) => (
        <p key={t} className="flex items-center gap-2"><i className="inline-block h-2 w-2 rounded-full" style={{ background: m }} />
          <span className="text-slate-600">{t}</span><b className="ml-auto pl-4 tabular-nums text-slate-900">{tienVn(v * 1000)}</b></p>
      ))}
      {x.khnk > 0 && <p className="mt-1 border-t border-slate-100 pt-1 text-slate-600">Đạt <b className={x.nhap >= x.khnk ? 'text-emerald-700' : 'text-red-600'}>{Math.round((x.nhap / x.khnk) * 100)}%</b> KHNK</p>}
    </div>
  );
};
/** Các tháng có kế hoạch / thực nhập (tỷ): KHNK, KH sản xuất tháng, thực nhập */
function thangKeHoach(hs: HoSo) {
  const mp = hs.masterplan;
  // KHNK file: "KHNK T11" => tháng 11 của năm trước tháng đầu dạng "01-27"
  const dauMmYy = mp.khnk.map(x => /^(\d{2})-(\d{2})$/.exec(x.nhan)).find(Boolean);
  const namDau = dauMmYy ? 2000 + Number(dauMmYy[2]) : new Date().getFullYear();
  const thangDau = dauMmYy ? Number(dauMmYy[1]) : 1;
  const ym = (x: { nhan: string }) => {
    const a = /^(\d{2})-(\d{2})$/.exec(x.nhan); if (a) return `20${a[2]}-${a[1]}`;
    const b = /T\s*(\d{1,2})$/i.exec(x.nhan); const m = b ? Number(b[1]) : 1;
    return `${m > thangDau ? namDau - 1 : namDau}-${String(m).padStart(2, '0')}`;
  };
  const thang = new Map<string, { thang: string; khnk: number; khsx: number; nhap: number }>();
  const o = (k: string) => { if (!thang.has(k)) thang.set(k, { thang: k, khnk: 0, khsx: 0, nhap: 0 }); return thang.get(k)!; };
  mp.khnk.forEach(x => { o(ym(x)).khnk += x.v; });
  mp.khsx.filter(x => x.loai.includes('THÁNG')).forEach(x => { o(`${x.nam}-${String(x.thang).padStart(2, '0')}`).khsx += x.giaTri; });
  mp.nhapTheoThang.forEach(x => { o(x.thang).nhap += x.giaTri; });
  const tatCa = [...thang.values()].sort((a, b) => a.thang.localeCompare(b.thang));
  // Bỏ các tháng trống ở 2 đầu (file KHNK có cột tới 06-27 dù công trình đã hết kế hoạch)
  const co = (x: (typeof tatCa)[number]) => Math.abs(x.khnk) + Math.abs(x.khsx) + Math.abs(x.nhap) > 0.5;
  const dauI = tatCa.findIndex(co), cuoiI = tatCa.length - 1 - [...tatCa].reverse().findIndex(co);
  return (dauI < 0 ? [] : tatCa.slice(dauI, cuoiI + 1))
    .map(x => ({ ...x, ten: nhanThang(x.thang), khnk: x.khnk / 1000, khsx: x.khsx / 1000, nhap: x.nhap / 1000 }));
}
const Masterplan = ({ hs, t: tinh }: { hs: HoSo; t: Tinh }) => {
  const mp = hs.masterplan;
  const du = tinh.khThang
    // vẽ: tháng không có số => để trống (không vẽ 0 ở tháng tương lai / tháng chưa có KH SX)
    .map(x => ({ ...x, khsxVe: x.khsx > 0.005 ? x.khsx : null, nhapVe: x.nhap > 0.005 ? x.nhap : null }));
  const t = hs.thongTin;
  // KH tuần: bỏ tuần < 0,5 triệu (số lẻ)
  const tuan = mp.khsx.filter(x => x.loai.includes('TUẦN') && Math.abs(x.giaTri) >= 0.5);
  const dongKh = mp.khsxDong ?? [];
  const laTuan = (d: KhsxDong) => d.loai.includes('TUẦN');
  const moThang = (nam: number, thang: number) => moKhsx(`KH sản xuất tháng ${thang}/${nam}`, dongKh.filter(d => !laTuan(d) && d.nam === nam && d.thang === thang));
  const khThang = (nam: number, thang: number) => mp.khsx.filter(x => !x.loai.includes('TUẦN') && x.nam === nam && x.thang === thang).reduce((a, x) => a + x.giaTri, 0);
  const homNay = new Date();
  const thangNayYm = `${homNay.getFullYear()}-${String(homNay.getMonth() + 1).padStart(2, '0')}`;
  const thangNay = du.some(x => x.thang === thangNayYm) ? nhanThang(thangNayYm) : null;
  const namNay = homNay.getFullYear(), tuanNay = tuanIso(homNay);
  // KH tuần gom theo tháng, mới nhất lên trên
  const tuanTheoThang: { k: string; nam: number; thang: number; tong: number; ds: typeof tuan }[] = [];
  [...tuan].sort((a, b) => b.nam - a.nam || b.thang - a.thang || (b.tuan ?? 0) - (a.tuan ?? 0)).forEach(x => {
    const k = `${x.nam}-${x.thang}`;
    let g = tuanTheoThang.find(y => y.k === k);
    if (!g) { g = { k, nam: x.nam, thang: x.thang, tong: 0, ds: [] }; tuanTheoThang.push(g); }
    g.ds.push(x); g.tong += x.giaTri;
  });
  const nhomTuan = tuanTheoThang.filter(g => Math.abs(g.tong) >= 0.5);
  // Dòng so sánh đầu khối (triệu): còn phải nhập vs KHNK còn lại từ tháng này (tháng này chỉ tính phần KH chưa nhập)
  const conPhaiNhap = Math.max(tinh.giaTri - tinh.daNhap, 0);
  const khnkConLai = du.filter(x => x.thang >= thangNayYm)
    .reduce((a, x) => a + (x.thang === thangNayYm ? Math.max(x.khnk - x.nhap, 0) : x.khnk), 0) * 1000;
  const lech = khnkConLai - conPhaiNhap;
  const lechDo = Math.abs(lech) >= 0.5 && Math.abs(lech) > 0.05 * conPhaiNhap;
  const coKhnk = du.some(x => x.khnk > 0.005);
  const ymBot = t.botDuAn?.slice(0, 7) ?? null;
  const cuoiKhnk = [...du].reverse().find(x => x.khnk > 0.005)?.thang ?? null;
  const sauBot = !!ymBot && !!cuoiKhnk && cuoiKhnk > ymBot;
  const botTrenTruc = ymBot && du.some(x => x.thang === ymBot) ? nhanThang(ymBot) : null;
  const quaHan = tinh.khongHuy.filter(laTreBot);
  const dongPhu = (<>
    {tinh.tongBv > 0 && <span className={tinh.daBv >= tinh.tongBv ? 'font-semibold text-emerald-700' : ''}>Bản vẽ {tinh.daBv}/{tinh.tongBv} HM</span>}
    {quaHan.length > 0 && <button type="button" onClick={() => moDsHex('Hạng mục quá ngày giao chưa nhập', quaHan)}
      className="rounded font-semibold text-red-700 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500">HM quá ngày giao chưa nhập: {quaHan.length}</button>}
  </>);
  // Ngày nạp kế hoạch sản xuất: cũ hơn tuần này thì báo, khỏi tưởng tuần này không có kế hoạch
  const [napKhsx, setNapKhsx] = useState<Date | null>(null);
  const mocKhsx = useMocBang(['khsx']);
  useEffect(() => {
    const ac = new AbortController();
    fetch(`${API_BASE_URL}/check-versions`, { signal: ac.signal }).then(x => (x.ok ? x.json() : null))
      .then((v: { khsx?: unknown } | null) => { if (!ac.signal.aborted) setNapKhsx(docMoc(v?.khsx)); }).catch(() => undefined);
    return () => ac.abort();
  }, [mocKhsx]);
  const khsxCu = keHoachCu(napKhsx, homNay);
  const chuNap = napKhsx ? `${String(napKhsx.getDate()).padStart(2, '0')}/${String(napKhsx.getMonth() + 1).padStart(2, '0')}` : '';
  const canhBaoKh = khsxCu ? `Kế hoạch sản xuất nạp lần cuối ${chuNap}, chưa có kế hoạch tuần ${tuanNay}.` : null;
  const [soSanh, setSoSanh] = useState<string | null>(null);
  return (
    <>
      {!coKhnk && !nhomTuan.length ? (
        <Khoi><p className="flex flex-wrap gap-x-4 gap-y-1 text-slate-700"><span>Chưa có trong bảng KHNK · Thực nhập {tienVn(tinh.daNhap)}</span>{dongPhu}</p></Khoi>
      ) : (
        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_26rem]">
          {!coKhnk ? (
            <div className="min-w-0 self-start rounded-xl border border-slate-200 bg-white px-6 py-5">
              <p className="flex flex-wrap gap-x-4 gap-y-1 text-slate-700"><span>Chưa có trong bảng KHNK · Thực nhập {tienVn(tinh.daNhap)}</span>{dongPhu}</p>
            </div>
          ) : (
          <div className="min-w-0 rounded-xl border border-slate-200 bg-white px-6 py-5">
            <div className="flex flex-wrap items-baseline gap-x-5 gap-y-1">
              <h3 className="text-lg font-bold text-slate-900">Kế hoạch nhập kho và thực nhập <span className="text-sm font-medium text-slate-500">tỷ đồng</span></h3>
              <span className="ml-auto flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
                <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-[#cbd5e1] align-middle" />KHNK</span>
                <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-[#a78bfa] align-middle" />KH sản xuất</span>
                <span><i className="mr-1 inline-block h-2.5 w-2.5 rounded-sm bg-[#059669] align-middle" />Thực nhập</span>
              </span>
            </div>
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-700">
              <span className={lechDo ? 'font-semibold text-red-700' : ''}>Còn phải nhập {tienVn(conPhaiNhap)} · KHNK còn lại (từ tháng này) {tienVn(khnkConLai)}{Math.abs(lech) >= 0.5 ? ` (lệch ${lech > 0 ? '+' : '−'}${tienVn(Math.abs(lech))})` : ''}</span>
              {sauBot && cuoiKhnk && <span className="font-semibold text-red-700">KHNK kéo tới {nhanThang(cuoiKhnk)}, sau BOT {ngay(t.botDuAn)}</span>}
              {dongPhu}
            </p>
            <div className="mt-3 h-80">
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={du} margin={{ top: 16, right: 24, left: 0, bottom: 0 }} className="cursor-pointer"
                  onClick={(e: { activeTooltipIndex?: number } | null) => { const d = e?.activeTooltipIndex != null ? du[e.activeTooltipIndex] : undefined; if (d) setSoSanh(d.thang); }}>
                  <CartesianGrid stroke="#f1f5f9" vertical={false} />
                  <XAxis xAxisId="kh" dataKey="ten" tick={<MpTickThang du={du} />} tickLine={false} axisLine={{ stroke: '#e2e8f0' }} interval="preserveStartEnd" height={34} />
                  <YAxis tick={{ fontSize: 11, fill: '#64748b' }} width={36} tickLine={false} axisLine={false} domain={[0, (m: number) => Math.ceil(m * 1.25)]} />
                  {thangNay && <ReferenceLine xAxisId="kh" x={thangNay} stroke="#94a3b8" strokeDasharray="4 3" label={{ value: 'Tháng này', position: 'insideTopRight', fontSize: 11, fill: '#64748b' }} />}
                  {botTrenTruc && <ReferenceLine xAxisId="kh" x={botTrenTruc} stroke="#dc2626" strokeDasharray="4 3" label={{ value: 'BOT', position: 'insideTopLeft', fontSize: 11, fontWeight: 700, fill: '#dc2626' }} />}
                  <Tooltip cursor={{ fill: '#f8fafc' }} content={<MpTip />} />
                  {/* Mỗi tháng 3 cột cạnh nhau: KHNK, KH sản xuất tháng, thực nhập (thiết kế 26/11/2026) */}
                  <Bar xAxisId="kh" dataKey="khnk" name="KHNK" fill="#cbd5e1" isAnimationActive={false} maxBarSize={22} radius={[3, 3, 0, 0]} />
                  <Bar xAxisId="kh" dataKey="khsxVe" name="KH sản xuất tháng" fill="#a78bfa" isAnimationActive={false} maxBarSize={22} radius={[3, 3, 0, 0]} />
                  <Bar xAxisId="kh" dataKey="nhapVe" name="Thực nhập" fill="#059669" isAnimationActive={false} maxBarSize={22} radius={[3, 3, 0, 0]} />
                  <Customized component={(p: object) => <MpNhanSo du={du} {...p} />} />
                </ComposedChart>
              </ResponsiveContainer>
            </div>
          </div>
          )}
          <div className="flex max-h-[26rem] flex-col rounded-xl border border-slate-200 bg-white">
            <div className="border-b border-slate-100 px-6 pb-2 pt-5">
              <h3 className="text-lg font-bold text-slate-900">Kế hoạch sản xuất theo tuần <span className="text-sm font-medium text-slate-500">tỷ đồng{chuNap ? `, nạp ${chuNap}` : ''}</span></h3>
              {canhBaoKh && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">{canhBaoKh}</p>}
            </div>
            {nhomTuan.length ? (
              <div className="min-h-0 flex-1 overflow-y-auto custom-scrollbar">
                {nhomTuan.map(g => {
                  const ymG = `${g.nam}-${String(g.thang).padStart(2, '0')}`, khT = khThang(g.nam, g.thang);
                  const nhapNay = ymG === thangNayYm ? (du.find(z => z.thang === ymG)?.nhap ?? 0) * 1000 : null;
                  return (
                  <div key={g.k}>
                    <p className="sticky top-0 flex flex-wrap items-baseline gap-x-2 whitespace-nowrap bg-slate-50 px-6 py-1.5 text-sm font-bold text-slate-600">T{g.thang}/{g.nam}
                      <button type="button" onClick={() => setSoSanh(ymG)} className="font-semibold text-blue-700 hover:underline" title="So kế hoạch tháng, kế hoạch tuần và thực nhập theo hạng mục">so sánh</button>
                      {Math.abs(khT) >= 0.5
                        ? <button type="button" onClick={() => moThang(g.nam, g.thang)} className="ml-auto font-semibold text-violet-700 hover:underline" title="Xem hạng mục KH tháng">tháng {tyGon(khT)}</button>
                        : <span className="ml-auto font-medium text-slate-400">chưa có KH tháng</span>}
                      <button type="button" onClick={() => moKhsx(`KH sản xuất các tuần của tháng ${g.thang}/${g.nam}`, dongKh.filter(d => laTuan(d) && d.nam === g.nam && d.thang === g.thang))}
                        className="tabular-nums hover:text-blue-700 hover:underline" title="Xem hạng mục KH các tuần">tuần {tyGon(g.tong)}</button>
                      {nhapNay != null && <button type="button" onClick={() => moKho({ loai: 'nhap', ma: hs.ma, ten: t.ten, thang: ymG })}
                        className="tabular-nums font-semibold text-emerald-700 hover:underline" title="Xem phiếu nhập tháng này">nhập {tyGon(nhapNay)}</button>}</p>
                    {g.ds.map(x => {
                      const nay = x.nam === namNay && x.tuan === tuanNay;
                      return (
                        <button type="button" key={x.tuan} onClick={() => moKhsx(`KH sản xuất tuần ${x.tuan} (tháng ${x.thang}/${x.nam})`, dongKh.filter(d => laTuan(d) && d.nam === x.nam && d.thang === x.thang && d.tuan === x.tuan))}
                          className={`flex w-full items-baseline gap-2 px-6 py-1.5 text-left text-[0.9375rem] hover:bg-slate-50 ${nay ? 'bg-blue-50 font-semibold' : ''}`}>
                          <span className="w-16 text-slate-700">Tuần {x.tuan}</span>
                          <span className="text-xs text-slate-500">{x.soHex} HM</span>
                          {nay && <span className="rounded bg-blue-600 px-1.5 text-[10px] font-bold text-white">tuần này</span>}
                          <span className="ml-auto tabular-nums text-slate-900">{tyGon(x.giaTri)}</span>
                        </button>
                      );
                    })}
                  </div>
                  );
                })}
              </div>
            ) : <p className="px-6 py-3 text-slate-500">Chưa có kế hoạch tuần.</p>}
          </div>
        </div>
      )}
      {soNhom(hs, 'masterplan') > 0 && <Khoi tieuDe="File masterplan" phu={`${soNhom(hs, 'masterplan')} file`}><DanhSachFile hs={hs} ks={['masterplan']} /></Khoi>}
      {soSanh && <CuaSoSoSanhThang ma={hs.ma} ten={t.ten} ym={soSanh} keHoach={dongKh} khnk={du.find(x => x.thang === soSanh)?.khnk ?? 0}
        canhBao={soSanh === thangNayYm ? canhBaoKh : null} onClose={() => setSoSanh(null)}
        onNhap={() => { const m = soSanh; setSoSanh(null); moKho({ loai: 'nhap', ma: hs.ma, ten: t.ten, thang: m }); }} />}
    </>
  );
};

// 5 ---------------------------------------------------------------------------
// 3 bảng như file PRODUCTION STATUS (người dùng 20/11/2026): Count of HEX
//   BOP  — dòng: Tình trạng IPO × Phân loại nhóm SP, cột: BOP, lọc Tình trạng phiếu
//   BOM  — dòng: Phân loại nhóm SP HOẶC BOP (nút chuyển — file có 2 bảng), cột: Tình trạng BOP-M2, lọc IPO
//   BOT  — dòng: Tình trạng IPO × BOP, cột: Ngày cần giao (PC đề xuất), lọc ĐVT
// Tên + thứ tự công đoạn theo bảng chuẩn của app (core/botCongDoan.ts): P001 Triển khai, P002 Bản vẽ KT, P012 Có phiếu, P013 Ra phôi, GCVT, P014…
// Dùng chung cho biểu đồ công đoạn và mọi pivot (cột BOP, dòng BOP)
const TEN_CD: Record<string, string> = { ...TEN_CONG_DOAN_BOT, P023: 'Tồn kho' };
const THU_TU_CD: string[] = [...CONG_DOAN_BOT.slice(0, -1), 'P023', 'P025'];
const soBop = (a: string, b: string) => {
  const x = THU_TU_CD.indexOf(a), y = THU_TU_CD.indexOf(b);
  return (x < 0 ? 99 : x) - (y < 0 ? 99 : y) || a.localeCompare(b, 'vi', { numeric: true });
};
const soChu = (a: string, b: string) => {
  const ta = /^\(/.test(a), tb = /^\(/.test(b);   // (trống) / (blank) cuối
  return ta !== tb ? (ta ? 1 : -1) : a.localeCompare(b, 'vi', { numeric: true });
};
const ngayCot = (v: string) => (v === '(trống)' ? 'Chưa có ngày' : ngay(v));

/** nhan: chữ hiện của 1 giá trị khoá (vd nhóm SP "01. BÀN" => "G01. BÀN"); khoá gốc giữ để lọc / xếp */
type CotPivot = { ten: string; khoa: (h: HangMuc) => string; so: (a: string, b: string) => number; nhan?: (v: string) => string };
/** Bảng pivot ô màu: 1–2 cấp dòng, 1 cấp cột, dòng + cột Tổng. Số = đếm HEX hoặc giá trị còn lại (tỷ); màu đậm = số lớn */
const Pivot = ({ dong, hang, cot, nhanCot, dauCot, cotDo, nhanHang, oCanh, ten = 'Danh sách hạng mục', gia }: {
  dong: HangMuc[]; hang: CotPivot[]; cot: CotPivot; nhanCot: (v: string) => string; ten?: string; gia: boolean;
  /** tiêu đề cột hiện trên bảng (mặc định = nhanCot) */ dauCot?: (v: string) => React.ReactNode;
  /** cột tô đỏ nhạt ở tiêu đề (vd ngày đã qua) */ cotDo?: (v: string) => boolean;
  /** nhãn dòng (mặc định = giá trị khoá) */ nhanHang?: (v: string) => string;
  /** ô cần cảnh báo: tô thang đỏ thay xanh */ oCanh?: (k1: string, c: string) => boolean;
}) => {
  if (!dong.length) return <Trong>Không có hạng mục nào khớp bộ lọc.</Trong>;
  const dsCot = [...new Set(dong.map(cot.khoa))].sort(cot.so);
  const loc = (k1: string | null, k2: string | null, c: string | null) => dong.filter(h => (k1 == null || hang[0].khoa(h) === k1) && (k2 == null || !hang[1] || hang[1].khoa(h) === k2) && (c == null || cot.khoa(h) === c));
  const so = (ds: HangMuc[]) => (gia ? ds.reduce((x, h) => x + conLaiHm(h), 0) / 1000 : ds.length);
  const chu = (v: number, n: number) => (!n ? '–' : gia ? (v < 0.005 ? '0' : v.toLocaleString('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })) : String(n));
  const nh = (k: string | null, bac = 0) => (k == null ? k : nhanHang ? nhanHang(k) : hang[bac]?.nhan ? hang[bac].nhan!(k) : k);
  const bam = (k1: string | null, k2: string | null, c: string | null) => moDsHex([ten, nh(k1), nh(k2, 1), c != null ? `${cot.ten}: ${nhanCot(c)}` : null].filter(Boolean).join(' · '), loc(k1, k2, c));
  const k1s = [...new Set(dong.map(hang[0].khoa))].sort(hang[0].so);
  const hangs = k1s.map(k1 => ({ k1, k2s: hang[1] ? [...new Set(loc(k1, null, null).map(hang[1].khoa))].sort(hang[1].so) : [null] as (string | null)[] }));
  const oMax = Math.max(0.0001, ...hangs.flatMap(g => g.k2s.flatMap(k2 => dsCot.map(c => so(loc(g.k1, k2, c))))));
  const mau = (v: number, canh = false) => {
    const x = v / oMax;
    if (v <= 0) return 'bg-white text-slate-400';
    if (canh) return x > 0.6 ? 'bg-red-700 text-white' : x > 0.25 ? 'bg-red-500 text-white' : x > 0.05 ? 'bg-red-300 text-slate-950' : 'bg-red-200 text-red-950';
    return x > 0.6 ? 'bg-blue-700 text-white' : x > 0.25 ? 'bg-blue-400 text-slate-950' : x > 0.05 ? 'bg-blue-200 text-slate-900' : 'bg-blue-50 text-slate-900';
  };
  const O = ({ k1, k2, c, tong }: { k1: string | null; k2: string | null; c: string | null; tong?: boolean }) => {
    const ds = loc(k1, k2, c), v = so(ds), canh = !tong && k1 != null && c != null && !!oCanh?.(k1, c);
    return (
      <td className="p-0.5">
        <button type="button" disabled={!ds.length} onClick={() => bam(k1, k2, c)} title={ds.length ? `${ds.length} hạng mục, còn lại ${tyVn(ds.reduce((x, h) => x + conLaiHm(h), 0))} tỷ` : undefined}
          className={`block w-full rounded-md px-2 py-2.5 text-center text-[0.9375rem] tabular-nums ${tong ? 'bg-slate-100 font-bold text-slate-900' : `font-semibold ${mau(v, canh)}`} ${ds.length ? 'hover:ring-2 hover:ring-slate-400' : 'cursor-default'}`}>{chu(v, ds.length)}</button>
      </td>
    );
  };
  const nhom1 = hang[1] && k1s.length > 1;
  return (
    <div className="max-h-[34rem] overflow-auto custom-scrollbar">
      <table className="w-full border-separate border-spacing-0">
        <thead className="sticky top-0 z-10 bg-white"><tr className="text-sm text-slate-500">
          <th className="whitespace-nowrap py-2 pr-3 text-left font-medium">{(hang[1] ?? hang[0]) === C_PL ? 'Nhóm sản phẩm' : (hang[1] ?? hang[0]).ten}</th>
          {dsCot.map(c => <th key={c} className={`min-w-[4.75rem] px-1 py-2 text-center font-medium ${cotDo?.(c) ? 'rounded-md bg-red-50 text-red-700' : ''}`}>{dauCot ? dauCot(c) : nhanCot(c)}</th>)}
          <th className="min-w-[4.75rem] px-1 py-2 text-center font-medium">Tổng</th>
        </tr></thead>
        <tbody>
          {hangs.map(g => (
            <React.Fragment key={g.k1}>
              {nhom1 && <tr><td colSpan={dsCot.length + 2} className="pb-1 pt-3 text-sm font-bold text-slate-500">{nh(g.k1)}</td></tr>}
              {g.k2s.map(k2 => (
                <tr key={k2 ?? g.k1}>
                  <td className="whitespace-nowrap py-1 pr-3 text-[0.9375rem] font-semibold text-slate-900">{k2 != null ? nh(k2, 1) : nh(g.k1)}</td>
                  {dsCot.map(c => <O key={c} k1={g.k1} k2={k2} c={c} />)}
                  <O k1={g.k1} k2={k2} c={null} tong />
                </tr>
              ))}
            </React.Fragment>
          ))}
          <tr>
            <td className="py-1 pr-3 text-[0.9375rem] font-bold text-slate-900">Tổng</td>
            {dsCot.map(c => <O key={c} k1={null} k2={null} c={c} tong />)}
            <O k1={null} k2={null} c={null} tong />
          </tr>
        </tbody>
      </table>
    </div>
  );
};
/** Ô lọc kiểu pivot Excel, chọn nhiều như "Select Multiple Items" (người dùng 28/11/2026): [] = Tất cả */
const LocPivot = ({ nhan, gt, ds, doi }: { nhan: string; gt: readonly string[]; ds: string[]; doi: (v: string[]) => void }) => (
  <span className="inline-flex items-center gap-1.5 text-sm">
    <span className="font-medium text-slate-500">{nhan}</span>
    <LocNhieu kieu="gon" label={nhan} options={ds} selectedValues={gt} onChange={doi} widthClass="max-w-[240px]" className="[&>button]:h-9" />
  </span>
);
const C_IPO: CotPivot = { ten: 'TÌNH TRẠNG IPO', khoa: h => h.ipo, so: soChu };
const C_PL: CotPivot = { ten: 'PHÂN LOẠI NHÓM SP', khoa: h => h.pl, so: soChu, nhan: nhanNhomSP };
const C_BOP: CotPivot = { ten: 'BOP', khoa: h => h.bop, so: soBop };
// trống / '(blank)' gộp 1 cột, hiện 'Chưa khai'
const C_BOM: CotPivot = { ten: 'TÌNH TRẠNG BOP-M2', khoa: h => (bomTrong(h) ? '(blank)' : h.bom), so: soChu };
const C_NGAY: CotPivot = { ten: 'NGÀY CẦN GIAO', khoa: h => h.ngay_giao ?? '(trống)', so: soChu };
const IPO_MD = (ds: string[]): string[] => ds.filter(x => /^01\./.test(x)).slice(0, 1);
/** BOM: hạng mục chưa khai tình trạng vật tư ở BOP-M2 */
const bomTrong = (h: HangMuc) => !h.bom || h.bom === '(blank)';
/** Mã bước BOP-M2 của hạng mục ('M005'…), '' khi chưa khai */
const maBom = (h: HangMuc) => (bomTrong(h) ? '' : h.bom.trim().slice(0, 4).toUpperCase());
/** Vật tư sẵn sàng tới BOT: M007 đã nhập kho, M008 chỉ định hoàn thiện bề mặt */
const bomSan = (h: HangMuc) => maBom(h) === 'M007' || maBom(h) === 'M008';
/** Giao trong 30 ngày tới (kể cả đã qua) mà vật tư chưa sẵn sàng */
const ganGiaoChuaSan = (h: HangMuc) => !!h.ngay_giao && h.ngay_giao.slice(0, 10) <= ngayIso(new Date(Date.now() + 30 * 864e5)) && !bomSan(h);
/** Hàng pivot BOM: bước BOP-M2 (M001..M008), trống = '(blank)' cuối */
const C_BOM_HANG: CotPivot = { ten: 'Tình trạng vật tư', khoa: h => (bomTrong(h) ? '(blank)' : maBom(h) || h.bom), so: soChu };
/** Cột pivot BOM: tháng ngày cần giao 'yyyy-mm', chưa có ngày cuối */
const C_THANG: CotPivot = { ten: 'Tháng giao', khoa: h => (h.ngay_giao ? h.ngay_giao.slice(0, 7) : '(trống)'), so: soChu };
const nhanThangBom = (v: string) => (v === '(trống)' ? 'Chưa có ngày' : nhanThang(v));
/** BOT: ngày giao đã qua mà hạng mục chưa nhập / xuất kho */
function ngayIso(d: Date) { return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
const laTreBot = (h: HangMuc) => !!h.ngay_giao && h.ngay_giao.slice(0, 10) < ngayIso(new Date()) && nhomCd(h.bop) !== 'xong';

const CONG_DOAN_CHUYEN = ['GCVT', 'P012', 'P013', 'P014', 'P016', 'P018', 'P020', 'P021'];
const nhomCd = (cd: string) => (['P001', 'P002'].includes(cd) ? 'chua' : ['P022', 'P023', 'P025'].includes(cd) ? 'xong' : 'chuyen');
/** Hạng mục (không HỦY) đang ở công đoạn nào: mỗi công đoạn 1 cột, bấm ra danh sách */
const DongChayBop = ({ kh }: { kh: HangMuc[] }) => {
  const cd = [...new Set(kh.map(h => h.bop))].filter(x => x && !/HỦY|HUỶ|\(/.test(x.toUpperCase())).sort(soBop);
  const n = (c: string) => kh.filter(h => h.bop === c).length;
  const lon = Math.max(1, ...cd.map(n));
  const MAU = { chua: 'bg-slate-400', chuyen: 'bg-blue-400', xong: 'bg-emerald-600' } as const;
  const tong = (g: keyof typeof MAU) => kh.filter(h => nhomCd(h.bop) === g && cd.includes(h.bop)).length;
  return (
    <Khoi tieuDe={`${kh.length} hạng mục đang ở công đoạn nào`} phu="bấm cột để xem hạng mục">
      <div className="flex h-56 items-end gap-1.5 overflow-x-auto pb-1 custom-scrollbar">
        {cd.map(c => (
          <button key={c} type="button" onClick={() => moDsHex(`Công đoạn ${c}`, kh.filter(h => h.bop === c))} className="flex h-full min-w-[3.5rem] flex-1 flex-col items-center justify-end gap-1 rounded-lg pt-1 hover:bg-slate-50">
            <span className="text-base font-bold tabular-nums text-slate-900">{n(c)}</span>
            <span className={`w-full rounded-t ${MAU[nhomCd(c)]}`} style={{ height: `${Math.max(3, (n(c) / lon) * 150)}px` }} />
            <span className="text-sm font-semibold text-slate-700">{c}</span>
            <span className="h-4 text-xs text-slate-500">{TEN_CD[c] ?? ''}</span>
          </button>
        ))}
      </div>
      <p className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm text-slate-700">
        {([['chua', 'Chưa có phiếu (triển khai, bản vẽ KT)'], ['chuyen', 'Có phiếu, đang sản xuất'], ['xong', 'Đã nhập / xuất kho']] as [keyof typeof MAU, string][]).map(([g, l]) => (
          <span key={g} className="inline-flex items-center gap-1.5"><i className={`inline-block h-2.5 w-2.5 rounded-sm ${MAU[g]}`} />{l} <b className="tabular-nums text-slate-900">{tong(g)}</b>{g === 'chua' && kh.length ? <span className="text-slate-500">({Math.round((tong(g) / kh.length) * 100)}%)</span> : null}</span>
        ))}
      </p>
    </Khoi>
  );
};
/** Bảng đang xem do cây hồ sơ chọn (mục con bop / bom / bot), không có nút chọn riêng */
// BOP-M2 theo nhóm vật liệu (người dùng 28/11/2026 "cần biết theo nhóm vật liệu nữa"): hàng = nhóm vật liệu, cột = bước M00x;
// ô = số hạng mục có nhóm đó ở bước đó (1 hạng mục dùng nhiều nhóm => có ở nhiều hàng). Nguồn bop_m2_hex (nap_bop_m2.py) — báo ngày nạp.
const THU_TU_NHOM_M2 = ['GỖ', 'TẤM VÁN', 'VẢI/DA/MÂY', 'KIM LOẠI', 'KÍNH', 'ĐÁ', 'PHỤ KIỆN', 'GIA CÔNG', 'KHÁC'];
const BomTheoNhomVl = ({ dong, gia, napLuc }: { dong: HangMuc[]; gia: boolean; napLuc: string | null }) => {
  const coM2 = dong.filter(h => h.bom_nhom && Object.keys(h.bom_nhom).length);
  if (!coM2.length) return <Trong>Chưa có tình trạng theo nhóm vật liệu cho công trình này{napLuc ? ` (lần nạp gần nhất ${ngay(napLuc)})` : ''}. Số sẽ có sau lần chạy lịch “Ho so cong trinh” trên PC01 (7:00 và 13:00), hoặc chạy tay CHAY_HO_SO_CONG_TRINH.bat ở 13_MR_TIEN › 04_NAP_APP › ho-so-cong-trinh.</Trong>;
  const nhom = [...new Set(coM2.flatMap(h => Object.keys(h.bom_nhom!)))].sort((a, b) => ((THU_TU_NHOM_M2.indexOf(a) + 1) || 99) - ((THU_TU_NHOM_M2.indexOf(b) + 1) || 99) || a.localeCompare(b));
  const buoc = [...new Set(coM2.flatMap(h => Object.values(h.bom_nhom!).map(v => String(v).trim() || 'Chưa khai')))]
    .sort((a, b) => (a === 'Chưa khai' ? 1 : b === 'Chưa khai' ? -1 : a.localeCompare(b, 'vi', { numeric: true })));
  const o = (n: string, bc: string) => coM2.filter(h => (String(h.bom_nhom![n] ?? '').trim() || (n in h.bom_nhom! ? 'Chưa khai' : '')) === bc);
  const so = (ds: HangMuc[]) => (gia ? tyVn(ds.reduce((a, h) => a + conLaiHm(h), 0)) : String(ds.length));
  const san = (bc: string) => bc === 'M007' || bc === 'M008';
  const cu = napLuc ? Math.round((Date.now() - new Date(napLuc).getTime()) / 864e5) : null;
  const tenNhom = (n: string) => nhomSap(n === 'TẤM VÁN' ? 'TẤM/VÁN' : n);
  // tên bước của mã M00x: 'M005' -> 'Lập PR'
  const tenM2 = (m: string) => { const c = BUOC_CHUAN.find(x => x[1] === m); if (!c) return ''; const t = TEN_BUOC_CHUAN[c[0]].slice(4).toLowerCase().replace(/\b(pr|po|pc)\b/g, v => v.toUpperCase()); return t.charAt(0).toUpperCase() + t.slice(1); };
  return (<>
    <div className="overflow-x-auto custom-scrollbar">
      <table className="w-full min-w-[44rem] border-separate border-spacing-1 text-sm">
        <thead><tr className="text-slate-500">
          <th className="py-1 text-left font-medium">Nhóm vật liệu</th>
          {buoc.map(bc => <th key={bc} className="px-1 py-1 text-center font-medium leading-tight">{bc}{tenM2(bc) && <span className="block text-xs font-semibold">{tenM2(bc)}</span>}</th>)}
          <th className="px-1 py-1 text-right font-medium">Hạng mục dùng</th>
        </tr></thead>
        <tbody>{nhom.map(n => {
          const dung = coM2.filter(h => n in h.bom_nhom!);
          return (
            <tr key={n}>
              <td className="whitespace-nowrap py-1 pr-3 font-semibold text-slate-900">{tenNhom(n)}</td>
              {buoc.map(bc => { const ds = o(n, bc); return (
                <td key={bc} className="p-0"><button type="button" disabled={!ds.length} onClick={() => moDsHex(`${tenNhom(n)} · ${bc}${tenM2(bc) ? ` · ${tenM2(bc)}` : ''}`, ds)}
                  className={`block w-full rounded-lg py-2 text-center tabular-nums ${!ds.length ? 'text-slate-300' : san(bc) ? 'bg-emerald-50 font-bold text-emerald-800 hover:ring-2 hover:ring-emerald-300' : 'bg-red-50 font-bold text-red-800 hover:ring-2 hover:ring-red-300'}`}>{ds.length ? so(ds) : '–'}</button></td>
              ); })}
              <td className="py-1 text-right font-bold tabular-nums text-slate-900"><button type="button" onClick={() => moDsHex(`Hạng mục dùng ${tenNhom(n)}`, dung)} className="hover:underline">{so(dung)}</button></td>
            </tr>
          );
        })}</tbody>
      </table>
    </div>
    <p className={`mt-2 text-sm ${cu != null && cu > 7 ? 'text-amber-700' : 'text-slate-500'}`}>
      Xanh = vật tư nhóm đã sẵn sàng (M007, M008), đỏ = chưa. {coM2.length} / {dong.length} hạng mục có tình trạng theo nhóm.
      {napLuc ? ` Số theo lần nạp file ${ngay(napLuc)}${cu != null && cu > 7 ? ` (cũ ${cu} ngày, cột tình trạng chung ở các bảng khác mới hơn)` : ''}.` : ''}
    </p>
  </>);
};
const BopBomBot = ({ hs, t, bang }: { hs: HoSo; t: Tinh; bang: 'bop' | 'bom' | 'bot' }) => {
  const hm = t.hm;
  const bangXem = bang;
  const [gia, setGia] = useState(false);
  const dsIpo = [...new Set(hm.map(h => h.ipo))].sort(soChu);
  const dsPhieu = [...new Set(hm.map(h => h.phieu))].sort(soChu);
  const dsDvt = [...new Set(hm.map(h => h.dvt))].sort(soChu);
  const [phieu, setPhieu] = useState<string[]>([]);
  const [ipoBop, setIpoBop] = useState(() => IPO_MD(dsIpo));   // như file: lọc 01. ĐANG SẢN XUẤT
  // BOM: mặc định mọi IPO không HỦY để bảng cộng khớp các ô phía trên (cùng tập t.khongHuy)
  const [ipoBom, setIpoBom] = useState(() => dsIpo.filter(x => !laHuyIpo(x)));
  const [bomTheo, setBomTheo] = useState<'thang' | 'nhom' | 'pl' | 'bop'>('thang');
  const [dvt, setDvt] = useState<string[]>([]);
  const [ipoBot, setIpoBot] = useState(() => IPO_MD(dsIpo));
  const [botChiTiet, setBotChiTiet] = useState(false);
  const b = hs.bopBomBot;
  const kh = t.khongHuy, tong = (ds: HangMuc[]) => tyVn(ds.reduce((x, h) => x + conLaiHm(h), 0));
  const daPhieu = kh.filter(h => h.tinh_phieu > 0), chuaPhieu = kh.filter(h => !(h.tinh_phieu > 0)), chuyen = kh.filter(h => CONG_DOAN_CHUYEN.includes(h.bop));
  const daNhap = kh.filter(h => h.da_nhap > 0), coNgay = kh.filter(h => h.ngay_giao);
  const dongXem = bangXem === 'bop' ? hm.filter(h => (ipoBop.length ? ipoBop.includes(h.ipo) : !laHuyIpo(h.ipo)) && khopLoc(phieu, h.phieu))
    : bangXem === 'bom' ? hm.filter(h => khopLoc(ipoBom, h.ipo)) : hm.filter(h => khopLoc(ipoBot, h.ipo) && khopLoc(dvt, h.dvt));
  const chuCau = (x: string) => { const y = x.toLowerCase().replace(/\b(pr|po|pc)\b/g, v => v.toUpperCase()); return y.charAt(0).toUpperCase() + y.slice(1); };
  const tenM = (m: string) => { const c = BUOC_CHUAN.find(x => x[1] === m); return c ? TEN_BUOC_CHUAN[c[0]].slice(4) : m; };
  /** tên bước BOP-M2 cho tiêu đề cột ('' khi không phải bước chuẩn, vd HỦY) */
  const tenBuoc = (m: string) => (BUOC_CHUAN.some(x => x[1] === m) ? chuCau(tenM(m)) : '');
  // BOT: trễ / giao trong 14 ngày (kể cả đã qua) mà chưa có phiếu (còn ở P001, P002) / chưa có ngày
  const nay = ngayIso(new Date()), sau14 = ngayIso(new Date(Date.now() + 14 * 864e5));
  // BOM: tháng giao tới hết 30 ngày tới (kể cả đã qua) — ô hàng chưa sẵn sàng ở các tháng này tô đỏ
  const thangGan = ngayIso(new Date(Date.now() + 30 * 864e5)).slice(0, 7);
  const tre = kh.filter(laTreBot);
  const ganChuaPhieu = kh.filter(h => h.ngay_giao && h.ngay_giao.slice(0, 10) <= sau14 && nhomCd(h.bop) === 'chua');
  const theoNgay = (ds: HangMuc[]) => [...ds].sort((x, y) => String(x.ngay_giao).localeCompare(String(y.ngay_giao)));
  const dNgay = coNgay.map(h => (h.ngay_giao as string).slice(0, 10)).sort();
  return (<>
    {bangXem === 'bop' && <><DaiSo ds={[
      { nhan: 'Đã tính phiếu', so: `${daPhieu.length} / ${kh.length}`, phu: 'hạng mục', bam: () => moDsHex('Đã tính phiếu', daPhieu) },
      { nhan: 'Chưa tính phiếu', so: chuaPhieu.length, phu: `còn ${tong(chuaPhieu)} tỷ`, sac: chuaPhieu.length ? 'vang' : 'thuong', bam: () => moDsHex('Chưa tính phiếu', chuaPhieu) },
      { nhan: 'Đang trên chuyền', so: chuyen.length, phu: `còn ${tong(chuyen)} tỷ`, sac: 'lam', bam: () => moDsHex('Đang trên chuyền (GCVT, P012 đến P021)', chuyen) },
      { nhan: 'Đã có nhập kho', so: daNhap.length, phu: `đã nhập ${tyVn(daNhap.reduce((x, h) => x + nhapHm(h), 0))} tỷ`, sac: 'xanh', bam: () => moDsHex('Đã có nhập kho', daNhap) },
    ]} /><DongChayBop kh={kh} /></>}
    {bangXem === 'bom' && (() => {
      // Theo dõi vật tư tới BOT (người dùng 28/11/2026): đếm hạng mục không HỦY theo BOP-M2 = tình trạng vật tư chậm nhất của hạng mục
      const co = (ms: string[]) => kh.filter(h => ms.includes(maBom(h)));
      const san = kh.filter(bomSan), mua = co(['M005', 'M006']), mau = co(['M001', 'M002', 'M003', 'M004']), trong = kh.filter(bomTrong);
      const gan = theoNgay(kh.filter(ganGiaoChuaSan));
      return <DaiSo ds={[
        { nhan: 'Vật tư sẵn sàng', so: `${san.length} / ${kh.length}`, phu: 'M007 đã nhập kho, M008', sac: kh.length && san.length === kh.length ? 'xanh' : 'thuong', bam: () => moDsHex('Vật tư sẵn sàng (M007, M008)', san) },
        { nhan: 'Đang mua', so: mua.length, phu: `M005 Lập PR ${co(['M005']).length} · M006 Lập PO ${co(['M006']).length}`, sac: mua.length ? 'lam' : 'thuong', bam: () => moDsHex('Đang mua vật tư (M005, M006)', mua) },
        { nhan: 'Đang ở khâu mẫu', so: mau.length, phu: 'M001 đến M004', sac: mau.length ? 'vang' : 'thuong', bam: () => moDsHex('Vật tư đang ở khâu mẫu (M001 đến M004)', mau) },
        { nhan: 'Chưa khai', so: trong.length, phu: 'PC chưa khai BOP-M2', sac: trong.length ? 'do' : 'xanh', bam: () => moDsHex('BOP-M2 chưa khai', trong) },
        { nhan: 'Giao ≤ 30 ngày, vật tư chưa sẵn sàng', so: gan.length, phu: gan.length ? `còn ${tong(gan)} tỷ` : 'không có', sac: gan.length ? 'do' : 'xanh',
          bam: () => moDsHex('Giao trong 30 ngày tới (kể cả đã qua), vật tư chưa sẵn sàng', gan) },
      ]} />;
    })()}
    {bangXem === 'bot' && <DaiSo ds={[
      { nhan: 'Có ngày giao', so: `${coNgay.length} / ${kh.length}`, sac: coNgay.length < kh.length ? 'do' : 'xanh',
        phu: coNgay.length < kh.length ? `thiếu ${kh.length - coNgay.length} hạng mục` : dNgay.length ? `${ngay(dNgay[0]).slice(0, 5)} đến ${ngay(dNgay[dNgay.length - 1])}` : 'chưa có',
        bam: () => (coNgay.length < kh.length ? moDsHex('Chưa có ngày giao (PC đề xuất)', kh.filter(h => !h.ngay_giao)) : moDsHex('Ngày giao PC đề xuất', theoNgay(coNgay))) },
      { nhan: 'Trễ ngày giao', so: tre.length, phu: tre.length ? `còn ${tong(tre)} tỷ chưa nhập kho` : 'không có', sac: tre.length ? 'do' : 'xanh', bam: () => moDsHex('Đã qua ngày giao, chưa nhập kho', theoNgay(tre)) },
      { nhan: 'Giao ≤ 14 ngày, chưa có phiếu', so: ganChuaPhieu.length, phu: ganChuaPhieu.length ? `còn ${tong(ganChuaPhieu)} tỷ` : 'không có', sac: ganChuaPhieu.length ? 'do' : 'xanh',
        bam: () => moDsHex('Ngày giao trong 14 ngày tới (kể cả đã qua), chưa có phiếu', theoNgay(ganChuaPhieu)) },
    ]} />}
    <Khoi tieuDe={`${gia ? 'Giá trị còn lại (tỷ)' : 'Số hạng mục'} theo ${bangXem === 'bop' ? 'công đoạn' : bangXem === 'bom' ? `tình trạng vật tư${bomTheo === 'thang' ? ' và tháng giao' : bomTheo === 'nhom' ? ' từng nhóm vật liệu' : ''}` : 'ngày cần giao'}`} phu={(
      <span className="flex flex-wrap items-center gap-2">
        {bangXem === 'bop' && <><LocPivot nhan="IPO" gt={ipoBop} ds={dsIpo} doi={setIpoBop} /><LocPivot nhan="Phiếu" gt={phieu} ds={dsPhieu} doi={setPhieu} /></>}
        {bangXem === 'bom' && <><LocPivot nhan="IPO" gt={ipoBom} ds={dsIpo} doi={setIpoBom} /><NutLoc chon={bomTheo === 'thang'} onClick={() => setBomTheo('thang')}>Theo tháng giao</NutLoc><NutLoc chon={bomTheo === 'nhom'} onClick={() => setBomTheo('nhom')}>Theo nhóm vật liệu</NutLoc><NutLoc chon={bomTheo === 'pl'} onClick={() => setBomTheo('pl')}>Theo nhóm SP</NutLoc><NutLoc chon={bomTheo === 'bop'} onClick={() => setBomTheo('bop')}>Theo BOP</NutLoc></>}
        {bangXem === 'bot' && <><LocPivot nhan="IPO" gt={ipoBot} ds={dsIpo} doi={setIpoBot} /><LocPivot nhan="ĐVT" gt={dvt} ds={dsDvt} doi={setDvt} /><NutLoc chon={botChiTiet} onClick={() => setBotChiTiet(x => !x)}>Chi tiết nhóm SP</NutLoc></>}
        <span className="mx-1 h-6 w-px bg-slate-200" />
        <NutLoc chon={!gia} onClick={() => setGia(false)}>Số hạng mục</NutLoc><NutLoc chon={gia} onClick={() => setGia(true)}>Giá trị</NutLoc>
      </span>
    )}>
      {bangXem === 'bop' && <Pivot dong={dongXem} hang={[C_IPO, C_PL]} cot={C_BOP} nhanCot={x => x} ten="BOP" gia={gia} />}
      {bangXem === 'bom' && bomTheo === 'thang' && <Pivot dong={dongXem} hang={[C_BOM_HANG]} cot={C_THANG} ten="BOM" gia={gia} nhanCot={nhanThangBom}
        nhanHang={x => (x === '(blank)' ? 'Chưa khai' : tenBuoc(x) ? `${x} · ${tenBuoc(x)}` : x)}
        cotDo={x => x !== '(trống)' && x < nay.slice(0, 7)}
        oCanh={(k, c) => k !== 'M007' && k !== 'M008' && c !== '(trống)' && c <= thangGan} />}
      {bangXem === 'bom' && bomTheo === 'nhom' && <BomTheoNhomVl dong={dongXem} gia={gia} napLuc={b.bom.napLuc ?? null} />}
      {bangXem === 'bom' && bomTheo !== 'thang' && bomTheo !== 'nhom' && <Pivot dong={dongXem} hang={[bomTheo === 'pl' ? C_PL : C_BOP]} cot={C_BOM} ten="BOM" gia={gia}
        nhanCot={x => (x === '(blank)' ? 'Chưa khai' : `${x} ${tenBuoc(x)}`.trim())}
        dauCot={x => (x === '(blank)' ? 'Chưa khai' : <><div>{x}</div>{tenBuoc(x) && <div className="text-xs font-semibold">{tenBuoc(x)}</div>}</>)} />}
      {bangXem === 'bot' && <Pivot dong={dongXem} hang={botChiTiet ? [C_BOP, C_PL] : [C_IPO, C_BOP]} cot={C_NGAY} nhanCot={ngayCot} ten="BOT" gia={gia}
        cotDo={x => x !== '(trống)' && x.slice(0, 10) < nay} />}
      {bangXem === 'bot' && b.botCongDoan.length > 0 && <p className="mt-2 text-sm text-slate-500">BOT công đoạn: {b.botCongDoan.map(x => `${x.congDoan} ${x.soHex} hạng mục (${ngay(x.tu)} đến ${ngay(x.den)})`).join('; ')}</p>}
    </Khoi>
  </>);
};

// 6 ---------------------------------------------------------------------------
// Biên bản họp: gom theo cuộc họp (file), mới nhất trước; mỗi ý: chủ đề / nội dung / đề xuất / người / hạn.
// Ý gắn công trình theo tên gọi nhiều công trình cùng khớp (khop bắt đầu "≈") => "có thể": không tính vào số họp / màu mục,
// gom vào 1 dòng thu gọn cuối khối để người đọc tự xét.
const LOAI_NGAN: Record<string, string> = { 'HỌP SẢN XUẤT HÀNG NGÀY': 'Họp SX', 'HỌP VẬT TƯ': 'Họp vật tư', 'KICK OFF': 'Kick off', 'BBH TKSX': 'TKSX', 'BÁM SÁT DỰ ÁN': 'Bám sát' };
/** Tên loại họp viết thường để ghép vào tiêu đề khối khi chỉ có 1 loại */
const LOAI_TIEU_DE: Record<string, string> = { 'HỌP SẢN XUẤT HÀNG NGÀY': 'họp sản xuất hằng ngày', 'HỌP VẬT TƯ': 'họp vật tư', 'KICK OFF': 'họp kick off', 'BBH TKSX': 'họp TKSX', 'BÁM SÁT DỰ ÁN': 'họp bám sát dự án' };
const laCoThe = (x: BienBan) => !!x.khop?.startsWith('≈');
/** Ý có nội dung và khớp chắc chắn (không phải "có thể") */
const yChacChan = (ds: BienBan[] | null | undefined) => (ds ?? []).filter(x => (x.noi_dung || x.chu_de) && !laCoThe(x));
/** Bỏ số thứ tự đầu dòng; đề xuất rỗng mà nội dung có "=>" thì phần sau là kết luận */
const tachY = (y: BienBan) => {
  const nd = (y.noi_dung ?? '').replace(/^\s*\d+[.)]\s*/, '');
  if (y.de_xuat || !nd.includes('=>')) return { nd, kl: null as string | null };
  const i = nd.indexOf('=>');
  const kl = nd.slice(i + 2).trim();
  return { nd: nd.slice(0, i).trim(), kl: kl || null };
};
/** Danh sách cuộc họp bên trái, nội dung bên phải (thiết kế 25/11/2026) */
const gomHop = (ds: BienBan[]) => {
  const theoK = new Map<string, BienBan[]>();
  for (const x of ds) { const k = `${x.ngay}|${x.ten_file}`; const g = theoK.get(k); if (g) g.push(x); else theoK.set(k, [x]); }
  return [...theoK].map(([k, g]) => ({ k, ds: g })).sort((a, b) => (b.ds[0].ngay ?? '').localeCompare(a.ds[0].ngay ?? ''));
};
const CuocHop = ({ g, hienLoai }: { g: BienBan[]; hienLoai: boolean }) => {
  const d = g[0];
  const chuDe = [...new Set(g.map(x => x.chu_de).filter(Boolean))];
  const coThe = g.find(laCoThe);
  // mọi ý cùng 1 người, không có hạn => ghi người 1 lần ở cột trái, bỏ cột phải
  const nguoiChung = d.nguoi && g.every(x => x.nguoi === d.nguoi && !x.han) ? d.nguoi : null;
  return (
    <li className="grid gap-x-6 gap-y-2 py-4 md:grid-cols-[9rem_minmax(0,1fr)]">
      <div>
        <p className="text-base font-bold tabular-nums text-slate-900">{ngay(d.ngay)}</p>
        {hienLoai && <p className="text-sm text-slate-500">{LOAI_NGAN[d.loai] ?? d.loai}</p>}
        {nguoiChung && <p className="text-sm text-slate-500">{nguoiChung}</p>}
      </div>
      <div className="min-w-0">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="font-semibold text-slate-900">{chuDe.join(', ') || 'Biên bản họp'}
            {coThe && <span className="ml-2 rounded bg-amber-100 px-1.5 text-sm font-medium text-amber-800" title={`Khớp theo tên "${coThe.khop!.slice(1)}", có thể trùng công trình khác`}>có thể</span>}</p>
          {d.drive_id && <button type="button" onClick={() => xemTrongApp({ id: d.drive_id!, ten: d.ten_file, thuMuc: false })} className="text-sm font-semibold text-blue-700 hover:underline">Mở file gốc</button>}
        </div>
        <ul className="mt-2 space-y-2">
          {g.map((y, i) => {
            const { nd, kl } = tachY(y);
            return (
              <li key={`${y.y_id}|${i}`} className="flex gap-3 border-l-[3px] border-slate-200 pl-3">
                <div className="min-w-0 flex-1 text-[0.9375rem] text-slate-700">
                  {nd && <p className="whitespace-pre-line">{nd}</p>}
                  {y.de_xuat && <p className="mt-1 whitespace-pre-line text-slate-600"><b className="font-semibold text-slate-800">Đề xuất:</b> {y.de_xuat}</p>}
                  {kl && <p className="mt-1 whitespace-pre-line text-slate-600"><b className="font-semibold text-slate-800">Kết luận:</b> {kl}</p>}
                </div>
                {!nguoiChung && (y.nguoi || y.han) && <p className="w-40 shrink-0 text-right text-sm text-slate-500">{y.nguoi}{y.han ? <span className="block">hạn {/^\d{4}-/.test(y.han) ? ngay(y.han) : y.han}</span> : null}</p>}
              </li>
            );
          })}
        </ul>
      </div>
    </li>
  );
};
const BienBanHop = ({ hs }: { hs: HoSo }) => {
  const ds = hs.bienBanHop;
  // Loại họp: chọn nhiều (người dùng 28/11/2026), [] = tất cả
  const [loai, setLoai] = useState<string[]>([]);
  const [tatCa, setTatCa] = useState(false);
  if (!ds) return <ChuaCo nguon="Drive: 002_REPORTS\08_BIÊN BẢN HỌP" can="Chưa nạp vào app." />;
  const coY = ds.filter(x => x.noi_dung || x.chu_de);
  if (!coY.length) return <Khoi><Trong>Chưa có biên bản họp nhắc tới {hs.ma}.</Trong></Khoi>;
  const chac = coY.filter(x => !laCoThe(x));
  const hopCoThe = gomHop(coY.filter(laCoThe));
  const tatCaHop = gomHop(chac);
  const hop = gomHop(chac.filter(x => khopLoc(loai, x.loai)));
  const dsLoai = [...new Set(chac.map(x => x.loai))];
  const motLoai = dsLoai.length === 1;
  const hien = tatCa ? hop : hop.slice(0, 8);
  const tieuDe = !tatCaHop.length ? 'Chưa có biên bản chắc chắn'
    : motLoai ? `${tatCaHop.length} ${LOAI_TIEU_DE[dsLoai[0]] ?? `cuộc họp ${dsLoai[0]}`} nhắc tới công trình`
    : `${tatCaHop.length} cuộc họp nhắc tới công trình`;
  return (
    <Khoi tieuDe={tieuDe} phu={dsLoai.length > 1 ? (
      <span className="flex flex-wrap gap-2">{['', ...dsLoai].map(l => <NutLoc key={l || 'tat-ca'} chon={l ? loai.includes(l) : !loai.length} onClick={() => { setLoai(x => (l ? batTatLoc(x, l) : [])); setTatCa(false); }}>{l ? (LOAI_NGAN[l] ?? l) : `Tất cả ${tatCaHop.length}`}</NutLoc>)}</span>) : undefined}>
      {hien.length > 0 && <ol className="divide-y divide-slate-100">
        {hien.map(({ k, ds: g }) => <CuocHop key={k} g={g} hienLoai={!motLoai} />)}
      </ol>}
      {hop.length > 8 && <XemThem onClick={() => setTatCa(v => !v)}>{tatCa ? 'Thu gọn' : `Xem cả ${hop.length} cuộc họp`}</XemThem>}
      {hopCoThe.length > 0 && (
        <details className="group mt-2 border-t border-slate-100 pt-3">
          <summary className="cursor-pointer list-none text-[0.9375rem] font-semibold text-slate-600 hover:text-slate-900">
            Có thể liên quan ({hopCoThe.length}) <span className="inline-block transition-transform group-open:rotate-90">›</span>
          </summary>
          <ol className="divide-y divide-slate-100">
            {hopCoThe.map(({ k, ds: g }) => <CuocHop key={k} g={g} hienLoai />)}
          </ol>
        </details>
      )}
    </Khoi>
  );
};

// 7 ---------------------------------------------------------------------------
type DongRuiRo = { k: string; loai: 'Vật tư' | '6M'; vanDe: string; hex: string; hm: string; them: string; con: string; han: string; ngayCon: number | null; xong?: boolean };
const RuiRo = ({ hs, t }: { hs: HoSo; t: Tinh }) => {
  const [loc, setLoc] = useState<'' | 'Vật tư' | '6M'>('');
  const [xem, setXem] = useState<'vt' | 'hm'>('vt');
  const [moVt, setMoVt] = useState<string | null>(null);
  const [tim, setTim] = useState('');
  const [tatCa, setTatCa] = useState(false);
  // Lọc theo hạn giao (ô "Quá ngày giao" / "Không có ngày giao"): áp cho dòng vật tư ở cả 2 bảng
  const [han, setHan] = useState<'' | 'qua' | 'khong'>('');
  const co6M = hs.ruiRo.vuongMac.length > 0;
  const so = (x: number | null) => (x == null ? '' : x.toLocaleString('vi-VN', { maximumFractionDigits: 2 }));
  const hopHan = (con: number | null) => !han || (han === 'qua' ? con !== null && con < 0 : con === null);
  const nvlLoc = useMemo(() => t.nvl.filter(l => hopHan(l.con)), [t, han]); // eslint-disable-line react-hooks/exhaustive-deps
  // Vật tư mượn của công trình khác: tên có hậu tố _CTxx-xxx khác mã đang xem
  const muon = (ten: string) => { const m = /_(CT\d{2}-\d{3})\s*$/i.exec(ten.trim()); return m && m[1].toUpperCase() !== hs.ma.toUpperCase() ? m[1].toUpperCase() : null; };
  const dong = useMemo<DongRuiRo[]>(() => [
    ...(han ? [] : t.vmMo.concat(hs.ruiRo.vuongMac.filter(v => v.is_resolved)).map(v => ({
      k: `vm${v.id}`, loai: '6M' as const, vanDe: String(v.content ?? ''), hex: String(v.hex ?? ''), hm: String(v.ten_hang_muc ?? ''),
      them: [v.category, v.handler].filter(Boolean).join(', '), con: String(v.status ?? ''), han: String(v.bot ?? ''), ngayCon: v.is_resolved ? null : soNgayToiVn(v.bot == null ? null : String(v.bot), new Date()), xong: !!v.is_resolved }))),
    ...nvlLoc.map((l, i) => ({ k: `nvl${i}`, loai: 'Vật tư' as const, vanDe: l.name, hex: l.hex ?? '', hm: l.hm ?? '', them: [l.bop, l.note].filter(Boolean).join(', '),
      con: l.left == null ? '' : `còn ${so(l.left)}${l.req != null ? ` / ${so(l.req)}` : ''}`, han: l.due, ngayCon: l.con })),
  ], [t, hs, nvlLoc, han]);
  const tk = tim.trim().toUpperCase();
  const hien = dong.filter(x => (!loc || x.loai === loc) && (!tk || `${x.vanDe} ${x.hex} ${x.hm} ${x.them}`.toUpperCase().includes(tk)))
    .sort((a, b) => Number(!!a.xong) - Number(!!b.xong) || (a.ngayCon ?? 9999) - (b.ngayCon ?? 9999));
  const qua = t.nvl.filter(x => x.con !== null && x.con < 0).length;
  const khongHen = t.nvl.filter(x => x.con === null).length;
  // Gom theo vật tư: 1 vật tư thiếu kéo theo nhiều hạng mục
  const theoVt = useMemo(() => {
    const m = new Map<string, { ten: string; dong: DongNvl[]; hex: Set<string>; con: number; yc: number; som: number | null; han: string }>();
    for (const l of nvlLoc) {
      const k = l.name.trim().toUpperCase();
      const x = m.get(k) ?? { ten: l.name, dong: [], hex: new Set<string>(), con: 0, yc: 0, som: null, han: '' };
      x.dong.push(l); if (l.hex) x.hex.add(l.hex); x.con += l.left ?? 0; x.yc += l.req ?? 0;
      if (l.con !== null && (x.som === null || l.con < x.som)) { x.som = l.con; x.han = l.due; }
      m.set(k, x);
    }
    return [...m.values()].sort((a, b) => (a.som ?? 9999) - (b.som ?? 9999) || b.hex.size - a.hex.size);
  }, [nvlLoc]);
  const vtHien = theoVt.filter(x => !tk || `${x.ten} ${[...x.hex].join(' ')} ${x.dong.map(d => d.hm ?? '').join(' ')}`.toUpperCase().includes(tk));
  const daXong = hs.ruiRo.vuongMac.length - t.vmMo.length;
  const chonHan = (k: 'qua' | 'khong') => { setHan(h => (h === k ? '' : k)); setLoc(''); setTatCa(false); };
  return (<>
    <DaiSo ds={[
      { nhan: 'Vật tư chưa về đủ', so: `${t.nvl.length} dòng`, phu: `${theoVt.length} vật tư, ${new Set(t.nvl.map(x => x.hex)).size} hạng mục`, sac: t.nvl.length ? 'do' : 'thuong', bam: () => { setXem('vt'); setLoc(''); setHan(''); }, tip: 'Xem theo vật tư' },
      { nhan: 'Quá ngày giao', so: `${qua} dòng`, phu: t.nvl.length ? `${Math.round((qua / t.nvl.length) * 100)}%` : '', sac: qua ? 'do' : 'thuong', bam: () => chonHan('qua'), tip: 'Lọc dòng quá ngày giao' },
      { nhan: 'Không có ngày giao', so: `${khongHen} dòng`, phu: 'chưa có hẹn', sac: khongHen ? 'vang' : 'thuong', bam: () => chonHan('khong'), tip: 'Lọc dòng chưa có hẹn' },
      ...(co6M ? [{ nhan: 'Vướng mắc 6M', so: t.vmMo.length, phu: daXong ? `chưa xử lý, đã xong ${daXong}` : 'chưa xử lý', sac: (t.vmMo.length ? 'do' : 'thuong') as Sac, bam: () => { setXem('hm'); setLoc('6M'); setHan(''); }, tip: 'Xem vướng mắc 6M' }] : []),
    ]} />
    <Khoi>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <NutLoc chon={xem === 'vt'} onClick={() => setXem('vt')}>Theo vật tư {theoVt.length}</NutLoc>
        <NutLoc chon={xem === 'hm'} onClick={() => setXem('hm')}>Theo dòng</NutLoc>
        <span className="mx-1 h-6 w-px bg-slate-200" />
        {co6M && xem === 'hm' && !han && ([['', `Tất cả ${dong.length}`], ['Vật tư', `Vật tư ${t.nvl.length}`], ['6M', `6M ${hs.ruiRo.vuongMac.length}`]] as const).map(([k, l]) => <NutLoc key={k || 'tat-ca'} chon={loc === k} onClick={() => setLoc(k)}>{l}</NutLoc>)}
        {han && <span className="flex items-center gap-2 text-sm font-medium text-slate-700">Đang lọc: {han === 'qua' ? 'quá ngày giao' : 'không có ngày giao'}
          <button type="button" onClick={() => setHan('')} className="rounded-full border border-slate-300 px-2.5 py-1 text-sm hover:border-slate-500">Bỏ lọc</button></span>}
        {!co6M && <span className="text-sm text-slate-500">Chưa có vướng mắc 6M</span>}
        <input value={tim} onChange={e => setTim(e.target.value)} placeholder="Tìm vật tư, HEX, hạng mục" className="ml-auto h-9 w-60 rounded-lg border border-slate-300 px-3 text-sm outline-none focus:border-slate-500" />
      </div>
      {xem === 'vt' ? (vtHien.length ? (<>
        <BangNhe ds={tatCa ? vtHien : vtHien.slice(0, 30)} khoa={x => x.ten} toiThieu="min-w-[52rem]" onDong={x => setMoVt(v => (v === x.ten ? null : x.ten))} cot={[
          { ten: 'Vật tư', dam: true, o: x => { const ct = muon(x.ten); return <>{x.ten}{ct && <span className="ml-1.5 text-xs font-normal text-amber-700">mượn {ct}</span>}</>; } },
          { ten: 'Hạng mục chờ', phai: true, o: x => x.hex.size },
          { ten: 'Còn lại', phai: true, o: x => `còn ${so(x.con)}${x.yc ? ` / ${so(x.yc)}` : ''}` },
          { ten: 'Ngày giao sớm nhất', phai: true, o: x => x.han || 'chưa có' },
          { ten: 'Tình trạng', phai: true, o: x => (x.som === null ? <b className={chuSac('vang')}>chưa có hẹn</b> : <b className={chuSac(x.som < 0 ? 'do' : x.som <= 7 ? 'vang' : 'thuong')}>{chuHan(x.som)}</b>) },
        ]} chiTiet={x => (moVt === x.ten ? (
          <ul className="space-y-1.5">{x.dong.map((l, i) => (
            <li key={i} className="flex flex-wrap items-baseline gap-x-4 text-sm">
              <span className="min-w-[16rem] flex-1 font-semibold text-slate-900">{l.hm} <span className="font-normal tabular-nums text-slate-500">{l.hex}</span></span>
              <span className="text-slate-600">{l.bop}</span>
              <span className="tabular-nums text-slate-700">còn {so(l.left)}{l.req != null ? ` / ${so(l.req)}` : ''}</span>
              <span className="tabular-nums text-slate-700">{l.due || 'chưa có ngày'}</span>
              {l.note && <span className="w-full text-slate-500">{l.note}</span>}
            </li>))}</ul>) : null)} />
        <p className="mt-2 text-sm text-slate-500">Bấm 1 vật tư để thấy các hạng mục đang chờ và ghi chú PR.</p>
        {vtHien.length > 30 && <XemThem onClick={() => setTatCa(v => !v)}>{tatCa ? 'Thu gọn' : `Xem cả ${vtHien.length} vật tư`}</XemThem>}
      </>) : <Trong>Không có vật tư chưa về.</Trong>) : hien.length ? <BangNhe ds={tatCa ? hien : hien.slice(0, 30)} khoa={x => x.k} toiThieu="min-w-[60rem]" cot={[
        { ten: 'Vấn đề', o: x => <span className={x.xong ? 'text-slate-400' : 'font-semibold text-slate-900'}>{x.vanDe}</span> },
        { ten: 'Hạng mục', o: x => <>{x.hm}<span className="block text-sm tabular-nums text-slate-500">{x.hex}</span></> },
        ...(co6M ? [{ ten: 'Loại', rong: 'w-20', o: (x: DongRuiRo) => x.loai }] : []),
        { ten: 'Công đoạn, ghi chú', o: x => <span className="text-sm">{x.them}</span> },
        { ten: 'Còn lại', phai: true, o: x => x.con },
        { ten: 'Dự kiến giao', phai: true, o: x => x.han || 'chưa có' },
        { ten: 'Thời gian', phai: true, o: x => (x.xong ? <span className="text-emerald-700">đã xong</span> : x.ngayCon === null ? '' : <b className={chuSac(x.ngayCon < 0 ? 'do' : x.ngayCon <= 7 ? 'vang' : 'thuong')}>{chuHan(x.ngayCon)}</b>) },
      ]} /> : <Trong>Không có rủi ro nào.</Trong>}
      {xem === 'hm' && hien.length > 30 && <XemThem onClick={() => setTatCa(v => !v)}>{tatCa ? 'Thu gọn' : `Xem cả ${hien.length} dòng`}</XemThem>}
    </Khoi>
  </>);
};
