import React, { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Check, EyeOff, RotateCcw } from 'lucide-react';
import { useToast } from '../../../context/ToastContext';
import { doiTrangThaiAnh, LoiBanVatTu, type AnhNoiBo, type TrangThaiAnh } from '../../../services/banVatTuApi';
import { DUONG_DM, type HoSoMa as HoSo } from '../../../services/vtDanhMucApi';
import { ngayNam, so, tien } from '../../../utils/vatTuFormat';
import { AnhNoiBoImg, XemAnhNoiBo } from '../../BanVatTu/AnhNoiBo';
import { anhCanDuyet, chuThichAnh } from '../../BanVatTu/xuLy';
import { ChuGiai, CuaSo, GiaTheoThang, LoiTai, THE, urlVatTu, useLocVatTu, useTaiVatTu, VIZ, type SoView } from '../chung';
import { CO, CO_NGHI, LOAI, dem, gia, mucGia, nhomDay, tieuDeGia, type KhoDm, type MaDm } from './xuLy';

// Hồ sơ 1 mã: 4 số chính + giá 12 tháng trước, rồi hàng ảnh thu nhỏ (duyệt / ẩn khi có quyền ban_vat_tu_sua), NCC, công trình, thuộc tính, PR mở
const NUT_ANH = 'inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-semibold text-slate-700 hover:border-slate-400 disabled:opacity-60 [@media(pointer:coarse)]:min-h-[40px]';
const NUT_DI = 'rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-sm font-semibold text-slate-700 hover:border-slate-400 [@media(pointer:coarse)]:min-h-[40px]';
const BAO_ANH: Record<TrangThaiAnh, string> = { da_duyet: 'Đã xác nhận đúng ảnh', an: 'Đã ẩn ảnh', tu_dong: 'Đã bỏ xác nhận' };

const O: React.FC<{ ten: string; so: ReactNode; phu: ReactNode }> = ({ ten, so: s, phu }) => (
  <div className={THE}>
    <h3 className="text-[0.8125rem] font-semibold text-slate-500">{ten}</h3>
    <div className="text-[1.1875rem] font-bold tabular-nums">{s}</div>
    <div className="text-xs text-slate-500">{phu}</div>
  </div>
);

