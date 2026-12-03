import React, { useMemo, useState } from 'react';
import type { DongChoGc, LoaiGcCt, MonGc, MuaGc } from '../../../services/vtGiaCongApi';
import { ngayNam, pt, so, thangNgan } from '../../../utils/vatTuFormat';
import {
  BangNhiet, BangTran, BangVatTu, ChuGiai, CuaSo, DangTai, DuongNhieu, KhungBieuDo, LoiTai, MAU, NutChu, NutTab, THE, ThanhDonGian, ThanhO, VIZ,
  meo, urlVatTu, useTaiVatTu, xuatExcel, type BoLocVatTu, type CotVt, type KyLoc,
} from '../chung';
import { ghiKy } from '../DuLieu/xuLy';
import { NutXuat } from '../v2/bang';
import { giaGon, tienGon } from '../v2/khoiMua';
import { tenNccNgan, themKy } from '../v2/mua';
import {
  bangGia, chiTietCt, choTheoLoai, doiPt, giaTheoQuy, maTranThang, nccMua, nhanQuy, theoCt, theoLoaiMua, tomTatO, tongCho,
  type CtGc, type DongGia, type HangThang, type NccGc,
} from './xuLy';

// ============================================================================
// KHỐI "LOẠI GIA CÔNG" ở trang 2 Đặt – Mua (02/12/2026) — chỉ hiện khi bộ lọc Nhóm SAP có 806 (DatMua.tsx gắn; chỉ lọc 806 thì
// thay 2 khối "mua gì theo nhóm SAP" / "NCC" vốn chỉ còn 1 thanh "806 Gia công"). Tải /api/vat-tu/gc/mua khi khối hiện (theo kỳ trang).
//   A theo loại (tiền / số dòng, so kỳ trước) · D chờ về / trễ theo loại (cạnh A) · B bảng nhiệt tháng PR × loại · C NCC chính
//   E theo công trình (bảng + cửa sổ loại × NCC, xuất Excel) · F đơn giá so NCC: sấy gỗ theo m³ (loại gỗ + quy cách), đá theo ĐVT.
// Bấm 1 loại (A, D, tên loại ở B) => CỬA SỔ CHI TIẾT loại đó (gc/loai): món vật tư cụ thể, dòng chờ về / trễ từng PR, NCC, công trình,
// theo tháng — 02/12/2026 thay kiểu lọc chéo cũ (tô nhạt + chip "Đang xem") vì bấm không ra thông tin mới. Không quyền giá: số dòng, không NCC / đơn giá.
// ============================================================================

const pct0 = (v: number | null | undefined) => pt(v, 0);
const tenNgan = (s: string, n = 30) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const tenNcc = (d: MuaGc, i: number) => (i ? tenNccNgan(d.ncc[i]?.[1] ?? '') : 'Chưa có NCC');
const doiChu = (v: number | null) => (v === null ? '' : `${v > 0 ? '+' : v < 0 ? '−' : ''}${so(Math.abs(v), Math.abs(v) < 10 ? 1 : 0)}%`);
type CuaSoGc = { loai: 'ct'; x: CtGc } | { loai: 'gia'; k: string; g: DongGia } | { loai: 'loai'; i: number | null; j: number | null; tab: TabLoai };

export const KhoiMuaGc: React.FC<{ k: KyLoc | null; bl: BoLocVatTu; chi: boolean }> = ({ k, bl, chi }) => {
  const { du, dangTai, loi, taiLai } = useTaiVatTu<MuaGc>(themKy(urlVatTu('gc/mua'), k));
  // Chỉ lọc 806: các khối nằm ngay sau thẻ số, thay khối theo nhóm SAP — không cần tiêu đề phần (tiêu đề khối đã ghi "gia công")
  const tieuDe = chi ? null : (
    <h2 className="col-span-12 mt-3 border-t border-slate-200 pt-4 text-base font-bold text-slate-800">
      Loại gia công <span className="text-xs font-normal text-slate-500">nhóm 806 chia theo tên vật tư: sấy gỗ, đá, khung, nguyên chiếc, kim loại… — phần này chỉ tính nhóm 806</span>
    </h2>
  );
  if (!du) {
    return <>{tieuDe}<section className={`col-span-12 ${THE}`}>{loi ? <LoiTai chu={`Loại gia công: ${loi}`} onThuLai={taiLai} /> : <DangTai chu="Đang tải số gia công…" />}</section></>;
  }
  return <>{tieuDe}<NoiDungMua d={du} k={k} bl={bl} cu={dangTai} /></>;
};

