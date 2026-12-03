import React, { useEffect, useMemo, useState } from 'react';
import type { LichSuMaV2, MuaV2, TongQuanV2 } from '../../services/vtDatMuaApi';
import { duDung, gioVN, lucNgan, mucTuoi, ngayNgan, so, soGioCu, tien, ty } from '../../utils/vatTuFormat';
import {
  BangVatTu, NutChu, CHIP_LOC, CuaSo, DangTai, KhungVatTu, LoiTai, THE, VIZ, docKyLoc, meo, tenNhom, urlVatTu, useLocVatTu, useNhomSap, useTaiVatTu, xuatExcel,
  type BoLocVatTu, type CotVt, type KyLoc, type NhomSap,
} from './chung';
import { BangDong, BangMa, CuaSoDong, CuaSoMa, NutXuat, tenFile, type NguCanh } from './v2/bang';
import { cotNhomXuat } from './v2/excel';
import { LocNhieu } from '../shared/LocNhieu';
import { noiPhay } from '../shared/danhSachLoc';
import { KhoiGap, KhoiKet, KhoiSapVe, type KhoiProps } from './v2/khoi';
import {
  CuaSoGiaMa, CuaSoNccMua, CuaSoNhomMua, KhoiChiSoGia, KhoiGiaMa, KhoiGiao, KhoiHayMua, KhoiMuaGi, KhoiNccMua, TheMua, tenKy, type MuaProps,
} from './v2/khoiMua';
import { TU_DU_LIEU_PR, homNayVN, themKy } from './v2/mua';
import { KhoiMuaGc } from './giaCong/KhoiMuaGc';
import { chiGc, coGc } from './giaCong/xuLy';
import {
  NHOM_KHONG_MA, chuanMa, demMa, giai, namNay, tach, tachDong, tenTb3, tenTt, theoNhom, tong, tongGt, trungVi, tuanVe, hanSauCan,
  type Dong, type DongNhomV2,
} from './v2/xuLy';

// VIEW 2 — Đặt – Mua (thiết kế lại 30/11/2026 quanh 5 câu, 1 trang không tab):
//   thẻ số → mua gì | NCC là ai → giao đúng hẹn → hay mua nhất | biến động giá → giá theo quý → theo dõi dòng chờ (cuối trang).
// Phần 12 tháng lấy /v2/mua (số gộp); phần dòng chờ + % giao theo tháng lấy /v2/tong-quan (mọi dòng mở, lọc tại trình duyệt).
// Bỏ 30/11: 5 thẻ dòng chờ (thay bằng hàng chip ở phần theo dõi), xu hướng 3 đường (thay bằng khối Giao đúng hẹn),
// NCC giao trễ năm nay (trùng bảng NCC của khối Giao đúng hẹn), ma trận nhiệt nhóm × tháng (không trả lời câu nào).
// Lọc kỳ (01/12/2026, khoá kt — chung/kyLoc): phần 5 câu gửi kỳ cho /v2/mua + /v2/ma-po (số trong kỳ, so kỳ liền trước; xem
// routes/vtDatMua.ts sqlMuaKy về ngày gốc từng số). Phần Theo dõi dòng chờ KHÔNG theo kỳ: là trạng thái hôm nay của dòng còn mở —
// cắt theo ngày PR/PO trong kỳ sẽ giấu đúng các dòng kẹt lâu nhất (cần xử lý nhất); /v2/tong-quan giữ nguyên URL + cache.
const CHON_TT = ['chuaMua', 'choNhuCau', 'dungHen', 'tre', 'nhuCau'];
type CuaSoMo =
  | { loai: 'dong'; tieuDe: string; ds: Dong[] } | { loai: 'ma'; tieuDe: string; ds: Dong[] } | { loai: 'chu'; tieuDe: string; nd: React.ReactNode }
  | { loai: 'nhomMua'; n: string } | { loai: 'ncc'; i: number; loc?: boolean } | { loai: 'gia'; ma: string; ten: string };

