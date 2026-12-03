import React from 'react';
import type { TongQuanV2 } from '../../../services/vtDatMuaApi';
import { ngayNam, ngayNgan, pt, so, ty } from '../../../utils/vatTuFormat';
import { BangVatTu, ChuGiai, CotChong, KhungBieuDo, MAU, ThanhDonGian, VIZ, meo, NutChu, type BoLocVatTu, type CotVt, type Mau } from '../chung';
import {
  TEN_TT, TUAN_VE, dongGap, ketBaoLau, laCongTrinh, laQuaCan, locGap, sapVe, tenCt, tenNcc, tongGt, type Dong,
} from './xuLy';

// Các khối theo dõi dòng chờ của view 2 Đặt – Mua (27/11/2026): gấp gì · kẹt bao lâu · sắp về gì. Từ 30/11 nằm cuối trang;
// thẻ số / NCC giao trễ / xu hướng / ma trận nhiệt nhóm × tháng đã bỏ (thay bằng khối Đặt mua 12 tháng ở khoiMua.tsx).

export interface KhoiProps {
  d: TongQuanV2;
  /** Mọi dòng, chưa lọc nhóm / mã / trạng thái (khối NCC tính mọi nhóm) */
  tat: Dong[];
  /** Dòng theo nhóm + mã (thẻ số, sức khoẻ) */
  f0: Dong[];
  /** f0 + trạng thái */
  f: Dong[];
  nhom: string[];
  coMa: boolean;
  coTt: boolean;
  tenN: (n: string) => string;
  /** 'toàn kho' / 'nhóm …' / 'mã …' */
  pv: string;
  pvN: string;
  toi: string;
  moDong: (tieuDe: string, ds: Dong[]) => void;
  moChu: (tieuDe: string, nd: React.ReactNode) => void;
  dat: BoLocVatTu['dat'];
  di: BoLocVatTu['di'];
  coView: BoLocVatTu['coView'];
}
const Trong: React.FC<{ children: React.ReactNode }> = ({ children }) => <p className="py-8 text-center text-sm text-slate-500">{children}</p>;
const nguon = (p: KhoiProps, dv: string) => `${p.pv} · ${dv}`;
// Dòng còn chờ của 1 mã: bỏ đóng thiếu (đã đóng) như mọi chỗ "dòng còn chờ"; đang lọc trạng thái thì tiêu đề nói rõ
const choCuaMa = (f: Dong[], ma: string) => f.filter(x => x.ma === ma && x.t !== 'dongThieu');
const tdChoMa = (ma: string, ten: string, coTt: boolean) => `Mã ${ma} · ${ten}: ${coTt ? 'dòng chờ (theo trạng thái đang lọc)' : 'mọi dòng còn chờ'}`;

