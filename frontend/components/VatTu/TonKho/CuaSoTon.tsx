import React, { useMemo, useState, type ReactNode } from 'react';
import { Download } from 'lucide-react';
import {
  BangTran, Chip, CuaSo, DangTai, LoiTai, meo, NhanBac, NutTab, ThanhO, urlVatTu, useLocVatTu, useTaiVatTu, type CotVt,
} from '../chung';
import { catChu, duDung, ngayNam, so, soGon, tien } from '../../../utils/vatTuFormat';
import type { BienDong, DongBienDong, DsMaTon, MaTon } from '../../../services/vtTonKhoApi';
import { chuCtGiu, DAC_BIET, laTonLau, LOAI_BD, thangNamKho, tongGt } from './xuLyTonKho';
import { xuatExcel, type CotExcel } from '../chung/xuatExcel';

// Cửa sổ + cột bảng của view 4 (Tồn kho). Không có quyền giá: bỏ cột tiền.
const sl = (v: number | null | undefined) => (v === null || v === undefined ? '' : so(v, v % 1 ? 1 : 0));
export const tenNhomGon = (ten: Map<string, string>, n: string): string => (n === '-' ? 'Chưa gắn' : `${n} ${ten.get(n) ?? ''}`.trim());

export const NutExcel: React.FC<{ onClick: () => Promise<void> }> = ({ onClick }) => {
  const [st, datSt] = useState<'' | 'dang' | 'loi'>('');
  const bam = () => {
    datSt('dang');
    onClick().then(() => datSt(''), () => datSt('loi'));
  };
  return (
    <span className="inline-flex items-center gap-2">
      <button type="button" onClick={bam} disabled={st === 'dang'}
        className="inline-flex min-h-10 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60">
        <Download size={15} aria-hidden />{st === 'dang' ? 'Đang xuất…' : 'Xuất Excel'}
      </button>
      {st === 'loi' && <span role="alert" className="text-xs text-red-700">Không xuất được file, hãy thử lại</span>}
    </span>
  );
};

/** Cột bảng mã tồn. Danh sách toàn mã tồn lâu (nhập trên 1 năm) thì cột cuối là số tháng nằm kho, không thì đủ dùng */
export const cotTon = (ds: MaTon[], d: DsMaTon, tenN: Map<string, string>, chot?: string): CotVt<MaTon>[] => {
  const mx = ds.reduce((m, x) => Math.max(m, x.gt ?? 0), 0);
  const toanLau = !!chot && ds.length > 0 && ds.every(laTonLau);
  const cot: Array<CotVt<MaTon> | null> = [
    { ten: 'Mã', f: x => <b>{x.ma}</b> },
    // Tên dài viết liền (gạch dưới) phải xuống dòng được, không thì bảng cuộn ngang
    { ten: 'Tên', f: x => <span className="block min-w-[9rem] [overflow-wrap:anywhere]">{x.ten}</span> },
    { ten: 'Bậc', f: x => <NhanBac bac={x.bac} /> },
    { ten: 'Nhóm · kho', f: x => <span className="block leading-tight">{tenNhomGon(tenN, x.nhom)}<span className="block text-xs text-slate-500">{x.kho.replace(/^KVT /, '')}</span></span> },
    { ten: 'SL tồn', so: true, f: x => `${sl(x.sl)} ${x.dvt}` },
    d.coGia ? { ten: 'Giá trị (tr)', so: true, f: x => <>{soGon(x.gt ?? 0)}<ThanhO v={x.gt ?? 0} max={mx} /></> } : null,
    { ten: 'Công trình giữ', f: x => <span className="block max-w-[10rem]" {...meo(chuCtGiu(x, d.ctTen))}>{catChu(chuCtGiu(x, d.ctTen), 26)}</span> },
    { ten: 'Ngày nhập', so: true, f: x => (x.tuoi === 4 ? <span className="leading-tight" {...meo('Ngày chuyển dữ liệu sang SAP — không rõ ngày nhập thật')}><span className="block text-xs text-slate-500">trước</span>30/09/2024</span> : ngayNam(x.nhap)) },
    toanLau
      ? { ten: 'Nằm kho', so: true, f: x => { const v = thangNamKho(x.nhap, chot ?? ''); return v === null ? '—' : `${x.tuoi === 4 ? '≥ ' : ''}${duDung(v)}`; } }
      : { ten: 'Đủ dùng', so: true, f: x => (x.duDung === null ? 'không xuất' : duDung(x.duDung)) },
  ];
  return cot.filter(c => c !== null);
};
export const excelTon = (d: DsMaTon, tenN: Map<string, string>): CotExcel<MaTon>[] => [
  { ten: 'Mã vật tư', f: x => x.ma }, { ten: 'Tên vật tư', f: x => x.ten }, { ten: 'Nhóm SAP', f: x => tenNhomGon(tenN, x.nhom) }, { ten: 'Kho', f: x => x.kho }, { ten: 'SL tồn', f: x => x.sl },
  { ten: 'ĐVT', f: x => x.dvt }, ...(d.coGia ? [{ ten: 'Giá trị (triệu)', f: (x: MaTon) => x.gt }] : []),
  { ten: 'Công trình giữ', f: x => [DAC_BIET[x.ct] ?? x.ct, x.nhieuCt.join(', '), x.tenCt].filter(Boolean).join(' · ') },
  { ten: 'Nhập gần nhất', f: x => x.nhap }, { ten: 'Xuất TB / tháng, 3 tháng gần nhất (SL)', f: x => x.tb3 }, { ten: 'Đủ dùng (tháng)', f: x => x.duDung }, { ten: 'Bậc', f: x => x.bac },
];