const DatMua: React.FC = () => {
  const bl = useLocVatTu();
  const { loc, dat } = bl;
  // Ngày cuối có dữ liệu = hôm nay giờ VN (PR / ngày về ghi tới hôm nay; máy chủ cũng chốt homNay giờ VN) — kỳ dở cắt tới đây
  const homNay = useMemo(() => homNayVN(), []);
  const k = useMemo(() => docKyLoc(loc.kt, homNay), [loc.kt, homNay]);
  const tq = useTaiVatTu<TongQuanV2>(urlVatTu('v2/tong-quan'));
  const mua = useTaiVatTu<MuaV2>(themKy(urlVatTu('v2/mua'), k));
  const tts = tach(loc.tt);
  const capNhat = mua.du?.capNhat ?? tq.du?.capNhat ?? null, coDu = !!(mua.du || tq.du);
  const gioCu = coDu ? soGioCu(capNhat) : null;
  const dangTai = mua.dangTai || tq.dangTai;
  return (
    <KhungVatTu view={2} cau="Mua gì, của NCC nào, giao có đúng hẹn, mặt hàng nào mua nhiều nhất, giá đổi ra sao — và dòng nào đang chờ?" an={['tab', 'tt']}
      ky={{ denDuLieu: homNay, tuDuLieu: TU_DU_LIEU_PR, macDinh: '12 tháng gần nhất' }}
      tuoi={coDu ? { muc: mucTuoi(capNhat), chu: `Dữ liệu tới ${lucNgan(capNhat)}${gioCu === null ? '' : ` · cũ ${so(gioCu)} giờ`}` } : null}
      dangTai={dangTai && !coDu} taiNgam={dangTai && coDu} loi={mua.loi && tq.loi ? mua.loi : null} onThuLai={() => { mua.taiLai(); tq.taiLai(); }}
      // 02/12/2026: tính đủ mọi nhóm như file PR/PO (cả 806 Gia công, 4xx CCDC / thiết bị, mã 800) — chỉ bỏ dòng HỦY
      ghiChu={<span className="text-xs text-slate-500">Tính đủ mọi nhóm như file PR/PO · không tính dòng HỦY</span>}
      locRieng={<>
        <span className="inline-flex items-center gap-1.5">Trạng thái dòng chờ
          {/* Chọn nhiều (28/11/2026): tt = 'chuaMua,tre' — chỉ lọc phần theo dõi dòng chờ; khoá lạ từ link vẫn hiện để bỏ được */}
          <LocNhieu kieu="gon" label="Trạng thái" widthClass="max-w-[240px]" selectedValues={tts} onChange={v => dat({ tt: noiPhay(v) || null })}
            options={[...CHON_TT, ...tts.filter(k => !CHON_TT.includes(k))].map(k => ({ value: k, label: tenTt(k) }))} />
        </span>
        {tts.length > 0 && <button type="button" className={CHIP_LOC} onClick={() => dat({ tt: null })}>Trạng thái: {tts.map(tenTt).join(' + ')} ✕</button>}
      </>}>
      {coDu && <NoiDung tq={tq.du} mua={mua.du} muaLoi={mua.loi} tqLoi={tq.loi} taiMua={mua.taiLai} taiTq={tq.taiLai} bl={bl} k={k} />}
    </KhungVatTu>
  );
};