const NoiDungMua: React.FC<{ d: MuaGc; k: KyLoc | null; bl: BoLocVatTu; cu: boolean }> = ({ d, k, bl, cu }) => {
  const [theo, datTheo] = useState<'tien' | 'dong'>(d.coGia ? 'tien' : 'dong');
  const [mo, datMo] = useState<CuaSoGc | null>(null);
  const g = d.coGia && theo === 'tien';
  const loai = useMemo(() => theoLoaiMua(d), [d]);
  const thuTu = useMemo(() => loai.map(x => x.i), [loai]);
  const tenL = (i: number) => d.loai[i]?.[1] ?? '?';
  /** i = loại (null = mọi loại, chỉ khi có tháng j); j = chỉ số tháng trong d.thang (null = cả kỳ) */
  const moLoai = (i: number | null, tab: TabLoai = 'mon', j: number | null = null) => datMo({ loai: 'loai', i, j, tab });
  const ky = d.ky ? (k && k.tu === d.ky.tu && k.den === d.ky.den ? k.nhan : `${ngayNam(d.tu)}–${ngayNam(d.den)}`) : '12 tháng';
  const kt = d.ky ? (k && k.tu === d.ky.tu ? k.nhanTruoc : `${ngayNam(d.truocTu)}–${ngayNam(d.truocDen)}`) : '12 tháng trước';
  const doanKy = `theo ngày PR ${ngayNam(d.tu)}–${ngayNam(d.den)}`;
  const iSay = d.loai.findIndex(x => x[0] === 'say');
  // Sấy gỗ ghi SL theo dm³: máy chủ đã chia 1.000 SL + tiền (đơn giá / m³ giữ nguyên) => chỉ ghi chú nhỏ, không còn cảnh báo
  const ghiChuDm3 = d.quyDoiDm3[0] > 0 && (
    <p className="mb-1.5 text-xs text-slate-500">
      Đã quy đổi dm³ → m³ {so(d.quyDoiDm3[0])} dòng sấy gỗ (file ghi SL theo dm³ dưới ĐVT M3: SL và tiền đã chia 1.000{d.quyDoiDm3[1] !== null ? `, còn ${tienGon(d.quyDoiDm3[1])}` : ''}).
    </p>
  );

  // ----- A. theo loại -----
  const v = (x: { tien: number; soDong: number }) => (g ? x.tien : x.soDong);
  const tongA = loai.reduce((s, x) => s + v(x), 0), tongTruoc = loai.reduce((s, x) => s + (g ? x.truocTien : x.truocDong), 0);
  const dsA = loai.filter(x => v(x) > 0);
  const top3 = dsA.slice(0, 3), pt3 = tongA ? (top3.reduce((s, x) => s + v(x), 0) / tongA) * 100 : null;
  const fA = (x: number) => (g ? tienGon(x) : `${so(x)} dòng`);
  const tdA = !dsA.length ? `Không có dòng PR gia công nào trong ${ky}`
    : `${ky}: gia công ${fA(tongA)}${tongTruoc ? ` (${kt}: ${fA(tongTruoc)})` : ''} — ${top3.map(x => tenL(x.i)).join(', ')} chiếm ${pct0(pt3)}`;
  const khoiA = (
    <KhungBieuDo rong="c6" tieuDe={tdA}
      nguon={<span className="inline-flex flex-wrap items-center gap-2">{g ? 'Tiền đặt (dòng có PO)' : 'Số dòng PR'} theo loại · bấm loại xem món vật tư, NCC, công trình, dòng chờ</span>}
      chuThich={`Loại chia theo TÊN vật tư (bỏ dấu, bỏ tiền tố GC / GIA CÔNG / CC&GC), thứ tự ưu tiên: sấy gỗ → CCLĐ (điện, đèn, kính) → đá → nguyên chiếc → bọc nệm → lan can → khung sắt / inox → khung / chi tiết gỗ (cả máy mộc MM, tiện gỗ, nút gỗ) → cửa → hoàn thiện (sơn, mạ, cẩn, khảm, vẽ, chạm) → composite → kim loại (tay nắm, tiện inox / đồng, bản lề…) → CNC / ván / vách → khác. Dòng PR không HỦY ${doanKy}; tiền = dòng có PO như số "Đặt mua" của trang, số dòng gồm cả dòng chưa PO. Chữ bên phải: ${g ? 'tiền · % · so kỳ trước' : 'số dòng · % · so kỳ trước'}. Khung gỗ theo tên mà NCC là xưởng chỉ làm kim loại (Cơ khí Mỹ Anh, K.C.S, Lộc Phát, Tâm Phát Hưng…) tính vào Khung sắt / inox. Sấy gỗ ghi SL theo dm³ đã quy đổi về m³ (SL, tiền ÷ 1.000).`}>
      {ghiChuDm3}
      {d.coGia && <div className="mb-1.5"><NutTab ds={[['tien', 'Theo tiền'], ['dong', 'Theo số dòng']]} chon={theo} onChon={datTheo} /></div>}
      {dsA.length ? (
        <ThanhDonGian L={190} lop={[{ ten: g ? 'Tiền đặt' : 'Số dòng', mau: VIZ.mot }]} dv={g ? 'tỷ' : 'dòng'} f={x => (g ? so(x, x < 10 ? 1 : 0) : so(x))}
          dong={dsA.map(x => {
            const tr = g ? x.truocTien : x.truocDong;
            return {
              x, ten: tenL(x.i), v: [g ? x.tien / 1000 : x.soDong], mau: VIZ.mot,
              meo: `${tenL(x.i)}\n${so(x.soDong)} dòng PR · ${so(x.soCt)} công trình${d.coGia ? ` · ${so(x.soNcc)} NCC${x.nccChinh ? `, chính: ${tenNcc(d, x.nccChinh)} (${tienGon(x.tienNccChinh)})` : ''}` : ''}\n${kt}: ${fA(tr)}`,
              phai: `${fA(v(x))} · ${pct0(tongA ? (v(x) / tongA) * 100 : null)}${tr ? ` · ${doiChu(doiPt(v(x), tr)) || '='}` : ''}`,
            };
          })}
          bam={y => moLoai(y.x.i)} />
      ) : <p className="py-6 text-center text-sm text-slate-500">Không có dòng nào trong kỳ.</p>}
    </KhungBieuDo>
  );

  // ----- B. theo tháng PR × loại: bảng nhiệt (cột chồng cũ khó đọc khi 1 tháng vọt lên, phần màu nhỏ khó bấm) -----
  const mt = useMemo(() => maTranThang(d, thuTu, g), [d, thuTu, g]);
  const nay = d.homNay.slice(0, 7), iDo = d.thang.indexOf(nay);
  const fB = (x: number) => (g ? (x < 0.05 ? '<0.1' : so(x, x < 10 ? 1 : 0)) : so(x));
  const iMax = mt.tongThang.reduce((m, x, i) => (x > mt.tongThang[m] ? i : m), 0);
  const tongB = mt.tongThang.reduce((s, x) => s + x, 0);
  const tdB = !tongB ? 'Không có dòng gia công theo tháng'
    : (() => {
      // Loại lớn nhất của tháng nhiều nhất (tháng vọt lên thường do 1 loại)
      const h = mt.hang.reduce<HangThang | null>((m, x) => ((x.v[iMax] ?? 0) > (m?.v[iMax] ?? 0) ? x : m), null);
      return `Tháng nhiều nhất: ${thangNgan(d.thang[iMax])} ${g ? `${so(mt.tongThang[iMax], 1)} tỷ` : `${so(mt.tongThang[iMax])} dòng`}${h ? ` — ${tenL(h.i)} chiếm ${pct0(((h.v[iMax] ?? 0) / mt.tongThang[iMax]) * 100)}` : ''}`;
    })();
  // Thang căn bậc hai: tháng vọt lên không làm các ô khác bạc trắng; 0.5 = xám nhạt → 1 = xanh đậm
  const thangB = (x: number) => 0.5 + 0.5 * Math.sqrt(mt.max ? x / mt.max : 0);
  const cotB = d.thang.map((t, j) => `${thangNgan(t)}${j === iDo ? '*' : ''}`);
  // Bấm tên loại = cả kỳ của loại; bấm ô = món / dòng của loại trong tháng đó; bấm ô hàng "Tổng tháng" = mọi loại trong tháng
  const khoiB = (
    <KhungBieuDo rong="c12" tieuDe={tdB}
      nguon={<span className="inline-flex flex-wrap items-center gap-2">{g ? 'Tỷ đồng đặt (dòng có PO)' : 'Số dòng PR'} theo tháng PR × loại · ô càng đậm càng nhiều · bấm ô xem món / dòng PR của tháng đó, bấm tên loại xem cả kỳ</span>}
      chuThich={`Dòng PR không HỦY ${doanKy}. Hàng xếp theo thứ hạng loại của cả kỳ; "·" = ${g ? 'tháng đó không có tiền đặt (không có PR, hoặc PR chưa có PO — xem ở "Theo số dòng")' : 'tháng đó không đặt'}. Màu theo căn bậc hai để tháng vọt lên không che các tháng khác. Cột có dấu * là tháng đang chạy (chưa đủ tháng).${iSay >= 0 && d.quyDoiDm3[0] ? ' Sấy gỗ ghi SL theo dm³ đã quy đổi về m³ (tiền ÷ 1.000).' : ''}`}>
      {mt.hang.length ? (
        <BangNhiet chuGoc="Loại" cot={cotB} f={fB} thang={thangB}
          cotPhai={[`Cả kỳ (${g ? 'tỷ' : 'dòng'})`, '%']}
          hang={[
            { ten: 'Tổng tháng', v: mt.tongThang.map(x => (x > 0 ? x : null)), tong: true, bamO: true, phai: [<b key="t">{fB(tongB)}</b>, '100%'] },
            ...mt.hang.map(h => ({ ten: tenL(h.i), v: h.v, phai: [fB(h.tong), pct0(tongB ? (h.tong / tongB) * 100 : null)] })),
          ]}
          bamHang={k => { const h = mt.hang[k - 1]; if (h) moLoai(h.i); }}
          bam={(k, jj) => { if (k === 0) { moLoai(null, 'loai', jj); return; } const h = mt.hang[k - 1]; if (h) moLoai(h.i, 'mon', jj); }} />
      ) : <p className="py-6 text-center text-sm text-slate-500">Không có dòng nào trong kỳ.</p>}
    </KhungBieuDo>
  );

  // ----- C. NCC chính -----
  const ncc = useMemo(() => (d.coGia ? nccMua(d, null) : []), [d]);
  const tongNcc = ncc.reduce((s, x) => s + x.tien, 0), n80 = (() => { let s = 0; for (let i = 0; i < ncc.length; i++) { s += ncc[i].tien; if (s >= tongNcc * 0.8) return i + 1; } return ncc.length; })();
  const khoiC = d.coGia ? (
    <KhungBieuDo rong="c12"
      tieuDe={!ncc.length ? `Chưa có NCC nào trong ${ky}` : `${so(ncc.length)} NCC gia công; ${so(n80)} NCC chiếm 80% tiền — lớn nhất ${tenNgan(tenNccNgan(ncc[0].ten), 26)} ${pct0((ncc[0].tien / tongNcc) * 100)}`}
      nguon={<span className="inline-flex flex-wrap items-center gap-2">Tiền đặt (dòng có PO) · 12 NCC lớn nhất</span>}
      chuThich={`Dòng có PO ${doanKy}, gộp theo mã NCC. Chữ bên phải: tiền · % · loại chính của NCC (theo tiền). Rê chuột xem số loại / công trình.`}>
      {ncc.length ? (
        <ThanhDonGian L={190} lop={[{ ten: 'Tiền đặt', mau: VIZ.mot }]} dv="tỷ" f={x => so(x, x < 10 ? 1 : 0)}
          dong={ncc.slice(0, 12).map(x => ({
            ten: tenNccNgan(x.ten), v: [x.tien / 1000], meo: `${x.ten}\n${so(x.soDong)} dòng · ${so(x.soLoai)} loại · ${so(x.soCt)} công trình`,
            phai: `${tienGon(x.tien)} · ${pct0((x.tien / tongNcc) * 100)} · ${x.loaiChinh === null ? '—' : tenNgan(tenL(x.loaiChinh), 16)}`,
          }))} />
      ) : <p className="py-6 text-center text-sm text-slate-500">Không có NCC nào.</p>}
    </KhungBieuDo>
  ) : <section className={`col-span-12 ${THE} text-sm text-slate-600`}>Nhà cung cấp, tiền và đơn giá gia công chỉ hiện khi có quyền xem giá.</section>;

  // ----- D. chờ về / trễ theo loại -----
  const choAll = useMemo(() => choTheoLoai(d, null), [d]);
  const tc = tongCho(choAll);
  const gD = d.coGia;
  const fD = (x: number) => (gD ? tienGon(x) : `${so(x)} dòng`);
  const tdD = !tc.soDong ? 'Không còn dòng gia công chờ về'
    : `${so(tc.soDong)} dòng chờ về${gD ? ` (${tienGon(tc.gt)})` : ''}, ${so(tc.tre)} dòng trễ hạn PO${gD && tc.tre ? ` (${tienGon(tc.gtTre)})` : ''}${tc.chuaPo ? `, ${so(tc.chuaPo)} chưa có PO` : ''}`;
  const khoiD = (
    <KhungBieuDo rong="c6" tieuDe={tdD}
      nguon={<span className="inline-flex flex-wrap items-center gap-2">{gD ? 'Giá trị còn chờ (triệu → tỷ)' : 'Số dòng'} theo loại · trạng thái hôm nay, không theo kỳ · bấm loại xem từng dòng PR chờ</span>}
      chuThich="Dòng PR còn chờ về ở MỌI ngày PR (chưa mua, chờ về đúng hẹn, trễ, chờ nhu cầu SX — không tính đóng thiếu, CCLD). Trễ = có PO và hạn PO (đã điều chỉnh theo Team PR note) trước hôm nay. Giá trị còn = SL còn lại × đơn giá. Chữ bên phải: giá trị · số dòng · trễ. Bấm loại xem từng dòng PR / PO đang chờ (trễ trước)."
      chuGiai={<ChuGiai muc={[[MAU.tre, 'Trễ hạn PO'], [VIZ.mot, 'Chưa trễ / chưa PO']]} />}>
      {choAll.length ? (
        <ThanhDonGian L={190} lop={[{ ten: 'Trễ hạn PO', mau: MAU.tre }, { ten: 'Chưa trễ / chưa PO', mau: VIZ.mot }]} dv={gD ? 'tỷ' : 'dòng'}
          f={x => (gD ? so(x, x < 10 ? 2 : 1) : so(x))}
          dong={choAll.map(x => ({
            x, ten: tenL(x.i), v: gD ? [x.gtTre / 1000, Math.max(0, x.gt - x.gtTre) / 1000] : [x.tre, x.soDong - x.tre],
            meo: `${tenL(x.i)}\n${so(x.soDong)} dòng chờ${gD ? ` · ${tienGon(x.gt)}` : ''}\nTrễ: ${so(x.tre)} dòng${gD ? ` · ${tienGon(x.gtTre)}` : ''} · chưa PO: ${so(x.chuaPo)}\nPR cũ nhất: ${ngayNam(x.ngayCu)}`,
            phai: `${gD ? `${fD(x.gt)} · ` : ''}${so(x.soDong)} dòng · trễ ${so(x.tre)}`,
          }))}
          bam={y => moLoai(y.x.i, 'cho')} />
      ) : <p className="py-6 text-center text-sm text-slate-500">Không có dòng chờ.</p>}
    </KhungBieuDo>
  );

  // ----- E. theo công trình -----
  const ct = useMemo(() => theoCt(d, null), [d]);
  const coCt = ct.filter(x => x.ct !== '-'), tongCt = ct.reduce((s, x) => s + (g ? x.tien : x.soDong), 0);
  const maxCt = coCt.reduce((m, x) => Math.max(m, g ? x.tien : x.soDong), 0);
  const dauCt = coCt.find(x => (g ? x.tien : x.soDong) > 0);
  const khongCt = ct.find(x => x.ct === '-');
  const tdE = !dauCt ? 'Không có công trình nào theo bộ lọc'
    : `${so(coCt.filter(x => x.soDong).length)} công trình đặt gia công trong ${ky}; nhiều nhất ${dauCt.ct} ${g ? tienGon(dauCt.tien) : `${so(dauCt.soDong)} dòng`} (${pct0(tongCt ? ((g ? dauCt.tien : dauCt.soDong) / tongCt) * 100 : null)})`;
  const tenLoaiCt = (x: CtGc) => x.loai.slice(0, 3).map(([i, val]) => {
    const tong = x.loai.reduce((s, y) => s + y[1], 0);
    return `${tenNgan(tenL(i), 18)} ${pct0(tong ? (val / tong) * 100 : null)}`;
  }).join(' · ');
  const cotE: CotVt<CtGc>[] = [
    { ten: 'Công trình', f: x => (x.ct === '-' ? <span className="text-slate-500">Không tách được mã CT</span> : <b>{x.ct}</b>), lop: 'whitespace-nowrap' },
    ...(d.coGia ? [{
      ten: `Tiền đặt ${ky}`, so: true,
      f: (x: CtGc) => <span className="inline-flex items-center justify-end">{x.tien ? tienGon(x.tien) : '—'}{x.ct !== '-' && <ThanhO v={g ? x.tien : x.soDong} max={maxCt} mau={VIZ.mot} />}</span>,
    }] : []),
    { ten: 'Dòng PR', so: true, f: x => (x.soDong ? so(x.soDong) : '—') },
    { ten: 'Loại chính (% của CT)', f: x => <span {...meo(x.loai.map(([i, val]) => `${tenL(i)}: ${d.coGia ? tienGon(val) : `${so(val)} dòng`}`).join('\n'))}>{tenLoaiCt(x) || '—'}</span>, lop: 'max-w-[320px] truncate' },
    { ten: 'Chờ về (dòng)', so: true, f: x => (x.choDong ? so(x.choDong) : '') },
    ...(d.coGia ? [{ ten: 'Giá trị chờ', so: true, f: (x: CtGc) => (x.choGt ? tienGon(x.choGt) : '') }] : []),
    { ten: 'Trễ (dòng)', so: true, f: x => (x.tre ? <b style={{ color: VIZ.xau }}>{so(x.tre)}</b> : '') },
  ];
  const xuatCt = () => xuatExcel(`gia-cong-theo-cong-trinh_${d.homNay}.xlsx`, [
    { ten: 'Công trình', f: (x: CtGc) => (x.ct === '-' ? 'Không tách được' : x.ct) },
    ...(d.coGia ? [{ ten: 'Tiền đặt (triệu)', f: (x: CtGc) => Math.round(x.tien * 10) / 10 }] : []),
    { ten: 'Dòng PR', f: (x: CtGc) => x.soDong },
    ...d.loai.map((l, i) => ({ ten: `${l[1]}${d.coGia ? ' (triệu)' : ' (dòng)'}`, f: (x: CtGc) => { const y = x.loai.find(z => z[0] === i); return y ? Math.round(y[1] * 10) / 10 : null; } })),
    { ten: 'Chờ về (dòng)', f: (x: CtGc) => x.choDong },
    ...(d.coGia ? [{ ten: 'Giá trị chờ (triệu)', f: (x: CtGc) => Math.round(x.choGt * 10) / 10 }] : []),
    { ten: 'Trễ (dòng)', f: (x: CtGc) => x.tre },
  ], ct, 'Theo công trình');
  const khoiE = (
    <BangVatTu<CtGc> rong="c12" tieuDe={tdE}
      nguon={<span className="inline-flex flex-wrap items-center gap-2">Đặt {doanKy} + dòng chờ hôm nay · mã CT lấy từ tracking no, không có thì đuôi tên (CTyy-nnn); không tách được thì ghi nguyên tracking no (SDC, SUNPAN, số SO…) · bấm dòng xem loại × NCC</span>}
      chuThich={`Tiền đặt = dòng có PO; dòng PR gồm cả dòng chưa PO.${khongCt ? ` "Không tách được mã CT" = ${so(khongCt.soDong)} dòng không ghi tracking no và tên không có mã CT, xếp cuối.` : ''} Chờ về / trễ tính ở mọi ngày PR. Xuất Excel đủ mọi công trình, mỗi loại 1 cột.`}
      dau={<NutXuat trong={!ct.length} xuat={xuatCt} />}
      cot={cotE} dong={ct} khoa={x => x.i} bam={x => datMo({ loai: 'ct', x })} dot={50} cao="max-h-[480px]" trong="Không có công trình nào." />
  );

  return (
    <>
      {cu && <p className="col-span-12 -mb-2 text-xs text-slate-500">Đang tải lại số gia công…</p>}
      {khoiA}
      {khoiD}
      {khoiB}
      {khoiC}
      {khoiE}
      {d.coGia && <KhoiGia d={d} tenL={tenL} moGia={(kh, gg) => datMo({ loai: 'gia', k: kh, g: gg })} />}
      {mo?.loai === 'ct' && <CuaSoCt d={d} x={mo.x} tenL={tenL} bl={bl} onDong={() => datMo(null)} ky={ky} />}
      {mo?.loai === 'gia' && <CuaSoGia d={d} k={mo.k} g={mo.g} onDong={() => datMo(null)} />}
      {mo?.loai === 'loai' && <CuaSoLoai key={`${mo.i}|${mo.j}`} d={d} i0={mo.i} j0={mo.j} tab0={mo.tab} k={k} ky={ky} kt={kt} mt={mt} cotB={cotB} fB={fB} g={g} tenL={tenL} onDong={() => datMo(null)} />}
    </>
  );
};