const KhoiAnh: React.FC<{ x: MaDm; anh: AnhNoiBo[]; coSua: boolean; onDoi: () => void }> = ({ x, anh, coSua, onDoi }) => {
  const { showToast } = useToast();
  const [xem, datXem] = useState<number | null>(null);
  const [dang, datDang] = useState<number | null>(null);
  const [vuaAn, datVuaAn] = useState<AnhNoiBo | null>(null);
  const dongXem = useCallback(() => datXem(null), []);
  // Esc khi đang xem ảnh lớn chỉ đóng ảnh, không đóng hồ sơ bên dưới
  useEffect(() => {
    if (xem === null) return;
    const h = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopImmediatePropagation(); datXem(null); } };
    window.addEventListener('keydown', h, true);
    return () => window.removeEventListener('keydown', h, true);
  }, [xem]);
  const doi = async (a: AnhNoiBo, tt: TrangThaiAnh) => {
    if (tt === 'an' && !window.confirm(`Ẩn ảnh "${chuThichAnh(a)}" khỏi mã ${x.ma}?\nChỉ ẩn khi ảnh KHÔNG phải của mã này.`)) return;
    datDang(a.id);
    try {
      const kq = await doiTrangThaiAnh(a.id, tt);
      datVuaAn(kq === 'an' ? a : null);
      showToast(BAO_ANH[kq], 'success');
      onDoi();
    } catch (e) {
      showToast(e instanceof LoiBanVatTu ? e.message : 'Không đổi được trạng thái ảnh, hãy thử lại', 'error');
    } finally {
      datDang(null);
    }
  };
  return (
    <>
      {anh.length > 0 && (
        <div className="mb-3 flex flex-wrap gap-2">
          {anh.map((a, i) => (
            <figure key={a.id} className="w-32">
              <button type="button" onClick={() => datXem(i)} aria-label={`Xem lớn ảnh ${i + 1}`} className="block w-full">
                <AnhNoiBoImg anh={a} alt={`Ảnh ${x.ten}`} contain className={`h-24 w-full rounded-lg border bg-slate-50 ${anhCanDuyet(a) ? 'border-dashed border-[#E8833A]' : 'border-slate-200'}`}
                  duPhong={<span className="flex h-24 items-center justify-center rounded-lg border border-dashed border-slate-300 text-xs text-slate-400">không tải được ảnh</span>} />
              </button>
              <figcaption className="mt-1 text-[0.6875rem] leading-tight text-slate-500">
                {a.trangThai === 'da_duyet' ? 'Ảnh mẫu, đã duyệt' : anhCanDuyet(a) ? 'Ghép tự động, chưa chắc đúng' : 'Ảnh mẫu'}
                {a.congTrinh ? ` · ${a.congTrinh}` : ''}{a.codeVatLieu ? ` · ${a.codeVatLieu}` : ''}
              </figcaption>
              {coSua && (
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {a.trangThai === 'da_duyet'
                    ? <button type="button" className={NUT_ANH} disabled={dang !== null} onClick={() => void doi(a, 'tu_dong')}><RotateCcw size={13} aria-hidden />Bỏ duyệt</button>
                    : <button type="button" className={NUT_ANH} disabled={dang !== null} onClick={() => void doi(a, 'da_duyet')}><Check size={13} aria-hidden />Đúng ảnh</button>}
                  <button type="button" className={NUT_ANH} disabled={dang !== null} onClick={() => void doi(a, 'an')}><EyeOff size={13} aria-hidden />Ẩn ảnh</button>
                </div>
              )}
            </figure>
          ))}
        </div>
      )}
      {vuaAn && (
        <p className="mb-3 flex flex-wrap items-center gap-2 rounded-lg bg-slate-100 px-3 py-2 text-sm">
          Đã ẩn ảnh {chuThichAnh(vuaAn)}.
          <button type="button" className={NUT_ANH} disabled={dang !== null} onClick={() => void doi(vuaAn, vuaAn.trangThai)}>Hoàn tác</button>
        </p>
      )}
      {xem !== null && anh.length > 0 && (
        <XemAnhNoiBo ds={anh} start={xem} ten={x.ten} coQuyenSua={coSua} dangDoi={dang} onDoi={(a, tt) => void doi(a, tt)} onDong={dongXem} />
      )}
    </>
  );
};

