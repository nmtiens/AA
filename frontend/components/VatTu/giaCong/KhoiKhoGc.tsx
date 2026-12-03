import React, { useMemo, useState } from 'react';
import type { KhoGc, TonGc } from '../../../services/vtGiaCongApi';
import type { DsMaTon } from '../../../services/vtTonKhoApi';
import { locTon } from '../TonKho/xuLyTonKho';
import { ngayNam, ngayNgan, pt, so, thangNgan } from '../../../utils/vatTuFormat';
import {
  BangNhiet, BangTran, CuaSo, DangTai, KhungBieuDo, LoiTai, ThanhDonGian, VIZ, meo, urlVatTu, useTaiVatTu, xuatExcel, type CotVt, type KyLoc,
} from '../chung';
import { NutXuat } from '../v2/bang';
import { tienGon } from '../v2/khoiMua';
import { doanTh, maTh, thTheoLoai, tonTheoLoai, type MaTh } from './xuLy';

// ============================================================================
// KHỐI "LOẠI GIA CÔNG" ở trang 4 Tồn kho (KhoiTonGc) và trang 3 Tiêu hao (KhoiThGc) — 02/12/2026. Chỉ hiện khi bộ lọc Nhóm SAP có 806.
// API /api/vat-tu/gc/kho?phan=ton (trang 4: tồn lần chốt mới nhất) | phan=th (trang 3: tiêu hao 24 tháng theo mã × tháng × CT) — mỗi
// trang 1 câu; loại phân theo tên như Đặt – Mua.
// Không quyền giá: tồn đo bằng số mã, tiêu hao bằng số dòng chứng từ (như trang Tiêu hao).
// ============================================================================

const pct0 = (v: number | null | undefined) => pt(v, 0);
const tenNgan = (s: string, n = 30) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const slChu = (v: number) => so(v, v % 1 ? (Math.abs(v) < 10 ? 2 : 1) : 0);

const useKhoGc = (phan: 'ton' | 'th') => useTaiVatTu<KhoGc>(urlVatTu('gc/kho', { phan }));
const Cho: React.FC<{ tieuDe: string; rong: 'c6' | 'c12'; loi: string | null; taiLai: () => void }> = ({ tieuDe, rong, loi, taiLai }) => (
  <KhungBieuDo rong={rong} tieuDe={tieuDe}>{loi ? <LoiTai chu={loi} onThuLai={taiLai} /> : <DangTai chu="Đang tải số gia công…" />}</KhungBieuDo>
);

// ---------------------------------------------------------------------------
// TỒN (view 4)
// ---------------------------------------------------------------------------
/**
 * bc = bậc tồn đang lọc của trang (B1–B6); ma = danh sách mã của trang (đã tải) để biết bậc từng mã. Lọc bậc mà danh sách mã chưa về
 * thì chờ. Lọc CT của trang không áp (như các khối số gộp khác của trang 4).
 */
