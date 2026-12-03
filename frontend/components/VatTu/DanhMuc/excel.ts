import { DUONG_DM, type AnhDanhMuc, type BangAnh, type ThuocTinhDanhMuc } from '../../../services/vtDanhMucApi';
import { NHAN_NGUON, homNayVn, nhanCoAnh, nhanNgay } from '../../BanVatTu/xuLy';
import { goiVatTu } from '../chung/apiVatTu';
import { xuatExcel, type CotExcel } from '../chung/xuatExcel';
import { CO_NGHI, anhDaiDien, nhomDay, thieuGi, type KhoDm, type KhongMa, type MaDm, type YeuCau } from './xuLy';

// File Excel của view 1 (bản cũ: bangExcel ở BanVatTu/xuLy.ts, bỏ các cột tồn). Mã là chữ, số là số, ngày dd/mm/yyyy.
/** Nội dung 1 cửa sổ danh sách */
export type MoDanhSach =
  | { loai: 'ma'; td: string; ds: MaDm[] } | { loai: 'trung'; ds: MaDm[][] } | { loai: 'khongMa'; ds: KhongMa[] } | { loai: 'yeuCau'; ds: YeuCau[] };
export interface DongTrung { x: MaDm; bo: number }
export const dongTrung = (ds: MaDm[][]): DongTrung[] => ds.flatMap((a, i) => a.map(x => ({ x, bo: i + 1 })));

const coGiaTri = (v: number): number | null => (v > 0 ? v : null);
export const cotExcelMa = (kho: KhoDm, anh: BangAnh, t: ThuocTinhDanhMuc): CotExcel<MaDm>[] => {
  const suy = (x: MaDm): string => {
    const m = Number(t.tt[x.ma]?.[t.ten.length] ?? 0);
    return t.ten.filter((_, i) => m & (1 << i)).join(', ');
  };
  return [
    { ten: 'Mã vật tư', f: x => x.ma }, { ten: 'Tên vật tư', f: x => x.ten }, { ten: 'Nhóm', f: x => nhomDay(kho.du, x.nhom) },
    ...t.ten.map((ten, i): CotExcel<MaDm> => ({ ten, f: x => t.tt[x.ma]?.[i] })),
    { ten: 'Nguồn thuộc tính', f: x => (suy(x) ? `${suy(x)}: ${NHAN_NGUON.ten.chu}` : null) },
    { ten: 'ĐVT', f: x => x.dvt || null }, { ten: 'Số lần mua', f: x => x.po }, { ten: 'SL mua', f: x => x.sl },
    ...(kho.du.coGia ? [
      { ten: 'Tổng tiền (triệu)', f: (x: MaDm) => x.tien }, { ten: 'Giá gần nhất (đ)', f: (x: MaDm) => coGiaTri(x.gN) },
      { ten: 'Giá thấp nhất (đ)', f: (x: MaDm) => coGiaTri(x.gl) }, { ten: 'Giá cao nhất (đ)', f: (x: MaDm) => coGiaTri(x.gh) },
      { ten: 'Nghi giá sai', f: (x: MaDm) => (x.f & CO_NGHI ? 'Có' : null) },
      { ten: 'Số NCC', f: (x: MaDm) => x.soNcc }, { ten: 'NCC gần nhất', f: (x: MaDm) => x.ncc || null },
    ] : [{ ten: 'Số dòng', f: (x: MaDm) => x.dong }]),
    { ten: 'Số công trình', f: x => x.soCt || null }, { ten: 'Mua gần nhất', f: x => nhanNgay(x.d1) },
    { ten: 'Thông tin thiếu', f: x => thieuGi(x).join(', ') || null },
    { ten: 'Có ảnh', f: x => (anh[x.ma] ? nhanCoAnh({ anhLink: [], anh: [anhDaiDien(anh[x.ma])] }) : null) },
  ];
};
export const cotExcelTrung = (cot: CotExcel<MaDm>[]): CotExcel<DongTrung>[] =>
  [{ ten: 'Bộ', f: d => d.bo }, ...cot.map(c => ({ ten: c.ten, f: (d: DongTrung) => c.f(d.x) }))];
export const cotExcelKhongMa = (kho: KhoDm): CotExcel<KhongMa>[] => [
  { ten: 'Tên vật tư', f: x => x.ten }, { ten: 'Nhóm', f: x => nhomDay(kho.du, x.nhom) }, { ten: 'ĐVT', f: x => x.dvt || null },
  { ten: 'Số lần mua', f: x => x.po }, { ten: 'Dòng mua', f: x => x.dong },
  ...(kho.du.coGia ? [{ ten: 'Tổng tiền (triệu)', f: (x: KhongMa) => x.tien }] : []), { ten: 'Mua gần nhất', f: x => nhanNgay(x.cuoi) },
];
export const cotExcelYeuCau = (kho: KhoDm): CotExcel<YeuCau>[] => [
  { ten: 'Mã vật tư', f: x => x.ma }, { ten: 'Tên vật tư', f: x => x.ten }, { ten: 'Nhóm', f: x => nhomDay(kho.du, x.nhom) },
  { ten: 'Dòng PR', f: x => x.dong }, { ten: 'PR gần nhất', f: x => nhanNgay(x.gan) },
];

const SHEET = 'Danh mục vật tư';
const tenFile = (phan: string): string => `danh-muc-vat-tu${phan}_${homNayVn()}.xlsx`;
/** Cột danh sách mã; ảnh + thuộc tính tải khi bấm xuất (không tải được thì báo lỗi, không xuất thiếu) */
const taiCotMa = async (kho: KhoDm): Promise<CotExcel<MaDm>[]> => {
  const [a, t] = await Promise.all([goiVatTu<AnhDanhMuc>(DUONG_DM.anh), goiVatTu<ThuocTinhDanhMuc>(DUONG_DM.thuocTinh)]);
  return cotExcelMa(kho, a.anh, t);
};
export const xuatMa = async (kho: KhoDm, ds: MaDm[], phan = ''): Promise<void> => xuatExcel(tenFile(phan), await taiCotMa(kho), ds, SHEET);
export const xuatDanhSach = async (kho: KhoDm, mo: MoDanhSach): Promise<void> => {
  if (mo.loai === 'ma') return xuatMa(kho, mo.ds, '_danh-sach');
  if (mo.loai === 'trung') return xuatExcel(tenFile('_trung-ten'), cotExcelTrung(await taiCotMa(kho)), dongTrung(mo.ds), SHEET);
  if (mo.loai === 'khongMa') return xuatExcel(tenFile('_chua-co-ma'), cotExcelKhongMa(kho), mo.ds, SHEET);
  return xuatExcel(tenFile('_moi-yeu-cau'), cotExcelYeuCau(kho), mo.ds, SHEET);
};
