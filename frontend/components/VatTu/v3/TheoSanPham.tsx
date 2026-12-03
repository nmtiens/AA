import React, { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { ChuaCoTH, MaSpTH, NhomSp, TheoSpTH } from '../../../services/vtTieuHaoApi';
import { ngayNgan, pt, so } from '../../../utils/vatTuFormat';
import {
  BangTran, BangVatTu, Chip, CuaSo, Dai100, DangTai, KhungBieuDo, LoiTai, NutChu, NutTab, urlVatTu, useTaiVatTu, VIZ, meo, type BoLocVatTu, type CotVt,
} from '../chung';
import { NutExcel } from './ChungTu';
import { xuatNhieuSheet } from './excelNhieuSheet';
import { ThanhNgang, type DongNgang } from './HinhTH';
import { thamSoKyObj } from './kyTH';
import type { KyLoc } from '../chung/kyLoc';
import {
  CHUA_XD, DS_KHOI, DS_NHOM_SP, TIEN_SP, chuNam, fSp, khoiTong, laTien, maCuaLoai, nhanNam, oSp, phan, ptHh, ptHhSp, sheetsSp, tabTheoBoLoc, tenLoaiSp,
  tieuDeSp, xepLoaiSp, type TabSp,
} from './theoSp';

// ============================================================================
// Khối "Dùng cho sản phẩm nào" của Tiêu hao (30/11/2026, theo file mẫu Đá da-theo-nhom-san-pham-thuc-xuat.xlsx, làm cho 6 nhóm).
// Tự tải /api/vat-tu/v3/theo-sp (nhom, nam, dvt) — chỉ ở 6 tab nhóm; tab 'Mọi nhóm' (01/12/2026) là nội dung trang cha đưa vào. Thanh ngang 1 màu theo loại SP; khối BUILT / FITOUT / LOOSE = 3 màu VIZ.loai,
// 'Chưa xác định' = VIZ.khac. Không quyền giá: chỉ SL (máy chủ không trả tiền).
// ============================================================================
const MAU_KHOI = [VIZ.loai[0], VIZ.loai[1], VIZ.loai[2], VIZ.khac];
type ChonNam = '' | string;
/** "Năm" của payload kỳ (ngày đầu đoạn) => tên kỳ */
const tenDoanKy = (y: string, k: KyLoc): string => (y === k.tu ? k.nhan : y === k.truocTu ? k.nhanTruoc : y);

/** Dải 100% nhỏ BUILT / FITOUT / LOOSE / chưa xác định của 1 mã */
const DaiKhoi: React.FC<{ k: [number, number, number, number]; f: (v: number) => string }> = ({ k, f }) => {
  const t = k.reduce((a, v) => a + Math.max(v, 0), 0);
  if (!(t > 0)) return null;
  const chu = [...DS_KHOI, CHUA_XD].map((ten, i) => (k[i] > 0 ? `${ten}: ${f(k[i])} (${pt(phan(k[i], t), 0)})` : '')).filter(Boolean).join('\n');
  return (
    <span className="flex h-[10px] w-[96px] overflow-hidden rounded-sm bg-slate-100" {...meo(chu)} role="img" aria-label={chu}>
      {k.map((v, i) => (v > 0 ? <span key={i} style={{ width: `${(v / t) * 100}%`, background: MAU_KHOI[i] }} /> : null))}
    </span>
  );
};

/** Màn hẹp (< sm 640px): cột số bên phải thanh nhỏ lại, số tự xuống dòng để còn chỗ cho thanh */
const HEP = '(max-width: 639px)';
const useHep = (): boolean => {
  const [hep, datHep] = useState(() => typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(HEP).matches);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const mq = window.matchMedia(HEP);
    const doi = () => datHep(mq.matches);
    mq.addEventListener('change', doi);
    return () => mq.removeEventListener('change', doi);
  }, []);
  return hep;
};

