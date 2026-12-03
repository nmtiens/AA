import React, { useMemo, useState } from 'react';
import type { MaPoV2, MuaV2, TongQuanV2 } from '../../../services/vtDatMuaApi';
import { ngayNam, ngayNgan, pt, so, soGon, thangNgan, ty } from '../../../utils/vatTuFormat';
import {
  BangTran, BangVatTu, ChuGiai, CotDonGian, CuaSo, DangTai, DuongNhieu, KhungBieuDo, LoiTai, MAU, NutChu, NutTab, TheSo, ThanhDonGian, ThanhO, VIZ,
  meo, urlVatTu, useTaiVatTu, type CotVt, type Mau,
} from '../chung';
import {
  NCC_DU_DONG, QUY_TOI_THIEU, TEN_BUOC, bienDongGia, traThemGia, chiSoQuy, cotDo, dungHanTruoc, giao12, giaoCuaNcc, giaoHaiKy, giaoTheoCot, giaoTheoNcc, giaoTheoThang,
  giuMa, hayMua, maCuaNcc, maCuaNhom, maKyTruoc, nhanCot, ngayCatChiSo, soVoi, tapTrung, tenNccNgan, tenQuy, thangMua, themKy, theoNcc, theoNhomMua, tongMua, tongTruoc, xepNhom,
  type GiaDong, type TraThemDong, type GiaoNcc, type LocMua, type NccDong, type NhomMua,
} from './mua';
import type { MaMua } from '../../../services/vtDatMuaApi';
import type { KyLoc } from '../chung/kyLoc';

// Khối Đặt mua 12 tháng (thiết kế lại 30/11/2026) — mỗi khối trả lời 1 câu: mua gì · NCC là ai · giao đúng hẹn · hay mua nhất · biến động giá.
// Màu: thanh theo nhóm / NCC / mã MỘT màu (VIZ.mot); 2 thước đo giao hàng MAU.dungHanPo + xám (kịp ngày cần là số phụ);
// đỏ / xanh lá chỉ cho trạng thái (giá tăng / giảm, NCC < 30% đúng hạn).

export interface MuaProps {
  d: MuaV2;
  /** Số theo tháng về của tong-quan (null khi chưa tải xong / lỗi) */
  tq: TongQuanV2 | null;
  l: LocMua;
  tenN: (n: string) => string;
  /** 'mọi nhóm' / 'nhóm …' / 'mã …' */
  pv: string;
  moNhom: (n: string) => void;
  /** loc = true: cửa sổ tính theo bộ lọc nhóm / mã (mở từ thanh NCC đặt mua); bảng giao (mọi nhóm) mở không lọc */
  moNcc: (i: number, loc?: boolean) => void;
  moMa: (ma: string, ten: string) => void;
  /** Kỳ đang lọc (chung/kyLoc) — chỉ dùng cho nhãn; số theo kỳ nằm ở d.ky (null = 12 tháng như cũ) */
  k: KyLoc | null;
}
/** Nhãn kỳ của số đang hiện: 'T10/2026' / '12 tháng' (số cũ đang tải lại vẫn khớp nhãn vì lấy theo d.ky) */
export const tenKy = (p: Pick<MuaProps, 'd' | 'k'>): string => {
  const y = p.d.ky;
  if (!y) return '12 tháng';
  return p.k && p.k.tu === y.tu && p.k.den === y.den ? p.k.nhan : `${ngayNam(y.tu)}–${ngayNam(y.den)}`;
};
export const tenKyTruoc = (p: Pick<MuaProps, 'd' | 'k'>): string => {
  const y = p.d.ky;
  if (!y) return '';
  return p.k && p.k.tu === y.tu && p.k.den === y.den ? p.k.nhanTruoc : `${ngayNam(y.truocTu)}–${ngayNam(y.truocDen)}`;
};
/** 'T10/2026 (01/10/26–31/10/26)' cho chú thích */
const doanKy = (p: Pick<MuaProps, 'd' | 'k'>): string => (p.d.ky ? `${tenKy(p)}: ${ngayNam(p.d.ky.tu)}–${ngayNam(p.d.ky.den)}` : '');
/** '+12% so T9/2026' — đổi so kỳ trước (không tô màu: tiền / số PO lên xuống không hẳn tốt hay xấu) */
const chuSo = (nay: number | null | undefined, truoc: number | null | undefined, ten: string, f: (v: number) => string): string => {
  if (truoc === null || truoc === undefined) return '';
  const d = soVoi(nay, truoc);
  return d === null ? `${ten}: ${f(truoc)}` : `${d > 0 ? '+' : d < 0 ? '−' : ''}${so(Math.abs(d), Math.abs(d) < 10 ? 1 : 0)}% so ${ten} (${f(truoc)})`;
};
/** Ngưỡng dòng về để tính % đúng hạn của 1 NCC: 12 tháng / kỳ dài 30 dòng; kỳ ≤ 92 ngày 10 dòng (30 dòng/quý thì gần như không NCC nào đủ) */
export const nguongNcc = (d: MuaV2): number => (d.ky && (Date.parse(d.ky.den) - Date.parse(d.ky.tu)) / 86_400_000 < 92 ? 10 : NCC_DU_DONG);
const Trong: React.FC<{ children: React.ReactNode }> = ({ children }) => <p className="py-8 text-center text-sm text-slate-500">{children}</p>;
/** Tiền triệu -> 'x tỷ' (dưới 1 tỷ: triệu) */
export const tienGon = (trieu: number | null | undefined): string =>
  trieu === null || trieu === undefined ? '—' : Math.abs(trieu) >= 1000 ? `${ty(trieu, Math.abs(trieu) >= 10000 ? 0 : 1)} tỷ` : `${so(trieu, Math.abs(trieu) < 10 ? 1 : 0)} triệu`;
/** Đơn giá đồng gọn: 1.974.700 -> '1,97 tr'; 85.000 -> '85 k' */
export const giaGon = (dong: number | null | undefined): string =>
  dong === null || dong === undefined ? '—' : Math.abs(dong) >= 1e6 ? `${so(dong / 1e6, 2)} tr` : Math.abs(dong) >= 1e3 ? `${so(dong / 1e3, Math.abs(dong) < 1e4 ? 1 : 0)} k` : `${so(dong)} đ`;
const tenNgan = (s: string, n = 34) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const pct0 = (v: number | null | undefined) => pt(v, 0);
const XAM_PHU = '#a3a3a3';

