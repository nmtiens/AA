import { useMocBang } from '../../hooks/useMocBang';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, Database, Download, Info, Loader2, RefreshCw, Search, X } from 'lucide-react';
import { DashboardFilter } from '../Dashboard/components/shared/DashboardFilter';
import { useToast } from '../../context/ToastContext';
import { layDoiChieuThang, LoiNhapKhoSap, type DoiChieuThang } from '../../services/nhapKhoSapApi';
import { fmtNgay } from '../VatTu/xuLyDatMua';
import { KhungSoSanh } from './BieuDoDoiChieu';
import { DaiThang } from './DaiThang';
import { gopNhom } from './xuLyBieuDo';
import { cauHien, dungCau, soThang } from './xuLyCau';
import { coNgay, gopNgay, ngayDen } from './xuLyTheoNgay';
import { fmtLuc, fmtThang } from './xuLyDoiChieu';
import { bangExcel, locDong, tinhTongTien, ttApp } from './xuLyTheoThang';

// ============================================================================
// ĐỐI CHIẾU NHẬP KHO SAP theo THÁNG và LỆNH, cả hai chiều (chứng từ MB51 101 / 102, Plant 2001–2004) — 24/11/2026, quyền 'inventory'
// ============================================================================

type TrangThai = { loai: 'dang_tai' } | { loai: 'xong' } | { loai: 'chua_co'; thang?: string } | { loai: 'loi'; thongBao: string; chuaQuyen: boolean };
const thongBaoLoi = (e: unknown) => (e instanceof LoiNhapKhoSap ? e.message : 'Không tải được số liệu, hãy thử lại');
const GHI_CHU = [
  'So số lượng trong tháng theo lệnh: chứng từ MB51 101 trừ 102 của xưởng (plant 2001–2004) với nhập kho Kho.',
  'Khớp, khác tháng: tháng lệch nhưng luỹ kế các tháng liền nhau đã nạp bằng nhau (cần ít nhất 2 tháng). Khác đơn vị tính thì chưa kết luận.',
  'Tiền SAP là giá trị chứng từ (Amt.in Loc.Cur.), đã trừ hủy 102; Tổng Kho và Tổng SAP cùng tính tới ngày "so tới".',
  'Kho ghi tiền dần khi sản phẩm nhập từng phần (số lượng 0), SAP ghi trọn giá trị lúc nhập, nên từng tháng có chênh dù đơn giá như nhau.',
  'Chênh ở mọi chỗ là Kho trừ SAP: dấu + là Kho nhiều hơn, dấu − là SAP nhiều hơn. Các lý do cộng lại đúng bằng chênh.',
  'Dòng Kho không ghi số lệnh thì không ghép được, để riêng, không tính là lệnh phải xử lý.',
  'Dấu *: có phần nhập sau ngày cuối mà cả hai bên đều có số liệu, chỉ tính phần SAP bù cho số Kho đã ghi.',
].join('\n');
const sxChu = (a: string, b: string) => a.localeCompare(b, 'vi', { numeric: true });