const NoiDung: React.FC<{
  tq: TongQuanV2 | null; mua: MuaV2 | null; muaLoi: string | null; tqLoi: string | null; taiMua: () => void; taiTq: () => void; bl: BoLocVatTu;
  k: KyLoc | null;
}> = ({ tq, mua, muaLoi, tqLoi, taiMua, taiTq, bl, k }) => {
  const { loc } = bl;
  const dsNhom = useNhomSap();
  const [mo, datMo] = useState<CuaSoMo[]>([]);
  const nhom = useMemo(() => tach(loc.nhom), [loc.nhom]);
  const dsMa = useMemo(() => tach(loc.ma).map(chuanMa), [loc.ma]);
  const l = useMemo(() => ({ nhom, ma: dsMa }), [nhom, dsMa]);
  // Đổi bộ lọc / bấm Quay lại: đóng hết cửa sổ (danh sách cũ không còn đúng bộ lọc)
  useEffect(() => { datMo(s => (s.length ? [] : s)); }, [loc]);
  const them = (x: CuaSoMo) => datMo(s => [...s, x]);
  const tenN = (k: string) => tenNhom(dsNhom, k);
  const pvN = nhom.length ? `nhóm ${nhom.map(tenN).join(', ')}` : 'mọi nhóm';
  const pv = dsMa.length ? `mã ${dsMa.join(', ')}` : pvN;
  const mp: MuaProps | null = mua ? {
    d: mua, tq, l, tenN, pv, k,
    moNhom: n => them({ loai: 'nhomMua', n }), moNcc: (i, loc) => them({ loai: 'ncc', i, loc }), moMa: (ma, ten) => them({ loai: 'gia', ma, ten }),
  } : null;
  // Khối "Loại gia công" (02/12/2026): bộ lọc nhóm có 806 (không lọc mã). Chỉ lọc 806 => thay 2 khối theo nhóm SAP / NCC (chỉ còn 1 thanh
  // "806 Gia công", cột nhóm lặp "nhóm 806") bằng phân tích theo loại, đặt ngay sau thẻ số; lọc 806 cùng nhóm khác => thêm phần riêng cuối 5 câu.
  const gc = coGc(nhom) && !dsMa.length, gcThay = gc && chiGc(nhom);
  const khoiGc = gc ? <KhoiMuaGc k={k} bl={bl} chi={gcThay} /> : null;
  return (
    <>
      {mp ? <>
        <TheMua p={mp} />
        {gcThay ? khoiGc : <>
          <KhoiMuaGi p={mp} />
          {mp.d.coGia ? <KhoiNccMua p={mp} /> : <section className={`col-span-12 lg:col-span-6 ${THE} text-sm text-slate-600`}>Nhà cung cấp, tiền và đơn giá chỉ hiện khi có quyền xem giá.</section>}
        </>}
        <KhoiGiao p={mp} />
        <KhoiHayMua p={mp} />
        {mp.d.coGia && <KhoiGiaMa p={mp} />}
        {mp.d.coGia && <KhoiChiSoGia p={mp} />}
        {gc && !gcThay && khoiGc}
      </> : (
        <section className={`col-span-12 ${THE}`}>
          {muaLoi ? <LoiTai chu={`Số đặt mua ${k ? k.nhan : '12 tháng'}: ${muaLoi}`} onThuLai={taiMua} /> : <DangTai chu={`Đang tải số đặt mua ${k ? k.nhan : '12 tháng'}…`} />}
        </section>
      )}
      <h2 className="col-span-12 mt-3 border-t border-slate-200 pt-4 text-base font-bold text-slate-800">
        Theo dõi dòng chờ
        {mp?.d.ky && <span className="ml-2 text-xs font-normal text-slate-500">trạng thái hôm nay, không theo kỳ {tenKy(mp)} — dòng kẹt lâu (PR từ trước kỳ) vẫn hiện</span>}
      </h2>
      {tq ? <TheoDoiCho d={tq} bl={bl} nhom={nhom} dsMa={dsMa} them={them} dsNhom={dsNhom} pv={pv} pvN={pvN} />
        : <section className={`col-span-12 ${THE}`}>{tqLoi ? <LoiTai chu={`Dòng chờ: ${tqLoi}`} onThuLai={taiTq} /> : <DangTai chu="Đang tải dòng chờ…" />}</section>}
      {mo.map((x, i) => {
        const dongCs = () => datMo(s => s.slice(0, i));
        if (x.loai === 'nhomMua') return mp ? <CuaSoNhomMua key={i} p={mp} n={x.n} onDong={dongCs} /> : null;
        if (x.loai === 'ncc') return mp ? <CuaSoNccMua key={i} p={mp} i={x.i} locTheo={x.loc} onDong={dongCs} /> : null;
        if (x.loai === 'gia') return <CuaSoGiaMa key={i} ma={x.ma} ten={x.ten} onDong={dongCs} k={mp?.d.ky ? k : null} />;
        if (!tq) return null;
        const c = nguCanh(tq, bl, them);
        if (x.loai === 'dong') return <CuaSoDong key={i} tieuDe={x.tieuDe} ds={x.ds} c={c} onDong={dongCs} />;
        if (x.loai === 'ma') return <CuaSoMa key={i} tieuDe={x.tieuDe} ds={x.ds} c={c} onDong={dongCs} />;
        return <CuaSo key={i} tieuDe={x.tieuDe} onDong={dongCs}><div className="text-sm">{x.nd}</div></CuaSo>;
      })}
    </>
  );
};

const nguCanh = (d: TongQuanV2, bl: BoLocVatTu, them: (x: CuaSoMo) => void): NguCanh => {
  const tb3 = tenTb3(d.thangTb3);
  return {
    coGia: d.coGia, homNay: d.homNay, coTh: d.thangTb3.length > 0, di: bl.di, coView: bl.coView,
    moDong: (tieuDe, ds) => them({ loai: 'dong', tieuDe, ds }),
    giaiMa: `Tiêu hao / tháng = trung bình ${tb3}${d.tonChot ? `, tồn chốt ${ngayNgan(d.tonChot)} (10 kho)` : ''}, đủ dùng chỉ tính khi cùng ĐVT.`,
  };
};

