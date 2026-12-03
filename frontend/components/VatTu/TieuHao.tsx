import React, { useMemo, useState, type ReactNode } from 'react';
import type { ChuaCoTH, DanhSachCtTH, DanhSachMaTH, PhanTichTH, TongQuanTH } from '../../services/vtTieuHaoApi';
import { duDung, lucNgan, mucTuoi, ngayNgan, pt, so, thangNgan } from '../../utils/vatTuFormat';
import {
  BangVatTu, CHAM_O, NutChu, Chip, ChuGiai, CotDonGian, DangTai, GiaiNetDut, goiVatTu, KhungBieuDo, KhungVatTu, LoiTai,
  MAU, meo, NhanBac, NutTab, SucKhoe, tachLoc, ThanhO, TheSo, Tia, urlVatTu, useLocVatTu, useTaiVatTu, VIZ, xuatExcel, type BoLocVatTu, type CotVt, type Tai,
} from './chung';
import { NutExcel, OTim } from './v3/ChungTu';
import { CuaSoTieuHao, OHaoHut, OSo, type CuaSoTH } from './v3/CuaSoTieuHao';
import { NutXuatTieuHao } from './v3/CuaSoXuat';
import { CotDuBao, ThanhNgang, ThanhPhanKy, type DongNgang } from './v3/HinhTH';
import { TheoSanPham, type MoiNhomSp } from './v3/TheoSanPham';
import { NoiDungKy } from './v3/NoiDungKy';
import { docKyLoc } from './chung/kyLoc';
import { KhoiThGc } from './giaCong/KhoiKhoGc';
import { coGc } from './giaCong/xuLy';
import {
  b6KhoChung, capVeXuat, chuaGhepHai, chuMa, chuSL, cotExcelBang, dauCoGhep, dongKhoa, dongMa, dongNhom, duong, gopCgm, gopDongNho, gopNhom,
  doanSauToi, khoangThang, khuc, locDong, nhanKhoang, ptHH, soCot, soDo, tachMa, tenNhomTH, tieuDeChinh, tong, veQuaIt, xepDong, type DongKhac, type Mvt, type SoDo,
} from './v3/xuLy';
import {
  CHENH_DANG_KE, DAI_DU_BAO, MOC_HH_CON_LAI, PT_HH_NGHI, SO_LAN_THU, SO_THANG_CO_XUAT, SO_THANG_Z14, TY_PHAN_DU_AN, cua12, dayDu, diemDau, duBao,
  dongGop, maHaoHut, maXuHuong, matBang, mucTang, nhomDau, nhomHaoHut, nhomXuHuong, ptDau, ptHhMa, saiSoThuLai, tabMacDinh, tenGon, tenLoai,
  lspTheoNhom, tieuDeHaoHutNhom, tieuDeLoai, tieuDeMaXh, tieuDeXuHuong, xepLoai, type LoaiXH, type MaXH,
} from './v3/phanTich';

// ============================================================================
// VIEW 3 — Tiêu hao (/vat-tu/tieu-hao). Thiết kế lại 30/11/2026 quanh 4 câu hỏi người dùng (đã chốt):
//   1 thẻ số (12 tháng đủ, tháng này, % hao hụt, mức tăng chung) · 2 xu hướng so MỨC TĂNG CHUNG: cột tổng 1 màu + mặt bằng 2 nửa,
//   thanh phân kỳ theo nhóm, bảng mã đủ dữ liệu · 3 hao hụt: nhóm (2 nửa năm) + mã (cờ hạch toán > 50% để riêng) ·
//   4 "Vật tư dùng cho sản phẩm nào" (01/12/2026 gộp 2 khối cũ, v3/TheoSanPham): tab "Mọi nhóm" / "Nhóm đang lọc" = loại SP theo tiền
//   12 tháng (bấm loại => nhóm dẫn đầu + mã, từ v3/phan-tich) · 6 tab Đá / Ván / Gỗ / Kim loại / Phụ kiện / Vải - Da - Mouss = số xuất
//   thật 2025+ theo loại SP + BUILT / FITOUT / LOOSE (/api/vat-tu/v3/theo-sp); lọc đúng 1 nhóm SAP của 6 nhóm thì tự mở tab đó · 5 dự báo TB 3 tháng đủ, dải ±25%, sai số thử lại · bảng Nhóm / Công trình / Mã ·
//   sức khoẻ dữ liệu (chưa ghép công trình, chưa phân loại SP, mã kho chung sắp hết chuyển về đây).
// Nút "Xuất Excel" ở góc phải thanh lọc (01/12/2026, KhungVatTu nutPhai): hộp chọn nhóm / thời gian / nội dung — v3/CuaSoXuat, /api/vat-tu/v3/xuat/*.
// Khối 2b–5 cần /api/vat-tu/v3/phan-tich (12 tháng đủ, loại SP đọc bảng gốc). Khoá lọc: nhom (nhiều), ma (nhiều), tab (nhom|ct|ma).
// Không có quyền giá: số đo là SỐ DÒNG chứng từ — máy chủ không trả tiền.
// Bộ lọc kỳ (01/12/2026, ô "Thời gian" của KhungVatTu, khoá kt): chọn kỳ => v3/NoiDungKy (mọi số trong kỳ, so kỳ liền trước cùng độ dài,
// dự báo vẫn đủ lịch sử); không chọn => NoiDung dưới đây giữ nguyên cách tính / API cũ.
// ============================================================================
const CAU = 'Vật tư nào tăng / giảm nhanh hơn nhà máy, hao hụt ở đâu, loại sản phẩm nào dùng nhiều, 3 tháng tới cần bao nhiêu?';
const COT = VIZ.mot;
const TAB = [['nhom', 'Nhóm'], ['ct', 'Công trình'], ['ma', 'Mã']] as const;
type Tab = typeof TAB[number][0];
const CO_HET = 6000;
/** Sức khoẻ dữ liệu: chỉ hiện mục chứng từ giá trị 0 / ngày tương lai khi vượt ngưỡng này (dòng; ngày tương lai có giá: triệu) */
const NGUONG_SK = 100;
/** Số mã hiện ở danh sách hao hụt */
const SO_MA_HH = 10;
const DO = '#B42318';
/** Cuộn tới khối loại SP (tab Mọi nhóm / Nhóm đang lọc) — TheoSanPham gọi khi tab đã hiện */
const cuonTheoSp = () => document.getElementById('khoi-theo-sp')?.scrollIntoView({ behavior: 'smooth', block: 'center' });

interface PhanThan { d: TongQuanTH; sd: SoDo; l: BoLocVatTu; nhom: string[]; maL: string[] }
/** /v3/phan-tich tải ở TieuHao ngay khi tổng quan về (hook ở TieuHao để NoiDung dựng lại không gọi lại) */
type TaiPt = Tai<PhanTichTH | ChuaCoTH>;