const TheoThang: React.FC = () => {
  const [thang, setThang] = useState<string | null>(null);
  const [du, setDu] = useState<DoiChieuThang | null>(null);
  const [tt, setTt] = useState<TrangThai>({ loai: 'dang_tai' });
  const [lanTai, setLanTai] = useState(0);
  const [xuong, setXuong] = useState<string[]>([]);
  const [ct, setCt] = useState<string[]>([]);
  const [tim, setTim] = useState('');
  /** Ngày bấm ở biểu đồ: đánh dấu + lọc file Excel */
  const [ngay, setNgay] = useState<number | null>(null);
  const [dangXuat, setDangXuat] = useState(false);
  const { showToast } = useToast();

  // Có dữ liệu mới: gọi lại ngầm, số đang hiện giữ tới khi số mới về
  const moc = useMocBang(['nhapKhoSap', 'inventory']);
  const mocCu = useRef(0);
  useEffect(() => {
    const ac = new AbortController();
    const ngam = moc !== mocCu.current && tt.loai === 'xong';
    mocCu.current = moc;
    if (!ngam) setTt({ loai: 'dang_tai' });
    layDoiChieuThang(thang, ac.signal)
      .then(d => {
        if (ac.signal.aborted) return;
        if (d.chuaCo) { setDu(null); setTt({ loai: 'chua_co', thang: d.thang }); return; }
        setDu(d);
        setTt({ loai: 'xong' });
      })
      .catch(e => {
        if (!ac.signal.aborted && !ngam) setTt({ loai: 'loi', thongBao: thongBaoLoi(e), chuaQuyen: e instanceof LoiNhapKhoSap && e.chuaCoQuyen });
      });
    return () => ac.abort();
  }, [thang, lanTai, moc]); // eslint-disable-line react-hooks/exhaustive-deps

  // Số của tháng khác không được hiện dưới nhãn tháng vừa chọn
  const hien = du && (!thang || du.thang === thang) ? du : null;
  const dsXuong = useMemo(() => [...new Set((hien?.dong ?? []).flatMap(d => d.xuong))].sort(sxChu), [hien]);
  const tenCt = useMemo(() => {
    const m = new Map<string, string>();
    for (const d of hien?.dong ?? []) if (d.ct.length === 1 && !m.get(d.ct[0])) m.set(d.ct[0], d.tenCt ?? '');
    for (const d of hien?.dong ?? []) for (const c of d.ct) if (!m.has(c)) m.set(c, '');
    return m;
  }, [hien]);
  const nhanCt = (c: string) => { const t = tenCt.get(c); return t ? `${c} · ${t}` : c; };
  const dsCt = useMemo(() => [...tenCt.keys()].sort(sxChu), [tenCt]);

  // Số đếm + khối so sánh theo bộ lọc xưởng / công trình / tìm để khớp số dòng khi bấm
  const nen = useMemo(() => (hien ? locDong(hien.dong, { loc: 'tatCa', xuong, ct, tim }) : []), [hien, xuong, ct, tim]);
  const nenBang = useMemo(() => (hien && ngay ? nen.filter(d => coNgay(hien.ngay, d.khoa, ngay)) : nen), [hien, nen, ngay]);
  const dong = nenBang;
  const theoNgay = useMemo(() => (hien ? gopNgay(nen, hien.ngay, hien.thang, hien.den) : []), [hien, nen]);
  const tongTien = useMemo(() => tinhTongTien(nen), [nen]);
  // Cột theo tháng / năm: tổng cả công ty từng tháng đã nạp, tới ngày so (người dùng 28/11/2026)
  const ky = useMemo(() => (du?.cacThang ?? []).map(t => ({ thang: t.thang, ...soThang(t), huy: t.gtHuy })), [du]);
  const cau = useMemo(() => { const c = dungCau(nen); return c && cauHien(c); }, [nen]);
  useEffect(() => { setNgay(null); }, [hien?.thang]);

  const soLoc = [xuong.length, ct.length, tim.trim(), ngay].filter(Boolean).length;
  const boLoc = () => { setXuong([]); setCt([]); setTim(''); setNgay(null); };
  const dangTai = tt.loai === 'dang_tai';
  // Xưởng / công trình không có ở tháng vừa chọn thì bỏ khỏi bộ lọc (không để lọc ngầm ra bảng trống)
  useEffect(() => {
    if (!hien) return;
    const giu = (ds: string[]) => (cu: string[]) => (cu.every(x => ds.includes(x)) ? cu : cu.filter(x => ds.includes(x)));
    setXuong(giu(dsXuong));
    setCt(giu(dsCt));
  }, [hien, dsXuong, dsCt]);

  const xuatExcel = async () => {
    if (!hien) return;
    setDangXuat(true);
    try {
      const XLSX = await import('xlsx');
      const aoa = bangExcel(dong);
      const ws = XLSX.utils.aoa_to_sheet(aoa);
      ws['!cols'] = aoa[0].map((_, c) => {
        let max = 8;
        for (let r = 0; r < Math.min(aoa.length, 400); r++) max = Math.max(max, String(aoa[r][c] ?? '').length);
        return { wch: Math.min(48, max + 1) };
      });
      ws['!autofilter'] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: aoa.length - 1, c: aoa[0].length - 1 } }) };
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Đối chiếu');
      XLSX.writeFile(wb, `doi-chieu-nhap-kho-sap_${hien.thang}.xlsx`);
    } catch (e) {
      console.error('Lỗi xuất Excel đối chiếu nhập kho:', e);
      showToast('Không xuất được file Excel, hãy thử lại', 'error');
    } finally {
      setDangXuat(false);
    }
  };

  const bamNgay = (n: number) => {
    if (n === ngay) { setNgay(null); return; }
    // Ngày không có phát sinh: không lọc ra bảng trống
    if (!hien || !nen.some(d => coNgay(hien.ngay, d.khoa, n))) return;
    setNgay(n);
  };
  return (
    <div className="h-full overflow-y-auto overflow-x-hidden custom-scrollbar bg-[#f5f6f8]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-white px-4 py-4 sm:px-6">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="h-3 w-3 rounded-sm bg-teal-500" aria-hidden />
            <h1 className="page-title">Đối chiếu nhập kho SAP</h1>
            <span tabIndex={0} title={GHI_CHU} aria-label={GHI_CHU} className="cursor-help text-slate-400 hover:text-slate-700"><Info size={16} /></span>
          </div>
          <p className="mt-0.5 text-xs text-slate-500">
            {hien ? <>File SAP lưu lúc <b className="text-slate-700">{fmtLuc(hien.chotLuc)}</b>, so tới <b className="text-slate-700">{fmtNgay(hien.den)}</b> · Kho cập nhật <b className="text-slate-700">{fmtLuc(hien.capNhatApp)}</b></> : 'Nhập kho SAP (MB51) so với kho'}
            {dangTai && <> · đang tải…</>}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
          {hien && (
            <>
              <DashboardFilter label="Xưởng" options={dsXuong} selectedValues={xuong} onChange={setXuong} onClearAll={() => setXuong([])} />
              <DashboardFilter label="Công trình" options={dsCt.map(nhanCt)} selectedValues={ct.map(nhanCt)}
                onChange={v => setCt(dsCt.filter(c => v.includes(nhanCt(c))))} onClearAll={() => setCt([])} />
              <span className="relative w-44 max-w-full">
                <Search size={14} className="absolute left-2 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden />
                <input aria-label="Tìm lệnh / HEX / ID SAP / tên" title="Tìm lệnh / HEX / ID SAP / tên" placeholder="Tìm lệnh, HEX, tên" value={tim} onChange={e => setTim(e.target.value)} className="w-full rounded-lg border border-slate-200 py-2 pl-7 pr-2 text-sm text-slate-800" />
              </span>
              {soLoc > 0 && (
                <button type="button" onClick={boLoc} className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm text-slate-600 hover:bg-slate-50">
                  <X size={14} /> Bỏ lọc ({soLoc})
                </button>
              )}
            </>
          )}
          <button type="button" onClick={xuatExcel} disabled={!hien || !dong.length || dangXuat}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50">
            {dangXuat ? <Loader2 size={15} className="animate-spin" /> : <Download size={15} />}{dangXuat ? 'Đang xuất…' : 'Xuất Excel'}
          </button>
          <button type="button" onClick={() => setLanTai(n => n + 1)} disabled={dangTai} aria-label="Tải lại" title="Tải lại"
            className="rounded-lg border border-slate-200 bg-white p-2 text-slate-500 hover:bg-slate-50 hover:text-slate-800 disabled:opacity-50">
            <RefreshCw size={15} className={dangTai ? 'animate-spin' : ''} />
          </button>
        </div>
      </div>

      {tt.loai === 'loi' && tt.chuaQuyen ? (
        <div className="m-6 rounded-xl border border-amber-200 bg-amber-50 p-6 text-amber-800">{tt.thongBao}</div>
      ) : tt.loai === 'chua_co' ? (
        <div className="m-6 flex flex-col items-center gap-3 rounded-xl border border-slate-200 bg-white p-10 text-center shadow-sm">
          <Database size={36} className="text-slate-300" />
          <p className="text-lg font-bold text-slate-800">Chưa có dữ liệu SAP{tt.thang ? ` tháng ${fmtThang(tt.thang)}` : ''}</p>
          {!tt.thang && <p className="max-w-xl text-sm text-slate-600">Chạy SQL tạo bảng <code className="rounded bg-slate-100 px-1">nhap_kho_mb51</code> rồi chạy CHAY_NHAP_KHO_SAP.bat.</p>}
          <button type="button" onClick={() => { setThang(null); setLanTai(n => n + 1); }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-sm text-slate-700 hover:bg-slate-50">
            <RefreshCw size={14} /> {tt.thang ? 'Về tháng mới nhất' : 'Kiểm tra lại'}
          </button>
        </div>
      ) : (
        <div className="space-y-4 p-4 sm:p-6">
          {tt.loai === 'loi' && (
            <div className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"><AlertTriangle size={15} className="shrink-0" />{tt.thongBao}</div>
          )}
          {/* Bấm tháng khác thì dải tháng giữ nguyên trong lúc tải */}
          {du && <DaiThang thangCo={du.thangCo} ds={du.cacThang} thang={thang ?? du.thang} den={hien?.den ?? du.den} dangLoc={!!(xuong.length || ct.length || tim.trim())} onChon={setThang} />}
          {!hien && dangTai && <p className="flex items-center justify-center gap-2 py-20 text-sm text-slate-500"><Loader2 size={18} className="animate-spin" /> Đang tải số liệu…</p>}
          {hien && (
            <>
              {nen.length ? (
                <div className="grid grid-cols-1 gap-4 xl:min-h-[27rem]">
                  <div className="grid min-w-0">
                    <KhungSoSanh ky={ky} dangLoc={!!(xuong.length || ct.length || tim.trim())} cau={cau} ngay={theoNgay} thang={hien.thang} den={ngayDen(hien.thang, hien.den)} ngayChon={ngay} onNgay={bamNgay} lay={theo => gopNhom(nen.map(d => ({
                      xuong: d.xuong, ct: d.ct, tenCt: d.tenCt, ...(tongTien ? { app: ttApp(d), sap: d.ttSap ?? 0, huy: d.ttSap102 ?? 0 } : { app: d.tt, sap: d.ttKhop, huy: 0 }),
                    })), theo)} />
                  </div>
                </div>
              ) : <p className="rounded-xl border border-slate-200 bg-white py-8 text-center text-sm text-slate-500">Không có số liệu khớp bộ lọc.</p>}

            </>
          )}
        </div>
      )}
    </div>
  );
};

export default TheoThang;

