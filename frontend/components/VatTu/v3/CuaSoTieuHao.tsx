import React, { useState, type ReactNode } from 'react';
import type { ChuaCoTH, DanhSachHexTH, DanhSachLenhTH, DanhSachMaTH, LenhTH, MaTH, TongQuanTH } from '../../../services/vtTieuHaoApi';
import { duDung, ngayNgan, pt, so, thangNgan } from '../../../utils/vatTuFormat';
import {
  BangTran, Chip, ChuGiai, CotDonGian, CuaSo, DangTai, GiaiNetDut, goiVatTu, LoiTai, NhanBac, NutChu, NutTab, urlVatTu, useTaiVatTu, VIZ, xuatExcel,
  type BoLocVatTu, type CotVt, type ThamSo,
} from '../chung';
import { fmtNgay, tenFileAnToan } from '../xuLyDatMua';
import { CuaChungTu, NutExcel } from './ChungTu';
import {
  chuNgayCon, chuSL, cotExcelBang, dongKhoa, duong, gopNhom, khoangThang, khuc, laLenhMoi, nhanKhoang, phanTramHH, ptHH, soCot, soNgayLenh, tenAn, tenKhoi, tenNhomTH, tong, tongLenh, tuLenh, xepDong, type CapVe, type DongBang, type Mvt, type SoDo, type YcChungTu,
} from './xuLy';

// Các cửa sổ của view 3 Tiêu hao (VT.cuaSo của bản mẫu). Mở chồng được: Esc đóng lớp trên cùng.
export type CuaSoTH =
  | { loai: 'lenh' } | { loai: 'haoHut'; nhom: string[] } | { loai: 'haoHutThang' } | { loai: 'thang'; i: number }
  | { loai: 'nhomCua'; tieuDe: string; ct?: string; xuong?: string; con: DongBang[] } | { loai: 'chungTu'; yc: YcChungTu } | { loai: 'ma'; x: MaTH }
  | { loai: 'b6'; kieu: 'tre' | 'khong'; ds: MaTH[] } | { loai: 'vang'; ds: CapVe[] } | { loai: 'g0' } | { loai: 'an' } | { loai: 'chu'; tieuDe: string; chu: string };

/** Ô % hao hụt: nền đỏ đậm dần tới 25% */
export const OHaoHut: React.FC<{ t: number; h: number }> = ({ t, h }) => {
  const p = phanTramHH(t, h);
  return p === null ? <>—</> : (
    <span className="rounded px-1.5 py-px" style={{ background: `rgba(214,69,69,${Math.min(Math.max(p, 0) / 25, 1) * 0.55})` }}>{pt(p)}</span>
  );
};

interface Props {
  d: TongQuanTH;
  sd: SoDo;
  nhom: string[];
  l: BoLocVatTu;
  mo: (c: CuaSoTH) => void;
  dong: () => void;
  /** Đổi bộ lọc của view rồi đóng mọi cửa sổ */
  dat: (o: Parameters<BoLocVatTu['dat']>[0]) => void;
}
/** Ô số bấm ra chứng từ (0 thì không bấm) */
export const OSo: React.FC<{ v: number; chu: string; onClick: () => void }> = ({ v, chu, onClick }) => <NutChu onClick={v ? onClick : null}>{chu}</NutChu>;
const moCt = (mo: Props['mo'], tieuDe: string, loc: ThamSo) => () => mo({ loai: 'chungTu', yc: { tieuDe, loc } });
const NHAN: Record<Mvt, string> = { tieuHao: 'tiêu hao', z14: 'hao hụt' };
const Mo: React.FC<{ children: ReactNode }> = ({ children }) => <p className="mb-2 text-[0.8125rem] text-slate-500">{children}</p>;
const H3: React.FC<{ children: ReactNode }> = ({ children }) => <h3 className="mb-1.5 mt-4 text-[0.9375rem] font-bold">{children}</h3>;
const ghepNhom = (d: TongQuanTH, nhom: string[]) => nhom.map(n => tenNhomTH(d, n) || n).join(', ');
const duoi = (d: TongQuanTH, nhom: string[]) => (nhom.length ? ` · ${ghepNhom(d, nhom)}` : '');
const nhanThang = (d: TongQuanTH, i: number) => thangNgan(d.thang[i]) + (i === d.thang.length - 1 ? ` (tới ${ngayNgan(d.toi)})` : '');