/** Phần cuối trang: việc hằng ngày với dòng PR còn chờ (gấp nhất, kẹt bao lâu, sắp về 4 tuần, bảng theo nhóm / mã, sức khoẻ) */
const TheoDoiCho: React.FC<{
  d: TongQuanV2; bl: BoLocVatTu; nhom: string[]; dsMa: string[]; them: (x: CuaSoMo) => void; dsNhom: NhomSap[]; pv: string; pvN: string;
}> = ({ d, bl, nhom, dsMa, them, dsNhom, pv, pvN }) => {
  const { loc, di, dat, coView } = bl;
  const dong = useMemo(() => giai(d), [d]);
  const tts = useMemo(() => tach(loc.tt), [loc.tt]);
  const f0 = useMemo(() => dong.filter(r => (!nhom.length || nhom.includes(r.nhom)) && (!dsMa.length || dsMa.includes(r.ma))), [dong, nhom, dsMa]);
  const f = useMemo(() => (tts.length ? f0.filter(r => tts.includes(r.t)) : f0), [f0, tts]);
  const motMa = dsMa.length === 1 ? dsMa[0] : null;
  const { du: hMa } = useTaiVatTu<LichSuMaV2>(motMa ? urlVatTu('v2/ma', { ma: motMa }) : null);
  const h = hMa && hMa.ma === motMa ? hMa : null;
  const moDong = (tieuDe: string, ds: Dong[]) => them({ loai: 'dong', tieuDe, ds });
  const moChu = (tieuDe: string, nd: React.ReactNode) => them({ loai: 'chu', tieuDe, nd });
  const coGia = d.coGia, coMa = dsMa.length > 0, nam = d.homNay.slice(0, 4);
  const c = nguCanh(d, bl, them), tb3 = tenTb3(d.thangTb3), toi = ngayNgan(gioVN(d.capNhat));
  const tenXuat = (dau: string) => `${dau} ${tts.map(tenTt).join(' ')}`;
  const kp: KhoiProps = { d, tat: dong, f0, f, nhom, coMa, coTt: tts.length > 0, tenN: k => tenNhom(dsNhom, k), pv, pvN, toi, moDong, moChu, dat, di, coView };

  // --- hàng chip tóm tắt (thay 5 thẻ số cũ) ---
  const { cm, cn, tr, dt, choVe, q14, quaCan } = tachDong(f0);
  const n = namNay(d, nhom);
  const ve7 = f0.filter(r => r.t === 'dungHen' && tuanVe(r) === 0), ve7Muon = ve7.filter(hanSauCan);
  const tvTre = trungVi(tr.map(r => r.treN));
  const giaTri = (a: Dong[]) => (coGia ? `${ty(tongGt(a))} tỷ · ${so(a.length)} dòng` : `${so(a.length)} dòng`);
  // 02/12/2026: 2 thẻ lọc là nút bật/tắt — thêm/bỏ khoá trong tt (giữ trạng thái đã chọn nhiều), bấm lần nữa để bỏ lọc;
  // 2 thẻ còn lại mở danh sách dòng (dấu →)
  const batTt = (k: string) => dat({ tt: noiPhay(tts.includes(k) ? tts.filter(x => x !== k) : [...tts, k]) || null });
  const tomTat: Array<{ ten: string; so: string; phu?: string; meo: string; bam: () => void; xau?: boolean; loc?: string }> = [
    { ten: 'Chưa mua thật', so: `${so(cm.length)} dòng`, phu: q14.length ? `${so(q14.length)} chờ quá 14 ngày` : undefined, xau: q14.length > 0, loc: 'chuaMua', bam: () => batTt('chuaMua'),
      meo: `Dòng PR chưa có PO. Không tính CCLD (NCC cung cấp lắp đặt) và ${so(cn.length)} dòng ghi chú về theo nhu cầu sản xuất. Bấm để lọc các khối dưới, bấm lần nữa để bỏ.` },
    { ten: 'Trễ hạn PO', so: giaTri(tr), phu: tvTre === null ? undefined : `trung vị trễ ${so(tvTre, 0)} ngày`, xau: tr.length > 0, loc: 'tre', bam: () => batTt('tre'),
      meo: 'Về sau hạn PO, chưa về đủ. Không tính dòng giữ ở NCC theo nhu cầu sản xuất. Bấm để lọc các khối dưới, bấm lần nữa để bỏ.' },
    { ten: 'Quá ngày cần, chưa trễ PO', so: giaTri(quaCan), bam: () => moDong('Chờ về, chưa quá hạn PO nhưng đã qua ngày cần', quaCan), meo: 'NCC chưa trễ nhưng sản xuất đã cần.' },
    { ten: 'Sắp về 7 ngày', so: giaTri(ve7), phu: `${so(ve7Muon.length)} dòng hạn PO sau ngày cần`, bam: () => moDong('Hẹn về trong 7 ngày tới', ve7), meo: 'Dòng chờ về có hạn PO trong 7 ngày tới.' },
  ];

  // --- sức khoẻ dữ liệu: 2 nhóm chip ngắn, chi tiết trong meo ---
  const kMaTre = tr.filter(r => !r.ma && !NHOM_KHONG_MA.includes(r.nhom)).length, kgCho = choVe.filter(r => r.kg).length, maLoc = loc.ma ?? null;
  const loaiTru: Chip[] = [
    ...(!coMa && n.ccld ? [{ ten: `CCLD ${so(n.ccld)}`, meo: 'Dòng CCLD (NCC cung cấp lắp đặt): không tính chưa mua', bam: () => di(5, { tt: 'ccld', ma: maLoc }) }] : []),
    ...(!coMa && n.tam ? [{ ten: `tạm dừng ${so(n.tam)}`, meo: 'Dòng PR tạm dừng', bam: () => di(5, { tt: 'tamDung', ma: maLoc }) }] : []), // 02/12/2026: chỉ tạm dừng (trước 'khac' gồm cả gia công); di giữ nhóm như số đếm
    ...(dt.length ? [{ ten: `đóng thiếu ${so(dt.length)}${coGia ? ` (${ty(tongGt(dt))} tỷ)` : ''}`, meo: 'Dòng đã đóng khi chưa về đủ; tiền = phần còn lại không về', bam: () => di(5, { tt: 'dongThieu', ma: maLoc }) }] : []),
    ...(!coMa && n.dongKhongPo ? [{ ten: `đóng không PO ${so(n.dongKhongPo)}`, meo: 'Dòng PR đã đóng mà không có PO', bam: () => di(5, { tt: 'dongKhongPo', ma: maLoc }) }] : []),
  ];
  const thieu: Chip[] = [
    ...(kMaTre ? [{ ten: `${so(kMaTre)} dòng trễ chưa có mã SAP`, meo: 'Dòng trễ hạn PO chưa gắn mã SAP, trong nhóm vốn có mã (không kể 499 Vật tư khác, 117 VLXD mua ngoài)', bam: () => di(5, { tt: 'tre', loi: 'thieuMa', ma: maLoc }) }] : []),
    ...(coGia && kgCho ? [{ ten: `${so(kgCho)} dòng đang về thiếu đơn giá`, meo: 'Dòng đang về (có PO) chưa có đơn giá: tiền tính 0', bam: () => di(5, { tt: 'dangVe', loi: 'thieuGia', ma: maLoc }) }] : []),
    ...(!coMa && n.duKhongNgay ? [{ ten: `${so(n.duKhongNgay)} dòng về đủ không ghi ngày về`, meo: 'Dòng về đủ không có ngày về (mọi năm): không tính vào % kịp ngày cần / đúng hạn PO', bam: () => di(5, { tt: 'veDu', loi: 'khongNgayVe' }) }] : []),
  ];

  const koVeDu = tts.includes('veDu') ? ' · dòng về đủ xem ở Dữ liệu PR/PO' : '';
  return (
    <>
      <div className="col-span-12 grid grid-cols-2 gap-2 lg:grid-cols-4">
        {tomTat.map(x => { const dangLoc = !!x.loc && tts.includes(x.loc); return (
          <button key={x.ten} type="button" onClick={x.bam} {...meo(x.meo)} aria-pressed={x.loc ? dangLoc : undefined}
            className={`min-w-0 rounded-lg border px-3 py-2 text-left [@media(pointer:coarse)]:min-h-[40px] ${dangLoc ? 'border-slate-700 bg-slate-50 ring-1 ring-slate-700' : 'border-slate-200 bg-white hover:border-slate-400'}`}>
            <span className="block text-xs font-semibold text-slate-500">{x.ten}{x.loc ? (dangLoc ? ' · ✓ đang lọc' : '') : ' →'}</span>
            <span className="block text-base font-bold tabular-nums text-slate-900">{x.so}</span>
            {x.phu && <span className="block text-xs" style={x.xau ? { color: VIZ.xau } : { color: '#64748B' }}>{x.phu}</span>}
          </button>
        ); })}
      </div>
      <KhoiGap p={kp} />
      <KhoiKet p={kp} />
      <KhoiSapVe p={kp} />
      {coMa
        ? <BangDong key={`d${loc.ma}|${loc.nhom}|${loc.tt}`} ds={f.filter(r => r.t !== 'dongThieu')} c={c} tenXuat={tenXuat(`mã ${dsMa.join(' ')}`)}
          tieuDe={`Mã ${dsMa.join(', ')}${motMa && (f0[0]?.ten || h?.ten) ? ` · ${f0[0]?.ten || h?.ten}` : ''}: ${so(f.filter(r => r.t !== 'dongThieu').length)} dòng còn chờ${h ? (h.soDong ? ` (mã có ${so(h.soDong)} dòng PR, ${so(h.veDu)} đã về đủ${h.veNam ? `, ${so(h.kip)}/${so(h.veNam)} về ${nam} kịp ngày cần` : ''})` : ' (mã không có dòng PR nào)') : ''}${koVeDu}`} />
        : nhom.length ? <BangMa key={`m${loc.nhom}|${loc.tt}`} ds={f.filter(r => r.t !== 'dongThieu')} c={c} tenXuat={tenXuat(`theo mã nhóm ${nhom.join(' ')}`)} them={koVeDu} />
          : <BangNhom f={f} d={d} c={c} dsNhom={dsNhom} tb3={tb3} them={koVeDu} tenXuat={tenXuat('theo nhóm')} moMa={(tieuDe, ds) => them({ loai: 'ma', tieuDe, ds })} />}
      {(loaiTru.length > 0 || thieu.length > 0) && <SucKhoeVt loaiTru={loaiTru} thieu={thieu} />}
    </>
  );
};

