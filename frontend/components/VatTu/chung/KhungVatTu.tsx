import React, { useMemo, type ReactNode } from 'react';
import type { MucTuoi } from '../../../utils/vatTuFormat';
import { LocNhieu } from '../../shared/LocNhieu';
import { noiPhay } from '../../shared/danhSachLoc';
import { CHAM, CHIP, CHIP_LOC, DS_VIEW, VIEW_VT, type SoView } from './khai';
import { tachLoc, tenLocMacDinh, viewTu, type KhoaLoc } from './locVatTu';
import { useLocVatTu } from './useLocVatTu';
import { useNhomSap } from './apiVatTu';
import { MeoChuot } from './ChuThich';
import { LocKy } from './LocKy';
import { DangTai, LoiTai } from './khoi';

const MAU_TUOI: Record<MucTuoi, string> = { moi: 'text-slate-500', cu: 'text-[#B85F16]', tre: 'text-[#D64545]' };

export interface KhungVatTuProps {
  view: SoView;
  /** Câu hỏi của view (dòng dưới tên) */
  cau: string;
  /** Độ tươi dữ liệu; null khi chưa có số */
  tuoi?: { muc: MucTuoi; chu: string } | null;
  /** Vùng lọc riêng (ô chọn, chip…) nằm sau ô Nhóm SAP */
  locRieng?: ReactNode;
  /** Khoá lọc view tự vẽ chip / nút => khung không vẽ chip bỏ lọc cho khoá đó */
  an?: KhoaLoc[];
  /** Tên chip của khoá lọc; trả undefined = tên mặc định */
  tenLoc?: (k: KhoaLoc, v: string) => string | undefined;
  /** Ghi chú cuối thanh lọc (vd view 5 nhắc dòng HỦY đang ẩn); không truyền = không có */
  ghiChu?: ReactNode;
  /** Có ô chọn kỳ thời gian (khoá kt, view 2 + 3 — chung/LocKy): ngày đầu / cuối có dữ liệu; thiếu = không hiện ô */
  ky?: { denDuLieu: string; tuDuLieu?: string | null; macDinh?: string } | null;
  /** Nút việc (Xuất Excel…) dồn về góc phải thanh lọc (01/12/2026, người dùng) */
  nutPhai?: ReactNode;
  /** Chưa có số lần đầu => vòng chờ thay nội dung */
  dangTai?: boolean;
  /** Đang tải lại, vẫn hiện số cũ (mờ) */
  taiNgam?: boolean;
  /** Báo lỗi thay nội dung, kèm nút thử lại khi có onThuLai */
  loi?: string | null;
  onThuLai?: () => void;
  children?: ReactNode;
}