// ---------------------------------------------------------------------------
// F. ĐƠN GIÁ SO NCC (chỉ khi có quyền giá)
// ---------------------------------------------------------------------------
const KhoiGia: React.FC<{ d: MuaGc; tenL: (i: number) => string; moGia: (k: string, g: DongGia) => void }> = ({ d, tenL, moGia }) => {
  const [tab, datTab] = useState<'say' | 'da'>('say');
  const k = tab;
  const ds = useMemo(() => bangGia(d, k), [d, k]);
  const iL = d.loai.findIndex(x => x[0] === k);
  const tenK = iL >= 0 ? tenL(iL) : k;
  const nhieuNcc = ds.filter(x => x.chenh !== null).sort((a, b) => (b.chenh as number) - (a.chenh as number));
  const doi = ds.filter(x => x.doi !== null && x.soPo >= 3).sort((a, b) => Math.abs(b.doi as number) - Math.abs(a.doi as number));
  const tdF = !ds.length ? `Chưa có PO ${tenK.toLowerCase()} trong 24 tháng`
    : `${tenK}: ${so(ds.length)} loại / quy cách${nhieuNcc[0] ? `; ${nhieuNcc[0].tt} chênh ${so(nhieuNcc[0].chenh as number, 0)}% giữa NCC rẻ và đắt nhất` : ''}${doi[0] ? `; ${doi[0].tt} ${(doi[0].doi as number) > 0 ? 'tăng' : 'giảm'} ${so(Math.abs(doi[0].doi as number), 0)}% so 12 tháng trước` : ''}`;
  const cot: CotVt<DongGia>[] = [
    { ten: k === 'say' ? 'Loại gỗ · quy cách' : 'Loại đá', f: x => <b {...meo(x.tt)}>{x.tt}</b>, lop: 'max-w-[200px] truncate' },
    { ten: 'ĐVT', f: x => x.dvt || '—' },
    { ten: 'SL đặt', so: true, f: x => so(x.sl, x.sl % 1 ? 1 : 0) },
    { ten: 'Tiền đặt', so: true, f: x => tienGon(x.tien / 1e6) },
    { ten: <>Đơn giá TB<br />(đ/ĐVT)</>, so: true, f: x => <b>{giaGon(x.gia)}</b> },
    { ten: 'NCC', so: true, f: x => so(x.ncc.length) },
    {
      ten: <>Rẻ nhất → đắt nhất<br />(theo NCC)</>, lop: 'whitespace-nowrap',
      f: x => (x.re && x.dat
        ? <span {...meo(`${tenNccNgan(d.ncc[x.re.i]?.[1] ?? '')}: ${so(x.re.gia ?? 0)} đ\n${tenNccNgan(d.ncc[x.dat.i]?.[1] ?? '')}: ${so(x.dat.gia ?? 0)} đ`)}>
          {giaGon(x.re.gia)} → {giaGon(x.dat.gia)} <b style={{ color: (x.chenh ?? 0) >= 20 ? VIZ.xau : undefined }}>(+{so(x.chenh ?? 0, 0)}%)</b>
        </span>
        : <span className="text-slate-400">1 NCC</span>),
    },
    {
      ten: <>12 tháng gần<br />so 12 tháng trước</>, so: true,
      f: x => (x.doi === null ? <span className="text-slate-400">—</span>
        : <span {...meo(`${giaGon(x.giaTruoc)} → ${giaGon(x.giaNay)}`)} style={{ color: x.doi > 2 ? VIZ.xau : x.doi < -2 ? VIZ.tot : undefined }}>{doiChu(x.doi)}</span>),
    },
  ];
  const xuat = () => xuatExcel(`gia-cong-don-gia-${k}_${d.homNay}.xlsx`, [
    { ten: k === 'say' ? 'Loại gỗ · quy cách' : 'Loại đá', f: (x: DongGia) => x.tt },
    { ten: 'ĐVT', f: (x: DongGia) => x.dvt },
    { ten: 'SL đặt', f: (x: DongGia) => x.sl },
    { ten: 'Tiền đặt (đồng)', f: (x: DongGia) => x.tien },
    { ten: 'Đơn giá TB (đồng)', f: (x: DongGia) => (x.gia === null ? null : Math.round(x.gia)) },
    { ten: 'Số NCC', f: (x: DongGia) => x.ncc.length },
    { ten: 'NCC rẻ nhất', f: (x: DongGia) => (x.re ? d.ncc[x.re.i]?.[1] ?? '' : '') },
    { ten: 'Giá rẻ nhất', f: (x: DongGia) => (x.re?.gia ? Math.round(x.re.gia) : null) },
    { ten: 'NCC đắt nhất', f: (x: DongGia) => (x.dat ? d.ncc[x.dat.i]?.[1] ?? '' : '') },
    { ten: 'Giá đắt nhất', f: (x: DongGia) => (x.dat?.gia ? Math.round(x.dat.gia) : null) },
    { ten: 'Giá 12 tháng trước', f: (x: DongGia) => (x.giaTruoc === null ? null : Math.round(x.giaTruoc)) },
    { ten: 'Giá 12 tháng gần', f: (x: DongGia) => (x.giaNay === null ? null : Math.round(x.giaNay)) },
  ], ds, 'Đơn giá');
  return (
    <BangVatTu<DongGia> key={`gia${k}`} rong="c12" tieuDe={tdF}
      nguon={`PO ${thangNgan(d.thangGia[0])}–${thangNgan(d.thangGia[d.thangGia.length - 1])} (24 tháng theo ngày PR) · đơn giá = Σ tiền ÷ Σ SL cùng ĐVT · bấm dòng xem giá theo quý từng NCC`}
      chuThich={`Chỉ dòng có PO, SL > 0, tiền > 0, đúng hệ số giá như trang. Sấy gỗ: loại gỗ (TEAK, ASH, OAK, WALNUT…) + quy cách dày F25…F60 đọc từ tên; "?" = tên không ghi. Đá: tên đá sau chữ ĐÁ / SÀN ĐÁ tới dấu "_" đầu; giá theo m² / bộ / chiếc nên chỉ so trong cùng ĐVT. Sấy gỗ: dòng ghi SL theo dm³ đã quy đổi về m³ (SL và tiền cùng ÷ 1.000) nên đơn giá vẫn là đồng / m³. Chênh NCC đỏ khi từ 20% (có thể do lô nhỏ / quy cách khác). Cột cuối: 12 tháng gần so 12 tháng trước, xanh = rẻ đi, đỏ = đắt lên (±2% coi như giữ giá); "—" = 1 trong 2 nửa không mua.`}
      dau={<div className="flex flex-wrap items-center gap-2">
        <NutTab ds={[['say', 'Sấy gỗ (m³)'], ['da', 'Đá (m² / chiếc)']]} chon={tab} onChon={datTab} />
        <NutXuat trong={!ds.length} xuat={xuat} />
      </div>}
      cot={cot} dong={ds} khoa={x => `${x.tt}|${x.dvt}`} bam={x => moGia(k, x)} dot={40} cao="max-h-[520px]" trong="Không có PO nào." />
  );
};