// ---------------------------------------------------------------------------
// 1. THẺ SỐ
// ---------------------------------------------------------------------------
export const TheMua: React.FC<{ p: MuaProps }> = ({ p }) => {
  const { d, l, tq } = p, t = tongMua(d, l), coLoc = l.nhom.length + l.ma.length > 0;
  const tt = d.coGia ? tapTrung(theoNcc(d, l)) : null;
  // Lọc kỳ: giao hàng lấy từ /v2/mua (theo ngày về trong kỳ); mặc định lấy tong-quan 12 tháng như cũ
  const hk = giaoHaiKy(d, l.nhom);
  const g = hk ? hk.nay : tq ? giao12(giaoTheoThang(tq, l.nhom)) : null;
  const tr = tongTruoc(d, l), ky = tenKy(p), kt = tenKyTruoc(p);
  const nhieuLan = d.ma.filter(r => (!l.nhom.length || l.nhom.includes(r[2])) && (!l.ma.length || l.ma.includes(r[0])) && r[4] >= 5).length;
  const tu = ngayNam(d.tu);
  const theoNgay = d.ky ? `theo ngày PR trong ${doanKy(p)}; so ${kt}` : `theo ngày PR từ ${tu}`;
  const soCu = (v: number | null | undefined) => (tr && v !== null && v !== undefined ? `${kt}: ${so(v)}` : undefined);
  return (
    <>
      {d.coGia
        ? <TheSo nhan={`Đặt mua ${ky}`} mau={VIZ.mot} so={tienGon(t.tien)}
          phu={<>{so(t.soPo)} PO{t.daNhan !== null && <> · đã nhận {tienGon(t.daNhan)}</>}</>} xh={tr ? chuSo(t.tien, tr.tien, kt, tienGon) : undefined}
          chuThich={`Giá trị đặt = SL yêu cầu × đơn giá của dòng có PO, ${theoNgay}${coLoc ? '' : ` (gồm ${so(d.tong.khongMaDong)} dòng chưa có mã SAP, ${tienGon(d.tong.khongMaTien)})`}. Đây là tiền đặt, chưa phải tiền đã chi; "đã nhận" = phần SL đã nhận × đơn giá.`} />
        : <TheSo nhan={`Đặt mua ${ky}`} mau={VIZ.mot} so={`${so(t.soPo)} PO`} phu={`${so(t.soDong)} dòng PR có PO`} xh={tr ? chuSo(t.soPo, tr.soPo, kt, v => `${so(v)} PO`) : undefined}
          chuThich={`Dòng có PO, ${theoNgay}. Tiền chỉ hiện khi có quyền xem giá.`} />}
      {d.coGia
        ? <TheSo nhan="Nhà cung cấp" mau={VIZ.mot} so={so(t.soNcc)} phu={tt?.top10 !== null && tt?.top10 !== undefined ? `10 NCC lớn nhất: ${pct0(tt.top10)} tiền` : ''}
          xh={soCu(tr?.soNcc)} chuThich={`Số NCC có PO trong ${d.ky ? doanKy(p) : '12 tháng'} (gộp theo mã NCC, theo ngày PR).${d.ky && coLoc ? ' Đang lọc nhóm / mã: không so kỳ trước.' : ''}`} />
        : <TheSo nhan="Dòng PR có PO" mau={VIZ.mot} so={so(t.soDong)} phu="Nhà cung cấp chỉ hiện khi có quyền xem giá" xh={tr && !l.ma.length ? soCu(tr.soDong) : undefined} />}
      <TheSo nhan="Đúng hạn PO" mau="dungHanPo" so={g ? pct0(g.pDung) : '…'}
        phu={g ? <span style={{ color: XAM_PHU }}>kịp ngày cần {pct0(g.pKip)}</span> : 'đang tải'}
        xh={hk && hk.truoc.pDung !== null ? `${kt}: ${pct0(hk.truoc.pDung)}` : undefined}
        chuThich={`Dòng về đủ ${d.ky ? `có ngày thực tế về trong ${doanKy(p)} (theo NGÀY VỀ, không theo ngày PR)` : 'trong 12 tháng'}${l.nhom.length ? ' (theo nhóm đang lọc)' : ''}${g ? ` (${so(g.coHan)} dòng)` : ''}: đúng hạn PO = ngày về ≤ hạn PO. Kịp ngày cần = ngày về ≤ ngày cần (số phụ, phần lớn do PR đặt sát ngày cần).`} />
      <TheSo nhan="Số mã đã mua" mau={VIZ.mot} so={so(t.soMa)} phu={`${so(nhieuLan)} mã mua từ 5 PO`} xh={soCu(tr?.soMa)}
        chuThich={`Mã SAP có PO trong ${d.ky ? doanKy(p) : '12 tháng'}. Dòng chưa có mã SAP không tính.`} />
    </>
  );
};

