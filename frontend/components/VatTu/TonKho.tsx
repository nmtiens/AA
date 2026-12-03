import React, { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  BangVatTu, Chip, ChuGiai, DangTai, KhungBieuDo, KhungVatTu, LocBac, LoiTai, NutTab, SucKhoe, ThanhDonGian, TheSo, Tia,
  urlVatTu, useLocVatTu, useNhomSap, useTaiVatTu, VIZ,
} from './chung';
import { gioVN, ngayNam, ngayNgan, pt, so, tien, tienDau, tiLe } from '../../utils/vatTuFormat';
import { giaiDsMa, TUOI, type DsMaNen, type DsMaTon, type MaTon, type TongQuanTon } from '../../services/vtTonKhoApi';
import {
  DAC_BIET, docLoc4, duongTuan, gopKhac, locTon, muaThem, soMaChiem, soMucChiem, tinhTrang, tonTheoCt, tonTheoKho, tongGt, tuoiChot, tuoiNhom,
  type DieuKienTon, type DongLoai, type Loc4, type SoTrang, type Truc, type TuoiNhom,
} from './TonKho/xuLyTonKho';
import { chotBatLai, coSoTruoc, doiNhom, duBaoTon } from './TonKho/duBaoTon';
import { DuongDuBao, ThanhPhanKy } from './TonKho/hinhTon';
import { cotTon, CuaSoBienDong, CuaSoDs, excelTon, GOI_Y_HO_SO, laDaMua, NutExcel, tenNhomGon, type CuaSoMo } from './TonKho/CuaSoTon';
import { xuatExcel } from './chung/xuatExcel';
import { LocNhieu } from '../shared/LocNhieu';
import { KhoiTonGc } from './giaCong/KhoiKhoGc';
import { chiGc, coGc } from './giaCong/xuLy';

