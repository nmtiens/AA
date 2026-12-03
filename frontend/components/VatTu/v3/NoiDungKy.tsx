import React, { useMemo, useState, type ReactNode } from 'react';
import type {
  ChuaCoTH, DanhSachCtKyTH, DanhSachMaKyTH, LspKyTH, PhanTichKyTH, TongQuanTH,
} from '../../../services/vtTieuHaoApi';
import { duDung, ngayNgan, pt, so, thangNgan } from '../../../utils/vatTuFormat';
import {
  BangTran, BangVatTu, Chip, ChuGiai, CuaSo, DangTai, KhungBieuDo, LoiTai, NhanBac, NutChu, NutTab, SucKhoe, ThanhO, TheSo, Tia, meo,
  soNgay, urlVatTu, useTaiVatTu, VIZ, xuatExcel, type BoLocVatTu, type CotExcel, type CotVt, type KyLoc, type ThamSo,
} from '../chung';
import { NutExcel, OTim } from './ChungTu';
import { CuaSoTieuHao, OHaoHut, OSo, type CuaSoTH } from './CuaSoTieuHao';
import { CotDuBao, ThanhNgang, ThanhPhanKy, type DongNgang } from './HinhTH';
import {
  chuKy, chuO, dongCtKy, dongMaKy, dongNhomKy, gopDongNhoKy, gopKy, haiKy, matBangKy, moiThang, nhanO, nhomHaoHutKy, nhomXuHuongKy,
  locNgay, ptDoi, TEN_BUOC, tenNhomDu, thamSoKyObj, tieuDeKy, xepDongKy, type DongKy,
} from './kyTH';
import {
  CHENH_DANG_KE, DAI_DU_BAO, MOC_HH_CON_LAI, PT_HH_NGHI, TY_DOAN_MA_DU, TY_PHAN_DU_AN, dayDu, diemDau, dongGop, duBao, lspTheoNhom, maHaoHut,
  maXuHuong, nhomDau, ptDau, ptHhMa, saiSoThuLai, tabMacDinh, tenGon, tenLoai, thHh, tieuDeHaoHutNhom, tieuDeLoai, tieuDeMaXh,
  tieuDeXuHuong, xepLoai, type LoaiXH, type MaXH,
} from './phanTich';
import { TheoSanPham, type MoiNhomSp } from './TheoSanPham';
import { b6KhoChung, chuMa, chuSL, gopNhom, khuc, ptHH, soCot, tong, type SoDo } from './xuLy';

// ============================================================================
// VIEW 3 Tiêu hao — nội dung khi CHỌN KỲ (01/12/2026, người dùng: "thêm lọc theo ngày, tháng, quý, năm"; chốt: số trong kỳ, so kỳ liền
// trước cùng độ dài, dự báo vẫn đủ lịch sử, không chọn kỳ = trang cũ). Tách hẳn khỏi NoiDung (TieuHao.tsx) để cách tính cũ không đổi.
//   Khối hiểu kỳ thế nào:
//   1 thẻ số: tiêu hao trong kỳ (so kỳ trước) · quy đổi / tháng · % hao hụt trong kỳ · mức tăng chung = kỳ so kỳ trước, mọi nhóm.
//   2 hình chính: cột theo ô (ngày ≤ 31 ngày, tuần ≤ 62 ngày, tháng) — kỳ trước nhạt bên trái, kỳ đậm bên phải, đường đứt = mặt bằng
//     mỗi ô của từng kỳ; dự báo 3 tháng tới vẫn tính trên đủ lịch sử tháng (ghi bên dưới, không vẽ nối vào kỳ cũ).
//   3 nhóm tăng / giảm: kỳ so kỳ trước, trừ mức chung · mã tăng / giảm: SL kỳ so kỳ trước (mã đủ dữ liệu = có xuất ở cả 2 kỳ).
//   4 hao hụt nhóm / mã: trong kỳ (dòng phụ: kỳ trước → kỳ) · 5 "dùng cho sản phẩm nào" (01/12/2026 gộp khối loại sản phẩm vào:
//     tab "Mọi nhóm" = v3/ky-lsp, 6 tab nhóm = v3/theo-sp): trong kỳ, so kỳ trước.
//   6 bảng Nhóm / Công trình / Mã: trong kỳ + kỳ trước + % đổi; bấm số => chứng từ đúng đoạn ngày.
//   7 sức khoẻ: chưa ghép công trình + chưa xác định loại SP TRONG KỲ; mã kho chung sắp hết / ngày tương lai là trạng thái hiện tại.
// ============================================================================
const COT = VIZ.mot;
const TAB = [['nhom', 'Nhóm'], ['ct', 'Công trình'], ['ma', 'Mã']] as const;
type Tab = typeof TAB[number][0];
const CO_HET = 6000;
const SO_MA_HH = 10;
const DO = '#B42318';
type CuaSoKy = CuaSoTH | { loai: 'oKy'; i: number };

/** giaCong = khối "Loại gia công" (lọc có 806, TieuHao.tsx dựng) — đặt ngay sau khối phân kỳ như NoiDung */
interface Props { d: TongQuanTH; sd: SoDo; l: BoLocVatTu; nhom: string[]; maL: string[]; k: KyLoc; giaCong?: ReactNode }

/** Ô thời gian bấm ra: nhóm của ô + chứng từ */
const CuaOKy: React.FC<{ p: PhanTichKyTH; d: TongQuanTH; sd: SoDo; i: number; nhom: string[]; mo: (c: CuaSoKy) => void; dong: () => void }> = ({ p, d, sd, i, nhom, mo, dong }) => {
  const o = p.o[i], ten = chuO(o, p.buoc);
  const r = Object.entries(p.n).filter(([m]) => !nhom.length || nhom.includes(m)).map(([m, x]) => ({ m, t: x.th[i], h: x.hh[i], c: x.cg[i] }))
    .filter(x => x.t || x.h).sort((a, b) => b.t - a.t);
  const T = tong(r.map(x => x.t));
  const ct = (m: string, v: number, them: ThamSo, chu: string) => (
    <OSo v={v} chu={sd.o(v)} onClick={() => mo({ loai: 'chungTu', yc: { tieuDe: `${tenNhomDu(d, m)} · ${ten} · ${chu}`, loc: { ...locNgay(o[0], o[1]), nhom: m, ...them } } })} />
  );
  return (
    <CuaSo tieuDe={`Tiêu hao ${ten} theo nhóm${i < p.chia ? ' (kỳ trước)' : ''}`} onDong={dong}>
      <BangTran cao="" dong={r} khoa={x => x.m} trong="Không có dòng nào." cot={[
        { ten: 'Nhóm', f: x => tenNhomDu(d, x.m) }, { ten: `Tiêu hao ${sd.dv}`, so: true, f: x => ct(x.m, x.t, { mvt: 'tieuHao' }, 'tiêu hao') },
        { ten: '% của ô', so: true, f: x => pt(T > 0 ? (x.t / T) * 100 : null) }, { ten: 'Hao hụt', so: true, f: x => ct(x.m, x.h, { mvt: 'z14' }, 'hao hụt') },
        { ten: '% hao hụt', so: true, f: x => <OHaoHut t={x.t} h={x.h} /> }, { ten: 'Chưa ghép công trình', so: true, f: x => ct(x.m, x.c, { chuaGhep: 1 }, 'chưa ghép') },
      ]} />
    </CuaSo>
  );
};