const CO_LENH_HET = 10000;
const CuaLenh: React.FC<Props> = ({ d, sd, nhom, mo, dong }) => {
  const [het, datHet] = useState(false);
  const { du, dangTai, loi, taiLai } = useTaiVatTu<DanhSachLenhTH | ChuaCoTH>(urlVatTu('v3/lenh', { nhom: nhom.join(',') || undefined, co: het ? CO_LENH_HET : undefined }));
  const t = tongLenh(d, nhom), ds = du && !du.chuaCo ? du : null, qNhom = nhom.join(',') || undefined;
  const kt = { tu: d.lenhTu, den: d.thang[d.thang.length - 1], chuaGhep: 1 };
  const ct = (x: LenhTH) => moCt(mo, `${x[0] ? `Lệnh ${x[0]}` : 'Không có lệnh'} · ${tenNhomTH(d, x[1])} · chưa ghép`, { ...kt, nhom: x[1], lenh: x[0] || '-' });
  const xuat = async () => {
    const k = ds && ds.dong.length >= ds.tong ? ds : await goiVatTu<DanhSachLenhTH | ChuaCoTH>('v3/lenh', { nhom: qNhom, co: CO_LENH_HET });
    if (k.chuaCo) throw new Error('chưa có bảng');
    await xuatExcel<LenhTH>(`tieu-hao_lenh-chua-ghep_${d.homNay}.xlsx`, [
      { ten: 'Lệnh SX', f: x => x[0] }, { ten: 'Nhóm SAP', f: x => x[1] }, { ten: 'Tên nhóm', f: x => d.n[x[1]]?.ten }, { ten: 'Khối', f: x => tenKhoi(x[2]) },
      { ten: 'Số dòng', f: x => x[3] }, ...(k.coGia ? [{ ten: 'Giá trị (triệu)', f: (x: LenhTH) => x[4] }] : []),
      { ten: 'Xuất từ', f: x => fmtNgay(x[5]) }, { ten: 'Tới', f: x => fmtNgay(x[6]) }, { ten: 'Lệnh chạy từ', f: x => fmtNgay(tuLenh(x)) },
    ], k.dong, 'Lệnh chưa ghép');
    return k.tong > k.dong.length ? `File chỉ có ${so(k.dong.length)} / ${so(k.tong)} dòng` : '';
  };
  return (
    <CuaSo tieuDe="Lệnh sản xuất chưa ghép công trình" onDong={dong}>
      <Mo>Chứng từ xuất từ 01/{d.lenhTu.slice(5)} tới {ngayNgan(d.toi)}{nhom.length ? `, nhóm ${ghepNhom(d, nhom)}` : ''}: {so(t.n)} lệnh, {so(t.sd)} dòng{sd.coGia ? `, ${sd.f(t.gt)}` : ''}.
        {ds && ` Hiện ${so(ds.dong.length)}/${so(ds.tong)} dòng (mỗi lệnh × nhóm một dòng) ${sd.coGia ? 'giá trị lớn nhất' : 'nhiều dòng nhất'}.`}</Mo>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        <NutExcel onXuat={xuat} tat={!ds?.tong} />
        <Chip onClick={moCt(mo, `Chứng từ chưa ghép công trình${duoi(d, nhom)}`, { ...kt, nhom: qNhom })}>Xem {so(t.sd)} chứng từ →</Chip>
      </div>
      {loi ? <LoiTai chu={loi} onThuLai={taiLai} /> : dangTai || !ds ? <DangTai /> : (
        <BangTran cao="" dong={ds.dong} khoa={(_, i) => i} trong="Không có dòng nào." cot={[
          { ten: 'Lệnh SX', f: x => x[0] || '(không có lệnh)' }, { ten: 'Nhóm', f: x => tenNhomTH(d, x[1]) }, { ten: 'Khối', f: x => tenKhoi(x[2]) },
          { ten: 'Số dòng', so: true, f: x => <OSo v={x[3]} chu={so(x[3])} onClick={ct(x)} /> },
          ...(sd.coGia ? [{ ten: 'Giá trị (triệu)', so: true, f: (x: LenhTH) => <OSo v={x[4] ?? 0} chu={so(x[4], 1)} onClick={ct(x)} /> }] : []),
          { ten: 'Dòng chưa ghép', f: x => (x[5] === x[6] ? ngayNgan(x[5]) : `${ngayNgan(x[5])}–${ngayNgan(x[6])}`) },
          { ten: 'Lệnh chạy từ', f: x => (x[0] ? ngayNgan(tuLenh(x)) : '—') },
          { ten: 'Số ngày', so: true, f: x => { const s = soNgayLenh(x, d.toi); return s === null ? 'không lệnh' : <span className={laLenhMoi(tuLenh(x), d.toi, d.tuoiLenh ?? 60) ? '' : 'font-bold text-[#B42318]'}>{so(s)}</span>; } },
        ]} />
      )}
      {ds && !dangTai && ds.tong > ds.dong.length && !het && <div className="mt-2"><Chip onClick={() => datHet(true)}>Xem đủ {so(ds.tong)} dòng</Chip></div>}
    </CuaSo>
  );
};