// ---------------------------------------------------------------------------
// 2. MUA GÌ
// ---------------------------------------------------------------------------
const TOP_NHOM = 10;
export const KhoiMuaGi: React.FC<{ p: MuaProps }> = ({ p }) => {
  const { d, l, tenN } = p;
  const [theo, datTheo] = useState<'tien' | 'po'>(d.coGia ? 'tien' : 'po');
  const k = d.coGia ? theo : 'po';
  const tat = useMemo(() => xepNhom(theoNhomMua(d, l), k), [d, l, k]);
  const [moHet, datMoHet] = useState(false);
  const tongTien = tat.reduce((s, x) => s + (x.tien ?? 0), 0), tongPo = tat.reduce((s, x) => s + x.soPo, 0);
  // Số PO không lọc: lấy tổng máy chủ (1 PO nhiều nhóm chỉ đếm 1 lần); % từng nhóm vẫn chia cho tổng theo nhóm
  const soPoTong = l.nhom.length || l.ma.length ? tongPo : d.tong.soPo;
  const top = tat.slice(0, TOP_NHOM);
  const w = (x: NhomMua) => (k === 'tien' ? (x.tien ?? 0) / 1000 : x.soPo);
  const ptCua = (x: NhomMua) => (k === 'tien' ? (tongTien ? ((x.tien ?? 0) / tongTien) * 100 : null) : tongPo ? (x.soPo / tongPo) * 100 : null);
  const t3 = top.slice(0, 3), pt3 = t3.reduce((s, x) => s + (ptCua(x) ?? 0), 0);
  const ten3 = t3.map(x => tenN(x.n).replace(/^\d+\s*/, '')).join(', ');
  const ky = tenKy(p), tr = tongTruoc(d, l), kt = tenKyTruoc(p);
  const soTruoc = !tr ? '' : k === 'tien' ? (tr.tien === null ? '' : ` (${kt}: ${tienGon(tr.tien)})`) : ` (${kt}: ${so(tr.soPo)} PO)`;
  const tieuDe = !tat.length ? `Không có PO nào trong ${ky} theo bộ lọc`
    : k === 'tien' ? `${ky} đặt mua ${tienGon(tongTien)}${soTruoc}${t3.length > 1 ? ` — ${ten3} chiếm ${pct0(pt3)}` : ''}`
      : `${ky} ${so(soPoTong)} PO${soTruoc}${top[0] ? ` — nhiều PO nhất: ${tenN(top[0].n).replace(/^\d+\s*/, '')} (${so(top[0].soPo)} PO)` : ''}`;
  const thang = thangMua(d, l), nay = d.homNay.slice(0, 7), buoc = d.ky?.buoc;
  const iDo = !thang ? -1 : d.ky ? cotDo(thang.length, !!p.k?.chuaHet && p.k.den === d.ky.den) : thang.findIndex(x => x.t === nay);
  return (
    <KhungBieuDo rong="c6" tieuDe={tieuDe}
      nguon={`${p.pv} · ${k === 'tien' ? 'tỷ đồng đặt mua' : 'số PO'} theo nhóm SAP · bấm nhóm xem mã`}
      chuThich={`Dòng có PO, theo ngày PR ${d.ky ? `trong ${doanKy(p)}; số kỳ trước (${kt}) tính cùng cách` : `từ ${ngayNam(d.tu)}`}.${k === 'po' ? ' Một PO có nhiều nhóm thì đếm ở mỗi nhóm.' : ''} Chữ bên phải: ${k === 'tien' ? 'tiền · % · số mã' : 'số PO · % · số mã'}.${d.ky && buoc !== 'm' ? ` Biểu đồ dưới chia theo ${TEN_BUOC[buoc ?? 'd']} vì kỳ ngắn (≤ 31 ngày: theo ngày; ≤ 92 ngày: theo tuần, tuần tính từ thứ Hai, tuần đầu bắt từ ngày đầu kỳ).` : ''}`}>
      {d.coGia && <div className="mb-1.5"><NutTab ds={[['tien', 'Theo tiền'], ['po', 'Theo số PO']]} chon={theo} onChon={datTheo} /></div>}
      {top.length ? <ThanhDonGian L={170} lop={[{ ten: k === 'tien' ? 'Tiền đặt' : 'Số PO', mau: VIZ.mot }]} dv={k === 'tien' ? 'tỷ' : 'PO'} f={v => soGon(v)}
        dong={top.map(x => ({ ...x, ten: tenN(x.n), v: [w(x)], phai: `${k === 'tien' ? tienGon(x.tien) : `${so(x.soPo)} PO`} · ${pct0(ptCua(x))} · ${so(x.soMa)} mã` }))}
        bam={x => p.moNhom(x.n)} /> : <Trong>Không có PO nào theo bộ lọc.</Trong>}
      {tat.length > TOP_NHOM && <div className="mt-1 text-sm"><NutChu onClick={() => datMoHet(true)}>Xem cả {so(tat.length)} nhóm</NutChu></div>}
      {thang && thang.some(x => (k === 'tien' ? x.tien : x.soPo)) && <>
        <div className="mt-3 text-xs font-semibold text-slate-500">Theo {TEN_BUOC[buoc ?? 'm']} PR ({k === 'tien' ? 'tỷ đồng' : 'số PO'})</div>
        <CotDonGian nhan={thang.map((x, i) => (d.ky ? nhanCot(x.t, buoc, i) : thangNgan(x.t)))} v={thang.map(x => (k === 'tien' ? (x.tien ?? 0) / 1000 : x.soPo))} mau={VIZ.mot} cao={190}
          dv={k === 'tien' ? 'tỷ' : 'PO'} f={v => (k === 'tien' ? `${so(v, v < 10 ? 1 : 0)} tỷ` : so(v))} net={iDo >= 0 ? [iDo] : []}
          moTa={`Tiền đặt mua theo ${TEN_BUOC[buoc ?? 'm']} PR`} />
      </>}
      {moHet && (
        <CuaSo tieuDe={`${so(tat.length)} nhóm SAP · ${ky}`} onDong={() => datMoHet(false)}>
          <BangTran<NhomMua> khoa={x => x.n} dong={tat} bam={x => p.moNhom(x.n)} cao="max-h-[70vh]"
            cot={[
              { ten: 'Nhóm', f: x => tenN(x.n), lop: 'max-w-[260px] truncate' },
              ...(d.coGia ? [{ ten: 'Tiền đặt', so: true, f: (x: NhomMua) => tienGon(x.tien) }] : []),
              { ten: 'Số PO', so: true, f: x => so(x.soPo) },
              { ten: 'Số mã', so: true, f: x => so(x.soMa) },
              { ten: 'Số dòng', so: true, f: x => so(x.soDong) },
            ]} />
        </CuaSo>
      )}
    </KhungBieuDo>
  );
};

// ---------------------------------------------------------------------------
// 3. NHÀ CUNG CẤP LÀ AI (chỉ khi có quyền giá)
// ---------------------------------------------------------------------------
const TOP_NCC = 15;
export const KhoiNccMua: React.FC<{ p: MuaProps }> = ({ p }) => {
  const { d, l } = p;
  const ds = useMemo(() => theoNcc(d, l), [d, l]);
  const tt = tapTrung(ds), tong = ds.reduce((s, x) => s + x.tien, 0), ky = tenKy(p);
  const tr = tongTruoc(d, l), soTruoc = tr?.soNcc !== null && tr?.soNcc !== undefined ? ` (${tenKyTruoc(p)}: ${so(tr.soNcc)})` : '';
  const ngoai = ds.filter(x => x.ngoai), tienNgoai = ngoai.reduce((s, x) => s + x.tien, 0);
  const top = ds.slice(0, TOP_NCC);
  return (
    <KhungBieuDo rong="c6"
      tieuDe={!ds.length ? `Không có NCC nào trong ${ky} theo bộ lọc` : tt.top10 !== null && ds.length > 10 ? `${so(ds.length)} NCC${soTruoc}, nhưng 10 NCC lớn nhất chiếm ${pct0(tt.top10)} tiền mua${d.ky ? ` ${ky}` : ''}` : `${so(ds.length)} NCC trong ${ky}${soTruoc}`}
      nguon={`${p.pv} · ${TOP_NCC} NCC nhiều tiền nhất · bấm NCC xem mã đã mua`}
      chuThich={`${d.ky ? `Dòng có PO theo ngày PR trong ${doanKy(p)}. ` : ''}Gộp theo mã NCC (phần trước dấu " - "). Chữ bên phải: tiền · nhóm chính (theo tiền) · số mã.${l.nhom.length || l.ma.length ? ' Đang lọc: chỉ cộng dòng có mã SAP thuộc bộ lọc.' : ''} NCC mã đầu 2 là nước ngoài.`}>
      {ds.length > 0 && (
        <p className="mb-1.5 text-sm text-slate-600">
          Top 5: <b className="text-slate-900">{pct0(tt.top5)}</b> · top 10: <b className="text-slate-900">{pct0(tt.top10)}</b> ·{' '}
          <b className="text-slate-900">{so(tt.soMoc)}</b> NCC chiếm 80% tiền
          {ngoai.length > 0 && tong > 0 && <> · nước ngoài {so(ngoai.length)} NCC, {pct0((tienNgoai / tong) * 100)} tiền</>}
        </p>
      )}
      {top.length ? <ThanhDonGian L={190} lop={[{ ten: 'Tiền đặt', mau: VIZ.mot }]} dv="tỷ" f={v => soGon(v)}
        dong={top.map((x: NccDong) => ({
          ...x, ten: x.ten, meo: `${x.ten}${x.ngoai ? ' (nước ngoài)' : ''} · ${so(x.soPo)} PO`, v: [x.tien / 1000],
          phai: `${tienGon(x.tien)} · ${x.nhom ? p.tenN(x.nhom).replace(/^(\d+)\s.*$/, 'nhóm $1') : '—'} · ${so(x.soMa)} mã`,
        }))}
        bam={x => p.moNcc(x.i, true)} /> : <Trong>Không có NCC nào theo bộ lọc.</Trong>}
    </KhungBieuDo>
  );
};