export const NoiDungKy: React.FC<Props> = ({ d, sd, l, nhom, maL, k, giaCong }) => {
  const { loc, di, coView } = l;
  const [cs, datCs] = useState<CuaSoKy[]>([]);
  const [hetLoc, datHetLoc] = useState<string | null>(null);
  const [nhomXh, datNhomXh] = useState<string | null>(null);
  const [tabXh, datTabXh] = useState<LoaiXH | null>(null);
  const [nhomHh, datNhomHh] = useState<string | null>(null);
  const [loaiChon, datLoaiChon] = useState<string | null>(null);
  const [xemCaNhomXh, datXemCaNhomXh] = useState(false);
  const mo = (c: CuaSoKy) => datCs(a => [...a, c]);
  const dong = () => datCs(a => a.slice(0, -1));
  const dat: BoLocVatTu['dat'] = o => { datCs([]); l.dat(o); };
  const khoaLoc = `${nhom.join()}|${maL.join()}|${k.kt}`;
  const het = hetLoc === khoaLoc;
  const qk = useMemo(() => thamSoKyObj(k), [k]);

  const coMa = maL.length > 0;
  const tab: Tab = TAB.some(([t]) => t === loc.tab) ? (loc.tab as Tab) : coMa ? 'ma' : 'nhom';
  const qNhom = nhom.join(',') || undefined;
  const taiKy = useTaiVatTu<PhanTichKyTH | ChuaCoTH>(coMa ? null : urlVatTu('v3/ky', qk));
  const taiLsp = useTaiVatTu<LspKyTH | ChuaCoTH>(coMa ? null : urlVatTu('v3/ky-lsp', qk));
  const taiMa = useTaiVatTu<DanhSachMaKyTH | ChuaCoTH>(coMa || tab === 'ma'
    ? urlVatTu('v3/ma', { nhom: qNhom, ma: maL.join(',') || undefined, co: het ? CO_HET : undefined, ...qk }) : null);
  const taiCt = useTaiVatTu<DanhSachCtKyTH | ChuaCoTH>(tab === 'ct' ? urlVatTu('v3/ct', { nhom: qNhom, ...qk }) : null);
  const p = taiKy.du && !taiKy.du.chuaCo ? taiKy.du : null;
  const duLsp = taiLsp.du && !taiLsp.du.chuaCo ? taiLsp.du : null;
  const duMa = !taiMa.dangTai && taiMa.du && !taiMa.du.chuaCo ? taiMa.du : null;
  const duCt = !taiCt.dangTai && taiCt.du && !taiCt.du.chuaCo ? taiCt.du : null;

  const pv = nhom.length ? `nhóm ${nhom.map(m => tenNhomDu(d, m)).join(', ')}` : 'mọi nhóm';
  const kc = coMa ? ' Không lọc theo mã.' : '';
  const khongGia = sd.coGia ? '' : ' Không có quyền giá: số dòng chứng từ = số lần xuất, không phải lượng dùng; số dòng gồm cả dòng hoàn xuất 262.';
  const soSanh = `${k.nhan} so ${k.nhanTruoc}`;
  const kyChu = k.chuaHet ? ` Kỳ chưa hết: tính tới ${ngayNgan(k.den)} và so cùng số ngày của kỳ trước.` : '';
  const ctKy = (tieuDe: string, loc2: ThamSo, truoc = false) => mo({
    loai: 'chungTu', yc: { tieuDe, loc: { ...(truoc ? locNgay(k.truocTu, k.truocDen) : locNgay(k.tu, k.den)), ...loc2 } },
  });
  const choKy = (tieuDe: string, rong: 'c12' | 'c6' = 'c6', t: { loi: string | null; du: { chuaCo: boolean } | null; taiLai: () => void } = taiKy) => (
    <KhungBieuDo rong={rong} tieuDe={tieuDe}>
      {t.loi ? <LoiTai chu={t.loi} onThuLai={t.taiLai} /> : t.du?.chuaCo ? 'Chưa có dữ liệu.' : <DangTai />}
    </KhungBieuDo>
  );

  // ----- số dùng chung -----
  const g = useMemo(() => (p ? gopKy(p, nhom) : null), [p, nhom]);
  const tatCa = useMemo(() => (p ? gopKy(p, []) : null), [p]);
  const tk = g && p ? haiKy(g.th, p.chia) : { a: 0, b: 0 }, hk = g && p ? haiKy(g.hh, p.chia) : { a: 0, b: 0 };
  const T = tk.b, T0 = tk.a, H = hk.b, H0 = hk.a;
  const cC = tatCa && p ? haiKy(tatCa.th, p.chia) : { a: 0, b: 0 };
  const chung = ptDoi(cC.a, cC.b);
  const fTien = (v: number) => sd.f(v);

  // ----- 1. thẻ số -----
  const mot = maL.length === 1 && duMa?.dong.length === 1 ? duMa.dong[0] : null;
  const bamTon = mot && mot[10] !== null && coView(4) ? () => di(4, { ma: mot[0] }, false) : null;
  const the = coMa ? (!duMa ? choKy('Mã đang lọc', 'c12', taiMa) : (
    <>
      <TheSo nhan={`Tiêu hao ${k.nhan}`} so={sd.f(duMa.th[1])} mau={VIZ.mot}
        phu={`${ptDau(ptDoi(duMa.th[0], duMa.th[1]))} so ${k.nhanTruoc}${mot ? ` · ${chuSL(mot[9])} ${mot[3]}` : ''}`}
        bam={() => ctKy(`Mã ${chuMa(maL)} · tiêu hao ${k.nhan}`, { ma: maL.length === 1 ? maL[0] : undefined, q: maL.length > 1 ? maL.join(' ') : undefined, mvt: 'tieuHao' })} />
      <TheSo nhan={k.nhanTruoc} so={sd.f(duMa.th[0])} mau="xam" phu={mot ? `${chuSL(mot[8])} ${mot[3]}` : `${so(duMa.tong)} mã`}
        bam={() => ctKy(`Mã ${chuMa(maL)} · tiêu hao ${k.nhanTruoc}`, { ma: maL.length === 1 ? maL[0] : undefined, q: maL.length > 1 ? maL.join(' ') : undefined, mvt: 'tieuHao' }, true)} />
      <TheSo nhan={`Hao hụt ${k.nhan}`} so={ptHH(duMa.th[1], duMa.hh[1])} mau={VIZ.mot} phu={`${sd.f(duMa.hh[1])} · kỳ trước ${ptHH(duMa.th[0], duMa.hh[0])}`}
        chuThich="Hao hụt ÷ (tiêu hao + hao hụt) trong kỳ" />
      {mot ? (
        <TheSo nhan="Đủ dùng (hiện tại)" so={duDung(mot[13])} mau={mot[12] ?? 'xam'}
          phu={mot[10] === null ? 'Không có tồn' : `Tồn ${chuSL(mot[10])} ${mot[11] ?? ''}${mot[15] === 1 ? ' (kho chung)' : ' (gán công trình)'}${d.ton ? ` · chốt ${ngayNgan(d.ton)}` : ''}`}
          bam={bamTon} chuThich={bamTon ? 'Bấm xem tồn của mã này ở trang Tồn kho' : undefined} />
      ) : <TheSo nhan="Số mã có xuất" so={so(duMa.tong)} mau="xam" phu={`trong ${soSanh}`} />}
    </>
  )) : !p ? choKy('Số của kỳ', 'c12') : (
    <>
      <TheSo nhan={`Tiêu hao ${k.nhan}`} so={sd.f(T)} mau={VIZ.mot} bam={() => ctKy(`${pv} · tiêu hao ${k.nhan}`, { nhom: qNhom, mvt: 'tieuHao' })}
        phu={`${ptDau(ptDoi(T0, T))} so ${k.nhanTruoc} (${sd.f(T0)})`} chuThich={`${p.soMa ? `${so(p.soMa)} mã có tiêu hao trong kỳ (mọi nhóm).` : ''}${kyChu}${kc}${khongGia}`} />
      <TheSo nhan="Quy đổi mỗi tháng" so={`~${sd.f(moiThang(T, k.tu, k.den))}`} mau={VIZ.mot}
        phu={`kỳ trước ~${sd.f(moiThang(T0, k.truocTu, k.truocDen))}/tháng`} chuThich="Tiêu hao ÷ số ngày của kỳ × 30,4 — so được với số dự báo mỗi tháng." />
      <TheSo nhan={`Hao hụt ${k.nhan}`} so={ptHH(T, H)} mau={VIZ.mot} bam={() => ctKy(`${pv} · hao hụt ${k.nhan}`, { nhom: qNhom, mvt: 'z14' })}
        phu={`${sd.f(H)} · ${k.nhanTruoc} ${ptHH(T0, H0)}`} chuThich={`% hao hụt = hao hụt (Z14) ÷ (tiêu hao + hao hụt) trong kỳ.${khongGia}${kc}`} />
      <TheSo nhan="Mức tăng chung của nhà máy" so={ptDau(chung)} mau={VIZ.mot} phu={soSanh}
        chuThich={`Tiêu hao mọi nhóm đang hiện ${k.nhan} (${sd.f(cC.b)}) so ${k.nhanTruoc} (${sd.f(cC.a)}). Nhà máy tăng / giảm theo sản lượng nên xu hướng từng nhóm / mã được so với mức này.${kyChu}`} />
    </>
  );

  // ----- 2. hình chính (+ dự báo đủ lịch sử) -----
  const du = useMemo(() => { const gd = gopNhom(d, nhom), z = dayDu(d, gd.th); return duBao(z.v, z.thang, d.thang[d.thang.length - 1], d.dau262); }, [d, nhom]);
  const nhom6 = useMemo(() => {
    const n = d.thang.length - 1, i0 = n - 12;
    return Object.entries(d.n).filter(([m]) => !nhom.length || nhom.includes(m))
      .map(([m, x]) => { const z = dayDu(d, x.th); return { m, t12: khuc(x.th, i0, n), b: duBao(z.v, z.thang, d.thang[n], d.dau262), ss: saiSoThuLai(z.v) }; })
      .sort((a, b) => b.t12 - a.t12).slice(0, 6);
  }, [d, nhom]);
  const kDu = `${thangNgan(du.thang[0])}–${thangNgan(du.thang[2])}`;
  const hinh = (v: number[], o: Array<[string, string]>, chia: number, buoc: PhanTichKyTH['buoc'], bam?: (i: number) => void) => {
    const fCot = soCot(sd.coGia, v), donVi = /\s(tỷ|triệu|dòng)$/.exec(fCot(Math.max(...v, 1)))?.[1] ?? '';
    const mb = matBangKy(v, chia);
    return (
      <CotDuBao nhan={o.map(x => nhanO(x, buoc))} v={v.map(x => Math.max(0, x))} f={x => fCot(x).replace(/\s(tỷ|triệu|dòng)$/, '')}
        donVi={sd.coGia ? donVi || 'tỷ' : 'dòng'} cao={330} nhat={chia} matBang={mb.duong} moTa={`Tiêu hao theo ${TEN_BUOC[buoc]}, ${soSanh}`}
        meoCot={i => `${chuO(o[i], buoc)}${i < chia ? ' (kỳ trước)' : ''}: ${sd.f(v[i])}`} bam={bam} />
    );
  };
  const chuGiaiHinh = (
    <ChuGiai muc={[[VIZ.bac3[0], k.nhanTruoc], [COT, k.nhan]]} them={(
      <span className="inline-flex items-center gap-1.5">
        <svg aria-hidden width="22" height="14" className="shrink-0"><line x1="1" x2="21" y1="7" y2="7" stroke="#334155" strokeWidth="1.75" strokeDasharray="5 3" /></svg>Mặt bằng mỗi {p ? TEN_BUOC[p.buoc] : 'ô'} của từng kỳ
      </span>
    )} />
  );
  const chinh = coMa ? (
    !duMa || !duMa.seri ? choKy('Tiêu hao theo thời gian', 'c12', taiMa) : (
      <KhungBieuDo rong="c12" tieuDe={tieuDeKy(duMa.th[1], duMa.th[0], k, fTien)} nguon={`Mã ${chuMa(maL)} · theo ${TEN_BUOC[duMa.buoc]}`}
        chuThich={`Cột nhạt = ${k.nhanTruoc}, cột đậm = ${k.nhan}; đường đứt = mặt bằng mỗi ${TEN_BUOC[duMa.buoc]} của từng kỳ.${kyChu}${khongGia}`.trim()} chuGiai={chuGiaiHinh}>
        {hinh(duMa.seri, duMa.o, duMa.chia, duMa.buoc, i => ctKy(`Mã ${chuMa(maL)} · ${chuO(duMa.o[i], duMa.buoc)}`, {
          ...locNgay(duMa.o[i][0], duMa.o[i][1]), ma: maL.length === 1 ? maL[0] : undefined, q: maL.length > 1 ? maL.join(' ') : undefined, mvt: 'tieuHao',
        }))}
      </KhungBieuDo>
    )
  ) : !p || !g ? choKy('Tiêu hao theo thời gian') : (() => {
    const mb = matBangKy(g.th, p.chia), b = TEN_BUOC[p.buoc];
    return (
      <KhungBieuDo rong="c6" nguon={`${soSanh} · theo ${b}${nhom.length ? ` · ${pv}` : ''}`}
        tieuDe={`Mặt bằng ~${sd.f(mb.a)} → ~${sd.f(mb.b)}/${b} (${k.nhanTruoc} → ${k.nhan}); ${kDu} dự kiến ~${sd.f(du.tb3)}/tháng`}
        chuThich={`Cột nhạt bên trái = ${k.nhanTruoc}, cột đậm bên phải = ${k.nhan}; đường đứt = mặt bằng mỗi ${b} của từng kỳ. Kỳ ≤ 31 ngày vẽ theo ngày, ≤ 62 ngày theo tuần (7 ngày tính từ đầu mỗi kỳ), dài hơn theo tháng — kỳ ngắn vẽ theo tháng chỉ còn 1–2 cột. Bấm cột xem từng nhóm của ô.${kyChu}${khongGia}`}
        chuGiai={chuGiaiHinh}>
        {hinh(g.th, p.o, p.chia, p.buoc, i => mo({ loai: 'oKy', i }))}
        <div className="mt-3 border-t border-slate-100 pt-2">
          <div className="mb-1 text-xs text-slate-500" {...meo(`Dự báo không theo kỳ: TB 3 tháng đủ gần nhất, dải ±${pt(DAI_DU_BAO * 100, 0)}`)}>
            Dự báo {kDu} (đủ lịch sử, không theo kỳ): <b className="text-slate-900">~{sd.f(du.tb3)}/tháng</b>, dải {sd.f(du.thap)}–{sd.f(du.cao)}
            {du.saiSo === null ? '' : `, sai số thử lại ~${pt(du.saiSo, 0)}`} · 6 nhóm lớn:
          </div>
          <ul className="grid grid-cols-1 gap-x-6 gap-y-1 text-[0.8125rem] sm:grid-cols-2">
            {nhom6.map(x => (
              <li key={x.m} className="flex items-baseline justify-between gap-2"
                {...meo(`${tenGon(d, x.m)}: ${sd.f(x.b.tb3)}/tháng, dải ${sd.f(x.b.thap)}–${sd.f(x.b.cao)}${x.ss === null ? '' : `, sai số thử lại ~${pt(x.ss, 0)}`}`)}>
                <span className="min-w-0 truncate text-slate-700">{tenGon(d, x.m)}</span>
                <span className="whitespace-nowrap tabular-nums"><b className="text-slate-900">{sd.f(x.b.tb3)}</b>{x.ss !== null && <span className="text-slate-500"> · ±{pt(x.ss, 0)}</span>}</span>
              </li>
            ))}
          </ul>
        </div>
      </KhungBieuDo>
    );
  })();

  // ----- 3. xu hướng nhóm / mã -----
  const xhNhom = useMemo(() => (p ? nhomXuHuongKy(p, d, chung, nhom) : []), [p, d, chung, nhom]);
  const phanKy = !coMa && (!p ? choKy('Nhóm tăng / giảm so mức chung') : (
    <KhungBieuDo rong="c6" tieuDe={tieuDeXuHuong(xhNhom, chung)} nguon={`${soSanh} · mức chung ${ptDau(chung)}`}
      chuThich={`Thanh = % tăng ${k.nhan} so ${k.nhanTruoc} của nhóm TRỪ mức tăng chung của nhà máy (${ptDau(chung)}), đơn vị điểm %. Sang phải: tăng nhanh hơn nhà máy; sang trái: chậm hơn hoặc giảm. So bằng ${sd.coGia ? 'tiền' : 'số dòng chứng từ'}. Chỉ nhóm từ 0,15% tiêu hao trong kỳ trở lên. Số bên phải: tiêu hao trong kỳ. Bấm nhóm lọc bảng mã bên dưới.`}
      chuGiai={<ChuGiai muc={[[VIZ.mot, 'Nhanh hơn mức chung'], [VIZ.loai[1], 'Chậm hơn / giảm']]} />}>
      {xhNhom.length ? (
        <>
          <ThanhPhanKy nhanTrai="chậm hơn" nhanPhai="nhanh hơn" chon={nhomXh} bam={m => { datNhomXh(c => (c === m ? null : m)); datTabXh(null); }}
            dong={(xemCaNhomXh || xhNhom.length <= 10 ? xhNhom : [...xhNhom.slice(0, 5), ...xhNhom.slice(-5)]).map(x => ({
              k: x.m, ten: x.ten, phu: `${ptDau(x.p)} · ${diemDau(x.chenh)}`, v: x.chenh ?? 0, phai: sd.f(x.t12),
              meo: `${x.m} ${x.ten}\n${k.nhanTruoc} ${sd.f(x.h1)} → ${k.nhan} ${sd.f(x.h2)} (${ptDau(x.p)})\nSo mức chung: ${diemDau(x.chenh)}`,
            }))} />
          {xhNhom.length > 10 && (
            <div className="mt-1.5 text-xs text-slate-500">
              {xemCaNhomXh ? '' : `5 nhóm nhanh nhất và 5 nhóm chậm nhất · ẩn ${so(xhNhom.length - 10)} nhóm ở giữa · `}
              <NutChu onClick={() => datXemCaNhomXh(v => !v)}>{xemCaNhomXh ? 'Thu gọn' : `Xem cả ${so(xhNhom.length)} nhóm`}</NutChu>
            </div>
          )}
        </>
      ) : 'Không có nhóm đủ lớn để so.'}
    </KhungBieuDo>
  ));

  const xhMa = useMemo(() => (p ? maXuHuong(p, chung, nhomXh ? [nhomXh] : nhom) : null), [p, chung, nhomXh, nhom]);
  const coTab = (t: LoaiXH) => !!xhMa && (t === 'nhanh' || t === 'cham' || xhMa[t].length > 0 || (t === 'moi' && xhMa.noi));
  const tabHien: LoaiXH = !xhMa ? 'nhanh' : tabXh && coTab(tabXh) ? tabXh : tabMacDinh(xhMa);
  const ctMa = (ma: string, ten: string, z14: boolean) => ctKy(`${ma} ${ten} · ${z14 ? 'hao hụt' : 'tiêu hao'} ${k.nhan}`, { ma, mvt: z14 ? 'z14' : 'tieuHao' });
  const bangXh = coMa ? null : !p || !xhMa ? choKy('Mã tăng / giảm khác mức chung', 'c12') : (() => {
    const nhomXet = nhomXh ?? (nhom.length === 1 ? nhom[0] : null);
    const thN = nhomXet ? p.n[nhomXet]?.th ?? [] : [];
    const hai = nhomXet && xhMa.noi ? { ten: tenGon(d, nhomXet), h1: khuc(thN, 0, p.chia), h2: khuc(thN, p.chia, thN.length) } : undefined;
    const dsTinh = xhMa.noi ? xhMa.xet : xhMa.du;
    const Tm = tong(dsTinh.map(m => m.t12)), mauSo = nhomXet ? tong(thN) : T + T0;
    const tenNh = nhomXh ? tenGon(d, nhomXh) : '';
    const fd = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${sd.f(Math.abs(v))}`;
    const khac = hai ? dongGop(xhMa, hai.h1, hai.h2).khac : 0;
    const nguong = sd.coGia ? `${so(xhMa.nguongXet)} triệu` : `${so(xhMa.nguongXet)} dòng`;
    const tabs: Array<[LoaiXH, string]> = [['nhanh', `Nhanh hơn (${so(xhMa.nhanh.length)})`], ['cham', `Chậm hơn / giảm (${so(xhMa.cham.length)})`]];
    if (xhMa.noi || xhMa.moi.length) tabs.push(['moi', `Mới xuất hiện (${so(xhMa.moi.length)})`]);
    if (xhMa.het.length) tabs.push(['het', `Ngừng xuất (${so(xhMa.het.length)})`]);
    const pvx = xhMa.noi ? `trong ${so(xhMa.xet.length)} mã lớn nhất của nhóm` : 'trong các mã được xét';
    const trong: Record<LoaiXH, string> = {
      nhanh: `Không có mã nào ${pvx} tăng nhanh hơn mức chung từ ${CHENH_DANG_KE} điểm.`,
      cham: `Không có mã nào ${pvx} chậm hơn mức chung từ ${CHENH_DANG_KE} điểm hoặc giảm.`,
      moi: `Không có mã nào ${pvx} chỉ xuất trong ${k.nhan}.`,
      het: `Không có mã nào ${pvx} ngừng xuất trong ${k.nhan}.`,
    };
    return (
      <BangVatTu<MaXH> key={`${tabHien}|${nhomXh ?? ''}|${khoaLoc}`} rong="c12" dong={xhMa[tabHien]} khoa={m => m.x[0]} trong={trong[tabHien]}
        tieuDe={`${chuKy(tieuDeMaXh(xhMa, chung, sd.f, hai), k)}${tenNh && !hai ? ` · ${tenNh}` : ''}`}
        nguon={xhMa.noi
          ? `${so(xhMa.xet.length)} mã lớn nhất của nhóm (từ ${nguong} 2 kỳ), giữ ${pt(mauSo > 0 ? (Tm / mauSo) * 100 : null, 0)} tiêu hao 2 kỳ của nhóm${hai && Math.abs(khac) >= 0.5 ? ` · mã nhỏ + mã đổi sát mức chung: ${fd(khac)}` : ''}`
          : `${so(xhMa.du.length)} mã đủ dữ liệu, giữ ${pt(mauSo > 0 ? (Tm / mauSo) * 100 : null, 0)} tiêu hao 2 kỳ · so số lượng ${soSanh}`}
        chuThich={`${xhMa.noi
          ? `Đang xem 1 nhóm: xét 30 mã lớn nhất của nhóm (tiêu hao 2 kỳ từ ${nguong}) cùng các mã đủ dữ liệu; số mã ở các tab chỉ tính trong các mã này.`
          : `Mã đủ dữ liệu = có xuất ở CẢ ${k.nhanTruoc} và ${k.nhan} (mỗi kỳ từ ${pt(TY_DOAN_MA_DU * 100, 0)} ngưỡng — mã gần như chỉ có ở 1 kỳ là mã theo công trình, không phải xu hướng), tiêu hao 2 kỳ từ ${nguong} (ngưỡng 12 tháng quy theo số ngày); bấm 1 nhóm ở thanh bên trên để xét cả mã chỉ có ở 1 kỳ.`} So SỐ LƯỢNG theo đơn vị của mã. "Nhanh hơn" = % đổi số lượng cao hơn mức chung từ ${CHENH_DANG_KE} điểm; "chậm hơn" = thấp hơn từ ${CHENH_DANG_KE} điểm (gồm mã giảm thật). "Mới xuất hiện" = không xuất ở ${k.nhanTruoc}, chỉ xuất ở ${k.nhan}; "ngừng xuất" = ngược lại. Cột "Đổi" = tiêu hao kỳ trừ kỳ trước. "Theo dự án" = hơn ${pt(TY_PHAN_DU_AN * 100, 0)} số lượng trong kỳ xuất vào 1 công trình. Bấm dòng xem chứng từ trong kỳ.`}
        dau={(
          <div className="flex flex-wrap items-center gap-2">
            <NutTab<LoaiXH> ds={tabs} chon={tabHien} onChon={datTabXh} />
            {nhomXh && <Chip chon onClick={() => { datNhomXh(null); datTabXh(null); }}>{tenNh} ✕</Chip>}
          </div>
        )}
        bam={m => ctMa(m.x[0], m.x[1], false)}
        cot={[
          {
            ten: 'Mã vật tư',
            f: m => (
              <div className="min-w-[170px] max-w-[260px] whitespace-normal [overflow-wrap:anywhere]">
                <NutChu onClick={coView(1) ? () => di(1, { ma: m.x[0] }, false) : null}>{m.x[0]}</NutChu>
                <div className="text-[0.8125rem] leading-snug text-slate-700">{m.x[1]}</div>
              </div>
            ),
          },
          { ten: 'Nhóm', f: m => tenGon(d, m.x[2]) },
          { ten: 'ĐVT', f: m => m.x[3] },
          { ten: `SL ${k.nhanTruoc}`, so: true, f: m => chuSL(m.x[8]) },
          { ten: `SL ${k.nhan}`, so: true, f: m => chuSL(m.x[9]) },
          { ten: '% đổi SL', so: true, lop: 'whitespace-nowrap', f: m => <b>{m.loai === 'moi' ? 'mới' : ptDau(m.pSl)}</b> },
          { ten: 'So mức chung', so: true, lop: 'whitespace-nowrap', f: m => diemDau(m.chenh) },
          { ten: `Đổi ${sd.dv}`, so: true, lop: 'whitespace-nowrap', f: m => { const v = m.d2 - m.d1; return `${v > 0 ? '+' : v < 0 ? '−' : ''}${so(Math.abs(v))}`; } },
          { ten: `Trong kỳ ${sd.dv}`, so: true, f: m => so(m.d2) },
          { ten: 'Theo dự án', lop: 'whitespace-nowrap', f: m => (m.duAn ? <span className="font-semibold text-slate-800">{m.x[12]} · {pt((m.x[11] ?? 0) * 100, 0)}</span> : '') },
        ]} />
    );
  })();

  // ----- 4. hao hụt -----
  // Nhóm đủ lớn: có giá = 1 tỷ / 12 tháng quy theo số ngày của kỳ (sàn 1/30); không giá = 1% số dòng tiêu hao trong kỳ
  const nguongHhN = sd.coGia ? Math.max(1000 / 30, (1000 * soNgay(k.tu, k.den)) / 365) : T * 0.01;
  const hhNhom = useMemo(() => (p ? nhomHaoHutKy(p, d, nguongHhN, nhom) : []), [p, d, nguongHhN, nhom]);
  const hhHien = hhNhom.filter(x => (x.p ?? 0) >= MOC_HH_CON_LAI), hhCon = hhNhom.filter(x => (x.p ?? 0) < MOC_HH_CON_LAI);
  const giamManh = hhNhom.filter(x => x.giamManh);
  const dongHhN: DongNgang[] = hhHien.map(x => ({
    k: x.m, ten: x.ten, phu: `${k.nhanTruoc}: ${pt(x.p1)} → ${k.nhan}: ${pt(x.p2)}`, v: x.p ?? 0, phai: `${pt(x.p)} · ${sd.f(x.hh)}`,
    meo: `${x.m} ${x.ten}\nTiêu hao ${k.nhan} ${sd.f(x.t12)}, hao hụt ${sd.f(x.hh)}`,
  }));
  if (hhCon.length) {
    const t = tong(hhCon.map(x => x.t12)), h = tong(hhCon.map(x => x.hh)), q = t + h > 0 ? (h / (t + h)) * 100 : 0;
    dongHhN.push({ k: '_con', ten: `Còn lại (${so(hhCon.length)} nhóm, mỗi nhóm dưới ${pt(MOC_HH_CON_LAI)})`, v: q, phai: `${pt(q)} · ${sd.f(h)}`, mau: VIZ.khac, tat: true }); // 02/12/2026: dòng gộp không bấm được
  }
  const haoHutN = !coMa && (!p ? choKy('Hao hụt theo nhóm') : (
    <KhungBieuDo rong="c6" tieuDe={chuKy(tieuDeHaoHutNhom(hhNhom, sd.coGia ? 'tiền hao hụt' : 'dòng hao hụt'), k)} nguon={`${k.nhan} · nhóm đủ lớn trong kỳ`}
      chuThich={`% hao hụt = hao hụt (Z14) ÷ (tiêu hao + hao hụt) trong ${k.nhan}; dòng dưới tên là % của ${k.nhanTruoc} → ${k.nhan}. Nhóm nhỏ (dưới ~1% tiêu hao của kỳ${sd.coGia ? ', hoặc 1 tỷ quy theo độ dài kỳ' : ''}) không vẽ. Bấm nhóm lọc danh sách mã bên cạnh.${khongGia}`}
      chuGiai={giamManh.length ? (
        <p className="mb-1 text-[0.8125rem] font-semibold" style={{ color: DO }}>
          {giamManh.map(x => `${x.ten}: ${pt(x.p1)} → ${pt(x.p2)}`).join(' · ')} — hỏi kế toán kho: đổi cách ghi Z14 hay hao ít đi thật?
        </p>
      ) : undefined}>
      {dongHhN.length ? <ThanhNgang dong={dongHhN} chon={nhomHh} rongPhai={120} bam={m => { if (m !== '_con') datNhomHh(c => (c === m ? null : m)); }} /> : 'Không có nhóm đủ lớn.'}
    </KhungBieuDo>
  ));
  const hhMa = useMemo(() => (p ? maHaoHut(p, nhomHh ? [nhomHh] : nhom) : null), [p, nhomHh, nhom]);
  const haoHutMa = coMa ? null : !p || !hhMa ? choKy('Mã hao hụt cao') : (() => {
    const top = hhMa.thuong.slice(0, SO_MA_HH), tren20 = hhMa.thuong.filter(x => (ptHhMa(x) ?? 0) > 20).length;
    const tenNh = nhomHh ? tenGon(d, nhomHh) : '';
    const b = TEN_BUOC[p.buoc];
    return (
      <KhungBieuDo rong="c6" nguon={`${so(hhMa.thuong.length + hhMa.co.length)} mã đủ lớn để xét · ${k.nhan}${tenNh ? ` · ${tenNh}` : ''}`}
        tieuDe={top.length ? `${so(tren20)} mã hao hụt trên 20%; cao nhất ${top[0][1] || top[0][0]} ${pt(ptHhMa(top[0]))}` : 'Không có mã hao hụt đủ lớn để xét'}
        chuThich={`Mã có tiêu hao + hao hụt trong kỳ từ ${sd.coGia ? `${so(p.nguongHh)} triệu` : `${so(p.nguongHh)} dòng`} (ngưỡng 12 tháng quy theo số ngày) và có Z14 ở ít nhất ${so(p.zCan)} ${b} của kỳ. Mã hao hụt trên ${PT_HH_NGHI}% (hoặc chỉ có Z14) để riêng cuối: nhiều khả năng Z14 bị dùng như xuất chính — không xếp hạng. Bấm mã xem chứng từ hao hụt trong kỳ.${khongGia}`}
        chuGiai={nhomHh ? <div className="mb-1"><Chip chon onClick={() => datNhomHh(null)}>{tenNh} ✕</Chip></div> : undefined}>
        {top.length ? (
          <ThanhNgang rongPhai={120} bam={m => { const x = top.find(y => y[0] === m); if (x) ctMa(x[0], x[1], true); }}
            dong={top.map(x => ({
              k: x[0], ten: x[1] || x[0], phu: `${x[0]} · ${tenGon(d, x[2])} · Z14 ${so(x[10])} ${b}`, v: ptHhMa(x) ?? 0, phai: `${pt(ptHhMa(x))} · ${sd.f(x[5])}`,
              meo: `${x[0]} ${x[1]}\nTiêu hao ${k.nhan} ${sd.f(thHh(x))}, hao hụt ${sd.f(x[5])}\nHao hụt ${k.nhanTruoc}: ${sd.f(x[6])}`,
            }))} />
        ) : 'Không có mã.'}
        {hhMa.co.length > 0 && (
          <div className="mt-3 border-t border-slate-200 pt-2">
            <div className="mb-1 text-[0.8125rem] font-bold text-slate-800">Cần xem cách hạch toán ({so(hhMa.co.length)} mã, hao hụt trên {PT_HH_NGHI}%)</div>
            <ul className="text-[0.8125rem]">
              {hhMa.co.map(x => (
                <li key={x[0]} className="flex items-baseline justify-between gap-2 py-0.5">
                  <NutChu onClick={() => ctMa(x[0], x[1], true)}>{x[1] || x[0]}</NutChu>
                  <span className="shrink-0 tabular-nums text-slate-600">{thHh(x) > 0 ? pt(ptHhMa(x)) : 'chỉ có Z14'} · {sd.f(x[5])}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </KhungBieuDo>
    );
  })();

  // ----- 5. loại sản phẩm: tab "Mọi nhóm" / "Nhóm đang lọc" của khối "Vật tư dùng cho sản phẩm nào" (01/12/2026 gộp, v3/TheoSanPham) -----
  const lspL = useMemo(() => (duLsp ? lspTheoNhom(duLsp.lsp, nhom, true) : []), [duLsp, nhom]);
  // Lọc theo mã: vẫn hiện khối (6 tab theo-sp như trước 01/12 — trước đó khối này hiện cả khi lọc mã), chỉ tab "Mọi nhóm" không áp dụng
  // vì /v3/ky-lsp không chạy khi lọc mã
  const moiNhom: MoiNhomSp = (() => {
    const tg = (m: string) => tenGon(d, m);
    const ds = duLsp ? xepLoai(lspL) : [], Tl = tong(ds.map(x => x.th));
    const kk = loaiChon && ds.some(x => x.k === loaiChon) ? loaiChon : ds[0]?.k ?? null, x = ds.find(y => y.k === kk);
    const dongL: DongNgang[] = ds.map(y => {
      const nd = nhomDau(y);
      return {
        k: y.k, ten: tenLoai(y.k), phu: y.k === '-' ? 'lệnh chưa ghép HEX / sản phẩm' : nd && y.nhom.length > 1 ? `nhiều nhất: ${tg(nd[0])} ${pt(nd[1], 0)}` : '', v: y.th,
        phai: `${sd.f(y.th)} · ${pt(Tl > 0 ? (y.th / Tl) * 100 : null, 0)}`, mau: y.k === '-' ? VIZ.khac : undefined,
      };
    });
    const noiDung = coMa ? 'Đang lọc theo mã: tab này chỉ tính theo nhóm nên không áp dụng. Chọn 1 trong 6 nhóm (Đá … Vải - Da - Mouss) để xem số lượng theo ĐVT, khối BUILT / FITOUT / LOOSE — số của cả nhóm, không lọc theo mã.'
      : !duLsp ? (taiLsp.loi ? <LoiTai chu={taiLsp.loi} onThuLai={taiLsp.taiLai} /> : taiLsp.du?.chuaCo ? 'Chưa có dữ liệu.' : <DangTai />) : ds.length ? (
      <div className="grid grid-cols-1 gap-x-6 gap-y-3 lg:grid-cols-2">
        <ThanhNgang dong={dongL} chon={kk} bam={datLoaiChon} rongPhai={112} />
        {x && (
          <div className="min-w-0">
            <h3 className="text-[0.9375rem] font-bold text-slate-900">{tenLoai(x.k)}: {sd.f(x.th)}</h3>
            <p className="mb-1 text-xs text-slate-500">
              Hao hụt {ptHH(x.th, x.hh)} · {soSanh} {ptDau(ptDoi(x.th1, x.th2))}{x.k === '-' ? ' (tăng do lệnh mới chưa ghép)' : ''}
            </p>
            {x.nhom.length > 1 && <ThanhNgang rongPhai={96} dong={x.nhom.filter(n => n[1] > 0).map(([m, th]) => ({ k: m, ten: tg(m), v: th, phai: `${pt(x.th > 0 ? (th / x.th) * 100 : null, 0)} · ${sd.f(th)}` }))} />}
            <h4 className="mb-1 mt-3 text-[0.8125rem] font-bold text-slate-800">Mã dùng nhiều nhất trong kỳ</h4>
            <table className="w-full text-[0.8125rem]">
              <tbody className="divide-y divide-slate-100">
                {x.ma.map(m => (
                  <tr key={m[0]}>
                    <td className="py-1 pr-2 [overflow-wrap:anywhere]"><span className="font-semibold text-slate-800">{m[1] || m[0]}</span> <span className="text-xs text-slate-500">{tg(m[2])}</span></td>
                    <td className="whitespace-nowrap py-1 pr-2 text-right tabular-nums text-slate-600">{chuSL(m[5])} {m[3]}</td>
                    <td className="whitespace-nowrap py-1 text-right font-semibold tabular-nums">{sd.f(m[4])} · {pt(x.th > 0 ? (m[4] / x.th) * 100 : null, 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    ) : `Không có tiêu hao trong ${k.nhan}.`;
    return {
      tieuDe: duLsp ? chuKy(tieuDeLoai(ds, tg), k) : 'Vật tư dùng cho sản phẩm nào', noiDung, thoiGian: `${k.nhan} · so: ${k.nhanTruoc}`, soDo: sd.coGia ? 'tiền' : 'số dòng',
      nguon: `${k.nhan} · ${nhom.length ? pv : 'mọi nhóm đang hiện'} · ${sd.coGia ? 'tiền tiêu hao (261 − 262), không gồm hao hụt' : 'số dòng tiêu hao (261 + 262), không gồm hao hụt'}`,
      chuThich: `Loại sản phẩm lấy theo HEX của lệnh sản xuất. "Chưa xác định" = lệnh chưa ghép HEX (lệnh mới thường ghép trễ), không xếp hạng cùng loại khác. Bấm loại xem nhóm và mã dẫn đầu trong kỳ; chọn 1 trong 6 nhóm (Đá … Vải - Da - Mouss) xem số lượng theo ĐVT, khối BUILT / FITOUT / LOOSE và xuất Excel.${khongGia}`,
    };
  })();

  // ----- 6. bảng Nhóm / Công trình / Mã -----
  const tho = tab === 'ma' ? dongMaKy(duMa?.dong ?? []) : xepDongKy(tab === 'nhom' ? (p ? dongNhomKy(p, nhom) : []) : dongCtKy(duCt?.ct ?? [], nhom));
  const du6 = tab === 'ct' ? [...tho.filter(r => r.k === '-'), ...tho.filter(r => r.k !== '-')] : tho;
  // Ngưỡng gộp 'Khác': 100 triệu / 12 tháng như trang không kỳ, quy theo SỐ NGÀY của kỳ (không theo số ô — ô ngày làm ngưỡng phình)
  const all: DongKy[] = tab === 'nhom' ? gopDongNhoKy(du6, sd.coGia ? Math.max(20, (100 * soNgay(k.tu, k.den)) / 365) : 20) : du6;
  const laKhac = (r: DongKy) => r.khac !== undefined;
  const ty = sd.coGia && tab === 'nhom', dvB = !sd.coGia ? '' : ty ? ' (tỷ)' : ' (triệu)';
  const oB = (v: number | null | undefined, le = 0) => (ty ? so((v ?? 0) / 1000, Math.abs(v ?? 0) < 999.5 ? 2 : 1) : sd.o(v, le));
  const fB = (v: number) => (!sd.coGia || ty ? sd.f(v) : `${so(v)} triệu`);
  const mx = all.reduce((m, r) => Math.max(m, r.k === '-' || laKhac(r) ? 0 : r.t), 0);
  const Tb = tab === 'ma' ? duMa?.th[1] ?? 0 : tong(all.map(r => r.t)), T0b = tab === 'ma' ? duMa?.th[0] ?? 0 : tong(all.map(r => r.t0));
  const Hb = tab === 'ma' ? duMa?.hh[1] ?? 0 : tong(all.map(r => r.hh));
  const tenDong = (r: DongKy): ReactNode => laKhac(r) ? <span className="text-slate-600">Khác ({so(r.khac)} nhóm nhỏ)</span>
    : tab === 'nhom' ? tenNhomDu(d, r.k) : tab === 'ct' ? (r.k === '-' ? <b className="text-[#D64545]">Chưa ghép công trình</b> : r.k)
      : <><NutChu onClick={coView(1) ? () => di(1, { ma: r.k }, false) : null}>{r.k}</NutChu> {r.x?.[1]}</>;
  const locR = (r: DongKy | null): ThamSo => (!r ? { nhom: qNhom } : tab === 'nhom' ? { nhom: r.k } : tab === 'ma' ? { ma: r.k } : { ct: r.k, nhom: qNhom });
  /** Ô số => chứng từ đúng đoạn (truoc: kỳ trước); r = null: dòng TỔNG; dòng "Khác" chỉ là chữ */
  const oCt = (r: DongKy | null, v: number, z14: boolean, truoc = false, le = 0) => {
    if (r && laKhac(r)) return oB(v, le);
    const tenR = !r ? pv : tab === 'nhom' ? tenNhomDu(d, r.k) : tab === 'ct' && r.k === '-' ? 'Chưa ghép công trình' : tab === 'ma' ? `${r.k} · ${r.x?.[1] ?? ''}` : r.k;
    return <OSo v={v} chu={oB(v, le)} onClick={() => ctKy(`${tenR} · ${z14 ? 'hao hụt' : 'tiêu hao'} ${truoc ? k.nhanTruoc : k.nhan}`, { ...locR(r), mvt: z14 ? 'z14' : 'tieuHao' }, truoc)} />;
  };
  const cot: CotVt<DongKy>[] = [{ ten: { nhom: 'Nhóm', ct: 'Công trình', ma: 'Mã' }[tab], f: tenDong }];
  if (tab === 'nhom' && p) cot.push({ ten: `Theo ${TEN_BUOC[p.buoc]} trong kỳ`, f: r => <Tia ds={r.s} mau={COT} /> });
  cot.push(
    { ten: `${k.nhan}${dvB}`, so: true, f: r => <>{oCt(r, r.t, false)}{!(tab === 'ct' && r.k === '-') && !laKhac(r) && <ThanhO v={r.t} max={mx} mau={COT} />}</>, tong: oCt(null, Tb, false) },
    { ten: `${k.nhanTruoc}${dvB}`, so: true, f: r => oCt(r, r.t0, false, true), tong: oCt(null, T0b, false, true) },
    { ten: '% đổi', so: true, lop: 'whitespace-nowrap', f: r => ptDau(ptDoi(r.t0, r.t)), tong: ptDau(ptDoi(T0b, Tb)) },
    { ten: `Hao hụt${dvB}`, so: true, f: r => oCt(r, r.hh, true, false, r.hh && Math.abs(r.hh) < 10 ? 1 : 0), tong: oCt(null, Hb, true) },
    { ten: '% hao hụt', so: true, tong: ptHH(Tb, Hb), f: r => <OHaoHut t={r.t} h={r.hh} /> },
  );
  if (tab !== 'ma') cot.push({ ten: 'Số mã', so: true, f: r => so(r.so), tong: tab === 'nhom' && p ? so(tong(Object.entries(p.n).filter(([m]) => !nhom.length || nhom.includes(m)).map(([, x]) => x.so))) : '' });
  if (tab === 'ma') {
    cot.push(
      { ten: 'Đơn vị', f: r => r.x?.[3] }, { ten: `SL ${k.nhan}`, so: true, f: r => chuSL(r.x?.[9]) },
      {
        ten: 'Tồn (hiện tại)', so: true,
        f: ({ k: m, x }) => !x || x[10] === null ? '—' : <NutChu onClick={coView(4) ? () => di(4, { ma: m }, false) : null}>{chuSL(x[10])} {x[11] ?? ''}{x[15] === 1 ? '' : ' (gán CT)'}</NutChu>,
      },
      { ten: 'Đủ dùng', so: true, lop: 'whitespace-nowrap', f: r => duDung(r.x?.[13]) }, { ten: 'Bậc', f: r => <NhanBac bac={r.x?.[12]} /> },
      {
        ten: 'Đang về', so: true,
        f: ({ k: m, x }) => x?.[14] ? <NutChu onClick={coView(2) ? () => di(2, { ma: m }, false) : null}>{so(x[14][0])} dòng{x[14][1] === null ? '' : ` · ${so(x[14][1])} triệu`}</NutChu> : '',
      },
    );
  }
  const dauB = all.find(r => (tab !== 'ct' || r.k !== '-') && !laKhac(r)), nhieu = all.length > 1 ? ' nhiều nhất' : '';
  const choBang = (tab === 'ma' && !duMa) || (tab === 'ct' && !duCt) || (tab === 'nhom' && !p);
  const loiBang = tab === 'ma' ? taiMa.loi : tab === 'ct' ? taiCt.loi : taiKy.loi;
  const tdB = choBang ? ({ nhom: 'Nhóm', ma: 'Mã vật tư', ct: 'Công trình' }[tab]) : !dauB || Tb <= 0 ? `Không có tiêu hao trong ${k.nhan} theo bộ lọc`
    : `${tab === 'ma' ? `Mã ${dauB.k}` : tab === 'nhom' ? tenNhomDu(d, dauB.k) : dauB.k} dùng${nhieu}: ${fB(dauB.t)} trong ${k.nhan} (${pt(Tb > 0 ? (dauB.t / Tb) * 100 : null, 0)})`;
  const bamB = (r: DongKy) => {
    if (laKhac(r)) return;
    if (tab === 'nhom') dat({ nhom: r.k, tab: 'ma', ma: null });
    else if (tab === 'ma') ctKy(`${r.k} · ${r.x?.[1] ?? ''} · tiêu hao ${k.nhan}`, { ma: r.k, mvt: 'tieuHao' });
    else ctKy(`${r.k === '-' ? 'Chưa ghép công trình' : `Công trình ${r.k}`} · ${k.nhan}`, { ct: r.k, nhom: qNhom, mvt: 'tieuHao' });
  };
  const thieuDong = tab === 'ma' && duMa && duMa.tong > duMa.dong.length;
  const dv = sd.coGia ? ' (triệu)' : ' (dòng)';
  const cotX: CotExcel<DongKy>[] = [
    ...(tab === 'nhom' ? [{ ten: 'Nhóm SAP', f: (r: DongKy) => r.k }, { ten: 'Tên nhóm', f: (r: DongKy) => d.n[r.k]?.ten }]
      : tab === 'ma' ? [{ ten: 'Mã VT (SAP)', f: (r: DongKy) => r.k }, { ten: 'Tên vật tư', f: (r: DongKy) => r.x?.[1] }, { ten: 'Nhóm SAP', f: (r: DongKy) => r.n }]
        : [{ ten: 'Công trình', f: (r: DongKy) => (r.k === '-' ? 'Chưa ghép' : r.k) }]),
    { ten: `${k.nhan}${dv}`, f: r => r.t }, { ten: `${k.nhanTruoc}${dv}`, f: r => r.t0 },
    { ten: '% đổi', f: r => { const q = ptDoi(r.t0, r.t); return q === null ? null : Math.round(q * 10) / 10; } },
    { ten: `Hao hụt ${k.nhan}${dv}`, f: r => r.hh },
    ...(tab === 'ma' ? [{ ten: 'ĐVT', f: (r: DongKy) => r.x?.[3] }, { ten: `SL ${k.nhan}`, f: (r: DongKy) => r.x?.[9] }, { ten: `SL ${k.nhanTruoc}`, f: (r: DongKy) => r.x?.[8] },
      { ten: 'Tồn (hiện tại)', f: (r: DongKy) => r.x?.[10] }, { ten: 'Đủ dùng (tháng)', f: (r: DongKy) => r.x?.[13] }] : [{ ten: 'Số mã', f: (r: DongKy) => r.so }]),
  ];
  const xuat = async () => {
    await xuatExcel(`tieu-hao_${tab}_${k.kt.replace(/[^\w-]+/g, '_')}_${d.homNay}.xlsx`, cotX, all.filter(r => !laKhac(r)), 'Tiêu hao');
    return thieuDong && duMa ? `File chỉ có ${so(duMa.dong.length)} / ${so(duMa.tong)} mã đang tải` : '';
  };
  const timCt = (q: string) => { if (q) ctKy(`Chứng từ ${q} · ${k.nhan}${nhom.length ? ` · ${pv}` : ''}`, { q, nhom: qNhom }); };
  const dauTab = (
    <div className="flex flex-wrap items-center gap-2">
      <NutTab<Tab> ds={TAB.map(([t, c]): [Tab, string] => [t, c])} chon={tab} onChon={t => dat({ tab: t })} />
      <OTim nhac={`Tìm chứng từ ${k.nhan}: HEX, lệnh, mã, tên`} onTim={timCt} />
      <NutExcel onXuat={xuat} tat={choBang || !all.length} />
    </div>
  );
  const bang = choBang ? (
    <KhungBieuDo rong="c12" tieuDe={tdB} chuGiai={dauTab}>
      {loiBang ? <LoiTai chu={loiBang} onThuLai={tab === 'ma' ? taiMa.taiLai : tab === 'ct' ? taiCt.taiLai : taiKy.taiLai} /> : <DangTai />}
    </KhungBieuDo>
  ) : (
    <BangVatTu<DongKy> key={`${tab}|${khoaLoc}`} tieuDe={tdB} dau={dauTab} cot={cot} dong={all} khoa={r => r.k} bam={bamB} coBam={r => !laKhac(r)} tong={tab !== 'ma'} dot={300}
      nguon={`${soSanh}${dvB ? ` · số tiền ${dvB.slice(2, -1)} đồng` : ' · số dòng chứng từ'}${coMa && tab === 'ma' ? ` · mã ${chuMa(maL)}` : nhom.length ? ` · ${pv}` : ''}${thieuDong && duMa ? ` · hiện ${so(all.length)}/${so(duMa.tong)} mã` : ''}`}
      chuThich={`Số trong ${k.nhan} và ${k.nhanTruoc}; % hao hụt = hao hụt ÷ (tiêu hao + hao hụt) trong kỳ. Bấm số xem chứng từ đúng đoạn ngày.${tab === 'ma' ? ' Tồn / đủ dùng / đang về là số HIỆN TẠI, không theo kỳ.' : tab === 'ct' ? ' Dòng "Chưa ghép công trình" ghim đầu.' : ''}${kyChu}`}
      cuoi={thieuDong && duMa ? <Chip onClick={() => datHetLoc(khoaLoc)}>Xem đủ {so(duMa.tong)} mã</Chip> : undefined} />
  );

  // ----- 7. sức khoẻ dữ liệu -----
  // 02/12/2026: mục chỉ có lời giải thích → meo (rê chuột), không mở cửa sổ chỉ chứa chữ
  const sk: Array<{ ten: string; bam?: () => void; meo?: string }> = [];
  if (g && p) {
    const cg = khuc(g.cg, p.chia, g.cg.length), xuatK = T + H;
    if (cg > 0 && xuatK > 0) {
      sk.push({ ten: `Chưa ghép công trình trong ${k.nhan}: ${sd.f(cg)} (${pt((cg / xuatK) * 100, 1)} xuất)`, bam: () => ctKy(`Chứng từ chưa ghép công trình · ${k.nhan}`, { nhom: qNhom, chuaGhep: 1 }) });
    }
  }
  const chuaPl = lspL.find(x => x.k === '-'), tPl = tong(lspL.map(x => x.th));
  if (chuaPl && tPl > 0) {
    sk.push({
      ten: `Chưa xác định loại sản phẩm: ${pt((chuaPl.th / tPl) * 100, 1)} tiêu hao ${k.nhan}`,
      meo: `${sd.f(chuaPl.th)} tiêu hao trong ${k.nhan} thuộc lệnh chưa ghép HEX nên không biết loại sản phẩm (${k.nhanTruoc}: ${sd.f(chuaPl.th1)}) — lệnh mới thường ghép trễ. Xem mã dẫn đầu: bấm "Chưa xác định" ở khối "Vật tư dùng cho sản phẩm nào".`,
    });
  }
  // Kỳ so (truocTu ≤ tu) có phần trước tháng đầu của bảng: phần đó không có dữ liệu nên % đổi không so được
  // (01/12/2026: bảng nạp lại từ T1/25, có 262 ngay từ tháng đầu — câu "262 chỉ có từ…" cũ đã bỏ)
  // Mốc = tháng đầu THẬT của bảng (d.dauBang); d.thang chỉ là cửa sổ ≤ 24 tháng, trôi từ 02/2027. Bản lưu cũ thiếu dauBang:
  // chỉ tin d.thang[0] khi cửa sổ chưa đầy 24 tháng (khi đó cửa sổ đã bị cắt ở tháng đầu bảng)
  const dauBang = d.dauBang ?? (d.thang.length < 24 ? d.thang[0] : null);
  if (dauBang && k.truocTu < `${dauBang}-01`) {
    const t0 = thangNgan(dauBang);
    sk.push({
      ten: `Kỳ so có phần trước ${t0}: chưa có dữ liệu — % đổi không so được`,
      meo: `Bảng xuất tiêu hao bắt đầu từ ${t0}. ${k.nhanTruoc} (từ ${ngayNgan(k.truocTu)}) có phần nằm trước mốc này nên số của kỳ so thiếu, % đổi ${k.nhan} so ${k.nhanTruoc} không dùng được.`,
    });
  }
  const b6c = b6KhoChung(d.b6, nhom, maL);
  if (d.ton && b6c.length) sk.push({ ten: `${so(b6c.length)} mã kho chung đủ dùng dưới 1 tháng (hiện tại) — bấm xem danh sách mã`, bam: () => mo({ loai: 'b6', kieu: 'khong', ds: b6c }) });

  const xuatTH = cs.map((c, i) => (c.loai === 'oKy'
    ? (p ? <CuaOKy key={i} p={p} d={d} sd={sd} i={c.i} nhom={nhom} mo={mo} dong={dong} /> : null)
    : <CuaSoTieuHao key={i} c={c} d={d} sd={sd} nhom={nhom} l={l} mo={x => mo(x)} dong={dong} dat={dat} />));
  return (
    <>
      {the}
      {chinh}
      {phanKy}
      {giaCong}
      {bangXh}
      {haoHutN}
      {haoHutMa}
      <TheoSanPham l={l} ky={k} nhomTrang={nhom} moiNhom={moiNhom} />
      {bang}
      <SucKhoe ds={sk} />
      {xuatTH}
    </>
  );
};