/** Mã hao hụt nhiều nhất (12 tháng đủ) */
const CuaHaoHut: React.FC<Props & { cua: string[] }> = ({ d, sd, cua, nhom, dat, mo, dong }) => {
  const { du, dangTai, loi, taiLai } = useTaiVatTu<DanhSachMaTH | ChuaCoTH>(
    urlVatTu('v3/ma', { nhom: cua.join(',') || undefined, xep: 'hh', co: cua.length ? 15 : 30 }));
  const g = gopNhom(d, cua), n = d.thang.length - 1, T = khuc(g.th, n - 12, n), H = khuc(g.hh, n - 12, n);
  const o = (x: MaTH, v: number, le: number, mvt: Mvt) => (
    <OSo v={v} chu={sd.o(v, le)} onClick={moCt(mo, `${x[0]} · ${x[1]} · ${NHAN[mvt]}`, { ...khoangThang(d, n - 12, n - 1), ma: x[0], mvt })} />
  );
  return (
    <CuaSo tieuDe={`Mã hao hụt nhiều nhất${duoi(d, cua)}`} onDong={dong}>
      <Mo>12 tháng đủ {nhanKhoang(d.thang).k12}: hao hụt {sd.f(H)} = {ptHH(T, H)} của (tiêu hao + hao hụt).{' '}
        {cua.length > 0 && cua.join() !== nhom.join() && <Chip onClick={() => dat({ nhom: cua.join(','), ma: null })}>Lọc cả trang theo nhóm này →</Chip>}</Mo>
      {loi ? <LoiTai chu={loi} onThuLai={taiLai} /> : dangTai || !du || du.chuaCo ? <DangTai /> : (
        <BangTran cao="" dong={du.dong} khoa={x => x[0]} trong="Không có dòng nào." cot={[
          { ten: 'Mã', f: x => x[0] }, { ten: 'Tên', f: x => x[1] }, { ten: `Tiêu hao ${sd.dv}`, so: true, f: x => o(x, khuc(x[4], 0, 12), 0, 'tieuHao') },
          { ten: `Hao hụt ${sd.dv}`, so: true, f: x => o(x, x[5], 1, 'z14') }, { ten: '% hao hụt', so: true, f: x => <OHaoHut t={khuc(x[4], 0, 12)} h={x[5]} /> },
        ]} />
      )}
    </CuaSo>
  );
};