export interface CuaSoMo {
  tieuDe: string;
  /** 'ton' = danh sách mã tồn · 'ds' = danh sách theo dõi (biến động, cờ) */
  loai: 'ton' | 'ds';
  lay: (d: DsMaTon) => MaTon[];
  /** Cột thêm sau ĐVT của loại 'ds' */
  cotThem?: Array<{ ten: string; f: (x: MaTon) => number | null | undefined; tien?: boolean; le?: boolean }>;
  /** Bỏ cột "Đang chờ về" (mọi PR mở) khi cotThem đã có cột chờ về theo mốc PR — tránh 2 cột gần trùng */
  boChoVe?: boolean;
}

/** Cửa sổ danh sách mã theo nhóm / bậc / công trình, hoặc theo biến động / cờ */
export const CuaSoDs: React.FC<{ mo: CuaSoMo; d: DsMaTon | null; loi: string | null; onThuLai: () => void; chot: string; tenN: Map<string, string>; onDong: () => void; hoSo?: (x: MaTon) => void }> =
  ({ mo, d, loi, onThuLai, chot, tenN, onDong, hoSo }) => {
    const { di, coView } = useLocVatTu();
    const ds = useMemo(() => (d ? mo.lay(d) : []), [d, mo]);
    if (!d) return <CuaSo tieuDe={mo.tieuDe} onDong={onDong} lon>{loi ? <LoiTai chu={loi} onThuLai={onThuLai} /> : <DangTai />}</CuaSo>;
    const them = (mo.cotThem ?? []).filter(c => d.coGia || !c.tien);
    let cot: CotVt<MaTon>[], excel: CotExcel<MaTon>[], bam: ((x: MaTon) => void) | undefined, phu: ReactNode, coBam: ((x: MaTon) => boolean) | undefined;
    if (mo.loai === 'ton') {
      cot = cotTon(ds, d, tenN, chot);
      excel = excelTon(d, tenN);
      bam = hoSo;
      coBam = laDaMua;
      phu = `${so(ds.length)} mã${d.coGia ? `, ${tien(tongGt(ds))}` : ''}. ${ds.length ? 'Hiện đủ.' : 'Không giữ mã tồn nào theo bộ lọc.'} Chốt ${ngayNam(chot)}.${bam ? ` ${GOI_Y_HO_SO}` : ''}`;
    } else {
      const c: Array<CotVt<MaTon> | null> = [
        { ten: 'Mã', f: x => x.ma }, { ten: 'Tên vật tư', f: x => x.ten }, { ten: 'Nhóm', f: x => (x.nhom === '-' ? 'Chưa gắn' : x.nhom) }, { ten: 'Bậc', f: x => <NhanBac bac={x.bac} /> },
        { ten: 'ĐVT', f: x => x.dvt },
        ...them.map(t => ({ ten: t.ten, so: true, f: (x: MaTon) => { const v = t.f(x); return v === null || v === undefined ? '—' : t.le ? sl(v) : so(v); } })),
        { ten: 'Tồn SL', so: true, f: x => sl(x.sl) || '—' },
        d.coGia ? { ten: 'Tồn (tr)', so: true, f: x => so(x.gt) } : null,
        { ten: 'Xuất TB / tháng (3 tháng)', so: true, f: x => (x.tb3 === null ? '—' : coView(3) ? <Chip onClick={() => di(3, { tab: 'ma', ma: x.ma }, false)}>{soGon(x.tb3)}</Chip> : soGon(x.tb3)) },
        // Như bảng mã tồn: mã đang tồn mà không xuất ghi chữ, không để "—" (mã đã hết mới là "—")
        { ten: 'Đủ dùng', so: true, f: x => (x.duDung === null && x.bac ? 'không xuất' : duDung(x.duDung)) },
        d.coGia && !mo.boChoVe ? { ten: 'Đang chờ về (tr)', so: true, f: x => (x.prCho ? so(x.prCho) : '') } : null,
        { ten: 'Nhập gần nhất', f: x => ngayNam(x.nhap) },
      ];
      cot = c.filter(x => x !== null);
      excel = [
        { ten: 'Mã vật tư', f: x => x.ma }, { ten: 'Tên vật tư', f: x => x.ten }, { ten: 'Nhóm SAP', f: x => tenNhomGon(tenN, x.nhom) }, { ten: 'Bậc', f: x => x.bac }, { ten: 'ĐVT', f: x => x.dvt },
        ...them.map(t => ({ ten: t.ten, f: t.f })), { ten: 'Tồn SL', f: x => x.sl }, ...(d.coGia ? [{ ten: 'Tồn (triệu)', f: (x: MaTon) => x.gt }] : []),
        { ten: 'Xuất TB / tháng, 3 tháng gần nhất (SL)', f: x => x.tb3 }, { ten: 'Đủ dùng (tháng)', f: x => x.duDung },
        ...(d.coGia && !mo.boChoVe ? [{ ten: 'PR đang chờ về (triệu)', f: (x: MaTon) => x.prCho }] : []), { ten: 'Nhập gần nhất', f: x => x.nhap }, { ten: 'Công trình', f: x => x.tenCt },
      ];
      bam = coView(2) ? x => di(2, { tab: 'dat', ma: x.ma }, false) : undefined;
      phu = `Đủ ${so(ds.length)} mã. ${d.coGia ? 'Tiền: triệu đồng. ' : ''}Chốt ${ngayNam(chot)}.${bam ? ' Bấm dòng để sang Đặt – Mua của mã.' : ''}${coView(3) ? ' Bấm số xuất trung bình để sang Tiêu hao.' : ''}`;
    }
    return (
      <CuaSo tieuDe={mo.tieuDe} phu={phu} onDong={onDong} lon>
        <div className="mb-2"><NutExcel onClick={() => xuatExcel(`ton-kho-vat-tu_${chot}.xlsx`, excel, ds)} /></div>
        <BangTran cot={cot} dong={ds} khoa={x => x.ma} bam={bam} coBam={coBam} cao="max-h-[72vh]" />
      </CuaSo>
    );
  };

