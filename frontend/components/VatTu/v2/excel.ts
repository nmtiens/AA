import type { BoLocDatMua, DongPr, TrangThaiPr } from '../../../services/vatTuApi';
import type { BangExcel, CotExcel } from '../chung/xuatExcel';
import { bangExcelDong } from '../xuLyDatMua';
import { TEN_TT, quaHan, type Dong, type DongMaV2, type DongNhomV2, type TtDong } from './xuLy';

// Nội dung file Excel của view 2 (hàm thuần, test: excel.test.ts)
/** Số dòng tối đa 1 lượt của /dat-mua/dong */
export const CO_EXCEL = 30000;
const DOI_TT: Record<TtDong, TrangThaiPr[]> = {
  chuaMua: ['chuaMua'], dungHen: ['dungHen', 'motPhan'], tre: ['tre'], nhuCau: ['theoNhuCau'], dongThieu: ['dongThieu'],
  choNhuCau: ['choNhuCau'], giaCong: ['giaCong'],
};
const khac = (a: string[]) => [...new Set(a)];
const tron = (v: number | null | undefined, le = 2): number | null => (v === null || v === undefined ? null : Math.round(v * 10 ** le) / 10 ** le);

/** Bộ lọc gửi /dat-mua/dong, vừa đủ phủ mọi dòng của danh sách */
export const locXuat = (ds: Dong[]): { loc: BoLocDatMua; ma?: string } => {
  const nhom = khac(ds.map(r => r.nhom)), ma = khac(ds.map(r => r.ma));
  return {
    loc: {
      trangThai: (Object.keys(TEN_TT) as TtDong[]).filter(t => ds.some(r => r.t === t)).flatMap(t => DOI_TT[t]),
      ...(nhom.length <= 20 && nhom.every(n => /^(-|\d{1,5})$/.test(n)) ? { nhom } : {}),
    },
    ...(ma.length === 1 && ma[0] ? { ma: ma[0] } : {}),
  };
};

const tuDong = (r: Dong): DongPr => ({
  id: 0, soPr: r.pr, prLine: r.pl, ngayPr: r.ngayPr, trackingno: r.ct, tenCongTrinh: null, ma: r.ma, tenVatTu: r.ten, nhomVt: r.nhom, dvt: r.dvt,
  slYeuCau: null, slDaNhan: null, slConLai: r.sl, soPo: null, nhaCungCap: r.ncc, tinhTrangPo: null, ngayCan: r.can, han: r.han, ngayDuKien: null, ngayThucTeVe: null,
  donGia: null, thanhTien: null, trangThai: null, trangThaiSap: null, tt: r.mp ? 'motPhan' : DOI_TT[r.t][0],
  teamPrNote: null, ghiChuPo: null, nguoiYeuCau: null, maNhaMay: null, codeVatLieu: null, itemNote: null,
});
/**
 * Bảng dòng PR: cột của trang Đặt – Mua cũ + tuổi PR, số ngày trễ, giá trị còn; đúng các dòng và thứ tự đang xem (ghép theo PR + dòng).
 * thieu = số dòng máy chủ không còn trả (dữ liệu vừa đổi): vẫn ghi bằng số đang xem, trống các cột khác.
 */
export const bangDongXuat = (ds: Dong[], may: DongPr[], coGia: boolean): { bang: BangExcel; thieu: number } => {
  const kho = new Map<string, DongPr[]>();
  for (const x of may) { const k = `${x.soPr}|${x.prLine}`, a = kho.get(k); if (a) a.push(x); else kho.set(k, [x]); }
  let thieu = 0;
  const [dau, ...than] = bangExcelDong(ds.map(r => {
    const x = kho.get(`${r.pr}|${r.pl}`)?.shift();
    if (!x) thieu++;
    return x ?? tuDong(r);
  }), coGia);
  return {
    thieu,
    bang: [
      [...dau, 'Tuổi PR (ngày)', 'Số ngày trễ', ...(coGia ? ['Giá trị còn (triệu)'] : [])],
      ...than.map((h, i) => {
        const r = ds[i];
        return [...h, r.tuoi, quaHan(r) ? r.treN : null, ...(coGia ? [r.kg ? null : r.g] : [])];
      }),
    ],
  };
};

export const cotMaXuat = (coGia: boolean, coTh: boolean): CotExcel<DongMaV2>[] => [
  { ten: 'Mã VT (SAP)', f: r => r.ma || null },
  { ten: 'Tên vật tư', f: r => r.ten },
  ...(Object.keys(TEN_TT) as TtDong[]).map((t): CotExcel<DongMaV2> => ({ ten: TEN_TT[t], f: r => r.n[t] ?? 0 })),
  ...(coGia ? [{ ten: 'Giá trị chờ về (triệu)', f: (r: DongMaV2) => tron(r.cho) }] : []),
  ...(coGia && coTh ? [{ ten: 'Tiêu hao TB 3T (triệu)', f: (r: DongMaV2) => r.m[2] }] : []),
  ...(coTh ? [{ ten: 'Tồn', f: (r: DongMaV2) => r.m[3] }, { ten: 'ĐVT tồn', f: (r: DongMaV2) => r.m[4] || null }, { ten: 'Đủ dùng (tháng)', f: (r: DongMaV2) => r.m[5] }] : []),
];

export const cotNhomXuat = (coGia: boolean, coTh: boolean, ten: (n: string) => string): CotExcel<DongNhomV2>[] => [
  { ten: 'Nhóm', f: r => ten(r.n) },
  { ten: 'Số mã', f: r => r.soMa },
  { ten: TEN_TT.chuaMua, f: r => r.cm },
  { ten: 'Chưa mua > 14 ngày', f: r => r.cm14 },
  { ten: TEN_TT.dungHen, f: r => r.dh },
  { ten: TEN_TT.tre, f: r => r.tre },
  { ten: 'Trễ trung vị (ngày)', f: r => r.treM },
  { ten: 'Chờ về đã quá ngày cần', f: r => r.quaCan },
  { ten: TEN_TT.nhuCau, f: r => r.nc },
  { ten: TEN_TT.choNhuCau, f: r => r.cn },
  { ten: '% kịp ngày cần', f: r => tron(r.kip, 1) },
  ...(coGia ? [{ ten: 'Giá trị chờ về (triệu)', f: (r: DongNhomV2) => tron(r.g) }] : []),
  ...(coGia && coTh ? [{ ten: 'Tiêu hao TB 3T (triệu)', f: (r: DongNhomV2) => r.th }] : []),
  ...(coTh ? [{ ten: 'Đủ dùng (tháng)', f: (r: DongNhomV2) => r.duDung }] : []),
];