interface DongHH { k: string; ten: string; t: number; h: number }
const CuaHaoHutThang: React.FC<Props> = ({ d, sd, nhom, mo, dong }) => {
  const g = gopNhom(d, nhom), n = d.thang.length - 1, k12 = nhanKhoang(d.thang).k12, co = (m: string) => !nhom.length || nhom.includes(m);
  const hN: DongHH[] = Object.entries(d.n).filter(([m]) => co(m))
    .map(([m, x]) => ({ k: m, ten: tenNhomTH(d, m), t: khuc(x.th, n - 12, n), h: khuc(x.hh, n - 12, n) })).filter(x => x.h > 0).sort((a, b) => b.h - a.h);
  const hX: DongHH[] = [...new Set(d.xu.map(x => x[0]))].map(k => {
    const r = d.xu.filter(y => y[0] === k && co(y[1]));
    return { k, ten: tenKhoi(k), t: tong(r.map(y => khuc(y[2], 0, 12))), h: tong(r.map(y => khuc(y[3], 0, 12))) };
  }).filter(x => x.h > 0).sort((a, b) => b.h - a.h);
  const qNhom = nhom.join(',') || undefined, k12T = khoangThang(d, n - 12, n - 1);
  const o = (ten: string, v: number, loc: ThamSo, mvt: Mvt, chu = sd.o(v)) => <OSo v={v} chu={chu} onClick={moCt(mo, `${ten} · ${NHAN[mvt]}`, { ...loc, mvt })} />;
  const oT = (i: number, v: number, mvt: Mvt, chu?: string) => o(`${nhanThang(d, i)}${duoi(d, nhom)}`, v, { ...khoangThang(d, i), nhom: qNhom }, mvt, chu);
  const cot = (ten: string, loc: (x: DongHH) => ThamSo): CotVt<DongHH>[] => [
    { ten, f: x => x.ten }, { ten: `Tiêu hao ${sd.dv}`, so: true, f: x => o(x.ten, x.t, { ...k12T, ...loc(x) }, 'tieuHao') },
    { ten: `Hao hụt ${sd.dv}`, so: true, f: x => o(x.ten, x.h, { ...k12T, ...loc(x) }, 'z14') },
    { ten: '% hao hụt', so: true, f: x => <OHaoHut t={x.t} h={x.h} /> },
  ];
  return (
    <CuaSo tieuDe={`Hao hụt${duoi(d, nhom)}`} onDong={dong}>
      <Mo>% hao hụt = hao hụt ÷ (tiêu hao + hao hụt){sd.coGia ? '' : ', tính theo số dòng'}{d.dau262 && d.dau262 > d.thang[0] ? `, chưa trừ hoàn xuất 262 trước ${thangNgan(d.dau262)}` : ''}. Cần kiểm tra cách ghi hao hụt trước khi kết luận tốt / xấu.</Mo>
      <H3>Theo nhóm, {k12}</H3>
      <BangTran cao="" dong={hN} khoa={x => x.k} trong="Không có dòng nào." cot={[...cot('Nhóm', x => ({ nhom: x.k })), { ten: 'Mã', f: x => <Chip onClick={() => mo({ loai: 'haoHut', nhom: [x.k] })}>Xem mã</Chip> }]} />
      <H3>Theo khối, {k12}</H3>
      <BangTran cao="" dong={hX} khoa={x => x.k} trong="Không có dòng nào." cot={cot('Khối', x => ({ xuong: x.k, nhom: qNhom }))} />
      <H3>Theo tháng</H3>
      <BangTran cao="" dong={d.thang.map((_, i) => i).reverse()} khoa={i => i} cot={[
        { ten: 'Tháng', f: i => nhanThang(d, i) }, { ten: `Tiêu hao ${sd.dv}`, so: true, f: i => oT(i, g.th[i], 'tieuHao') }, { ten: `Hao hụt ${sd.dv}`, so: true, f: i => oT(i, g.hh[i], 'z14') },
        { ten: '% hao hụt', so: true, f: i => ptHH(g.th[i], g.hh[i]) }, { ten: 'Số dòng hao hụt', so: true, f: i => oT(i, g.z[i], 'z14', so(g.z[i])) },
      ]} />
    </CuaSo>
  );
};

const CuaThang: React.FC<Props & { i: number }> = ({ d, sd, i, nhom, mo, dong }) => {
  const r = Object.entries(d.n).filter(([m]) => !nhom.length || nhom.includes(m)).map(([m, x]) => ({ m, t: x.th[i], h: x.hh[i], c: x.cg[i] }))
    .filter(x => x.t || x.h).sort((a, b) => b.t - a.t);
  const T = tong(r.map(x => x.t));
  const o = (m: string, v: number, them: ThamSo, ten: string) => (
    <OSo v={v} chu={sd.o(v)} onClick={moCt(mo, `${tenNhomTH(d, m)} · ${nhanThang(d, i)} · ${ten}`, { ...khoangThang(d, i), nhom: m, ...them })} />
  );
  return (
    <CuaSo tieuDe={`Tiêu hao ${nhanThang(d, i)} theo nhóm`} onDong={dong}>
      <BangTran cao="" dong={r} khoa={x => x.m} trong="Không có dòng nào." cot={[
        { ten: 'Nhóm', f: x => tenNhomTH(d, x.m) }, { ten: `Tiêu hao ${sd.dv}`, so: true, f: x => o(x.m, x.t, { mvt: 'tieuHao' }, NHAN.tieuHao) },
        { ten: '% của tháng', so: true, f: x => pt(T > 0 ? (x.t / T) * 100 : null) }, { ten: 'Hao hụt', so: true, f: x => o(x.m, x.h, { mvt: 'z14' }, NHAN.z14) },
        { ten: '% hao hụt', so: true, f: x => <OHaoHut t={x.t} h={x.h} /> }, { ten: 'Chưa ghép công trình', so: true, f: x => o(x.m, x.c, { chuaGhep: 1 }, 'chưa ghép') },
      ]} />
    </CuaSo>
  );
};

