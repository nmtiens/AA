import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Download } from 'lucide-react';
import type { ChuaCoTH, DemXuat, LoaiSpXuat, LspTho, TongHopXuat, TongQuanTH, TrangXuat } from '../../../services/vtTieuHaoApi';
import { useToast } from '../../../context/ToastContext';
import { so } from '../../../utils/vatTuFormat';
import { ChuThich, CuaSo, goiVatTu, thongBaoLoi, urlVatTu, useNhomSap, useTaiVatTu } from '../chung';
import { xuatNhieuSheet, type SheetExcel } from './excelNhieuSheet';
import {
  DS_NOI_DUNG, NGUON_XUAT, SO_THANG_XUAT_TOI_DA, dsNam, gopLoaiSp, keHoachTrang, khoangChon, khucThang, sheetBoLoc, sheetChiTiet, sheetLoaiSp,
  sheetMa, sheetNhomThang, soDongSheet, soThang, tenFileXuat, thamSo, thangNganX, type ChonNhom, type LuaChonXuat, type NoiDung,
} from './xuatTieuHao';

// ============================================================================
// Nút "Xuất Excel" ở thanh lọc trang Tiêu hao + hộp chọn (01/12/2026, người dùng: "thêm nút export, nhiều options theo nhóm hoặc tất cả").
//   Nhóm: tất cả / theo bộ lọc đang chọn / tự chọn · Thời gian: 12 tháng đủ / từng năm / từ – đến · Nội dung: mỗi mục 1 sheet + sheet Bộ lọc.
//   API /api/vat-tu/v3/xuat/{tong-hop, loai-sp (khúc 3 tháng), dem, dong (theo tháng, trang)} — tải tuần tự, có thanh tiến độ + nút Huỷ.
//   Chi tiết quá giới hạn của máy chủ (150.000 dòng) => không xuất sheet chi tiết, các sheet tổng hợp vẫn xuất.
// ============================================================================
const NUT_LOC = 'inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[0.8125rem] font-semibold text-slate-700 hover:bg-slate-50 [@media(pointer:coarse)]:min-h-[40px]';
const NUT = 'inline-flex min-h-10 items-center gap-1.5 rounded-lg border px-3 py-1.5 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50';
const NHAN = 'flex items-start gap-2 py-1 text-sm text-slate-800';
const O_CHON = 'mt-0.5 h-4 w-4 shrink-0 accent-slate-700';
const DOI = 'Dữ liệu vừa được nạp lại trong lúc xuất, hãy xuất lại';
/** Nhóm BTP / TP (xuất lại vào lệnh): trang không tính (đã tính ở lệnh BTP) — chỉ có khi chọn "gồm cả BTP / TP" */
const NHOM_BTP_TP = [{ ma: 'BTP', ten: 'Bán thành phẩm xuất lại vào lệnh', btp: true }, { ma: 'TP', ten: 'Thành phẩm xuất lại vào lệnh', btp: true }];

export const NutXuatTieuHao: React.FC<{ d: TongQuanTH; nhomLoc: string[] }> = ({ d, nhomLoc }) => {
  const [mo, datMo] = useState(false);
  return (
    <>
      <button type="button" className={NUT_LOC} onClick={() => datMo(true)}><Download size={14} aria-hidden />Xuất Excel</button>
      {mo && <CuaSoXuat d={d} nhomLoc={nhomLoc} onDong={() => datMo(false)} />}
    </>
  );
};

const Muc: React.FC<{ tieuDe: string; children: React.ReactNode }> = ({ tieuDe, children }) => (
  <fieldset className="min-w-0 border-t border-slate-200 pt-2">
    <legend className="pr-2 text-[0.8125rem] font-bold uppercase tracking-wide text-slate-500">{tieuDe}</legend>
    {children}
  </fieldset>
);