interface Chip { ten: string; meo: string; bam?: () => void }
// Chip trung tính (bỏ tím: không phải trạng thái, không cần thêm 1 màu trên trang)
const LOP_CHIP = 'rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-left text-xs font-semibold text-slate-700';
/** Sức khoẻ dữ liệu 2 nhóm: phần loại trừ nghiệp vụ (không tính trên trang) và dữ liệu thiếu */
const SucKhoeVt: React.FC<{ loaiTru: Chip[]; thieu: Chip[] }> = ({ loaiTru, thieu }) => {
  const hang = (ten: string, ds: Chip[]) => ds.length > 0 && (
    <div className="flex flex-wrap items-center gap-1.5 text-sm"><span className="font-semibold text-slate-700">{ten}:</span>
      {ds.map(x => (x.bam
        ? <button key={x.ten} type="button" onClick={x.bam} {...meo(x.meo)} className={`${LOP_CHIP} hover:border-slate-400`}>{x.ten} →</button>
        : <span key={x.ten} {...meo(x.meo)} className={LOP_CHIP}>{x.ten}</span>))}
    </div>
  );
  return (
    <section className={`col-span-12 ${THE} space-y-1.5`}>
      <b className="block text-sm">Sức khoẻ dữ liệu</b>
      {hang('Không tính trên trang', loaiTru)}
      {hang('Thiếu dữ liệu', thieu)}
    </section>
  );
};