/** Các nhóm vật tư (công trình: thêm từng HEX) của 1 công trình / xưởng */
const CuaNhomCua: React.FC<Props & { tieuDe: string; ct?: string; xuong?: string; con: DongBang[] }> = ({ d, sd, l, nhom, tieuDe, ct, xuong, con, mo, dong }) => {
  const [tab, datTab] = useState<'nhom' | 'hex'>('nhom');
  const n = d.thang.length - 1, laHex = tab === 'hex', qNhom = nhom.join(',') || undefined;
  const { du, dangTai, loi, taiLai } = useTaiVatTu<DanhSachHexTH | ChuaCoTH>(ct && laHex ? urlVatTu('v3/hex', { ct, nhom: qNhom }) : null);
  const ds = xepDong(laHex ? (du && !du.chuaCo ? dongKhoa(du.hex, []) : []) : con.map(x => ({ ...x, k: x.n })));
  const ten = (x: DongBang) => (!laHex ? tenNhomTH(d, x.k) : x.k === '-' ? 'Chưa ghép HEX' : x.k);
  /** x = null: dòng TỔNG */
  const o = (x: DongBang | null, v: number, i: number, j: number, mvt: Mvt) => (
    <OSo v={v} chu={sd.o(v)} onClick={moCt(mo, `${tieuDe}${x ? ` · ${ten(x)}` : duoi(d, nhom)} · ${NHAN[mvt]}${i === j ? ` ${nhanThang(d, i)}` : ''}`,
      { ...khoangThang(d, i, j), ct, xuong, ...(!x ? { nhom: qNhom } : laHex ? { hex: x.k, nhom: qNhom } : { nhom: x.k }), mvt })} />
  );
  const cotSo = (ten: string, f: (x: DongBang) => number, i: number, j: number, mvt: Mvt): CotVt<DongBang> =>
    ({ ten, so: true, f: x => o(x, f(x), i, j, mvt), tong: o(null, tong(ds.map(f)), i, j, mvt) });
  const xuat = () => xuatExcel(`tieu-hao_${tenFileAnToan(tieuDe)}_${tab}_${d.homNay}.xlsx`, cotExcelBang(tab, d, sd.coGia, true), ds, 'Tiêu hao');
  return (
    <CuaSo tieuDe={tieuDe} onDong={dong}>
      <div className="mb-2 flex flex-wrap items-center gap-2">
        {ct && <NutTab<'nhom' | 'hex'> ds={[['nhom', 'Nhóm'], ['hex', 'HEX']]} chon={tab} onChon={datTab} />}
        <NutExcel onXuat={xuat} tat={!ds.length || dangTai} />
        {ct && l.coView(4) && <Chip onClick={() => l.di(4, { ct })}>Tồn đang giữ cho CT này →</Chip>}
      </div>
      {laHex && loi ? <LoiTai chu={loi} onThuLai={taiLai} /> : laHex && (dangTai || !du) ? <DangTai /> : (
        <BangTran key={tab} cao="" dong={ds} khoa={x => x.k} trong="Không có dòng nào." tong cot={[
          { ten: laHex ? 'HEX' : 'Nhóm', f: ten }, ...d.thang.slice(n - 6, n).map((t, i) => cotSo(thangNgan(t), x => x.m[i], n - 6 + i, n - 6 + i, 'tieuHao')),
          cotSo(`6 tháng đủ ${sd.dv}`, x => tong(x.m), n - 6, n - 1, 'tieuHao'),
          { ten: 'TB 3 tháng', so: true, f: x => sd.o(khuc(x.m, 3, 6) / 3), tong: sd.o(tong(ds.map(x => khuc(x.m, 3, 6))) / 3) },
          cotSo('Tháng này', x => x.nay, n, n, 'tieuHao'), cotSo('Hao hụt 6 tháng', x => x.hh, n - 6, n - 1, 'z14'), { ten: '% hao hụt', so: true, f: x => <OHaoHut t={tong(x.m)} h={x.hh} /> },
          { ten: 'Số mã', so: true, f: x => so(x.so) },
        ]} />
      )}
    </CuaSo>
  );
};