// ---------------------------------------------------------------------------
// 4. GIAO ĐÚNG HẸN
// ---------------------------------------------------------------------------
const CHU_GIAO = (ky: string) => `Mẫu = dòng về đủ có ngày thực tế về trong ${ky} (theo NGÀY VỀ, không theo ngày PR). Hạn PO = ngày dự kiến giao của PMH, lùi theo ngày ghi đầu Team PR note nếu muộn hơn (hạn đã điều chỉnh). `
  + `Dòng đã quá hạn mà chưa về không nằm trong mẫu nên % đúng hạn có thể cao hơn thực tế (đo 30/11: theo hạn PMH gốc 41%, tính cả dòng quá hạn chưa về là trễ 37%). `
  + 'Kịp ngày cần (xám) = về ≤ ngày cần; ngày cần trung vị chỉ cách ngày PR 8 ngày nên số này thấp chủ yếu vì PR đặt sát ngày, không hẳn lỗi NCC.';
export const KhoiGiao: React.FC<{ p: MuaProps }> = ({ p }) => {
  const { d, tq, l } = p;
  const hk = giaoHaiKy(d, l.nhom), ky = tenKy(p), kt = tenKyTruoc(p);
  if (!tq && !hk) {
    return <KhungBieuDo rong="c12" tieuDe="Giao đúng hẹn" nguon="đang tải số giao hàng theo tháng"><DangTai /></KhungBieuDo>;
  }
  // Lọc kỳ: cột theo tuần (kỳ ≤ 92 ngày) / tháng về trong kỳ từ /v2/mua; mặc định 12 tháng về của tong-quan
  const buoc = d.ky?.buocGiao ?? 'm';
  const thang = hk ? giaoTheoCot(d, l.nhom) : tq ? giaoTheoThang(tq, l.nhom) : [];
  const g = hk ? hk.nay : giao12(thang), homNay = tq?.homNay ?? d.homNay, nay = homNay.slice(0, 7);
  const cuoiThang = new Date(Date.UTC(Number(nay.slice(0, 4)), Number(nay.slice(5, 7)), 0)).getUTCDate();
  const iDo = hk && d.ky ? cotDo(thang.length, !!p.k?.chuaHet && p.k.den === d.ky.den)
    : Number(homNay.slice(8, 10)) < cuoiThang ? thang.findIndex(x => x.t === nay) : -1;
  const du = thang.filter((x, i) => i !== iDo && x.pDung !== null), cuoi = du[du.length - 1], truoc = du[du.length - 2];
  const doiCuoi = cuoi && truoc && cuoi.pDung !== null && truoc.pDung !== null ? cuoi.pDung - truoc.pDung : null;
  const tenCot = (t: string) => (buoc === 'w' ? `tuần ${nhanCot(t, 'w')}` : `tháng ${Number(t.slice(5, 7))}`);
  const tieuDe = g.pDung === null ? `Chưa có dòng về đủ trong ${ky}`
    : hk ? `${ky}: ${pct0(g.pDung)} dòng về đúng hạn PO${hk.truoc.pDung !== null ? ` (${kt}: ${pct0(hk.truoc.pDung)})` : ''}, kịp ngày cần ${pct0(g.pKip)}`
      : `${pct0(g.pDung)} dòng về đúng hạn PO, kịp ngày cần chỉ ${pct0(g.pKip)}${cuoi ? ` — ${tenCot(cuoi.t)} ${doiCuoi !== null && Math.abs(doiCuoi) >= 3 ? (doiCuoi < 0 ? 'xuống' : 'lên') : ''} ${pct0(cuoi.pDung)}`.replace(/\s+/g, ' ') : ''}`;
  const nhan = thang.map(x => (hk ? nhanCot(x.t, buoc) : thangNgan(x.t)));
  const nguong = nguongNcc(d);
  const ncc = d.coGia ? giaoTheoNcc(d, nguong) : [];
  const maxTien = ncc.reduce((m, x) => Math.max(m, x.tien), 0);
  const cot: CotVt<GiaoNcc>[] = [
    { ten: 'NCC', f: x => <span {...meo(x.ten)}>{x.ten}</span>, lop: 'max-w-[200px] truncate' },
    {
      ten: 'Đúng hạn PO', so: true,
      f: x => <span className="inline-flex items-center justify-end"><b style={x.pDung !== null && x.pDung < 30 ? { color: VIZ.xau } : undefined}>{pct0(x.pDung)}</b><ThanhO v={x.pDung ?? 0} max={100} mau={VIZ.mot} /></span>,
    },
    { ten: <>Trễ trung vị<br />(ngày)</>, so: true, f: x => (x.tre === null ? '—' : so(x.tre, x.tre % 1 ? 1 : 0)) },
    ...(d.ky ? [{
      ten: <span {...meo(`Đúng hạn PO ${kt}`)}>Đúng hạn<br />kỳ trước</span>, so: true,
      f: (x: GiaoNcc) => { const v = dungHanTruoc(d, x.i); return v === null ? '—' : pct0(v); },
    }] : []),
    { ten: 'Dòng về', so: true, f: x => so(x.c) },
    { ten: 'Tiền đặt', so: true, f: x => <span {...meo(maxTien ? `${pct0((x.tien / maxTien) * 100)} so với NCC lớn nhất` : null)}>{tienGon(x.tien)}</span> },
  ];
  const duong = (
    <DuongNhieu nhan={nhan} min={0} max={100} cao={260} f={v => pct0(v)} dangDo={iDo >= 0 ? iDo : undefined}
      chuoi={[
        { ten: 'Đúng hạn PO', mau: 'dungHanPo' as Mau, v: thang.map(x => x.pDung) },
        { ten: 'Kịp ngày cần', mau: '#c7c5bd', v: thang.map(x => x.pKip) },
      ]}
      moTa={`% dòng về đúng hạn PO và kịp ngày cần theo ${TEN_BUOC[buoc]} về`} />
  );
  return (
    <KhungBieuDo rong="c12" tieuDe={tieuDe}
      nguon={`${l.nhom.length ? p.pv : 'mọi nhóm'} · % dòng về đủ theo ${TEN_BUOC[buoc]} về${d.coGia ? ` · bảng: NCC có từ ${nguong} dòng về, mọi nhóm, xếp theo tiền` : ''}`}
      chuThich={`${CHU_GIAO(d.ky ? doanKy(p) : '12 tháng')} ${buoc === 'w' ? 'Tuần' : 'Tháng'} dưới 20 dòng về không vẽ %.${d.ky ? ` Kỳ trước (${kt}) tính cùng cách.${buoc === 'w' ? ' Chia theo tuần vì kỳ ≤ 92 ngày (1 ngày thường dưới 20 dòng về).' : ''}${nguong < NCC_DU_DONG ? ` Kỳ ngắn nên bảng NCC hạ ngưỡng xuống ${nguong} dòng về.` : ''}` : ''}${d.coGia ? ' Bảng: chữ đỏ khi dưới 30%; bấm NCC xem mã đã mua.' : ''}`}
      chuGiai={<ChuGiai muc={[[MAU.dungHanPo, 'Đúng hạn PO (số chính)'], ['#c7c5bd', 'Kịp ngày cần']]} />}>
      {d.coGia ? (
        <div className="grid grid-cols-12 gap-4">
          <div className="col-span-12 lg:col-span-5">{duong}</div>
          <div className="col-span-12 lg:col-span-7">
            {ncc.length ? <BangTran<GiaoNcc> khoa={x => x.i} dong={ncc} cot={cot} bam={x => p.moNcc(x.i)} cao="max-h-[300px]" />
              : <Trong>Chưa NCC nào có {nguong} dòng về trong {ky}.</Trong>}
          </div>
        </div>
      ) : duong}
    </KhungBieuDo>
  );
};