// ---------------------------------------------------------------------------
// 2. DÒNG GẤP NHẤT
// ---------------------------------------------------------------------------
export const KhoiGap: React.FC<{ p: KhoiProps }> = ({ p }) => {
  const { d, f, moDong, coMa } = p, coGia = d.coGia;
  const gap = dongGap(f, coGia, 15), tatCa = locGap(f);
  const cm = tatCa.filter(r => r.t === 'chuaMua'), daMua = tatCa.filter(r => r.t !== 'chuaMua');
  const giu = f.filter(r => r.t === 'nhuCau' && laQuaCan(r));
  const cot: CotVt<Dong>[] = [
    { ten: 'PR / dòng', f: r => `${r.pr ?? '—'} / ${r.pl ?? ''}`, lop: 'whitespace-nowrap' },
    { ten: 'Vật tư', f: r => <span {...meo(`${r.ten}${r.ma ? ` · mã ${r.ma}` : ' · chưa có mã SAP'}`)}>{r.ten}</span>, lop: 'max-w-[200px] truncate' },
    { ten: 'Công trình', f: r => <span className={laCongTrinh(r.ct) ? '' : 'text-slate-500'}>{tenCt(r.ct)}</span>, lop: 'max-w-[160px] truncate' },
    ...(coGia ? [{ ten: 'NCC', f: (r: Dong) => <span {...meo(r.ncc ? tenNcc(r.ncc) : null)}>{r.ncc ? tenNcc(r.ncc) : '—'}</span>, lop: 'max-w-[140px] truncate' }] : []),
    { ten: 'Ngày cần', f: r => ngayNam(r.can), lop: 'whitespace-nowrap' },
    {
      ten: 'Hạn PO', lop: 'whitespace-nowrap',
      f: r => (r.t === 'chuaMua' ? <b className="text-slate-700">chưa có PO</b>
        : <span className="inline-flex items-center gap-1.5" {...meo(TEN_TT[r.t])}><i aria-hidden className="h-2 w-2 shrink-0 rounded-full" style={{ background: MAU[r.t === 'tre' ? 'tre' : 'dungHen'] }} />{r.han ? ngayNam(r.han) : '—'}</span>),
    },
    { ten: 'Quá ngày cần', so: true, f: r => <b className="text-slate-900">{so(r.canN)} ngày</b> },
    ...(coGia ? [{ ten: 'Còn chờ (tỷ)', so: true, f: (r: Dong) => (r.t === 'chuaMua' ? '—' : r.kg ? 'chưa có giá' : r.g < 50 ? '< 0.1' : ty(r.g)) }] : []),
  ];
  const tieuDe = tatCa.length
    ? `${so(tatCa.length)} dòng sản xuất đã cần mà chưa về: ${so(cm.length)} chưa mua, ${so(daMua.length)} đã mua${coGia ? ` (${ty(tongGt(daMua))} tỷ)` : ''}`
    : 'Không có dòng nào sản xuất đã cần mà chưa về';
  // 02/12/2026: bấm dòng không mở lại đúng 1 dòng đó nữa — mở mọi dòng chờ (theo bộ lọc) của cùng mã; dòng chưa có mã không bấm;
  // đang lọc mã thì tắt (mọi dòng cùng mã, đã có nút "Xem cả N dòng")
  return (
    <BangVatTu rong="c12" tieuDe={tieuDe}
      nguon={<>{giu.length > 0 && <button type="button" onClick={() => moDong('Giữ ở NCC theo nhu cầu SX, đã qua ngày cần', giu)}
        className="mr-1 text-slate-500 underline decoration-dotted underline-offset-2 hover:text-slate-800">{so(giu.length)} dòng giữ ở NCC theo nhu cầu SX{coGia ? ` (${ty(tongGt(giu))} tỷ)` : ''} không tính →</button>}
        <span className="block">{`${so(gap.length)} dòng gấp nhất: chưa mua lâu nhất (tối đa nửa bảng), rồi dòng đã mua ${coGia ? 'theo tiền còn chờ × số ngày quá ngày cần' : 'theo số ngày quá ngày cần'}${coMa ? '' : ' · bấm dòng có mã để xem mọi dòng chờ của mã đó'}`}</span></>}
      chuThich="Dòng chưa mua, chờ về hoặc trễ hạn PO có ngày cần trước hôm nay. Chấm ở cột Hạn PO: xanh = chưa quá hạn PO, đỏ = trễ hạn PO. Công trình không theo mẫu CTxx-xxx / POxx-xxx (XDCB, SDC…) ghi là ngoài công trình."
      dau={tatCa.length > gap.length ? <NutChu onClick={() => moDong('Dòng sản xuất đã cần mà chưa về', tatCa)}>Xem cả {so(tatCa.length)} dòng</NutChu> : undefined}
      cot={cot} dong={gap} khoa={(r, i) => `${r.pr}|${r.pl}|${i}`} bam={coMa ? undefined : r => { if (r.ma) moDong(tdChoMa(r.ma, r.ten, p.coTt), choCuaMa(f, r.ma)); }} coBam={r => !!r.ma}
      trong="Không có dòng nào theo bộ lọc." />
  );
};

// ---------------------------------------------------------------------------
// 3. KẸT BAO LÂU
// ---------------------------------------------------------------------------
// 27/11 lần 3 (người dùng: 5 tông xanh "khỏi coi luôn"): chỉ 3 mức, chỉ phần KẸT LÂU tô đậm.
// ≤ 30 ngày xám nhạt · 31–90 ngày đỏ nhạt · > 90 ngày đỏ. Bên phải ghi thẳng câu trả lời "n / tổng quá 90 ngày".
const MUC_KET = [
  { ten: 'Đến 30 ngày', mau: VIZ.nhat, bac: [0, 1] },
  { ten: '31–90 ngày', mau: '#f2a7a7', bac: [2] },
  { ten: 'Trên 90 ngày', mau: VIZ.xau, bac: [3, 4] },
] as const;
export const KhoiKet: React.FC<{ p: KhoiProps }> = ({ p }) => {
  const k = ketBaoLau(p.f).filter(x => x.n || !p.coTt).map(x => {
    const o = MUC_KET.map(m => m.bac.flatMap(b => x.o[b]));
    return { ...x, o3: o, c3: o.map(a => a.length) };
  });
  const lau = k.filter(x => x.k !== 'nhuCau').sort((a, b) => b.c3[2] - a.c3[2])[0];
  return (
    <KhungBieuDo rong="c6" nguon={nguon(p, '% số dòng của từng hàng · rê chuột xem trung vị')}
      tieuDe={!k.some(x => x.n) ? 'Không có dòng nào đang kẹt' : lau?.c3[2] ? `${lau.ten}: ${so(lau.c3[2])} dòng đã quá 90 ngày (${pt((lau.c3[2] / lau.n) * 100, 0)})` : 'Không có dòng nào kẹt quá 90 ngày'}
      chuThich="Chưa mua và Chờ nhu cầu SX tính theo tuổi PR; Trễ hạn PO và Giữ ở NCC tính theo số ngày quá hạn PO; Quá ngày cần tính theo số ngày quá ngày cần. Bấm đoạn để xem dòng."
      chuGiai={<ChuGiai muc={MUC_KET.map(m => [m.mau, m.ten] as [Mau, string])} />}>
      {k.some(x => x.n) ? <ThanhDonGian L={125} lop={MUC_KET.map(m => ({ ten: m.ten, mau: m.mau }))} dv="% số dòng" f={v => pt(v, 0)}
        dong={k.map(x => ({
          ...x, v: x.c3.map(c => (x.n ? (c / x.n) * 100 : 0)),
          phai: `${so(x.c3[2])} / ${so(x.n)} quá 90 ngày`,
          meo: `${x.ten} (${x.do}): ${so(x.n)} dòng${x.tv !== null ? `, trung vị ${so(x.tv, 0)} ngày` : ''}`,
        }))}
        bam={(x, i) => p.moDong(`${x.ten} (${x.do}) · ${MUC_KET[i].ten.toLowerCase()}`, x.o3[i])} /> : <Trong>Không có dòng nào theo bộ lọc.</Trong>}
    </KhungBieuDo>
  );
};

