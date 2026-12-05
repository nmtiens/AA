import React, { useEffect, useMemo, useRef, useState } from 'react';
import { dangMayTinhBang } from '../../../../services/mayTinhBang';
import { Link } from 'react-router-dom';
import { Eye, Download, ShoppingCart, FileText, ClipboardList, Package, PackageOpen, Boxes } from 'lucide-react';
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceLine, ReferenceArea, Cell, CartesianGrid, LabelList } from 'recharts';
import { fetchOverviewSummary, fetchKhsxNhapKhoSummary, type OverviewSummary, type YearPlanActualData } from '../../../../services/dataService';
import { formatTrieuAsTy, formatTy } from '../../../../utils/money';
import { parseVNDate, toISODateLocal } from '../../utils/dateHelpers';
import { tuanTrongThang } from '../../../../utils/dateUtils';
import { DashboardFilter } from '../shared/DashboardFilter';
import { khThTheoLoc, khThThang, mauTyLe, mocQuy, trangThaiSo } from '../../core/dauTrang';
import { docNho, goiNho } from '../../../../services/nhoApi';
import { urlKhNgay, urlNkNgay, urlOverviewSummary, urlPlanActual } from '../../../../services/urlTongQuan';
import { useMocBang } from '../../../../hooks/useMocBang';
import { NHAN_KHU_VUC_SX } from '../../../../utils/nhanHienThi';

// ============================================================================
// Đầu trang Tổng quan theo ảnh mẫu 2 (docs/designs/figma-thiet-ke-lai/2): chọn kỳ Hôm nay / 7 ngày / Tháng này;
// 4 thẻ (Đơn hàng mới, Đã tính phiếu, Nhập kho, Vướng mắc) có so với kỳ trước; biểu đồ nhập kho theo ngày
// với mức cần mỗi ngày để đạt KH năm; "Cần chú ý hôm nay". Chọn kỳ cũng đặt "Ngày báo cáo" chung của trang
// (dải Dòng chảy + cửa sổ chi tiết xem cùng kỳ).
// ============================================================================

export type KyXem = 'ngay' | 'tuan' | 'thang' | 'tuy';
export type KhoaChiTiet = 'order' | 'tkbv' | 'pthsp' | 'inventory' | 'export' | 'stock';

interface Props {
  unifiedDateOptions: string[];
  setOverviewDateFilters: (v: string[]) => void;
  /** Bộ lọc đang áp cho thẻ, tiến độ, biểu đồ: công trình đã gồm Khách hàng + Khu vực dự án */
  congTrinh: string[];
  xuong: string[];
  /** Bộ lọc đang chọn mà thẻ không theo được */
  khongTheoLoc: string[];
  vm: { open: number; overdue: number };
  chuaTheSX: number; // triệu
  vuongSL: number;
  chuaTrienKhai: number;
  /** Giá trị (triệu đồng) đơn hàng đang ở P001 — thanh "P001. Chưa triển khai" của phễu; null = phễu đang đếm hạng mục */
  giaTriP001?: number | null;
  diemNghen?: { name: string; count: number };
  onMoChiTiet: (k: KhoaChiTiet) => void;
  onMoTab: (t: 'sx' | 'nghen' | 'kh') => void;
  onThucHienNam?: (nam: number) => void;
  /** Bấm "Kế hoạch": biểu đồ nhập kho theo năm kèm cột kế hoạch năm */
  onKeHoachNam?: (nam: number) => void;
  /** Số lượng / Giá trị (dùng chung với cửa sổ chi tiết) */
  metric: 'COUNT' | 'SUM';
  setMetric: (m: 'COUNT' | 'SUM') => void;
  onXuatExcel: () => void;
  /** Tồn kho (ảnh chụp gần ngày xem nhất) theo metric đang chọn + cuối tháng trước */
  tonKho: number;
  tonNgay: Date | null;
  tonCuoiThangTruoc: { count: number; value: number; date?: unknown };
}