// ---------------------------------------------------------------------------
// 5. HAY MUA NHẤT
// ---------------------------------------------------------------------------
export const KhoiHayMua: React.FC<{ p: MuaProps }> = ({ p }) => {
  const { d, l } = p;
  const [theo, datTheo] = useState<'po' | 'tien'>('po');
  const k = d.coGia ? theo : 'po';
  const ds = useMemo(() => hayMua(d, l, k), [d, l, k]);
  const max = ds.reduce((m, r) => Math.max(m, k === 'po' ? r[4] : r[8] ?? 0), 0);
  const dauPo = useMemo(() => hayMua(d, l, 'po', 1)[0], [d, l]), dauTien = useMemo(() => (d.coGia ? hayMua(d, l, 'tien', 1)[0] : undefined), [d, l]);
  const truoc = useMemo(() => maKyTruoc(d), [d]), ky = tenKy(p), kt = tenKyTruoc(p);
  const tieuDe = !dauPo ? 'Không có mã nào theo bộ lọc'
    : `Mua thường nhất: ${tenNgan(dauPo[1], 30)} (${so(dauPo[4])} PO)${dauTien && dauTien[0] !== dauPo[0] ? `; tốn tiền nhất: ${tenNgan(dauTien[1], 30)} (${tienGon(dauTien[8])})` : ''}`;
  const cot: CotVt<MaMua>[] = [
    { ten: 'Vật tư', f: r => <span {...meo(`${r[1]} · mã ${r[0]} · nhóm ${p.tenN(r[2])}`)}>{r[1]}</span>, lop: 'max-w-[210px] truncate' },
    { ten: 'Số PO', so: true, f: r => <span className="inline-flex items-center justify-end">{so(r[4])}{k === 'po' && <ThanhO v={r[4]} max={max} mau={VIZ.mot} />}</span> },
    ...(d.coGia ? [{ ten: 'Tiền đặt', so: true, f: (r: MaMua) => <span className="inline-flex items-center justify-end">{tienGon(r[8])}{k === 'tien' && <ThanhO v={r[8] ?? 0} max={max} mau={VIZ.mot} />}</span> }] : []),
    ...(d.ky ? [{
      ten: <span {...meo(`Số PO ${kt}`)}>PO<br />kỳ trước</span>, so: true, f: (r: MaMua) => { const x = truoc.get(r[0]); return x ? so(x[0]) : '—'; },
    }] : []),
    { ten: 'Số CT', so: true, f: r => so(r[6]) },
    ...(d.coGia ? [
      { ten: 'Số NCC', so: true, f: (r: MaMua) => so(r[7]) },
      { ten: <>Đơn giá<br />gần nhất</>, so: true, f: (r: MaMua) => <span {...meo(r[10] === null ? null : `${so(r[10])} đ/${r[3] || 'ĐVT'}`)}>{giaGon(r[10])}{r[3] ? <span className="text-slate-400">/{r[3]}</span> : ''}</span> },
    ] : []),
  ];
  return (
    <BangVatTu<MaMua> rong="c6" tieuDe={tieuDe}
      nguon={`${p.pv} · 15 mã ${k === 'po' ? 'nhiều PO nhất' : 'nhiều tiền nhất'} trong ${ky} · bấm mã xem các lần mua`}
      chuThich={`${d.ky ? `Theo ngày PR trong ${doanKy(p)}; cột "PO kỳ trước" = số PO ${kt} của mã ở kỳ trước ("—" = không mua). ` : ''}Đếm số PO (một PO tách nhiều dòng PR vẫn tính 1 lần). Số PO = mua thường xuyên (đáng ký hợp đồng khung / giữ tồn an toàn); tiền = tốn tiền nhất (đáng đàm phán giá). Đơn giá gần nhất = giá bình quân của PO cuối${d.ky ? ' trong kỳ' : ''}. Dòng chưa có mã SAP không xếp.`}
      dau={d.coGia ? <NutTab ds={[['po', 'Theo số PO'], ['tien', 'Theo tiền']]} chon={theo} onChon={datTheo} /> : undefined}
      cot={cot} dong={ds} khoa={r => r[0]} bam={r => p.moMa(r[0], r[1])} trong="Không có mã nào theo bộ lọc." />
  );
};