/** Lịch sử giá 12 tháng (03/12/2026 vẽ lại): trục ngang theo ngày thật, đường bậc, chấm từng lần mua, trục đứng bám khoảng giá */
const KhoiGia: React.FC<{ x: MaDm; gia: Array<[string, number]> }> = ({ x, gia: g }) => {
  const gMax = g.reduce((m, r) => Math.max(m, r[1]), 0);
  const [k, dv] = gMax >= 1_000_000 ? [1e6, 'triệu đồng'] : gMax >= 10_000 ? [1000, 'nghìn đồng'] : [1, 'đồng'];
  const diem = g.map((r): [string, number] => [r[0], r[1] / k]);
  const v = diem.map(d => d[1]), thap = Math.min(...v), cao = Math.max(...v);
  const f = (n: number) => so(n, k === 1e6 ? 2 : n < 10 ? 2 : n % 1 ? 1 : 0);
  const doi = thap > 0 ? ((cao - thap) / thap) * 100 : 0;
  const soThap = dem(v, n => Math.abs(n - thap) < 1e-9);
  const dvt = x.dvt || 'ĐVT';
  return (
    <section className={`${THE} mb-3`}>
      <h3 className="text-[0.9375rem] font-bold">{tieuDeGia(g.map(r => r[1]))}</h3>
      <div className="mb-1 text-xs text-slate-500">
        {g.length > 1
          ? <>Giá {dv} / {dvt} theo ngày PR · thấp nhất <b className="text-slate-700">{f(thap)}</b> ({so(soThap)}/{so(g.length)} dòng), cao nhất <b className="text-slate-700">{f(cao)}</b> — chênh {so(doi, doi < 10 ? 1 : 0)}%</>
          : `Giá ${dv} / ${dvt}`}
      </div>
      {g.length > 1 && (
        <>
          <ChuGiai muc={[[VIZ.mot, 'Giá bình quân tháng (cột nhạt = thấp → cao trong tháng)'], [VIZ.tot, 'Giá thấp nhất 12 tháng']]} />
          <GiaTheoThang diem={diem} f={f}
            fMeo={t => `T${Number(t.thang.slice(5))}/${t.thang.slice(2, 4)}: ${so(t.n)} dòng · bình quân ${so(Math.round(t.bq * k))} đ${t.hi > t.lo ? ` · thấp ${so(Math.round(t.lo * k))} – cao ${so(Math.round(t.hi * k))}` : ''}${t.bq > thap ? ` (+${so(((t.bq - thap) / thap) * 100, 1)}% so thấp nhất)` : ''}`}
            moTa={`Giá mua theo tháng trong 12 tháng của ${x.ten}`} />
          <BangMucGia g={g} k={k} f={f} />
        </>
      )}
    </section>
  );
};

/** 03/12/2026: các mức giá đã trả, xếp từ cao xuống thấp như trục biểu đồ — đọc ngay "mua chủ yếu ở giá nào" */
const SO_MUC = 6;
const BangMucGia: React.FC<{ g: Array<[string, number]>; k: number; f: (n: number) => string }> = ({ g, k, f }) => {
  const tat = mucGia(g);
  if (tat.length < 2) return null;
  // giữ SO_MUC mức nhiều dòng nhất (luôn giữ mức thấp nhất), rồi xếp theo giá giảm dần
  const giu = new Set(tat.slice(0, SO_MUC).map(m => m.gia)), thapNhat = tat.find(m => m.thap)!;
  giu.add(thapNhat.gia);
  const hien = tat.filter(m => giu.has(m.gia)).sort((a, b) => b.gia - a.gia), con = tat.filter(m => !giu.has(m.gia));
  const nMax = Math.max(...hien.map(m => m.n));
  return (
    <div className="mt-2 border-t border-slate-200 pt-2 text-xs">
      <div className="mb-1 font-semibold text-slate-600">Số dòng mua ở từng mức giá ({so(tat.length)} mức)</div>
      <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1 tabular-nums">
        {hien.map(m => (
          <React.Fragment key={m.gia}>
            <span className={`text-right font-semibold ${m.thap ? 'text-[#15803D]' : 'text-slate-800'}`}>{f(m.gia / k)}</span>
            <span className="flex min-w-0 items-center gap-2">
              <span className="h-2.5 shrink-0 rounded-sm" style={{ width: `${Math.max(1.5, (m.n / nMax) * 45)}%`, background: m.thap ? VIZ.tot : VIZ.mot }} />
              <span className="whitespace-nowrap text-slate-700"><b>{so(m.n)}</b> dòng ({so((m.n / g.length) * 100)}%)</span>
              <span className="truncate text-slate-500">{m.d0 === m.d1 ? ngayNam(m.d0) : `${ngayNam(m.d0)} – ${ngayNam(m.d1)}`}{m.thap && ' · thấp nhất'}</span>
            </span>
          </React.Fragment>
        ))}
      </div>
      {con.length > 0 && <div className="mt-1 text-slate-500">+ {so(con.length)} mức khác, {so(con.reduce((t, m) => t + m.n, 0))} dòng</div>}
    </div>
  );
};