export const KhoiTonGc: React.FC<{ bc: string[] | null; ma: DsMaTon | null }> = ({ bc, ma }) => {
  const { du, loi, taiLai } = useKhoGc('ton');
  const [mo, datMo] = useState<number | null>(null);
  const giu = useMemo(() => (bc && ma ? new Set(locTon(ma.ton, { nh: ['806'], bc }).map(x => x.ma)) : null), [bc, ma]);
  const ds = useMemo(() => (du ? tonTheoLoai(du, giu) : []), [du, giu]);
  if (!du || (bc && !giu)) return <Cho tieuDe="Tồn gia công theo loại" rong="c6" loi={loi} taiLai={taiLai} />;
  if (!du.ton) return null;
  const g = du.coGia, tenL = (i: number) => du.loai[i]?.[1] ?? '?';
  const v = (x: { gt: number; soMa: number }) => (g ? x.gt : x.soMa);
  const tong = ds.reduce((s, x) => s + v(x), 0), soMa = ds.reduce((s, x) => s + x.soMa, 0);
  const f = (x: number) => (g ? tienGon(x) : `${so(x)} mã`);
  const dau = ds.slice(0, 2);
  const chot = du.ton.chot;
  const td = !ds.length ? `Không có tồn gia công (nhóm 806)${chot ? ` ở lần chốt ${ngayNgan(chot)}` : ''}`
    : `Tồn gia công${bc ? ` bậc ${bc.join(', ')}` : ''} ${f(tong)}${g ? ` · ${so(soMa)} mã` : ''}: ${dau.map(x => `${tenL(x.i)} ${pct0(tong ? (v(x) / tong) * 100 : null)}`).join(', ')}`;
  return (
    <KhungBieuDo rong="c6" tieuDe={td}
      nguon={`Chốt ${ngayNam(chot)} · nhóm 806${bc ? ` bậc ${bc.join(', ')}` : ''} chia theo loại gia công · ${g ? 'tỷ đồng' : 'số mã'} · bấm loại xem mã`}
      chuThich="Loại chia theo tên vật tư như ở Đặt – Mua (sấy gỗ, đá, khung, CNC / ván / vách…). Tồn nhóm 806 là hàng gia công đã nhận về kho chưa xuất (vd gỗ đã sấy, ván CNC). Sấy gỗ ở kho ghi ĐVT CD3 (dm³). Chỉ mã SAP xếp nhóm 806 — vài mã tên GC … SAP xếp nhóm khác (101, 115, 419) không tính ở đây. Theo bậc tồn của trang nếu đang lọc bậc; không theo lọc CT. Chữ bên phải: giá trị / số mã · % · số mã.">
      {ds.length ? (
        <ThanhDonGian L={190} lop={[{ ten: g ? 'Giá trị tồn' : 'Số mã', mau: VIZ.mot }]} dv={g ? 'tỷ' : 'mã'} f={x => (g ? so(x, x < 10 ? 2 : 1) : so(x))}
          dong={ds.map(x => ({ x, ten: tenL(x.i), v: [g ? x.gt / 1000 : x.soMa], phai: `${f(v(x))} · ${pct0(tong ? (v(x) / tong) * 100 : null)}${g ? ` · ${so(x.soMa)} mã` : ''}` }))}
          bam={y => datMo(y.x.i)} />
      ) : <p className="py-6 text-center text-sm text-slate-500">Lần chốt mới nhất không có mã nhóm 806.</p>}
      {mo !== null && (() => {
        const x = ds.find(y => y.i === mo);
        if (!x) return null;
        const cot: CotVt<TonGc>[] = [
          { ten: 'Mã', f: r => r[0] },
          { ten: 'Vật tư', f: r => <span {...meo(r[1])}>{r[1]}</span>, lop: 'max-w-[320px] truncate' },
          { ten: 'SL', so: true, f: r => `${slChu(r[4])} ${r[3]}` },
          ...(g ? [{ ten: 'Giá trị', so: true, f: (r: TonGc) => tienGon(r[5]) }] : []),
          { ten: 'Công trình', f: r => du.ct[r[6]] ?? '-', lop: 'whitespace-nowrap' },
          { ten: 'Nhập gần nhất', f: r => ngayNam(r[7]), lop: 'whitespace-nowrap' },
        ];
        const xuat = () => xuatExcel(`ton-gia-cong_${du.loai[x.i]?.[0] ?? 'loai'}_${chot ?? du.homNay}.xlsx`, [
          { ten: 'Mã', f: (r: TonGc) => r[0] }, { ten: 'Vật tư', f: (r: TonGc) => r[1] }, { ten: 'ĐVT', f: (r: TonGc) => r[3] },
          { ten: 'SL', f: (r: TonGc) => r[4] }, ...(g ? [{ ten: 'Giá trị (triệu)', f: (r: TonGc) => r[5] }] : []),
          { ten: 'Công trình', f: (r: TonGc) => du.ct[r[6]] ?? '' }, { ten: 'Nhập gần nhất', f: (r: TonGc) => r[7] },
        ], x.ma, 'Tồn gia công');
        return (
          <CuaSo lon tieuDe={`Tồn ${tenL(x.i)} · chốt ${ngayNam(chot)}`} onDong={() => datMo(null)}
            phu={<div className="flex flex-wrap items-center justify-between gap-2"><span>{so(x.soMa)} mã{g ? ` · ${tienGon(x.gt)}` : ''} · xếp theo giá trị</span><NutXuat trong={!x.ma.length} xuat={xuat} /></div>}>
            <BangTran<TonGc> khoa={r => r[0]} dong={x.ma} cot={cot} cao="max-h-full" />
          </CuaSo>
        );
      })()}
    </KhungBieuDo>
  );
};

// ---------------------------------------------------------------------------
// TIÊU HAO (view 3)
// ---------------------------------------------------------------------------
/**
 * k = kỳ của trang (null = 12 tháng đủ + tháng đang chạy); tiêu hao chỉ chia theo tháng nên kỳ cắt theo tháng.
 * toi = ngày cuối có dữ liệu xuất (d.toi của trang): tháng đang chạy / 12 tháng đủ lấy theo nó như các khối khác của trang.
 */