// ---------------------------------------------------------------------------
// 6a. BIẾN ĐỘNG GIÁ THEO MÃ (chỉ khi có quyền giá)
// ---------------------------------------------------------------------------
const MAU_TANG = VIZ.xau, MAU_GIAM = VIZ.tot;
export const KhoiGiaMa: React.FC<{ p: MuaProps }> = ({ p }) => {
  const { d, l } = p;
  const [cung, datCung] = useState<'tat' | 'cung' | 'them'>('tat');
  const g = useMemo(() => bienDongGia(d, l, cung === 'cung'), [d, l, cung]);
  const tab = <NutTab ds={[['tat', 'Tất cả'], ['cung', d.ky ? 'Cùng NCC 2 kỳ' : 'Cùng NCC đầu – cuối'], ['them', 'Trả thêm so giá thấp nhất']]} chon={cung} onChon={datCung} />;
  if (cung === 'them') return <BangTraThem p={p} tab={tab} />;
  const dau = g.ds[0], ky = tenKy(p), kt = tenKyTruoc(p), coKy = !!d.ky;
  const tieuDe = !g.ds.length ? (coKy ? `Chưa có mã nào mua ở cả ${ky} và ${kt}` : 'Chưa có mã nào mua từ 3 PO trong 12 tháng')
    : coKy ? `${ky} so ${kt}: ${so(g.tang)} mã tăng giá, ${so(g.giam)} mã giảm${dau ? ` — tác động lớn nhất: ${tenNgan(dau.r[1], 26)} ${dau.pt > 0 ? '+' : ''}${so(dau.pt, 0)}%` : ''}`
    : `${so(g.tang)} mã tăng giá, ${so(g.giam)} mã giảm${dau ? ` — tác động lớn nhất: ${tenNgan(dau.r[1], 26)} ${dau.pt > 0 ? '+' : ''}${so(dau.pt, 0)}% (${dau.tacDong > 0 ? '+' : '−'}${tienGon(Math.abs(dau.tacDong))})` : ''}`;
  const cot: CotVt<GiaDong>[] = [
    {
      ten: 'Vật tư', lop: 'max-w-[220px]',
      f: x => (
        <span className="block min-w-0">
          <span className="block truncate" {...meo(`${x.r[1]} · mã ${x.r[0]}`)}>{x.r[1]}</span>
          <span className="block text-xs text-slate-500">{so(x.soDot)} {coKy ? 'PO trong kỳ' : 'đợt'} · {so(x.soNcc)} NCC{x.doiNcc ? ' · đổi NCC' : ''}</span>
        </span>
      ),
    },
    {
      ten: 'Đổi', so: true,
      f: x => <b style={{ color: x.pt > 2 ? MAU_TANG : x.pt < -2 ? MAU_GIAM : undefined }}>{x.pt > 0 ? '+' : ''}{so(x.pt, Math.abs(x.pt) < 10 ? 1 : 0)}%</b>,
    },
    { ten: coKy ? <>Giá kỳ trước → kỳ</> : <>Giá đầu → cuối</>, so: true, f: x => <span {...meo(`${ngayNam(x.dDau)}: ${so(x.dau)} đ → ${ngayNam(x.dCuoi)}: ${so(x.cuoi)} đ/${x.r[3] || 'ĐVT'} (thấp nhất ${so(x.lo)}, cao nhất ${so(x.hi)})`)}>{giaGon(x.dau)} → {giaGon(x.cuoi)}</span> },
    { ten: <>Tác động<br />(SL {coKy ? 'trong kỳ' : '12 tháng'})</>, so: true, f: x => <span style={{ color: x.tacDong > 0 ? MAU_TANG : x.tacDong < 0 ? MAU_GIAM : undefined }}>{x.tacDong > 0 ? '+' : x.tacDong < 0 ? '−' : ''}{tienGon(Math.abs(x.tacDong))}</span> },
  ];
  return (
    <BangVatTu<GiaDong> rong="c6" tieuDe={tieuDe}
      nguon={`${p.pv} · ${so(g.ds.length)} mã ${coKy ? `mua ở cả ${ky} và ${kt}` : 'mua từ 3 PO'}, xếp theo tác động tiền · bấm mã xem giá từng PO`}
      chuThich={`${coKy
        ? `Theo ngày PR. Giá kỳ = Σ thành tiền ÷ Σ SL của các PO của mã trong ${doanKy(p)}; giá kỳ trước tính cùng cách trong ${kt}. Đổi = giá kỳ so giá kỳ trước (±2% coi là giữ giá). Tác động = (giá kỳ − giá kỳ trước) × SL đặt trong kỳ, chỉ để tham khảo. Chỉ mã có PO ở cả 2 kỳ (12 tháng thì khác: đợt cuối so đợt đầu, cần từ 3 PO — kỳ ngắn hiếm mã đủ). "Đổi NCC" = NCC nhiều tiền nhất 2 kỳ khác nhau.`
        : 'Đợt = 1 PO của mã; giá đợt = thành tiền ÷ SL trong PO, mốc = ngày PR nhỏ nhất của PO. Đổi = giá đợt cuối so với đợt đầu trong 12 tháng (±2% coi là giữ giá). Tác động = (giá cuối − giá đầu) × SL đặt 12 tháng, chỉ để tham khảo.'} Đã bỏ ${so(g.boKinh)} mã nhóm 110 Kính (giá theo tấm, phụ thuộc kích thước) và ${so(g.boTiLe)} mã giá cuối lệch quá 3 lần giá đầu (nghi sai ĐVT / giá)${g.boNcc ? `, ${so(g.boNcc)} mã đổi NCC` : ''}. Giá đổi khi đổi NCC hoặc đổi cỡ lô (vd đá nhập khẩu lô nhỏ đắt hơn lô lớn trong nước) không hẳn là giá thị trường đổi — chọn "Cùng NCC" để chỉ xem mã có NCC ${coKy ? 'chính 2 kỳ giống nhau' : 'đợt đầu = đợt cuối'}.`}
      dau={tab}
      cot={cot} dong={g.ds} khoa={x => x.i} bam={x => p.moMa(x.r[0], x.r[1])} dot={30} cao="max-h-[520px]" trong="Không có mã nào theo bộ lọc." />
  );
};

/** Tab "Trả thêm": cùng một mã, các PO giá cao hơn PO rẻ nhất trả thêm bao nhiêu (chuyển từ Danh mục 03/12/2026 để theo kỳ lọc) */
const BangTraThem: React.FC<{ p: MuaProps; tab: React.ReactNode }> = ({ p, tab }) => {
  const { d, l } = p;
  const t = useMemo(() => traThemGia(d, l), [d, l]);
  const coKy = !!d.ky, ky = tenKy(p), max = t.ds[0]?.them ?? 0;
  const trong = coKy ? `trong ${ky}` : 'trong 12 tháng';
  const cot: CotVt<TraThemDong>[] = [
    {
      ten: 'Vật tư', lop: 'max-w-[240px]',
      f: x => (
        <span className="block min-w-0">
          <span className="block truncate" {...meo(`${x.r[1]} · mã ${x.r[0]}`)}>{x.r[1]}</span>
          <span className="block text-xs text-slate-500">{so(x.soPo)} PO {coKy ? 'trong kỳ' : '12 tháng'} · SL {soGon(x.sl)} {x.r[3]}</span>
        </span>
      ),
    },
    { ten: 'Trả thêm', so: true, f: x => <span className="inline-flex items-center justify-end">{tienGon(x.them)}<ThanhO v={x.them} max={max} mau={VIZ.xau} /></span> },
    {
      ten: <>Giá thấp → cao</>, so: true, lop: 'whitespace-nowrap',
      f: x => (
        <span className="block" {...meo(`Thấp nhất ${so(x.lo)} đ, cao nhất ${so(x.hi)} đ/${x.r[3] || 'ĐVT'}`)}>
          {giaGon(x.lo)} → {giaGon(x.hi)}<span className="block text-xs text-slate-500">cao gấp {so(x.hi / x.lo, 1)} lần</span>
        </span>
      ),
    },
  ];
  return (
    <BangVatTu<TraThemDong> rong="c6"
      tieuDe={t.ds.length ? `${so(t.ds.length)} mã trả thêm ${tienGon(t.tong)} so với giá thấp nhất ${trong}` : `Không có mã nào trả giá chênh ≥ 20% ${trong}`}
      nguon={`${p.pv} · mã từ 2 PO ${trong}, xếp theo tiền trả thêm · bấm mã xem giá từng PO`}
      chuThich={`Giá 1 PO = thành tiền ÷ SL của mã trong PO (theo ngày PR${coKy ? `, chỉ PO trong ${doanKy(p)}` : ''}). Trả thêm = tổng tiền các PO − giá PO rẻ nhất × tổng SL, tức số tiền sẽ đỡ nếu mọi PO đều mua được giá thấp nhất. Chỉ tính mã có giá cao nhất từ 1,2 đến 3 lần giá thấp nhất (chênh dưới 20% coi như cùng giá; trên 3 lần nghi sai ĐVT / giá). Đã bỏ ${so(t.boKinh)} mã nhóm 110 Kính (giá theo tấm, phụ thuộc kích thước). Giá thấp nhất có thể là lô lớn, NCC khác hoặc quy cách khác dưới cùng mã — chỉ để tìm chỗ đáng xem lại, không phải số tiền chắc chắn đỡ được.`}
      dau={tab}
      cot={cot} dong={t.ds} khoa={x => x.i} bam={x => p.moMa(x.r[0], x.r[1])} dot={30} cao="max-h-[520px]" trong="Không có mã nào theo bộ lọc." />
  );
};

