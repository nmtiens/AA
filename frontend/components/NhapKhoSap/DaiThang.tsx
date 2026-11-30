import React, { useEffect, useRef } from 'react';
import type { TongThang } from '../../services/nhapKhoSapApi';
import { fmtInt } from '../../utils/format';
import { The } from './BieuDoDoiChieu';
import { fmtTien, MAU_APP, THANG_EN, XANH } from './xuLyBieuDo';
import { chuDau, fmtTyDau, soThang } from './xuLyCau';
import { demLoc } from './xuLyTheoThang';

// Dải tháng đã nạp: 2 cột song song Kho / SAP cùng thang từ 0 (cắt cùng ngày chốt), số tiền ghi trên đỉnh từng cột,
// dưới là ô chênh Kho − SAP có màu (người dùng 26/11/2026: cần thấy rõ Kho với SAP qua các tháng). Bấm để chọn tháng.
const CAO = 190;

export const DaiThang = ({ thangCo, ds, thang, den, dangLoc, onChon }: {
  thangCo: string[]; /** Tổng các tháng đã nạp (mọi năm) */ ds: TongThang[]; thang: string; /** Ngày 'so tới' của tháng đang xem (yyyy-mm-dd) */ den: string; /** Đang lọc xưởng / công trình / tìm: dải vẫn là cả tháng */ dangLoc: boolean; onChon: (t: string) => void;
}) => {
  // Chỉ hiện các tháng của năm đang xem; đổi năm bằng nút năm (người dùng 30/11/2026)
  const cacNam = [...new Set(thangCo.map(k => k.slice(0, 4)))].sort();
  const so = [...thangCo].filter(k => k.startsWith(thang.slice(0, 4))).sort().map(k => {
    const t = ds.find(x => x.thang === k);
    return { k, t, ...(t ? soThang(t) : { app: 0, sap: null, chenh: null, appDu: 0, sapDu: null }) };
  });
  const max = Math.max(1, ...so.flatMap(x => [x.appDu, x.sapDu ?? 0]));
  // Tháng chưa trọn (người dùng 26/11/2026): tháng đang xem có ngày so trước cuối tháng, hoặc tháng mới nhất còn đang chạy
  const homNay = new Date(), ymNay = `${homNay.getFullYear()}-${String(homNay.getMonth() + 1).padStart(2, '0')}`;
  const cuoiThang = (k: string) => new Date(Number(k.slice(0, 4)), Number(k.slice(5)), 0).getDate();
  const kMoi = so.at(-1)?.k;
  const dangChay = (k: string) => (k === thang && den.startsWith(k) && Number(den.slice(8, 10)) < cuoiThang(k)) || (k === kMoi && k >= ymNay);
  // Cả năm: cộng các tháng cùng năm với tháng đang xem có cả tiền SAP
  const nam = thang.slice(0, 4), trongNam = so.filter(x => x.k.startsWith(nam) && x.t && x.sap !== null);
  const caNam = trongNam.reduce((a, x) => ({
    app: a.app + x.app, sap: a.sap + (x.sap ?? 0), appDu: a.appDu + x.appDu, sapDu: a.sapDu + (x.sapDu ?? 0),
  }), { app: 0, sap: 0, appDu: 0, sapDu: 0 });
  // Số hiện tại (người dùng 30/11/2026): cột và ô Kho / SAP là số mới nhất; chênh vẫn so cùng ngày (tới ngày so)
  const ngayVn = (d?: string | null) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : '');
  const sapMoi = trongNam.at(-1)?.t?.ngaySap ?? null;
  const soToi = (k: string, t?: TongThang) => (t?.ngaySap && den.startsWith(k) && t.ngaySap > den ? t.ngaySap : null);
  const pt = (chenh: number, app: number) => (app > 0 ? ` ${((Math.abs(chenh) / app) * 100).toFixed(0)}%` : '');
  const khung = useRef<HTMLDivElement>(null);
  // Tháng đang chọn luôn nằm trong khung; chỉ cuộn ngang trong thẻ
  useEffect(() => {
    const k = khung.current;
    if (!k) return;
    const dua = () => {
      const o = k.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (!o) return;
      const a = k.getBoundingClientRect(), b = o.getBoundingClientRect();
      if (b.left < a.left) k.scrollLeft += b.left - a.left;
      else if (b.right > a.right) k.scrollLeft += b.right - a.right;
    };
    dua();
    // Đổi bề rộng (xoay iPad, thu menu) cũng không để tháng đang chọn ra ngoài khung
    const ro = new ResizeObserver(dua);
    ro.observe(k);
    return () => ro.disconnect();
  }, [thang, ds]);
  const ty1 = (trieu: number) => (trieu / 1000).toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const cot = (v: number, mau: string, chu: string, mo = false) => (
    <span className="flex w-1/2 max-w-14 flex-col items-center justify-end" style={{ opacity: mo ? 0.55 : 1 }}>
      <span className={`mb-0.5 whitespace-nowrap text-lg font-bold tabular-nums ${chu}`}>{ty1(v)}</span>
      <span className="w-full rounded-t" style={{ height: Math.max(v > 0 ? 2 : 0, (Math.max(0, v) / max) * CAO), background: mau }} />
    </span>
  );
  return (
    <The tieuDe={`Các tháng năm ${thang.slice(0, 4)} (tỷ đồng)`} phai={(
      <div className="flex flex-wrap items-center gap-3">
        {dangLoc && <p className="text-xs text-slate-500">Cả tháng, không theo bộ lọc</p>}
        {cacNam.length > 1 && (
          <div className="inline-flex overflow-hidden rounded-lg border border-slate-300" role="group" aria-label="Năm">
            {cacNam.map(n => (
              <button key={n} type="button" aria-pressed={thang.startsWith(n)}
                onClick={() => { if (!thang.startsWith(n)) onChon([...thangCo].filter(k => k.startsWith(n)).sort().at(-1)!); }}
                className={`px-3.5 py-1.5 text-sm font-semibold ${thang.startsWith(n) ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}>{n}</button>
            ))}
          </div>
        )}
      </div>
    )}>
      {/* Cả năm: dòng tóm tắt trên đầu, không chen vào hàng cột tháng (người dùng 26/11/2026) */}
      {trongNam.length > 1 && (() => {
        const ch = caNam.app - caNam.sap;
        return (
          // Nổi bật cả năm: 3 ô số lớn Kho / SAP / chênh (người dùng 28/11/2026)
          <div className="mb-4 grid grid-cols-1 gap-3 sm:grid-cols-3" title={`Cộng ${trongNam.length} tháng năm ${nam} đã có tiền SAP`}>
            <div className="rounded-xl border-2 border-teal-200 bg-teal-50 px-5 py-3">
              <p className="text-sm font-semibold text-teal-800">Kho · cả năm {nam} <span className="font-normal text-teal-700">({trongNam.length} tháng)</span></p>
              <p className="mt-1 text-4xl font-extrabold tabular-nums text-teal-700">{ty1(caNam.appDu)}<span className="ml-1.5 text-base font-semibold">tỷ</span></p>
            </div>
            <div className="rounded-xl border-2 border-slate-200 bg-slate-50 px-5 py-3">
              <p className="text-sm font-semibold text-slate-700">SAP · cả năm {nam}{sapMoi && <span className="font-normal text-slate-600"> (tới {ngayVn(sapMoi)})</span>}</p>
              <p className="mt-1 text-4xl font-extrabold tabular-nums text-slate-800">{ty1(caNam.sapDu)}<span className="ml-1.5 text-base font-semibold">tỷ</span></p>
            </div>
            <div className={`rounded-xl border-2 px-5 py-3 ${ch > 0 ? 'border-teal-300 bg-teal-100' : 'border-slate-300 bg-slate-100'}`}>
              <p className={`text-sm font-semibold ${ch > 0 ? 'text-teal-900' : 'text-slate-800'}`} title="So cùng ngày: mỗi tháng cắt Kho và SAP về ngày cả hai đều có số">
                {ch > 0 ? 'Kho nhiều hơn SAP' : 'SAP nhiều hơn Kho'}{den.startsWith(nam) && <span className="font-normal"> (so cùng ngày, tới {ngayVn(den)})</span>}
              </p>
              <p className={`mt-1 text-4xl font-extrabold tabular-nums ${ch > 0 ? 'text-teal-800' : 'text-slate-800'}`}>
                {ty1(Math.abs(ch))}<span className="ml-1.5 text-base font-semibold">tỷ</span><span className="ml-2 text-xl font-bold opacity-80">{pt(ch, caNam.app).trim()}</span>
              </p>
            </div>
          </div>
        );
      })()}
      <div ref={khung} className="overflow-x-auto px-3 py-0.5 custom-scrollbar">
        <div className="grid auto-cols-[minmax(8.5rem,1fr)] grid-flow-col gap-1.5">
          {so.map(({ k, t, app, sap, chenh, appDu, sapDu }) => {
            const sapToi = soToi(k, t);
            const n = Number(k.slice(5)), chon = k === thang;
            const moTa = [
              `Tháng ${n}/${k.slice(0, 4)}`,
              ...(!t ? [] : [
                `Kho hiện tại ${fmtTien(appDu)}`,
                ...(sap === null || chenh === null || sapDu === null ? ['SAP chưa có tiền'] : [
                  `SAP hiện tại ${fmtTien(sapDu)}${sapToi ? ` (tới ${ngayVn(sapToi)})` : ''}`,
                  `So cùng ngày${den.startsWith(k) ? ` tới ${ngayVn(den)}` : ''}: Kho ${fmtTien(app)}, SAP ${fmtTien(sap)}, chênh (Kho − SAP) ${fmtTyDau(chenh)} tỷ`]),
                `Khớp ${fmtInt(demLoc(t.dem, 'khopNhom'))} lệnh, chờ ${fmtInt(demLoc(t.dem, 'cho'))}, phải xử lý ${fmtInt(demLoc(t.dem, 'kiem'))}`,
              ]),
            ];
            return (
              <button key={k} type="button" aria-pressed={chon} aria-label={moTa.join(', ')} title={moTa.join('\n')} onClick={() => onChon(k)}
                className={`flex min-w-0 flex-col items-center rounded-lg px-1.5 pb-2 pt-1.5 ${chon ? 'bg-teal-50 ring-2 ring-inset ring-teal-500' : 'hover:bg-slate-100'}`}>
                <span className="flex w-full max-w-32 items-end justify-center gap-1.5 border-b border-slate-300" style={{ height: CAO + 30 }} aria-hidden>
                  {cot(appDu, MAU_APP, 'text-teal-700', dangChay(k))}{sapDu !== null ? cot(sapDu, XANH, 'text-slate-700', dangChay(k)) : <span className="w-1/2 max-w-14 pb-1 text-center text-sm text-slate-400">chưa có</span>}
                </span>
                <span className={`mt-1.5 text-xl ${chon ? 'font-bold text-slate-900' : 'font-semibold text-slate-700'}`}>{THANG_EN[n - 1]}</span>
                {dangChay(k) && <span className="text-sm font-semibold text-amber-700">{sapToi ? `SAP tới ${ngayVn(sapToi)}` : k === thang && den.startsWith(k) ? `tới ${ngayVn(den)}` : 'chưa trọn tháng'}</span>}
                {sapToi && <span className="text-xs text-slate-500">chênh so tới {ngayVn(den)}</span>}
                <span className={`mt-1.5 rounded-md px-2.5 py-0.5 text-xl font-bold tabular-nums ${chenh === null ? 'text-slate-400'
                  : chenh > 0 ? 'bg-teal-50 text-teal-700' : chenh < 0 ? 'bg-slate-50 text-slate-700' : 'text-slate-600'}`}>{chenh === null ? '—' : chuDau(chenh / 1000, 1)}{chenh !== null && Math.abs(chenh) >= 50 && <span className="ml-1 text-base font-semibold opacity-80">{pt(chenh, app)}</span>}</span>
              </button>
            );
          })}
        </div>
      </div>
      {/* Chú thích ngay dưới các cột, ở giữa, to rõ (người dùng 28/11/2026) */}
      <p className="mt-4 flex items-center justify-center gap-12 text-xl font-bold text-slate-800">
        <span className="inline-flex items-center gap-3"><span className="h-6 w-6 rounded-md" style={{ background: MAU_APP }} />Kho</span>
        <span className="inline-flex items-center gap-3"><span className="h-6 w-6 rounded-md" style={{ background: XANH }} />SAP</span>
      </p>
    </The>
  );
};