/** Nội dung tab "Mọi nhóm" / "Nhóm đang lọc" — trang cha dựng (loại SP × nhóm SAP theo tiền, từ v3/phan-tich hoặc v3/ky-lsp) */
export interface MoiNhomSp {
  tieuDe: string; nguon: string; chuThich: string; noiDung: ReactNode;
  /** Nhãn thời gian ở hàng điều khiển: không kỳ '12 tháng đủ T11/25–T10/26', có kỳ = tên kỳ */
  thoiGian: string;
  /** 'tiền' | 'số dòng' — ghi ở tên tab */
  soDo: string;
}

/**
 * Khung chung "Vật tư dùng cho sản phẩm nào" (01/12/2026 gộp khối "Vật tư theo loại sản phẩm" vào — 2 khối nói cùng một điều):
 *   - tab 'tat' ("Mọi nhóm" / "Nhóm đang lọc", tiền): moiNhom của trang cha, KHÔNG gọi v3/theo-sp.
 *   - 6 tab nhóm (Đá … Vải - Da - Mouss): như cũ — SL theo ĐVT, năm / kỳ, BUILT / FITOUT / LOOSE, hao hụt, bảng mã, Excel 3 sheet.
 *   Tab mở theo bộ lọc Nhóm trang (tabTheoBoLoc), đổi bộ lọc thì mở lại; người dùng vẫn bấm đổi tab được.
 * ky (bộ lọc kỳ 01/12/2026): máy chủ chỉ đọc 2 đoạn của kỳ, "năm" của payload là ngày đầu đoạn (truocTu = kỳ trước, tu = kỳ) và số
 * chính là trong kỳ => trang ẩn ô chọn năm, đổi nhãn cột năm thành tên kỳ. Không kỳ: năm đang chạy ghi "(tới dd/mm)".
 */