// ---------------------------------------------------------------------------
// CỬA SỔ
// ---------------------------------------------------------------------------
const CuaSoCt: React.FC<{ d: MuaGc; x: CtGc; tenL: (i: number) => string; bl: BoLocVatTu; onDong: () => void; ky: string }> = ({ d, x, tenL, bl, onDong, ky }) => {
  const ds = useMemo(() => chiTietCt(d, x.i), [d, x.i]);
  type R = typeof ds[number];
  const coCt = x.ct !== '-';
  // Dữ liệu PR/PO lọc ct = đúng trackingno => truyền các trackingno nguyên văn của CT (mã CT có thể tách từ đầu trackingno
  // "CT24-067 (BATH)" hay từ đuôi tên). CT chỉ có mã ở tên (trackingno trống) => tìm mã CT trong tên (ô tìm). Kèm đoạn ngày PR của khối.
  const tk = d.ctTk[x.i] ?? [], tkCo = tk.filter(Boolean), coTenMa = coCt && tk.includes('');
  const sang = tkCo.length ? { ct: tkCo.join(',') } : coCt ? { q: x.ct } : null;
  return (
    <CuaSo lon tieuDe={`${coCt ? `Công trình ${x.ct}` : 'Không tách được mã CT'} · gia công theo loại × NCC`} onDong={onDong}
      phu={<div className="flex flex-wrap items-center justify-between gap-2">
        <span>{d.coGia ? `${tienGon(x.tien)} đặt ${ky} · ` : ''}{so(x.soDong)} dòng PR · {so(x.choDong)} dòng chờ về{x.tre ? `, ${so(x.tre)} trễ` : ''}
          {!coCt && <span className="block text-xs text-slate-500">Dòng không ghi tracking no và tên không có mã CT — không lọc được sang Dữ liệu PR/PO.</span>}</span>
        {sang && bl.coView(5) && (
          <span className="inline-flex flex-wrap items-center gap-2">
            <NutChu onClick={() => bl.di(5, { nhom: '806', ...sang, ky: ghiKy(d.tu, d.den) })}>Xem mọi dòng gia công PR {ngayNam(d.tu)}–{ngayNam(d.den)} ở Dữ liệu PR/PO →</NutChu>
            <span className="text-xs text-slate-500" {...meo(`Dữ liệu PR/PO lọc ${tkCo.length ? `tracking no ${tkCo.join(', ')}` : `tên có "${x.ct}"`}, nhóm 806, mọi loại gia công, theo ngày PR; không gồm dòng chờ về có PR trước kỳ.${coTenMa && tkCo.length ? ` Dòng không ghi tracking no (mã ${x.ct} lấy từ tên) không lọc được bằng tracking no — tìm "${x.ct}" ở ô tìm.` : ''}`)}>ⓘ</span>
          </span>
        )}
      </div>}>
      <BangTran<R> khoa={r => `${r.iLoai}|${r.iNcc}`} dong={ds} cao="max-h-full"
        cot={[
          { ten: 'Loại', f: r => tenL(r.iLoai), lop: 'whitespace-nowrap' },
          ...(d.coGia ? [{ ten: 'NCC', f: (r: R) => <span {...meo(d.ncc[r.iNcc]?.[1] ?? '')}>{tenNcc(d, r.iNcc)}</span>, lop: 'max-w-[260px] truncate' }] : []),
          ...(d.coGia ? [{ ten: `Tiền đặt ${ky}`, so: true, f: (r: R) => (r.tien ? tienGon(r.tien) : '—') }] : []),
          { ten: 'Dòng PR', so: true, f: r => (r.soDong ? so(r.soDong) : '—') },
          { ten: 'Chờ về (dòng)', so: true, f: r => (r.choDong ? so(r.choDong) : '') },
          ...(d.coGia ? [{ ten: 'Giá trị chờ', so: true, f: (r: R) => (r.choGt ? tienGon(r.choGt) : '') }] : []),
          { ten: 'Trễ', so: true, f: r => (r.tre ? <b style={{ color: VIZ.xau }}>{so(r.tre)}</b> : '') },
        ]} />
    </CuaSo>
  );
};

