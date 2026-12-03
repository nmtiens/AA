import React, { useMemo, useState, type ReactNode } from 'react';
import {
  BangVatTu, CHAM, Chip, CHIP_LOC, CotDonGian, Dai100, DangTai, KhungBieuDo, KhungVatTu, maMau, meo, NutChu, SucKhoe, tachLoc,
  tenNhom, TheSo, ThanhO, urlVatTu, useLocVatTu, useNhomSap, useTaiVatTu, type Mau, type ThamSo,
} from './chung';
import type { KetQuaKhoi } from '../../services/vtDuLieuApi';
import { lucNgan, mucTuoi, ngayNam, pt, so, soGioCu, soLuong, ty } from '../../utils/vatTuFormat';
import {
  BAC_TUOI, cauTomTat, chonTtNhieu, cong, demChip, demDvt, docDsBac, docDsDvt, docKy, dsLoiHopLe, DS_TT, DVT_TRONG, ghiDsDvt, ghiKy, gomNhom, gonDan, I, LOI, docXemHuy, locKhoi, nhanDsBac, tachDongThieu,
  tachTt, tenKhoaTt, theoBac, theoTt, thuongDau, TT, TT_CHO, viecSua, type DongNhomGom, type KhoaTt,
} from './DuLieu/xuLy';
import { BangDong } from './DuLieu/BangDong';
import { OCongTrinh, ONhap } from './DuLieu/oLoc';
import { LocNhieu } from '../shared/LocNhieu';
import { batTat } from '../shared/danhSachLoc';

// VIEW 5 · Dữ liệu PR/PO (/materials) — thiết kế lại 27/11/2026: câu chính là "đúng những dòng nào", nên hàng chip trạng thái
// (kiêm bộ lọc) + bảng dòng lên đầu; dưới là tiền treo, tuổi / độ trễ, việc sửa dữ liệu, nhóm SAP gọn, sức khoẻ dữ liệu.
// 02/12/2026: hiện đầy đủ theo file (bỏ ẩn 806 / 4xx / 800), chỉ còn dòng HỦY ẩn mặc định (bật bằng chip "HỦY").
// Số tính trên khối gom đủ dòng (du-lieu/khoi); bảng dòng lấy từng trang (du-lieu/dong).
// Khoá URL riêng: tt, loi, dvt, bac (bậc tuổi 0–4), ky (khoảng ngày PR 'tu~den'), xem (xem=huy: hiện dòng HỦY).
// Chọn nhiều (28/11/2026): tt, loi, dvt, bac nhận nhiều giá trị cách phẩy (ĐVT trống trong danh sách ghi '~'); URL cũ 1 giá trị đọc như trước.
type Nut = [string, () => void];
const O_CHON = 'rounded-lg border border-slate-200 bg-white px-2 py-1.5 max-lg:min-h-[40px]';
/** Bảng nhóm: hiện bao nhiêu nhóm trước khi gộp "Các nhóm khác" */
const SO_NHOM_GON = 12;
const KHOA_KHAC = '__khac';
/** Viết hoa chữ đầu (nhãn chip) */
const thuongDauHoa = (x: string) => x.charAt(0).toLocaleUpperCase('vi') + x.slice(1);