const CuaMa: React.FC<Props & { x: MaTH }> = ({ d, sd, l, x, mo, dong }) => {
  const po = x[12], n = d.thang.length - 1;
  const ct = (ten: string, loc: ThamSo) => moCt(mo, `${x[0]} · ${x[1]} · ${ten}`, { ...loc, ma: x[0] });
  return (
    <CuaSo tieuDe={`${x[0]} · ${x[1]}`} onDong={dong}>
      <p className="mb-2 text-sm">Nhóm <b>{tenNhomTH(d, x[2])}</b> · TB 3 tháng <b>{sd.f(khuc(x[4], 9, 12) / 3)}</b> ({so(x[7], 1)} {x[3]}/tháng) · Tồn <b>
        {x[8] === null ? `không có ở kỳ chốt ${ngayNgan(d.ton)}` : `${chuSL(x[8])} ${x[9] ?? ''}`}</b> · Đủ dùng <b>{duDung(x[11])}</b> <NhanBac bac={x[10]} /></p>
      <p className="mb-2 flex flex-wrap items-center gap-2 text-sm">
        {l.coView(1) && <Chip onClick={() => l.di(1, { ma: x[0] }, false)}>Hồ sơ mã →</Chip>}
        <Chip onClick={ct('13 tháng', khoangThang(d, n - 12, n))}>Chứng từ 13 tháng →</Chip>
        {!po ? 'Không có PO đang về.' : l.coView(2)
          ? <Chip onClick={() => l.di(2, { ma: x[0], tab: 've' }, false)}>Đang về: {so(po[0])} dòng →</Chip> : `Đang về: ${so(po[0])} dòng.`}
      </p>
      <ChuGiai muc={[]} them={<GiaiNetDut chu={`${nhanKhoang(d.thang).nay} mới tới ${ngayNgan(d.toi)}`} />} />
      <CotDonGian nhan={d.thang.slice(-13).map(thangNgan)} v={x[4].map(duong)} mau={VIZ.mot} f={soCot(sd.coGia, x[4])} net={[12]} cao={260} moTa={`Tiêu hao theo tháng của mã ${x[0]}`}
        bam={i => { if (x[4][i]) ct(`tiêu hao ${nhanThang(d, n - 12 + i)}`, { ...khoangThang(d, n - 12 + i), mvt: 'tieuHao' })(); }} />
    </CuaSo>
  );
};

/** Mã sắp hết: có PO quá ngày hẹn / không có PO đang về */
const CuaB6: React.FC<Props & { kieu: 'tre' | 'khong'; ds: MaTH[] }> = ({ d, sd, l, kieu, ds, dong }) => {
  const tre = kieu === 'tre';
  return (
    <CuaSo tieuDe={tre ? 'Mã sắp hết có PO quá ngày hẹn' : 'Mã kho chung sắp hết (đủ dùng dưới 1 tháng)'} onDong={dong}>
      <BangTran cao="" dong={ds} khoa={x => x[0]} trong="Không có dòng nào." cot={[
        { ten: 'Mã', f: x => <NutChu onClick={l.coView(2) ? () => l.di(2, { ma: x[0], tab: tre ? 've' : 'dat' }, false) : null}>{x[0]}</NutChu> },
        { ten: 'Tên', f: x => x[1] }, { ten: 'Nhóm', f: x => tenNhomTH(d, x[2]) }, { ten: 'Tồn', so: true, f: x => `${chuSL(x[8])} ${x[9] ?? ''}` },
        { ten: 'Đủ dùng', so: true, lop: 'whitespace-nowrap', f: x => duDung(x[11]) }, { ten: `TB 3 tháng ${sd.dv}`, so: true, f: x => sd.o(khuc(x[4], 9, 12) / 3) },
        { ten: 'Còn (ngày)', so: true, f: x => chuNgayCon(x) },
        ...(tre || ds.some(x => x[12]) ? [
          { ten: 'Dòng đang về', so: true, f: (x: MaTH) => so(x[12]?.[0]) }, { ten: 'quá ngày hẹn', so: true, f: (x: MaTH) => so(x[12]?.[2]) },
          { ten: 'trong đó trễ', so: true, f: (x: MaTH) => so(x[12]?.[3]) },
        ] : []),
      ]} />
    </CuaSo>
  );
};