const Dong: React.FC<{ nhan: string; children: ReactNode }> = ({ nhan, children }) => (
  <div className="grid gap-x-3 border-b border-slate-200 py-2 sm:grid-cols-[130px_1fr]">
    <dt className="text-slate-500">{nhan}</dt><dd className="min-w-0 break-words">{children}</dd>
  </div>
);
/** Danh sách gọn trên 1 dòng (03/12/2026): hiện `dau` mục đầu, ngăn bằng " · ", nút "+N" mở hết; `them` = số mục máy chủ không gửi */
const DsGon: React.FC<{ ds: Array<{ k: string; chu: ReactNode; meo?: string }>; dau?: number; them?: number; donVi: string }> = ({ ds, dau = 4, them = 0, donVi }) => {
  const [mo, datMo] = useState(false);
  const hien = mo ? ds : ds.slice(0, dau), con = ds.length - hien.length + them;
  return (
    <span className="leading-6">
      {hien.map((x, i) => <React.Fragment key={x.k}>{i > 0 && <span className="text-slate-400"> · </span>}<span className="whitespace-nowrap" title={x.meo}>{x.chu}</span></React.Fragment>)}
      {con > 0 && (ds.length > hien.length
        ? <button type="button" onClick={() => datMo(true)} className="ml-1.5 text-xs font-semibold text-slate-500 underline-offset-2 hover:text-slate-900 hover:underline">+{so(con)} {donVi}</button>
        : <span className="ml-1.5 text-xs text-slate-500">+{so(con)} {donVi}</span>)}
    </span>
  );
};