// ---------------------------------------------------------------------------
// 6b. CHỈ SỐ GIÁ THEO QUÝ (6 nhóm lớn, small multiples 1 màu)
// ---------------------------------------------------------------------------
export const KhoiChiSoGia: React.FC<{ p: MuaProps }> = ({ p }) => {
  const { d } = p;
  const c = chiSoQuy(d, ngayCatChiSo(d));
  if (!c) return null;
  const nhan = c.quy.map(tenQuy);
  const tat = c.nhom.flatMap(x => x.v.filter((v): v is number => v !== null));
  const lo = tat.length ? Math.floor(Math.min(95, ...tat) / 5) * 5 : 80, hi = tat.length ? Math.ceil(Math.max(105, ...tat) / 5) * 5 : 120;
  const doi = c.nhom.filter(x => x.doi !== null && Math.abs(x.doi) >= 5).sort((a, b) => Math.abs(b.doi as number) - Math.abs(a.doi as number));
  const tenG = (n: string) => p.tenN(n).replace(/^\d+\s*/, '');
  const quyDu = c.iDo >= 0 ? c.quy[c.iDo - 1] : c.quy[c.quy.length - 1];
  const tieuDe = !tat.length ? 'Chưa đủ PO để tính giá theo quý'
    : doi.length ? `Giá ${doi.slice(0, 2).map(x => `${tenG(x.n)} ${(x.doi as number) > 0 ? 'tăng' : 'giảm'} ${so(Math.abs(x.doi as number), 0)}%`).join(', ')} sau 1 năm (tới ${quyDu ? tenQuy(quyDu) : ''})${doi.length > 2 ? `, thêm ${doi.length - 2} nhóm đổi trên 5%` : ''}`
      : `Giá 6 nhóm lớn đi ngang: đổi dưới 5% sau 1 năm (tới ${quyDu ? tenQuy(quyDu) : ''})`;
  return (
    <KhungBieuDo rong="c12" tieuDe={tieuDe} nguon={`6 nhóm nhiều tiền · chỉ số giá theo quý (100 = giá trung vị của mã trong 8 quý${d.ky ? ` tới ${tenQuy(c.quy[c.quy.length - 1])} — quý chứa ngày cuối ${tenKy(p)}; chuỗi xu hướng nên không cắt theo kỳ` : ''})`}
      chuThich={`Mỗi PO của mã: giá ÷ giá trung vị của chính mã đó trong 8 quý, bình quân theo tiền rồi ×100 — 100 là mức thường, 105 là đắt hơn 5%. Chỉ mã có từ 2 PO, bỏ PO lệch quá 3 lần trung vị. Quý dưới ${QUY_TOI_THIEU} PO không vẽ. Quý đang chạy${d.ky ? ' hoặc bị cắt ở ngày cuối kỳ (chưa đủ quý)' : ''} nét đứt, không dùng để so. So "sau 1 năm" = quý đủ cuối so với cùng quý năm trước. Không làm theo tháng vì mỗi nhóm mỗi tháng quá ít PO. Nhóm 111 Đá đổi giá thường do đổi NCC / quy cách.`}>
      <div className="grid grid-cols-1 gap-x-5 gap-y-3 sm:grid-cols-2 lg:grid-cols-3">
        {c.nhom.map(x => (
          <div key={x.n} className="min-w-0">
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <b className="truncate text-slate-800">{p.tenN(x.n)}</b>
              <span className="shrink-0 text-xs text-slate-500">{x.doi === null ? 'chưa đủ số' : `1 năm: ${x.doi > 0 ? '+' : ''}${so(x.doi, 1)}%`}</span>
            </div>
            {x.v.some(v => v !== null)
              ? <DuongNhieu nhan={nhan} chuoi={[{ ten: 'Chỉ số giá', mau: VIZ.mot, v: x.v }]} min={lo} max={hi} cao={140} f={v => so(v, 0)}
                dangDo={c.iDo >= 0 && x.v[c.iDo] !== null ? c.iDo : undefined} moTa={`Chỉ số giá ${p.tenN(x.n)} theo quý`} />
              : <Trong>Chưa đủ PO.</Trong>}
          </div>
        ))}
      </div>
    </KhungBieuDo>
  );
};

// ---------------------------------------------------------------------------
// CỬA SỔ
// ---------------------------------------------------------------------------
export const CuaSoNhomMua: React.FC<{ p: MuaProps; n: string; onDong: () => void }> = ({ p, n, onDong }) => {
  const { d } = p;
  const [theo, datTheo] = useState<'tien' | 'po'>(d.coGia ? 'tien' : 'po');
  const ds = maCuaNhom(d, n, d.coGia ? theo : 'po');
  const tong = d.nhom.find(x => x[0] === n);
  return (
    <CuaSo lon tieuDe={`${p.tenN(n)} · mã mua nhiều nhất ${tenKy(p)}`} onDong={onDong}
      phu={<div className="flex flex-wrap items-center justify-between gap-2">
        <span>{tong ? <>{so(tong[3])} mã · {so(tong[2])} PO{d.coGia && <> · {tienGon(tong[1])}</>}</> : ''} · 30 mã đầu · bấm mã xem các lần mua</span>
        {d.coGia && <NutTab ds={[['tien', 'Theo tiền'], ['po', 'Theo số PO']]} chon={theo} onChon={datTheo} />}
      </div>}>
      <BangTran<MaMua> khoa={r => r[0]} dong={ds} bam={r => p.moMa(r[0], r[1])} cao="max-h-full"
        cot={[
          { ten: 'Mã', f: r => r[0] },
          { ten: 'Vật tư', f: r => <span {...meo(r[1])}>{r[1]}</span>, lop: 'max-w-[280px] truncate' },
          { ten: 'ĐVT', f: r => r[3] },
          { ten: 'Số PO', so: true, f: r => so(r[4]) },
          { ten: 'SL đặt', so: true, f: r => so(r[9], r[9] % 1 ? 1 : 0) },
          ...(d.coGia ? [
            { ten: 'Tiền đặt', so: true, f: (r: MaMua) => tienGon(r[8]) },
            { ten: 'NCC chính', f: (r: MaMua) => (r[11] === null ? '—' : tenNccNgan(d.ncc[r[11]]?.[1] ?? '')), lop: 'max-w-[200px] truncate' },
          ] : []),
        ]} />
    </CuaSo>
  );
};