// 02/12/2026: bỏ CuaSoHoSo (chỉ chép lại đúng dòng vừa bấm). Hồ sơ mã (view 1) chỉ có với mã đã từng mua -> dòng chưa mua không bấm được
export const laDaMua = (x: MaTon): boolean => !!x.daMua;
export const GOI_Y_HO_SO = 'Bấm dòng mã đã từng mua để xem hồ sơ mã (mã chưa mua không có hồ sơ).';

type Tab = '1' | '2' | '3' | '4';
/** Cửa sổ Mới / Tăng / Giảm / Hết giữa 2 lần chốt cuối tháng (bấm cột) */
export const CuaSoBienDong: React.FC<{ ngay: string; truoc: string; nhom: string[] | null; tenN: Map<string, string>; onDong: () => void }> = ({ ngay, truoc, nhom, tenN, onDong }) => {
  const { di, coView } = useLocVatTu();
  const { du, loi, taiLai } = useTaiVatTu<BienDong>(urlVatTu('v4/bien-dong', { ngay, truoc }));
  const [tab, datTab] = useState<Tab>('1');
  const loc = useMemo(() => (du?.dong ?? []).filter(x => !nhom || nhom.includes(x.nhom)), [du, nhom]);
  const ds = useMemo(() => {
    const ra = loc.filter(x => String(x.loai) === tab), ch = (x: DongBienDong) => Math.abs((x.gt ?? 0) - (x.gtTruoc ?? 0));
    return du?.coGia ? ra.sort((a, b) => ch(b) - ch(a)) : ra;
  }, [loc, tab, du]);
  const chenh = (t: string) => loc.filter(x => String(x.loai) === t).reduce((s, x) => s + (x.gt ?? 0) - (x.gtTruoc ?? 0), 0);
  const tieuDe = `Tồn thay đổi từ ${ngayNam(truoc)} đến ${ngayNam(ngay)}${nhom ? ` · ${nhom.length === 1 ? tenNhomGon(tenN, nhom[0]) : `nhóm ${nhom.join(', ')}`}` : ''}`;
  const c: Array<CotVt<DongBienDong> | null> = [
    { ten: 'Mã', f: x => <b>{x.ma}</b> }, { ten: 'Tên vật tư', f: x => x.ten }, { ten: 'Nhóm', f: x => tenNhomGon(tenN, x.nhom) }, { ten: 'ĐVT', f: x => x.dvt },
    // Mã mới không có số trước, mã hết không có số sau: mỗi tab 1 cột số lượng + 1 cột chênh
    tab === '1' ? { ten: 'SL mới', so: true, f: x => sl(x.sl) || '—' }
      : tab === '4' ? { ten: 'SL trước khi hết', so: true, f: x => sl(x.slTruoc) || '—' }
        : { ten: 'SL trước → sau', so: true, f: x => `${sl(x.slTruoc) || '—'} → ${sl(x.sl) || '—'}` },
    du?.coGia ? { ten: 'Chênh (tr)', so: true, f: x => { const v = (x.gt ?? 0) - (x.gtTruoc ?? 0); return `${v > 0 ? '+' : v < 0 ? '−' : ''}${so(Math.abs(v))}`; } } : null,
    { ten: 'Công trình', f: x => <span {...meo(x.ct)}>{catChu(x.ct, 42)}</span> },
  ];
  const excel: CotExcel<DongBienDong>[] = [
    { ten: 'Biến động', f: x => LOAI_BD[x.loai] }, { ten: 'Mã vật tư', f: x => x.ma }, { ten: 'Tên vật tư', f: x => x.ten }, { ten: 'Nhóm SAP', f: x => tenNhomGon(tenN, x.nhom) },
    { ten: 'ĐVT', f: x => x.dvt }, { ten: 'SL trước', f: x => x.slTruoc }, { ten: 'SL sau', f: x => x.sl },
    ...(du?.coGia ? [{ ten: 'Trước (triệu)', f: (x: DongBienDong) => x.gtTruoc }, { ten: 'Sau (triệu)', f: (x: DongBienDong) => x.gt }] : []), { ten: 'Công trình', f: x => x.ct },
  ];
  return (
    <CuaSo tieuDe={tieuDe} phu={du ? `${so(ds.length)} mã. Tăng / giảm theo giá trị từng mã.${coView(2) ? ' Bấm dòng để sang Đặt – Mua của mã.' : ''}` : undefined} onDong={onDong} lon>
      {!du ? (loi ? <LoiTai chu={loi} onThuLai={taiLai} /> : <DangTai />) : (
        <>
          <div className="mb-2 flex flex-wrap items-center gap-3">
            <NutTab<Tab> chon={tab} onChon={datTab} ds={(['1', '2', '3', '4'] as Tab[]).map(t => {
              const n = loc.filter(x => String(x.loai) === t).length, v = chenh(t);
              return [t, `${LOAI_BD[Number(t) as 1 | 2 | 3 | 4]} ${so(n)}${du.coGia && v ? ` (${v > 0 ? '+' : '−'}${tien(Math.abs(v))})` : ''}`];
            })} />
            <NutExcel onClick={() => xuatExcel(`ton-kho-vat-tu_${truoc}_${ngay}.xlsx`, excel, [...loc].sort((a, b) => a.loai - b.loai))} />
          </div>
          <BangTran key={tab} cot={c.filter(x => x !== null)} dong={ds} khoa={x => x.ma} bam={coView(2) ? x => di(2, { tab: 'dat', ma: x.ma }, false) : undefined} cao="max-h-[70vh]" />
        </>
      )}
    </CuaSo>
  );
};