export const HoSoMa: React.FC<{ kho: KhoDm; x: MaDm; onDong: () => void; onDoiAnh: () => void }> = ({ kho, x, onDong, onDoiAnh }) => {
  const { di, coView } = useLocVatTu();
  const { du: h, dangTai, loi, taiLai } = useTaiVatTu<HoSo>(urlVatTu(DUONG_DM.hoSo, { ma: x.ma }));
  const coGia = kho.du.coGia;
  const nut: Array<[SoView, string, () => void]> = [
    [2, 'Đặt – Mua →', () => di(2, { tab: 'dat', ma: x.ma }, false)], [3, 'Tiêu hao →', () => di(3, { tab: 'ma', ma: x.ma }, false)],
    [4, 'Tồn của mã →', () => di(4, /^\d{3}$/.test(x.nhom) ? { ma: x.ma, nhom: x.nhom } : { ma: x.ma }, false)], [5, 'Dữ liệu PR/PO →', () => di(5, { ma: x.ma }, false)],
  ];
  return (
    <CuaSo lon tieuDe={`${x.ma} · ${x.ten}`} onDong={onDong}>
      {loi && <div className="mb-3 grid grid-cols-12"><LoiTai chu={loi} onThuLai={taiLai} /></div>}
      <div className={`mb-3 grid grid-cols-1 gap-3 sm:grid-cols-2 ${coGia ? 'lg:grid-cols-4' : ''}`}>
        <O ten="Số lần mua" so={`${so(x.po)} PO`} phu={`${so(x.dong)} dòng · từ ${ngayNam(x.d0)} tới ${ngayNam(x.d1)}`} />
        <O ten="Đã mua" so={`${so(x.sl, x.sl % 1 ? 1 : 0)} ${x.dvt}`} phu={coGia ? `${tien(x.tien)} theo giá PO` : ''} />
        {coGia && <O ten="Giá gần nhất" so={gia(x.gN) + (x.gN ? ' đ' : '')} phu={<>{x.gl12 > 0 ? <>12 tháng: thấp {gia(x.gl12)} · cao {gia(x.gh12)}</> : <>từ {ngayNam(x.d0)}: thấp {gia(x.gl)} · cao {gia(x.gh)}</>}{x.nhom === '110' && <><br />kính mua theo tấm, giá đổi theo kích thước</>}</>} />}
        {coGia && <O ten="Nhà cung cấp" so={so(x.soNcc)} phu={`gần nhất: ${x.ncc || '—'}`} />}
      </div>
      {!h && dangTai && <p role="status" className="mb-3 text-sm text-slate-500">Đang tải ảnh, lịch sử giá, công trình…</p>}
      {/* 03/12/2026: 2 cột trên màn rộng — trái giá + ảnh, phải thông tin + nút đi tiếp (trước xếp dọc, cửa sổ lớn trống nửa phải) */}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="min-w-0">
          {h?.gia && <KhoiGia x={x} gia={h.gia} />}
          {/* không có quyền giá thì cột trái chỉ còn ảnh */}
          {h && !h.gia && <KhoiAnh x={x} anh={h.anh} coSua={h.coSua} onDoi={() => { taiLai(); onDoiAnh(); }} />}
        </div>
        <div className="min-w-0">
          <dl className="border-t border-slate-200 text-sm">
            <Dong nhan="Nhóm SAP">{nhomDay(kho.du, x.nhom)} · {LOAI[x.loai]}</Dong>
            {h && (
              <>
                <Dong nhan="Thuộc tính">
                  {!h.thuocTinh ? 'Chưa có thuộc tính MP (bảng thuộc tính mới có cho mã đang tồn)'
                    : h.thuocTinh.map((t, i) => <React.Fragment key={t.ten}>{i > 0 && ' · '}{t.ten}: {t.gt ? <b>{t.gt}</b> : '—'}{t.suy && ' (suy từ tên)'}</React.Fragment>)}
                </Dong>
                {h.ncc && (
                  <Dong nhan="Nhà cung cấp">
                    <DsGon donVi="nhà khác" dau={3} them={Math.max(0, x.soNcc - h.ncc.length)}
                      ds={h.ncc.map(([t, n, v]) => ({ k: t, chu: <>{t} <b>{tien(v)}</b></>, meo: `${t}: ${so(n)} dòng, ${tien(v)}` }))} />
                  </Dong>
                )}
                <Dong nhan={`Công trình (${so(x.soCt)} mã · số dòng)`}>
                  {h.ct.length ? <DsGon donVi="mã CT" dau={6} them={Math.max(0, x.soCt - h.ct.length)}
                    ds={h.ct.map(([c, t, n]) => ({ k: c, chu: <>{c} <span className="text-slate-500">({so(n)})</span></>, meo: `${c}${t ? ` ${t}` : ''} · ${so(n)} dòng` }))} />
                    : 'không ghi mã CT (dùng chung / SDC)'}
                </Dong>
              </>
            )}
            <Dong nhan="PR đang mở">{x.prMo ? `${so(x.prMo)} dòng (gồm dòng đã có PO, chưa xong)` : 'không có'}</Dong>
            {(x.f & CO_NGHI) > 0 && <Dong nhan="Nghi giá sai">giá lệch hơn 10 lần so với giá thường mua hoặc giá bình quân master, nên tổng tiền có thể sai</Dong>}
            {(x.f & CO.dongChuaNhan) > 0 && <Dong nhan="Lưu ý">đã đặt PO rồi đóng, chưa nhận hàng</Dong>}
          </dl>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {/* 02/12/2026: các trang 2–5 không còn ẩn 806 / 4xx => mọi loại mã đều đi tiếp được */}
            {nut.filter(([v]) => coView(v)).map(([v, t, f]) => <button key={v} type="button" className={NUT_DI} onClick={f}>{t}</button>)}
          </div>
        </div>
      </div>
      {/* 03/12/2026: ảnh thành hàng riêng dưới cả 2 cột — để dưới biểu đồ thì cột phải trống, để cột phải thì cột trái trống */}
      {h?.gia && h.anh.length > 0 && (
        <div className="mt-4 border-t border-slate-200 pt-3">
          <div className="mb-2 text-sm text-slate-500">Ảnh mẫu ({so(h.anh.length)})</div>
          <KhoiAnh x={x} anh={h.anh} coSua={h.coSua} onDoi={() => { taiLai(); onDoiAnh(); }} />
        </div>
      )}
    </CuaSo>
  );
};