export const KhoiThGc: React.FC<{ k: KyLoc | null; toi: string }> = ({ k, toi }) => {
  const { du, loi, taiLai } = useKhoGc('th');
  const [mo, datMo] = useState<number | null | 'tat'>(null);
  const dt = useMemo(() => (du?.th ? doanTh(du.th.thang, toi, k) : null), [du, toi, k]);
  const boDo = !k;
  const ds = useMemo(() => (du && dt ? thTheoLoai(du, dt, boDo) : []), [du, dt, boDo]);
  // 02/12/2026: cột chồng tháng × loại (khó đọc, đoạn mỏng khó bấm, bấm đoạn tháng lại ra mã cả kỳ) → bảng nhiệt loại × tháng như Đặt – Mua.
  // Hàng = loại có số trong kỳ (thứ hạng như ds); ô = tỷ / số dòng của tháng (cả tháng đang chạy, cột có *); không bấm ô.
  const mt = useMemo(() => {
    const th = du?.th;
    if (!du || !th || !dt || dt.iDen < dt.iTu) return null;
    const n = dt.iDen - dt.iTu + 1, m = new Map<number, number[]>();
    for (const r of th.o) {
      if (r[1] < dt.iTu || r[1] > dt.iDen) continue;
      const i = th.ma[r[0]]?.[2] ?? du.loai.length - 1;
      const a = m.get(i) ?? new Array<number>(n).fill(0);
      a[r[1] - dt.iTu] += du.coGia ? (r[3] ?? 0) / 1000 : r[5];
      m.set(i, a);
    }
    const tongThang = new Array<number>(n).fill(0);
    let max = 0;
    // Loại chỉ có xuất trong tháng đang chạy (không có trong ds vì cả kỳ bỏ tháng đó) vẫn có hàng, xếp sau, để Tổng tháng đủ.
    const coDs = new Set(ds.map(x => x.i));
    const hang = [...ds.filter(x => m.has(x.i)).map(x => x.i), ...[...m.keys()].filter(i => !coDs.has(i))].map(i => {
      const a = m.get(i)!;
      a.forEach((y, j) => { tongThang[j] += y; if (y > max) max = y; });
      return { i, v: a.map(y => (y ? y : null)) };
    });
    return { hang, tongThang, max };
  }, [du, dt, ds]);
  if (!du) return <Cho tieuDe="Tiêu hao gia công theo loại" rong="c12" loi={loi} taiLai={taiLai} />;
  if (!du.th || !dt) return null;
  const th = du.th, g = du.coGia, tenL = (i: number) => du.loai[i]?.[1] ?? '?';
  const v = (x: { gt: number; soDong: number }) => (g ? x.gt : x.soDong);
  const tong = ds.reduce((s, x) => s + v(x), 0);
  const f = (x: number) => (g ? tienGon(x) : `${so(x)} dòng`);
  const coDoan = dt.iDen >= dt.iTu;
  const thangDu = coDoan ? th.thang.slice(dt.iTu, dt.iDen + 1) : [];
  const iDoC = dt.iDo >= 0 ? dt.iDo - dt.iTu : -1;
  const cotB = thangDu.map((t, j) => `${thangNgan(t)}${j === iDoC ? '*' : ''}`);
  const fB = (x: number) => (g ? (Math.abs(x) < 0.05 ? '<0.1' : so(x, Math.abs(x) < 10 ? 1 : 0)) : so(x));
  // Thang căn bậc hai: tháng vọt lên không làm các ô khác bạc trắng; số âm (hoàn xuất) tô như 0
  const thangB = (x: number) => 0.5 + 0.5 * Math.sqrt(mt?.max ? Math.max(0, x) / mt.max : 0);
  const tenKy = k ? k.nhan : coDoan ? `12 tháng ${thangNgan(th.thang[dt.iTu])}–${thangNgan(th.thang[dt.iDo >= 0 ? dt.iDo - 1 : dt.iDen])}` : '';
  const am = ds.filter(x => v(x) < 0);
  const duong = ds.filter(x => v(x) > 0), dau = duong.slice(0, 3);
  const td = !coDoan ? 'Tiêu hao gia công: kỳ đang chọn ngoài 24 tháng có dữ liệu'
    : !duong.length ? `Không có tiêu hao gia công (nhóm 806) trong ${tenKy}`
      : `Tiêu hao gia công ${tenKy} ${f(tong)}: ${dau.map(x => `${tenL(x.i)} ${pct0(tong ? (v(x) / tong) * 100 : null)}`).join(', ')}`;
  return (
    <KhungBieuDo rong="c12" tieuDe={td}
      nguon={`Nhóm 806 chia theo loại gia công · ${g ? 'tỷ đồng tiêu hao (261 − 262)' : 'số dòng chứng từ (261 + 262)'} theo tháng × loại · ô càng đậm càng nhiều · bấm tên loại xem mã cả kỳ`}
      chuThich={`Loại chia theo tên vật tư như ở Đặt – Mua. ${k ? `Kỳ ${k.nhan} cắt theo THÁNG (số gia công chỉ chia theo tháng, kỳ theo ngày / tuần lấy cả tháng chứa kỳ).` : 'Cột "Cả kỳ" = 12 tháng đủ, không tính tháng đang chạy (cột có dấu *).'} "·" = tháng đó không xuất. Màu theo căn bậc hai để tháng vọt lên không che các tháng khác. Không tính hao hụt Z14.${am.length ? ` ${am.map(x => tenL(x.i)).join(', ')} âm: hoàn xuất (262) nhiều hơn xuất trong kỳ.` : ''}${g ? '' : ' Không có quyền giá: số dòng chứng từ = số lần xuất, không phải lượng dùng.'}`}>
      {coDoan && duong.length && mt ? (
        <>
          <BangNhiet chuGoc="Loại" cot={cotB} f={fB} thang={thangB}
            cotPhai={['Cả kỳ', '%', 'Số mã']}
            hang={[
              { ten: 'Tổng tháng', v: mt.tongThang.map(x => (x ? x : null)), tong: true, phai: [<b key="t">{f(tong)}</b>, '100%', ''] },
              ...mt.hang.map(h => {
                const x = ds.find(y => y.i === h.i);
                return { ten: tenL(h.i), v: h.v, chon: mo === h.i, khongBam: !x, phai: x ? [f(v(x)), pct0(tong ? (v(x) / tong) * 100 : null), so(x.soMa)] : ['—', '—', '—'] };
              }),
            ]}
            bamHang={kk => { const h = mt.hang[kk - 1]; if (h && ds.some(y => y.i === h.i)) datMo(h.i); }} />
          <button type="button" onClick={() => datMo('tat')} className="mt-1 text-sm underline decoration-dotted underline-offset-2 hover:text-blue-700">Xem mọi mã gia công đã xuất</button>
        </>
      ) : <p className="py-6 text-center text-sm text-slate-500">Không có chứng từ xuất nhóm 806 trong kỳ.</p>}
      {mo !== null && <CuaSoMaTh d={du} k={tenKy} ds={maTh(du, dt, mo === 'tat' ? null : mo, boDo)} ten={mo === 'tat' ? 'Mọi loại gia công' : tenL(mo)} tenL={tenL} onDong={() => datMo(null)} />}
    </KhungBieuDo>
  );
};