const ngayNgan = (d: Date) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`;
const themNgay = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);

// Mẫu thẻ theo trang Tổng quan cũ: nền nhạt riêng từng bước, số trong kỳ to, lũy kế tháng này / tháng trước
const MAU_THE = {
  order: { Icon: ShoppingCart, nen: 'border-rose-100 bg-rose-50/70', o: 'bg-rose-100 text-rose-600', chu: 'text-rose-700', nhat: 'text-rose-500' },
  tkbv: { Icon: FileText, nen: 'border-sky-100 bg-sky-50/70', o: 'bg-sky-100 text-sky-600', chu: 'text-sky-700', nhat: 'text-sky-500' },
  pthsp: { Icon: ClipboardList, nen: 'border-violet-100 bg-violet-50/70', o: 'bg-violet-100 text-violet-600', chu: 'text-violet-700', nhat: 'text-violet-500' },
  inventory: { Icon: Package, nen: 'border-emerald-100 bg-emerald-50/70', o: 'bg-emerald-100 text-emerald-600', chu: 'text-emerald-700', nhat: 'text-emerald-600' },
  export: { Icon: PackageOpen, nen: 'border-amber-100 bg-amber-50/70', o: 'bg-amber-100 text-amber-600', chu: 'text-amber-700', nhat: 'text-amber-600' },
  stock: { Icon: Boxes, nen: 'border-slate-200 bg-white', o: 'bg-slate-100 text-slate-600', chu: 'text-slate-900', nhat: 'text-slate-500' },
} as const;

const DON_VI = 'hạng mục';
type KhoaLuong = 'order' | 'tkbv' | 'pthsp' | 'inventory' | 'export';
const LUONG: Array<{ k: KhoaLuong; ten: string; ma: string; hint: string }> = [
  { k: 'order', ten: 'Đơn hàng mới', ma: 'P001', hint: 'Đơn hàng có ngày nhận từ PM trong kỳ (không tính đơn HỦY)' },
  { k: 'tkbv', ten: 'Triển khai BV', ma: 'P002', hint: 'Bản vẽ đã triển khai (TKBV) trong kỳ' },
  { k: 'pthsp', ten: 'Tính phiếu', ma: 'P012', hint: 'Phiếu đã tính (PTHSP) trong kỳ' },
  { k: 'inventory', ten: 'Nhập kho', ma: 'P022', hint: 'Hạng mục nhập kho trong kỳ' },
  { k: 'export', ten: 'Xuất kho', ma: 'P025', hint: 'Hạng mục xuất kho trong kỳ' },
];

// Xưởng làm cả Chủ nhật (nhập kho có số mọi ngày, kể cả CN) => ngày làm việc = mọi ngày. Trước tính T2–T7 nên mức
// cần mỗi ngày cao hơn thực (vd KH T9 xưởng 4A 47,52 tỷ / 26 ngày = 1,83 trong khi nhập kho có 30 ngày)
const LAM_CHU_NHAT = true;
const laNgayLam = (d: Date) => LAM_CHU_NHAT || d.getDay() !== 0;
const NGAY_TUAN = LAM_CHU_NHAT ? 7 : 6;
/** Số ngày làm việc trong tháng của `d`: [đã qua tới hết `d`, cả tháng] */
const ngayLamThang = (d: Date) => {
  let qua = 0, tong = 0;
  const cuoi = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  for (let i = 1; i <= cuoi; i++) {
    if (!laNgayLam(new Date(d.getFullYear(), d.getMonth(), i))) continue;
    tong++; if (i <= d.getDate()) qua++;
  }
  return [qua, tong] as const;
};
/** Số ngày làm việc từ ngày sau `tu` tới hết năm */
const ngayLamConLai = (tu: Date) => {
  let n = 0;
  for (let d = themNgay(tu, 1); d.getFullYear() === tu.getFullYear(); d = themNgay(d, 1)) if (laNgayLam(d)) n++;
  return n;
};

// Ngăn bằng "|": tên công trình có thể chứa dấu phẩy
const thamSoCt = (ct: string[]) => `${ct.join('|')}|`;
/** Nhập kho theo ngày (tỷ) của các xưởng / công trình; rỗng = không lọc */
type DongNk = { period: string; total?: number | string; total_value?: number | string };
const mapNk = (rows: DongNk[]) =>
  new Map((Array.isArray(rows) ? rows : []).map(r => [String(r.period).slice(0, 10), (Number(r.total ?? r.total_value) || 0) / 1000]));
// Qua bản lưu (goiNho): URL dựng bằng urlNkNgay để trùng khít khoá bản lưu / request gửi trước.
// Trả null khi lỗi mạng / máy chủ báo lỗi — nơi gọi tự quyết giữ số đang hiện hay không.
const layNkNgay = (tu: Date, den: Date, xuong: string[], ct: string[], signal?: AbortSignal, khongLuu?: boolean) =>
  goiNho<DongNk[]>(urlNkNgay(tu, den, xuong, ct), { signal, khongLuu }).then(rows => (rows === null ? null : mapNk(rows)));
type CotNk = { ngay: string; ten: string; v: number; cuoi: boolean };
/** Các cột của biểu đồ nhập kho theo ngày trong khoảng [tu, den] (hàm thuần: dùng cho cả số lưu lẫn số mới về) */
const dungNk = (theoNgay: Map<string, number>, tu: Date, den: Date): CotNk[] => {
  const ds: CotNk[] = [];
  for (let d = tu; d <= den; d = themNgay(d, 1)) {
    if (d.getDay() === 0 && !theoNgay.get(toISODateLocal(d))) continue; // bỏ Chủ nhật không có số
    const k = toISODateLocal(d);
    ds.push({ ngay: k, ten: `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`, v: theoNgay.get(k) ?? 0, cuoi: k === toISODateLocal(den) });
  }
  return ds;
};
const mapKhNgay = (rows: Array<{ ngay: string; kh: number }>) =>
  new Map((Array.isArray(rows) ? rows : []).map(r => [r.ngay, Number(r.kh) || 0]));

// Ngày mới nhất từng nguồn (máy chủ trả kèm summary)
type SoKy = OverviewSummary & { maxDates?: Partial<Record<KhoaLuong, string | null>> };

interface KhoangKy { tu: Date; den: Date; truocTu: Date; truocDen: Date; ten: string; tenTruoc: string; dates?: string[] }

export const TongQuanDauTrang: React.FC<Props> = p => {
  const [ky, setKy] = useState<KyXem>('ngay');
  // Ngày tự chọn (ô "Chọn ngày"): nhãn ngày như trong unifiedDateOptions
  const [tuyChon, setTuyChon] = useState<string[]>([]);
  // Bấm 1 ô tuần (chế độ Tháng của thanh tiến độ) => biểu đồ ngày vẽ đúng 7 ngày tuần đó, vạch "Cần" = KH tuần / ngày làm việc
  const [tuanChon, setTuanChon] = useState<{ tuan: number; tu: Date; den: Date; kh: number; th: number; muc?: number; ngayTrong?: number; thTrong?: number } | null>(null);

  // Mốc của các kỳ = HÔM QUA (ngày làm việc đã xong; hôm nay số còn đang nạp)
  const ngayMoi = useMemo(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), d.getDate() - 1); }, []);
  // Ngày có số liệu (ô "Chọn ngày" ghi "(chưa có số)" cho ngày khác)
  const coSo = useMemo(() => new Set(p.unifiedDateOptions.map(o => { const x = parseVNDate(o); return x ? toISODateLocal(x) : ''; })), [p.unifiedDateOptions]);

  const khoang = useMemo<KhoangKy | null>(() => {
    if (ky === 'tuy') {
      const ds = tuyChon.map(o => parseVNDate(o)).filter((x): x is Date => !!x).sort((x, y) => x.getTime() - y.getTime());
      if (!ds.length) return null;
      const tu = ds[0], den = ds[ds.length - 1];
      const soNgay = Math.round((den.getTime() - tu.getTime()) / 86400000) + 1;
      const truocDen = themNgay(tu, -1), truocTu = themNgay(tu, -soNgay);
      return {
        tu, den, truocTu, truocDen, dates: ds.map(toISODateLocal),
        ten: ds.length === 1 ? `ngày ${ngayNgan(tu)}` : `${ds.length} ngày`,
        tenTruoc: soNgay === 1 ? `ngày ${ngayNgan(truocTu)}` : `${soNgay} ngày liền trước`,
      };
    }
    if (!ngayMoi) return null;
    const d = ngayMoi;
    if (ky === 'ngay') {
      const truoc = themNgay(d, -1);
      return { tu: d, den: d, truocTu: truoc, truocDen: truoc, ten: 'hôm qua', tenTruoc: `ngày ${ngayNgan(truoc)}` };
    }
    if (ky === 'tuan') return { tu: themNgay(d, -6), den: d, truocTu: themNgay(d, -13), truocDen: themNgay(d, -7), ten: '7 ngày', tenTruoc: '7 ngày trước' };
    const dauThang = new Date(d.getFullYear(), d.getMonth(), 1);
    const dauTruoc = new Date(d.getFullYear(), d.getMonth() - 1, 1);
    const cuoiTruoc = new Date(d.getFullYear(), d.getMonth(), 0);
    const denTruoc = new Date(dauTruoc.getFullYear(), dauTruoc.getMonth(), Math.min(d.getDate(), cuoiTruoc.getDate()));
    return { tu: dauThang, den: d, truocTu: dauTruoc, truocDen: denTruoc, ten: `tháng ${d.getMonth() + 1}`, tenTruoc: `cùng kỳ T${dauTruoc.getMonth() + 1}` };
  }, [ky, ngayMoi, tuyChon]);

  // Kỳ chọn => "Ngày báo cáo" chung của trang
  const { setOverviewDateFilters, unifiedDateOptions } = p;
  // Danh sách ngày lấy lại mà các ngày của kỳ không đổi thì không đặt lại: giữ ngày người dùng đang chọn ở cửa sổ
  const daDat = useRef<{ khoang: KhoangKy; chon: string } | null>(null);
  useEffect(() => {
    if (!khoang) return;
    const dat = (chon: string[]) => {
      const khoa = chon.join('|');
      if (!chon.length || (daDat.current?.khoang === khoang && daDat.current.chon === khoa)) return;
      daDat.current = { khoang, chon: khoa };
      setOverviewDateFilters(chon);
    };
    if (khoang.dates) {
      // Chỉ đưa vào "Ngày báo cáo" các ngày có số liệu, đúng chuỗi ngày của danh sách gốc
      const can = new Set(khoang.dates);
      const chon = unifiedDateOptions.filter(o => { const x = parseVNDate(o); return !!x && can.has(toISODateLocal(x)); });
      dat(chon);
      return;
    }
    const a = toISODateLocal(khoang.tu), b = toISODateLocal(khoang.den);
    const chon = unifiedDateOptions.filter(o => { const x = parseVNDate(o); if (!x) return false; const s = toISODateLocal(x); return s >= a && s <= b; });
    dat(chon);
  }, [khoang, unifiedDateOptions, setOverviewDateFilters]);

  // Số của kỳ này + kỳ trước (cùng bộ lọc công trình / xưởng với dải Dòng chảy)
  // Tăng khi bảng nguồn đổi (sau ETL): các effect tải số bên dưới gọi lại, số đang hiện giữ tới khi số mới về
  const moc = useMocBang(['order', 'tkbv', 'pthsp', 'inventory', 'export', 'production']);
  const mocNk = useMocBang(['inventory', 'production']);
  const mocKhTh = useMocBang(['yearlyPlan', 'inventory', 'production', 'khsx']);
  const mocTuanKh = useMocBang(['khsx', 'inventory', 'production']);
  const mocKhNgay = useMocBang(['khsx', 'production']);
  // uNay / uTruoc = URL của số đang hiện ở từng ô — để khi gọi lỗi chỉ giữ số của ĐÚNG kỳ + bộ lọc đang xem
  type SoHien = { nay: SoKy | null; truoc: SoKy | null; uNay: string | null; uTruoc: string | null };
  const urlSo = (k: KhoangKy) => {
    const loc = { congTrinh: p.congTrinh, xuong: p.xuong };
    const iso = toISODateLocal;
    // Cùng hàm dựng URL với fetchOverviewSummary => trùng khoá bản lưu
    return [urlOverviewSummary(iso(k.tu), iso(k.den), k.dates, loc), urlOverviewSummary(iso(k.truocTu), iso(k.truocDen), undefined, loc)] as const;
  };
  // Mở lại trang trong ngày: số lần trước hiện ngay (đọc đồng bộ từ bản lưu), request thật vẫn gửi ở effect dưới
  const [so, setSo] = useState<SoHien>(() => {
    if (!khoang) return { nay: null, truoc: null, uNay: null, uTruoc: null };
    const [uNay, uTruoc] = urlSo(khoang);
    const nay = docNho<SoKy>(uNay) ?? null, truoc = docNho<SoKy>(uTruoc) ?? null;
    return { nay, truoc, uNay: nay ? uNay : null, uTruoc: truoc ? uTruoc : null };
  });
  const locKey = `${p.congTrinh.join('|')}#${p.xuong.join('|')}`;
  useEffect(() => {
    if (!khoang) return;
    const ac = new AbortController();
    const opts = { signal: ac.signal, congTrinh: p.congTrinh, xuong: p.xuong };
    const iso = toISODateLocal;
    const [uNay, uTruoc] = urlSo(khoang);
    // Đổi kỳ / bộ lọc: có số lưu của kỳ mới thì hiện ngay (điểm đồng bộ duy nhất ngoài giá trị khởi tạo);
    // chỉ khi có ĐỦ cả kỳ này lẫn kỳ trước — có 1 trong 2 mà ghép với số đang hiện của kỳ khác thì % so sánh sai;
    // thiếu thì giữ nguyên cả cặp đang hiện tới khi số mới về, như trước
    const lNay = docNho<SoKy>(uNay) ?? null, lTruoc = docNho<SoKy>(uTruoc) ?? null;
    if (lNay && lTruoc) setSo(cu => {
      const moi: SoHien = { nay: lNay ?? cu.nay, truoc: lTruoc ?? cu.truoc, uNay: lNay ? uNay : cu.uNay, uTruoc: lTruoc ? uTruoc : cu.uTruoc };
      return moi.nay === cu.nay && moi.truoc === cu.truoc && moi.uNay === cu.uNay && moi.uTruoc === cu.uTruoc ? cu : moi;
    });
    Promise.all([
      fetchOverviewSummary(iso(khoang.tu), iso(khoang.den), khoang.dates, opts),
      fetchOverviewSummary(iso(khoang.truocTu), iso(khoang.truocDen), undefined, opts),
    ]).then(([nay, truoc]) => {
      if (ac.signal.aborted) return;
      setSo(cu => {
        // Gọi lỗi (null): giữ số đang hiện nếu nó là số của đúng URL này; số của kỳ / bộ lọc khác thì bỏ như trước
        const n2 = nay ?? (cu.uNay === uNay ? cu.nay : null);
        const t2 = truoc ?? (cu.uTruoc === uTruoc ? cu.truoc : null);
        const a = n2 ? uNay : null, b = t2 ? uTruoc : null;
        // Số giống lần trước thì goiNho trả đúng object cũ => không vẽ lại
        return n2 === cu.nay && t2 === cu.truoc && a === cu.uNay && b === cu.uTruoc ? cu : { nay: n2, truoc: t2, uNay: a, uTruoc: b };
      });
    });
    return () => ac.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [khoang, locKey, moc]);

  // Tiến độ theo Năm (doanh số năm + mốc quý) hoặc Tháng (KH tháng trong khsx_nam vs nhập kho tháng + mốc nhịp tới hôm qua)
  const [tienDo, setTienDo] = useState<'nam' | 'thang'>('nam');
  // Biểu đồ nhập kho theo ngày là biểu đồ chính: khung "Cần chú ý" và so sánh KH vs TH theo xưởng / công trình ẩn,
  // người dùng bấm mới mở
  const [moChuY, setMoChuY] = useState(false);
  // Lọc biểu đồ nhập kho theo ngày: xưởng / công trình (rỗng = tất cả). 'KHÁC' = xưởng trống / lạ (= tổng − các xưởng)
  const [locXuong, setLocXuong] = useState<string[]>([]);
  const [locCt, setLocCt] = useState<string[]>([]);
  // Danh sách để chọn — LỌC CHÉO: công trình có nhập kho ở các xưởng đã chọn; xưởng có nhập kho của các công trình đã
  // chọn (trong khoảng ngày đang xem, xếp theo giá trị)
  const [dsCt, setDsCt] = useState<string[]>([]);
  const [dsXuong, setDsXuong] = useState<string[]>([]);
  // Tháng đang xem ở chế độ Tháng (1–12, cùng năm với hôm qua); mặc định tháng của hôm qua
  const [thangTD, setThangTD] = useState(() => ngayMoi.getMonth() + 1);
  // Chế độ Tháng: biểu đồ vẽ CẢ tháng đang xem — ngày đã qua = nhập kho thật, ngày còn lại = cột đề xuất để đạt KH
  const xemThang = tienDo === 'thang';
  const dauThangTD = new Date(ngayMoi.getFullYear(), thangTD - 1, 1);
  const cuoiThangTD = new Date(ngayMoi.getFullYear(), thangTD, 0);
  // Khoảng ngày HIỂN THỊ trên biểu đồ (có thể vượt quá hôm qua => phần sau là đề xuất)
  const hienTu = tuanChon ? tuanChon.tu : xemThang ? dauThangTD : null;
  const hienDen = tuanChon ? tuanChon.den : xemThang ? cuoiThangTD : null;
  // Nhập kho theo ngày (tỷ): 7 ngày gần nhất, hoặc từ đầu tháng khi xem "Tháng này"
  // Lúc gắn luôn là kỳ 'ngay' + tiến độ 'nam' => khoảng 7 ngày tới hôm qua, tính được ngay không cần chờ effect
  // (danh sách xưởng / công trình và kế hoạch ngày gửi cùng đợt đầu thay vì chờ thêm 1 lượt vẽ)
  const [nkDau] = useState(() => {
    const tu = themNgay(ngayMoi, -6), den = ngayMoi;
    const url = urlNkNgay(tu, den, p.xuong, p.congTrinh);
    const luu = docNho<DongNk[]>(url);
    return { tu, den, url: luu ? url : null, ds: luu ? dungNk(mapNk(luu), tu, den) : [] };
  });
  const [nk, setNk] = useState<CotNk[]>(nkDau.ds);
  // URL của số đang hiện trong nk (null = chưa có / đã xoá trắng)
  const nkCua = useRef<string | null>(nkDau.url);
  const [nkKhoang, setNkKhoang] = useState<{ tu: Date; den: Date } | null>(() => ({ tu: nkDau.tu, den: nkDau.den }));
  useEffect(() => {
    if (!ngayMoi) return;
    // Tự chọn ngày: vẽ từ ngày đầu tới ngày cuối đã chọn (ngày cuối tô đậm)
    // Số thật chỉ tới hôm qua; khoảng hoàn toàn ở tương lai => không tải
    if (hienTu && hienTu > ngayMoi) { setNk([]); nkCua.current = null; return; }
    const den = hienDen ? (hienDen > ngayMoi ? ngayMoi : hienDen) : ky === 'tuy' && khoang ? khoang.den : ngayMoi;
    const tu = hienTu ? hienTu : ky === 'tuy' && khoang ? (khoang.tu < den ? khoang.tu : themNgay(den, -6))
      : ky === 'thang' ? new Date(ngayMoi.getFullYear(), ngayMoi.getMonth(), 1) : themNgay(ngayMoi, -6);
    // Khoảng không đổi thì giữ object cũ (không sinh lượt vẽ thừa)
    setNkKhoang(cu => (cu && cu.tu.getTime() === tu.getTime() && cu.den.getTime() === den.getTime() ? cu : { tu, den }));
    const url = urlNkNgay(tu, den, p.xuong, p.congTrinh);
    // Đổi khoảng / bộ lọc: có số lưu của URL mới thì hiện ngay (điểm đồng bộ)
    if (nkCua.current !== url) {
      const luu = docNho<DongNk[]>(url);
      if (luu) { setNk(dungNk(mapNk(luu), tu, den)); nkCua.current = url; }
    }
    let on = true;
    // Gọi lỗi: giữ số đang hiện nếu là số của đúng URL này; đang hiện số của khoảng / bộ lọc khác thì xoá trắng như trước
    const khiLoi = () => { if (on && nkCua.current !== url) { setNk([]); nkCua.current = null; } };
    layNkNgay(tu, den, p.xuong, p.congTrinh)
      .then(theoNgay => {
        if (!on) return;
        if (!theoNgay) { khiLoi(); return; }
        nkCua.current = url;
        setNk(dungNk(theoNgay, tu, den));
      })
      .catch(khiLoi);
    return () => { on = false; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ky, ngayMoi, locKey, khoang, tuanChon, xemThang, thangTD, mocNk]);

  const [khThDau] = useState(() => {
    const url = urlPlanActual(String(ngayMoi.getFullYear()), p.congTrinh);
    const luu = docNho<YearPlanActualData>(url) ?? null;
    return { url: luu ? url : null, d: luu };
  });
  const [khTh, setKhTh] = useState<YearPlanActualData | null>(khThDau.d);
  const khThCua = useRef<string | null>(khThDau.url);
  // Danh sách công trình / xưởng để chọn (lọc chéo theo lựa chọn bên kia)
  const mocDs = useRef(mocNk);
  useEffect(() => {
    if (!nkKhoang) return;
    const ngam = mocDs.current !== mocNk; // làm mới ngầm: rỗng (lỗi) thì giữ danh sách cũ
    mocDs.current = mocNk;
    const ac = new AbortController();
    const goc = () => new URLSearchParams({ source: 'inventory', dateFrom: toISODateLocal(nkKhoang.tu), dateTo: toISODateLocal(nkKhoang.den) });
    const lay = (url: string) => fetch(url, { signal: ac.signal }).then(r => (r.ok ? r.json() : [])).then(d => (Array.isArray(d) ? d : []));
    // Công trình: theo từng xưởng đã chọn (gộp, cộng giá trị); có chọn 'KHÁC' (không lọc được theo tên) => không thu hẹp
    const xuongLoc = locXuong.includes('KHÁC') ? [] : locXuong;
    const ctPromise = Promise.all((xuongLoc.length ? xuongLoc : [p.xuong.join(',')]).map(x => {
      const q = goc();
      if (p.congTrinh.length) q.set('ctWhitelist', thamSoCt(p.congTrinh));
      if (x) q.set('xuong', x);
      return lay(`/api/trend-by-congtrinh?${q.toString()}`) as Promise<Array<{ congTrinhName: string; total: number }>>;
    })).then(ds => {
      const m = new Map<string, number>();
      ds.flat().forEach(x => { if (x.congTrinhName && x.congTrinhName !== 'Chưa xác định') m.set(x.congTrinhName, (m.get(x.congTrinhName) ?? 0) + (Number(x.total) || 0)); });
      return [...m.entries()].sort((a, b) => b[1] - a[1]).map(([t]) => t);
    });
    // Xưởng: theo công trình đã chọn; xưởng trống => 'KHÁC'
    const qx = goc();
    const ctLoc = locCt.length ? locCt : p.congTrinh;
    if (ctLoc.length) qx.set('ctWhitelist', thamSoCt(ctLoc));
    const xPromise = (lay(`/api/trend-by-xuong?${qx.toString()}`) as Promise<Array<{ xuongName: string; total: number }>>)
      .then(ds => [...new Set(ds.filter(x => (Number(x.total) || 0) > 0).map(x => (!x.xuongName || x.xuongName === 'Chưa xác định' ? 'KHÁC' : x.xuongName)))]);
    Promise.all([ctPromise, xPromise]).then(([ct, x]) => {
      if (ac.signal.aborted) return;
      // Giữ cả mục đang chọn (dù không còn số) để bỏ chọn được
      if (!ngam || ct.length) setDsCt([...ct, ...locCt.filter(t => !ct.includes(t))]);
      if (!ngam || x.length) setDsXuong([...x, ...locXuong.filter(t => !x.includes(t))]);
    }).catch(() => { /* bỏ qua: huỷ hoặc lỗi mạng */ });
    return () => ac.abort();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nkKhoang?.tu.getTime(), nkKhoang?.den.getTime(), locKey, locXuong.join('|'), locCt.join('|'), mocNk]);
  // Nhập kho theo ngày của phần đã chọn: mỗi xưởng chọn 1 lần gọi (công trình chọn lọc chung bằng ctWhitelist), cộng lại
  const [nkLoc, setNkLoc] = useState<Map<string, number> | null>(null);
  const locDangBat = locXuong.length > 0 || locCt.length > 0;
  const nkLocCua = useRef<string | null>(null); // phần chọn + khoảng của số đang hiện
  useEffect(() => {
    if (!locDangBat || !nkKhoang) { setNkLoc(null); nkLocCua.current = null; return; }
    const khoa = JSON.stringify([locXuong, locCt, nkKhoang.tu.getTime(), nkKhoang.den.getTime(), locKey]);
    // Cùng phần chọn (chỉ có dữ liệu mới): giữ số đang hiện tới khi số mới về
    if (nkLocCua.current !== khoa) { setNkLoc(null); nkLocCua.current = null; }
    const ac = new AbortController();
    // 1 lần gọi lỗi (null) => bỏ cả phép cộng (catch bên dưới xoá trắng): thiếu 1 xưởng thì tổng / phần 'KHÁC' sai
    // khongLuu: phần lọc này không bao giờ đọc lại bản lưu, mà chọn 'KHÁC' gọi 1 URL cho MỖI xưởng — lưu thì đẩy số
    // màn đầu ra khỏi trần 40 mục của bản lưu
    const goi = (xuong: string[]) => layNkNgay(nkKhoang.tu, nkKhoang.den, xuong, locCt.length ? locCt : p.congTrinh, ac.signal, true)
      .then(m => { if (!m) throw new Error('Không tải được nhập kho theo ngày'); return m; });
    (async () => {
      const ten = locXuong.filter(x => x !== 'KHÁC');
      const coKhac = locXuong.includes('KHÁC');
      const tatCaXuong = (khTh?.workshops ?? []).filter(x => x !== 'KHÁC');
      // Không chọn xưởng => 1 lần gọi (theo công trình đã chọn); chọn 'KHÁC' => cần tổng và mọi xưởng có tên để lấy phần dư
      const [chon, tong, moiXuong] = await Promise.all([
        locXuong.length === 0 ? Promise.all([goi(p.xuong)]) : Promise.all(ten.map(x => goi([x]))),
        coKhac ? goi([]) : Promise.resolve(null),
        coKhac ? Promise.all(tatCaXuong.map(x => goi([x]))) : Promise.resolve(null),
      ]);
      const kq = new Map<string, number>();
      const cong = (m: Map<string, number>, he = 1) => m.forEach((v, k) => kq.set(k, (kq.get(k) ?? 0) + v * he));
      chon.forEach(m => cong(m));
      if (tong && moiXuong) { cong(tong); moiXuong.forEach(m => cong(m, -1)); kq.forEach((v, k) => kq.set(k, Math.max(v, 0))); }
      if (!ac.signal.aborted) { nkLocCua.current = khoa; setNkLoc(kq); }
    })().catch(() => { if (!ac.signal.aborted && nkLocCua.current !== khoa) setNkLoc(new Map()); });
    return () => ac.abort();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locXuong.join('|'), locCt.join('|'), nkKhoang?.tu.getTime(), nkKhoang?.den.getTime(), locKey, khTh, mocNk]);
  // Đầu trang luôn là năm của hôm qua, không theo LỌC NĂM ở tab Kế hoạch
  const nam = ngayMoi.getFullYear();
  const namLabel = String(nam);
  useEffect(() => {
    const ac = new AbortController();
    const url = urlPlanActual(namLabel, p.congTrinh);
    // Đổi bộ lọc: có số lưu của URL mới thì hiện ngay (điểm đồng bộ)
    if (khThCua.current !== url) {
      const luu = docNho<YearPlanActualData>(url);
      if (luu) { setKhTh(luu); khThCua.current = url; }
    }
    goiNho<YearPlanActualData>(url, { signal: ac.signal })
      .then(d => {
        if (ac.signal.aborted) return;
        if (d === null) {
          // Gọi lỗi: giữ số đang hiện nếu là số của đúng URL này; đang hiện số của bộ lọc khác thì bỏ (như khi máy chủ báo lỗi trước đây)
          if (khThCua.current !== url) { setKhTh(null); khThCua.current = null; }
          return;
        }
        khThCua.current = url;
        setKhTh(d); // số giống lần trước = cùng object => React bỏ qua
      })
      .catch(() => { /* bỏ qua: huỷ */ });
    return () => ac.abort();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [namLabel, locKey, mocKhTh]);
  // KH năm không chia theo công trình
  const coKhTrang = p.congTrinh.length === 0;
  // Chế độ Tháng: KH tháng lấy từ KHSX tháng (bảng khsx, file KHNK của tháng) khi tháng đó đã có — có cột công trình
  // nên lọc công trình vẫn có KH; tháng chưa có KHSX thì quay về KH năm chia tháng (khsx_nam)
  const nguonKhThang = khThThang(khTh, p.xuong, thangTD).nguon;
  const coKhKy = tienDo === 'thang' && nguonKhThang === 'khsx' ? true : coKhTrang;
  const td = useMemo(() => {
    if (tienDo === 'nam') {
      const tong = khThTheoLoc(khTh, p.xuong);
      const quy = mocQuy(khTh, p.xuong);
      return {
        ten: `năm ${namLabel}`, th: tong.th, kh: coKhTrang ? tong.kh : 0,
        moc: ([['q1', 'Quý I'], ['q2', 'Quý II'], ['q3', 'Quý III'], ['q4', 'Quý IV']] as const).map(([k, ten], i) => {
          const tu = new Date(ngayMoi.getFullYear(), i * 3, 1), den = new Date(ngayMoi.getFullYear(), i * 3 + 3, 0);
          return { ten, v: quy[k], chuaToi: ngayMoi < tu, dangChay: ngayMoi >= tu && ngayMoi <= den };
        }).filter(m => m.v > 0),
        conNgay: ngayLamConLai(ngayMoi),
        // Ngày làm việc đã qua trong năm = cả năm (1/1 + các ngày sau 1/1) − còn lại
        daQua: (laNgayLam(new Date(ngayMoi.getFullYear(), 0, 1)) ? 1 : 0) + ngayLamConLai(new Date(ngayMoi.getFullYear(), 0, 1)) - ngayLamConLai(ngayMoi),
        cuoiKy: new Date(ngayMoi.getFullYear(), 11, 31),
      };
    }
    const t = thangTD;
    const { kh: khGoc, th } = khThThang(khTh, p.xuong, t);
    const kh = coKhKy ? khGoc : 0;
    const homNayTrongThang = t === ngayMoi.getMonth() + 1;
    const [qua, tong] = homNayTrongThang ? ngayLamThang(ngayMoi) : t < ngayMoi.getMonth() + 1 ? [1, 1] : [0, ngayLamThang(new Date(ngayMoi.getFullYear(), t - 1, 1))[1]];
    return {
      ten: `tháng ${t}/${ngayMoi.getFullYear()}`, th, kh,
      // Nhịp đều theo ngày làm việc: tới hôm qua lẽ ra phải đạt bao nhiêu (chỉ tháng đang chạy)
      moc: homNayTrongThang && kh > 0 && tong > 0 ? [{ ten: `Nhịp tới ${ngayNgan(ngayMoi)}`, v: (kh * qua) / tong }] : [],
      conNgay: tong - qua,
      daQua: homNayTrongThang ? qua : t < ngayMoi.getMonth() + 1 ? tong : 0,
      cuoiKy: new Date(ngayMoi.getFullYear(), t, 0),
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tienDo, khTh, ngayMoi, thangTD, namLabel, coKhTrang, coKhKy, locKey]);
  // KH tuần trong tháng: KH / nhập kho từng tuần (API KHSX theo tuần) — chỉ tải khi xem Tháng
  const [tuanKh, setTuanKh] = useState<Array<{ tuan: number; tu: Date; den: Date; nhan: string; kh: number; th: number }>>([]);
  const tuanKhCua = useRef(''); // tháng + bộ lọc của số đang hiện
  useEffect(() => {
    if (tienDo !== 'thang') return;
    const ac = new AbortController();
    const khoa = `${thangTD}#${locKey}`;
    const ds = tuanTrongThang(ngayMoi.getFullYear(), thangTD);
    Promise.all(ds.map(w => fetchKhsxNhapKhoSummary({ nam: String(w.nam), mode: 'week', tuan: String(w.tuan), congTrinh: p.congTrinh, xuong: p.xuong, signal: ac.signal, khongLuu: true })))
      .then(kq => {
        if (ac.signal.aborted) return;
        // Làm mới ngầm mà lỗi (null): giữ số đang hiện
        if (tuanKhCua.current === khoa && kq.some(x => !x)) return;
        tuanKhCua.current = khoa;
        setTuanKh(ds.map((w, i) => ({ tuan: w.tuan, tu: w.tu, den: w.den, nhan: w.nhan, kh: kq[i]?.totalKh ?? 0, th: kq[i]?.totalTh ?? 0 })));
      });
    const y = ngayMoi.getFullYear();
    const tuT = new Date(y, thangTD - 1, 1), denT = new Date(y, thangTD, 0);
    // Đổi bộ lọc / tháng: bỏ số của bộ lọc cũ ngay (lấy bản lưu của URL mới nếu có) — lỗi mạng sau đó không để lại số của
    // xưởng / công trình khác (rà soát gộp nhánh 21/11/2026)
    const uNk = urlNkNgay(tuT, denT, p.xuong, p.congTrinh);
    if (nkThangUrl.current !== uNk) {
      nkThangUrl.current = uNk;
      const luu = docNho<DongNk[]>(uNk);
      setNkThang(luu ? mapNk(luu) : new Map());
    }
    layNkNgay(tuT, denT, p.xuong, p.congTrinh, ac.signal)
      .then(m => { if (m && !ac.signal.aborted) setNkThang(m); }) // lỗi (null) khi làm mới cùng URL: giữ số đang hiện
      .catch(() => { /* bỏ qua: huỷ hoặc lỗi mạng */ });
    return () => ac.abort();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tienDo, ngayMoi, thangTD, locKey, mocTuanKh]);
  const [nkThang, setNkThang] = useState<Map<string, number>>(new Map());
  const nkThangUrl = useRef<string | null>(null);
  // Mục tiêu từng tuần — CHỈ phần ngày nằm trong tháng, để cờ / ô tuần / thanh tháng khớp nhau:
  //  - tuần có KH tuần: KH tuần × (ngày làm việc trong tháng / ngày làm việc của tuần)
  //  - tuần chưa có KH tuần: phần KH tháng còn lại chia đều theo ngày làm việc
  // TH tuần = nhập kho các ngày của tuần trong tháng; các tuần phủ đủ mọi ngày của tháng.
  const tuanMT = useMemo(() => {
    const ds = tuanKh.map(w => {
      let ngayTrong = 0, th = 0;
      for (let d = w.tu; d <= w.den; d = themNgay(d, 1)) {
        if (d.getMonth() !== thangTD - 1) continue;
        if (laNgayLam(d)) ngayTrong++;
        th += nkThang.get(toISODateLocal(d)) ?? 0;
      }
      return { ...w, ngayTrong, thTrong: th, khTrong: w.kh > 0 ? (w.kh * ngayTrong) / NGAY_TUAN : null as number | null };
    });
    const daBiet = ds.reduce((a, w) => a + (w.khTrong ?? 0), 0);
    const ngayChia = ds.reduce((a, w) => a + (w.khTrong === null ? w.ngayTrong : 0), 0);
    const moiNgay = ngayChia > 0 ? Math.max(0, td.kh - daBiet) / ngayChia : 0;
    return ds.map(w => ({ ...w, muc: w.khTrong ?? moiNgay * w.ngayTrong, tuKh: w.khTrong !== null }));
  }, [tuanKh, nkThang, thangTD, td.kh]);
  // Chế độ Tháng: 1 cờ cho mỗi tuần = KH tháng lũy kế tới cuối tuần đó (chia đều theo ngày làm việc trong tháng);
  // tuần chưa tới => cờ xám
  const mocTuan = useMemo(() => {
    if (tienDo !== 'thang' || td.kh <= 0 || !tuanMT.length) return [];
    let luyKe = 0;
    return tuanMT.map(w => {
      luyKe += w.muc;
      return { ten: w.nhan, v: luyKe, chuaToi: ngayMoi < w.tu, dangChay: ngayMoi >= w.tu && ngayMoi <= w.den };
    });
  }, [tienDo, td.kh, tuanMT, ngayMoi]);
  useEffect(() => { setTuanChon(null); }, [tienDo, thangTD, ky, tuyChon]);
  // Có lọc xưởng (không lọc công trình): KH / TH của kỳ chỉ tính các xưởng đã chọn (bảng KH năm theo tháng × xưởng).
  // Xưởng chọn ở biểu đồ thay cho xưởng của bộ lọc trang
  const xuongTinh = locXuong.length ? locXuong : p.xuong;
  const khLoc = useMemo(() => {
    if (xuongTinh.length === 0 && coKhKy && locCt.length === 0) return null;
    if (!coKhKy || locCt.length > 0) return { kh: 0, th: 0, coKh: false };
    return { ...(tienDo === 'thang' ? khThThang(khTh, xuongTinh, thangTD) : khThTheoLoc(khTh, xuongTinh)), coKh: true };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [xuongTinh.join('|'), coKhKy, locCt.length, khTh, tienDo, thangTD]);
  const conLaiNam = khLoc ? Math.max(0, khLoc.kh - khLoc.th) : Math.max(0, td.kh - td.th);
  const soNgayCon = td.conNgay;
  const canMoiNgayKy = soNgayCon > 0 ? conLaiNam / soNgayCon : 0;
  // Mức đạt KH tháng mỗi ngày = KH tháng (bảng KH năm theo tháng) / số ngày làm việc của tháng — nhập đều mức này thì
  // đạt KH tháng; khác "Cần" (mức phải đuổi để bù phần đang thiếu tới cuối kỳ)
  const thangKh = tienDo === 'thang' ? thangTD : ngayMoi.getMonth() + 1;
  const khThangKq = khThThang(khTh, xuongTinh, thangKh);
  const khThang = khLoc && !khLoc.coKh ? 0 : khThangKq.kh;
  // Nhãn: "KH tháng" khi lấy từ KHSX tháng, "KH năm chia" khi chưa có KHSX
  const tenKhThang = (t: number, nguon: 'khsx' | 'nam') => (nguon === 'khsx' ? `KH tháng T${t}` : `KH năm chia T${t}`);
  const mucKhThang = khThang > 0 ? khThang / ngayLamThang(new Date(ngayMoi.getFullYear(), thangKh - 1, 1))[1] : 0;
  // Đang xem 1 tuần: mức cần mỗi ngày = KH tuần chia đều ngày làm việc
  // Tuần đang chọn: mục tiêu = đúng số trên ô tuần (KH tuần nếu có, không thì phần chia từ KH tháng), chỉ phần ngày
  // trong tháng; mức mỗi ngày = mục tiêu / số ngày làm việc của tuần trong tháng. Trước chỉ đọc KH tuần => tuần chưa có
  // KH tuần mất đường "Cần" và cột đổi màu, tuần có KH thì có (lúc này lúc kia)
  // Số của tuần lấy từ tuanMT (tuanChon chỉ là bản lúc bấm) => có dữ liệu mới thì khớp ô tuần
  const tuanXem = tuanChon && (tuanMT.find(w => w.tu.getTime() === tuanChon.tu.getTime()) ?? tuanChon);
  const mucTuan = tuanXem ? (tuanXem.muc ?? tuanXem.kh) : 0;
  const ngayTuan = tuanXem?.ngayTrong && tuanXem.ngayTrong > 0 ? tuanXem.ngayTrong : NGAY_TUAN;
  const thTuan = tuanXem ? (tuanXem.thTrong ?? tuanXem.th) : 0;
  const canMoiNgay = tuanChon ? (mucTuan > 0 ? mucTuan / ngayTuan : 0) : canMoiNgayKy;
  // Ngưỡng tô màu cột ngày: đạt KH tháng mỗi ngày => xanh (đang chọn tuần thì theo mức cần của tuần)
  const nguongDat = tuanChon ? canMoiNgay : mucKhThang > 0 ? mucKhThang : canMoiNgay;
  const tenKh = tienDo === 'nam' ? 'KH năm' : tenKhThang(thangTD, nguonKhThang);
  // Kế hoạch nhập kho từng ngày (KH tuần của khsx theo ngày KHNK) — cột "Kế hoạch" cạnh cột nhập kho; theo bộ lọc
  // xưởng / công trình của biểu đồ (không lọc thì theo bộ lọc chung của trang)
  const [khNgayDau] = useState(() => {
    // Lúc gắn chưa lọc xưởng / công trình ở biểu đồ => theo bộ lọc chung, cùng khoảng 7 ngày của nkDau
    const url = urlKhNgay(nkDau.tu, nkDau.den, p.xuong, p.congTrinh);
    const luu = docNho<Array<{ ngay: string; kh: number }>>(url);
    return { url: luu ? url : null, m: luu ? mapKhNgay(luu) : null };
  });
  const [khNgay, setKhNgay] = useState<Map<string, number> | null>(khNgayDau.m);
  const khNgayCua = useRef<string | null>(khNgayDau.url);
  const khTu = nkKhoang ? toISODateLocal(nkKhoang.tu) : '';
  const khDen = (() => { const d = hienDen && nkKhoang && hienDen > nkKhoang.den ? hienDen : nkKhoang?.den; return d ? toISODateLocal(d) : ''; })();
  useEffect(() => {
    if (!khTu || !khDen) { setKhNgay(null); khNgayCua.current = null; return; }
    const ac = new AbortController();
    const xs = locXuong.length ? locXuong : p.xuong;
    const ct = locCt.length ? locCt : p.congTrinh;
    const url = urlKhNgay(khTu, khDen, xs, ct);
    // Đổi khoảng / bộ lọc: có số lưu của URL mới thì hiện ngay (điểm đồng bộ)
    if (khNgayCua.current !== url) {
      const luu = docNho<Array<{ ngay: string; kh: number }>>(url);
      if (luu) { setKhNgay(mapKhNgay(luu)); khNgayCua.current = url; }
    }
    // Gọi lỗi: giữ số đang hiện nếu là số của đúng URL này; đang hiện số của khoảng / bộ lọc khác thì xoá trắng như trước
    const khiLoi = () => { if (!ac.signal.aborted && khNgayCua.current !== url) { setKhNgay(new Map()); khNgayCua.current = null; } };
    goiNho<Array<{ ngay: string; kh: number }>>(url, { signal: ac.signal })
      .then(rows => {
        if (ac.signal.aborted) return;
        if (rows === null) { khiLoi(); return; }
        khNgayCua.current = url;
        setKhNgay(mapKhNgay(rows));
      })
      .catch(khiLoi);
    return () => ac.abort();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [khTu, khDen, locXuong.join('|'), locCt.join('|'), locKey, mocKhNgay]);
  // Ngày gần nhất CÓ nhập kho (ngày mới nhất có thể chưa nạp số => không báo 'chậm' oan)
  const nkCuoi = [...nk].reverse().find(d => d.v > 0) ?? null;
  // Biểu đồ vẽ phần đã chọn (lọc xưởng / công trình); khung "Cần chú ý" vẫn theo toàn bộ (nkCuoi)
  const nkHien = useMemo(() => (locDangBat ? nk.map(d => ({ ...d, v: nkLoc?.get(d.ngay) ?? 0 })) : nk), [locDangBat, nk, nkLoc]);
  const nkCoSo = nkHien.filter(d => d.v > 0);
  const binhQuan = nkCoSo.length ? nkCoSo.reduce((a, d) => a + d.v, 0) / nkCoSo.length : 0;
  // Cột đề xuất cho các ngày làm việc SAU hôm qua trong khoảng hiển thị: phần KH còn thiếu chia đều số ngày còn lại
  const duLieu = useMemo(() => {
    const ds: Array<{ ngay: string; ten: string; v: number; de: number; cuoi: boolean }> = nkHien.map(d => ({ ...d, de: 0 }));
    if (!hienDen || hienDen <= ngayMoi) return ds;
    const batDau = hienTu && hienTu > ngayMoi ? hienTu : themNgay(ngayMoi, 1);
    const ngayCon: Date[] = [];
    for (let d = batDau; d <= hienDen; d = themNgay(d, 1)) if (laNgayLam(d)) ngayCon.push(d);
    if (!ngayCon.length) return ds;
    let deMoiNgay = canMoiNgayKy;
    if (tuanChon && mucTuan > 0) deMoiNgay = Math.max(0, mucTuan - (ngayMoi >= tuanChon.tu ? thTuan : 0)) / ngayCon.length;
    for (const d of ngayCon) ds.push({ ngay: toISODateLocal(d), ten: `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}`, v: 0, de: deMoiNgay, cuoi: false });
    return ds;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nkHien, hienTu?.getTime(), hienDen?.getTime(), ngayMoi, canMoiNgayKy, tuanChon, mucTuan, thTuan]);
  const duLieuVe = useMemo(() => duLieu.map(d => ({ ...d, kh: khNgay?.get(d.ngay) ?? 0 })), [duLieu, khNgay]);
  // Xem Tháng: không vẽ cột kế hoạch ngày (KH tuần) — đã có thẻ từng tuần + đường KH tháng
  const coKhNgay = tienDo !== 'thang' && duLieuVe.some(d => d.kh > 0);
  const coDeXuat = duLieu.some(d => d.de > 0);
  // Đạt / dưới mức của từng ngày: ngày có KH ngày (cột xanh nhạt cạnh bên) thì so với KH ngày đó — tránh mâu thuẫn
  // "nhập 5.70 > KH ngày 5.52 mà tô đỏ"; ngày không có KH ngày mới so với mức chung (KH tháng / ngày hoặc mức tuần)
  const nguongNgay = (i: number) => (coKhNgay && duLieuVe[i]?.kh > 0 ? duLieuVe[i].kh : nguongDat);
  // Vùng hồng giữa KH tháng / ngày và mức cần / ngày (cần cao hơn KH tháng = đang phải bù phần thiếu)
  const vungHong = !tuanChon && mucKhThang > 0 && canMoiNgay > mucKhThang;


  // Ô "Chọn ngày" luôn khớp kỳ đang xem: danh sách = mọi ngày từ đầu năm trước tới hôm qua (mới nhất trước),
  // ngày chưa có số liệu ghi chú bên cạnh; ô tick = các ngày thuộc kỳ đang xem
  const nhan = (d: Date) => `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}${coSo.has(toISODateLocal(d)) ? '' : ' (chưa có số)'}`;
  const dsNgay = useMemo(() => {
    const ds: string[] = [];
    const dau = new Date(ngayMoi.getFullYear() - 1, 0, 1);
    // Bắt đầu từ ngày MỚI NHẤT có số liệu (vd TKBV đã có số hôm nay) — trước luôn dừng ở hôm qua nên không chọn được
    let tuNgay = ngayMoi;
    coSo.forEach(k => { const x = k ? new Date(`${k}T00:00:00`) : null; if (x && x > tuNgay) tuNgay = x; });
    for (let d = tuNgay; d >= dau; d = themNgay(d, -1)) ds.push(nhan(d));
    return ds;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ngayMoi, coSo]);
  const ngayDangXem = useMemo(() => {
    if (!khoang) return [];
    if (ky === 'tuy') return tuyChon.map(o => { const x = parseVNDate(o); return x ? nhan(x) : o; });
    const ds: string[] = [];
    for (let d = khoang.den; d >= khoang.tu; d = themNgay(d, -1)) ds.push(nhan(d));
    return ds;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [khoang, ky, tuyChon, coSo]);
  // So với kỳ trước: luôn theo % (số chênh lệch để trong ngoặc: số lượng, hoặc tỷ khi xem giá trị)
  const chenh = (a?: number, b?: number, kieu: 'so' | 'pt' = 'so', moc?: string, dao = false) => {
    if (a == null || b == null) return null;
    const d = a - b;
    const tot = dao ? d <= 0 : d >= 0;
    const ptTho = b > 0 ? (d / b) * 100 : null;
    // Dưới 1% vẫn có chênh lệch => 1 số lẻ (tránh "▼ 0%")
    const pt = ptTho === null ? null : Math.abs(ptTho) < 1 ? ptTho.toFixed(1) : String(Math.round(ptTho));
    const chinh = d === 0 ? '0%' : pt === null ? 'mới có'
      : ptTho !== null && ptTho >= 300 ? `gấp ${(a / b).toLocaleString('en-US', { maximumFractionDigits: 1 })} lần` : `${d > 0 ? '+' : ''}${pt}%`;
    const tuyet = kieu === 'pt' ? `${d >= 0 ? '+' : '−'}${formatTrieuAsTy(Math.abs(d))} tỷ` : `${d >= 0 ? '+' : '−'}${Math.abs(d).toLocaleString('en-US')}`;
    return (
      <span className={d === 0 ? 'text-slate-500' : tot ? 'text-emerald-700' : 'text-red-600'}>
        <b className="font-semibold">{d > 0 ? '▲' : d < 0 ? '▼' : ''} {chinh}</b>
        {d !== 0 && <span className="opacity-80"> ({tuyet})</span>}{moc && ` so với ${moc}`}
      </span>
    );
  };

  const n = so.nay, t = so.truoc;
  // Nhập kho có số tới ngày nào (nguồn chậm hơn hôm qua thì ghi đúng ngày nguồn)
  const maxNk = n?.maxDates?.inventory;
  const toiNgay = maxNk && maxNk < toISODateLocal(ngayMoi) ? `${maxNk.slice(8, 10)}/${maxNk.slice(5, 7)}` : ngayNgan(ngayMoi);
  const nhanKy = !khoang ? '' : khoang.tu.getTime() === khoang.den.getTime() ? `Trong ngày ${ngayNgan(khoang.den)}` : `Từ ${ngayNgan(khoang.tu)} đến ${ngayNgan(khoang.den)}`;
  const dem = p.metric === 'COUNT';
  const thangXem = (khoang?.den ?? new Date()).getMonth() + 1;
  const thangTruoc = thangXem === 1 ? 12 : thangXem - 1;
  // Kỳ đang chọn = đúng từ đầu tháng tới ngày xem: số to của thẻ đã là lũy kế tháng, không lặp dòng Lũy kế
  const trungThang = !!khoang && khoang.tu.getDate() === 1 && khoang.tu.getMonth() === khoang.den.getMonth()
    && khoang.tu.getFullYear() === khoang.den.getFullYear() && (!khoang.dates || khoang.dates.length === khoang.den.getDate());

  // Cần chú ý hôm nay: theo TOÀN BỘ (không theo bộ lọc xưởng / công trình của biểu đồ)
  const conLaiTong = Math.max(0, td.kh - td.th);
  const canTong = soNgayCon > 0 ? conLaiTong / soNgayCon : 0;
  // Cần chú ý hôm nay: chỉ những việc cần làm, có số thật
  type Muc = { ten: React.ReactNode; phu: string; nhan: string; mau: string; bam?: () => void; to?: string };
  const canChuY: Muc[] = [];
  if (p.vm.overdue > 0) canChuY.push({ ten: `${p.vm.overdue} vướng mắc quá hạn`, phu: `${p.vm.open} đang mở`, nhan: 'Trễ', mau: 'bg-red-50 text-red-700', to: '/vuong-mac' });
  else if (p.vm.open > 0) canChuY.push({ ten: `${p.vm.open} vướng mắc đang mở`, phu: '', nhan: 'Vướng mắc', mau: 'bg-slate-100 text-slate-700', to: '/vuong-mac' });
  if (nkCuoi && canTong > 0 && nkCuoi.v < canTong) {
    canChuY.push({ ten: `Nhập kho ${ngayNgan(parseVNDate(nkCuoi.ngay) ?? new Date())}: ${formatTy(nkCuoi.v)} tỷ`, phu: `Cần ${formatTy(canTong)} tỷ/ngày`, nhan: 'Chậm', mau: 'bg-amber-50 text-amber-800', bam: () => p.onMoTab('kh') });
  }
  if (conLaiTong > 0 && soNgayCon > 0) canChuY.push({ ten: `Còn ${formatTy(conLaiTong)} tỷ tới ${tienDo === 'nam' ? `KH ${namLabel}` : tenKh}`, phu: `${formatTy(canTong)} tỷ/ngày · ${soNgayCon} ngày`, nhan: 'Kế hoạch', mau: 'bg-slate-100 text-slate-700', bam: () => p.onThucHienNam?.(nam) });
  if (p.chuaTheSX > 0) canChuY.push({ ten: `Chưa thể SX ${formatTrieuAsTy(p.chuaTheSX)} tỷ`, phu: `SL chưa REV ${formatTrieuAsTy(p.vuongSL)} · chưa triển khai ${formatTrieuAsTy(p.chuaTrienKhai)}`, nhan: 'Vướng', mau: 'bg-red-50 text-red-700', bam: () => p.onMoTab('sx') });
  if (p.diemNghen && p.diemNghen.count > 0) canChuY.push({ ten: `Điểm nghẽn: ${p.diemNghen.name}`, phu: `${p.diemNghen.count.toLocaleString('en-US')} hạng mục`, nhan: 'Nghẽn', mau: 'bg-amber-50 text-amber-800', bam: () => p.onMoTab('nghen') });

  return (
    <div className="flex flex-col gap-4">
      {/* Nhập kho năm / tháng (tiến độ + nhập kho mỗi ngày + cần chú ý) — người dùng 19/11/2026: lên trên 6 thẻ */}
      <div className={`grid grid-cols-1 gap-4 ${moChuY ? 'xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]' : ''}`}>
        <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-4">
          {/* Tiến độ kỳ (năm / tháng): 3 thẻ số (mỗi số 1 chỗ) + thanh đã nhập / còn lại + cờ mốc */}
          {(() => {
            const con = Math.max(0, td.kh - td.th);
            const bq = td.daQua > 0 ? td.th / td.daQua : 0;
            const can = td.conNgay > 0 ? con / td.conNgay : 0;
            const laNam = tienDo === 'nam';
            const tenKy = laNam ? `năm ${namLabel}` : `tháng ${thangTD}`;
            const pt = (v: number) => (td.kh > 0 ? Math.min(100, Math.max(0, (v / td.kh) * 100)) : 0);
            const moc: Array<{ ten: string; v: number; chuaToi?: boolean; dangChay?: boolean }> = tienDo === 'thang' && mocTuan.length ? mocTuan : td.moc;
            const phanTram = td.kh > 0 ? (td.th / td.kh) * 100 : 0;
            const xTh = pt(td.th);
            const dangChayKy = td.daQua > 0 && td.conNgay > 0;
            const the = 'flex flex-col rounded-xl border border-slate-200 border-t-4 bg-white px-4 py-2.5 text-left'; // gọn (20/11/2026)
            const nhanThe = 'flex items-baseline justify-between gap-2 text-sm font-bold uppercase tracking-wide text-slate-600';
            return (<>
              <div className="flex flex-wrap items-start gap-3">
                <div className="min-w-0 flex-1">
                  <h3 className="text-xl font-bold text-slate-900">
                    Nhập kho {laNam ? namLabel : `T${thangTD}/${nam}`} (tỷ)
                  </h3>
                </div>
                <span className="flex items-center gap-1.5">
                  {tienDo === 'thang' && (
                    <span className="flex items-center gap-0.5">
                      <button type="button" onClick={() => setThangTD(m => Math.max(1, m - 1))} disabled={thangTD <= 1} aria-label="Tháng trước"
                        className="rounded px-1.5 text-slate-500 enabled:hover:bg-slate-100 enabled:hover:text-slate-900 disabled:opacity-30">‹</button>
                      <select value={thangTD} onChange={e => setThangTD(Number(e.target.value))} aria-label="Chọn tháng"
                        className="h-9 rounded-md border border-slate-300 bg-white px-1.5 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-300">
                        {Array.from({ length: 12 }, (_, i) => i + 1).map(m => (
                          <option key={m} value={m}>Tháng {m}{m === ngayMoi.getMonth() + 1 ? ' (đang chạy)' : ''}</option>
                        ))}
                      </select>
                      <button type="button" onClick={() => setThangTD(m => Math.min(12, m + 1))} disabled={thangTD >= 12} aria-label="Tháng sau"
                        className="rounded px-1.5 text-slate-500 enabled:hover:bg-slate-100 enabled:hover:text-slate-900 disabled:opacity-30">›</button>
                    </span>
                  )}
                  <span className="flex overflow-hidden rounded-lg border border-slate-300" role="group" aria-label="Xem tiến độ theo">
                    {([['nam', 'Năm'], ['thang', 'Tháng']] as const).map(([k, l]) => (
                      <button key={k} type="button" onClick={() => setTienDo(k)} aria-pressed={tienDo === k}
                        className={`px-4 py-1.5 text-sm font-semibold ${tienDo === k ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}>{l}</button>
                    ))}
                  </span>
                  {!moChuY && (
                    <button type="button" onClick={() => setMoChuY(true)} title="Mở danh sách việc cần chú ý hôm nay"
                      className="inline-flex h-9 shrink-0 items-center gap-2 rounded-full border border-red-200 bg-red-50 px-3.5 text-sm font-semibold text-red-700 hover:bg-red-100">
                      Cần chú ý hôm nay
                      <span className={`rounded-full px-2 text-sm font-semibold ${canChuY.some(m => m.nhan === 'Trễ' || m.nhan === 'Vướng') ? 'bg-red-600 text-white' : 'bg-white text-slate-700'}`}>{canChuY.length}</span>
                    </button>
                  )}
                </span>
              </div>

              {/* 4 thẻ số */}
              <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                <button type="button" onClick={() => p.onThucHienNam?.(nam)} disabled={!p.onThucHienNam} title="Bấm để xem chi tiết nhập kho theo tháng / xưởng"
                  className={`${the} border-t-emerald-600 transition enabled:hover:shadow-md`}>
                  <span className={nhanThe}>Đã nhập kho {p.onThucHienNam && <span className="normal-case tracking-normal text-blue-600">Chi tiết ›</span>}</span>
                  <span className="text-[1.875rem] font-extrabold leading-tight tabular-nums text-emerald-700">{formatTy(td.th)} <span className="text-base font-semibold text-slate-500">tỷ</span></span>
                  <span className="mt-0.5 text-base text-slate-700">{td.kh > 0 && <>Đạt <b className={mauTyLe(phanTram).chu}>{Math.round(phanTram)}%</b> {tienDo === 'nam' ? 'KH năm' : 'KH tháng'} · </>}{td.daQua} ngày đã qua</span>
                </button>
                <button type="button" onClick={() => p.onKeHoachNam?.(nam)} disabled={!p.onKeHoachNam} title="Bấm để xem nhập kho so với kế hoạch theo tháng / xưởng"
                  className={`${the} border-t-slate-700 transition enabled:hover:shadow-md`}>
                  <span className={nhanThe}>{tenKh} {p.onKeHoachNam && <span className="normal-case tracking-normal text-blue-600">So KH ›</span>}</span>
                  <span className="text-[1.875rem] font-extrabold leading-tight tabular-nums text-slate-900">{td.kh > 0 ? formatTy(td.kh) : '—'} <span className="text-base font-semibold text-slate-500">tỷ</span></span>
                  <span className="mt-0.5 text-base text-slate-700" title={td.kh > 0 && con > 0 ? `${LAM_CHU_NHAT ? 'Tính cả CN' : 'T2–T7'}, tới ${ngayNgan(td.cuoiKy)}` : undefined}>
                    {!coKhKy ? 'Không có KH theo công trình' : td.kh <= 0 ? 'Chưa có KH' : con > 0 ? <>Còn thiếu <b>{formatTy(con)}</b> tỷ · còn {td.conNgay} ngày</> : <b className="text-emerald-700">Đã đạt KH</b>}
                  </span>
                </button>
                {/* Gọn (người dùng 20/11/2026): số cần + "gấp N lần" nổi bật cùng dòng, dòng dưới chỉ ghi mức đang nhập để so;
                    cách tính để ở tooltip */}
                <div className={`${the} border-t-red-600`}
                  title={can > 0 ? `= còn thiếu ${formatTy(con)} tỷ ÷ ${td.conNgay} ngày còn lại${bq > 0 ? `. Bình quân đã nhập = ${formatTy(td.th)} tỷ đã nhập ÷ ${td.daQua} ngày đã qua = ${formatTy(bq)} tỷ/ngày` : ''}` : undefined}>
                  <span className={nhanThe}>Cần nhập mỗi ngày để đạt {tenKh}</span>
                  <span className="flex flex-wrap items-baseline gap-x-3">
                    <span className="text-[1.875rem] font-extrabold leading-tight tabular-nums text-red-600">{can > 0 ? formatTy(can) : '—'} <span className="text-base font-semibold text-slate-500">tỷ/ngày</span></span>
                    {can > 0 && bq > 0 && (
                      // Gần bằng bình quân (dưới 1,15 lần) thì ghi % chênh, tránh "gấp 1.0 lần" (người dùng 04/12/2026)
                      (() => {
                        const r = can / bq;
                        const chenh = Math.round(Math.abs(r - 1) * 100);
                        const [mau, chu] = r >= 1.15 ? ['bg-red-100 text-red-700', `gấp ${r.toFixed(1)} lần bình quân`]
                          : r > 1 ? ['bg-amber-100 text-amber-800', chenh > 0 ? `cao hơn bình quân ${chenh}%` : 'bằng bình quân']
                          : ['bg-emerald-100 text-emerald-700', chenh > 0 ? `thấp hơn bình quân ${chenh}%` : 'bằng bình quân'];
                        return <span className={`rounded-lg px-2.5 py-0.5 text-lg font-extrabold tabular-nums ${mau}`}>{chu}</span>;
                      })()
                    )}
                  </span>
                  <span className="mt-0.5 text-base text-slate-700">
                    {can > 0 && bq > 0 ? <>Bình quân đã nhập: <b>{formatTy(bq)}</b> tỷ/ngày</> : td.kh > 0 && con <= 0 ? 'Đã đạt KH' : '—'}
                  </span>
                </div>
              </div>

              {/* Thanh tiến độ */}
              {td.kh > 0 && (
                <div className="mt-3 rounded-xl border border-slate-200 px-4 pb-1.5 pt-2 sm:px-5">
                  <p className="text-sm font-semibold text-slate-900">Tiến độ {tenKy}</p>
                  <button type="button" onClick={() => p.onThucHienNam?.(nam)} disabled={!p.onThucHienNam} title="Bấm để xem nhập kho theo tháng / xưởng"
                    className="relative mt-[3.25rem] block h-8 w-full text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400">
                    <span className="absolute inset-0 rounded-lg bg-slate-200 ring-1 ring-inset ring-slate-300" />
                    <span className={`absolute inset-y-0 left-0 flex items-center justify-end ${mauTyLe(phanTram).thanh} pr-3 text-base font-extrabold tabular-nums text-white ${xTh >= 99.5 ? 'rounded-lg' : 'rounded-l-lg'}`}
                      style={{ width: `${xTh}%` }}>
                      {xTh > 8 ? `${Math.round(phanTram)}%` : ''}
                    </span>
                    {/* Phần còn lại tới KH: ghi số vào khoảng xám rộng nhất giữa các vạch mốc (né vạch cờ) */}
                    {con > 0 && (() => {
                      const vach = [xTh, ...moc.map(m => pt(m.v)).filter(x => x > xTh + 0.5 && x < 99.5), 100].sort((a, b) => a - b);
                      let tu = vach[0], den = vach[0];
                      for (let i = 1; i < vach.length; i++) if (vach[i] - vach[i - 1] > den - tu) { tu = vach[i - 1]; den = vach[i]; }
                      return den - tu > (dangMayTinhBang() ? 22 : 10) ? (   // màn hẹp: khoảng nhỏ thì bỏ chữ (thẻ KH đã ghi số)
                        <span className="absolute inset-y-0 flex items-center justify-center text-base font-bold tabular-nums text-slate-700" style={{ left: `${tu}%`, width: `${den - tu}%` }}>
                          Còn thiếu {formatTy(con)}
                        </span>
                      ) : null;
                    })()}
                    {dangChayKy && (
                      <span className={`absolute -top-[3.1rem] whitespace-nowrap text-xs font-bold text-emerald-700 ${xTh > 15 ? '-translate-x-full' : ''}`} style={{ left: `${xTh}%` }}>
                        ▼ Số liệu tới {toiNgay}
                      </span>
                    )}
                    {moc.map(m => {
                      const x = pt(m.v);
                      const datMoc = td.th >= m.v;
                      // Mốc đang chạy chưa tới cuối => cam (chưa thể kết luận trễ); chưa tới => xám
                      const mau = datMoc ? '#047857' : m.chuaToi ? '#94a3b8' : m.dangChay ? '#d97706' : '#dc2626';
                      const sat = x > 95;
                      return (
                        <span key={m.ten}>
                          {/* cờ: mọi mốc cùng 1 kiểu (cán trái, cờ bay sang phải), cán trùng vạch mốc */}
                          <svg className="absolute -top-[1.6rem] h-[1.45rem] w-[1.1rem]" style={{ left: x >= 99.9 ? 'calc(100% - 3px)' : `calc(${x}% - 1px)` }} viewBox="0 0 12 16" aria-hidden>
                            <path d="M1 0v16" stroke={mau} strokeWidth="1.5" /><path d="M1 1h10l-3 4 3 4H1z" fill={mau} />
                          </svg>
                          <span className="absolute -bottom-1.5 -top-1.5 border-l-2" style={{ left: x >= 99.9 ? 'calc(100% - 2px)' : `${x}%`, borderColor: mau }} />
                          <span className={`absolute top-[2.45rem] flex flex-col whitespace-nowrap text-xs leading-tight tabular-nums ${sat ? '-translate-x-full items-end' : x < 5 ? 'items-start' : '-translate-x-1/2 items-center'}`}
                            style={{ left: `${x}%`, color: mau }}>
                            {/* Mốc = KH lũy kế tới hết quý / tuần (cờ xanh: đã đạt, đỏ: chưa đạt, cam: đang chạy, xám: chưa tới) */}
                            <b><span className="mtb:portrait:hidden">KH hết </span>{m.ten}</b>
                            <b className="text-sm">{formatTy(m.v)}</b>
                          </span>
                        </span>
                      );
                    })}
                  </button>
                  <span className="block h-[2.9rem]" />

                  {tienDo === 'thang' && tuanMT.length > 0 && (<>
                  <div className="mt-1 grid gap-3" style={{ gridTemplateColumns: `repeat(${tuanMT.length}, minmax(0, 1fr))` }}>
                    {tuanMT.map(w => {
                      // Tuần chưa tới: đề xuất = mức cần mỗi ngày (để bù phần còn thiếu của tháng) × số ngày làm việc trong tháng
                      const deXuat = canMoiNgayKy * w.ngayTrong;
                      const dangChay = ngayMoi >= w.tu && ngayMoi <= w.den;
                      const chuaToi = ngayMoi < w.tu;
                      const catThang = w.ngayTrong < NGAY_TUAN && w.kh > 0; // tuần giáp tháng: KH tuần chỉ tính phần ngày trong tháng
                      const thangKia = w.tu.getMonth() !== thangTD - 1 ? w.tu.getMonth() + 1 : w.den.getMonth() + 1;
                      const pt = w.muc > 0 ? Math.round((w.thTrong / w.muc) * 100) : null;
                      // Tuần đang chạy chưa đạt: cam, chưa thể kết luận trễ
                      const mauPt = pt === null ? null : dangChay && pt < 100 ? mauTyLe(50) : mauTyLe(pt);
                      const mau = chuaToi ? 'text-slate-400' : mauPt?.chu ?? 'text-slate-500';
                      const nen = chuaToi ? 'bg-slate-300' : mauPt?.thanh ?? 'bg-red-500';
                      // Nguồn mục tiêu — ghi rõ phần KH tuần thuộc tháng nào (tuần giáp 2 tháng)
                      const nguon = !w.tuKh ? 'Chưa có KH tuần · chia từ KH tháng'
                        : catThang ? `KH tuần ${formatTy(w.kh)}: ${formatTy(w.muc)} thuộc T${thangTD} · ${formatTy(w.kh - w.muc)} thuộc T${thangKia}`
                        : `Theo KH tuần ${formatTy(w.kh)}`;
                      const chon = tuanChon?.tuan === w.tuan;
                      return (
                        <button type="button" key={w.tuan} onClick={() => setTuanChon(c => (c?.tuan === w.tuan ? null : w))} aria-pressed={chon}
                          title={`${nguon}${chuaToi && deXuat > 0 && Math.abs(deXuat - w.muc) > 0.01 ? ` · cần ≈ ${formatTy(deXuat)} để bù` : ''}${catThang ? `
TH cả tuần (kể cả T${thangKia}): ${formatTy(w.th)}` : ''}
${chon ? 'Bấm lần nữa để bỏ chọn tuần' : 'Bấm để xem nhập kho từng ngày của tuần này'}`}
                          className={`flex min-w-0 flex-col rounded-xl px-4 py-3 text-left transition ${chon ? 'bg-slate-900 text-white ring-1 ring-slate-900 [&_*]:!text-white' : `bg-white hover:ring-slate-400 ring-1 ${dangChay ? 'ring-slate-900' : 'ring-slate-200'}`}`}>
                          <span className="flex items-baseline justify-between gap-1 text-sm text-slate-600">
                            <span className="text-base font-semibold text-slate-800">{w.nhan}</span>
                            <span className="truncate">{ngayNgan(w.tu)}–{ngayNgan(w.den)}</span>
                          </span>
                          {/* TH / mục tiêu + % trên 1 hàng; thanh nhỏ = % đạt */}
                          <span className="mt-2 flex items-baseline gap-1.5 tabular-nums">
                            <b className="text-2xl font-bold text-slate-900">{chuaToi ? '—' : formatTy(w.thTrong)}</b>
                            <span className="text-base font-semibold text-slate-600">/ {formatTy(w.muc)}</span>
                            <span className={`ml-auto text-lg font-bold ${mau}`}>{chuaToi ? 'chưa tới' : pt === null ? '—' : `${pt}%`}</span>
                          </span>
                          <span className="mt-2 block h-2 overflow-hidden rounded-full bg-slate-100" aria-hidden>
                            <span className={`block h-full rounded-full ${nen}`} style={{ width: `${chuaToi || pt === null ? 0 : Math.min(100, pt)}%` }} />
                          </span>
                        </button>
                      );
                    })}
                  </div>
                  </>)}
                </div>
              )}
            </>);
          })()}
        </div>

        {moChuY && (
        <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 lg:p-6">
          <div className="flex items-center gap-2">
            <h3 className="flex-1 text-lg font-semibold text-slate-900">Cần chú ý hôm nay</h3>
            <button type="button" onClick={() => setMoChuY(false)} aria-label="Ẩn khung cần chú ý" title="Ẩn — biểu đồ mở rộng hết chiều ngang"
              className="rounded-md px-2 py-1 text-sm text-slate-500 hover:bg-slate-100 hover:text-slate-900">Ẩn ✕</button>
          </div>
          {canChuY.length === 0 ? (
            <p className="mt-3 text-sm text-slate-500">Không có việc cần xử lý.</p>
          ) : (
            <ul className="mt-2 divide-y divide-slate-100">
              {canChuY.map((m, i) => {
                const noi = (
                  <>
                    <span className="min-w-0 flex-1">
                      <span className="block text-base font-semibold text-slate-900">{m.ten}</span>
                      {m.phu && <span className="block text-sm text-slate-600">{m.phu}</span>}
                    </span>
                    <span className={`shrink-0 rounded-full px-2.5 py-0.5 text-sm font-semibold ${m.mau}`}>{m.nhan}</span>
                  </>
                );
                const cls = 'flex w-full items-start gap-3 rounded-lg px-1 py-3 text-left hover:bg-slate-50';
                return (
                  <li key={i}>
                    {m.to ? <Link to={m.to} className={cls}>{noi}</Link>
                      : m.bam ? <button type="button" onClick={m.bam} className={cls}>{noi}</button>
                      : <div className={cls}>{noi}</div>}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {([['ngay', 'Hôm qua'], ['tuan', '7 ngày'], ['thang', 'Tháng này']] as Array<[KyXem, string]>).map(([k, l]) => (
          <button key={k} type="button" onClick={() => setKy(k)} aria-pressed={ky === k}
            className={`rounded-full border px-4 py-1.5 text-sm font-medium transition ${ky === k ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'}`}>
            {l}
          </button>
        ))}
        <DashboardFilter
          label="Chọn ngày"
          options={dsNgay}
          selectedValues={ngayDangXem}
          onChange={(v: string[]) => { if (!v.length) { setKy('ngay'); setTuyChon([]); return; } setTuyChon(v.map(o => o.replace(/ \(chưa có số\)$/, ''))); setKy('tuy'); }}
        />
        <div className="ml-auto flex items-center gap-2">
          <div className="flex rounded-lg bg-white p-1 ring-1 ring-slate-200" role="group" aria-label="Chế độ hiển thị">
            {([['COUNT', 'Số lượng'], ['SUM', 'Giá trị']] as const).map(([k, l]) => (
              <button key={k} type="button" onClick={() => p.setMetric(k)} aria-pressed={p.metric === k}
                className={`rounded-md px-3 py-1 text-sm ${p.metric === k ? 'bg-slate-900 font-medium text-white' : 'text-slate-500 hover:text-slate-800'}`}>
                {l}
              </button>
            ))}
          </div>
          <button type="button" onClick={p.onXuatExcel} title="Xuất Excel tổng hợp các bước theo kỳ đang xem"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50">
            <Download size={15} aria-hidden /> Xuất Excel
          </button>
        </div>
      </div>

      {/* 6 thẻ dòng chảy (mẫu thẻ trang cũ): số của kỳ đang chọn + so với kỳ trước, lũy kế tháng này / tháng trước;
          bấm => chi tiết & xu hướng */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        {LUONG.map((x, i) => {
          const a = n?.[x.k].daily, b = t?.[x.k].daily;
          const m = MAU_THE[x.k];
          const f = (c: number, v: number) => (dem ? c.toLocaleString('en-US') : formatTrieuAsTy(v));
          const dv = dem ? DON_VI : 'tỷ';
          const soLieu = trangThaiSo(khoang?.tu, khoang?.den, n?.maxDates?.[x.k]);
          // Nguồn mới nạp tới ngày nào: "Nhập đến ngày 09/11", "Xuất đến ngày 08/11", thẻ khác "Dữ liệu đến ngày …"
          const denNgay = `${x.k === 'inventory' ? 'Nhập' : x.k === 'export' ? 'Xuất' : 'Dữ liệu'} đến ngày ${soLieu.toi}`;
          return (
            <button key={x.k} type="button" onClick={() => p.onMoChiTiet(x.k)} title={`${x.hint}\nBấm để xem chi tiết & xu hướng`}
              className={`group flex flex-col rounded-2xl border p-5 text-left transition hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 ${m.nen}`}>
              <span className="flex items-start gap-3">
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${m.o}`}><m.Icon size={20} aria-hidden /></span>
                <span className={`min-w-0 flex-1 self-center text-lg font-bold uppercase tracking-wide ${m.chu}`}>{i + 1}. {x.ten} ({x.ma})</span>
                <Eye size={17} className={`shrink-0 opacity-60 group-hover:opacity-100 ${m.nhat}`} aria-hidden />
              </span>
              <span className={`mt-4 text-sm font-semibold uppercase tracking-wider ${m.nhat}`}>{nhanKy}</span>
              <span className={`whitespace-nowrap text-[3.25rem] font-bold leading-tight tabular-nums ${m.chu}`}>
                {/* Chưa có số của ngày đang xem (nguồn chưa nạp tới) => 0, dòng dưới ghi "Nhập / Xuất đến ngày …"; đang tải => … */}
                {soLieu.chuaCo ? f(0, 0) : a ? f(a.count, a.value) : n ? f(0, 0) : '…'}<span className={`ml-2 text-xl font-medium ${m.nhat}`}>{dv}</span>
              </span>
              <span className="text-base text-slate-600">
                {soLieu.chuaCo ? <b className="font-semibold text-amber-700">{denNgay}</b> : <>
                  {a && <>{dem ? `${formatTrieuAsTy(a.value)} tỷ` : `${a.count.toLocaleString('en-US')} hạng mục`} · </>}
                  {soLieu.thieu ? <b className="font-semibold text-amber-700">{denNgay}</b>
                    : dem ? chenh(a?.count, b?.count, 'so', khoang?.tenTruoc) : chenh(a?.value, b?.value, 'pt', khoang?.tenTruoc)}
                </>}
              </span>
              {n && (
                <span className="mt-4 flex flex-col gap-1 border-t border-black/5 pt-3">
                  {!trungThang && <span className="flex items-baseline justify-between gap-2">
                    <span className="min-w-0 text-sm font-bold uppercase leading-tight text-slate-800">{x.k === 'order' ? `Đơn hàng tháng ${thangXem}:` : x.k === 'tkbv' ? `Bản vẽ tháng ${thangXem}:` : x.k === 'pthsp' ? `Phiếu tháng ${thangXem}:` : `Lũy kế T${thangXem}:`}</span>
                    <b className={`shrink-0 whitespace-nowrap text-[2.25rem] font-bold tabular-nums ${m.chu}`}>{f(n[x.k].mtd.count, n[x.k].mtd.value)} <span className="text-xl font-semibold">{dv}</span></b>
                  </span>}
                  <span className="flex items-baseline justify-between gap-2">
                    {/* Thẻ 1: dòng dưới = giá trị đơn hàng đang ở P001 (chưa triển khai) — cùng số thanh P001 của phễu */}
                    <span className="min-w-0 text-xs font-semibold uppercase leading-tight text-slate-500">{x.k === 'order' ? 'Giá trị P001 (chưa triển khai):' : `Tháng ${thangTruoc}:`}</span>
                    <span className={`shrink-0 whitespace-nowrap text-2xl font-semibold tabular-nums ${m.nhat}`}>
                      {x.k === 'order'
                        ? (p.giaTriP001 == null ? '—' : `${formatTrieuAsTy(p.giaTriP001)} tỷ`)
                        : <>{f(n[x.k].lastMonth.count, n[x.k].lastMonth.value)} {dv}</>}
                    </span>
                  </span>
                </span>
              )}
            </button>
          );
        })}
        {(() => {
          const m = MAU_THE.stock;
          const cuoi = p.tonCuoiThangTruoc.date instanceof Date ? p.tonCuoiThangTruoc.date : parseVNDate(String(p.tonCuoiThangTruoc.date ?? ''));
          const ngayDu = (d: Date | null | undefined) => (d ? `${ngayNgan(d)}/${d.getFullYear()}` : '—');
          const giaTri = (c: number, v: number) => (dem ? c.toLocaleString('en-US') : formatTrieuAsTy(v));
          return (
            <button type="button" onClick={() => p.onMoChiTiet('stock')} title="Tồn kho theo ảnh chụp gần ngày xem nhất. Bấm để xem theo công trình"
              className={`group flex flex-col rounded-2xl border p-5 text-left transition hover:shadow-md focus:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 ${m.nen}`}>
              <span className="flex items-start gap-3">
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${m.o}`}><m.Icon size={20} aria-hidden /></span>
                <span className={`min-w-0 flex-1 self-center text-lg font-bold uppercase tracking-wide ${m.chu}`}>6. Tồn kho</span>
                <Eye size={17} className="shrink-0 text-slate-400 group-hover:text-slate-700" aria-hidden />
              </span>
              <span className="mt-4 text-sm font-semibold uppercase tracking-wider text-slate-600">Dữ liệu ngày: {ngayDu(p.tonNgay)}</span>
              <span className="whitespace-nowrap text-[3.25rem] font-bold leading-tight tabular-nums text-slate-900">
                {giaTri(p.tonKho, p.tonKho)}<span className="ml-2 text-xl font-medium text-slate-500">{dem ? 'items' : 'tỷ'}</span>
              </span>
              <span className="text-base text-slate-600">
                {dem ? chenh(p.tonKho, p.tonCuoiThangTruoc.count, 'so', `cuối T${thangTruoc}`, true) : chenh(p.tonKho, p.tonCuoiThangTruoc.value, 'pt', `cuối T${thangTruoc}`, true)}
              </span>
              <span className="mt-4 flex flex-col gap-1 border-t border-black/5 pt-3">
                <span className="flex items-baseline justify-between gap-2">
                  <span className="min-w-0 text-xs font-semibold uppercase leading-tight text-slate-500">Tồn tháng {thangTruoc} ({ngayDu(cuoi)})</span>
                  <span className="shrink-0 whitespace-nowrap text-2xl font-semibold tabular-nums text-slate-600">{giaTri(p.tonCuoiThangTruoc.count, p.tonCuoiThangTruoc.value)} {dem ? 'items' : 'tỷ'}</span>
                </span>
              </span>
            </button>
          );
        })()}
      </div>

      {/* Nhập kho mỗi ngày — thẻ riêng dưới 6 thẻ (người dùng 19/11/2026) */}
      <div className="rounded-2xl border border-slate-200 bg-white px-4 py-4 sm:px-5 lg:p-6">
        <div className="flex flex-wrap items-start gap-3">
          <div className="min-w-0 flex-1">
            <p className="text-base font-semibold text-slate-900">Nhập kho mỗi ngày (tỷ)</p>
            {tuanChon && (
              <p className="mt-0.5 flex flex-wrap items-center gap-x-1 text-sm text-slate-600">
                <b className="font-semibold text-slate-900">Tuần {tuanChon.tuan}</b> ({ngayNgan(tuanChon.tu)}–{ngayNgan(tuanChon.den)}) ·
                Mục tiêu <b className="font-semibold text-slate-900">{formatTy(mucTuan)}</b> · TH <b className="font-semibold text-slate-900">{formatTy(thTuan)}</b>
                {mucTuan > 0 && <> · <b className={`font-semibold ${mauTyLe((thTuan / mucTuan) * 100).chu}`}>{Math.round((thTuan / mucTuan) * 100)}%</b></>}
                <button type="button" onClick={() => setTuanChon(null)} className="ml-1 rounded-full border border-slate-300 px-2 text-sm text-slate-700 hover:bg-slate-50">✕ Bỏ chọn</button>
              </p>
            )}
          </div>
          <span className="flex flex-wrap items-center gap-2">
            <DashboardFilter label={NHAN_KHU_VUC_SX} options={dsXuong} selectedValues={locXuong} onChange={setLocXuong}
              emptyLabel="Tất cả" onClearAll={() => setLocXuong([])} />
            <DashboardFilter label="Công trình" options={dsCt} selectedValues={locCt} onChange={setLocCt}
              emptyLabel="Tất cả" onClearAll={() => setLocCt([])} />
            {locDangBat && <button type="button" onClick={() => { setLocXuong([]); setLocCt([]); }} className="text-sm text-slate-600 underline hover:text-slate-900">Bỏ lọc</button>}
            {locDangBat && !nkLoc && <span className="text-sm text-slate-500">đang tải…</span>}
          </span>
        </div>
        {khLoc && !khLoc.coKh && (
          <p className="mt-1 text-sm font-medium text-amber-700">Không có KH theo công trình</p>
        )}
        <div className="mt-3 flex flex-col gap-4 lg:flex-row">
          <div className="h-[26rem] min-w-0 flex-1">
          {duLieu.length === 0 ? (
            <div className="flex h-full items-center justify-center text-base text-slate-500">Chưa có số liệu</div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={duLieuVe} margin={{ top: 32, right: 12, left: -8, bottom: 0 }} barCategoryGap="22%" barGap={2}>
                <CartesianGrid vertical={false} stroke="#eef0f3" />
                <XAxis dataKey="ten" tickLine={false} axisLine={{ stroke: '#d5d9e0' }} interval={duLieu.length > 16 ? 1 : 0} height={42}
                  tick={({ x, y, payload, index }: { x: number; y: number; payload: { value: string }; index: number }) => {
                    // Ngày + thứ trong tuần (CN tô đỏ nhạt)
                    const d = parseVNDate(duLieuVe[index]?.ngay ?? '');
                    const thu = d ? (d.getDay() === 0 ? 'CN' : `T${d.getDay() + 1}`) : '';
                    return (
                      <g transform={`translate(${x},${y})`}>
                        <text dy={14} textAnchor="middle" fontSize={14} fontWeight={600} fill="#334155">{payload.value}</text>
                        <text dy={30} textAnchor="middle" fontSize={12} fill={thu === 'CN' ? '#dc2626' : '#64748b'}>{thu}</text>
                      </g>
                    );
                  }} />
                <YAxis tickLine={false} axisLine={false} tick={{ fontSize: 13, fill: '#64748b' }} width={44}
                  domain={[0, (m: number) => Math.ceil(Math.max(m, canMoiNgay, mucKhThang) * 1.18)]} allowDecimals={false} />
                <Tooltip cursor={{ fill: '#f5f6f8' }}
                  formatter={(v: number, k: string) => (v > 0 ? [`${formatTy(v)} tỷ`, k === 'de' ? 'Đề xuất (để đạt KH)' : k === 'kh' ? 'Kế hoạch ngày (KH tuần)' : 'Nhập kho'] : [null, null]) as [string, string]}
                  labelFormatter={(_, pl) => (pl?.[0]?.payload?.ngay ? ngayNgan(parseVNDate(pl[0].payload.ngay) ?? new Date()) : '')}
                  contentStyle={{ borderRadius: 8, border: '1px solid #e2e8f0' }} />
                {vungHong && <ReferenceArea y1={mucKhThang} y2={canMoiNgay} fill="#fef2f2" fillOpacity={0.9} ifOverflow="extendDomain" />}
                {canMoiNgay > 0 && <ReferenceLine y={canMoiNgay} stroke="#dc2626" strokeWidth={2} strokeDasharray="7 4" />}
                {!tuanChon && mucKhThang > 0 && <ReferenceLine y={mucKhThang} stroke="#059669" strokeWidth={2} strokeDasharray="10 4" />}
                {binhQuan > 0 && <ReferenceLine y={binhQuan} stroke="#2563eb" strokeOpacity={0.7} strokeWidth={1.5} strokeDasharray="2 3" />}
                {/* Kế hoạch ngày: cột xanh dương nhạt, bên trái cột nhập kho cùng ngày */}
                {coKhNgay && (
                  <Bar dataKey="kh" radius={[6, 6, 0, 0]} maxBarSize={40} isAnimationActive={false} fill="#dbeafe" stroke="#2563eb" strokeWidth={1.2}>
                    <LabelList dataKey="kh" content={(lp: { x?: number | string; y?: number | string; width?: number | string; value?: number | string }) => {
                      const v = Number(lp.value);
                      if (!(v > 0)) return null;
                      return <text x={Number(lp.x) + Number(lp.width) / 2} y={Number(lp.y) - 6} textAnchor="middle" fontSize={14} fontWeight={600} fill="#1d4ed8">{formatTy(v)}</text>;
                    }} />
                  </Bar>
                )}
                <Bar dataKey="v" stackId="nk" radius={[6, 6, 0, 0]} maxBarSize={56} isAnimationActive={false}>
                  {duLieu.map((d, i) => <Cell key={d.ngay} fill={!(nguongNgay(i) > 0) ? '#3b82f6' : d.v >= nguongNgay(i) ? '#12805c' : '#e8484d'} />)}
                  <LabelList dataKey="v" content={(lp: { x?: number | string; y?: number | string; width?: number | string; value?: number | string; index?: number }) => {
                    if (duLieu[lp.index ?? -1]?.de > 0) return null; // ngày đề xuất: nhãn nằm trên cột đề xuất
                    const x = Number(lp.x) + Number(lp.width) / 2, y = Number(lp.y), v = Number(lp.value);
                    return v > 0
                      ? <text x={x} y={y - 7} textAnchor="middle" fontSize={16} fontWeight={700} fill="#16181d">{formatTy(v)}</text>
                      : <text x={x} y={y - 6} textAnchor="middle" fontSize={13} fill="#8a90a0">chưa có số</text>;
                  }} />
                </Bar>
                {/* Đề xuất: ngày chưa tới — cần nhập bao nhiêu mỗi ngày để đạt KH (khung nét đứt, nền nhạt) */}
                <Bar dataKey="de" stackId="nk" radius={[6, 6, 0, 0]} maxBarSize={56} isAnimationActive={false}
                  fill="#f1f5f9" stroke="#94a3b8" strokeDasharray="4 3" strokeWidth={1.2}>
                  <LabelList dataKey="de" content={(lp: { x?: number | string; y?: number | string; width?: number | string; value?: number | string; index?: number }) => {
                    const v = Number(lp.value);
                    // Các ngày đề xuất cùng 1 mức => chỉ ghi số ở cột đầu (đỡ rối)
                    if (!(v > 0) || (lp.index ?? 0) !== duLieu.findIndex(d => d.de > 0)) return null;
                    return <text x={Number(lp.x) + Number(lp.width) / 2} y={Number(lp.y) - 6} textAnchor="middle" fontSize={14} fontWeight={600} fill="#64748b">{formatTy(v)}</text>;
                  }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
          </div>
          {/* Tóm tắt các đường ngang — người dùng 19/11/2026 "người mới khó hiểu": mỗi số có mẫu nét giống đường trên
              biểu đồ + nhãn nói rõ ý nghĩa + 1 dòng chữ nhỏ giải thích */}
          <div className="flex shrink-0 flex-wrap gap-x-6 gap-y-4 lg:w-64 lg:flex-col lg:justify-center">
            {(() => {
              const net = (mau: string, dash: string) => (
                <svg width="28" height="8" className="mt-2 shrink-0" aria-hidden><line x1="0" y1="4" x2="28" y2="4" stroke={mau} strokeWidth="2.5" strokeDasharray={dash} /></svg>
              );
              // Bỏ dòng giải thích (người dùng 19/11/2026) — giữ lại trong chú thích khi rê chuột
              const dong = (mau: string, dash: string, so: string, chuSo: string, nhan: string, giai: string) => (
                <div className="flex items-start gap-2.5" title={giai}>
                  {net(mau, dash)}
                  <div className="min-w-0">
                    <p className="leading-tight"><b className={`text-2xl tabular-nums ${chuSo}`}>{so}</b> <span className="text-sm text-slate-500">tỷ/ngày</span></p>
                    <p className="text-sm font-semibold text-slate-800">{nhan}</p>
                  </div>
                </div>
              );
              return (<>
                {canMoiNgay > 0 && dong('#dc2626', '7 4', formatTy(canMoiNgay), 'text-red-600',
                  // Mức "Cần" = phần còn thiếu của kỳ đang xem (nút Năm / Tháng) ÷ ngày còn lại => ghi đúng KH năm / tháng (20/11/2026)
                  tuanChon ? 'Cần nhập để đạt mục tiêu tuần' : `Cần nhập để đạt ${tenKh}`,
                  'Phần còn thiếu ÷ số ngày còn lại')}
                {binhQuan > 0 && dong('#2563eb', '2 3', formatTy(binhQuan), 'text-blue-600',
                  'Đã nhập trung bình', `${nkCoSo.length} ngày đã có số`)}
                {!tuanChon && mucKhThang > 0 && dong('#059669', '10 4', formatTy(mucKhThang), 'text-emerald-700',
                  `${tenKhThang(thangKh, khThangKq.nguon)} chia đều`,
                  `${formatTy(khThang)} tỷ ÷ ngày làm việc${LAM_CHU_NHAT ? ' (cả CN)' : ''}`)}
              </>);
            })()}
          </div>
        </div>
        {(nguongDat > 0 || coKhNgay || coDeXuat) && (
          <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm font-medium text-slate-700">
            {(nguongDat > 0 || coKhNgay) && <span className="inline-flex items-center gap-1.5" title={coKhNgay ? 'So với KH ngày của chính ngày đó (ngày không có KH ngày: so với đường KH tháng / ngày)' : undefined}><i className="h-3 w-3 rounded-sm bg-[#12805c]" />{coKhNgay ? 'Đạt KH ngày' : 'Đạt'}</span>}
            {(nguongDat > 0 || coKhNgay) && <span className="inline-flex items-center gap-1.5"><i className="h-3 w-3 rounded-sm bg-[#e8484d]" />{coKhNgay ? 'Dưới KH ngày' : 'Dưới mức'}</span>}
            {coKhNgay && <span className="inline-flex items-center gap-1.5" title="Kế hoạch tuần (bảng KHSX) theo ngày kế hoạch nhập kho, theo xưởng / công trình đang lọc"><i className="h-3 w-3 rounded-sm border border-blue-600 bg-blue-100" />KH ngày</span>}
            {coDeXuat && <span className="inline-flex items-center gap-1.5"><i className="h-3 w-3 rounded-sm border border-dashed border-slate-400 bg-slate-100" />Đề xuất</span>}
          </div>
        )}
      </div>
    </div>
  );
};