// ---------------------------------------------------------------------------
// 4. SẮP VỀ 4 TUẦN
// ---------------------------------------------------------------------------
export const KhoiSapVe: React.FC<{ p: KhoiProps }> = ({ p }) => {
  const coGia = p.d.coGia, o = sapVe(p.f), w = (a: Dong[]) => (coGia ? tongGt(a) / 1000 : a.length);
  const tong4 = o.slice(0, 4).flatMap(x => [...x.kip, ...x.muon]);
  const muon4 = o.slice(0, 4).flatMap(x => x.muon);
  // Cột có 1 dòng chiếm ≥ 25% tiền của cột: ghi rõ để người xem biết chiều cao cột do 1 dòng
  const lon = coGia ? o.map((x, i) => {
    const a = [...x.kip, ...x.muon], t = tongGt(a), m = a.reduce<Dong | null>((b, r) => (!b || r.g > b.g ? r : b), null);
    return m && t > 0 && m.g / t >= 0.25 ? { i, m, pt: (m.g / t) * 100 } : null;
  }).filter((x): x is { i: number; m: Dong; pt: number } => x !== null) : [];
  return (
    <KhungBieuDo rong="c6" nguon={nguon(p, coGia ? 'tỷ đồng còn chờ, theo hạn PO' : 'số dòng, theo hạn PO')}
      tieuDe={!tong4.length ? 'Không có dòng nào hẹn về trong 4 tuần tới'
        : coGia ? `4 tuần tới về ${ty(tongGt(tong4))} tỷ, trong đó ${ty(tongGt(muon4))} tỷ hạn PO sau ngày cần`
          : `4 tuần tới về ${so(tong4.length)} dòng, trong đó ${so(muon4.length)} dòng hạn PO sau ngày cần`}
      chuThich={`Dòng chờ về chưa quá hạn PO, xếp theo hạn PO tính từ ${ngayNgan(p.d.homNay)}. Cam = hạn PO muộn hơn ngày cần: NCC giao đúng hẹn vẫn muộn so với sản xuất; xám = kịp ngày cần. Bấm cột để xem dòng.`}
      chuGiai={<ChuGiai muc={[[VIZ.loai[1], 'Hạn PO sau ngày cần'], [VIZ.nhat, 'Kịp ngày cần']]} />}>
      {o.some(x => x.kip.length + x.muon.length) ? <>
        {/* Phần cần chú ý (hạn sau ngày cần) màu cam — cùng màu đường "hạn PO sau ngày cần" ở xu hướng; phần kịp nền nhạt, không ghi số trong lớp */}
        <CotChong nhan={[...TUAN_VE]} lop={[{ ten: 'Kịp ngày cần', mau: VIZ.nhat }, { ten: 'Hạn PO sau ngày cần', mau: VIZ.loai[1] }]} an={[0]}
          v={o.map(x => [w(x.kip), w(x.muon)])} dv={coGia ? 'tỷ' : 'dòng'} f={v => (coGia ? so(v, v < 10 ? 1 : 0) : so(v))} cao={280}
          bam={(i, k) => p.moDong(`Hẹn về ${TUAN_VE[i].toLowerCase()}${k === null ? '' : k ? ' · hạn sau ngày cần' : ' · kịp ngày cần'}`, k === null ? [...o[i].kip, ...o[i].muon] : k ? o[i].muon : o[i].kip)} />
        {lon.map(x => (
          <p key={x.i} className="mt-1 text-xs text-slate-500">
            {/* 02/12/2026: bỏ "xem dòng" (mở lại đúng 1 dòng đã ghi ở câu) — có mã thì xem mọi dòng chờ của mã đó */}
            {TUAN_VE[x.i]} gồm 1 dòng <span className="font-semibold text-slate-700">{x.m.ten}</span> {ty(x.m.g)} tỷ ({pt(x.pt, 0)} cột)
            {x.m.ma && !p.coMa && <>{' · '}<button type="button" className="underline decoration-dotted underline-offset-2 hover:text-slate-800" onClick={() => p.moDong(tdChoMa(x.m.ma, x.m.ten, p.coTt), choCuaMa(p.f, x.m.ma))}>mọi dòng chờ của mã</button></>}
          </p>
        ))}
      </> : <Trong>Không có dòng nào theo bộ lọc.</Trong>}
    </KhungBieuDo>
  );
};