const CuaSoMaTh: React.FC<{ d: KhoGc; k: string; ds: MaTh[]; ten: string; tenL: (i: number) => string; onDong: () => void }> = ({ d, k, ds, ten, tenL, onDong }) => {
  const g = d.coGia;
  const cot: CotVt<MaTh>[] = [
    { ten: 'Mã', f: r => r.ma || '—' },
    { ten: 'Vật tư', f: r => <span {...meo(r.ten)}>{r.ten}</span>, lop: 'max-w-[300px] truncate' },
    ...(ten === 'Mọi loại gia công' ? [{ ten: 'Loại', f: (r: MaTh) => tenNgan(tenL(r.iLoai), 20), lop: 'whitespace-nowrap' }] : []),
    { ten: 'SL', so: true, f: r => `${slChu(r.sl)} ${r.dvt}` },
    ...(g ? [{ ten: 'Giá trị', so: true, f: (r: MaTh) => tienGon(r.gt) }] : []),
    { ten: 'Dòng CT', so: true, f: r => so(r.soDong) },
    { ten: 'Công trình', f: r => <span {...meo(r.ct.join(', '))}>{r.ct.slice(0, 3).join(', ')}{r.ct.length > 3 ? ` +${r.ct.length - 3}` : ''}</span>, lop: 'max-w-[220px] truncate' },
  ];
  const xuat = () => xuatExcel(`tieu-hao-gia-cong_${d.homNay}.xlsx`, [
    { ten: 'Mã', f: (r: MaTh) => r.ma }, { ten: 'Vật tư', f: (r: MaTh) => r.ten }, { ten: 'Loại', f: (r: MaTh) => tenL(r.iLoai) },
    { ten: 'ĐVT', f: (r: MaTh) => r.dvt }, { ten: 'SL', f: (r: MaTh) => r.sl }, ...(g ? [{ ten: 'Giá trị (triệu)', f: (r: MaTh) => Math.round(r.gt * 1000) / 1000 }] : []),
    { ten: 'Số dòng chứng từ', f: (r: MaTh) => r.soDong }, { ten: 'Công trình', f: (r: MaTh) => r.ct.join(', ') },
  ], ds, 'Tiêu hao gia công');
  return (
    <CuaSo lon tieuDe={`${ten} · tiêu hao ${k}`} onDong={onDong}
      phu={<div className="flex flex-wrap items-center justify-between gap-2"><span>{so(ds.length)} mã · {g ? 'xếp theo giá trị' : 'xếp theo số dòng'} · SL theo ĐVT của mã</span><NutXuat trong={!ds.length} xuat={xuat} /></div>}>
      <BangTran<MaTh> khoa={(r, i) => `${r.ma}|${i}`} dong={ds} cot={cot} cao="max-h-full" trong="Không có mã nào." />
    </CuaSo>
  );
};