export const TheoSanPham: React.FC<{
  l: BoLocVatTu; ky?: KyLoc | null; nhomTrang: string[]; moiNhom: MoiNhomSp;
  /** (02/12/2026) Trang cha tăng số này => mở tab 'tat' (Mọi nhóm / Nhóm đang lọc); vẽ xong tab đó thì gọi onMoTat (vd cuộn tới) */
  moTat?: number; onMoTat?: () => void;
}> = ({ l, ky = null, nhomTrang, moiNhom, moTat = 0, onMoTat }) => {
  const { di, coView } = l;
  const hep = useHep();
  const khoaNhomTrang = nhomTrang.join();
  const [tab, datTab] = useState<TabSp>(() => tabTheoBoLoc(nhomTrang));
  /** Yêu cầu mở tab 'tat' đang chờ vẽ xong (0 = không) */
  const [choMoTat, datChoMoTat] = useState(0);
  const [nam, datNam] = useState<ChonNam>('');
  /** ĐVT theo nhóm ('' = mặc định của máy chủ) */
  const [dvtN, datDvtN] = useState<Partial<Record<NhomSp, string>>>({});
  const [loaiChon, datLoaiChon] = useState<string | null>(null);
  const [moCxd, datMoCxd] = useState(false);
  // Đổi bộ lọc Nhóm trang => mở lại tab theo bộ lọc
  useEffect(() => {
    datTab(tabTheoBoLoc(khoaNhomTrang ? khoaNhomTrang.split(',') : []));
    datLoaiChon(null);
  }, [khoaNhomTrang]);
  // Trang cha yêu cầu mở tab 'tat' (vd chip "Chưa xác định loại sản phẩm"); tab đã hiện thì báo lại để trang cha cuộn tới
  // (bỏ qua số có sẵn lúc gắn: khối gắn lại — vd bỏ lọc Mã — không tự cuộn)
  const moTatDaXet = useRef(moTat);
  useEffect(() => {
    if (moTat === moTatDaXet.current) return;
    moTatDaXet.current = moTat;
    if (moTat > 0) { datTab('tat'); datChoMoTat(moTat); }
  }, [moTat]);
  useEffect(() => {
    if (choMoTat > 0 && tab === 'tat') { datChoMoTat(0); onMoTat?.(); }
  }, [choMoTat, tab, onMoTat]);
  const nhom: NhomSp | null = tab === 'tat' ? null : tab;
  const dvt = nhom ? dvtN[nhom] ?? '' : '';
  const tai = useTaiVatTu<TheoSpTH | ChuaCoTH>(!nhom ? null : urlVatTu('v3/theo-sp', ky
    ? { nhom, dvt: dvt || undefined, ...thamSoKyObj(ky) } : { nhom, nam: nam || undefined, dvt: dvt || undefined }));
  const tho = nhom && tai.du && !tai.du.chuaCo && tai.du.nhom === nhom ? tai.du : null;
  // Kỳ: đổi nhãn "năm" (ngày đầu đoạn) sang tên kỳ để mọi chữ / cột / file Excel đọc như kỳ; không kỳ: năm đang chạy ghi "(tới dd/mm)"
  const r = useMemo(() => {
    if (!tho) return null;
    const doi = (y: string) => (ky ? tenDoanKy(y, ky) : nhanNam(y, tho.toi));
    return { ...tho, nams: tho.nams.map(doi), nam: tho.nam.map(doi) };
  }, [tho, ky]);
  const doiTab = (t: TabSp) => { datTab(t); datLoaiChon(null); };

  const ds = useMemo(() => (r ? xepLoaiSp(r.loai) : []), [r]);
  const dsMa = useMemo(() => (r ? maCuaLoai(r, loaiChon) : []), [r, loaiChon]);
  const dsTab: Array<[TabSp, string]> = [[`tat`, `${nhomTrang.length ? 'Nhóm đang lọc' : 'Mọi nhóm'} (${moiNhom.soDo})`], ...DS_NHOM_SP];

  if (!nhom) {
    return (
      <KhungBieuDo rong="c12" tieuDe={moiNhom.tieuDe} nguon={moiNhom.nguon} chuThich={moiNhom.chuThich}
        chuGiai={(
          <div className="mb-2 flex flex-col gap-2">
            <NutTab<TabSp> ds={dsTab} chon={tab} onChon={doiTab} />
            <span className="text-xs text-slate-500">{moiNhom.thoiGian}</span>
          </div>
        )}>
        {moiNhom.noiDung}
      </KhungBieuDo>
    );
  }

  const dieuKhien = (
    <div className="mb-2 flex flex-col gap-2">
      <NutTab<TabSp> ds={dsTab} chon={tab} onChon={doiTab} />
      <div className="flex flex-wrap items-center gap-2">
        {ky ? <span className="text-xs text-slate-500">{ky.nhan} · cột so: {ky.nhanTruoc}</span> : (
          <NutTab<ChonNam> ds={[['', r && r.nams.length > 1 ? `Cả ${r.nams.join(' + ')}` : 'Mọi năm'],
            ...(tho?.nams ?? ['2025', '2026']).map((y): [string, string] => [y, nhanNam(y, tho?.toi ?? null)])]}
            chon={nam} onChon={y => { datNam(y); datLoaiChon(null); }} />
        )}
        {r && r.dvts.length > 1 && (
          <span className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs text-slate-500">Đo bằng</span>
            {r.coGia && (
              <Chip chon={r.dvt === TIEN_SP} title="Cộng tiền mọi ĐVT (triệu đồng)" onClick={() => datDvtN(o => ({ ...o, [nhom]: TIEN_SP }))}>Tiền</Chip>
            )}
            {r.dvts.slice(0, 6).map(d => (
              <Chip key={d[0]} chon={r.dvt === d[0]} title={`${so(d[2])} dòng chứng từ ghi ${d[0]}`} onClick={() => datDvtN(o => ({ ...o, [nhom]: d[0] }))}>{d[0]}</Chip>
            ))}
          </span>
        )}
        <span className="ml-auto flex flex-wrap items-center gap-2">
          {r && r.soCxd > 0 && <Chip onClick={() => datMoCxd(true)}>{CHUA_XD} ({so(r.soCxd)})</Chip>}
          <NutExcel tat={!r || !r.ma.length} onXuat={async () => {
            if (!r) return;
            await xuatNhieuSheet(`tieu-hao_${r.nhom}_theo-san-pham_${ky ? ky.kt.replace(/[^\w-]+/g, '_') : (tho?.nam ?? []).join('-')}_${r.homNay}.xlsx`, sheetsSp(r));
          }} />
        </span>
      </div>
    </div>
  );

  if (!r) {
    return (
      <KhungBieuDo rong="c12" tieuDe="Vật tư dùng cho sản phẩm nào" chuGiai={dieuKhien}>
        {tai.loi ? <LoiTai chu={tai.loi} onThuLai={tai.taiLai} /> : tai.du?.chuaCo ? 'Chưa có dữ liệu.' : <DangTai />}
      </KhungBieuDo>
    );
  }

  const f = fSp(r), o = oSp(r), T = r.tong.v, nk = chuNam(r);
  const dvChu = laTien(r) ? 'tiền (triệu đồng, mọi ĐVT)' : r.donVi;
  const k4 = khoiTong(r);
  const x = ds.find(y => y.l === loaiChon) ?? ds.find(y => y.l !== '-') ?? null;
  const dongL: DongNgang[] = ds.filter(y => y.v > 0 || y.l === '-').map(y => ({
    k: y.l, ten: tenLoaiSp(y.l),
    phu: y.l === '-' ? 'lệnh chưa nối được sản phẩm — bấm xem order' : `${y.khoi ?? ''} · hao hụt ${ptHh(ptHhSp(y))}`,
    v: Math.max(0, y.v), phai: `${f(y.v)} · ${pt(phan(y.v, T), 0)}`, mau: y.l === '-' ? VIZ.khac : undefined,
    meo: `${tenLoaiSp(y.l)}: ${f(y.v)}\nXuất cho lệnh ${f(y.th)} · hao hụt ${f(y.hh)}${y.gt !== null && !laTien(r) ? `\nTiền ${so(y.gt)} triệu` : ''}${y.top.length ? `\nMã nhiều nhất: ${y.top.map(t => `${t[1] || t[0]} ${f(t[2])}`).join('; ')}` : ''}`,
  }));
  const tyDvt = phan(r.sdDvt, r.sdNhom);
  const phuDvt = !laTien(r) && tyDvt !== null && r.sdDvt < r.sdNhom ? ` · ${tyDvt >= 99.5 ? '>99%' : pt(tyDvt, 0)} số dòng của nhóm ghi ${r.donVi}` : '';
  const iLoai = loaiChon ? r.dsLoai.indexOf(loaiChon) : -1;

  const cot: CotVt<MaSpTH>[] = [
    {
      ten: 'Mã vật tư',
      f: m => (
        <div className="min-w-[170px] max-w-[280px] whitespace-normal [overflow-wrap:anywhere]">
          <NutChu onClick={coView(1) ? () => di(1, { ma: m[0] }, false) : null}>{m[0]}</NutChu>
          <div className="text-[0.8125rem] leading-snug text-slate-700">{m[1]}</div>
        </div>
      ),
    },
    { ten: 'ĐVT', f: m => m[2] },
    ...r.nams.map((y, j): CotVt<MaSpTH> => ({ ten: y, so: true, f: m => o(m[3][j]) })),
    { ten: `Tổng ${nk}`, so: true, f: m => <b>{o(m[4])}</b> },
    ...(iLoai >= 0 ? [{ ten: `Vào ${tenLoaiSp(r.dsLoai[iLoai])}`, so: true, f: (m: MaSpTH) => `${o(m[10][iLoai])} · ${pt(phan(m[10][iLoai], m[4]), 0)}` }] : []),
    {
      ten: 'Dùng nhiều nhất · thứ 2',
      f: m => (
        <div className="whitespace-nowrap leading-snug">
          <div>{m[5] === '-' ? CHUA_XD : `${tenLoaiSp(m[5])} · ${pt(m[6] * 100, 0)}`}</div>
          {m[7] && <div className="text-xs text-slate-500">{tenLoaiSp(m[7])} · {pt((m[8] ?? 0) * 100, 0)}</div>}
        </div>
      ),
    },
    { ten: 'Khối SP', f: m => <DaiKhoi k={m[9]} f={f} /> },
    { ten: '% hao hụt', so: true, f: m => pt(phan(m[11], m[4]), 1) },
  ];

  return (
    <>
      <KhungBieuDo rong="c12" tieuDe={tieuDeSp(r)}
        nguon={`${r.ten} · ${nk} · ${dvChu} · tổng xuất = tiêu hao + hao hụt · tới ${ngayNgan(r.toi)} · ${pt(r.doiSoat.tyPl * 100, 0)} đã biết loại sản phẩm${phuDvt}`}
        chuThich={`Số xuất thật theo từng dòng chứng từ SAP (xuất cho lệnh 261 trừ hoàn 262, cộng hao hụt Z14 trừ Z15), không chia ước tính (file tool Excel không trừ hoàn 262 nên cao hơn ~3–4%). Loại sản phẩm lấy theo HEX của lệnh sản xuất (Production Status); khối: Bàn, Ghế, Tủ, Giường = LOOSE · Khung gương, Tủ áo, Cửa, Khác = BUILT · Trần, Tường, Sàn = FITOUT. % hao hụt = hao hụt ÷ tổng xuất. ${r.moTa}${r.dvts.length > 1 ? ` Nhóm có ${so(r.dvts.length)} ĐVT: ${laTien(r) ? 'đang cộng TIỀN mọi ĐVT' : `chỉ tính dòng ghi ${r.donVi}`}, đổi ở "Đo bằng".` : ''}`}
        chuGiai={dieuKhien}>
        {T > 0 ? (
          <div className="grid grid-cols-1 gap-x-6 gap-y-3 lg:grid-cols-2">
            <ThanhNgang dong={dongL} chon={x?.l ?? null} rongPhai={hep ? 96 : 150}
              bam={k => { if (k === '-') datMoCxd(true); else datLoaiChon(c => (c === k ? null : k)); }} />
            <div className="min-w-0">
              <h3 className="text-[0.9375rem] font-bold text-slate-900">
                Khối: {DS_KHOI.map((ten, i) => [ten, k4[i]] as const).sort((a, b) => b[1] - a[1]).map(([ten, v]) => `${ten} ${pt(phan(v, T), 0)}`).join(' · ')}
              </h3>
              <Dai100 anNhan dv="" fSo={f} nhan="Khối sản phẩm"
                phan={[...DS_KHOI, CHUA_XD].map((ten, i) => ({ ten, mau: MAU_KHOI[i], v: Math.max(0, k4[i]) }))} />
              <div className="mb-2 flex flex-wrap gap-x-3.5 gap-y-1 text-sm text-slate-600">
                {[...DS_KHOI, CHUA_XD].map((ten, i) => (
                  <span key={ten} className="inline-flex items-center gap-1.5">
                    <i aria-hidden className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: MAU_KHOI[i] }} />{ten} {f(k4[i])}
                  </span>
                ))}
              </div>
              {x && (
                <div className="border-t border-slate-200 pt-2">
                  <h3 className="text-[0.9375rem] font-bold text-slate-900">{tenLoaiSp(x.l)}: {f(x.v)} ({pt(phan(x.v, T), 0)})</h3>
                  <p className="mb-1 text-xs text-slate-500">
                    {x.khoi} · xuất cho lệnh {f(x.th)} · hao hụt {f(x.hh)} ({ptHh(ptHhSp(x))})
                    {r.nams.length > 1 ? ` · ${r.nams.map((y, j) => `${y}: ${f(x.nam[j])}`).join(' · ')}` : ''}
                    {x.gt !== null && !laTien(r) ? ` · ${so(x.gt)} triệu` : ''}
                  </p>
                  <h4 className="mb-1 mt-2 text-[0.8125rem] font-bold text-slate-800">Mã dùng nhiều nhất</h4>
                  <table className="w-full text-[0.8125rem]">
                    <tbody className="divide-y divide-slate-100">
                      {x.top.map(t => (
                        <tr key={t[0]}>
                          <td className="py-1 pr-2 [overflow-wrap:anywhere]"><span className="font-semibold text-slate-800">{t[1] || t[0]}</span> <span className="text-xs text-slate-500">{t[0]}</span></td>
                          <td className="whitespace-nowrap py-1 text-right font-semibold tabular-nums">{f(t[2])} · {pt(phan(t[2], x.v), 0)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {loaiChon && <p className="mt-1 text-xs text-slate-500">Bảng mã bên dưới đang lọc mã dùng vào {tenLoaiSp(loaiChon)}.</p>}
                </div>
              )}
            </div>
          </div>
        ) : 'Không có xuất trong khoảng đang chọn.'}
      </KhungBieuDo>
      {T > 0 && (
        <BangVatTu<MaSpTH> key={`${r.nhom}|${r.dvt}|${r.nam.join()}|${loaiChon ?? ''}`} rong="c12" dong={dsMa} khoa={m => m[0]} cot={cot} dot={200}
          trong="Không có mã nào."
          tieuDe={dsMa[0]
            ? `${loaiChon ? `${tenLoaiSp(loaiChon)}: ` : ''}${so(dsMa.length)} mã ${r.ten.toLowerCase()}; nhiều nhất ${dsMa[0][1] || dsMa[0][0]} ${f(iLoai >= 0 ? dsMa[0][10][iLoai] : dsMa[0][4])}${dsMa[0][5] !== '-' ? ` (${tenLoaiSp(dsMa[0][5])} ${pt(dsMa[0][6] * 100, 0)})` : ''}`
            : `${r.ten}: không có mã`}
          nguon={`${nk} · ${laTien(r) ? 'triệu đồng' : r.donVi} · lớn trước${loaiChon ? ` · mã dùng vào ${tenLoaiSp(loaiChon)}` : ''}`}
          chuThich={`"Dùng nhiều nhất · thứ 2" = loại sản phẩm nhận nhiều nhất (dòng trên) và nhiều thứ 2 (dòng dưới) của mã cùng tỷ phần (bỏ phần chưa xác định). "Khối SP" = dải tỷ phần BUILT / FITOUT / LOOSE / chưa xác định (rê chuột xem số). File Excel có đủ cột từng loại sản phẩm như file mẫu.`}
          dau={(
            <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1 text-sm text-slate-600">
              {loaiChon && <Chip chon onClick={() => datLoaiChon(null)}>{tenLoaiSp(loaiChon)} ✕</Chip>}
              {[...DS_KHOI, CHUA_XD].map((ten, i) => (
                <span key={ten} className="inline-flex items-center gap-1.5"><i aria-hidden className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: MAU_KHOI[i] }} />{ten}</span>
              ))}
            </div>
          )} />
      )}
      {moCxd && (
        <CuaSo lon tieuDe={`${r.ten} ${nk}: ${f(k4[3])} chưa xác định loại sản phẩm (${pt(phan(k4[3], T), 1)})`} onDong={() => datMoCxd(false)}
          phu={`Order chưa nối được HEX ${f(r.doiSoat.vKhongHex)} · HEX chưa có phân loại ${f(r.doiSoat.vHexKhongPl)}${r.doiSoat.vKhongOrder ? ` · không có order ${f(r.doiSoat.vKhongOrder)}` : ''}${r.soCxd > r.cxd.length ? ` · hiện ${so(r.cxd.length)}/${so(r.soCxd)} dòng lớn nhất` : ''}`}>
          <BangTran<TheoSpTH['cxd'][number]> dong={r.cxd} khoa={(c, i) => `${c[0]}|${c[1]}|${i}`} trong="Không có."
            cot={[
              { ten: 'Order', f: c => c[0] || '—' },
              { ten: 'Mã vật tư', f: c => <span className="whitespace-normal [overflow-wrap:anywhere]"><b>{c[1]}</b> {c[2]}</span> },
              { ten: 'ĐVT', f: c => c[3] },
              { ten: laTien(r) ? 'Triệu đồng' : r.donVi, so: true, f: c => o(c[4]) },
              { ten: 'Số dòng', so: true, f: c => so(c[5]) },
              { ten: 'Lý do', f: c => c[6] },
            ]} />
        </CuaSo>
      )}
    </>
  );
};