export const CuaSoNccMua: React.FC<{ p: MuaProps; i: number; locTheo?: boolean; onDong: () => void }> = ({ p, i, locTheo = false, onDong }) => {
  // 02/12/2026: đang lọc nhóm / mã thì bảng + số đầu cửa sổ chỉ tính mã thuộc bộ lọc (khớp thanh vừa bấm, cùng cách cộng theoNcc);
  // tổng mọi nhóm ghi phụ; % giao không tách theo nhóm nên ghi "mọi nhóm". Chỉ lọc khi mở từ thanh NCC (locTheo) —
  // bảng giao NCC là mọi nhóm nên mở từ đó giữ số mọi nhóm cho khớp dòng vừa bấm
  const { d, l } = p, x = d.ncc[i], g = giaoCuaNcc(d, i), coLoc = locTheo && (l.nhom.length > 0 || l.ma.length > 0);
  const ds = maCuaNcc(d, i).filter(y => !coLoc || giuMa(y.r, l));
  if (!x) return null;
  const tienLoc = ds.reduce((s, y) => s + y.tien, 0), poLoc = ds.reduce((s, y) => s + y.soPo, 0);
  return (
    <CuaSo lon tieuDe={`${tenNccNgan(x[1])} · ${tenKy(p)}`} onDong={onDong}
      phu={<span>
        {coLoc ? <>{tienGon(tienLoc)} · {so(poLoc)} PO · {so(ds.length)} mã thuộc bộ lọc <span style={{ color: XAM_PHU }}>(mọi nhóm: {tienGon(x[2])} · {so(x[4])} mã — bỏ lọc để xem đủ)</span></>
          : <>{tienGon(x[2])} · {so(x[3])} PO · {so(x[4])} mã</>}
        {g && g.c > 0 && <> · về đủ {so(g.c)} dòng{coLoc ? ' (mọi nhóm)' : ''}: đúng hạn PO <b style={g.pDung !== null && g.pDung < 30 ? { color: VIZ.xau } : undefined}>{pct0(g.pDung)}</b>
          <span style={{ color: XAM_PHU }}> (kịp ngày cần {pct0(g.pKip)})</span>{g.tre !== null && <>, dòng trễ trung vị {so(g.tre, g.tre % 1 ? 1 : 0)} ngày</>}
          {g.c < nguongNcc(d) && <span className="text-slate-500"> — dưới {nguongNcc(d)} dòng, % chỉ tham khảo</span>}</>}
        {' '}· bấm mã xem các lần mua
      </span>}>
      <BangTran<{ r: MaMua; soPo: number; tien: number }> khoa={y => y.r[0]} dong={ds} bam={y => p.moMa(y.r[0], y.r[1])} cao="max-h-full"
        cot={[
          { ten: 'Mã', f: y => y.r[0] },
          { ten: 'Vật tư', f: y => <span {...meo(y.r[1])}>{y.r[1]}</span>, lop: 'max-w-[300px] truncate' },
          { ten: 'Nhóm', f: y => p.tenN(y.r[2]), lop: 'max-w-[160px] truncate' },
          { ten: 'Số PO', so: true, f: y => so(y.soPo) },
          { ten: 'Tiền đặt', so: true, f: y => tienGon(y.tien) },
          { ten: 'Đơn giá gần nhất', so: true, f: y => `${giaGon(y.r[10])}${y.r[3] ? `/${y.r[3]}` : ''}` },
        ]} trong={coLoc ? `NCC không có mã thuộc bộ lọc trong ${tenKy(p)}.` : `NCC không có mã SAP nào trong ${tenKy(p)}.`} />
    </CuaSo>
  );
};

/** Lịch sử giá 1 mã: mọi PO trong 8 quý (đường giá theo ngày PR + bảng). Không quyền giá: chỉ ngày, PO, SL, hạn, về */
export const CuaSoGiaMa: React.FC<{ ma: string; ten: string; onDong: () => void; k?: KyLoc | null }> = ({ ma, ten, onDong, k = null }) => {
  const { du, dangTai, loi, taiLai } = useTaiVatTu<MaPoV2>(themKy(urlVatTu('v2/ma-po', { ma }), k));
  const x = du && du.ma === ma ? du : null;
  // Lọc kỳ: PO 8 quý tới quý cuối kỳ (gồm kỳ trước); cột Kỳ đánh dấu PO trong kỳ / kỳ trước
  const ky = x?.ky, laKy = (d: string) => (!ky ? '' : d >= ky.tu && d <= ky.den ? 'kỳ' : d >= ky.truocTu && d <= ky.truocDen ? 'kỳ trước' : '');
  const coGia = !!x?.coGia, gia = x ? x.po.filter(p => p[4] !== null) : [];
  const lo = gia.length ? Math.min(...gia.map(p => p[4] as number)) : 0, hi = gia.length ? Math.max(...gia.map(p => p[4] as number)) : 0;
  return (
    <CuaSo lon tieuDe={`${ma} · ${x?.ten ?? ten}`} onDong={onDong}
      phu={x ? <span>{so(x.po.length)} PO từ {ngayNam(x.tu)}{x.den ? ` tới ${ngayNam(x.den)}` : ''}{coGia && gia.length > 1 ? ` · giá ${giaGon(lo)} – ${giaGon(hi)}/${x.dvt || 'ĐVT'}` : ''} · giá PO = thành tiền ÷ SL, mốc = ngày PR đầu của PO</span> : undefined}>
      {loi ? <LoiTai chu={loi} onThuLai={taiLai} /> : !x || dangTai ? <DangTai /> : (
        <>
          {coGia && gia.length > 1 && (
            <div className="mb-3">
              <DuongNhieu nhan={gia.map(p => ngayNgan(p[0]))} chuoi={[{ ten: 'Đơn giá', mau: VIZ.mot, v: gia.map(p => p[4]) }]} cao={220}
                min={Math.max(0, lo - (hi - lo) * 0.2)} f={v => giaGon(v)} moTa={`Đơn giá từng PO của mã ${ma}`} />
            </div>
          )}
          <BangTran khoa={p => p[1]} dong={[...x.po].reverse()} cao="max-h-[50vh]" trong={`Mã không có PO nào trong 8 quý${x.den ? ` tới ${ngayNam(x.den)}` : ''}.`}
            cot={[
              { ten: 'Ngày PR', f: p => ngayNam(p[0]), lop: 'whitespace-nowrap' },
              ...(ky ? [{ ten: 'Kỳ', f: (p: MaPoV2['po'][number]) => { const t = laKy(p[0]); return t === 'kỳ' ? <b>{t}</b> : t; }, lop: 'whitespace-nowrap' }] : []),
              { ten: 'Số PO', f: p => p[1] },
              ...(coGia ? [{ ten: 'NCC', f: (p: MaPoV2['po'][number]) => <span {...meo(p[2])}>{p[2] ? tenNccNgan(p[2]) : '—'}</span>, lop: 'max-w-[200px] truncate' }] : []),
              { ten: 'SL', so: true, f: p => `${so(p[3], p[3] % 1 ? 2 : 0)} ${x.dvt}` },
              ...(coGia ? [{ ten: 'Đơn giá (đ)', so: true, f: (p: MaPoV2['po'][number]) => (p[4] === null ? '—' : so(p[4])) }] : []),
              { ten: 'Công trình', f: p => p[8] || '—', lop: 'max-w-[160px] truncate' },
              { ten: 'Hạn PO', f: p => ngayNam(p[6]), lop: 'whitespace-nowrap' },
              { ten: 'Về đủ', f: p => (p[5] ? <span style={p[6] && p[5] > p[6] ? { color: VIZ.xau } : undefined}>{ngayNam(p[5])}</span> : '—'), lop: 'whitespace-nowrap' },
            ]} />
        </>
      )}
    </CuaSo>
  );
};