// ============================================================================
// VIEW 4 — Tồn kho (thiết kế lại 30/11/2026 quanh 5 câu hỏi của người dùng). API /api/vat-tu/v4/*; lọc nhóm / bậc / CT / mã ở trình duyệt.
//   1 Thẻ số: tổng tồn · so tuần trước · so lần chốt đầu · tồn trên 1 năm
//   2 Tồn các loại: thanh 1 màu theo nhóm SAP / kho / công trình (Dùng chung, Không mã, Nhiều CT = dòng xám)
//   3 Xu hướng + dự đoán: đường tuần + dải p10–p90 thay đổi lịch sử 4 / 8 tuần (duBaoTon.ts) · nhóm tăng / giảm (thanh phân kỳ)
//   4 Tồn lâu năm: nhóm × 5 bậc tuổi nhập lần cuối (thang 1 màu) + bảng mã trên 1 năm không xuất 12 tháng (+ vẫn đang mua thêm)
// Bỏ (30/11): thác nước, thẻ hàng chết / mới về, khối "hàng chết nằm ở đâu", bảng nhóm riêng, kỳ tuần / tháng / đầu năm.
// Không có quyền giá: máy chủ chỉ trả giá trị gộp nhóm / kho × lần chốt, phần còn lại đổi sang số mã.
// ============================================================================
const TRONG = 'Chưa có dữ liệu theo bộ lọc.';
const CAU = 'Kho giữ bao nhiêu, gồm những loại nào, đang tăng hay giảm, sắp tới ra sao, bao nhiêu là tồn lâu năm?';
const soMa = (v: number) => `${so(v)} mã`;
/** triệu => "x,y" tỷ */
const ty1 = (v: number) => so(v / 1000, Math.abs(v) < 995 ? 2 : 1);
const coDau = (v: number, f: (x: number) => string) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${f(Math.abs(v))}`;
const tenKho = (k: string) => k.replace(/^KVT /, '') || '(trống)';
/** Thứ tự lớp tuổi trên thanh: cũ nhất (đậm) sát trục để so phần tồn lâu giữa các nhóm */
const LOP_TUOI = [4, 3, 2, 1, 0] as const;
const MAU_GIAM = VIZ.loai[1];

interface Mo { ton: (tieuDe: string, o: DieuKienTon) => void; ds: (m: Omit<CuaSoMo, 'loai'>) => void }

// ---------------------------------------------------------------------------
// 2. TỒN CÁC LOẠI
// ---------------------------------------------------------------------------
const KhoiLoai: React.FC<{ d: TongQuanTon; s: SoTrang; ma: DsMaTon | null; L: Loc4; tenN: Map<string, string>; mo: Mo; cho: ReactNode }> =
  ({ d, s, ma, L, tenN, mo, cho }) => {
    // Chỉ lọc 806: trục "Nhóm SAP" chỉ còn 1 thanh => bỏ tab đó, mặc định theo kho (theo loại gia công ở khối bên cạnh)
    const boNhom = chiGc(L.nh);
    const [chonTruc, datTruc] = useState<Truc>('nhom');
    const truc: Truc = boNhom && chonTruc === 'nhom' ? 'kho' : chonTruc;
    const g = d.coGia, f = (v: number) => (g ? `${ty1(v)} tỷ` : soMa(v));
    const dsLoc = ma ? locTon(ma.ton, { nh: L.nh, bc: L.bc }) : null;
    let dong: DongLoai[] | null;
    if (truc === 'nhom') dong = gopKhac(s.nhom.map(x => ({ k: x.n, v: g ? x.gt : x.ma, n: x.ma })), 12, 'nhóm');
    else if (truc === 'kho') {
      dong = !L.nh && !L.bc ? d.kho.filter(k => k[1] > 0).map(k => ({ k: k[0], v: g ? k[2] ?? 0 : k[1], n: k[1] })).sort((a, b) => b.v - a.v)
        : dsLoc && tonTheoKho(dsLoc, g);
    } else dong = dsLoc && tonTheoCt(dsLoc, g);
    const tong = (dong ?? []).reduce((a, x) => a + x.v, 0), dau = dong?.[0];
    const ten = (x: DongLoai) => (x.khac ? x.k : truc === 'nhom' ? tenNhomGon(tenN, x.k) : truc === 'kho' ? tenKho(x.k) : DAC_BIET[x.k] ?? x.k);
    const meoCt = (x: DongLoai) => (truc === 'ct' && !x.khac && !DAC_BIET[x.k] && ma?.ctTen[x.k] ? `${x.k} ${ma.ctTen[x.k]}` : ten(x));
    const motCt = (dong ?? []).filter(x => !x.xam).reduce((a, x) => a + x.v, 0), ctDau = (dong ?? []).find(x => !x.xam && !x.khac);
    const td = !dong ? 'Tồn các loại' : !dong.length || !dau ? TRONG
      : truc === 'nhom' ? `${soMucChiem(s.nhom.map(x => (g ? x.gt : x.ma)))} nhóm giữ 80% tồn — ${ten(dau)} ${f(dau.v)} đứng đầu`
        : truc === 'kho' ? `Kho ${ten(dau)} giữ nhiều nhất: ${f(dau.v)} (${pt(tiLe(dau.v, tong), 0)})`
          : `${pt(tiLe(motCt, tong), 0)} tồn ghi đúng 1 công trình${ctDau ? `; nhiều nhất ${ctDau.k} ${f(ctDau.v)}` : ''}`;
    const moDong = (x: DongLoai) => {
      const t = meoCt(x);
      if (truc === 'nhom') mo.ton(t, { nh: x.khac ?? [x.k], bc: L.bc });
      else if (truc === 'kho') mo.ton(`Kho ${t}`, { nh: L.nh, bc: L.bc, kho: x.khac ?? [x.k] });
      else mo.ton(`Tồn giữ cho ${t}`, { nh: L.nh, bc: L.bc, ctGoc: x.khac ?? [x.k] });
    };
    return (
      <KhungBieuDo tieuDe={td}
        nguon={<span className="inline-flex flex-wrap items-center gap-2">{g ? 'Tỷ đồng · % tổng' : 'Số mã · % tổng'}
          <NutTab<Truc> ds={[...(boNhom ? [] : [['nhom', 'Nhóm SAP']] as Array<[Truc, string]>), ['kho', 'Kho'], ['ct', 'Công trình']]} chon={truc} onChon={datTruc} /></span>}
        chuThich={`Chốt ${ngayNam(d.chot)}. Chia theo nhóm SAP (cột "loại vật tư" của danh mục SAP gần như chỉ có 1 loại nên không dùng). Kho gần trùng nhóm. Công trình: mã ghi đúng 1 mã CT; Dùng chung, Không ghi mã CT, Ghi nhiều mã CT là các dòng xám. Bấm thanh xem danh sách mã.`}>
        {!dong ? cho : dong.length ? (
          <ThanhDonGian L={truc === 'ct' ? 150 : 200} dv={g ? 'tỷ' : 'mã'} f={v => (g ? ty1(v) : so(v))} lop={[{ ten: g ? 'Tồn' : 'Số mã', mau: VIZ.mot }]}
            dong={dong.map(x => ({ goc: x, ten: ten(x), meo: meoCt(x), v: [x.v], mau: x.xam ? VIZ.khac : VIZ.mot, phai: `${f(x.v)} · ${pt(tiLe(x.v, tong), 0)}` }))}
            bam={x => moDong(x.goc)} />
        ) : <p>{TRONG}</p>}
      </KhungBieuDo>
    );
  };

// ---------------------------------------------------------------------------
// 3a. XU HƯỚNG + DỰ ĐOÁN
// ---------------------------------------------------------------------------
const KhoiXuHuong: React.FC<{
  d: TongQuanTon; s: SoTrang; L: Loc4; tenN: Map<string, string>; nhom: string | null; boNhom: () => void; moBd: (ngay: string, truoc: string, nhom?: string[] | null) => void;
}> = ({ d, s, L, tenN, nhom, boNhom, moBd }) => {
  const ton = nhom ? d.tonNgay[nhom] ?? d.ngay.map(() => null) : s.ton;
  const pts = duongTuan(d.ngay, ton, d.thieuChot), v = pts.map(p => (p.v === null ? null : p.v / 1000));
  const du = duBaoTon(v);
  const nghi = chotBatLai(v);
  const cuoi = coSoTruoc(v, v.length - 1), dau = v.findIndex(x => x !== null), i12 = coSoTruoc(v, cuoi - 12);
  const t1 = (x: number) => so(x, 1);
  const d8 = du.find(x => x.h === 8), d4 = du.find(x => x.h === 4), goc = cuoi >= 0 ? (v[cuoi] as number) : 0;
  const pham = nhom ? tenNhomGon(tenN, nhom) : L.nh ? `nhóm ${L.nh.join(', ')}` : 'toàn kho';
  const td = cuoi < 0 || dau < 0 ? TRONG
    : `Tồn ${coDau(goc - (v[dau] as number), t1)} tỷ từ ${ngayNgan(pts[dau].ngay)}${i12 > dau ? ` (12 tuần qua ${coDau(goc - (v[i12] as number), t1)})` : ''}`
      + `${d8 ? `; 8 tuần tới thường ở ${t1(goc + d8.p10)}–${t1(goc + d8.p90)} tỷ` : ''}`;
  const sai = du.map(x => `±${t1(x.saiGiu)} tỷ sau ${x.h} tuần`).join(', ');
  const soSanh = du.filter(x => x.saiThang !== null).map(x => `${x.h} tuần: đường thẳng 12 tuần sai TB ${t1(x.saiThang ?? 0)} tỷ, giữ nguyên ${t1(x.saiGiuCung ?? 0)} tỷ (${x.nThang} lần thử)`).join('; ');
  return (
    <KhungBieuDo tieuDe={td}
      nguon={<span className="inline-flex flex-wrap items-center gap-2">
        {`Tỷ đồng theo tuần, ${pham}${d.thieuChot.length ? `; đứt ở tuần thiếu chốt ${d.thieuChot.map(ngayNgan).join(', ')}` : ''}${sai ? `. Sai số thử lại: ${sai}` : ''}`}
        {nhom && <Chip chon onClick={boNhom}>{`Đang xem ${tenNhomGon(tenN, nhom)} ✕`}</Chip>}
      </span>}
      chuGiai={du.length ? <ChuGiai muc={[[VIZ.mot, 'Tồn đã chốt']]} them={<span className="inline-flex items-center gap-1.5"><i aria-hidden className="h-3.5 w-5 rounded-[3px]" style={{ background: VIZ.mot, opacity: 0.2 }} />Dự đoán: giữ mức hiện tại, dải dao động thường gặp</span>} /> : undefined}
      chuThich={`Dự đoán = giữ mức hiện tại (nét đứt) + dải thay đổi thật sau 4 / 8 tuần trong các lần chốt đã có, bỏ 10% thấp nhất và 10% cao nhất (p10–p90${d4 ? `; 4 tuần ${coDau(d4.p10, t1)} / ${coDau(d4.p90, t1)}` : ''}${d8 ? `, 8 tuần ${coDau(d8.p10, t1)} / ${coDau(d8.p90, t1)} tỷ` : ''}). `
        + `Thử lại trên chính chuỗi: cách giữ nguyên sai trung bình ${sai || '—'}. ${soSanh ? `Đã thử đường thẳng 12 tuần và sai hơn (${soSanh}) nên không dùng. ` : ''}`
        + `Chuỗi mới có từ ${ngayNgan(d.ngay[0])}, chưa đủ 1 năm để thấy mùa vụ; dải lấy từ chính giai đoạn này nên nghiêng theo xu hướng đã qua (${d8 && d8.p10 + d8.p90 > 0 ? 'lệch lên' : 'lệch xuống'}).Không cộng PO đang về (dữ liệu PR không khớp lượng nhập thật). `
        + `${nghi.length ? `Chấm rỗng = lần chốt nghi thiếu file (giảm mạnh rồi tuần sau quay lại gần như cũ). ` : ''}${L.bc ? 'Đường không theo bậc lọc. ' : ''}Bấm một tuần (trừ tuần đầu) xem mã mới / tăng / giảm / hết so với lần chốt trước, theo ${pham}.`}>
      {cuoi >= 0 ? (
        // 02/12/2026: bấm tuần — tuần đầu không có lần chốt trước thì không bấm; đang xem 1 nhóm thì biến động lọc đúng nhóm đó
        <DuongDuBao nhan={pts.map(p => ngayNgan(p.ngay))} v={v} duBao={du} mau={VIZ.mot} f={t1} fTruc={x => so(x, 0)} nghi={nghi} moTa="Tồn kho theo tuần và dải dự đoán"
          coBam={i => d.ngay.indexOf(pts[i].ngay) > 0}
          bam={i => { const j = d.ngay.indexOf(pts[i].ngay); if (j > 0) moBd(d.ngay[j], d.ngay[j - 1], nhom ? [nhom] : L.nh); }} />
      ) : <p>{TRONG}</p>}
    </KhungBieuDo>
  );
};

// ---------------------------------------------------------------------------
// 3b. NHÓM TĂNG / GIẢM
// ---------------------------------------------------------------------------
type KyNhom = 'dau' | '12';
const KhoiNhomDoi: React.FC<{ d: TongQuanTon; L: Loc4; tenN: Map<string, string>; chon: string | null; datChon: (n: string | null) => void }> =
  ({ d, L, tenN, chon, datChon }) => {
    const [ky, datKy] = useState<KyNhom>('dau');
    const n = d.ngay.length;
    // Mốc 12 tuần: theo lưới tuần (kể cả tuần thiếu chốt), lùi về lần chốt có thật gần nhất
    const luoi = duongTuan(d.ngay, d.ngay.map(() => 1), d.thieuChot);
    const moc12 = luoi[Math.max(0, luoi.length - 1 - 12)]?.ngay ?? d.ngay[0];
    const i12 = Math.max(0, d.ngay.filter(x => x <= moc12).length - 1), iTu = ky === 'dau' ? 0 : i12;
    const tat = n ? doiNhom(d.tonNgay, iTu, n - 1, x => !L.nh || L.nh.includes(x)) : [];
    const lon = tat.filter(x => Math.abs(x.d) >= 100).sort((a, b) => Math.abs(b.d) - Math.abs(a.d)).slice(0, 10).sort((a, b) => b.d - a.d);
    const t1 = (x: number) => `${coDau(x, y => so(y, 1))} tỷ`;
    const max = lon[0], min = lon[lon.length - 1];
    const tu = ngayNgan(d.ngay[iTu]);
    const td = !lon.length ? `Từ ${tu}: không nhóm nào đổi quá 0,1 tỷ`
      : `Từ ${tu}: ${max.d > 0 ? `${tenNhomGon(tenN, max.n)} tăng nhiều nhất ${t1(max.d / 1000)}` : ''}${max.d > 0 && min.d < 0 ? ', ' : ''}${min.d < 0 ? `${tenNhomGon(tenN, min.n)} giảm nhiều nhất ${t1(min.d / 1000)}` : ''}`;
    return (
      <KhungBieuDo tieuDe={td}
        nguon={<span className="inline-flex flex-wrap items-center gap-2">
          <NutTab<KyNhom> ds={[['dau', `Từ ${ngayNgan(d.ngay[0])}`], ['12', '12 tuần']]} chon={ky} onChon={datKy} />
          {`Tỷ đồng, ${ngayNgan(d.ngay[iTu])} → ${ngayNgan(d.ngay[n - 1])}${tat.length > lon.length ? `; ${so(tat.length - lon.length)} nhóm khác đổi ít hơn` : ''}`}
        </span>}
        chuGiai={<ChuGiai muc={[[VIZ.mot, 'Tăng'], [MAU_GIAM, 'Giảm']]} />}
        chuThich={`Chênh lệch giá trị tồn của từng nhóm SAP giữa 2 lần chốt (tồn là ảnh chụp, không cộng dồn). Hiện tối đa 10 nhóm đổi nhiều nhất (từ 0,1 tỷ). Tăng không hẳn là xấu, giảm không hẳn là tốt (có thể do ít mua). Bấm 1 nhóm để đường xu hướng đổi sang nhóm đó.${d.coGia ? '' : ' Không có quyền giá: chỉ có nhóm đủ nhiều mã.'}`}>
        {lon.length ? (
          <ThanhPhanKy dong={lon.map(x => ({ ten: tenNhomGon(tenN, x.n), n: x.n, v: x.d / 1000, phai: t1(x.d / 1000), meo: `${tenNhomGon(tenN, x.n)}: ${so(x.tu / 1000, 1)} → ${so(x.den / 1000, 1)} tỷ` }))}
            mauDuong={VIZ.mot} mauAm={MAU_GIAM} f={x => so(x, 1)} chon={chon ? tenNhomGon(tenN, chon) : null}
            bam={x => datChon(x.n === chon ? null : x.n)} moTa="Nhóm tăng / giảm tồn" />
        ) : <p className="text-sm text-slate-600">{tat.length ? 'Các nhóm gần như không đổi.' : TRONG}</p>}
      </KhungBieuDo>
    );
  };

// ---------------------------------------------------------------------------
// 4a. TỒN LÂU NĂM THEO NHÓM
// ---------------------------------------------------------------------------
const KhoiTonLau: React.FC<{ d: TongQuanTon; L: Loc4; tenN: Map<string, string>; mo: Mo; t: ReturnType<typeof tuoiNhom> }> = ({ d, L, tenN, mo, t }) => {
  const g = d.coGia, f = (v: number) => (g ? `${ty1(v)} tỷ` : soMa(v));
  const val = (x: TuoiNhom, k: number) => (g ? x.gt[k] : x.sm[k]);
  const lauV = (x: TuoiNhom) => (g ? x.lau.gt : x.lau.n), tongV = (x: TuoiNhom) => (g ? x.gt : x.sm).reduce((a, b) => a + b, 0);
  const xep = t.nhom.filter(x => tongV(x) > 0).sort((a, b) => lauV(b) - lauV(a) || tongV(b) - tongV(a));
  type DongL = TuoiNhom & { khac?: string[] };
  const top = xep.slice(0, 10), con = xep.slice(10);
  const gop = (ds: TuoiNhom[]): DongL => ({
    n: `${ds.length} nhóm khác`, khac: ds.map(x => x.n), gt: [0, 1, 2, 3, 4].map(k => ds.reduce((a, x) => a + x.gt[k], 0)), sm: [0, 1, 2, 3, 4].map(k => ds.reduce((a, x) => a + x.sm[k], 0)),
    lau: { gt: ds.reduce((a, x) => a + x.lau.gt, 0), n: ds.reduce((a, x) => a + x.lau.n, 0) }, lauB1: { gt: 0, n: 0 },
  });
  const dong: DongL[] = [...top, ...(con.length > 1 ? [gop(con)] : con)];
  const lau = g ? t.lau.gt : t.lau.n, tong = g ? t.tong.gt : t.tong.n, b1 = g ? t.lauB1.gt : t.lauB1.n;
  const td = !tong ? TRONG : `${f(lau)} (${pt(tiLe(lau, tong), 0)}) nhập lần cuối hơn 1 năm — ${f(b1)} trong đó không xuất 12 tháng`;
  const tenD = (x: DongL) => (x.khac ? x.n : tenNhomGon(tenN, x.n));
  return (
    <KhungBieuDo tieuDe={td}
      nguon={`${g ? 'Tỷ đồng' : 'Số mã'} theo nhóm SAP, chia theo ngày nhập gần nhất; xếp theo phần trên 1 năm. Trước SAP ${f(g ? t.tuoi[4].gt : t.tuoi[4].n)}.`}
      chuGiai={<ChuGiai muc={LOP_TUOI.map(k => [VIZ.bac5[k], TUOI[k]] as [string, string])} />}
      chuThich={`Tuổi = từ ngày nhập kho GẦN NHẤT tới ngày chốt ${ngayNam(d.chot)} (mã nhập lại gần đây vẫn có thể còn lô cũ). "Trước SAP" = ngày nhập ghi 30/09/2024, ngày chuyển dữ liệu sang SAP — không rõ tuổi thật, có thể lâu hơn nhiều. "Trên 1 năm" gồm cả phần nhỏ nhập trên 2 năm sau SAP. Không xuất 12 tháng = không xuất kho cho sản xuất (đã trừ hàng trả lại); dữ liệu không có xuất bán / chuyển kho / huỷ. Số bên phải: tổng tồn nhóm · % trên 1 năm. Bấm 1 đoạn xem danh sách mã.${L.bc ? ` Đang lọc bậc ${L.bc.join(', ')}.` : ''}`}>
      {dong.length ? (
        <ThanhDonGian L={200} dv={g ? 'tỷ' : 'mã'} f={v => (g ? ty1(v) : so(v))} lop={LOP_TUOI.map(k => ({ ten: TUOI[k], mau: VIZ.bac5[k] }))}
          dong={dong.map(x => ({ ...x, ten: tenD(x), meo: tenD(x), v: LOP_TUOI.map(k => val(x, k)), phai: `${f(tongV(x))} · ${pt(tiLe(lauV(x), tongV(x)), 0)}` }))}
          bam={(x, k) => mo.ton(`${x.ten} · ${TUOI[LOP_TUOI[k]]}`, { nh: x.khac ?? [x.n], bc: L.bc, tuoi: LOP_TUOI[k] })} />
      ) : <p>{TRONG}</p>}
    </KhungBieuDo>
  );
};

// ---------------------------------------------------------------------------
// 4b. BẢNG MÃ — mặc định mã trên 1 năm không xuất 12 tháng (+ vẫn đang mua thêm cho mã tồn lâu)
// ---------------------------------------------------------------------------
type CheDo = 'lau' | 'tren1' | 'tat';
const BangMaTon: React.FC<{ d: DsMaTon; L: Loc4; chot: string; prTu: string; tenN: Map<string, string>; hoSo?: (x: MaTon) => void; mo: Mo }> =
  ({ d, L, chot, prTu, tenN, hoSo, mo }) => {
    const [che, datChe] = useState<CheDo>('lau');
    const [kho, datKho] = useState<string[]>([]);
    const ds = useMemo(() => locTon(d.ton, { ...L, kho: kho.length ? kho : null, tuoiTu: che === 'tat' ? null : 3, b1: che === 'lau' }), [d, L, che, kho]);
    const dsKho = useMemo(() => d.kho.map(k => ({ value: k, label: tenKho(k) })), [d.kho]);
    const cot = useMemo(() => cotTon(ds, d, tenN, chot), [ds, d, tenN, chot]);
    const mt = useMemo(() => muaThem(locTon(d.ton, { nh: L.nh, bc: L.bc })), [d, L]);
    const g = d.coGia, n80 = g ? soMaChiem(ds) : 0;
    const loai = che === 'lau' ? 'trên 1 năm không xuất 12 tháng' : che === 'tren1' ? 'nhập lần cuối trên 1 năm' : 'đang tồn';
    const moMua = () => mo.ds({
      tieuDe: `Mã tồn lâu vẫn còn PR mở từ ${ngayNam(prTu)}`, boChoVe: true,
      lay: x => muaThem(locTon(x.ton, { nh: L.nh, bc: L.bc })).ds.sort((a, b) => (b.prMoi ?? 0) - (a.prMoi ?? 0)),
      cotThem: [{ ten: `Chờ về, PR từ ${ngayNgan(prTu)} (tr)`, f: m => m.prMoi, tien: true }, { ten: 'Dòng PR mở', f: m => m.prDong }],
    });
    return (
      <BangVatTu datLai={JSON.stringify([L, che, kho])} rong="c12"
        tieuDe={ds.length ? `${soMa(ds.length)} ${loai}${kho.length ? ` ở ${kho.length > 2 ? `${kho.length} kho` : kho.map(tenKho).join(', ')}` : ''}${g ? ` giữ ${tien(tongGt(ds))}; ${soMa(n80)} đầu chiếm 80%` : ''}` : `Không có mã ${loai} theo bộ lọc`}
        nguon={`Chốt ${ngayNam(chot)}${L.ct ? `; CT ${L.ct.join(', ')}` : ''}${L.ma ? `; mã ${L.ma.slice(0, 3).join(', ')}${L.ma.length > 3 ? '…' : ''}` : ''}. ${g ? 'Xếp theo giá trị. ' : ''}${hoSo ? GOI_Y_HO_SO : ''}`}
        dau={(
          <span className="flex flex-wrap items-center gap-1.5">
            <Chip chon={che === 'lau'} onClick={() => datChe('lau')}>Trên 1 năm, không xuất 12 tháng</Chip>
            <Chip chon={che === 'tren1'} onClick={() => datChe('tren1')}>Trên 1 năm</Chip>
            <Chip chon={che === 'tat'} onClick={() => datChe('tat')}>Mọi mã tồn</Chip>
            <span className="mx-1 text-slate-300">|</span>
            <LocNhieu kieu="gon" label="Kho" emptyLabel="Mọi kho" widthClass="max-w-[200px]" options={dsKho} selectedValues={kho} onChange={datKho} />
            {ds.length > 0 && <NutExcel onClick={() => xuatExcel(`ton-kho-vat-tu_${chot}.xlsx`, excelTon(d, tenN), ds)} />}
            {mt.n > 0 && (
              <>
                <span className="mx-1 text-slate-300">|</span>
                <Chip onClick={moMua} title="Mã nhập trên 1 năm, không xuất 12 tháng hoặc đủ dùng trên 12 tháng (không tính mã nhập trong 3 tháng) mà vẫn có PR mở">
                  {`Vẫn đang mua thêm: ${soMa(mt.n)} tồn lâu còn PR mở${g ? ` · ${tien(mt.gt)} chờ về` : ''}`}
                </Chip>
              </>
            )}
          </span>
        )}
        cot={cot} dong={ds} khoa={x => x.ma} bam={hoSo} coBam={laDaMua} />
    );
  };

// ---------------------------------------------------------------------------
// NỘI DUNG
// ---------------------------------------------------------------------------
const NoiDung: React.FC<{
  d: TongQuanTon; L: Loc4; s: SoTrang; tenN: Map<string, string>; mo: Mo; ma: DsMaTon | null; cho: ReactNode;
  moBd: (ngay: string, truoc: string, nhom?: string[] | null) => void; hoSo?: (x: MaTon) => void;
}> = ({ d, L, s, tenN, mo, ma, cho, moBd, hoSo }) => {
  const { loc, dat } = useLocVatTu();
  const [nhomDuong, datNhomDuong] = useState<string | null>(null);
  const g = d.coGia, chot = d.chot ?? '', n = d.ngay.length;
  const t = useMemo(() => tuoiNhom(d, L), [d, L]);
  const pv = [L.nh ? `nhóm ${L.nh.map(x => (x === '-' ? 'chưa gắn' : x)).join(', ')}` : 'toàn kho', L.bc ? `bậc ${L.bc.join(', ')}` : ''].filter(Boolean).join('; ');

  // 1. Thẻ số. s.ton: null = lần chốt có nhóm bị giấu giá trị (không quyền giá). Lọc bậc: đường tồn là cả kho, không so theo bậc
  const tonCuoi = s.ton[n - 1] ?? null, tonTruoc = s.ton[n - 2] ?? null;
  const coTong = g || (!L.bc && tonCuoi !== null && tonCuoi > 0), gtTong = g ? s.gt : tonCuoi ?? 0;
  const dT = !L.bc && tonCuoi !== null && tonTruoc !== null ? tonCuoi - tonTruoc : null;
  const iCo = s.ton.map((v, i) => (v === null ? -1 : i)).filter(i => i >= 0), iDau = iCo[0] ?? -1;
  const tonDau = iDau >= 0 ? s.ton[iDau] ?? null : null;
  const dD = !L.bc && tonCuoi !== null && tonDau !== null && iDau < n - 1 ? tonCuoi - tonDau : null;
  const iMax = iCo.reduce((m, i) => ((s.ton[i] ?? 0) > (s.ton[m] ?? 0) ? i : m), iCo[0] ?? 0);
  const tia = s.ton.slice(-12).filter((v): v is number => v !== null);
  const khoCo = d.kho.filter(k => k[1] > 0);
  // 02/12/2026: tính đủ như file tồn (gồm 806 Gia công, dải 4xx CCDC, mã đầu 800) — không còn phần "không tính"
  const giaiTong = `Phạm vi: ${khoCo.length} kho — ${khoCo.map(k => `${tenKho(k[0])} ${k[2] !== null ? `${ty1(k[2])} tỷ` : soMa(k[1])}`).join(', ')}. `
    + `Tính đủ mọi mã như file tồn. Chốt ${ngayNam(chot)}; lọc: ${pv}.`;
  const lau = g ? t.lau.gt : t.lau.n, tongT = g ? t.tong.gt : t.tong.n;

  // Sức khoẻ dữ liệu
  const vTong = duongTuan(d.ngay, s.ton, d.thieuChot);
  const nghi = chotBatLai(vTong.map(p => p.v));
  const sk: Array<{ ten: string; bam?: () => void }> = [], g0 = s.cy('gt0');
  const ngoac = (v: number) => (g ? ` (${tien(v)})` : '');
  for (const i of nghi) {
    const a = vTong[i - 1].v ?? 0, b = vTong[i].v ?? 0, c = vTong[i + 1].v ?? 0;
    sk.push({ ten: `Lần chốt ${ngayNam(vTong[i].ngay)} nghi thiếu file: ${g || !L.nh ? `${tienDau(b - a)} rồi tuần sau ${tienDau(c - b)}` : 'giảm rồi tuần sau quay lại'}`, bam: () => moBd(vTong[i].ngay, vTong[i - 1].ngay) });
  }
  if (t.tuoi[4].n) {
    sk.push({ ten: `${soMa(t.tuoi[4].n)} ghi ngày nhập 30/09/2024 — trước SAP, không rõ tuổi thật${ngoac(t.tuoi[4].gt)}`,
      bam: () => mo.ton('Tồn ghi ngày nhập trước SAP (30/09/2024)', { nh: L.nh, bc: L.bc, tuoi: 4 }) });
  }
  const khongMa = (x: DsMaTon) => locTon(x.ton, { nh: L.nh, bc: L.bc }).filter(m => m.ct === 'KHÔNG MÃ');
  const km = ma ? khongMa(ma) : [];
  if (km.length) sk.push({ ten: `${soMa(km.length)} không ghi mã công trình${ngoac(tongGt(km))}`, bam: () => mo.ds({ tieuDe: 'Tồn không ghi mã công trình', lay: khongMa }) });
  if (g0.n) sk.push({ ten: `${soMa(g0.n)} có số lượng nhưng giá trị 0`, bam: () => mo.ds({ tieuDe: 'Mã tồn có giá trị 0', lay: x => locTon(x.ton, { nh: L.nh, bc: L.bc }).filter(m => m.co & 64) }) });
  if (s.chuaGan[1]) sk.push({ ten: `${soMa(s.chuaGan[1])} chưa gắn nhóm SAP${ngoac(s.chuaGan[0])}`, ...(loc.nhom === '-' ? {} : { bam: () => dat({ nhom: '-' }) }) });
  if (!d.coTieuHao) sk.push({ ten: 'Chưa có dữ liệu tiêu hao: mọi mã đang tính là không xuất' });

  const moLau = () => mo.ton('Tồn nhập lần cuối trên 1 năm', { nh: L.nh, bc: L.bc, tuoiTu: 3 });
  return (
    <>
      <TheSo nhan="Tổng tồn" so={coTong ? tien(gtTong) : soMa(s.ma)} phu={`${soMa(s.ma)} · ${khoCo.length} kho`} chuThich={giaiTong}
        xh={tia.length > 1 ? <Tia ds={tia} /> : undefined} />
      <TheSo nhan="So tuần trước" so={dT !== null ? tienDau(dT) : '—'} bam={n > 1 ? () => moBd(d.ngay[n - 1], d.ngay[n - 2]) : null}
        phu={dT !== null && tonTruoc !== null ? `${ngayNgan(d.ngay[n - 2])}: ${tien(tonTruoc)}` : L.bc ? 'không so theo bậc' : 'không đủ số'}
        chuThich="Chênh tổng tồn với lần chốt tuần trước. Bấm xem mã mới / tăng / giảm / hết." />
      <TheSo nhan={`So ${iDau >= 0 ? ngayNgan(d.ngay[iDau]) : 'đầu kỳ'}`} so={dD !== null ? tienDau(dD) : '—'}
        phu={dD !== null && tonDau !== null ? `${coDau(tiLe(dD, tonDau) ?? 0, x => pt(x, 0))} · đỉnh ${tien(s.ton[iMax])} (${ngayNgan(d.ngay[iMax])})` : L.bc ? 'không so theo bậc' : 'không đủ số'}
        chuThich={`So với lần chốt đầu tiên có dữ liệu (${ngayNam(d.ngay[0])}); chưa có số năm trước để so cùng kỳ.`} />
      <TheSo nhan="Tồn trên 1 năm" so={g ? tien(lau) : soMa(lau)} bam={moLau}
        phu={`${pt(tiLe(lau, tongT), 0)} ${g ? 'giá trị' : 'số mã'} tồn${g ? ` · ${soMa(t.lau.n)}` : ''}`}
        chuThich="Nhập kho lần cuối hơn 1 năm trước, gồm cả hàng ghi ngày nhập trước SAP (30/09/2024, không rõ tuổi). Bấm xem danh sách mã." />

      <KhoiLoai d={d} s={s} ma={ma} L={L} tenN={tenN} mo={mo} cho={cho} />
      {/* 02/12/2026: lọc có nhóm 806 => tồn gia công theo loại (sấy gỗ, CNC / ván, đá…) — tải /gc/kho chỉ khi khối hiện */}
      {coGc(L.nh) && <KhoiTonGc bc={L.bc} ma={ma} />}
      <KhoiXuHuong d={d} s={s} L={L} tenN={tenN} nhom={nhomDuong} boNhom={() => datNhomDuong(null)} moBd={moBd} />
      <KhoiNhomDoi d={d} L={L} tenN={tenN} chon={nhomDuong} datChon={datNhomDuong} />
      <KhoiTonLau d={d} L={L} tenN={tenN} mo={mo} t={t} />
      {ma ? <BangMaTon d={ma} L={L} chot={chot} prTu={d.prTu} tenN={tenN} hoSo={hoSo} mo={mo} /> : <section className="col-span-12">{cho}</section>}
      <SucKhoe ds={sk} />
    </>
  );
};

const TonKho: React.FC = () => {
  const { loc, di, dat, coView } = useLocVatTu();
  const nhomSap = useNhomSap();
  const tenN = useMemo(() => new Map(nhomSap.map(x => [x.ma, x.ten])), [nhomSap]);
  const tq = useTaiVatTu<TongQuanTon>(urlVatTu('v4/tong-quan'));
  const d = tq.du;
  // Danh sách mã gọi CÙNG LÚC số gộp (02/12/2026; trước chờ số gộp xong mới gọi => thêm 1 lượt chờ 1–2 s): máy chủ gộp 2 lời gọi vào
  // 1 lần dựng bộ gốc (cache.inflight), số gộp nhỏ về trước nên trang vẫn hiện trước khi danh sách mã về
  const dsMa = useTaiVatTu<DsMaNen>(tq.loi ? null : urlVatTu('v4/ma'));
  const ma = useMemo(() => (dsMa.du ? giaiDsMa(dsMa.du) : null), [dsMa.du]);
  const L = useMemo(() => docLoc4(loc), [loc]);
  const s = useMemo(() => (d ? tinhTrang(d, L) : null), [d, L]);
  const [cs, datCs] = useState<CuaSoMo | null>(null);
  const [bd, datBd] = useState<{ ngay: string; truoc: string; nhom: string[] | null } | null>(null);
  const mo: Mo = useMemo(() => ({
    ton: (tieuDe, o) => datCs({ tieuDe, loai: 'ton', lay: x => locTon(x.ton, o) }),
    ds: m => datCs({ ...m, loai: 'ds' }),
  }), []);

  // Vào trang kèm ct / ma: tự mở danh sách 1 lần cho mỗi giá trị; bỏ lọc thì quên
  const daMo = useRef('');
  useEffect(() => {
    const k = loc.ct || loc.ma ? `${loc.ct ?? ''}|${loc.ma ?? ''}` : '';
    if (!k) daMo.current = '';
    if (!k || !ma || daMo.current === k) return;
    daMo.current = k;
    const tieuDe = L.ct ? `Tồn đang giữ cho ${L.ct.join(', ')}` : `Tồn của mã ${(L.ma ?? []).slice(0, 5).join(', ')}${(L.ma?.length ?? 0) > 5 ? '…' : ''}`;
    mo.ton(tieuDe, { nh: L.nh, bc: L.bc, ct: L.ct, ma: L.ma });
  }, [loc.ct, loc.ma, ma, L, mo]);

  // 02/12/2026: chỉ mã đã từng mua mới có hồ sơ (view 1); bỏ cửa sổ chép lại đúng dòng vừa bấm. Dòng chưa mua không bấm được (coBam = laDaMua)
  const hoSo = coView(1) ? (x: MaTon) => di(1, { ma: x.ma }, false) : undefined;
  const tuoi = d?.chot ? tuoiChot(d.chot, d.homNay) : null, nap = gioVN(d?.capNhat);
  const cho = <div className="rounded-xl border border-slate-200 bg-white">{dsMa.loi ? <LoiTai chu={dsMa.loi} onThuLai={dsMa.taiLai} /> : <DangTai chu="Đang tải danh sách mã tồn…" />}</div>;
  return (
    <KhungVatTu view={4} cau={CAU} an={['ky', 'bac']} dangTai={tq.dangTai && !d} taiNgam={tq.dangTai && !!d} loi={tq.loi} onThuLai={tq.taiLai}
      tuoi={d?.chot && tuoi ? { muc: tuoi.muc, chu: `Chốt tuần ${ngayNgan(d.chot)} (cách ${so(tuoi.ngay)} ngày)${nap ? `, nạp ${ngayNgan(nap)} ${nap.slice(11)}` : ''}` } : null}
      locRieng={<LocBac chon={loc.bac} onChon={b => dat({ bac: b })} />}
      ghiChu={<span className="text-xs text-slate-500">Tồn tính đủ mọi mã như file tồn · PR mở không tính dòng HỦY</span>}>
      {d && s && (d.chot ? (
        <NoiDung d={d} L={L} s={s} tenN={tenN} mo={mo} ma={ma} cho={cho} hoSo={hoSo} moBd={(ngay, truoc, nh) => datBd({ ngay, truoc, nhom: nh === undefined ? L.nh : nh })} />
      ) : <p className="col-span-12 py-10 text-center text-slate-500">Chưa có dữ liệu tồn kho vật tư.</p>)}
      {cs && d?.chot && <CuaSoDs mo={cs} d={ma} loi={dsMa.loi} onThuLai={dsMa.taiLai} chot={d.chot} tenN={tenN} onDong={() => datCs(null)} hoSo={hoSo} />}
      {bd && <CuaSoBienDong ngay={bd.ngay} truoc={bd.truoc} nhom={bd.nhom} tenN={tenN} onDong={() => datBd(null)} />}
    </KhungVatTu>
  );
};

export default TonKho;