const CuaSoXuat: React.FC<{ d: TongQuanTH; nhomLoc: string[]; onDong: () => void }> = ({ d, nhomLoc, onDong }) => {
  const { showToast } = useToast();
  const dsNhomSap = useNhomSap();
  const thang = d.thang, coGia = d.coGia;
  const [chonNhom, datChonNhom] = useState<ChonNhom>(nhomLoc.length ? 'boLoc' : 'tatCa');
  const [tuChon, datTuChon] = useState<string[]>(nhomLoc);
  const [tim, datTim] = useState('');
  const [tg, datTg] = useState('12');
  const [tu, datTu] = useState(thang[Math.max(0, thang.length - 13)] ?? '');
  const [den, datDen] = useState(thang[Math.max(0, thang.length - 2)] ?? '');
  const [nd, datNd] = useState<NoiDung[]>(['nhomThang', 'ma', 'loaiSp']);
  const [an, datAn] = useState(false);
  const [tien, datTien] = useState<{ chu: string; pct: number } | null>(null);
  const ac = useRef<AbortController | null>(null);
  useEffect(() => () => ac.current?.abort(), []);

  const nhom = useMemo(() => (chonNhom === 'tatCa' ? [] : chonNhom === 'boLoc' ? [...nhomLoc].sort() : [...tuChon].sort()), [chonNhom, nhomLoc, tuChon]);
  const k = khoangChon(thang, tg, tu, den);
  const thieuNhom = chonNhom === 'tuChon' && !tuChon.length;
  const tenCua = (m: string) => {
    const n = [...dsNhomSap, ...NHOM_BTP_TP].find(x => x.ma === m);
    return m === '-' ? 'Chưa gắn nhóm' : n ? `${m} ${n.ten}` : m;
  };
  const nhanNhom = !nhom.length ? 'Tất cả nhóm' : nhom.map(tenCua).join(', ');

  // Ước tính số dòng chi tiết (câu đếm nhẹ trên bảng gộp)
  const dem = useTaiVatTu<DemXuat | ChuaCoTH>(k && !thieuNhom ? urlVatTu('v3/xuat/dem', { ...thamSo({ nhom, an }), tu: k.tu, den: k.den }) : null);
  const du = dem.du && !dem.du.chuaCo && !dem.dangTai ? dem.du : null;
  const quaChiTiet = !!du && du.tong > du.toiDa;
  const ndXuat = nd.filter(x => !(x === 'chiTiet' && quaChiTiet));
  const dangXuat = tien !== null;
  const duocXuat = !!k && !thieuNhom && ndXuat.length > 0 && !dangXuat;

  // Danh sách tự chọn: mọi nhóm SAP; BTP / TP chỉ hiện khi gồm cả BTP / TP (hoặc đã chọn sẵn)
  const dsTuChon = useMemo(() => {
    const ds: Array<{ ma: string; ten: string; btp?: boolean }> = [...dsNhomSap, ...NHOM_BTP_TP].filter(n => an || !('btp' in n) || tuChon.includes(n.ma));
    const q = tim.trim().toLowerCase();
    return q ? ds.filter(n => `${n.ma} ${n.ten}`.toLowerCase().includes(q)) : ds;
  }, [dsNhomSap, an, tuChon, tim]);
  const bat = (m: string, co: boolean) => datTuChon(a => (co ? [...new Set([...a, m])] : a.filter(x => x !== m)));
  const batNd = (k2: NoiDung, co: boolean) => datNd(a => (co ? DS_NOI_DUNG.map(x => x[0]).filter(x => x === k2 || a.includes(x)) : a.filter(x => x !== k2)));

  const xuat = async () => {
    if (!k) return;
    const lc: LuaChonXuat = { nhom, tu: k.tu, den: k.den, an, noiDung: ndXuat };
    const c = new AbortController();
    ac.current = c;
    const q = { ...thamSo(lc), tu: lc.tu, den: lc.den };
    let pb: string | null = null;
    const kiem = <T extends { chuaCo: false; pb: string }>(x: T | ChuaCoTH): T => {
      if (x.chuaCo) throw new Error('Chưa có bảng xuất tiêu hao');
      const y = x as T;
      if (pb === null) pb = y.pb; else if (y.pb !== pb) throw new Error(DOI);
      return y;
    };
    const can = new Set(lc.noiDung);
    const khuc = can.has('loaiSp') || can.has('ma') ? khucThang(lc.tu, lc.den) : [];
    let xong = 0, tong = 1 + khuc.length + (nd.includes('chiTiet') ? 1 : 0);
    const buoc = (chu: string) => { xong += 1; datTien({ chu, pct: Math.min(99, Math.round((xong / tong) * 100)) }); };
    try {
      datTien({ chu: 'Đang tải số tổng hợp…', pct: 0 });
      const th = kiem(await goiVatTu<TongHopXuat | ChuaCoTH>('v3/xuat/tong-hop', q, c.signal));
      buoc('Đã có số tổng hợp');
      const lspTho: LspTho[][] = [];
      for (const [a, b] of khuc) {
        datTien(t => ({ chu: `Loại sản phẩm ${thangNganX(a)}–${thangNganX(b)}…`, pct: t?.pct ?? 0 }));
        lspTho.push(kiem(await goiVatTu<LoaiSpXuat | ChuaCoTH>('v3/xuat/loai-sp', { ...q, tu: a, den: b }, c.signal)).dong);
        buoc(`Loại sản phẩm ${thangNganX(b)}`);
      }
      const lsp = khuc.length ? gopLoaiSp(lspTho, th.coGia) : null;
      let chiTiet: SheetExcel | null = null, boChiTiet: [number, number] | null = quaChiTiet && du ? [du.tong, du.toiDa] : null;
      if (nd.includes('chiTiet') && !quaChiTiet) {
        const dm = kiem(await goiVatTu<DemXuat | ChuaCoTH>('v3/xuat/dem', q, c.signal));
        if (dm.tong > dm.toiDa) boChiTiet = [dm.tong, dm.toiDa];
        else {
          const kh = keHoachTrang(dm), trang: TrangXuat[] = [];
          tong += kh.length;
          buoc('Đã đếm dòng chi tiết');
          let co = 0;
          for (const p of kh) {
            const r = kiem(await goiVatTu<TrangXuat | ChuaCoTH>('v3/xuat/dong', { ...thamSo(lc), thang: p.thang, trang: p.trang }, c.signal));
            trang.push(r);
            co += r.dong.length;
            buoc(`Chi tiết ${so(co)}/${so(dm.tong)} dòng`);
          }
          if (co !== dm.tong) throw new Error(DOI);
          chiTiet = sheetChiTiet(trang, th.coGia, th.tenNhom);
        }
      }
      datTien({ chu: 'Đang tạo file Excel…', pct: 99 });
      const sheets: SheetExcel[] = [];
      if (can.has('nhomThang')) sheets.push(sheetNhomThang(th));
      if (can.has('ma')) sheets.push(sheetMa(th, lsp?.chinh ?? null));
      if (can.has('loaiSp') && lsp) sheets.push(sheetLoaiSp(lsp.lsp, th.coGia, th.tenNhom));
      if (chiTiet) sheets.push(chiTiet);
      const soDong: Partial<Record<NoiDung, number>> = {};
      for (const s of sheets) {
        const kk = s === chiTiet ? 'chiTiet' : s.ten === 'Nhóm × tháng' ? 'nhomThang' : s.ten === 'Theo mã' ? 'ma' : 'loaiSp';
        soDong[kk] = soDongSheet(s);
      }
      sheets.push(sheetBoLoc({ ...lc, noiDung: lc.noiDung.filter(x => x !== 'chiTiet' || chiTiet) }, {
        nhanNhom, nhanThoiGian: k.nhan, coGia: th.coGia, luc: new Date(), toi: d.toi, boChiTiet, soDong,
      }));
      if (c.signal.aborted) return;
      const ten = tenFileXuat(lc);
      await xuatNhieuSheet(ten, sheets);
      showToast(boChiTiet ? `Đã xuất ${ten} (không có sheet chi tiết: ${so(boChiTiet[0])} dòng, quá ${so(boChiTiet[1])})` : `Đã xuất ${ten}`, boChiTiet ? 'info' : 'success');
      onDong();
    } catch (e) {
      if (c.signal.aborted) { showToast('Đã huỷ xuất Excel', 'info'); return; }
      console.error('Lỗi xuất Excel Tiêu hao:', e);
      showToast(e instanceof Error && (e.message === DOI || e.message.startsWith('Chưa có')) ? e.message : thongBaoLoi(e), 'error');
    } finally {
      if (ac.current === c) ac.current = null;
      datTien(null);
    }
  };

  const dsThang = [...thang].reverse();
  const phu = (
    <span className="inline-flex items-center gap-1">
      Mỗi nội dung là 1 sheet, kèm sheet "Bộ lọc" ghi lựa chọn. {coGia ? 'Tiền: triệu đồng.' : 'Không có quyền xem giá: file không có cột tiền.'}
      <ChuThich chu={`Nguồn: ${NGUON_XUAT}.`} />
    </span>
  );
  return (
    <CuaSo tieuDe="Xuất Excel tiêu hao" phu={phu} onDong={() => { ac.current?.abort(); onDong(); }}>
      <div className="flex flex-col gap-3 text-sm">
        <Muc tieuDe="Nhóm SAP">
          <label className={NHAN}><input type="radio" name="xuat-nhom" className={O_CHON} checked={chonNhom === 'tatCa'} onChange={() => datChonNhom('tatCa')} disabled={dangXuat} />Tất cả nhóm</label>
          {nhomLoc.length > 0 && (
            <label className={NHAN}>
              <input type="radio" name="xuat-nhom" className={O_CHON} checked={chonNhom === 'boLoc'} onChange={() => datChonNhom('boLoc')} disabled={dangXuat} />
              <span>Theo bộ lọc đang chọn: <b className="font-semibold">{nhomLoc.map(tenCua).join(', ')}</b></span>
            </label>
          )}
          <label className={NHAN}><input type="radio" name="xuat-nhom" className={O_CHON} checked={chonNhom === 'tuChon'} onChange={() => datChonNhom('tuChon')} disabled={dangXuat} />Tự chọn nhóm{tuChon.length ? ` (${so(tuChon.length)} nhóm)` : ''}</label>
          {chonNhom === 'tuChon' && (
            <div className="ml-6 mt-1 rounded-lg border border-slate-200 p-2">
              <div className="mb-1.5 flex flex-wrap items-center gap-2">
                <input type="search" value={tim} onChange={e => datTim(e.target.value)} placeholder="Tìm mã hoặc tên nhóm" aria-label="Tìm nhóm SAP"
                  className="min-h-9 w-56 min-w-0 rounded-lg border border-slate-300 px-2.5 text-sm outline-none focus:border-slate-500 [@media(pointer:coarse)]:text-base" />
                <button type="button" className="text-[0.8125rem] font-semibold text-slate-700 underline decoration-dotted underline-offset-2 hover:text-slate-900"
                  onClick={() => datTuChon(a => [...new Set([...a, ...dsTuChon.map(n => n.ma)])])}>Chọn tất cả</button>
                <button type="button" className="text-[0.8125rem] font-semibold text-slate-700 underline decoration-dotted underline-offset-2 hover:text-slate-900"
                  onClick={() => datTuChon([])}>Bỏ chọn</button>
              </div>
              <div className="grid max-h-56 grid-cols-1 gap-x-4 overflow-y-auto sm:grid-cols-2">
                {dsTuChon.map(n => (
                  <label key={n.ma} className="flex items-center gap-2 py-0.5 text-[0.8125rem] text-slate-800">
                    <input type="checkbox" className="h-4 w-4 shrink-0 accent-slate-700" checked={tuChon.includes(n.ma)} onChange={e => bat(n.ma, e.target.checked)} disabled={dangXuat} />
                    <span className="min-w-0 truncate">{n.ma === '-' ? n.ten : `${n.ma} ${n.ten}`}{n.btp ? <span className="text-slate-500"> (trang không tính)</span> : null}</span>
                  </label>
                ))}
                {!dsTuChon.length && <span className="text-[0.8125rem] text-slate-500">Không có nhóm khớp.</span>}
              </div>
              {thieuNhom && <p className="mt-1 text-[0.8125rem] text-slate-600">Chọn ít nhất 1 nhóm.</p>}
            </div>
          )}
        </Muc>

        <Muc tieuDe="Thời gian">
          <label className={NHAN}><input type="radio" name="xuat-tg" className={O_CHON} checked={tg === '12'} onChange={() => datTg('12')} disabled={dangXuat} />{khoangChon(thang, '12')?.nhan ?? '12 tháng đủ gần nhất'}</label>
          {dsNam(thang).map(y => (
            <label key={y} className={NHAN}><input type="radio" name="xuat-tg" className={O_CHON} checked={tg === `nam:${y}`} onChange={() => datTg(`nam:${y}`)} disabled={dangXuat} />{khoangChon(thang, `nam:${y}`)?.nhan}</label>
          ))}
          <div className={`${NHAN} flex-wrap items-center`}>
            <label className="flex items-center gap-2"><input type="radio" name="xuat-tg" className={O_CHON} checked={tg === 'khoang'} onChange={() => datTg('khoang')} disabled={dangXuat} />Từ tháng</label>
            <select aria-label="Từ tháng" value={tu} disabled={dangXuat} onChange={e => { datTu(e.target.value); datTg('khoang'); }} className="min-h-9 rounded-lg border border-slate-300 bg-white px-2">
              {dsThang.map(t => <option key={t} value={t}>{thangNganX(t)}</option>)}
            </select>
            <span>đến</span>
            <select aria-label="Đến tháng" value={den} disabled={dangXuat} onChange={e => { datDen(e.target.value); datTg('khoang'); }} className="min-h-9 rounded-lg border border-slate-300 bg-white px-2">
              {dsThang.map(t => <option key={t} value={t}>{thangNganX(t)}{t === thang[thang.length - 1] ? ' (chưa hết)' : ''}</option>)}
            </select>
            {tg === 'khoang' && !k && (
              <span className="text-[0.8125rem] text-slate-600">
                {tu > den ? 'Tháng đầu phải trước tháng cuối.' : soThang(tu, den) > SO_THANG_XUAT_TOI_DA ? `Tối đa ${SO_THANG_XUAT_TOI_DA} tháng.` : 'Khoảng không hợp lệ.'}
              </span>
            )}
          </div>
        </Muc>

        <Muc tieuDe="Nội dung (mỗi mục 1 sheet)">
          {DS_NOI_DUNG.map(([kk, ten, mo]) => {
            const tat = kk === 'chiTiet' && quaChiTiet;
            return (
              <label key={kk} className={`${NHAN} ${tat ? 'text-slate-500' : ''}`}>
                <input type="checkbox" className={O_CHON} checked={nd.includes(kk) && !tat} disabled={tat || dangXuat} onChange={e => batNd(kk, e.target.checked)} />
                <span><span className="font-semibold">{ten}</span> <span className="text-[0.8125rem] text-slate-500">— {mo}</span></span>
              </label>
            );
          })}
          <p className="ml-6 text-[0.8125rem] text-slate-600" aria-live="polite">
            {!k || thieuNhom ? '' : dem.loi ? `Chưa đếm được số dòng chi tiết: ${dem.loi}`
              : !du ? 'Đang đếm số dòng chi tiết…'
                : quaChiTiet
                  ? `Chi tiết có ${so(du.tong)} dòng, quá giới hạn ${so(du.toiDa)} dòng nên không xuất phần chi tiết — thu hẹp nhóm hoặc tháng. Các sheet tổng hợp vẫn xuất được.`
                  : `Chi tiết: ${so(du.tong)} dòng chứng từ${nd.includes('chiTiet') && du.tong > du.co ? `, tải ${so(keHoachTrang(du).length)} lượt` : ''}${du.tong > 50000 && nd.includes('chiTiet') ? ' — file lớn, có thể mất vài phút' : ''}.`}
          </p>
        </Muc>

        <Muc tieuDe="Tuỳ chọn">
          <label className={NHAN}>
            <input type="checkbox" className={O_CHON} checked={an} disabled={dangXuat} onChange={e => datAn(e.target.checked)} />
            <span>Gồm cả BTP / TP xuất lại vào lệnh <span className="text-[0.8125rem] text-slate-500">— trang không tính vì đã tính ở lệnh BTP. Mọi nhóm SAP khác (kể cả 806, 4xx, mã 800) luôn có đủ.</span></span>
          </label>
        </Muc>

        <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 pt-3">
          {tien ? (
            <>
              <div className="min-w-[200px] flex-1">
                <div className="mb-1 text-[0.8125rem] text-slate-700">{tien.chu}</div>
                <div className="h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={tien.pct} aria-label="Tiến độ xuất Excel">
                  <div className="h-full bg-slate-700 transition-[width]" style={{ width: `${tien.pct}%` }} />
                </div>
              </div>
              <button type="button" className={`${NUT} border-slate-300 bg-white text-slate-700 hover:bg-slate-50`} onClick={() => ac.current?.abort()}>Huỷ</button>
            </>
          ) : (
            <>
              <span className="min-w-0 flex-1 text-[0.8125rem] text-slate-600">
                {k ? <>File: <span className="font-mono">{tenFileXuat({ nhom, tu: k.tu, den: k.den })}</span></> : 'Chọn khoảng thời gian hợp lệ.'}
              </span>
              <button type="button" className={`${NUT} border-slate-800 bg-slate-800 text-white hover:bg-slate-900`} disabled={!duocXuat} onClick={() => void xuat()}>
                <Download size={15} aria-hidden />Xuất Excel
              </button>
            </>
          )}
        </div>
      </div>
    </CuaSo>
  );
};
