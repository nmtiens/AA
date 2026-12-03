import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { useToast } from '../../../context/ToastContext';
import { LoiVatTu, layDong } from '../../../services/vatTuApi';
import { duDung, ngayNam, so, soLuong } from '../../../utils/vatTuFormat';
import { BangTran, BangVatTu, CHAM, CuaSo, MAU, NutChu, meo, thongBaoLoi, xuatBang, xuatExcel, type BoLocVatTu, type CotVt } from '../chung';
import { tenFileAnToan } from '../xuLyDatMua';
import { CO_EXCEL, bangDongXuat, cotMaXuat, locXuat } from './excel';
import { CON_CHO, TEN_TT, TT_NGAN, demMa, quaHan, tenNcc, theoMa, tongGt, xepLau, type Dong, type DongMaV2, type TtDong } from './xuLy';

// Bảng dòng PR, bảng mã và cửa sổ của view 2
// Chữ trạng thái: chỉ trễ hạn PO tô đỏ (trạng thái cần chú ý); còn lại chữ thường, đóng thiếu xám — bỏ 5 màu chữ
const LOP_TT: Record<TtDong, string> = {
  chuaMua: 'text-slate-700', choNhuCau: 'text-slate-500', dungHen: 'text-slate-700', tre: '', nhuCau: 'text-slate-500', dongThieu: 'text-slate-500', giaCong: 'text-slate-700',
};
const DOT = 150;