/** Bảng chi tiết theo nhóm (đóng thiếu không nằm ở đây — Sức khoẻ / view 5) */
const BangNhom: React.FC<{
  f: Dong[]; d: TongQuanV2; c: NguCanh; dsNhom: NhomSap[]; tb3: string; them: string; tenXuat: string; moMa: (tieuDe: string, ds: Dong[]) => void;
}> = ({ f, d, c, dsNhom, tb3, them, tenXuat, moMa }) => {
  const rows = useMemo(() => theoNhom(f, d), [f, d]);
  const { coGia, coTh } = c;
  const s = (k: 'cm' | 'cm14' | 'tre' | 'quaCan' | 'g' | 'th') => so(tong(rows, r => r[k]));
  const tyO = (v: number | null) => (!v ? '' : v < 50 ? '< 0.1' : ty(v));
  const tongG = tong(rows, r => r.g), tongTh = tong(rows, r => r.th);
  // Đủ dùng của cả bảng = tồn ÷ tiêu hao, chỉ cộng nhóm có cả 2 số
  const coDu = rows.filter(r => r.duDung !== null && r.th);
  const duTong = coDu.length ? tong(coDu, r => (r.duDung as number) * (r.th as number)) / tong(coDu, r => r.th) : null;
  const cot: CotVt<DongNhomV2>[] = [
    { ten: 'Nhóm', f: r => <span {...meo(tenNhom(dsNhom, r.n))}>{tenNhom(dsNhom, r.n)}</span>, lop: 'max-w-[240px] truncate' },
    { ten: <>Chưa mua<br />(dòng)</>, so: true, f: r => (r.cm ? so(r.cm) : ''), tong: s('cm') },
    { ten: <>Trong đó chờ<br />&gt; 14 ngày</>, so: true, f: r => (r.cm14 ? so(r.cm14) : ''), tong: s('cm14') },
    { ten: <>Trễ hạn PO<br />(dòng)</>, so: true, f: r => (r.tre ? so(r.tre) : ''), tong: s('tre') },
    { ten: <>Quá ngày cần<br />(dòng)</>, so: true, f: r => (r.quaCan ? so(r.quaCan) : ''), tong: s('quaCan') },
    ...(coGia ? [{ ten: 'Chờ về (tỷ)', so: true, f: r => tyO(r.g), tong: ty(tongG) }] as CotVt<DongNhomV2>[]
      : [{ ten: 'Dòng chờ về', so: true, f: r => so(r.dh + r.tre + r.nc) }] as CotVt<DongNhomV2>[]),
    ...(coGia && coTh ? [{
      ten: <>Tiêu hao / tháng<br />(tỷ, TB {tb3.replace(/\/\d{2}$/, '')})</>, so: true,
      f: r => (r.th ? <NutChu onClick={() => c.di(3, { nhom: r.n, tab: 'ma' })}>{tyO(r.th)}</NutChu> : '—'), tong: ty(tongTh),
    }] as CotVt<DongNhomV2>[] : []),
    ...(coTh ? [{
      ten: 'Đủ dùng', so: true,
      // Nhóm không có kho trong tồn kho (đủ dùng null) => '—', không ghi 0. Không quyền giá: máy chủ không trả (tính theo tiền)
      f: r => (r.duDung === null ? '—' : c.coView(4) ? <NutChu onClick={() => c.di(4, { nhom: r.n })}>{duDung(r.duDung)}</NutChu> : duDung(r.duDung)),
      tong: duTong === null ? '—' : duDung(duTong),
    }] as CotVt<DongNhomV2>[] : []),
  ];
  const giai = [
    'Chưa mua không gồm CCLD và dòng chờ nhu cầu SX', 'quá ngày cần = chờ về, chưa trễ hạn PO nhưng ngày cần đã qua',
    ...(coTh ? [coGia
      ? `đủ dùng = tồn ÷ tiêu hao theo giá trị${d.tonChot ? `, tồn chốt ${ngayNgan(d.tonChot)}` : ''}; "—" = nhóm không có tồn hoặc không tiêu hao${d.tonKhongNhom ? ` (${tien(d.tonKhongNhom)} tồn chưa gắn nhóm, không tính)` : ''}`
      : 'đủ dùng theo nhóm tính bằng tiền nên ghi "—" khi chưa có quyền xem giá; đủ dùng theo mã (cùng ĐVT) xem khi bấm nhóm',
    ] : []),
  ].join(' · ');
  return (
    <BangVatTu tieuDe={`${so(rows.length)} nhóm còn dòng chờ, xếp theo ${coGia ? 'giá trị chờ về' : 'số dòng'}${them}`} nguon={`mọi nhóm · ${so(demMa(f))} mã · bấm hàng để xem mã`} chuThich={`${giai}.`}
      dau={<NutXuat trong={!rows.length} xuat={() => xuatExcel(tenFile(tenXuat, c.homNay), cotNhomXuat(coGia, coTh, n => tenNhom(dsNhom, n)), rows, 'Theo nhóm')} />}
      cot={cot} dong={rows} khoa={r => r.n} tong={rows.length > 0} bam={r => moMa(tenNhom(dsNhom, r.n), r.ds)} />
  );
};

export default DatMua;