export const KhungVatTu: React.FC<KhungVatTuProps> = ({ view, cau, tuoi, locRieng, an = [], tenLoc, ghiChu, ky, nutPhai, dangTai, taiNgam, loi, onThuLai, children }) => {
  const { loc, di, dat, boLoc, coView } = useLocVatTu();
  const nhom = useNhomSap();
  const nhomChon = useMemo(() => tachLoc(loc.nhom) ?? [], [loc.nhom]);
  // Đủ mọi nhóm SAP (02/12/2026 bỏ nhóm ẩn); mã nhóm URL đã chọn mà danh sách chưa có (link cũ, BTP…) vẫn hiện ở đầu
  const dsChon = useMemo(() => {
    const tenCua = (ma: string) => { const n = nhom.find(x => x.ma === ma); return n ? (n.ma === '-' ? n.ten : `${n.ma} ${n.ten}`) : ma; };
    const co = nhom.map(n => n.ma);
    return [...nhomChon.filter(m => !co.includes(m)), ...co].map(m => ({ value: m, label: tenCua(m) }));
  }, [nhom, nhomChon]);
  const tu = viewTu(loc, view);
  const chip = (Object.entries(loc) as Array<[KhoaLoc, string]>).filter(([k]) => k !== 'tu' && k !== 'nhom' && k !== 'kt' && !an.includes(k))
    .map(([k, v]) => ({ k, ten: tenLoc?.(k, v) ?? tenLocMacDinh(k, v) }));
  return (
    <div className="h-full overflow-y-auto bg-[#F5F7FA] text-sm text-slate-900 custom-scrollbar">
      {/* Đầu trang + thanh lọc chung 1 khối dính đầu khi cuộn (01/12/2026, người dùng) — tách 2 khối sticky top-0 thì đè nhau */}
      <div className="sticky top-0 z-30 shadow-[0_1px_2px_rgba(15,23,42,0.06)]">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-slate-200 bg-white px-4 py-2.5 sm:px-6">
        <div className="max-w-full lg:max-w-[280px]">
          <h1 className="text-xl font-bold leading-tight">{view} · {VIEW_VT[view].ten}</h1>
          <p className="text-xs text-slate-500">{cau}</p>
        </div>
        <nav aria-label="Các bước vật tư" className="flex max-w-full items-center gap-1.5 overflow-x-auto text-slate-400 [scrollbar-width:none]">
          {DS_VIEW.filter(coView).map((v, i) => (
            <React.Fragment key={v}>
              {i > 0 && <span aria-hidden>→</span>}
              <button type="button" aria-current={v === view ? 'page' : undefined} onClick={() => { if (v !== view) di(v); }}
                className={`shrink-0 whitespace-nowrap rounded-full border px-3 py-1 text-[0.8125rem] ${CHAM} ${v === view ? 'border-[#C8102E] bg-[#C8102E] font-semibold text-white' : 'border-slate-200 bg-white font-medium text-slate-700 hover:border-slate-400'}`}>
                {v} {VIEW_VT[v].ten}
              </button>
            </React.Fragment>
          ))}
        </nav>
        {tuoi && <span className={`rounded-2xl border border-current px-3 py-1 text-xs font-semibold sm:ml-auto lg:max-w-[300px] ${MAU_TUOI[tuoi.muc]}`}>● {tuoi.chu}</span>}
      </header>
      <div className="flex flex-wrap items-center gap-2.5 border-b border-slate-200 bg-white px-4 py-2 text-[0.8125rem] sm:px-6">
        <span className="inline-flex max-w-full items-center gap-1.5">Nhóm SAP
          {/* Chọn nhiều (28/11/2026): khoá URL nhom = '115,117' — các view đã lọc theo danh sách (tachLoc / docThamSoNhom) */}
          <LocNhieu kieu="gon" label="Nhóm SAP" widthClass="max-w-[240px]" selectedValues={nhomChon}
            onChange={v => dat({ nhom: noiPhay(v) || null })} options={dsChon} />
        </span>
        {ky && <LocKy kt={loc.kt} denDuLieu={ky.denDuLieu} tuDuLieu={ky.tuDuLieu} macDinh={ky.macDinh} onDoi={kt => dat({ kt })} />}
        {locRieng}
        {chip.map(c => <button key={c.k} type="button" className={CHIP_LOC} onClick={() => dat({ [c.k]: null })} aria-label={`Bỏ lọc ${c.ten}`}>{c.ten} ✕</button>)}
        {tu && coView(tu) && <button type="button" className={CHIP_LOC} onClick={() => di(tu, { tu: null })}>← Từ {VIEW_VT[tu].ten}</button>}
        {Object.keys(loc).length > 0 && <button type="button" className={CHIP} onClick={boLoc}>Bỏ lọc</button>}
        {ghiChu}
        {nutPhai && <div className="ml-auto flex shrink-0 items-center gap-2">{nutPhai}</div>}
      </div>
      </div>
      <main aria-busy={dangTai || taiNgam || undefined}
        className={`mx-auto grid max-w-[1520px] grid-cols-12 items-start gap-4 px-4 pb-16 pt-4 sm:px-6 sm:pt-5 ${taiNgam ? 'opacity-60 transition-opacity' : ''}`}>
        {loi ? <LoiTai chu={loi} onThuLai={onThuLai} /> : dangTai ? <DangTai /> : children}
      </main>
      <MeoChuot />
    </div>
  );
};
