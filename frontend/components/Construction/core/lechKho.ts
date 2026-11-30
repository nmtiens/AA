// Cửa sổ Nhập · Xuất · Tồn: tách chênh (nhập − xuất − tồn) theo HEX (người dùng 25/11/2026, CT26-041: 3 HEX tồn 29 SET
// nằm ở mã SAP 980… giá 0 trong khi bảng nhập đã ghi tiền 80% => thẻ Tồn thấp hơn hàng thật). Không bù số, chỉ chỉ ra chỗ lệch.

export interface DongKho { hex: string | null; hang_muc: string | null; so_luong: number | null; dvt: string | null; gia_tri: number | null; ghi_chu?: string | null }
export interface LechHex {
  hex: string; hangMuc: string;
  nhap: number; xuat: number; ton: number; chenh: number; // triệu đồng
  slNhap: number; dvtNhap: string; slXuat: number; slTon: number; dvtTon: string;
  /** Có số lượng tồn nhưng giá trị 0, trong khi bảng nhập đã ghi tiền */
  tonKhongGia: boolean;
  /** Số dòng phiếu nhập / xuất có số lượng mà thành tiền 0 */
  nhapKhongGia: number; xuatKhongGia: number;
  lyDo: string;
  /** Ghi chú của các phiếu nhập kho (không lặp, theo thứ tự dòng: mới trước) */
  ghiChu: string[];
}

/** Nhỏ hơn 0,5 triệu coi như sai số làm tròn */
const NGUONG = 0.5;

/** Lý do do dữ liệu thiếu giá / chưa trừ, không phải mất hay thừa hàng (người dùng 28/11/2026) */
export const LY_DO_DU_LIEU = ['Tồn có hàng nhưng giá trị 0', 'Phiếu nhập chưa có thành tiền', 'Phiếu xuất chưa có thành tiền', 'Tồn chưa trừ phiếu xuất'];
const lyDoCua = (d: Omit<LechHex, 'lyDo'>): string => {
  if (d.tonKhongGia) return 'Tồn có hàng nhưng giá trị 0';
  if (d.chenh < 0) {
    if (d.nhapKhongGia > 0) return 'Phiếu nhập chưa có thành tiền';
    // Tồn còn đúng bằng số lượng nhập dù đã có phiếu xuất (CT26-041 HEX 260814224: tồn 198,875 M2 = nhập, đã xuất 30 M2)
    if (d.xuat >= NGUONG && d.slTon > 0 && Math.abs(d.slTon - d.slNhap) < 0.001) return 'Tồn chưa trừ phiếu xuất';
    return d.nhap >= NGUONG ? 'Xuất + tồn nhiều hơn nhập' : 'Không có phiếu nhập';
  }
  if (d.xuatKhongGia > 0) return 'Phiếu xuất chưa có thành tiền';
  return d.slTon === 0 ? 'Không còn tồn, xuất ít hơn nhập' : 'Nhập nhiều hơn xuất + tồn';
};

/** Các HEX lệch, lệch lớn lên trước; dòng không HEX bỏ qua */
export const tinhLechKho = (nhap: DongKho[], xuat: DongKho[], ton: DongKho[]): LechHex[] => {
  const m = new Map<string, Omit<LechHex, 'lyDo' | 'chenh' | 'tonKhongGia'>>();
  const khongGia = (r: DongKho) => (r.so_luong || 0) > 0 && Math.abs(r.gia_tri || 0) < 0.001;
  const o = (r: DongKho) => {
    const k = r.hex as string;
    let d = m.get(k);
    if (!d) m.set(k, d = { hex: k, hangMuc: '', nhap: 0, xuat: 0, ton: 0, slNhap: 0, dvtNhap: '', slXuat: 0, slTon: 0, dvtTon: '', ghiChu: [], nhapKhongGia: 0, xuatKhongGia: 0 });
    if (!d.hangMuc && r.hang_muc) d.hangMuc = r.hang_muc;
    return d;
  };
  const themDvt = (cu: string, dvt: string | null) => {
    const v = (dvt ?? '').trim().toUpperCase();
    return !v || cu.split(', ').includes(v) ? cu : cu ? `${cu}, ${v}` : v;
  };
  for (const r of nhap) if (r.hex) { const d = o(r); d.nhap += r.gia_tri || 0; if (khongGia(r)) d.nhapKhongGia += 1; d.slNhap += r.so_luong || 0; d.dvtNhap = themDvt(d.dvtNhap, r.dvt); const g = (r.ghi_chu ?? '').replace(/\s+/g, ' ').trim(); if (g && !d.ghiChu.includes(g)) d.ghiChu.push(g); }
  for (const r of xuat) if (r.hex) { const d = o(r); d.xuat += r.gia_tri || 0; if (khongGia(r)) d.xuatKhongGia += 1; d.slXuat += r.so_luong || 0; }
  for (const r of ton) if (r.hex) {
    const d = o(r);
    d.ton += r.gia_tri || 0;
    d.slTon += r.so_luong || 0;
    d.dvtTon = themDvt(d.dvtTon, r.dvt);
  }
  return [...m.values()].map(d => {
    const chenh = d.nhap - d.xuat - d.ton;
    const x = { ...d, chenh, tonKhongGia: d.slTon > 0 && Math.abs(d.ton) < 0.001 && chenh >= NGUONG };
    return { ...x, lyDo: lyDoCua(x) };
  }).filter(d => Math.abs(d.chenh) >= NGUONG).sort((a, b) => Math.abs(b.chenh) - Math.abs(a.chenh));
};

export interface NhomLyDo { lyDo: string; so: number; chenh: number }
/** Gom các HEX lệch theo lý do, nhóm lệch lớn lên trước */
export const gomLyDo = (ds: LechHex[]): NhomLyDo[] => {
  const m = new Map<string, NhomLyDo>();
  for (const d of ds) {
    const g = m.get(d.lyDo) ?? { lyDo: d.lyDo, so: 0, chenh: 0 };
    g.so += 1; g.chenh += d.chenh;
    m.set(d.lyDo, g);
  }
  return [...m.values()].sort((a, b) => Math.abs(b.chenh) - Math.abs(a.chenh));
};