export interface NguCanh {
  coGia: boolean;
  /** Hôm nay (giờ VN) — tên file Excel */
  homNay: string;
  /** Xem được cột tiêu hao / tồn / đủ dùng */
  coTh: boolean;
  di: BoLocVatTu['di'];
  coView: BoLocVatTu['coView'];
  moDong: (tieuDe: string, ds: Dong[]) => void;
  /** Câu giải thích nguồn tiêu hao + tồn của bảng mã */
  giaiMa: string;
}
/** Nút Xuất Excel: xuat trả lời nhắn (nếu có) để báo người dùng */
export const NutXuat: React.FC<{ trong: boolean; xuat: () => Promise<string | void> }> = ({ trong, xuat }) => {
  const { showToast } = useToast();
  const [dang, datDang] = useState(false);
  const bam = async () => {
    datDang(true);
    try {
      const nhan = await xuat();
      if (nhan) showToast(nhan, 'info');
    } catch (e) {
      console.error('Lỗi xuất Excel Đặt – Mua:', e);
      showToast(e instanceof LoiVatTu ? thongBaoLoi(e) : 'Không xuất được file Excel, hãy thử lại', 'error');
    } finally {
      datDang(false);
    }
  };
  return (
    <button type="button" onClick={() => void bam()} disabled={trong || dang}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 ${CHAM}`}>
      <Download size={15} aria-hidden />{dang ? 'Đang xuất…' : 'Xuất Excel'}
    </button>
  );
};
export const tenFile = (ten: string, homNay: string): string => `dat-mua_${tenFileAnToan(ten)}_${homNay}.xlsx`;
/** Mọi dòng của danh sách, đủ cột (lấy thêm từ /dat-mua/dong) */
const xuatDong = async (ten: string, ds: Dong[], c: NguCanh): Promise<string | void> => {
  const { loc, ma } = locXuat(ds), may = await layDong(loc, { ma, co: CO_EXCEL });
  const { bang, thieu } = bangDongXuat(xepLau(ds), may.dong, c.coGia && may.coGia);
  await xuatBang(tenFile(ten, c.homNay), 'Dòng PR', bang);
  if (thieu) return `${so(thieu)} / ${so(ds.length)} dòng chưa lấy được đủ cột, hãy tải lại trang rồi xuất lại`;
};
const Phu: React.FC<{ chu: React.ReactNode; nut: React.ReactNode }> = ({ chu, nut }) => (
  <div className="flex flex-wrap items-center justify-between gap-2"><span className="min-w-0">{chu}</span>{nut}</div>
);
const OMa: React.FC<{ ma: string; trong: string; c: NguCanh }> = ({ ma, trong, c }) =>
  !ma ? <>{trong}</> : c.coView(1) ? <NutChu onClick={() => c.di(1, { ma }, false)}>{ma}</NutChu> : <>{ma}</>;
const trieu = (g: number) => so(g, g < 10 ? 1 : 0);

const cotDong = (c: NguCanh, motMa: boolean): CotVt<Dong>[] => [
  { ten: 'PR / dòng', f: r => `${r.pr ?? '—'} / ${r.pl ?? ''}` },
  { ten: 'Ngày PR', f: r => ngayNam(r.ngayPr), lop: 'whitespace-nowrap' },
  // Cả danh sách chỉ 1 mã: tiêu đề cửa sổ đã ghi mã + tên, không lặp ở từng dòng
  ...(motMa ? [] : [
    { ten: 'Mã', f: r => <OMa ma={r.ma} trong="—" c={c} /> },
    { ten: 'Tên vật tư', f: r => <span {...meo(r.ten)}>{r.ten}</span>, lop: 'max-w-[140px] truncate' },
  ] as CotVt<Dong>[]),
  { ten: 'Công trình', f: r => r.ct || '—', lop: 'whitespace-nowrap' },
  { ten: 'Ngày cần', f: r => ngayNam(r.can), lop: 'whitespace-nowrap' },
  { ten: 'Hạn PO', f: r => ngayNam(r.han), lop: 'whitespace-nowrap' },
  // Giữ ở NCC theo nhu cầu SX là trung tính: số ngày quá hạn in xám
  { ten: 'Số ngày trễ', so: true, f: r => (!quaHan(r) ? '—' : r.t === 'nhuCau' ? <span className="text-slate-500">{so(r.treN)}</span> : <b style={{ color: MAU.tre }}>{so(r.treN)}</b>) },
  { ten: 'SL còn lại', so: true, f: r => `${soLuong(r.sl)} ${r.dvt}` },
  ...(c.coGia ? [
    { ten: 'Còn lại (triệu)', so: true, f: r => (r.kg ? 'chưa có giá' : trieu(r.g)) },
    { ten: 'NCC', f: r => <span {...meo(r.ncc ? tenNcc(r.ncc) : null)}>{r.ncc ? tenNcc(r.ncc) : '—'}</span>, lop: 'max-w-[120px] truncate' },
  ] as CotVt<Dong>[] : []),
  { ten: 'Trạng thái', f: r => <span className={`whitespace-nowrap font-semibold ${LOP_TT[r.t]}`} style={r.t === 'tre' ? { color: MAU.tre } : undefined} {...meo(TEN_TT[r.t])}>{TT_NGAN[r.t]}{r.mp ? ' (về một phần)' : ''}</span> },
];
const motMaDs = (ds: Dong[]) => ds.length > 0 && ds.every(r => r.ma && r.ma === ds[0].ma);
const khoaDong = (r: Dong, i: number) => `${r.pr ?? ''}|${r.pl ?? ''}|${i}`;
const nguonDong = (n: number, coGia: boolean) =>
  [n > DOT ? `${DOT}/${so(n)} dòng lâu nhất trước, bấm Xem thêm để xem tiếp` : '', coGia ? 'còn lại = SL còn lại × đơn giá' : ''].filter(Boolean).join(' · ');

export const BangDong: React.FC<{ ds: Dong[]; tieuDe: React.ReactNode; tenXuat: string; c: NguCanh }> = ({ ds, tieuDe, tenXuat, c }) => (
  <BangVatTu tieuDe={tieuDe} nguon={nguonDong(ds.length, c.coGia)} cot={cotDong(c, motMaDs(ds))} dong={xepLau(ds)} khoa={khoaDong} dot={DOT}
    dau={<NutXuat trong={!ds.length} xuat={() => xuatDong(tenXuat, ds, c)} />} />
);
export const CuaSoDong: React.FC<{ tieuDe: string; ds: Dong[]; c: NguCanh; onDong: () => void }> = ({ tieuDe, ds, c, onDong }) => (
  <CuaSo lon tieuDe={tieuDe} onDong={onDong}
    phu={<Phu nut={<NutXuat trong={!ds.length} xuat={() => xuatDong(tieuDe, ds, c)} />}
      chu={<>{so(ds.length)} dòng{motMaDs(ds) ? '' : ` · ${so(demMa(ds))} mã`}{c.coGia && <> · còn lại {so(tongGt(ds))} triệu</>}{nguonDong(ds.length, c.coGia) && ` · ${nguonDong(ds.length, c.coGia)}`}</>} />}>
    <BangTran cot={cotDong(c, motMaDs(ds))} dong={xepLau(ds)} khoa={khoaDong} dot={DOT} cao="max-h-full" />
  </CuaSo>
);

const cotMa = (c: NguCanh, ds: DongMaV2[]): CotVt<DongMaV2>[] => [
  { ten: 'Mã', f: r => <OMa ma={r.ma} trong="Chưa có mã" c={c} /> },
  { ten: 'Tên vật tư', f: r => <span {...meo(r.ten)}>{r.ten}</span>, lop: 'max-w-[220px] truncate' },
  // Trạng thái còn chờ theo thứ tự CON_CHO; Đóng thiếu chỉ hiện khi có dòng
  ...[...CON_CHO, ...(ds.some(r => r.n.dongThieu) ? ['dongThieu' as TtDong] : [])]
    .map((t): CotVt<DongMaV2> => ({ ten: <span {...meo(TEN_TT[t])}>{TT_NGAN[t]}</span>, so: true, f: r => (r.n[t] ? so(r.n[t]) : '') })),
  // Bảng mã dùng 1 đơn vị triệu (tiêu hao 1 mã thường < 1 tỷ): không đặt tỷ cạnh triệu
  ...(c.coGia ? [{ ten: 'Chờ về (triệu)', so: true, f: r => (!r.cho ? '' : trieu(r.cho)) }] as CotVt<DongMaV2>[] : []),
  ...(c.coGia && c.coTh ? [{
    ten: <>Tiêu hao / tháng<br />(triệu)</>, so: true,
    f: r => (r.ma && r.m[2] ? <NutChu onClick={() => c.di(3, { tab: 'ma', ma: r.ma }, false)}>{trieu(r.m[2])}</NutChu> : '—'),
  }] as CotVt<DongMaV2>[] : []),
  ...(c.coTh ? [
    { ten: 'Tồn', so: true, f: r => (r.m[3] ? `${so(r.m[3], r.m[3] % 1 ? 1 : 0)} ${r.m[4]}` : '—') },
    { ten: 'Đủ dùng', so: true, f: r => (r.m[5] === null ? '—' : duDung(r.m[5])) },
  ] as CotVt<DongMaV2>[] : []),
];
const propsMa = (ds: Dong[], c: NguCanh) => {
  const a = theoMa(ds);
  return {
    cot: cotMa(c, a), dong: a, khoa: (r: DongMaV2) => r.khoa,
    bam: (r: DongMaV2) => c.moDong(`${r.ma || 'Chưa có mã'} · ${r.ten}`, r.ds),
  };
};
const nutMa = (ten: string, ds: DongMaV2[], c: NguCanh) =>
  <NutXuat trong={!ds.length} xuat={() => xuatExcel(tenFile(ten, c.homNay), cotMaXuat(c.coGia, c.coTh), ds, 'Theo mã')} />;
const tenBangMa = (ds: Dong[]) => `${so(demMa(ds))} mã còn dòng chờ${ds.some(r => !r.ma) ? ' (và dòng chưa có mã)' : ''}`;
const nguonMa = (n: number, c: NguCanh) => `${n > 200 ? `Hiện 200/${so(n)} mã${c.coGia ? ' theo giá trị chờ về' : ' nhiều dòng nhất'} · ` : ''}bấm dòng để xem danh sách PR`;

export const BangMa: React.FC<{ ds: Dong[]; c: NguCanh; tenXuat: string; them?: string }> = ({ ds, c, tenXuat, them = '' }) => {
  const p = propsMa(ds, c);
  return <BangVatTu tieuDe={tenBangMa(ds) + them} nguon={nguonMa(p.dong.length, c)} chuThich={c.coTh ? c.giaiMa : undefined} dau={nutMa(tenXuat, p.dong, c)} {...p} />;
};
export const CuaSoMa: React.FC<{ tieuDe: string; ds: Dong[]; c: NguCanh; onDong: () => void }> = ({ tieuDe, ds, c, onDong }) => {
  const p = propsMa(ds, c);
  return (
    <CuaSo lon tieuDe={tieuDe} onDong={onDong} phu={<Phu nut={nutMa(`theo mã ${tieuDe}`, p.dong, c)} chu={<>{tenBangMa(ds)} · {nguonMa(p.dong.length, c)}{c.coTh && <> · {c.giaiMa}</>}</>} />}>
      <BangTran {...p} cao="max-h-full" />
    </CuaSo>
  );
};
