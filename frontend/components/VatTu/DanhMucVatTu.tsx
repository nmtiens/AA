import React, { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { DUONG_DM, type AnhDanhMuc, type TongDanhMuc } from '../../services/vtDanhMucApi';
import { gioVN, mucTuoi, ngayNam, pt, so, thangNgan, tien } from '../../utils/vatTuFormat';
import {
  BangVatTu, CanChuY, ChuGiai, ChuThich, Chip, CotDonGian, Dai100, GiaiNetDut, KhungBieuDo, KhungVatTu, LOP_RONG, MAU_TB, SucKhoe, THE, ThanhDonGian, TheSo, meo,
  urlVatTu, useLocVatTu, useTaiVatTu, maMau, tinhXuHuong, VIZ, type CotVt, type MucChuY,
} from './chung';
import { AnhMa, CuaSoDanhSach, LuoiAnh, NUT_THEM } from './DanhMuc/DanhSach';
import { xuatMa, type MoDanhSach } from './DanhMuc/excel';
import { HoSoMa } from './DanhMuc/HoSoMa';
import { NutXuat } from './DanhMuc/NutXuat';
import {
  CO, CO_NGHI, CO_THIEU, DS_KIEU, HS, HS_CAN_GIA, KIEU, LOAI, MA_TOI_THIEU, PO_DEU, TAT_LOAI, THUOC_TINH, batHs, dem, docKhongMa, docYeuCau, doGop,
  dsHs, ghiLoai, giaiNen, gopKieu, gopTrung, khoangGia, lauKhongMua, loaiCua, loaiNhom, locDsHs, locTim, maChuLuc, maCoDo, nhomDay, nhomKhiDoiLoai, nhomMuaKhongMa,
  tachMa, tenDsHs, tenLoai, tenNhomDm, themHs as themHsVao, thieuGi, tiLeMoi, tongDong, tongKieu, tongTien, trieu, trongNhom, type Kieu, type KhoaHs, type KhoDm, type MaDm,
} from './DanhMuc/xuLy';
import { LocNhieu } from '../shared/LocNhieu';

// ============================================================================
// VIEW 1 · Danh mục vật tư: mọi mã từng đi mua (không phân tích theo tồn — tồn ở view 4). Thiết kế lại 27/11/2026 (rà lần 2 chiều 27/11):
//   4 thẻ (mã từng mua · mã chủ lực 80% tiền · mã mua theo công trình · mã mới 3 tháng) → kiểu dùng theo nhóm (100% theo tiền) +
//   mã chủ lực chia theo kiểu dùng → mã mua lần đầu theo tháng + Cần chú ý → bảng mã.
// 03/12/2026 tách vai với Đặt – Mua: Danh mục = sức khoẻ danh mục mã (có mã nào, dùng kiểu gì, mã nào cần dọn), không xếp hạng tiền
//   từng mã, không ghi số tiền tuyệt đối theo nhóm (chỉ %). Bảng "trả thêm so với giá thấp nhất" chuyển sang Đặt – Mua (khối Biến động
//   giá, theo kỳ lọc).
// Mã nghi gõ sai giá (lệch > 10 lần) không tính tiền vào mã chủ lực / kiểu dùng (thẻ 1 ghi riêng phần tiền đó).
// Máy chủ gửi cả danh mục 1 lần (mảng nén); thẻ, hình, lọc nhanh, ô tìm tính tại chỗ. Không có quyền giá: bỏ tiền / giá / NCC,
// số đo đổi sang số dòng mua.
// "Chưa có master" = không có trong ZMM60 (bảng vt_master đủ ~29 nghìn mã); thuộc tính MP (chủng loại / quy cách / màu) chỉ có
// cho mã nằm trong ban_vt_master (mã đang tồn) nên đếm riêng.
// ============================================================================
/** Mã thiếu chủng loại / quy cách mua từ ngần này (triệu) thì nhắc; không có quyền giá: mua từ 5 PO */
const MOC_TIEN = 500, MOC_PO = 5;
const TRONG = <p className="text-sm text-slate-500">Không có dữ liệu theo bộ lọc.</p>;
const KHONG_ANH: AnhDanhMuc['anh'] = {};
const DS_HS = Object.keys(HS) as KhoaHs[];
/** Lọc nhanh hay dùng: chip; các lọc khác nằm trong ô chọn */
const HS_CHIP: KhoaHs[] = ['moi', 'lau', 'thieu', 'trung'];
const NHAN_HS: Partial<Record<KhoaHs, string>> = { lau: 'Lâu không mua lại' };
const DS_LOAI_CHON = TAT_LOAI.map(k => ({ value: k, label: LOAI[k] }));
const thangDay = (t: string) => `${t.slice(5)}/${t.slice(0, 4)}`;
/** Kiểu dùng: 2 màu phân loại theo thứ tự cố định + "mua lẻ" (phần còn lại) màu Khác */
const MAU_KIEU: Record<Kieu, string> = { deu: VIZ.loai[0], ct: VIZ.loai[1], le: VIZ.khac };

const DanhMucVatTu: React.FC = () => {
  const { loc, dat } = useLocVatTu();
  const { du, dangTai, loi, taiLai } = useTaiVatTu<TongDanhMuc>(urlVatTu(DUONG_DM.tong));
  const { du: anhDu, loi: loiAnh, taiLai: taiLaiAnh } = useTaiVatTu<AnhDanhMuc>(urlVatTu(DUONG_DM.anh));
  const kho = useMemo(() => (du ? giaiNen(du) : null), [du]);
  const [hoSo, datHoSo] = useState<MaDm | null>(null);
  const [mo, datMo] = useState<MoDanhSach | null>(null);
  const [go, datGo] = useState(loc.q ?? '');
  const q = useDeferredValue(go);
  useEffect(() => { datGo(loc.q ?? ''); }, [loc.q]);
  const maLoc = loc.ma;
  // Link tới đúng 1 mã đã mua: mở luôn hồ sơ — CHỈ khi ?ma= đổi (hoặc lần đầu có dữ liệu). Dữ liệu nạp lại ngầm không mở lại hồ sơ
  // người dùng đã đóng. Back về link không có mã thì hồ sơ mở từ link đóng theo.
  const maDaXet = useRef<string | null | undefined>(undefined), maTuLink = useRef<string | null>(null);
  useEffect(() => {
    if (!kho || maDaXet.current === (maLoc ?? null)) return;
    maDaXet.current = maLoc ?? null;
    const ds = tachMa(maLoc), x = ds?.length === 1 ? kho.theoMa.get(ds[0]) : undefined, cu = maTuLink.current;
    maTuLink.current = x?.ma ?? null;
    if (x) datHoSo(x);
    else if (cu) datHoSo(y => (y?.ma === cu ? null : y));
  }, [kho, maLoc]);
  // Nạp lại ngầm: hồ sơ đang mở lấy số mới của cùng mã (không mở lại hồ sơ đã đóng)
  useEffect(() => { if (kho) datHoSo(y => (y ? kho.theoMa.get(y.ma) ?? y : y)); }, [kho]);

  const lo = loaiCua(loc), luoi = loc.xem === 'luoi', coGia = kho?.du.coGia ?? true;
  const chot = gioVN(du?.capNhat);
  const hsKhac = DS_HS.filter(k => !HS_CHIP.includes(k) && (coGia || !HS_CAN_GIA.includes(k)) && (k !== 'chuaMaster' || du?.coZmm));
  // Chọn nhiều (28/11/2026): loai = 'vt,gc', hs = 'moi,thieu' (OR trong nhóm loại trừ nhau, AND giữa nhóm — locDsHs)
  const hsDang = dsHs(loc.hs), hsKhacDang = hsDang.filter(k => hsKhac.includes(k));
  const datLoai = (v: string[]) => {
    const ds = v.length ? TAT_LOAI.filter(k => v.includes(k)) : TAT_LOAI;
    dat({ loai: ghiLoai(ds), nhom: nhomKhiDoiLoai(loc, ds) });
  };
  const locRieng = (
    <>
      <span className="inline-flex items-center gap-1.5">Loại
        <LocNhieu kieu="gon" label="Loại" widthClass="max-w-[200px]" options={DS_LOAI_CHON} onChange={datLoai}
          selectedValues={lo.length >= TAT_LOAI.length ? [] : lo} />
      </span>
      <input value={go} onChange={e => datGo(e.target.value)} placeholder="Tìm mã / tên trong bảng" aria-label="Tìm mã hoặc tên" type="search"
        onKeyDown={e => { if (e.key === 'Enter') dat({ q: go.trim() }); }} onBlur={() => { if (go.trim() !== (loc.q ?? '')) dat({ q: go.trim() }); }}
        className="w-[200px] max-w-full rounded-lg border border-slate-200 px-2.5 py-1.5 [@media(pointer:coarse)]:min-h-[40px]" />
      <Chip chon={luoi} onClick={() => dat({ xem: luoi ? null : 'luoi' })}>{luoi ? 'Xem bảng' : 'Xem lưới ảnh'}</Chip>
      {HS_CHIP.map(k => <Chip key={k} chon={hsDang.includes(k)} onClick={() => dat({ hs: batHs(hsDang, k) })}>{NHAN_HS[k] ?? HS[k]}</Chip>)}
      <LocNhieu kieu="gon" label="Lọc bảng khác" emptyLabel="Lọc bảng khác…" widthClass="max-w-[220px]" selectedValues={hsKhacDang}
        options={hsKhac.map(k => ({ value: k, label: HS[k] }))}
        onChange={v => dat({ hs: [...hsDang.filter(k => !hsKhac.includes(k)), ...v].join(',') || null })} />
      {loc.nhom && !loc.nhom.includes(',') && loaiNhom(loc.nhom) !== 'vt' && <Chip chon onClick={() => dat({ nhom: null })}>Nhóm {loc.nhom} ✕</Chip>}
      {(loc.bac || loc.ct) && <span className="text-xs text-slate-500">Danh mục không nhận bộ lọc này từ trang khác</span>}
    </>
  );
  return (
    <KhungVatTu view={1} cau="Tiền mua dồn vào mã nào, mã nào mua đều hay theo công trình, mã nào cần dọn?" an={['loai', 'hs', 'q', 'xem', 'bac', 'ct', 'tab']} locRieng={locRieng}
      tuoi={du ? { muc: mucTuoi(du.capNhat), chu: `Số liệu PR/PO lúc ${chot ? `${chot.slice(11)} ${chot.slice(8, 10)}/${chot.slice(5, 7)}` : '—'}${du.du ? ` · dữ liệu đủ từ ${thangDay(du.du)}` : ''}` } : null}
      dangTai={dangTai && !du} taiNgam={dangTai && !!du} loi={loi} onThuLai={taiLai}>
      {kho && <NoiDung kho={kho} anh={anhDu?.anh ?? KHONG_ANH} choAnh={anhDu ? null : loiAnh ?? 'Đang tải ảnh…'} onTaiAnh={loiAnh ? taiLaiAnh : undefined} q={q} onMa={datHoSo} onMo={datMo} />}
      {kho && mo && <CuaSoDanhSach kho={kho} mo={mo} onDong={() => datMo(null)} onMa={datHoSo} />}
      {kho && hoSo && <HoSoMa key={hoSo.ma} kho={kho} x={hoSo} onDong={() => datHoSo(null)} onDoiAnh={taiLaiAnh} />}
    </KhungVatTu>
  );
};

const NoiDung: React.FC<{
  kho: KhoDm; anh: AnhDanhMuc['anh']; q: string; onMa: (x: MaDm) => void; onMo: (m: MoDanhSach) => void;
  /** Chữ báo khi danh sách ảnh chưa có (đang tải / lỗi): khi đó không được kết luận "chưa có ảnh"; null = đã có */
  choAnh: string | null;
  onTaiAnh?: () => void;
}> = ({ kho, anh, choAnh, onTaiAnh, q, onMa, onMo }) => {
  const { loc, dat } = useLocVatTu();
  const { du } = kho, { coGia } = du, coZmm = !!du.coZmm;
  const lo = loaiCua(loc), ma = useMemo(() => tachMa(loc.ma), [loc.ma]);
  const tien0 = (v: number, dong: number) => (coGia ? tien(v) : `${so(dong)} dòng`);
  const tenN = (n: string) => tenNhomDm(du, n);
  const tenDo = coGia ? 'tiền mua' : 'số dòng mua';

  const s = useMemo(() => {
    const trong = trongNhom(loc), iMa = ma && new Set(ma);
    const R = kho.R.filter(x => trong(x.nhom) && (!iMa || iMa.has(x.ma)));
    const yc = du.yc.map(y => docYeuCau(y, du.goc)).filter(y => (iMa ? iMa.has(y.ma) : trong(y.nhom)));
    const km = iMa ? [] : du.km.map(y => docKhongMa(y, du.goc)).filter(y => trong(y.nhom));
    const coDo = maCoDo(R, coGia), chuLuc = maChuLuc(R, coGia);
    return {
      R, yc, km, trong, trung: gopTrung(kho.R, R), kieu: gopKieu(R, du), coDo, chuLuc, tiLe: tiLeMoi(R, du.mt, kho.thang, trong),
      soMoi: kho.thang.map(t => dem(R, x => x.thangMoi === t)),
    };
  }, [kho, du, loc, ma, coGia]);
  const { R, yc, km, trung, kieu, chuLuc, coDo } = s, N = R.length;
  const tenPv = `${loc.nhom ? `${loc.nhom.split(',').map(tenN).join(', ')} · ` : ''}${tenLoai(lo)}`;
  const bb = Object.entries(kho.batBuoc).filter(([n, b]) => b && s.trong(n))
    .map(([n, b]) => `${tenN(n)} (${THUOC_TINH.filter(([c]) => b & c).map(([, t]) => t).join(', ')})`).join('; ');

  /* Số chung của thẻ + khối */
  const tongDo = tongKieu(kieu.tong.v) || 1, ptDo = (k: Kieu) => (kieu.tong.v[k] / tongDo) * 100;
  const ptMa = (n: number) => (N ? (n / N) * 100 : 0);
  // % số mã của mã chủ lực: chia cho số mã có tiền (bỏ mã nghi giá sai) — cùng mẫu số với dải chia tiền
  const ptChuLuc = coDo.length ? (chuLuc.length / coDo.length) * 100 : 0;
  const nghi = coGia ? R.filter(x => x.f & CO_NGHI) : [], tienNghi = tongTien(nghi);
  const kmLe = km.filter(x => !nhomMuaKhongMa(x.nhom)), kmHopLe = km.filter(x => nhomMuaKhongMa(x.nhom));
  const kmLeDong = kmLe.reduce((t, x) => t + x.dong, 0), kmLeTien = kmLe.reduce((t, x) => t + x.tien, 0), kmHopLeDong = kmHopLe.reduce((t, x) => t + x.dong, 0);
  const khongZmm = coZmm ? R.filter(x => x.f & CO.chuaMaster) : [];
  const lau = R.filter(x => lauKhongMua(x, kho.moc6));
  const moi3 = dem(R, x => x.moi3);

  /* Cần chú ý (≤ 3 việc, xếp theo mức) */
  const cy: MucChuY[] = [];
  const thieuLon = R.filter(x => x.f & (CO.thieuChungLoai | CO.thieuQuyCach) && (coGia ? x.tien >= MOC_TIEN : x.po >= MOC_PO));
  const mocChu = coGia ? `mua từ ${so(MOC_TIEN)} triệu` : `mua từ ${so(MOC_PO)} lần`;
  if (kmLeDong) {
    cy.push({
      muc: 'do', nut: 'Xem các tên', bam: () => onMo({ loai: 'khongMa', ds: kmLe }),
      vd: <>{so(kmLeDong)} dòng mua chưa có mã SAP{kmHopLeDong > 0 && <> <ChuThich chu={`Chỉ đếm nhóm lẽ ra phải có mã; không tính ${so(kmHopLeDong)} dòng nhóm 117 VLXD, 499 vật tư khác, 8xx dịch vụ.`} /></>}</>,
      vi: `${so(kmLe.length)} tên${coGia ? `, ${tien(kmLeTien)}` : ''}`,
    });
  }
  if (trung.length) cy.push({ muc: 'tim', vd: `${so(trung.length)} tên đang có nhiều mã (${so(trung.reduce((t, a) => t + a.length, 0))} mã)`, vi: 'Tên giống hệt, nghi tạo trùng mã', nut: 'Xem từng cặp', bam: () => onMo({ loai: 'trung', ds: trung }) });
  if (khongZmm.length) {
    cy.push({
      muc: 'cam', vd: `${so(khongZmm.length)} mã đã mua không có trong ZMM60`, nut: 'Xem các mã',
      vi: `Tổng ${tien0(tongTien(khongZmm), tongDong(khongZmm))}; mã đã khoá / xoá trên SAP hoặc ghi sai mã${du.tzm?.length ? ` (chỉ xét mã đầu ${du.tzm.join(' / ')})` : ''}`,
      bam: () => onMo({ loai: 'ma', td: 'Mã đã mua không có trong ZMM60', ds: khongZmm }),
    });
  }
  if (cy.length < 3 && thieuLon.length) cy.push({ muc: 'cam', vd: `${so(thieuLon.length)} mã thiếu chủng loại / quy cách, ${mocChu}`, vi: `Tổng ${tien0(tongTien(thieuLon), tongDong(thieuLon))}; nên bổ sung trước`, nut: 'Xem các mã', bam: () => onMo({ loai: 'ma', td: `Mã thiếu chủng loại hoặc quy cách, ${mocChu}`, ds: thieuLon }) });

  /* Kiểu dùng theo nhóm: thanh 100% theo số đo (tiền / dòng) */
  const lopKieu = DS_KIEU.map(k => ({ ten: KIEU[k], mau: MAU_KIEU[k] }));
  const dongKieu = kieu.ve.map(x => {
    const t = tongKieu(x.v) || 1;
    // 03/12/2026: % trên toàn bộ (không ghi tiền tuyệt đối — tiền theo kỳ xem ở Đặt – Mua)
    return { ten: x.ten, v: DS_KIEU.map(k => (x.v[k] / t) * 100), phai: `${so(tongKieu(x.n))} mã · ${pt((tongKieu(x.v) / tongDo) * 100, 0)} ${coGia ? 'tiền' : 'dòng'}`, k: x.nhom };
  });
  const tdKieu = !N ? 'Không có mã nào theo bộ lọc' : `${pt(ptDo('deu'), 0)} ${tenDo} là mã mua đều, ${pt(ptDo('ct'), 0)} mua theo công trình`;

  /* Mã chủ lực theo kiểu dùng (03/12/2026: thay dải xếp hạng tiền từng mã — Đặt – Mua đã xếp hạng theo kỳ) */
  const doCl = chuLuc.reduce((t, x) => t + doGop(x, coGia), 0) || 1;
  const dai = DS_KIEU.map(k => {
    const ds = chuLuc.filter(x => x.kieu === k);
    return { ten: KIEU[k], mau: MAU_KIEU[k], v: (ds.reduce((t, x) => t + doGop(x, coGia), 0) / doCl) * 100, ds };
  });
  const ptClDeu = dai[DS_KIEU.indexOf('deu')]?.v ?? 0, ptClCt = dai[DS_KIEU.indexOf('ct')]?.v ?? 0;
  const tdChuLuc = !chuLuc.length ? 'Chưa có số để xếp'
    : `${so(chuLuc.length)} mã (${pt(ptChuLuc, 0)}) giữ 80% ${tenDo}: ${pt(ptClDeu, 0)} là mã mua đều, ${pt(ptClCt, 0)} theo công trình`;

  /* Mã mới theo tháng (03/12/2026): cột = % mã mua lần đầu trên số mã có mua tháng đó (trước cột = số mã, số trên cột lại là %),
     thêm đường trung bình + câu phân tích xu hướng (số) các tháng đã hết; tháng cuối chưa hết tô nhạt, không tính. Thiếu số mã có mua (mt) thì cột = số mã. */
  const iCuoi = kho.thang.length - 1, cuoiChuaHet = kho.thang[iCuoi] === kho.thangNay;
  const iCuoiDu = cuoiChuaHet ? iCuoi - 1 : iCuoi, tlDu = iCuoiDu >= 0 ? s.tiLe[iCuoiDu] : null;
  const coTl = s.tiLe.some(v => v !== null && v !== undefined);
  const xhMoi = coTl ? tinhXuHuong(s.tiLe, cuoiChuaHet ? [iCuoi] : []) : null;
  // so nửa sau với nửa trước các tháng đã hết (số tháng mỗi nửa = nửa số tháng có số, tối đa 6)
  const tlDuDs = s.tiLe.slice(0, iCuoiDu + 1).filter((v): v is number => v !== null && v !== undefined);
  const nNua = Math.min(6, tlDuDs.length >> 1), tbDs = (a: number[]) => a.reduce((t, v) => t + v, 0) / a.length;
  const nuaMoi = nNua >= 2 ? { n: nNua, sau: tbDs(tlDuDs.slice(-nNua)), truoc: tbDs(tlDuDs.slice(-2 * nNua, -nNua)) } : null;
  const tdMoi = !s.soMoi.some(v => v > 0) ? 'Không có mã mua lần đầu theo bộ lọc'
    : !xhMoi || tlDu === null || tlDu === undefined ? `${so(moi3)} mã mua lần đầu trong 3 tháng`
    : `Khoảng ${pt(xhMoi.tb, 0)} mã mua mỗi tháng là mã mới, ${Math.abs(xhMoi.doc) < 0.5 ? 'đi ngang' : `${xhMoi.doc > 0 ? 'tăng' : 'giảm'} dần`}`;

  /* Bảng */
  // Nhiều khoá hồ sơ (28/11/2026); bỏ khoá cần quyền giá khi không có quyền
  const hsChu = dsHs(loc.hs).filter(k => coGia || !HS_CAN_GIA.includes(k)).join(',');
  const hs = useMemo(() => dsHs(hsChu), [hsChu]);
  const hsThieu = hs.includes('thieu') || hs.includes('chuaMaster');
  const B = useMemo(() => {
    const f = locDsHs(hs, anh, kho.moc6), t = locTim(q);
    return R.filter(x => (!f || f(x)) && t(x));
  }, [R, hs, anh, q, kho.moc6]);
  const tB = tongTien(B), thieuMa = ma ? ma.filter(m => !kho.theoMa.has(m)) : [];
  const chiVatTu = lo.length === 1 && lo[0] === 'vt';
  const nutXuat = <NutXuat onXuat={() => xuatMa(kho, B, loc.nhom || ma || hs.length || q.trim() || !chiVatTu ? '_dang-loc' : '')} khoa={!B.length} />;
  const soLuong = (v: number, dvt: string) => `${so(v, v % 1 ? 1 : 0)}${dvt ? ` ${dvt}` : ''}`;
  const cot: CotVt<MaDm>[] = [
    { ten: 'Ảnh', f: x => (choAnh ? <span className="block h-10 w-10 rounded-md bg-slate-100" /> : <AnhMa anh={anh[x.ma]} ten="" lop="h-10 w-10 rounded-md" />) },
    { ten: 'Mã', f: x => <b>{x.ma}</b>, lop: 'whitespace-nowrap' },
    // Nhóm + kiểu dùng ghi dòng phụ dưới tên: bảng vừa khung 1440px, không phải cuộn ngang
    {
      ten: 'Tên · nhóm · kiểu dùng', lop: 'min-w-[200px] max-w-[300px] [overflow-wrap:anywhere]',
      f: x => <>{x.ten}<span className="block text-xs text-slate-500" {...meo(nhomDay(du, x.nhom))}>{tenN(x.nhom)} · {KIEU[x.kieu]}</span></>,
    },
    { ten: 'Lần mua', so: true, f: x => so(x.po) }, { ten: 'SL mua', so: true, lop: 'whitespace-nowrap', f: x => soLuong(x.sl, x.dvt) },
    ...(coGia ? [
      { ten: 'Tổng tiền (triệu)', so: true, tong: trieu(tB), f: (x: MaDm) => <>{trieu(x.tien)}{(x.f & CO_NGHI) > 0 && <span className="ml-1 text-[#D64545]" {...meo('Nghi giá sai: lệch hơn 10 lần')}>⚠</span>}</> },
      { ten: 'Khoảng giá (đ)', lop: 'min-w-[110px] text-center tabular-nums', f: khoangGia },
    ] : [{ ten: 'Số dòng', so: true, tong: so(tongDong(B)), f: (x: MaDm) => so(x.dong) }]),
    { ten: 'Công trình', so: true, f: x => (x.soCt ? so(x.soCt) : '') },
    // Lọc thiếu thông tin: cột "Thông tin thiếu" thay chỗ "Mua gần nhất" để bảng vẫn vừa 1440px
    ...(hsThieu ? [] : [{ ten: 'Mua gần nhất', so: true, f: (x: MaDm) => ngayNam(x.d1) }]),
    ...(hsThieu ? [{ ten: 'Thông tin thiếu', lop: 'max-w-[150px]', f: (x: MaDm) => <span className="flex flex-wrap gap-1">{thieuGi(x).map(t => <span key={t} className="rounded-full border border-slate-200 bg-white px-2 py-px text-xs">{t}</span>)}</span> }] : []),
  ];

  /* Sức khoẻ dữ liệu */
  const muc = (f: (x: MaDm) => unknown, ten: string, td: string) => {
    const A = R.filter(f);
    return A.length ? [{ ten: `${so(A.length)} ${ten}`, bam: () => onMo({ loai: 'ma', td, ds: A }) }] : [];
  };
  // Thêm khoá hs, giữ các lọc đang chọn; khoá cùng nhóm (kiểu dùng, mới/lâu, ảnh) thay khoá cũ (02/12/2026: trước ghi đè cả hs)
  const themHs = (k: KhoaHs) => themHsVao(dsHs(loc.hs), k);

  return (
    <>
      <TheSo nhan="Mã từng mua" so={so(N)} phu={`${coGia ? `đặt mua ${tien(tongTien(R))}` : `${so(tongDong(R))} dòng mua`} từ ${thangNgan(du.goc.slice(0, 7))}`}
        xh={nghi.length ? `trong đó ${tien(tienNghi)} ở ${so(nghi.length)} mã nghi giá sai →` : undefined} mauXh="tre"
        bam={nghi.length ? () => onMo({ loai: 'ma', td: `${so(nghi.length)} mã nghi giá sai (lệch hơn 10 lần), ${tien(tienNghi)}`, ds: nghi }) : null}
        chuThich={`Mã SAP có ít nhất 1 dòng đã nhận hàng hoặc có PO còn hiệu lực; không kể PR hủy, PO hủy / tạm ngưng chưa nhận gì. Dữ liệu mua từ ${ngayNam(du.goc)}${du.du ? `, đủ từ ${thangDay(du.du)}` : ''}.${coGia ? ' Giá trị đặt mua = đơn giá × SL đặt (dòng đóng, PO hủy / tạm ngưng: × SL đã nhận), gồm cả phần chưa về. Mã nghi gõ sai giá (giá lệch hơn 10 lần giá thường mua hoặc giá bình quân ZMM60) vẫn cộng vào tổng này nhưng không tính vào mã chủ lực và kiểu dùng; bấm thẻ để xem.' : ''} Ngoài ra ${so(yc.length)} mã mới yêu cầu, chưa có PO.`} />
      <TheSo nhan="Mã chủ lực" so={`${so(chuLuc.length)} mã`} phu={`${pt(ptChuLuc)} số mã = 80% ${tenDo}`}
        bam={chuLuc.length ? () => onMo({ loai: 'ma', td: `${so(chuLuc.length)} mã chủ lực (80% ${tenDo})`, ds: chuLuc }) : null}
        chuThich={`Các mã lớn nhất cộng dồn tới 80% ${tenDo}: nơi đàm phán giá, giữ NCC có tác dụng nhất. % tính trên ${so(coDo.length)} mã có ${coGia ? 'tiền mua, không tính mã nghi giá sai' : 'dòng mua'}. Bấm để xem danh sách.`} />
      <TheSo nhan="Mã mua theo công trình" so={`${so(kieu.tong.n.ct)} mã`} bam={() => dat({ hs: themHs('ct') })}
        phu={`${pt(ptMa(kieu.tong.n.ct), 0)} số mã · ${pt(ptDo('ct'), 0)} ${coGia ? 'tiền' : 'số dòng mua'} từ ${thangNgan(du.goc.slice(0, 7))}`}
        chuThich="Mã mà mọi lần mua đều ghi đúng 1 mã công trình — thường là vật tư khách chỉ định theo dự án (vải, da, đá…), không phải mã bỏ. Bấm để lọc bảng." />
      <TheSo nhan="Mã mới 3 tháng" so={`${so(moi3)} mã`} bam={() => dat({ hs: themHs('moi') })}
        phu={`mua lần đầu ${thangNgan(kho.t3[0])} – ${thangNgan(kho.t3[2])}`}
        chuThich="Mã lần đầu có PO trong 3 tháng đã hết gần nhất (theo ngày PR) và chưa từng xuất kho trước đó; gồm cả mã cũ lâu nay mới mua lại vì DB không có ngày tạo mã. Bấm để lọc bảng." />

      <KhungBieuDo rong="c8" tieuDe={tdKieu} nguon={`Mỗi nhóm = 100% ${tenDo} · bấm phần màu của một nhóm để lọc cả trang theo nhóm, bảng theo kiểu dùng`}
        chuThich={`Mua đều = từ ${PO_DEU} PO trở lên và không gắn đúng 1 công trình (gồm hàng dùng chung). Theo công trình = mọi lần mua ghi đúng 1 mã công trình. Mua lẻ = còn lại (1–2 PO). Bên phải mỗi dòng: số mã · % ${tenDo} của cả danh mục từ ${ngayNam(du.goc)} (tiền theo kỳ xem ở Đặt – Mua).${coGia ? ' Không tính tiền của mã nghi giá sai.' : ''} Dữ liệu mua đủ mới có từ ${du.du ? thangDay(du.du) : ngayNam(du.goc)}, nên mã mới mua gần đây dễ rơi vào "mua lẻ".`}
        chuGiai={<ChuGiai muc={DS_KIEU.map(k => [MAU_KIEU[k], KIEU[k]] as [string, string])} />}>
        {dongKieu.length ? (
          <ThanhDonGian nhan="Kiểu dùng theo nhóm SAP" dong={dongKieu} lop={lopKieu} dv="" f={v => pt(v, 0)}
            coBam={d => !!d.k} bam={(d, k) => dat({ nhom: d.k, hs: themHs(DS_KIEU[k]) })} />
        ) : TRONG}
      </KhungBieuDo>
      {/* 03/12/2026: mã chủ lực + Cần chú ý xếp chồng cạnh khối kiểu dùng (khối kiểu dùng cao, trước để trống 1 khoảng) */}
      <div className={`${LOP_RONG.c4} flex flex-col gap-4`}>
        <KhungBieuDo rong="c12" tieuDe={tdChuLuc} nguon={`Mã chủ lực chia theo kiểu dùng · % ${tenDo} của mã chủ lực · bấm phần màu để xem mã`}
          chuThich={`Mã chủ lực = các mã lớn nhất cộng dồn tới 80% ${tenDo} (trên ${so(coDo.length)} mã có ${coGia ? 'tiền mua, không tính mã nghi giá sai' : 'dòng mua'}, dữ liệu từ ${ngayNam(du.goc)}). Mã chủ lực mua đều nên có hợp đồng khung / giữ tồn an toàn; mã chủ lực theo công trình thì đàm phán theo dự án. Xếp hạng tiền từng mã theo kỳ xem ở Đặt – Mua.`}>
          {chuLuc.length ? (
            <>
              <Dai100 phan={dai} dv="%" fSo={v => pt(v, 0)} anNhan nhan={`Mã chủ lực theo kiểu dùng (% ${tenDo})`}
                bam={p => onMo({ loai: 'ma', td: `Mã chủ lực ${p.ten.toLowerCase()} (${so(p.ds.length)} mã, ${pt(p.v, 0)} ${tenDo} của mã chủ lực)`, ds: p.ds })} />
              <ul className="mt-1 space-y-0.5 text-[0.8125rem] text-slate-600">
                {dai.map(p => (
                  <li key={p.ten}>
                    <i aria-hidden className="mr-1.5 inline-block h-2.5 w-2.5 rounded-sm" style={{ background: maMau(p.mau) }} />
                    <b className="text-slate-900">{p.ten}</b>: {so(p.ds.length)} mã · {pt(p.v, 0)} {tenDo}
                  </li>
                ))}
              </ul>
            </>
          ) : TRONG}
        </KhungBieuDo>
        <CanChuY rong="c12" ds={cy} trong="Danh mục sạch theo bộ lọc" />
      </div>

      <KhungBieuDo rong="c12" tieuDe={tdMoi}
        nguon={coTl ? '% mã mua lần đầu / mã có mua trong tháng' : 'Số mã mua lần đầu trong tháng'}
        chuThich={`Lần đầu có PO trong dữ liệu (theo ngày PR) và chưa từng xuất kho trước đó; DB không có ngày tạo mã nên gồm cả mã cũ lâu nay mới mua lại. Bỏ các tháng trước ${thangDay(kho.dau)} vì dữ liệu mua chỉ đủ từ ${thangDay(du.du ?? du.goc.slice(0, 7))}. Trung bình và xu hướng (độ dốc đường thẳng khớp nhất qua các cột) chỉ tính các tháng đã hết${xhMoi ? `: trung bình ${pt(xhMoi.tb, 1)}, xu hướng ${xhMoi.doc >= 0 ? '+' : '−'}${so(Math.abs(xhMoi.doc), 1)} điểm %/tháng (${pt(xhMoi.dau, 0)} → ${pt(xhMoi.cuoi, 0)})` : ''}. Rê chuột lên cột xem số mã; bấm cột để xem danh sách.`}>
        {s.soMoi.some(v => v > 0) ? (
          <>
          <div className="relative">
          {/* 03/12/2026: phân tích xu hướng gọn ở góc trái trên vùng vẽ (chỗ trống trên các cột đầu); điện thoại thì nằm dưới */}
          {xhMoi && (
            <div className="pointer-events-none absolute left-1 top-0 z-10 hidden items-stretch gap-3 rounded-md bg-white/90 px-2.5 py-1 shadow-sm ring-1 ring-slate-200 sm:flex">
              <div>
                <div className="text-[11px] text-slate-500">Xu hướng / tháng</div>
                <div className={`text-lg font-bold leading-6 tabular-nums ${xhMoi.doc >= 0.5 ? 'text-[#2a78d6]' : xhMoi.doc <= -0.5 ? 'text-[#d03b3b]' : 'text-slate-700'}`}>
                  {Math.abs(xhMoi.doc) < 0.5 ? '→ đi ngang' : `${xhMoi.doc > 0 ? '↑ +' : '↓ −'}${so(Math.abs(xhMoi.doc), 1)} điểm`}
                </div>
              </div>
              {nuaMoi && (
                <div className="border-l border-slate-200 pl-3">
                  <div className="text-[11px] text-slate-500">{so(nuaMoi.n)} tháng trước → {so(nuaMoi.n)} tháng gần nhất</div>
                  <div className="text-lg font-bold leading-6 tabular-nums text-slate-800">{pt(nuaMoi.truoc, 0)} → {pt(nuaMoi.sau, 0)}</div>
                </div>
              )}
            </div>
          )}
          <CotDonGian nhan={kho.thang.map(t => thangNgan(t))} v={coTl ? s.tiLe : s.soMoi} f={coTl ? (v => pt(v, 0)) : (v => so(v))} mau={VIZ.mot} net={cuoiChuaHet ? [iCuoi] : []} cao={250}
            trungBinh={coTl} meoCot={i => `${thangNgan(kho.thang[i])}: ${so(s.soMoi[i])} mã mua lần đầu${s.tiLe[i] !== null && s.tiLe[i] !== undefined ? ` = ${pt(s.tiLe[i]!, 0)} số mã có mua` : ''}`}
            moTa="Số mã mua lần đầu theo tháng" bam={i => onMo({ loai: 'ma', td: `${so(s.soMoi[i])} mã mua lần đầu ${thangNgan(kho.thang[i])}`, ds: R.filter(x => x.thangMoi === kho.thang[i]) })} />
          </div>
          {/* 03/12/2026: chú giải dưới biểu đồ, mẫu nét đúng như trên hình, ghi rõ ý nghĩa */}
          {/* 03/12/2026: chú giải dưới biểu đồ; xu hướng chỉ ghi bằng số (người dùng bỏ đường xu hướng — rối) */}
          {(xhMoi || cuoiChuaHet) && (
            <div className="mt-2 flex flex-wrap items-center justify-center gap-x-6 gap-y-1 text-sm text-slate-600">
              {xhMoi && (
                <span className="inline-flex items-center gap-1.5">
                  <svg width="26" height="8" aria-hidden><line x1="0" x2="26" y1="4" y2="4" stroke={MAU_TB} strokeWidth="1.5" strokeDasharray="5 3" /></svg>
                  Trung bình các tháng đã hết: <b>{pt(xhMoi.tb, 0)}</b>
                </span>
              )}
              {cuoiChuaHet && <GiaiNetDut chu={`${thangNgan(kho.thangNay)} chưa hết tháng${xhMoi ? ', không tính' : ''}`} />}
              {xhMoi && <span className="sm:hidden">Xu hướng {Math.abs(xhMoi.doc) < 0.5 ? 'đi ngang' : `${xhMoi.doc > 0 ? 'tăng +' : 'giảm −'}${so(Math.abs(xhMoi.doc), 1)} điểm %/tháng`}</span>}
            </div>
          )}
          </>
        ) : TRONG}
      </KhungBieuDo>

      {choAnh && (loc.xem === 'luoi' || hs.includes('anh') || hs.includes('khongAnh')) ? (
        <section className={`${LOP_RONG.c12} ${THE}`} role={onTaiAnh ? 'alert' : 'status'}>
          <p className="text-sm text-slate-500">{choAnh}</p>
          {onTaiAnh && <button type="button" onClick={onTaiAnh} className={NUT_THEM}>Thử lại</button>}
        </section>
      ) : loc.xem === 'luoi' ? <LuoiAnh key={`${loc.nhom}|${lo}|${hsChu}|${q}|${loc.ma}`} kho={kho} ds={B} anh={anh} onMa={onMa} dau={nutXuat} /> : (
        <BangVatTu key={`${loc.nhom}|${lo}|${hsChu}|${q}|${loc.ma}`} cot={cot} dong={B} khoa={x => x.ma} bam={onMa} tong
          tieuDe={`${hs.length ? `${tenDsHs(hs)}: ` : ''}${so(B.length)} mã${q.trim() ? ` khớp “${q.trim()}”` : ''}, mua ${tien0(tB, tongDong(B))}`}
          nguon={`${tenPv} · xếp theo ${coGia ? 'tổng tiền mua' : 'số lần mua'} · bấm dòng mở hồ sơ mã (giá gần nhất, NCC, công trình)`}
          chuThich={`Ô tìm và nút lọc chỉ áp cho bảng này, chạy trên toàn bộ mã; dòng TỔNG tính đủ mọi mã khớp. Tên + nhóm theo ZMM60 khi có. Ngày mua theo ngày PR (DB không có ngày PO).${coGia ? ' Khoảng giá gồm mọi dòng có giá > 0 từ trước tới nay.' : ''} "Lâu không mua lại" = mua 1 lần và lần đó đã quá 6 tháng.`}
          dau={<>{nutXuat}{thieuMa.length > 0 && (
            <div className="mt-2 rounded-lg border border-l-4 border-slate-200 border-l-slate-400 px-3 py-2">
              <b className="block text-sm">Mã {thieuMa.slice(0, 5).join(', ')}{thieuMa.length > 5 ? `… (${so(thieuMa.length)} mã)` : ''} chưa từng mua trong dữ liệu</b>
              <small className="text-xs text-slate-500">{yc.length ? `${so(yc.length)} mã mới có PR, chưa có PO. ` : ''}Dữ liệu mua bắt đầu {ngayNam(du.goc)}.</small>
            </div>
          )}</>} />
      )}
      <SucKhoe ds={[
        ...(yc.length ? [{ ten: `${so(yc.length)} mã mới yêu cầu, chưa có PO`, bam: () => onMo({ loai: 'yeuCau', ds: yc }) }] : []),
        ...muc(x => x.f & CO_THIEU, `mã thiếu thuộc tính bắt buộc${bb ? '' : ' (chưa nhóm nào đủ dữ liệu)'}`,
          `Mã thiếu thuộc tính bắt buộc${bb ? ` — bắt buộc theo nhóm có từ ${MA_TOI_THIEU} mã có thuộc tính: ${bb}` : ''}`),
        ...(lau.length ? [{ ten: `${so(lau.length)} mã lâu không mua lại (> 6 tháng)`, bam: () => onMo({ loai: 'ma', td: 'Lâu không mua lại (mua 1 lần, đã quá 6 tháng)', ds: lau }) }] : []),
        ...(coGia ? [
          ...muc(x => x.f & CO_NGHI, 'mã nghi giá sai (lệch > 10 lần)', 'Nghi giá sai'),
          ...muc(x => x.f & CO.lechLon, 'mã lệch giá > 3 lần trong 12 tháng (nghi sai ĐVT / giá)', 'Lệch giá trên 3 lần trong 12 tháng'),
        ] : []),
        ...muc(x => x.f & CO.dongChuaNhan, 'mã đặt rồi đóng, chưa nhận hàng', 'Đặt rồi đóng, chưa nhận hàng'),
        ...muc(x => !x.soCt, 'mã không ghi mã công trình', 'Không ghi mã công trình'),
        ...(coGia && du.khongGia ? [{ ten: `${so(du.khongGia)} dòng mua có mã mà không có giá` }] : []),
        ...(!coZmm ? [{ ten: 'Chưa có danh mục ZMM60 đủ: chưa xét mã thiếu master' }] : []),
      ]} />
    </>
  );
};

export default DanhMucVatTu;