const DuLieuPrPo: React.FC = () => {
  const { loc, dat, coGia: coQuyenGia } = useLocVatTu();
  const nhom = useNhomSap();
  const [moRong, datMoRong] = useState(false);
  const [duNhom, datDuNhom] = useState(false);
  const xemHuy = docXemHuy(loc.xem, loc.tt);
  const ct = tachLoc(loc.ct) ?? [];
  const ky = docKy(loc.ky);
  const nen = useMemo<ThamSo>(() => ({ nhom: loc.nhom, ma: loc.ma, ct: loc.ct, q: loc.q, hien: xemHuy ? 'huy' : null, tu: ky.tu, den: ky.den }),
    [loc.nhom, loc.ma, loc.ct, loc.q, xemHuy, ky.tu, ky.den]);
  const { du, dangTai, loi, taiLai } = useTaiVatTu<KetQuaKhoi>(urlVatTu('du-lieu/khoi', nen));
  const coGia = du ? du.coGia : coQuyenGia;
  const khoaLoi = dsLoiHopLe(loc.loi, coGia), khoaTt = tachTt(loc.tt), bac = docDsBac(loc.bac), dsDvt = docDsDvt(loc.dvt);
  // Chuỗi gửi API: lỗi / bậc / ĐVT sắp xếp để cùng bộ lọc chọn khác thứ tự trúng cùng bản lưu (cache trình duyệt + máy chủ)
  const ttChu = khoaTt.join(','), loiChu = [...khoaLoi].sort().join(','), bacChu = bac.join(',');
  const dvtChu = dsDvt ? ghiDsDvt([...dsDvt].sort()) : null;
  const lk = { tt: ttChu || undefined, loi: loiChu || undefined, dvt: dvtChu ?? undefined, bac: bacChu || undefined };
  const qDong = useMemo<ThamSo>(() => ({ ...nen, tt: ttChu || null, loi: loiChu || null, dvt: dvtChu, bac: bacChu || null }), [nen, ttChu, loiChu, dvtChu, bacChu]);

  const dsMa = loc.ma ? loc.ma.split(/[\s,;]+/).filter(Boolean) : [];
  const soQ = loc.q ? loc.q.split(/\s+/).filter(Boolean).length : 0;
  // 02/12/2026: tt còn nhận khoá phụ (dongThieu5) và trạng thái gốc (tamDung…) => tên qua tenKhoaTt
  const tenTt = tenKhoaTt;
  const chip: Nut[] = khoaTt.map((k): Nut => [tenTt(k), () => dat({ tt: khoaTt.filter(x => x !== k).join(',') })]);
  if (bac.length) chip.push([thuongDauHoa(nhanDsBac(bac, khoaTt)), () => dat({ bac: null })]);
  for (const k of khoaLoi) chip.push([LOI[k].nhan, () => dat({ loi: khoaLoi.filter(x => x !== k).join(',') || null })]);
  if (dsDvt) chip.push([`ĐVT ${dsDvt.map(x => x || '(trống)').join(', ')}`, () => dat({ dvt: null })]);
  if (ky.tu || ky.den) chip.push([`Ngày PR ${ky.tu ? ngayNam(ky.tu) : '…'} – ${ky.den ? ngayNam(ky.den) : '…'}`, () => dat({ ky: null })]);
  for (const c of ct) chip.push([c === '-' ? 'Chưa có mã CT' : c, () => dat({ ct: ct.filter(x => x !== c).join(',') })]);
  if (dsMa.length) chip.push([dsMa.length > 2 ? `${dsMa.length} mã` : `Mã ${dsMa.join(', ')}`, () => dat({ ma: null })]);
  if (loc.q) chip.push([soQ > 3 ? `Tìm ${soQ} mục` : `Tìm ${loc.q}`, () => dat({ q: null })]);
  const datXemHuy = (bat: boolean) => dat({
    xem: bat ? 'huy' : null,
    // Tắt HỦY khi đang lọc trạng thái Hủy: bỏ luôn lọc đó
    ...(!bat && khoaTt.includes('huy') ? { tt: khoaTt.filter(x => x !== 'huy').join(',') || null } : {}),
  });
  /** Bật / tắt 1 khoá trạng thái (chip chọn được nhiều) */
  const batTt = (k: KhoaTt) => dat({ tt: (khoaTt.includes(k) ? khoaTt.filter(x => x !== k) : [...khoaTt.filter(x => x !== 'dangVe'), k]).join(',') || null });
  const chiTt = (ks: string, b?: number) => dat({ tt: ks, bac: b ?? null });
  /** Ô Trạng thái chọn nhiều: 'Đang về (mọi loại)' gộp các trạng thái đang về nên không đi cùng khoá khác (chọn nó thì bỏ khoá khác và ngược lại) */
  const datTtNhieu = (v: string[]) => dat({ tt: chonTtNhieu(khoaTt, v).join(',') || null });
  /** Bật / tắt 1 lỗi (nút Lọc ở bảng việc sửa) */
  const batLoi = (k: string) => dat({ loi: batTat(khoaLoi, k).join(',') || null });

  const khoi = du?.khoi;
  const dvts = khoi ? demDvt(khoi, locKhoi(khoi, lk, { dvt: true }), loc.dvt) : [];
  const dsLoiChon = Object.keys(LOI).filter(k => coGia || !LOI[k].gia);
  const datNgay = (a: string | null, b: string | null) => dat({ ky: ghiKy(a, b) });
  const locRieng = (
    <>
      <span className="inline-flex items-center gap-1.5">Trạng thái
        <LocNhieu kieu="gon" label="Trạng thái" widthClass="max-w-[220px]" selectedValues={khoaTt} onChange={datTtNhieu}
          options={[...DS_TT.map(k => ({ value: k, label: TT[k].ten })), { value: 'dangVe', label: 'Đang về (mọi loại)' },
            ...khoaTt.filter(k => k !== 'dangVe' && !(DS_TT as string[]).includes(k)).map(k => ({ value: k, label: tenKhoaTt(k) }))]} />
      </span>
      <label className="inline-flex items-center gap-1.5">Ngày PR
        <input type="date" value={ky.tu ?? ''} max={ky.den ?? undefined} onChange={e => datNgay(e.target.value || null, ky.den)} aria-label="Ngày PR từ" className={O_CHON} />
        <span aria-hidden>–</span>
        <input type="date" value={ky.den ?? ''} min={ky.tu ?? undefined} onChange={e => datNgay(ky.tu, e.target.value || null)} aria-label="Ngày PR đến" className={O_CHON} />
      </label>
      <span className="inline-flex items-center gap-1.5">ĐVT
        <LocNhieu kieu="gon" label="ĐVT" widthClass="max-w-[160px]" selectedValues={(dsDvt ?? []).map(x => x || DVT_TRONG)}
          onChange={v => dat({ dvt: ghiDsDvt(v.map(x => (x === DVT_TRONG ? '' : x))) })}
          options={dvts.map(([x, n]) => ({ value: x || DVT_TRONG, label: `${x || '(trống)'} (${so(n)})` }))} />
      </span>
      <span className="inline-flex items-center gap-1.5">Tuổi
        <LocNhieu kieu="gon" label="Bậc tuổi PR / quá hạn (ngày)" widthClass="max-w-[170px]" selectedValues={bac.map(String)}
          onChange={v => dat({ bac: v.map(Number).sort((a, b) => a - b).join(',') || null })}
          options={BAC_TUOI.map((t, i) => ({ value: String(i), label: `${t} ngày` }))} />
      </span>
      <span className="inline-flex items-center gap-1.5">Lỗi
        <LocNhieu kieu="gon" label="Lỗi dữ liệu" widthClass="max-w-[200px]" selectedValues={khoaLoi}
          onChange={v => dat({ loi: v.join(',') || null })} options={dsLoiChon.map(k => ({ value: k, label: LOI[k].ten }))} />
      </span>
      <OCongTrinh onThem={ds => dat({ ct: [...new Set([...ct, ...ds])].join(',') })} />
      <ONhap nhan="Mã SAP" giaTri={loc.ma ? gonDan(loc.ma) : ''} goi="dán 1 hoặc nhiều mã" rong="w-[170px]" onDat={s => dat({ ma: s })} />
      <ONhap nhan="Tìm" giaTri={loc.q ?? ''} goi="dán nhiều PR / PO / mã, hoặc gõ tên" rong="w-[250px]" onDat={s => dat({ q: s })} />
      {chip.map(([t, f]) => <button key={t} type="button" className={`${CHIP_LOC} max-lg:min-h-[40px]`} onClick={f} aria-label={`Bỏ lọc ${t}`}>{t} ✕</button>)}
    </>
  );
  const tb = du?.toanBang;
  const ghiChu = (
    <span className="inline-flex flex-wrap items-center gap-1.5 text-xs text-slate-500">Hiện đủ mọi nhóm như file; dòng HỦY:
      <Chip chon={xemHuy} title={xemHuy ? 'Đang hiện, bấm để ẩn' : 'Đang ẩn, bấm để hiện'} onClick={() => datXemHuy(!xemHuy)}>
        {xemHuy ? '✓ ' : ''}HỦY{tb?.huy ? ` (${so(tb.huy)})` : ''}
      </Chip>
    </span>
  );
  const gio = soGioCu(du?.capNhat);
  const tuoi = du ? { muc: mucTuoi(du.capNhat), chu: `Dữ liệu tới ${lucNgan(du.capNhat)}${gio === null ? '' : ` (cách đây ${so(gio)} giờ)`}` } : null;
  const moTaLoc: Array<[string, string]> = [
    ['Dữ liệu tới', lucNgan(du?.capNhat)],
    ['Nhóm SAP', loc.nhom ? loc.nhom.split(',').map(m => tenNhom(nhom, m)).join(', ') : 'Tất cả'],
    ['Trạng thái', khoaTt.length ? khoaTt.map(tenTt).join(', ') : 'Tất cả'],
    ['Đang ẩn', xemHuy ? 'Không' : 'HỦY'],
    ...chip.filter(([t]) => !khoaTt.map(tenTt).includes(t)).map(([t]): [string, string] => ['Lọc thêm', t]),
  ];

  const noiDung = (): { tren: ReactNode; duoi: ReactNode; tieuDeBang?: string } | null => {
    if (!du || !khoi || !tb) return null;
    const KT = locKhoi(khoi, lk, { tt: true }), K = locKhoi(khoi, lk), KL = locKhoi(khoi, lk, { loi: true }), KB = locKhoi(khoi, lk, { tt: true, bac: true });
    const n = cong(K, I.n), nT = cong(KT, I.n), on = new Set(khoaTt);
    const ds = demChip(khoi, KT, khoaTt), cua = (k: KhoaTt) => ds.find(x => x.k === k) ?? { k, n: 0, tien: 0 };
    // 1. Chip trạng thái (bỏ lọc trạng thái để luôn thấy đủ)
    const moChip = (
      <div className="flex flex-wrap gap-2">
        {ds.map(x => {
          const nhat = x.k === 'veDu' || x.k === 'huy', chon = on.has(x.k);
          return (
            <button key={x.k} type="button" onClick={() => batTt(x.k)} aria-pressed={chon} {...meo(`${TT[x.k].gt}\nBấm để ${chon ? 'bỏ' : 'thêm'} lọc`)}
              className={`${CHAM} inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-left text-sm ${chon ? 'border-indigo-400 bg-indigo-50' : 'border-slate-200 bg-white hover:border-slate-400'} ${nhat && !chon ? 'opacity-70' : ''}`}>
              <i aria-hidden className="h-[9px] w-[9px] shrink-0 rounded-full" style={{ background: maMau(TT[x.k].mau) }} />
              <span className="text-slate-700">{TT[x.k].ten}</span>
              <b className="tabular-nums text-slate-900">{so(x.n)}</b>
              {coGia && x.tien >= 50 && !nhat && <span className="tabular-nums text-xs text-slate-500">· {ty(x.tien)} tỷ</span>}
            </button>
          );
        })}
      </div>
    );
    // Chỉ cộng số lượng khi lọc còn 1 ĐVT
    const KC = K.filter(d => khoi.tt[d[2]] !== 'huy'), boDvt = new Set(KC.map(d => d[1]));
    const mot = boDvt.size === 1 ? khoi.dvt[[...boDvt][0]] : null;
    // 2. KPI tiền treo
    const cho = theoTt(khoi, KT, TT_CHO), tienCho = cong(cho, I.tienCon), nCho = cong(cho, I.n);
    const tre = cua('tre'), nhuCau = cua('nhuCau'), dt = tachDongThieu(khoi, KT);
    const chuaGia = cua('chuaMua').n + cua('choNhuCau').n;
    const top10 = khoi.top10 ?? null;
    // Tuổi chưa mua + độ trễ (bỏ lọc trạng thái và bậc để luôn thấy đủ)
    const b = theoBac(khoi, KB);
    const nhanCotBac = BAC_TUOI.map(t => `${t} ngày`);
    const cmBac = b.chuaMua.map(x => x[0]), cnhBac = b.chuaMua.map(x => x[1]), treBac = b.quaHan.map(x => x[0]);
    const tongCm = cmBac.reduce((a, x) => a + x, 0), cm30 = cmBac.slice(2).reduce((a, x) => a + x, 0), cm90 = cmBac.slice(3).reduce((a, x) => a + x, 0);
    const tongCnh = cnhBac.reduce((a, x) => a + x, 0), tongNcBac = b.quaHan.reduce((a, x) => a + x[1], 0);
    const tongQh = treBac.reduce((a, x) => a + x, 0), qh30 = treBac.slice(2).reduce((a, x) => a + x, 0), qh180 = treBac[4] ?? 0;
    // Chưa mua quá 30 ngày = tuổi PR bậc 2–4 (bac nhận nhiều giá trị từ 28/11). 02/12/2026: lọc bậc thay vì khoảng ngày PR —
    // không đụng ky của người dùng, không tải lại khối gom, biểu đồ tuổi vẫn đủ cột
    const locCm30 = () => dat({ tt: 'chuaMua', bac: '2,3,4' });
    const theDongThieu = (
      <TheSo nhan="Đóng mà còn thiếu ≥ 5%" mau="loi" so={coGia ? `${ty(dt.tien)} tỷ` : so(dt.n)}
        phu={`${so(dt.chuaNhan)} dòng chưa nhận gì · ${so(dt.nhanThieu)} dòng nhận thiếu`}
        chuThich={`SAP đã đóng dòng mà SL nhận thiếu từ 5% trở lên: phần còn lại sẽ không về, mua hàng rà lại. Không tính ${so(dt.nho)} dòng thiếu dưới 5% (sai số làm tròn${coGia ? `, ${ty(dt.tienNho)} tỷ` : ''}); chip "Đóng chưa nhận đủ" vẫn đếm cả các dòng đó. Bấm để lọc đúng ${so(dt.n)} dòng thiếu ≥ 5%.`}
        bam={dt.n ? () => chiTt('dongThieu5') : null} />
    );
    const theCm30 = (
      <TheSo nhan="Chưa mua quá 30 ngày" mau="cho" so={so(cm30)} phu={`trên ${so(tongCm)} dòng chưa mua${cm90 ? ` · ${so(cm90)} dòng quá 90 ngày` : ''}`}
        chuThich={`Chưa có PO, tuổi PR trên 30 ngày. Không tính ${so(tongCnh)} dòng chờ nhu cầu SX (cố ý chưa mua). Bấm để lọc dòng chưa mua có tuổi PR trên 30 ngày (31–90, 91–180, > 180 ngày).`}
        bam={cm30 ? locCm30 : null} />
    );
    const theSo = coGia ? (
      <>
        <TheSo nhan="Còn chờ về" mau="dungHen" so={`${ty(tienCho)} tỷ`} phu={`${so(nCho)} dòng có PO đang về`}
          xh={top10 && tienCho > 0 ? `10 dòng lớn nhất chiếm ${pt((top10 / tienCho) * 100, 0)} (${ty(top10, 0)} tỷ)` : undefined}
          chuThich={`SL còn lại × đơn giá hiện tại của dòng đúng hẹn, trễ, giữ theo nhu cầu, gia công. Chưa gồm ${so(chuaGia)} dòng chưa mua (chưa có giá).`}
          bam={() => dat({ tt: 'dangVe', bac: null })} />
        <TheSo nhan="Trễ hạn giao" mau="tre" so={`${ty(tre.tien)} tỷ`} phu={`${so(tre.n)} dòng quá hạn giao`}
          chuThich="Chỉ dòng trễ hạn giao. Hàng cố ý về theo nhu cầu SX không tính trễ." bam={() => chiTt('tre')} />
        {theDongThieu}
        {theCm30}
      </>
    ) : (
      <>
        <TheSo nhan="Còn chờ về" mau="dungHen" so={so(nCho)} phu="dòng có PO đang về" bam={() => dat({ tt: 'dangVe', bac: null })} />
        <TheSo nhan="Trễ hạn giao" mau="tre" so={so(tre.n)} phu={`dòng · + ${so(nhuCau.n)} giữ ở NCC theo nhu cầu, không tính trễ`} bam={() => chiTt('tre')} />
        {theDongThieu}
        {theCm30}
      </>
    );
    // Tiền chờ về chia theo trạng thái (chỉ người có quyền giá)
    const PHAN: Array<[KhoaTt, string, string[]]> = [
      ['dungHen', 'Đúng hẹn', TT.dungHen.g], ['nhuCau', 'Giữ ở NCC theo nhu cầu', TT.nhuCau.g], ['tre', 'Trễ hạn', TT.tre.g], ['giaCong', 'Gia công ngoài', TT.giaCong.g],
    ]; // 02/12/2026: phần gia công lọc khoá giaCong riêng (trước 'khac' lẫn cả dòng tạm dừng)
    const phanCho = PHAN.map(([k, ten, g]) => {
      const a = theoTt(khoi, KT, g), tien = cong(a, I.tienCon);
      return { k, ten, mau: TT[k].mau as Mau, v: Math.round(tien / 100) / 10, t: `${ty(tien)} tỷ, ${so(cong(a, I.n))} dòng` };
    }).filter(p => p.v > 0);
    const phanLon = [...phanCho].sort((a, c) => c.v - a.v)[0];
    // 4. Việc sửa dữ liệu (bỏ lọc lỗi để luôn thấy đủ). Bỏ dòng chỉ để biết và lỗi không còn dòng nào cần sửa ngay
    const vs = viecSua(khoi, KL, coGia).filter(x => !LOI[x.k].thongTin && x.cho > 0), mxVs = Math.max(...vs.map(x => x.cho), 1);
    const nDangVeL = cong(theoTt(khoi, KL, TT_CHO), I.n);
    const ptPoTrong = (c: number) => `${so(c)} / ${so(nDangVeL)} dòng đang về (${pt(nDangVeL ? (c / nDangVeL) * 100 : 0, 0)})`;
    const dau = vs[0];
    const tieuDeVs = !dau ? 'Không có lỗi dữ liệu cần sửa ngay theo bộ lọc'
      : dau.k === 'poTrong' ? `Trống tình trạng PO nhiều nhất: ${ptPoTrong(dau.cho)} chưa ghi tình trạng PO`
        : `${LOI[dau.k].nhan} nhiều nhất: ${so(dau.cho)} dòng cần sửa ngay`;
    // 5. Nhóm: SO_NHOM_GON nhóm còn dòng chờ đầu tiên, phần còn lại (kể cả nhóm không còn dòng chờ) gộp 1 dòng
    const G = gomNhom(khoi, K, coGia), mxN = Math.max(...G.map(x => (coGia ? x.cho : x.choN)), 1);
    const tong = (f: (x: DongNhomGom) => number) => G.reduce((a, x) => a + f(x), 0);
    const Gcho = G.filter(x => x.choN > 0), dauG = new Set(Gcho.slice(0, SO_NHOM_GON).map(x => x.ma));
    const conLai = G.filter(x => !dauG.has(x.ma));
    const gon = !duNhom && conLai.length > 1;
    const gop = (ds: DongNhomGom[]): DongNhomGom => ds.reduce<DongNhomGom>((a, x) => {
      a.n += x.n; a.choN += x.choN; a.tre += x.tre; a.cho += x.cho; a.loi += x.loi;
      for (const k of DS_TT) if (x.tt[k]) a.tt[k] = (a.tt[k] ?? 0) + (x.tt[k] ?? 0);
      return a;
    }, { ma: KHOA_KHAC, n: 0, choN: 0, tre: 0, cho: 0, loi: 0, tt: {} });
    const dongNhom = gon ? [...G.filter(x => dauG.has(x.ma)), gop(conLai)] : G;

    const tren = (
      <KhungBieuDo rong="c12" tieuDe={cauTomTat(nT, cua('tre').n, cua('chuaMua').n, x => so(x))}
        nguon={`${so(nT)} dòng PR ${xemHuy ? 'kể cả HỦY' : 'trừ HỦY'} theo bộ lọc · bấm chip để lọc bảng (chọn được nhiều).`}
        chuThich={`Cùng định nghĩa trạng thái với mục Đặt – Mua; rê chuột lên chip để xem định nghĩa. Đếm bỏ qua bộ lọc trạng thái để luôn đủ. Toàn bảng có ngày PR từ ${ngayNam(tb.prTu)} đến ${ngayNam(tb.prDen)}.`}>
        {moChip}
        {mot !== null && n > 0 && (
          <p className="mt-2 text-[0.8125rem] text-slate-600">
            Theo bộ lọc ({mot}): yêu cầu <b>{soLuong(Math.round(cong(KC, I.yc) * 100) / 100)}</b> · đã nhận <b>{soLuong(Math.round(cong(KC, I.nhan) * 100) / 100)}</b> · còn lại <b>{soLuong(Math.round(cong(KC, I.con) * 100) / 100)}</b>
          </p>
        )}
      </KhungBieuDo>
    );
    const duoi = (
      <>
        {theSo}
        {coGia && phanCho.length > 1 && phanLon && (
          <KhungBieuDo rong="c12" tieuDe={`${ty(tienCho)} tỷ còn chờ về: ${thuongDau(phanLon.ten)} nhiều nhất, ${so(phanLon.v, 1)} tỷ (${pt(tienCho ? ((phanLon.v * 1000) / tienCho) * 100 : 0, 0)})`}
            nguon="SL còn lại × đơn giá của dòng có PO đang về, chia theo trạng thái · đơn vị: tỷ đồng · bấm một phần để lọc bảng.">
            <Dai100 phan={phanCho} dv="đồng" fSo={v => `${so(v, 1)} tỷ`} nhan="Tiền chờ về theo trạng thái" bam={p => chiTt(p.k)} />
          </KhungBieuDo>
        )}
        <KhungBieuDo rong="c6" tieuDe={tongCm ? `${so(tongCm)} dòng chưa mua${cm90 ? `, ${so(cm90)} dòng đã quá 90 ngày` : ''}` : 'Không có dòng chưa mua'}
          nguon={`Tuổi tính từ ngày PR · đơn vị: dòng · cột đỏ: quá 90 ngày · bấm cột để lọc bảng.${tongCnh ? ` Không vẽ ${so(tongCnh)} dòng chờ nhu cầu SX (cố ý chưa mua).` : ''}`}>
          <CotDonGian nhan={nhanCotBac} v={cmBac} mau={TT.chuaMua.mau} noi={[3, 4]} dv="dòng" f={x => so(x)} cao={250} moTa="Dòng chưa mua theo bậc tuổi PR"
            bam={i => chiTt('chuaMua', i)} />
        </KhungBieuDo>
        <KhungBieuDo rong="c6" tieuDe={tongQh ? `${so(tongQh)} dòng trễ hạn${qh30 ? `: ${so(qh30)} trễ hơn 30 ngày` : ''}${qh180 ? `, ${so(qh180)} hơn 180 ngày` : ''}` : 'Không có dòng trễ hạn'}
          nguon={`Số ngày quá hạn giao · đơn vị: dòng · bấm cột để lọc bảng.${qh180 ? ' Trễ hơn 180 ngày: rà đóng PO.' : ''}${tongNcBac ? ` Không vẽ ${so(tongNcBac)} dòng giữ ở NCC theo nhu cầu (không tính trễ).` : ''}`}
          chuThich="Hạn giao = hạn PMH, hoặc ngày Team PR ghi nếu muộn hơn. Trễ hơn 180 ngày thường là PO đã nhận gần đủ mà quên đóng: rà để đóng PO hoặc hỏi lại nhà cung cấp.">
          <CotDonGian nhan={nhanCotBac} v={treBac} mau={TT.tre.mau} dv="dòng" f={x => so(x)} cao={250} moTa="Dòng trễ hạn theo số ngày quá hạn"
            bam={i => chiTt('tre', i)} />
        </KhungBieuDo>
        <BangVatTu<{ k: string; cho: number; tong: number }> rong="c12"
          tieuDe={tieuDeVs}
          nguon="Một dòng có thể dính nhiều lỗi · đếm bỏ qua bộ lọc lỗi · bấm dòng để lọc bảng."
          chuThich={'Cần sửa ngay = dòng chưa mua, chờ nhu cầu hoặc đang về. "Kể cả đã xong" = mọi dòng trừ HỦY, kể cả đã về đủ. Không liệt kê lỗi chỉ còn ở dòng đã xong (vd nhận vượt) và dòng không mã nhóm 499 / 117 (mua ngoài, không cần sửa).'}
          cot={[
            { ten: 'Lỗi', f: r => <span {...meo(LOI[r.k].moTa)}>{LOI[r.k].ten}{khoaLoi.includes(r.k) ? ' ✓' : ''}</span> },
            { ten: 'Dòng cần sửa ngay', so: true, f: r => <>{r.k === 'poTrong' ? ptPoTrong(r.cho) : so(r.cho)}{vs.length > 5 && <ThanhO v={r.cho} max={mxVs} mau="loi" />}</> },
            { ten: 'Kể cả đã xong', so: true, f: r => so(r.tong) },
            { ten: 'Ai sửa', f: r => LOI[r.k].ai },
            { ten: '', f: r => <NutChu onClick={() => batLoi(r.k)}>{khoaLoi.includes(r.k) ? 'Bỏ lọc' : khoaLoi.length ? 'Lọc thêm' : 'Lọc'}</NutChu> },
          ]}
          dong={vs} khoa={r => r.k} bam={r => batLoi(r.k)} trong="Không có dòng lỗi cần sửa ngay theo bộ lọc." />
        <BangVatTu<DongNhomGom> rong="c12"
          tieuDe={G.length ? (coGia && G[0].cho > 0 ? `Nhóm ${tenNhom(nhom, G[0].ma)} giữ nhiều tiền chờ về nhất: ${ty(G[0].cho)} tỷ` : `${so(Gcho.length)} nhóm SAP còn dòng chờ theo bộ lọc`) : 'Không có nhóm nào theo bộ lọc'}
          nguon="Bấm một nhóm để lọc."
          chuThich={`Còn chờ = chưa mua + chờ nhu cầu + đang về.${coGia ? ' Chờ về = SL còn lại × đơn giá của dòng đang về (tỷ đồng).' : ''}`}
          dau={(
            <div className="flex flex-wrap gap-3">
              {conLai.length > 1 && <NutChu onClick={() => datDuNhom(x => !x)}>{duNhom ? 'Thu gọn nhóm' : `Xem đủ ${so(G.length)} nhóm`}</NutChu>}
              <NutChu onClick={() => datMoRong(x => !x)}>{moRong ? 'Thu gọn cột' : 'Mở rộng: đủ cột trạng thái'}</NutChu>
            </div>
          )}
          cot={[
            { ten: 'Nhóm SAP', f: r => (r.ma === KHOA_KHAC ? <span className="text-slate-500">Các nhóm khác ({so(conLai.length)} nhóm, bấm để xem đủ)</span> : tenNhom(nhom, r.ma)) },
            { ten: 'Dòng còn chờ', so: true, f: r => <>{so(r.choN)}{!coGia && r.ma !== KHOA_KHAC && <ThanhO v={r.choN} max={mxN} />}</>, tong: so(tong(r => r.choN)) },
            { ten: 'Trễ', so: true, f: r => (r.tre ? so(r.tre) : ''), tong: so(tong(r => r.tre)) },
            ...(coGia ? [{
              ten: 'Chờ về (tỷ đ)', so: true, tong: ty(tong(r => r.cho)),
              f: (r: DongNhomGom) => (r.cho ? <>{ty(r.cho)}{r.ma !== KHOA_KHAC && <ThanhO v={r.cho} max={mxN} mau="dungHen" />}</> : ''),
            }] : []),
            ...(moRong ? DS_TT.filter(k => k !== 'huy' || xemHuy).map(k => ({
              ten: TT[k].ten, so: true, f: (r: DongNhomGom) => (r.tt[k] ? so(r.tt[k]) : ''), tong: so(tong(r => r.tt[k] ?? 0)),
            })) : []),
            { ten: 'Tổng dòng', so: true, f: r => so(r.n), tong: so(tong(r => r.n)) },
          ]}
          dong={dongNhom} khoa={r => r.ma} tong bam={r => (r.ma === KHOA_KHAC ? datDuNhom(true) : dat({ nhom: loc.nhom === r.ma ? null : r.ma }))} />
        <SucKhoe ds={[
          {
            ten: `Toàn bảng ${so(tb.tong)} dòng${tb.huy ? `, ${xemHuy ? 'đang hiện cả' : 'đang ẩn'} ${so(tb.huy)} dòng HỦY` : ''}`,
            ...(tb.huy ? { bam: () => datXemHuy(!xemHuy) } : {}),
          },
          { ten: `${so(tb.dangVe)} dòng có PO đang về, ${so(tb.poTrong)} dòng trống tình trạng PO (toàn bảng)` },
          ...(tb.dongRac ? [{ ten: `${so(tb.dongRac)} dòng trống trong file (không ngày PR, mã, ĐVT)` }] : []),
          { ten: `Ngày PR toàn bảng: ${ngayNam(tb.prTu)} – ${ngayNam(tb.prDen)}` },
        ]} />
      </>
    );
    const tieuDeBang = khoaTt.length || khoaLoi.length || bac.length
      ? `${so(n)} dòng ${[...khoaTt.map(k => thuongDau(tenTt(k))), ...(bac.length ? [nhanDsBac(bac, khoaTt)] : []), ...(khoaLoi.length ? [khoaLoi.map(k => thuongDau(LOI[k].nhan)).join(' hoặc ')] : [])].join(' · ')}`
      : undefined;
    return { tren, duoi, tieuDeBang };
  };
  const nd = noiDung();

  return (
    <KhungVatTu view={5} cau="Đúng những dòng PR/PO nào tạo ra con số này?" tuoi={tuoi} locRieng={locRieng}
      an={['tt', 'loi', 'dvt', 'ma', 'ct', 'q', 'xem', 'bac', 'ky']} ghiChu={ghiChu} taiNgam={dangTai && !!du} loi={loi} onThuLai={taiLai}>
      {nd ? nd.tren : <DangTai />}
      {/* Bảng dòng tải song song với khối gom, không chờ nhau */}
      <BangDong q={qDong} coGia={coGia} nhom={nhom} anHuy={!xemHuy} moTaLoc={moTaLoc} tieuDe={nd?.tieuDeBang} />
      {nd?.duoi}
    </KhungVatTu>
  );
};

export default DuLieuPrPo;