const MAU_NCC = [VIZ.loai[0], VIZ.loai[1], VIZ.loai[2]];
const CuaSoGia: React.FC<{ d: MuaGc; k: string; g: DongGia; onDong: () => void }> = ({ d, k, g, onDong }) => {
  const q = useMemo(() => giaTheoQuy(d, k, g.tt, g.dvt), [d, k, g.tt, g.dvt]);
  const nay = d.homNay.slice(0, 7);
  const iDo = q.quy.findIndex(x => x === `${nay.slice(0, 4)}-Q${Math.floor((Number(nay.slice(5, 7)) - 1) / 3) + 1}`);
  const tat = q.chuoi.flatMap(c => c.v.filter((v): v is number => v !== null));
  const lo = tat.length ? Math.min(...tat) : 0, hi = tat.length ? Math.max(...tat) : 0;
  type R = DongGia['ncc'][number];
  return (
    <CuaSo lon tieuDe={`Đơn giá ${g.tt} · ${g.dvt || 'ĐVT'}`} onDong={onDong}
      phu={<span>TB {giaGon(g.gia)}/{g.dvt || 'ĐVT'} · {so(g.soPo)} PO · {so(g.ncc.length)} NCC · đơn giá quý = Σ tiền ÷ Σ SL các PO trong quý (theo ngày PR)</span>}>
      {tat.length > 1 && (
        <div className="mb-3">
          <DuongNhieu nhan={q.quy.map(nhanQuy)} cao={240} f={x => giaGon(x)} min={Math.max(0, lo - (hi - lo) * 0.25)} max={hi + (hi - lo) * 0.1 || undefined}
            dangDo={iDo >= 0 ? iDo : undefined}
            chuoi={q.chuoi.map((c, i) => ({ ten: i ? tenNccNgan(c.ten) : c.ten, mau: i ? MAU_NCC[(i - 1) % 3] : '#334155', v: c.v, net: i === 0 }))}
            moTa={`Đơn giá ${g.tt} theo quý`} />
          <ChuGiai muc={q.chuoi.map((c, i) => [i ? MAU_NCC[(i - 1) % 3] : '#334155', i ? tenNgan(tenNccNgan(c.ten), 28) : 'Mọi NCC (nét đứt)'] as [string, string])} />
        </div>
      )}
      <BangTran<R> khoa={r => r.i} dong={g.ncc} cao="max-h-[45vh]"
        cot={[
          { ten: 'NCC', f: r => <span {...meo(d.ncc[r.i]?.[1] ?? '')}>{tenNcc(d, r.i)}</span>, lop: 'max-w-[280px] truncate' },
          { ten: 'Số PO', so: true, f: r => so(r.soPo) },
          { ten: `SL (${g.dvt || 'ĐVT'})`, so: true, f: r => so(r.sl, r.sl % 1 ? 1 : 0) },
          { ten: 'Tiền đặt', so: true, f: r => tienGon(r.tien / 1e6) },
          { ten: 'Đơn giá TB (đ)', so: true, f: r => <b style={{ color: g.re?.i === r.i && g.ncc.length > 1 ? VIZ.tot : g.dat?.i === r.i ? VIZ.xau : undefined }}>{r.gia === null ? '—' : so(r.gia)}</b> },
          { ten: 'So TB', so: true, f: r => (r.gia === null || !g.gia ? '' : doiChu(((r.gia / g.gia) - 1) * 100) || '=') },
          { ten: 'Tháng PR cuối', f: r => thangNgan(r.thangCuoi), lop: 'whitespace-nowrap' },
        ]} />
    </CuaSo>
  );
};