const NoiDung: React.FC<PhanThan & { taiPt: TaiPt; giaCong?: ReactNode }> = ({ d, sd, l, nhom, maL, taiPt, giaCong }) => {
  const { loc, di, coView } = l;
  const [cs, datCs] = useState<CuaSoTH[]>([]);
  /** Bộ lọc đang xem đủ mã (đổi bộ lọc thì về danh sách ngắn) */
  const [hetLoc, datHetLoc] = useState<string | null>(null);
  /** Nhóm đang chọn ở thanh phân kỳ (lọc bảng mã xu hướng) / ở hao hụt nhóm (lọc mã hao hụt); loại SP đang xem */
  const [nhomXh, datNhomXh] = useState<string | null>(null);
  /** null = tab mặc định (loại có nhiều phần đổi nhất) — đổi nhóm thì về null */
  const [tabXh, datTabXh] = useState<LoaiXH | null>(null);
  const [nhomHh, datNhomHh] = useState<string | null>(null);
  const [loaiChon, datLoaiChon] = useState<string | null>(null);
  /** Số lần chip "Chưa xác định loại sản phẩm" yêu cầu mở tab Mọi nhóm của khối TheoSanPham */
  const [moTatSp, datMoTatSp] = useState(0);
  const mo =(c: CuaSoTH) => datCs(a => [...a, c]);
  const dong = () => datCs(a => a.slice(0, -1));
  const dat: BoLocVatTu['dat'] = o => { datCs([]); l.dat(o); };
  const khoaLoc = `${nhom.join()}|${maL.join()}`;
  const het = hetLoc === khoaLoc;

  const coMa = maL.length > 0;
  const tab: Tab = TAB.some(([t]) => t === loc.tab) ? (loc.tab as Tab) : coMa ? 'ma' : 'nhom';
  const qNhom = nhom.join(',') || undefined;
  const taiMa = useTaiVatTu<DanhSachMaTH | ChuaCoTH>(
    coMa || tab === 'ma' ? urlVatTu('v3/ma', { nhom: qNhom, ma: maL.join(',') || undefined, co: het ? CO_HET : undefined }) : null);
  const taiCt = useTaiVatTu<DanhSachCtTH | ChuaCoTH>(tab === 'ct' ? urlVatTu('v3/ct', { nhom: qNhom }) : null);
  const duMa = !taiMa.dangTai && taiMa.du && !taiMa.du.chuaCo ? taiMa.du : null;
  const duCt = !taiCt.dangTai && taiCt.du && !taiCt.du.chuaCo ? taiCt.du : null;
  const duPt = taiPt.du && !taiPt.du.chuaCo ? taiPt.du : null;
  // Loại sản phẩm theo bộ lọc Nhóm SAP (01/12/2026)
  const lspL = useMemo(() => (duPt ? lspTheoNhom(duPt.lsp, nhom) : []), [duPt, nhom]);

  const n = d.thang.length - 1, t13 = d.thang.slice(-13), i0 = n - 12, ngay = Number(d.toi.slice(8)), toi = ngayNgan(d.toi);
  const { t12 } = cua12(d.thang);
  const kh = nhanKhoang(d.thang);
  const g = useMemo(() => gopNhom(d, nhom), [d, nhom]);
  const tatCa = useMemo(() => gopNhom(d, []), [d]);
  const pv = nhom.length ? `nhóm ${nhom.map(m => tenNhomTH(d, m) || m).join(', ')}` : 'mọi nhóm';
  const kc = coMa ? ' Không lọc theo mã.' : '';
  const dongDo = <GiaiNetDut chu={`${kh.nay} mới tới ${toi}`} />;
  const khongGia = sd.coGia ? '' : ' Không có quyền giá: số dòng chứng từ = số lần xuất, không phải lượng dùng; số dòng gồm cả dòng hoàn xuất 262.';
  const k1 = `${thangNgan(t12[0])}–${thangNgan(t12[5])}`, k2 = `${thangNgan(t12[6])}–${thangNgan(t12[11])}`;
  const loiPt = (tieuDe: string, rong: 'c12' | 'c6' | 'c8' | 'c4' = 'c6') => (
    <KhungBieuDo rong={rong} tieuDe={tieuDe}>
      {taiPt.loi ? <LoiTai chu={taiPt.loi} onThuLai={taiPt.taiLai} /> : taiPt.du?.chuaCo ? 'Chưa có dữ liệu.' : <DangTai />}
    </KhungBieuDo>
  );
  /** Chứng từ 12 tháng đủ của 1 mã (mvt: tiêu hao / hao hụt) */
  const ctMa = (ma: string, ten: string, mvt: Mvt) => mo({
    loai: 'chungTu', yc: { tieuDe: `${ma} ${ten} · ${mvt === 'z14' ? 'hao hụt' : 'tiêu hao'} ${kh.k12}`, loc: { tu: t12[0], den: t12[11], ma, mvt } },
  });

  // ----- số dùng chung -----
  const v12 = g.th.slice(i0, n), T12 = tong(v12), hh12 = khuc(g.hh, i0, n);
  const c12 = tatCa.th.slice(i0, n), chung = mucTang(c12), mbC = matBang(c12);
  const ck = khuc(g.n22, 0, 3) / 3, sc = ck > 0 ? (g.n22[3] / ck - 1) * 100 : null;
  const cgm = useMemo(() => gopCgm(d, nhom), [d, nhom]);
  const gh = useMemo(() => chuaGhepHai({ th: g.th, hh: g.hh, cg: g.cg, cgm }), [g, cgm]);
  const j0 = dauCoGhep(gh.v, gh.xuat);
  const cuTong = tong(gh.v.slice(j0).map(c => c[1]));
  const b6c = useMemo(() => b6KhoChung(d.b6, nhom, maL), [d.b6, nhom, maL]);
  const b6KhongPo = b6c.filter(x => !x[12]);
  const mot = maL.length === 1 && duMa?.dong.length === 1 ? duMa.dong[0] : null;

  // ----- 1. thẻ số -----
  const the = mot ? (
    <>
      <TheSo nhan="Dùng trung bình mỗi tháng" so={sd.f(khuc(mot[4], 9, 12) / 3)} phu={`${so(mot[7], 1)} ${mot[3]}/tháng, ${kh.k3}`} mau={VIZ.mot} />
      <TheSo nhan={`Đã dùng ${kh.nay}`} so={sd.f(mot[4][12])} phu={`tới ${toi}, tháng chưa hết`} mau="xam" />
      <TheSo nhan="Hao hụt 12 tháng" so={ptHH(khuc(mot[4], 0, 12), mot[5])} phu={sd.f(mot[5])} chuThich={`Hao hụt ÷ (tiêu hao + hao hụt), ${kh.k12}`} mau={VIZ.mot} />
      <TheSo nhan="Đủ dùng" so={duDung(mot[11])} mau={mot[10] ?? 'xam'}
        phu={`${mot[8] === null ? 'Không có tồn' : `Tồn ${chuSL(mot[8])} ${mot[9] ?? ''}${mot[13] === 1 ? ' (kho chung)' : ' (gán công trình)'}`}${d.ton ? ` · chốt ${ngayNgan(d.ton)}` : ''}`}
        bam={mot[8] !== null && coView(4) ? () => di(4, { ma: mot[0] }, false) : null} />
    </>
  ) : (
    <>
      <TheSo nhan="Tiêu hao 12 tháng" so={sd.f(T12)} mau={VIZ.mot} phu={`${kh.k12}${duPt && !nhom.length ? ` · ${so(duPt.soMa)} mã` : ''}`}
        chuThich={`12 tháng đủ gần nhất, không tính ${kh.nay} đang chạy.${kc}${khongGia}`} />
      <TheSo nhan={`${kh.nay} tới ${toi}`} so={sd.f(g.n22[3])} mau={VIZ.mot} bam={() => mo({ loai: 'thang', i: n })}
        phu={sc === null ? 'Không có số cùng kỳ' : `${sc >= 0 ? 'Cao' : 'Thấp'} hơn ${pt(Math.abs(sc), 1)} so ${ngay} ngày đầu ${kh.k3} (TB ${sd.f(ck)})`}
        chuThich={`So cùng ${ngay} ngày đầu mỗi tháng để công bằng với tháng chưa hết.${kc}`} />
      <TheSo nhan="Hao hụt 12 tháng" so={ptHH(T12, hh12)} mau={VIZ.mot} bam={() => mo({ loai: 'haoHutThang' })}
        phu={`${sd.f(hh12)} · ${kh.k12}`} chuThich={`% hao hụt = hao hụt (Z14) ÷ (tiêu hao + hao hụt).${khongGia}${kc}`} />
      <TheSo nhan="Mức tăng chung của nhà máy" so={ptDau(chung)} mau={VIZ.mot}
        phu={`nửa sau ~${sd.f(mbC.b)}/tháng so ~${sd.f(mbC.a)}`}
        chuThich={`Nửa sau ${k2} so nửa đầu ${k1}, mọi nhóm đang hiện. Cả nhà máy tăng theo sản lượng nên xu hướng từng nhóm / mã được so với mức này.`} />
    </>
  );

  // ----- 2. xu hướng -----
  const s13 = coMa ? duMa?.th ?? [] : g.th.slice(i0);
  const fCot = soCot(sd.coGia, s13);
  const mb = matBang(v12), pNhom = mucTang(v12);
  // Không lọc mã: khối dự báo (tongDuBao) thay biểu đồ này — 02/12/2026 bỏ nhánh không bao giờ hiện
  const chinh = coMa && (
    !duMa ? (
      <KhungBieuDo rong="c12" tieuDe="Tiêu hao theo tháng">{taiMa.loi ? <LoiTai chu={taiMa.loi} onThuLai={taiMa.taiLai} /> : <DangTai />}</KhungBieuDo>
    ) : (() => {
      const td = duMa.tong ? tieuDeChinh(s13, t13, sd.f) : { chu: 'Không có dữ liệu tiêu hao của mã đang lọc', gay: null };
      const tb = khuc(s13, 9, 12) / 3;
      return (
        <KhungBieuDo rong="c12" tieuDe={td.chu} nguon={`Mã ${chuMa(maL)}`}
          chuThich={`${mot && duMa.tong ? 'Bấm cột xem chứng từ tiêu hao của mã trong tháng.' : ''}${khongGia}${duMa.tong < maL.length ? ` Có ${so(duMa.tong)}/${so(maL.length)} mã có xuất trong 13 tháng.` : ''}`.trim() || undefined}
          chuGiai={<ChuGiai muc={[]} them={dongDo} />}>
          {duMa.tong ? <CotDonGian nhan={t13.map(thangNgan)} v={s13.map(duong)} mau={VIZ.mot} f={fCot} net={[12]} moc={tb > 0 ? { v: tb, ten: `TB ${kh.k3}` } : null} moTa={td.chu}
            bam={mot ? i => {
              // 02/12/2026: bấm cột = chứng từ tiêu hao của mã trong đúng tháng đó (trước mở cửa sổ mã vẽ lại cùng biểu đồ)
              if (s13[i]) mo({ loai: 'chungTu', yc: { tieuDe: `${mot[0]} · ${mot[1]} · tiêu hao ${thangNgan(d.thang[i0 + i])}`, loc: { ...khoangThang(d, i0 + i), ma: mot[0], mvt: 'tieuHao' } } });
            } : undefined} /> : 'Không có dữ liệu.'}
        </KhungBieuDo>
      );
    })()
  );

  const xhNhom = useMemo(() => nhomXuHuong(d, chung, nhom), [d, chung, nhom]);
  const [xemCaNhomXh, datXemCaNhomXh] = useState(false);
  const phanKy = !coMa && (
    <KhungBieuDo rong="c6" tieuDe={tieuDeXuHuong(xhNhom, chung)} nguon={`Nửa sau ${k2} so nửa đầu ${k1} · mức chung ${ptDau(chung)}`}
      chuThich={`Thanh = % tăng nửa sau so nửa đầu của nhóm TRỪ mức tăng chung của nhà máy (${ptDau(chung)}), đơn vị điểm %. Sang phải: tăng nhanh hơn nhà máy; sang trái: chậm hơn hoặc giảm. So bằng ${sd.coGia ? 'tiền (nhóm có nhiều đơn vị tính, tiền lẫn cả biến động giá)' : 'số dòng chứng từ'}. Chỉ nhóm từ 0,15% tiêu hao 12 tháng trở lên. Số bên phải: tiêu hao 12 tháng. Bấm nhóm lọc bảng mã bên dưới.`}
      chuGiai={<ChuGiai muc={[[VIZ.mot, 'Nhanh hơn mức chung'], [VIZ.loai[1], 'Chậm hơn / giảm']]} />}>
      {xhNhom.length ? (
        <>
        <ThanhPhanKy nhanTrai="chậm hơn" nhanPhai="nhanh hơn" chon={nhomXh} bam={k => { datNhomXh(c => (c === k ? null : k)); datTabXh(null); }}
          dong={(xemCaNhomXh || xhNhom.length <= 10 ? xhNhom : [...xhNhom.slice(0, 5), ...xhNhom.slice(-5)]).map(x => ({
            k: x.m, ten: x.ten, phu: `${ptDau(x.p)} · ${diemDau(x.chenh)}`, v: x.chenh ?? 0, phai: sd.f(x.t12),
            meo: `${x.m} ${x.ten}\nNửa đầu ${sd.f(x.h1)} → nửa sau ${sd.f(x.h2)} (${ptDau(x.p)})\nSo mức chung: ${diemDau(x.chenh)}`,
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
  );

  const xhMa = useMemo(() => (duPt ? maXuHuong(duPt, chung, nhomXh ? [nhomXh] : nhom) : null), [duPt, chung, nhomXh, nhom]);
  // Tab đã chọn mà không còn hiện (đổi bộ lọc trang) => về tab mặc định
  const coTab = (t: LoaiXH) => !!xhMa && (t === 'nhanh' || t === 'cham' || xhMa[t].length > 0 || (t === 'moi' && xhMa.noi));
  const tabHien: LoaiXH = !xhMa ? 'nhanh' : tabXh && coTab(tabXh) ? tabXh : tabMacDinh(xhMa);
  const dsXh = xhMa ? xhMa[tabHien] : [];
  const bangXh = coMa ? null : !duPt || !xhMa ? loiPt('Mã tăng / giảm khác mức chung', 'c12') : (() => {
    // Nhóm đang xét: nhóm bấm ở thanh phân kỳ, hoặc bộ lọc trang đúng 1 nhóm (maXuHuong nới luật khi lọc 1 nhóm)
    const nhomXet = nhomXh ?? (nhom.length === 1 ? nhom[0] : null);
    const thN = nhomXet ? d.n[nhomXet]?.th ?? [] : [];
    const hai = nhomXet && xhMa.noi ? { ten: tenGon(d, nhomXet), h1: khuc(thN, i0, i0 + 6), h2: khuc(thN, i0 + 6, n) } : undefined;
    const dsTinh = xhMa.noi ? xhMa.xet : xhMa.du;
    const T = tong(dsTinh.map(m => m.t12)), mauSo = nhomXet ? khuc(thN, i0, n) : T12;
    const tenNh = nhomXh ? tenGon(d, nhomXh) : '';
    const fd = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${sd.f(Math.abs(v))}`;
    const khac = hai ? dongGop(xhMa, hai.h1, hai.h2).khac : 0;
    const nguong = sd.coGia ? `${so(xhMa.nguongXet)} triệu` : `${so(xhMa.nguongXet)} dòng`;
    const tabs: Array<[LoaiXH, string]> = [['nhanh', `Nhanh hơn (${so(xhMa.nhanh.length)})`], ['cham', `Chậm hơn / giảm (${so(xhMa.cham.length)})`]];
    if (xhMa.noi || xhMa.moi.length) tabs.push(['moi', `Mới xuất hiện (${so(xhMa.moi.length)})`]);
    if (xhMa.het.length) tabs.push(['het', `Ngừng xuất (${so(xhMa.het.length)})`]);
    // Chỉ nói trong phạm vi mã được xét (nhóm lớn: 30 mã lớn nhất) — mã nhỏ hơn vẫn có thể mới / ngừng xuất
    const pv = xhMa.noi ? `trong ${so(xhMa.xet.length)} mã lớn nhất của nhóm` : 'trong các mã được xét';
    const trong: Record<LoaiXH, string> = {
      nhanh: `Không có mã nào ${pv} tăng nhanh hơn mức chung từ ${CHENH_DANG_KE} điểm.`,
      cham: `Không có mã nào ${pv} chậm hơn mức chung từ ${CHENH_DANG_KE} điểm hoặc giảm.`,
      moi: `Không có mã mới xuất hiện ở nửa sau ${pv}.`,
      het: `Không có mã ngừng xuất ở nửa sau ${pv}.`,
    };
    return (
      <BangVatTu<MaXH> key={`${tabHien}|${nhomXh ?? ''}|${khoaLoc}`} rong="c12" dong={dsXh} khoa={m => m.x[0]} trong={trong[tabHien]}
        tieuDe={`${tieuDeMaXh(xhMa, chung, sd.f, hai)}${tenNh && !hai ? ` · ${tenNh}` : ''}`}
        nguon={xhMa.noi
          ? `${so(xhMa.xet.length)} mã lớn nhất của nhóm (từ ${nguong} 12 tháng), giữ ${pt(mauSo > 0 ? (T / mauSo) * 100 : null, 0)} tiêu hao 12 tháng của nhóm${hai && Math.abs(khac) >= 0.5 ? ` · mã nhỏ + mã đổi sát mức chung: ${fd(khac)}` : ''}`
          : `${so(xhMa.du.length)} mã đủ dữ liệu, giữ ${pt(mauSo > 0 ? (T / mauSo) * 100 : null, 0)} tiêu hao 12 tháng · so số lượng nửa sau với nửa đầu`}
        chuThich={`${xhMa.noi
          ? `Đang xem 1 nhóm: xét 30 mã lớn nhất của nhóm (tiêu hao 12 tháng từ ${nguong}, kể cả mã không xuất đều tháng) cùng các mã xuất đều tháng đủ dữ liệu; số mã ở các tab chỉ tính trong các mã này.`
          : `Mã đủ dữ liệu = có xuất ở ít nhất ${SO_THANG_CO_XUAT}/12 tháng và tiêu hao 12 tháng từ ${nguong}; bấm 1 nhóm ở thanh bên trên để xét cả mã không xuất đều.`} So SỐ LƯỢNG theo đơn vị của mã (không lẫn giá). "Nhanh hơn" = % đổi số lượng cao hơn mức chung từ ${CHENH_DANG_KE} điểm; "chậm hơn" = thấp hơn từ ${CHENH_DANG_KE} điểm (gồm mã giảm thật). "Mới xuất hiện" = không xuất ở nửa đầu ${k1}, chỉ xuất ở nửa sau ${k2} (mã mới / hàng theo dự án); "ngừng xuất" = có ở nửa đầu, nửa sau không xuất. Cột "Đổi" = tiêu hao nửa sau trừ nửa đầu — cộng lại ra phần đổi của nhóm. "Theo dự án" = hơn ${pt(TY_PHAN_DU_AN * 100, 0)} số lượng xuất vào 1 công trình — tăng / giảm do thiết kế công trình, không phải xu hướng. Bấm dòng xem chứng từ.`}
        dau={(
          <div className="flex flex-wrap items-center gap-2">
            <NutTab<LoaiXH> ds={tabs} chon={tabHien} onChon={datTabXh} />
            {nhomXh && <Chip chon onClick={() => { datNhomXh(null); datTabXh(null); }}>{tenNh} ✕</Chip>}
          </div>
        )}
        bam={m => ctMa(m.x[0], m.x[1], 'tieuHao')}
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
          { ten: `SL ${k1}`, so: true, f: m => chuSL(m.x[8]) },
          { ten: `SL ${k2}`, so: true, f: m => chuSL(m.x[9]) },
          { ten: '% đổi SL', so: true, lop: 'whitespace-nowrap', f: m => <b>{m.loai === 'moi' ? 'mới' : ptDau(m.pSl)}</b> },
          { ten: 'So mức chung', so: true, lop: 'whitespace-nowrap', f: m => diemDau(m.chenh) },
          { ten: `Đổi ${sd.dv}`, so: true, lop: 'whitespace-nowrap', f: m => { const v = m.d2 - m.d1; return `${v > 0 ? '+' : v < 0 ? '−' : ''}${so(Math.abs(v))}`; } },
          { ten: `12 tháng ${sd.dv}`, so: true, f: m => so(m.t12) },
          { ten: 'Theo dự án', lop: 'whitespace-nowrap', f: m => (m.duAn ? <span className="font-semibold text-slate-800">{m.x[12]} · {pt((m.x[11] ?? 0) * 100, 0)}</span> : '') },
        ]} />
    );
  })();

  // ----- 3. hao hụt -----
  const hhNhom = useMemo(() => nhomHaoHut(d, sd.coGia ? 1000 : T12 * 0.01, nhom), [d, sd.coGia, T12, nhom]);
  const hhHien = hhNhom.filter(x => (x.p ?? 0) >= MOC_HH_CON_LAI), hhCon = hhNhom.filter(x => (x.p ?? 0) < MOC_HH_CON_LAI);
  const giamManh = hhNhom.filter(x => x.giamManh);
  const dongHhN: DongNgang[] = hhHien.map(x => ({
    k: x.m, ten: x.ten, phu: `${k1}: ${pt(x.p1)} → ${k2}: ${pt(x.p2)}`, v: x.p ?? 0, phai: `${pt(x.p)} · ${sd.f(x.hh)}`,
    meo: `${x.m} ${x.ten}\nTiêu hao 12 tháng ${sd.f(x.t12)}, hao hụt ${sd.f(x.hh)}`,
  }));
  if (hhCon.length) {
    const t = tong(hhCon.map(x => x.t12)), h = tong(hhCon.map(x => x.hh)), p = t + h > 0 ? (h / (t + h)) * 100 : 0;
    // 02/12/2026: dòng gộp chỉ để xem (tat), không lọc được
    dongHhN.push({
      k: '_con', ten: `Còn lại (${so(hhCon.length)} nhóm, mỗi nhóm dưới ${pt(MOC_HH_CON_LAI)})`, v: p, phai: `${pt(p)} · ${sd.f(h)}`, mau: VIZ.khac, tat: true,
      meo: `Gộp các nhóm hao hụt dưới ${pt(MOC_HH_CON_LAI)}, không lọc được — chọn nhóm cụ thể ở trên`,
    });
  }
  const haoHutN = !coMa && (
    <KhungBieuDo rong="c6" tieuDe={tieuDeHaoHutNhom(hhNhom, sd.coGia ? 'tiền hao hụt' : 'dòng hao hụt')} nguon={`${kh.k12} · nhóm từ ${sd.coGia ? '1 tỷ' : '1% số dòng'} tiêu hao`}
      chuThich={`% hao hụt = hao hụt (Z14) ÷ (tiêu hao + hao hụt), 12 tháng đủ; dòng dưới tên là % của 2 nửa năm — số trung bình 12 tháng có thể che thay đổi cách ghi. Không có định mức hao hụt chuẩn theo nhóm nên chưa nói được "cao so với định mức". Bấm một nhóm (trừ dòng Còn lại) để lọc danh sách mã bên cạnh.${khongGia}`}
      chuGiai={giamManh.length ? (
        <p className="mb-1 text-[0.8125rem] font-semibold" style={{ color: DO }}>
          {giamManh.map(x => `${x.ten}: ${pt(x.p1)} → ${pt(x.p2)} ở nửa sau`).join(' · ')} — hỏi kế toán kho: đổi cách ghi Z14 hay hao ít đi thật?
        </p>
      ) : undefined}>
      {dongHhN.length ? <ThanhNgang dong={dongHhN} chon={nhomHh} rongPhai={120} bam={k => datNhomHh(c => (c === k ? null : k))} /> : 'Không có nhóm đủ lớn.'}
    </KhungBieuDo>
  );
  const hhMa = useMemo(() => (duPt ? maHaoHut(duPt, nhomHh ? [nhomHh] : nhom) : null), [duPt, nhomHh, nhom]);
  const haoHutMa = coMa ? null : !duPt || !hhMa ? loiPt('Mã hao hụt cao') : (() => {
    const top = hhMa.thuong.slice(0, SO_MA_HH), tren20 = hhMa.thuong.filter(x => (ptHhMa(x) ?? 0) > 20).length;
    const tenNh = nhomHh ? tenGon(d, nhomHh) : '';
    return (
      <KhungBieuDo rong="c6" nguon={`${so(hhMa.thuong.length + hhMa.co.length)} mã đủ lớn để xét${tenNh ? ` · ${tenNh}` : ''}`}
        tieuDe={top.length ? `${so(tren20)} mã hao hụt trên 20%; cao nhất ${top[0][1] || top[0][0]} ${pt(ptHhMa(top[0]))}` : 'Không có mã hao hụt đủ lớn để xét'}
        chuThich={`Mã có tiêu hao + hao hụt 12 tháng từ ${sd.coGia ? `${so(duPt.nguong)} triệu` : `${so(duPt.nguong)} dòng`} và có Z14 ở ít nhất ${SO_THANG_Z14} tháng. Mã hao hụt trên ${PT_HH_NGHI}% (hoặc chỉ có Z14) để riêng cuối: nhiều khả năng Z14 bị dùng như xuất chính, cần xem cách hạch toán — không xếp hạng. Bấm mã xem chứng từ hao hụt.${khongGia}`}
        chuGiai={nhomHh ? <div className="mb-1"><Chip chon onClick={() => datNhomHh(null)}>{tenNh} ✕</Chip></div> : undefined}>
        {top.length ? (
          <ThanhNgang rongPhai={120} bam={k => { const x = top.find(y => y[0] === k); if (x) ctMa(x[0], x[1], 'z14'); }}
            dong={top.map(x => ({
              k: x[0], ten: x[1] || x[0], phu: `${x[0]} · ${tenGon(d, x[2])} · Z14 ${so(x[10])}/12 tháng`, v: ptHhMa(x) ?? 0, phai: `${pt(ptHhMa(x))} · ${sd.f(x[5])}`,
              meo: `${x[0]} ${x[1]}\nTiêu hao 12 tháng ${sd.f(tong(x[4]))}, hao hụt ${sd.f(x[5])}\n${k1}: ${sd.f(x[6])} · ${k2}: ${sd.f(x[7])}`,
            }))} />
        ) : 'Không có mã.'}
        {hhMa.co.length > 0 && (
          <div className="mt-3 border-t border-slate-200 pt-2">
            <div className="mb-1 text-[0.8125rem] font-bold text-slate-800">Cần xem cách hạch toán ({so(hhMa.co.length)} mã, hao hụt trên {PT_HH_NGHI}%)</div>
            <ul className="text-[0.8125rem]">
              {hhMa.co.map(x => (
                <li key={x[0]} className="flex items-baseline justify-between gap-2 py-0.5">
                  <NutChu onClick={() => ctMa(x[0], x[1], 'z14')}>{x[1] || x[0]}</NutChu>
                  <span className="shrink-0 tabular-nums text-slate-600">{tong(x[4]) > 0 ? pt(ptHhMa(x)) : 'chỉ có Z14'} · {sd.f(x[5])}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </KhungBieuDo>
    );
  })();

  // ----- 4. loại sản phẩm: tab "Mọi nhóm" / "Nhóm đang lọc" của khối "Vật tư dùng cho sản phẩm nào" (01/12/2026 gộp, v3/TheoSanPham) -----
  const moiNhom: MoiNhomSp | null = coMa ? null : (() => {
    const tg = (m: string) => tenGon(d, m);
    const ds = duPt ? xepLoai(lspL) : [], T = tong(ds.map(x => x.th));
    const k = loaiChon && ds.some(x => x.k === loaiChon) ? loaiChon : ds[0]?.k ?? null, x = ds.find(y => y.k === k);
    const dongL: DongNgang[] = ds.map(y => {
      const nd = nhomDau(y);
      return {
        k: y.k, ten: tenLoai(y.k), phu: y.k === '-' ? 'lệnh chưa ghép HEX / sản phẩm' : nd && y.nhom.length > 1 ? `nhiều nhất: ${tg(nd[0])} ${pt(nd[1], 0)}` : '', v: y.th,
        phai: `${sd.f(y.th)} · ${pt(T > 0 ? (y.th / T) * 100 : null, 0)}`, mau: y.k === '-' ? VIZ.khac : undefined,
      };
    });
    const p2 = x && x.th1 > 0 ? (x.th2 / x.th1 - 1) * 100 : null;
    const noiDung = !duPt ? (taiPt.loi ? <LoiTai chu={taiPt.loi} onThuLai={taiPt.taiLai} /> : taiPt.du?.chuaCo ? 'Chưa có dữ liệu.' : <DangTai />) : (
      <div id="khoi-theo-sp" className="grid grid-cols-1 gap-x-6 gap-y-3 lg:grid-cols-2">
        <ThanhNgang dong={dongL} chon={k} bam={datLoaiChon} rongPhai={112} />
        {x && (
          <div className="min-w-0">
            <h3 className="text-[0.9375rem] font-bold text-slate-900">{tenLoai(x.k)}: {sd.f(x.th)}</h3>
            <p className="mb-1 text-xs text-slate-500">
              Hao hụt {ptHH(x.th, x.hh)} · nửa sau so nửa đầu {ptDau(p2)}{x.k === '-' ? ' (tăng do lệnh mới chưa ghép)' : ''}
            </p>
            {x.nhom.length > 1 && <ThanhNgang rongPhai={96} dong={x.nhom.map(([m, th]) => ({ k: m, ten: tg(m), v: th, phai: `${pt(x.th > 0 ? (th / x.th) * 100 : null, 0)} · ${sd.f(th)}` }))} />}
            <h4 className="mb-1 mt-3 text-[0.8125rem] font-bold text-slate-800">Mã dùng nhiều nhất</h4>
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
    );
    return {
      tieuDe: duPt ? tieuDeLoai(ds, tg) : 'Vật tư dùng cho sản phẩm nào', noiDung, thoiGian: `12 tháng đủ ${kh.k12}`, soDo: sd.coGia ? 'tiền' : 'số dòng',
      nguon: `${kh.k12} · ${nhom.length ? pv : 'mọi nhóm đang hiện'} · ${sd.coGia ? 'tiền tiêu hao (261 − 262), không gồm hao hụt' : 'số dòng tiêu hao (261 + 262), không gồm hao hụt'}`,
      chuThich: `Loại sản phẩm lấy theo HEX của lệnh sản xuất. "Chưa xác định" = lệnh chưa ghép HEX (lệnh mới thường ghép trễ), không xếp hạng cùng loại khác. "Dùng nhiều nhất" đo bằng ${sd.coGia ? 'tiền' : 'số dòng chứng từ'} nên loại sản lượng lớn đứng đầu. Bấm loại xem nhóm và mã dẫn đầu; chọn 1 trong 6 nhóm (Đá … Vải - Da - Mouss) xem số lượng theo ĐVT, khối BUILT / FITOUT / LOOSE và xuất Excel.${khongGia}`,
    };
  })();

  // ----- 5. dự báo -----
  const du = useMemo(() => { const z = dayDu(d, g.th); return duBao(z.v, z.thang, d.thang[n], d.dau262); }, [d, g.th, n]);
  const nhom6 = useMemo(() => Object.entries(d.n).filter(([m]) => !nhom.length || nhom.includes(m))
    .map(([m, x]) => { const z = dayDu(d, x.th); return { m, t12: khuc(x.th, i0, n), b: duBao(z.v, z.thang, d.thang[n], d.dau262), ss: saiSoThuLai(z.v) }; })
    .sort((a, b) => b.t12 - a.t12).slice(0, 6), [d, nhom, i0, n]);
  const kTb = du.chi.length ? `${thangNgan(d.thang[du.chi[0]])}–${thangNgan(d.thang[du.chi[du.chi.length - 1]])}` : '';
  const kDu = `${thangNgan(du.thang[0])}–${thangNgan(du.thang[2])}`;
  // Gộp "tiêu hao theo tháng" + "dự báo" (30/11/2026: người dùng thấy 2 biểu đồ trùng 12 tháng) — cột thực tế + mặt bằng + 3 cột dự báo
  const duoiCot = /\s(tỷ|triệu|dòng)$/.exec(fCot(Math.max(...s13, 1)))?.[1] ?? '';
  const fGon = (x: number) => fCot(x).replace(/\s(tỷ|triệu|dòng)$/, '');
  const tongDuBao = !coMa && (
    <KhungBieuDo rong="c6" nguon={`${kh.k12}${nhom.length ? ` · ${pv}` : ''}${T12 > 0 ? ` · dự báo = trung bình ${kTb}, dải ±${pt(DAI_DU_BAO * 100, 0)}, sai số thử lại ${du.saiSo === null ? '—' : `~${pt(du.saiSo, 0)}`}/tháng` : ''}`}
      tieuDe={T12 > 0
        ? `Mặt bằng nửa sau ~${sd.f(mb.b)}/tháng${nhom.length ? ` (${ptDau(pNhom)}, chung ${ptDau(chung)})` : ''}; ${kDu} dự kiến ~${sd.f(du.tb3)}/tháng (${sd.f(du.thap)}–${sd.f(du.cao)})`
        : 'Không có tiêu hao trong 12 tháng'}
      chuThich={`Cột đặc = tiêu hao từng tháng; ${kh.nay} chưa hết (cột nhạt viền đứt). Đường đứt = mặt bằng mỗi tháng của nửa đầu (${k1}) và nửa sau (${k2}). Nền xám = 3 tháng dự báo ${kDu}: cột viền đứt = trung bình 3 tháng đủ gần nhất (${kTb}), vạch = dải ±${pt(DAI_DU_BAO * 100, 0)} (${sd.f(du.thap)}–${sd.f(du.cao)}). Thử lại cách dự báo này ${SO_LAN_THU} lần trên số cũ: sai số trung bình ${du.saiSo === null ? 'chưa đủ tháng để tính' : `~${pt(du.saiSo, 0)}`}/tháng — ước lượng thô, chưa có kế hoạch sản xuất tháng đáng tin. Không dự báo theo mã.${d.dau262 && d.dau262 > d.thang[0] ? ` Từ ${thangNgan(d.dau262)} tiêu hao là số ròng (đã trừ hoàn xuất 262); các tháng trước là xuất gộp.` : ''}${du.boGay ? ` ${thangNgan(du.boGay)} lệch hơn ${pt(DAI_DU_BAO * 100, 0)} so 3 tháng trước nên chưa đưa vào trung bình.` : ''} Bấm cột xem từng nhóm của tháng.${khongGia}`}
      chuGiai={<ChuGiai muc={[]} them={<>
        {/* Ô chú giải vẽ bằng SVG giống đúng dấu trên hình (30/11: ô <i> co lại trong flex, đè chữ, 2 ô trông như nhau) */}
        <span className="inline-flex items-center gap-1.5">
          <svg aria-hidden width="14" height="14" className="shrink-0"><rect x="1" y="1" width="12" height="12" rx="2" fill={COT} /></svg>Thực tế
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg aria-hidden width="14" height="14" className="shrink-0"><rect x="1" y="1" width="12" height="12" rx="2" fill={COT} fillOpacity={0.38} stroke="#334155" strokeDasharray="3 2" /></svg>{kh.nay} chưa hết tháng
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg aria-hidden width="22" height="14" className="shrink-0"><line x1="1" x2="21" y1="7" y2="7" stroke="#334155" strokeWidth="1.75" strokeDasharray="5 3" /></svg>Mặt bằng nửa năm
        </span>
        {T12 > 0 && (
          <span className="inline-flex items-center gap-1.5">
            <svg aria-hidden width="20" height="16" className="shrink-0">
              <rect x="1" y="5" width="12" height="10" rx="2" fill={COT} fillOpacity={0.14} stroke={COT} strokeWidth="1.25" strokeDasharray="3 2" />
              <line x1="7" x2="7" y1="1" y2="12" stroke="#334155" strokeWidth="1.25" /><line x1="4.5" x2="9.5" y1="1" y2="1" stroke="#334155" strokeWidth="1.25" />
            </svg>Dự báo (vạch = dải ±{pt(DAI_DU_BAO * 100, 0)})
          </span>
        )}
      </>} />}>
      <CotDuBao nhan={t13.map(thangNgan)} v={s13.map(x => Math.max(0, x))} iDo={12} f={fGon} donVi={sd.coGia ? duoiCot || 'tỷ' : 'dòng'} cao={360}
        matBang={T12 > 0 ? [...new Array<number>(6).fill(mb.a), ...new Array<number>(6).fill(mb.b), null] : null}
        du={T12 > 0 ? { nhan: du.thang.map(thangNgan), v: du.tb3, thap: du.thap, cao: du.cao } : null}
        moTa="Tiêu hao theo tháng và dự báo 3 tháng" bam={i => mo({ loai: 'thang', i: i0 + i })} />
      {nhom6.length > 0 && (
        // 6 nhóm lớn nhất (30/11: gộp vào khối để cột trái lấp chỗ trống cạnh khối nhóm tăng / giảm)
        <div className="mt-3 border-t border-slate-100 pt-2">
          <div className="mb-1 text-xs text-slate-500">
            6 nhóm lớn, mỗi tháng · ± = sai số thử lại của nhóm · rê chuột xem dải
          </div>
          <ul className="grid grid-cols-1 gap-x-6 gap-y-1 text-[0.8125rem] sm:grid-cols-2">
            {nhom6.map(x => (
              <li key={x.m} className="flex items-baseline justify-between gap-2"
                {...meo(`${tenGon(d, x.m)}: ${sd.f(x.b.tb3)}/tháng, dải ${sd.f(x.b.thap)}–${sd.f(x.b.cao)}${x.ss === null ? '' : `, sai số thử lại ~${pt(x.ss, 0)}`}`)}>
                <span className="min-w-0 truncate text-slate-700">{tenGon(d, x.m)}</span>
                <span className="whitespace-nowrap tabular-nums">
                  <b className="text-slate-900">{sd.f(x.b.tb3)}</b>
                  {x.ss !== null && <span className="text-slate-500"> · ±{pt(x.ss, 0)}</span>}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </KhungBieuDo>
  );

  // ----- 6. bảng Nhóm / Công trình / Mã -----
  const tho = tab === 'ma' ? dongMa(duMa?.dong ?? []) : xepDong(tab === 'nhom' ? dongNhom(d, nhom) : dongKhoa(duCt?.ct ?? [], nhom));
  // Công trình: ghim dòng "Chưa ghép CT" lên đầu (lớn hơn mọi công trình nhưng không phải công trình)
  const du6 = tab === 'ct' ? [...tho.filter(r => r.k === '-'), ...tho.filter(r => r.k !== '-')] : tho;
  // Nhóm: gộp nhóm dưới 0,1 tỷ (không quyền giá: dưới 20 dòng) trong 6 tháng thành 1 dòng "Khác"
  const all: DongKhac[] = tab === 'nhom' ? gopDongNho(du6, sd.coGia ? 100 : 20) : du6;
  const laKhac = (r: DongKhac) => r.khac !== undefined;
  // Đơn vị bảng: nhóm = tỷ; công trình / mã = triệu (số nhỏ); không quyền giá = dòng
  // Nhãn tháng trong tiêu đề cột: bỏ năm khi 7 tháng đang hiện cùng năm ('T8/26–T10/26' => 'T8–T10')
  const gon = (x: string) => (d.thang.slice(n - 6).every(t => t.slice(0, 4) === d.thang[n].slice(0, 4)) ? x.replace(/\/\d{2}(?=\D|$)/g, '') : x);
  const ty = sd.coGia && tab === 'nhom', dvB = !sd.coGia ? '' : ty ? ' (tỷ)' : ' (triệu)';
  /** Ô số: tỷ 1 số lẻ (dưới 1 tỷ: 2 số lẻ để không thành 0.0) hoặc triệu */
  const oB = (v: number | null | undefined, le = 0) => (ty ? so((v ?? 0) / 1000, Math.abs(v ?? 0) < 999.5 ? 2 : 1) : sd.o(v, le));
  const fB = (v: number) => (!sd.coGia || ty ? sd.f(v) : `${so(v)} triệu`);
  const mx = all.reduce((m, r) => Math.max(m, r.k === '-' || laKhac(r) ? 0 : tong(r.m)), 0);
  const T6 = tab === 'ma' ? khuc(duMa?.th ?? [], 6, 12) : tong(all.map(r => tong(r.m))), hhB = tab === 'ma' ? duMa?.hh6 ?? 0 : tong(all.map(r => r.hh));
  const nhan = (r: DongKhac): ReactNode => laKhac(r) ? <span className="text-slate-600">Khác ({so(r.khac)} nhóm nhỏ)</span>
    : tab === 'nhom' ? tenNhomTH(d, r.k) : tab === 'ct' ? (r.k === '-' ? <b className="text-[#D64545]">Chưa ghép công trình</b> : r.k)
      : <><NutChu onClick={coView(1) ? () => di(1, { ma: r.k }, false) : null}>{r.k}</NutChu> {r.x?.[1]}</>;
  const leHH = (v: number) => (v && Math.abs(v) < 10 ? 1 : 0);
  /** Ô số => chứng từ; r = null: dòng TỔNG; dòng "Khác" chỉ là chữ */
  const oCt = (r: DongKhac | null, v: number, i: number, j: number, mvt: Mvt, le = 0) => {
    if (r && laKhac(r)) return oB(v, le);
    const tenR = !r ? pv : tab === 'nhom' ? tenNhomTH(d, r.k) : tab === 'ct' && r.k === '-' ? 'Chưa ghép công trình' : tab === 'ma' ? `${r.k} · ${r.x?.[1] ?? ''}` : r.k;
    const tieuDe = `${tenR} · ${mvt === 'z14' ? 'hao hụt' : 'tiêu hao'} ${i === j ? thangNgan(d.thang[i]) : kh.k6}`;
    return <OSo v={v} chu={oB(v, le)} onClick={() => mo({ loai: 'chungTu', yc: { tieuDe, loc: { ...khoangThang(d, i, j), ...(r ? locDong(tab, r.k, nhom) : { nhom: qNhom }), mvt } } })} />;
  };
  const cot: CotVt<DongKhac>[] = [
    { ten: { nhom: 'Nhóm', ct: 'Công trình', ma: 'Mã' }[tab], f: nhan },
    { ten: gon(kh.k6), f: r => <Tia ds={r.m} mau={r.k === '-' && tab === 'ct' ? MAU.tre : COT} /> },
    { ten: `Tổng 6 tháng${dvB}`, so: true, f: r => <>{oCt(r, tong(r.m), n - 6, n - 1, 'tieuHao')}{!(tab === 'ct' && r.k === '-') && !laKhac(r) && <ThanhO v={tong(r.m)} max={mx} mau={COT} />}</>, tong: oCt(null, T6, n - 6, n - 1, 'tieuHao') },
    { ten: `TB/tháng ${gon(kh.k3)}`, so: true, f: r => oB(khuc(r.m, 3, 6) / 3), tong: oB(tong(all.map(r => khuc(r.m, 3, 6))) / 3) },
    { ten: `${gon(kh.nay)} tới ${toi}`, so: true, f: r => oCt(r, r.nay, n, n, 'tieuHao'), tong: oCt(null, tong(all.map(r => r.nay)), n, n, 'tieuHao') },
    { ten: `Hao hụt 6 tháng${dvB}`, so: true, f: r => oCt(r, r.hh, n - 6, n - 1, 'z14', leHH(r.hh)), tong: oCt(null, hhB, n - 6, n - 1, 'z14') },
    {
      ten: '% hao hụt 6 tháng', so: true, tong: ptHH(T6, hhB),
      f: r => tab === 'nhom' && r.hh && d.n[r.k] ? <button type="button" className={CHAM_O} onClick={() => mo({ loai: 'haoHut', nhom: [r.k] })}><OHaoHut t={tong(r.m)} h={r.hh} /></button> : <OHaoHut t={tong(r.m)} h={r.hh} />,
    },
  ];
  if (tab !== 'ma') cot.push({ ten: 'Số mã', so: true, f: r => so(r.so), tong: tab === 'nhom' ? so(g.ma) : '' });
  if (tab === 'nhom') {
    cot.push({
      ten: 'Mã sắp hết', so: true, tong: so(g.b6[0]),
      f: r => d.n[r.k]?.b6[0] ? <NutChu onClick={() => mo({ loai: 'b6', kieu: 'khong', ds: b6KhoChung(d.b6, [r.k]) })}>{so(d.n[r.k].b6[0])}</NutChu> : '',
    });
  }
  if (tab === 'ma') {
    cot.push(
      { ten: 'Đơn vị', f: r => r.x?.[3] }, { ten: 'SL/tháng', so: true, f: r => so(r.x?.[7], 1) },
      {
        ten: 'Tồn', so: true,
        f: ({ k, x }) => !x || x[8] === null ? '—' : <NutChu onClick={coView(4) ? () => di(4, { ma: k }, false) : null}>{chuSL(x[8])} {x[9] ?? ''}{x[13] === 1 ? '' : ' (gán CT)'}</NutChu>,
      },
      { ten: 'Đủ dùng', so: true, lop: 'whitespace-nowrap', f: r => duDung(r.x?.[11]) }, { ten: 'Bậc', f: r => <NhanBac bac={r.x?.[10]} /> },
      {
        ten: 'Đang về', so: true,
        f: ({ k, x }) => x?.[12] ? <NutChu onClick={coView(2) ? () => di(2, { ma: k }, false) : null}>{so(x[12][0])} dòng{x[12][1] === null ? '' : ` · ${so(x[12][1])} triệu`}</NutChu> : '',
      },
    );
  }
  const dau = all.find(r => (tab !== 'ct' || r.k !== '-') && !laKhac(r)), nhieu = all.length > 1 ? ' nhiều nhất' : '';
  const choBang = (tab === 'ma' && !duMa) || (tab === 'ct' && !duCt), loiBang = tab === 'ma' ? taiMa.loi : tab === 'ct' ? taiCt.loi : null;
  const tdB = choBang ? (tab === 'ma' ? 'Mã vật tư' : 'Công trình') : !dau || T6 <= 0 ? 'Không có tiêu hao 6 tháng theo bộ lọc'
    : `${tab === 'ma' ? `Mã ${dau.k}` : tab === 'nhom' ? tenNhomTH(d, dau.k) : dau.k} dùng${nhieu}: ${fB(tong(dau.m))} trong 6 tháng (${pt(T6 > 0 ? (tong(dau.m) / T6) * 100 : null, 0)})`;
  const bamB = (r: DongKhac) => {
    // 02/12/2026: dòng "Khác" lọc theo đúng các nhóm nhỏ đã gộp (chip Nhóm bỏ được), như bấm 1 nhóm
    if (laKhac(r)) dat({ nhom: r.con.map(x => x.k).join(','), tab: 'ma', ma: null });
    else if (tab === 'nhom') dat({ nhom: r.k, tab: 'ma', ma: null });
    else if (tab === 'ma') { if (r.x) mo({ loai: 'ma', x: r.x }); }
    else if (r.k === '-') mo({ loai: 'lenh' });
    else mo({ loai: 'nhomCua', tieuDe: `Công trình ${r.k}`, ct: r.k, con: r.con });
  };
  const thieuDong = tab === 'ma' && duMa && duMa.tong > duMa.dong.length;
  const ghiBang = tab === 'ma'
    ? `${duMa ? ` ${so(duMa.soMa13)} mã có xuất trong 13 tháng` : ''}${thieuDong ? `, các mã đang hiện phủ ${pt(T6 > 0 ? (tong(all.map(r => tong(r.m))) / T6) * 100 : null)} ${sd.coGia ? 'giá trị' : 'số dòng'} 6 tháng.` : '.'}${d.ton ? ` Đủ dùng = tồn chốt ${ngayNgan(d.ton)} ÷ (số lượng xuất 3 tháng tới ngày chốt ÷ 3).` : ''}`
    : tab === 'ct' ? ' Dòng "Chưa ghép công trình" ghim đầu, không xếp hạng cùng công trình.' : ` Số mã tính ${thangNgan(d.thang[n - 6])}–${kh.nay}. Bấm dòng xem mã của nhóm (dòng Khác: mã của các nhóm nhỏ).`;
  const xuat = async () => {
    let ds = du6, chu = '';
    if (thieuDong) {
      const k = await goiVatTu<DanhSachMaTH | ChuaCoTH>('v3/ma', { nhom: qNhom, ma: maL.join(',') || undefined, co: CO_HET });
      if (k.chuaCo) throw new Error('chưa có bảng');
      ds = dongMa(k.dong);
      if (k.tong > k.dong.length) chu = `File chỉ có ${so(k.dong.length)} / ${so(k.tong)} mã`;
    }
    await xuatExcel(`tieu-hao_${tab}_${d.homNay}.xlsx`, cotExcelBang(tab, d, sd.coGia), ds, 'Tiêu hao');
    return chu;
  };
  const timCt = (q: string) => {
    if (q) mo({ loai: 'chungTu', yc: { tieuDe: `Chứng từ ${q}${nhom.length ? ` · ${pv}` : ''}`, loc: { q, nhom: qNhom } } });
  };
  const dauTab = (
    <div className="flex flex-wrap items-center gap-2">
      <NutTab<Tab> ds={TAB.map(([k, t]): [Tab, string] => [k, t])} chon={tab} onChon={t => dat({ tab: t })} />
      <OTim nhac="Tìm chứng từ: HEX, lệnh, mã, tên" onTim={timCt} />
      <NutExcel onXuat={xuat} tat={choBang || !all.length} />
    </div>
  );
  const bang = choBang ? (
    <KhungBieuDo rong="c12" tieuDe={tdB} chuGiai={dauTab}>
      {loiBang ? <LoiTai chu={loiBang} onThuLai={tab === 'ma' ? taiMa.taiLai : taiCt.taiLai} /> : <DangTai />}
    </KhungBieuDo>
  ) : (
    <BangVatTu<DongKhac> key={`${tab}|${khoaLoc}`} tieuDe={tdB} dau={dauTab} cot={cot} dong={all} khoa={r => r.k} bam={bamB} tong={tab !== 'ma'} dot={300}
      nguon={`${kh.k6}${dvB ? ` · số tiền ${dvB.slice(2, -1)} đồng` : ' · số dòng chứng từ'}${coMa && tab === 'ma' ? ` · mã ${chuMa(maL)}` : nhom.length ? ` · ${pv}` : ''}${thieuDong ? ` · hiện ${so(all.length)}/${so(duMa.tong)} mã` : ''}`}
      chuThich={`% hao hụt = hao hụt ÷ (tiêu hao + hao hụt) của ${kh.k6}.${ghiBang}`.trim()}
      cuoi={thieuDong ? <Chip onClick={() => datHetLoc(khoaLoc)}>Xem đủ {so(duMa.tong)} mã</Chip> : undefined} />
  );

  // ----- 7. sức khoẻ dữ liệu (chỉ mục đủ lớn để đổi kết luận) — gồm phần chuyển từ các khối cũ đã bỏ -----
  const sk: Array<{ ten: string; bam?: () => void; meo?: string }> = [];
  if (g.g0[0] > NGUONG_SK) sk.push({ ten: `Chứng từ giá trị 0 (${thangNgan(d.thang[i0])}–nay): ${so(g.g0[0])} dòng / ${so(g.g0[1])} mã`, bam: () => mo({ loai: 'g0' }) });
  if (d.dau262 && d.dau262 > d.thang[0]) {
    const t = thangNgan(d.dau262);
    // 02/12/2026: chỉ là giải thích => rê chuột xem (meo), không mở cửa sổ
    sk.push({ ten: `Hoàn xuất 262 chỉ có từ ${t}`, meo: `Nguồn MB51 có dòng 262 từ ${t}. Các tháng trước chỉ có 261, nên tiêu hao các tháng trước là số gộp chưa trừ hoàn xuất (lệch khoảng 1%). Dự báo không lấy tháng này nếu nó làm gãy chuỗi.` });
  }
  if (cuTong > 0) {
    sk.push({ ten: `Chưa ghép công trình, lệnh cũ (${thangNgan(t13[j0])}–${kh.nay}): ${sd.f(cuTong)}`, bam: () => mo({ loai: 'lenh' }) });
  }
  const chuaPl = lspL.find(x => x.k === '-'), tPl = tong(lspL.map(x => x.th));
  if (chuaPl && tPl > 0) {
    sk.push({
      ten: `Chưa xác định loại sản phẩm: ${pt((chuaPl.th / tPl) * 100, 1)} tiêu hao 12 tháng`,
      // 02/12/2026: bấm = chọn dòng "Chưa xác định" ở khối "Vật tư dùng cho sản phẩm nào", mở tab Mọi nhóm / Nhóm đang lọc (dù người dùng
      // đang ở tab nhóm nào) rồi cuộn tới khi tab đã hiện (TheoSanPham gọi onMoTat)
      bam: moiNhom ? () => { datLoaiChon('-'); datMoTatSp(n => n + 1); } : undefined,
      meo: `${sd.f(chuaPl.th)} tiêu hao 12 tháng thuộc lệnh chưa ghép HEX nên không biết loại sản phẩm. Nửa sau ${sd.f(chuaPl.th2)} so nửa đầu ${sd.f(chuaPl.th1)} — lệnh mới thường ghép trễ.`,
    });
  }
  if (d.ton && b6c.length) {
    sk.push({ ten: `${so(b6c.length)} mã kho chung đủ dùng dưới 1 tháng (${so(b6KhongPo.length)} mã chưa có PO) — bấm xem danh sách mã`, bam: () => mo({ loai: 'b6', kieu: 'khong', ds: b6c }) });
  }
  const tlDoan = doanSauToi(d.toi);
  if (sd.coGia ? (d.tuongLai[1] ?? 0) >= NGUONG_SK : d.tuongLai[0] >= NGUONG_SK) {
    sk.push({
      ten: `Ngày chứng từ sau ${toi} (toàn kho): ${so(d.tuongLai[0])} dòng${d.tuongLai[1] === null ? '' : ` · ${sd.f(d.tuongLai[1])}`}`,
      // 02/12/2026: bấm = danh sách chứng từ ghi ngày sau ngày dữ liệu (mọi nhóm); câu giải thích chuyển vào tiêu đề cửa sổ
      bam: tlDoan ? () => mo({
        loai: 'chungTu',
        yc: { tieuDe: `Chứng từ ghi ngày sau ${toi} (mọi nhóm) · nằm trong cột ${kh.nay} nhưng không tính vào số so cùng kỳ`, loc: { ...khoangThang(d, n), ...tlDoan } },
      }) : undefined,
    });
  }
  sk.push({ ten: `Không tính BTP / TP xuất lại vào lệnh (toàn kho, ${kh.k3}): ${sd.f(tong(d.an.map(x => x[1])))}`, bam: () => mo({ loai: 'an' }) });
  const vang = veQuaIt(capVeXuat(d, nhom), sd.coGia);
  if (vang.length) {
    sk.push({
      ten: `${so(vang.length)} nhóm về dưới 10% xuất (${kh.k3}) — xem ở Đặt – Mua`,
      bam: vang.length > 1 ? () => mo({ loai: 'vang', ds: vang }) : coView(2) && vang[0].m !== '-' ? () => di(2, { nhom: vang[0].m }) : undefined,
    });
  }

  return (
    <>
      {the}
      {coMa ? chinh : tongDuBao}
      {phanKy}
      {giaCong}
      {bangXh}
      {haoHutN}
      {haoHutMa}
      {moiNhom && <TheoSanPham l={l} nhomTrang={nhom} moiNhom={moiNhom} moTat={moTatSp} onMoTat={cuonTheoSp} />}
      {bang}
      <SucKhoe ds={sk} />
      {cs.map((c, i) => <CuaSoTieuHao key={i} c={c} d={d} sd={sd} nhom={nhom} l={l} mo={mo} dong={dong} dat={dat} />)}
    </>
  );
};

const TieuHao: React.FC = () => {
  const l = useLocVatTu();
  const { loc, di, dat, coView } = l;
  const { du, dangTai, loi, taiLai } = useTaiVatTu<TongQuanTH | ChuaCoTH>(urlVatTu('v3/tong-quan'));
  const nhom = useMemo(() => tachLoc(loc.nhom) ?? [], [loc.nhom]);
  const maL = useMemo(() => tachMa(loc.ma), [loc.ma]);
  const d = du && !du.chuaCo ? du : null;
  const sd = useMemo(() => soDo(!!d?.coGia), [d?.coGia]);
  // Bộ lọc kỳ (01/12/2026): null = cách tính cũ (12 tháng đủ), NoiDung giữ nguyên; có kỳ => NoiDungKy
  const k = useMemo(() => (d ? docKyLoc(loc.kt, d.toi) : null), [d, loc.kt]);
  const trong = d && nhom.length > 0 && !nhom.some(m => d.n[m]);
  // Phân tích 12 tháng chỉ cần khi NoiDung hiện (không lọc mã, không kỳ hợp lệ, nhóm có số).
  // 02/12/2026: không đợi tổng quan về nữa (đợi thêm 1 lượt đi–về) — chưa có tổng quan mà không lọc mã, không chọn kỳ thì gọi cùng lúc;
  // tổng quan về rồi thì theo điều kiện đủ (nhóm rỗng => bỏ; kỳ không hợp lệ => vẫn cần). URL giống nhau nên không gọi lại.
  const canPt = maL.length === 0 && (d ? !trong && !k : !du && !loc.kt);
  const taiPt = useTaiVatTu<PhanTichTH | ChuaCoTH>(canPt ? urlVatTu('v3/phan-tich') : null);
  // 02/12/2026: lọc có nhóm 806 (không lọc mã) => khối tiêu hao gia công theo loại; tải /gc/kho chỉ khi khối hiện
  const giaCong = d && !trong && coGc(nhom) && !maL.length ? <KhoiThGc k={k} toi={d.toi} /> : null;
  const ghiChu = d ? (
    <span className="text-xs text-slate-500">
      Số liệu SAP xuất kho tới {ngayNgan(d.toi)} · {d.coGia ? 'tỷ đồng' : 'số dòng chứng từ'} · đủ mọi nhóm như SAP, trừ BTP/TP xuất lại vào lệnh (đã tính ở lệnh BTP)
    </span>
  ) : undefined;
  return (
    <KhungVatTu view={3} cau={CAU} an={['tab']} dangTai={dangTai && !du} taiNgam={dangTai && !!du} loi={loi} onThuLai={taiLai} ghiChu={ghiChu}
      ky={d ? { denDuLieu: d.toi, tuDuLieu: `${d.thang[0]}-01`, macDinh: '12 tháng đủ' } : null}
      nutPhai={d ? <NutXuatTieuHao d={d} nhomLoc={nhom} /> : undefined}
      tuoi={d && {
        muc: mucTuoi(d.capNhat.xuat_tieu_hao_vt),
        chu: `Xuất tới ${ngayNgan(d.toi)}, nạp ${lucNgan(d.capNhat.xuat_tieu_hao_vt)}${d.ton ? ` · tồn chốt tuần ${ngayNgan(d.ton)}` : ''} · PR/PO nạp ${lucNgan(d.capNhat.vat_tu)}`,
      }}>
      {du?.chuaCo && <KhungBieuDo rong="c12" tieuDe="Chưa có dữ liệu xuất tiêu hao">Bảng xuất tiêu hao chưa được nạp. Xem lại sau khi tool nạp file MB51 chạy xong.</KhungBieuDo>}
      {d && (trong ? (
        <KhungBieuDo rong="c12" nguon={`${thangNgan(d.thang[0])}–${thangNgan(d.thang[d.thang.length - 1])}`}
          tieuDe={`Nhóm ${nhom.join(', ')}: ${nhom.every(m => d.nhomAn.includes(m)) ? 'BTP / TP xuất lại vào lệnh, không tính ở Tiêu hao (đã tính ở lệnh BTP)' : 'không có chứng từ xuất tiêu hao trong phạm vi đang xem'}`}>
          <div className="flex flex-wrap gap-2">
            {coView(2) && <Chip onClick={() => di(2, { nhom: loc.nhom })}>Xem nhóm này ở Đặt – Mua →</Chip>}
            <Chip onClick={() => dat({ nhom: null })}>Bỏ lọc nhóm</Chip>
          </div>
        </KhungBieuDo>
      ) : k ? <NoiDungKy key={k.kt} d={d} sd={sd} l={l} nhom={nhom} maL={maL} k={k} giaCong={giaCong} />
        : <NoiDung d={d} sd={sd} l={l} nhom={nhom} maL={maL} taiPt={taiPt} giaCong={giaCong} />)}
    </KhungVatTu>
  );
};

export default TieuHao;