export const CuaSoTieuHao: React.FC<Props & { c: CuaSoTH }> = ({ c, ...p }) => {
  const { d, sd, l, nhom, mo, dong } = p;
  const kh = nhanKhoang(d.thang);
  switch (c.loai) {
    case 'lenh': return <CuaLenh {...p} />;
    case 'haoHut': return <CuaHaoHut {...p} cua={c.nhom} />;
    case 'haoHutThang': return <CuaHaoHutThang {...p} />;
    case 'thang': return <CuaThang {...p} i={c.i} />;
    case 'nhomCua': return <CuaNhomCua {...p} tieuDe={c.tieuDe} ct={c.ct} xuong={c.xuong} con={c.con} />;
    case 'chungTu': return <CuaChungTu yc={c.yc} sd={sd} onDong={dong} />;
    case 'ma': return <CuaMa {...p} x={c.x} />;
    case 'b6': return <CuaB6 {...p} kieu={c.kieu} ds={c.ds} />;
    case 'vang': return (
      <CuaSo tieuDe={`Nhóm về dưới 10% xuất, ${kh.k3}`} onDong={dong}>
        <BangTran cao="" dong={c.ds} khoa={x => x.m} cot={[
          { ten: 'Nhóm', f: x => <NutChu onClick={x.m !== '-' && l.coView(2) ? () => l.di(2, { nhom: x.m, tab: 've' }) : null}>{x.ten}</NutChu> },
          { ten: sd.coGia ? 'Về (triệu)' : 'Số mã về', so: true, f: x => so(x.a) }, { ten: sd.coGia ? 'Xuất (triệu)' : 'Số mã xuất', so: true, f: x => so(x.b) },
          { ten: 'Về ÷ xuất', so: true, f: x => pt((x.a / x.b) * 100) },
        ]} />
      </CuaSo>
    );
    case 'g0': return (
      <CuaSo tieuDe="Chứng từ giá trị 0" onDong={dong}>
        <BangTran cao="" dong={Object.entries(d.n).filter(([m, x]) => x.g0[0] && (!nhom.length || nhom.includes(m)))} khoa={x => x[0]} trong="Không có dòng nào." cot={[
          { ten: 'Nhóm', f: x => tenNhomTH(d, x[0]) }, { ten: 'Số dòng', so: true, f: x => <OSo v={x[1].g0[0]} chu={so(x[1].g0[0])} onClick={moCt(mo, `${tenNhomTH(d, x[0])} · giá trị 0`, { ...khoangThang(d, d.thang.length - 13, d.thang.length - 1), nhom: x[0], g0: 1 })} /> }, { ten: 'Số mã', so: true, f: x => so(x[1].g0[1]) },
        ]} />
      </CuaSo>
    );
    case 'an': return (
      <CuaSo tieuDe={`Không tính: BTP / TP xuất lại vào lệnh (đã tính ở lệnh BTP), ${kh.k3}`} onDong={dong}>
        <BangTran cao="" dong={d.an} khoa={x => x[0]} trong="Không có dòng nào." cot={[
          { ten: 'Nhóm / loại', f: x => tenAn(x[0]) }, { ten: `Tiêu hao ${sd.dv}`, so: true, f: x => sd.o(x[1]) }, { ten: `Hao hụt ${sd.dv}`, so: true, f: x => sd.o(x[2]) },
        ]} />
      </CuaSo>
    );
    case 'chu': return <CuaSo tieuDe={c.tieuDe} onDong={dong}><p className="text-sm">{c.chu}</p></CuaSo>;
  }
};