// ---------------------------------------------------------------------------
// CỬA SỔ CHI TIẾT LOẠI / THÁNG — bấm loại (A, D, tên hàng B) = cả kỳ của loại; bấm ô B = loại × tháng; bấm ô "Tổng tháng" = mọi loại
// trong tháng. Số đầu, hàng tháng, NCC, công trình tính từ gc/mua (đã có); món + dòng chờ tải gc/loai. Trong cửa sổ: bấm ô tháng
// đổi tháng, "Cả kỳ" bỏ tháng, bấm loại ở mục "Loại" (mọi loại) xem riêng loại đó trong tháng.
// ---------------------------------------------------------------------------
export type TabLoai = 'loai' | 'mon' | 'cho' | 'ncc' | 'ct';
const soNgay = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);
const CuaSoLoai: React.FC<{
  d: MuaGc; i0: number | null; j0: number | null; tab0: TabLoai; k: KyLoc | null; ky: string; kt: string; mt: ReturnType<typeof maTranThang>;
  cotB: string[]; fB: (x: number) => string; g: boolean; tenL: (i: number) => string; onDong: () => void;
}> = ({ d, i0, j0, tab0, k, ky, kt, mt, cotB, fB, g, tenL, onDong }) => {
  // Mọi loại chỉ xem theo tháng (cả kỳ mọi loại = cả khối) => i null thì j luôn có
  const [{ i, j }, datIJ] = useState<{ i: number | null; j: number | null }>({ i: i0, j: i0 === null && j0 === null ? 0 : j0 });
  const [tab, datTab] = useState<TabLoai>(tab0);
  const khoa = i === null ? '*' : d.loai[i]?.[0] ?? '';
  const thang = j !== null ? d.thang[j] : undefined;
  const { du: ct, loi, taiLai, dangTai } = useTaiVatTu<LoaiGcCt>(themKy(urlVatTu('gc/loai', { loai: khoa, thang }), k));
  // Đang tải lại (đổi loại / tháng) thì bản cũ không còn đúng => coi như chưa có
  const ctDung = ct && ct.loai === khoa && (ct.thang ?? undefined) === thang ? ct : null;
  const ten = i === null ? 'mọi loại' : tenL(i);
  const tenTh = thang ? thangNgan(thang) : '';
  const tt = useMemo(() => tomTatO(d, i, j), [d, i, j]);
  const lm = useMemo(() => (i === null ? undefined : theoLoaiMua(d).find(x => x.i === i)), [d, i]);
  const ch = useMemo(() => (i === null ? undefined : choTheoLoai(d, i)[0]), [d, i]);
  const ncc = useMemo(() => (d.coGia ? nccMua(d, i, j) : []), [d, i, j]);
  const cts = useMemo(() => theoCt(d, i, j).filter(x => x.soDong || x.choDong), [d, i, j]);
  const loaiTh = useMemo(() => (j === null ? [] : mt.hang.filter(h => (h.v[j] ?? 0) > 0).sort((a, b) => (b.v[j] ?? 0) - (a.v[j] ?? 0))), [mt, j]);
  const tongTh = j === null ? 0 : mt.tongThang[j] ?? 0;
  const hangTh = i === null ? { v: mt.tongThang.map(x => (x > 0 ? x : null)), tong: mt.tongThang.reduce((s, x) => s + x, 0) } : mt.hang.find(x => x.i === i);
  // Hàng "mọi loại" là tổng tháng (lớn hơn mọi ô loại × tháng) => thang màu theo chính hàng đó, không thì ô nào cũng đậm nhất
  const maxHang = i === null ? Math.max(0, ...mt.tongThang) : mt.max;
  // Tháng chưa đủ (đang chạy, hoặc đầu / cuối kỳ cắt giữa tháng) — không so % với tháng liền trước
  const thangLe = (t: string | undefined) => !!t && (t === d.homNay.slice(0, 7) || (d.tu.startsWith(t) && !d.tu.endsWith('-01'))
    || (d.den.startsWith(t) && d.den.slice(8) !== String(new Date(Date.UTC(Number(t.slice(0, 4)), Number(t.slice(5, 7)), 0)).getUTCDate()).padStart(2, '0')));
  const ctThat = cts.filter(x => x.ct !== '-' && x.ct !== '');
  const tongNcc = ncc.reduce((s, x) => s + x.tien, 0);
  const nccTen = (iN: number) => (iN && ctDung ? tenNccNgan(ctDung.ncc[iN]?.[1] ?? '') : '');
  const treN = (r: DongChoGc) => (r[2] && r[11] && r[11] < d.homNay ? soNgay(r[11], d.homNay) : 0);
  const thieu = (n: number, tong: number, chu: string) => (tong > n ? <p className="mt-1 text-xs text-slate-500">Hiện {so(n)} / {so(tong)} {chu} — xuất Excel cũng chỉ gồm phần đang hiện.</p> : null);
  const fV = (x: number) => (g ? tienGon(x) : `${so(x)} dòng`);

  // Số dòng chờ: cả kỳ lấy từ gc/mua (có ngay); theo tháng chỉ gc/loai biết ngày PR từng dòng
  const soChoNhan = j === null ? `${so(ch?.soDong ?? 0)}${ch?.tre ? `, trễ ${so(ch.tre)}` : ''}` : ctDung ? so(ctDung.soCho) : '…';
  const tabs: Array<[TabLoai, string]> = [
    ...(i === null ? [['loai', `Loại (${so(loaiTh.length)})`] as [TabLoai, string]] : []),
    ['mon', `Món vật tư${ctDung ? ` (${so(ctDung.soMon)})` : ''}`],
    ['cho', `${j === null ? 'Dòng chờ về' : 'Dòng PR tháng còn chờ'} (${soChoNhan})`],
    ...(d.coGia ? [['ncc', `NCC (${so(ncc.length)})`] as [TabLoai, string]] : []),
    ['ct', `Công trình (${so(ctThat.length)})`],
  ];
  const tabHieu: TabLoai = tabs.some(t => t[0] === tab) ? tab : tabs[0][0];
  const can = loi && !dangTai ? <LoiTai chu={`Chi tiết ${ten}: ${loi}`} onThuLai={taiLai} /> : <DangTai chu={`Đang tải món / dòng của ${ten}${tenTh ? ` tháng ${tenTh}` : ''}…`} />;
  const duoiFile = `${khoa === '*' ? 'moi-loai' : khoa}${thang ? `-${thang}` : ''}_${d.homNay}`;
  const tenSheet = `${i === null ? 'Mọi loại' : ten}${tenTh ? ` ${tenTh.replace('/', '-')}` : ''}`.slice(0, 30);

  type Mon = MonGc; type Cho = DongChoGc;
  const xuatMon = () => (ctDung ? xuatExcel(`gia-cong-${duoiFile}-mon.xlsx`, [
    ...(i === null ? [{ ten: 'Loại', f: (r: Mon) => tenL(r[10]) }] : []),
    { ten: 'Mã', f: (r: Mon) => r[0] }, { ten: 'Tên vật tư', f: (r: Mon) => r[1] }, { ten: 'ĐVT', f: (r: Mon) => r[2] },
    { ten: 'SL đặt', f: (r: Mon) => r[4] }, { ten: 'Dòng PR', f: (r: Mon) => r[3] },
    ...(d.coGia ? [{ ten: 'Tiền đặt (triệu)', f: (r: Mon) => r[5] }, { ten: 'NCC chính', f: (r: Mon) => ctDung.ncc[r[6]]?.[1] ?? '' }, { ten: 'Số NCC', f: (r: Mon) => r[7] }] : []),
    { ten: 'Số CT', f: (r: Mon) => r[8] }, { ten: 'PR gần nhất', f: (r: Mon) => r[9] },
  ], ctDung.mon, tenSheet) : Promise.resolve());
  const xuatCho = () => (ctDung ? xuatExcel(`gia-cong-${duoiFile}-cho-ve.xlsx`, [
    ...(i === null ? [{ ten: 'Loại', f: (r: Cho) => tenL(r[13]) }] : []),
    { ten: 'Số PR', f: (r: Cho) => r[0] }, { ten: 'Dòng PR', f: (r: Cho) => r[1] }, { ten: 'Số PO', f: (r: Cho) => r[2] || 'Chưa PO' },
    { ten: 'Ngày PR', f: (r: Cho) => r[3] }, { ten: 'Mã', f: (r: Cho) => r[4] }, { ten: 'Tên vật tư', f: (r: Cho) => r[5] }, { ten: 'Công trình', f: (r: Cho) => r[6] },
    ...(d.coGia ? [{ ten: 'NCC', f: (r: Cho) => ctDung.ncc[r[7]]?.[1] ?? '' }] : []),
    { ten: 'SL còn', f: (r: Cho) => r[8] }, { ten: 'ĐVT', f: (r: Cho) => r[9] },
    ...(d.coGia ? [{ ten: 'Giá trị còn (triệu)', f: (r: Cho) => r[10] }] : []),
    { ten: 'Ngày cần', f: (r: Cho) => r[12] }, { ten: 'Hạn PO', f: (r: Cho) => r[11] }, { ten: 'Trễ (ngày)', f: (r: Cho) => treN(r) || null },
  ], ctDung.cho, tenSheet) : Promise.resolve());

  const noiDung = (() => {
    if (tabHieu === 'loai') {
      return (
        <BangTran<HangThang> khoa={h => h.i} dong={loaiTh} cao="max-h-full" trong={`Không có PR gia công tháng ${tenTh}.`}
          bam={h => { datIJ({ i: h.i, j }); datTab('mon'); }}
          cot={[
            { ten: 'Loại', f: h => <b className="font-semibold">{tenL(h.i)}</b>, lop: 'whitespace-nowrap' },
            { ten: `${g ? 'Tiền đặt' : 'Dòng PR'} tháng ${tenTh}`, so: true, f: h => <span className="inline-flex items-center justify-end">{fB(h.v[j ?? 0] ?? 0)}{g ? ' tỷ' : ''}<ThanhO v={h.v[j ?? 0] ?? 0} max={loaiTh[0]?.v[j ?? 0] ?? 0} mau={VIZ.mot} /></span> },
            { ten: '% tháng', so: true, f: h => pct0(tongTh ? ((h.v[j ?? 0] ?? 0) / tongTh) * 100 : null) },
            { ten: `Cả kỳ (${g ? 'tỷ' : 'dòng'})`, so: true, f: h => fB(h.tong) },
            { ten: 'Tháng / cả kỳ', so: true, f: h => pct0(h.tong ? ((h.v[j ?? 0] ?? 0) / h.tong) * 100 : null) },
          ]} />
      );
    }
    if (tabHieu === 'ncc') {
      return (
        <BangTran<NccGc> khoa={x => x.i} dong={ncc} cao="max-h-full" trong={`Không có PO ${ten}${tenTh ? ` tháng ${tenTh}` : ' trong kỳ'}.`}
          cot={[
            { ten: 'NCC', f: x => <span {...meo(x.ten)}>{tenNccNgan(x.ten)}</span>, lop: 'max-w-[320px] truncate' },
            { ten: `Tiền đặt ${tenTh || ky}`, so: true, f: x => <span className="inline-flex items-center justify-end">{tienGon(x.tien)}<ThanhO v={x.tien} max={ncc[0]?.tien ?? 0} mau={VIZ.mot} /></span> },
            { ten: '%', so: true, f: x => pct0(tongNcc ? (x.tien / tongNcc) * 100 : null) },
            ...(i === null ? [{ ten: 'Loại chính', f: (x: NccGc) => (x.loaiChinh === null ? '—' : tenL(x.loaiChinh)), lop: 'whitespace-nowrap' }] : []),
            { ten: 'Dòng PR', so: true, f: x => so(x.soDong) },
            { ten: 'Công trình', so: true, f: x => so(x.soCt) },
          ]} />
      );
    }
    if (tabHieu === 'ct') {
      const coCho = j === null;
      return (
        <BangTran<CtGc> khoa={x => x.i} dong={cts} cao="max-h-full" trong="Không có công trình nào."
          cot={[
            { ten: 'Công trình', f: x => (x.ct === '-' ? <span className="text-slate-500">Không tách được mã CT</span> : <b>{x.ct}</b>), lop: 'whitespace-nowrap' },
            ...(d.coGia ? [{ ten: `Tiền đặt ${tenTh || ky}`, so: true, f: (x: CtGc) => (x.tien ? tienGon(x.tien) : '—') }] : []),
            { ten: 'Dòng PR', so: true, f: x => (x.soDong ? so(x.soDong) : '—') },
            ...(i === null ? [{
              ten: 'Loại chính', lop: 'max-w-[260px] truncate',
              f: (x: CtGc) => <span {...meo(x.loai.map(([l, v]) => `${tenL(l)}: ${d.coGia ? tienGon(v) : `${so(v)} dòng`}`).join('\n'))}>{x.loai.slice(0, 2).map(([l]) => tenL(l)).join(' · ') || '—'}</span>,
            }] : []),
            ...(coCho ? [
              { ten: 'Chờ về (dòng)', so: true, f: (x: CtGc) => (x.choDong ? so(x.choDong) : '') },
              ...(d.coGia ? [{ ten: 'Giá trị chờ', so: true, f: (x: CtGc) => (x.choGt ? tienGon(x.choGt) : '') }] : []),
              { ten: 'Trễ (dòng)', so: true, f: (x: CtGc) => (x.tre ? <b style={{ color: VIZ.xau }}>{so(x.tre)}</b> : '') },
            ] : []),
          ]} />
      );
    }
    if (!ctDung) return can;
    if (tabHieu === 'mon') {
      return <>
        <BangTran<Mon> khoa={(r, n) => `${r[0]}|${r[10]}|${n}`} dong={ctDung.mon} cao="max-h-full" dot={100} trong={`Không có PR ${ten}${tenTh ? ` tháng ${tenTh}` : ` trong ${ky}`}.`}
          cot={[
            ...(i === null ? [{ ten: 'Loại', f: (r: Mon) => tenL(r[10]), lop: 'max-w-[150px] truncate' }] : []),
            { ten: 'Vật tư', f: r => <span {...meo(`${r[1]}${r[0] ? `\nMã ${r[0]}` : ''}`)}><b className="font-semibold">{r[1]}</b>{r[0] && <span className="block text-xs text-slate-500">{r[0]}</span>}</span>, lop: 'max-w-[380px] truncate' },
            { ten: 'SL đặt', so: true, f: r => <>{so(r[4], r[4] % 1 ? 1 : 0)} <span className="text-xs text-slate-500">{r[2]}</span></> },
            { ten: 'Dòng PR', so: true, f: r => so(r[3]) },
            ...(d.coGia ? [
              { ten: `Tiền đặt ${tenTh || ky}`, so: true, f: (r: Mon) => (r[5] ? tienGon(r[5]) : '—') },
              { ten: 'NCC chính', f: (r: Mon) => <span {...meo(ctDung.ncc[r[6]]?.[1] ?? '')}>{nccTen(r[6]) || '—'}{r[7] > 1 ? <span className="text-xs text-slate-500"> +{so(r[7] - 1)}</span> : null}</span>, lop: 'max-w-[220px] truncate' },
            ] : []),
            { ten: 'CT', so: true, f: r => so(r[8]) },
            { ten: 'PR gần nhất', f: r => ngayNam(r[9]), lop: 'whitespace-nowrap' },
          ]} />
        {thieu(ctDung.mon.length, ctDung.soMon, d.coGia ? 'món nhiều tiền nhất' : 'món nhiều dòng PR nhất')}
      </>;
    }
    return <>
      <BangTran<Cho> khoa={r => `${r[0]}|${r[1]}`} dong={ctDung.cho} cao="max-h-full" dot={100}
        trong={j === null ? `Không còn dòng ${ten} chờ về.` : `Mọi dòng PR ${ten} tháng ${tenTh} đã về đủ / đóng.`}
        cot={[
          { ten: 'PR / dòng', f: r => <span className="tabular-nums">{r[0]}<span className="text-slate-500">/{r[1]}</span><span className="block text-xs text-slate-500">{ngayNam(r[3])}</span></span>, lop: 'whitespace-nowrap' },
          { ten: 'PO', f: r => (r[2] ? <span className="tabular-nums">{r[2]}</span> : <b style={{ color: VIZ.xau }}>Chưa PO</b>), lop: 'whitespace-nowrap' },
          ...(i === null ? [{ ten: 'Loại', f: (r: Cho) => tenL(r[13]), lop: 'max-w-[140px] truncate' }] : []),
          { ten: 'Vật tư', f: r => <span {...meo(`${r[5]}${r[4] ? `\nMã ${r[4]}` : ''}`)}>{r[5]}</span>, lop: 'max-w-[320px] truncate' },
          { ten: 'CT', f: r => (r[6] === '-' ? '—' : r[6]), lop: 'whitespace-nowrap' },
          ...(d.coGia ? [{ ten: 'NCC', f: (r: Cho) => <span {...meo(ctDung.ncc[r[7]]?.[1] ?? '')}>{nccTen(r[7]) || '—'}</span>, lop: 'max-w-[200px] truncate' }] : []),
          { ten: 'SL còn', so: true, f: r => <>{so(r[8], r[8] % 1 ? 2 : 0)} <span className="text-xs text-slate-500">{r[9]}</span></> },
          ...(d.coGia ? [{ ten: 'Giá trị còn', so: true, f: (r: Cho) => (r[10] ? tienGon(r[10]) : '—') }] : []),
          {
            ten: 'Hạn PO', lop: 'whitespace-nowrap',
            f: r => { const n = treN(r); return r[11] ? <span style={{ color: n ? VIZ.xau : undefined }}>{ngayNam(r[11])}{n ? <b> · trễ {so(n)} ngày</b> : null}</span> : <span className="text-slate-400">—</span>; },
          },
        ]} />
      {thieu(ctDung.cho.length, ctDung.soCho, 'dòng (trễ trước)')}
    </>;
  })();

  // Dòng tóm tắt: cả kỳ (so kỳ trước, chờ về mọi ngày PR) hoặc 1 tháng (phần của tháng, so tháng liền trước)
  const vTruoc = lm ? (g ? lm.truocTien : lm.truocDong) : 0;
  const doiKy = doiChu(doiPt(g ? tt.tien : tt.soDong, vTruoc));
  const vTh = j === null ? 0 : (i === null ? mt.tongThang[j] : hangTh?.v[j]) ?? 0;
  const vThTruoc = j === null || j === 0 || thangLe(d.thang[j]) || thangLe(d.thang[j - 1]) ? null : (i === null ? mt.tongThang[j - 1] : hangTh?.v[j - 1]) ?? 0;
  const doiTh = vThTruoc === null ? '' : doiChu(doiPt(vTh, vThTruoc));
  const chungNcc = d.coGia && tt.soNcc ? ` · ${so(tt.soNcc)} NCC${tt.nccChinh ? `, chính ${tenNcc(d, tt.nccChinh)} ${pct0(tt.tien ? (tt.tienNccChinh / tt.tien) * 100 : null)}` : ''}` : '';
  const tieuDe = i === null ? `Gia công tháng ${tenTh} · mọi loại` : `Gia công ${ten}${tenTh ? ` · tháng ${tenTh}` : ''}`;
  return (
    <CuaSo lon tieuDe={tieuDe} onDong={onDong}
      phu={<div className="flex flex-col gap-2">
        {j === null ? (
          <span>
            {ky}: {d.coGia ? `${tienGon(tt.tien)} đặt · ` : ''}{so(tt.soDong)} dòng PR
            {vTruoc ? ` (${kt}: ${fV(vTruoc)}${doiKy ? `, ${doiKy}` : ''})` : ''}
            {` · ${so(tt.soCt)} công trình đặt`}{chungNcc}
            {' · '}còn chờ về {so(ch?.soDong ?? 0)} dòng{d.coGia && ch ? ` (${tienGon(ch.gt)})` : ''}{ch?.tre ? <b style={{ color: VIZ.xau }}>, trễ {so(ch.tre)}</b> : ''}{ch?.chuaPo ? `, ${so(ch.chuaPo)} chưa PO` : ''}
          </span>
        ) : (
          <span>
            Tháng {tenTh}{thangLe(thang) ? ' (chưa đủ tháng)' : ''}: {d.coGia ? `${tienGon(tt.tien)} đặt · ` : ''}{so(tt.soDong)} dòng PR
            {i !== null && tongTh ? ` · ${pct0((vTh / tongTh) * 100)} của tháng` : ''}
            {i !== null && hangTh?.tong ? `, ${pct0((vTh / hangTh.tong) * 100)} cả kỳ của ${ten}` : ''}
            {doiTh && vThTruoc ? ` · so ${thangNgan(d.thang[(j ?? 1) - 1])}: ${doiTh}` : ''}
            {` · ${so(tt.soCt)} công trình đặt`}{chungNcc}
            {ctDung ? <>{' · '}còn chờ về {so(ctDung.soCho)} dòng PR của tháng</> : ''}
          </span>
        )}
        {hangTh && hangTh.tong > 0 && (
          <BangNhiet chuGoc={i === null ? 'Tổng tháng · bấm ô đổi tháng' : 'Bấm ô xem 1 tháng'} cot={cotB} f={fB}
            thang={x => 0.5 + 0.5 * Math.sqrt(maxHang ? x / maxHang : 0)}
            cotPhai={[`Cả kỳ (${g ? 'tỷ' : 'dòng'})`]} hang={[{ ten: i === null ? 'Mọi loại' : ten, v: hangTh.v, oChon: j ?? undefined, phai: [fB(hangTh.tong)] }]}
            bam={(_, jj) => datIJ({ i, j: jj === j && i !== null ? null : jj })} />
        )}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex flex-wrap items-center gap-2">
            <NutTab ds={tabs} chon={tabHieu} onChon={datTab} />
            {i !== null && j !== null && <NutChu onClick={() => datIJ({ i, j: null })}>Xem cả kỳ {ten} →</NutChu>}
            {i !== null && j !== null && <NutChu onClick={() => { datIJ({ i: null, j }); datTab('loai'); }}>Mọi loại tháng {tenTh} →</NutChu>}
          </span>
          {tabHieu === 'mon' && <NutXuat trong={!ctDung?.mon.length} xuat={xuatMon} />}
          {tabHieu === 'cho' && <NutXuat trong={!ctDung?.cho.length} xuat={xuatCho} />}
        </div>
      </div>}>
      {noiDung}
    </CuaSo>
  );
};
