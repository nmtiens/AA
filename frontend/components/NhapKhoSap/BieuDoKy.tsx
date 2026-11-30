import React, { useState } from 'react';
import { Bar, CartesianGrid, Cell, ComposedChart, LabelList, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fmtTy } from '../../utils/format';
import { Cham } from './BieuDoDoiChieu';
import { fmtTien, MAU_APP, THANG_EN, XANH } from './xuLyBieuDo';

// Kho so với SAP theo tháng hoặc theo năm, cùng kiểu biểu đồ với "Theo ngày": luỹ kế (2 đường) hoặc từng kỳ (cột đôi)
// (người dùng 28/11/2026: "biểu đồ chạy theo ngày tháng năm luôn"). Số cả công ty, tới ngày so của từng tháng.

export interface MucKy { thang: string; app: number; sap: number | null; huy: number }
interface Diem { nhan: string; nam: string; app: number; sap: number; lkApp: number; lkSap: number; /** Điểm cuối của năm (ghi số) */ cuoiNam: boolean }
const fmtTruc = (v: number) => (v / 1000).toLocaleString('en-US', { maximumFractionDigits: 0 });

/** Gộp các tháng đã có tiền SAP theo tháng / năm, xếp theo thời gian, kèm luỹ kế (triệu).
 *  Theo tháng: luỹ kế tính lại từ tháng 1 mỗi năm (người dùng 28/11/2026, đã có 2025 + 2026) */
export const dungKy = (ky: MucKy[], theo: 'thang' | 'nam'): Diem[] => {
  const co = ky.filter(t => t.sap !== null).sort((a, b) => a.thang.localeCompare(b.thang));
  const nhieuNam = new Set(co.map(t => t.thang.slice(0, 4))).size > 1;
  const m = new Map<string, Diem>();
  for (const t of co) {
    const k = theo === 'nam' ? t.thang.slice(0, 4) : t.thang;
    const nhan = theo === 'nam' ? k : `${THANG_EN[Number(t.thang.slice(5)) - 1]}${nhieuNam ? ` ${t.thang.slice(2, 4)}` : ''}`;
    const d = m.get(k) ?? { nhan, nam: t.thang.slice(0, 4), app: 0, sap: 0, lkApp: 0, lkSap: 0, cuoiNam: false };
    d.app += t.app;
    d.sap += t.sap ?? 0;
    m.set(k, d);
  }
  let a = 0, s = 0, namTruoc = '';
  const ds = [...m.values()].map(d => {
    if (theo === 'thang' && d.nam !== namTruoc) { a = 0; s = 0; }
    namTruoc = d.nam;
    a += d.app; s += d.sap;
    return { ...d, lkApp: a, lkSap: s };
  });
  return ds.map((d, i) => ({ ...d, cuoiNam: theo === 'nam' || i === ds.length - 1 || ds[i + 1].nam !== d.nam }));
};

// --- A. So cùng kỳ: mỗi năm 1 đường trên trục Jan–Dec (người dùng 30/11/2026) ---------------------------------
const NET = ['0', '6 4', '2 3', '8 3 2 3'];
const pt = (moi: number, cu: number) => (cu > 0 ? `${moi >= cu ? '+' : '−'}${Math.abs(((moi - cu) / cu) * 100).toFixed(0)}%` : '');
const thangCua = (d: Diem) => THANG_EN.indexOf(d.nhan.slice(0, 3));

const CungKy = ({ ds }: { ds: Diem[] }) => {
  // Bố cục lại (người dùng 30/11/2026): 2 ô tóm tắt tăng trưởng + 2 biểu đồ riêng Kho / SAP, mỗi biểu đồ năm mới nét liền, năm trước nét đứt nhạt
  const cacNam = [...new Set(ds.map(d => d.nam))].sort();
  const moi = cacNam[cacNam.length - 1], cu = cacNam.length > 1 ? cacNam[cacNam.length - 2] : undefined;
  const rows = THANG_EN.map((t, i) => {
    const r: Record<string, string | number | null> = { nhan: t };
    for (const n of cacNam) {
      const d = ds.find(x => x.nam === n && thangCua(x) === i);
      r[`a${n}`] = d ? d.app : null;
      r[`s${n}`] = d ? d.sap : null;
    }
    return r;
  });
  // Cùng kỳ: các tháng năm mới đã có, so với đúng các tháng đó của năm trước
  const thangMoi = ds.filter(d => d.nam === moi).map(thangCua);
  const ky = `${THANG_EN[Math.min(...thangMoi)]}–${THANG_EN[Math.max(...thangMoi)]}`;
  const tong = (n: string | undefined, k: 'app' | 'sap') => ds.filter(d => d.nam === n && thangMoi.includes(thangCua(d))).reduce((x, d) => x + d[k], 0);
  const cacKhoi = [
    { k: 'a' as const, ten: 'Kho', mau: MAU_APP, chu: 'text-teal-700', nen: 'border-teal-200 bg-teal-50', khoa: 'app' as const },
    { k: 's' as const, ten: 'SAP', mau: XANH, chu: 'text-slate-700', nen: 'border-slate-200 bg-slate-50', khoa: 'sap' as const },
  ];
  const namVe = [...cacNam].reverse();
  return (
    <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
      {cacKhoi.map(b => {
        const c = cu ? tong(cu, b.khoa) : 0, m = tong(moi, b.khoa);
        return (
          <div key={b.k} className="min-w-0 rounded-xl border border-slate-200 p-3">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div className={`rounded-lg border-2 px-4 py-2 ${b.nen}`}>
                <p className="text-sm font-semibold text-slate-700">{b.ten} · {ky} {moi}{cu ? ` so với ${ky} ${cu}` : ''}</p>
                <p className="flex flex-wrap items-baseline gap-x-2 tabular-nums">
                  {cu && <span className="text-lg text-slate-500">{fmtTy(c)} →</span>}
                  <b className={`text-3xl ${b.chu}`}>{fmtTy(m)}</b>
                  {cu && <b className={`text-2xl ${m >= c ? 'text-teal-800' : 'text-slate-900'}`}>{pt(m, c)}</b>}
                </p>
              </div>
            </div>
            <div style={{ height: 320 }}>
              <ResponsiveContainer width="100%" height="100%">
                <ComposedChart data={rows} margin={{ top: 16, right: 20, bottom: 4, left: 4 }}>
                  <CartesianGrid vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="nhan" tickLine={false} axisLine={{ stroke: '#cbd5e1' }} tick={{ fontSize: 14, fill: '#334155', fontWeight: 600 }} interval={0} padding={{ left: 12, right: 12 }} />
                  <YAxis width={44} tickLine={false} axisLine={false} tick={{ fontSize: 13, fill: '#475569' }} tickFormatter={fmtTruc} />
                  <Tooltip cursor={{ stroke: '#cbd5e1' }} content={({ active, payload }) => {
                    const r = active ? payload?.[0]?.payload as Record<string, number | string | null> | undefined : undefined;
                    if (!r) return null;
                    const vm = r[`${b.k}${moi}`], vc = cu ? r[`${b.k}${cu}`] : null;
                    return (
                      <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 shadow-md">
                        <p className="font-semibold text-slate-900">{b.ten} · {String(r.nhan)} (tỷ)</p>
                        {namVe.map(n => <p key={n}>{n}: <b>{r[`${b.k}${n}`] == null ? '–' : fmtTy(Number(r[`${b.k}${n}`]))}</b></p>)}
                        {vm != null && vc != null && <p>So cùng kỳ: <b>{pt(Number(vm), Number(vc))}</b></p>}
                      </div>
                    );
                  }} />
                  {namVe.map((n, i) => (
                    <Line key={n} dataKey={`${b.k}${n}`} name={`${b.ten} ${n}`} stroke={b.mau} strokeWidth={i ? 2.5 : 3.5} strokeDasharray={NET[i % NET.length]}
                      strokeOpacity={i ? 0.55 : 1} dot={{ r: i ? 3 : 4, fill: b.mau, fillOpacity: i ? 0.55 : 1 }} isAnimationActive={false} />
                  ))}
                </ComposedChart>
              </ResponsiveContainer>
            </div>
            {/* Chú thích năm dưới biểu đồ, ở giữa, to rõ (người dùng 30/11/2026) */}
            <p className="mt-2 flex items-center justify-center gap-10 text-lg font-bold text-slate-800">
              {namVe.map((n, i) => (
                <span key={n} className="inline-flex items-center gap-2.5">
                  <svg width="44" height="12" aria-hidden><line x1="0" y1="6" x2="44" y2="6" stroke={b.mau} strokeOpacity={i ? 0.6 : 1} strokeWidth="5" strokeDasharray={i ? '8 5' : '0'} strokeLinecap="round" /></svg>
                  {b.ten} {n}
                </span>
              ))}
            </p>
          </div>
        );
      })}
    </div>
  );
};

// --- B. Chênh Kho − SAP từng tháng: cột dương (Kho nhiều hơn) / âm (SAP nhiều hơn) ------------------------------
interface NhanP { x?: number | string; y?: number | string; width?: number | string; height?: number | string; index?: number }
const Chenh = ({ ds }: { ds: Diem[] }) => {
  const rows = ds.map(d => ({ ...d, chenh: d.app - d.sap }));
  const NhanChenh = ({ x = 0, y = 0, width = 0, height = 0, index = 0 }: NhanP) => {
    const r = rows[index];
    if (!r || Math.abs(r.chenh) < 50) return <g />;
    const am = r.chenh < 0, cx = Number(x) + Number(width) / 2, y0 = Number(y), h = Number(height);
    // Ghi số ở đầu cột xa trục 0
    const yNhan = am ? Math.max(y0, y0 + h) + 16 : Math.min(y0, y0 + h) - 8;
    return <text x={cx} y={yNhan} textAnchor="middle" fontSize={13} fontWeight={800} fill={am ? '#334155' : '#0f766e'}>{am ? '−' : '+'}{fmtTy(Math.abs(r.chenh))}</text>;
  };
  return (
    <>
      <div style={{ height: 400 }}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={rows} margin={{ top: 28, right: 16, bottom: 8, left: 8 }} barCategoryGap="18%">
            <CartesianGrid vertical={false} stroke="#e2e8f0" />
            <XAxis dataKey="nhan" tickLine={false} axisLine={false} tick={{ fontSize: 13, fill: '#334155', fontWeight: 600 }} interval={0} />
            <YAxis width={52} tickLine={false} axisLine={false} tick={{ fontSize: 14, fill: '#475569' }} tickFormatter={fmtTruc} />
            <ReferenceLine y={0} stroke="#94a3b8" />
            <Tooltip cursor={{ fill: '#f1f5f9' }} content={({ active, payload }) => {
              const r = active ? payload?.[0]?.payload as (Diem & { chenh: number }) | undefined : undefined;
              return r ? (
                <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 shadow-md">
                  <p className="font-semibold text-slate-900">{r.nhan}</p>
                  <p>Kho <b>{fmtTien(r.app)}</b> · SAP <b>{fmtTien(r.sap)}</b></p>
                  <p>{r.chenh >= 0 ? 'Kho nhiều hơn' : 'SAP nhiều hơn'} <b>{fmtTien(Math.abs(r.chenh))}</b>{r.sap > 0 ? ` (${((Math.abs(r.chenh) / r.sap) * 100).toFixed(0)}% so với SAP)` : ''}</p>
                </div>
              ) : null;
            }} />
            <Bar dataKey="chenh" radius={[4, 4, 4, 4]} maxBarSize={44} isAnimationActive={false}>
              {rows.map(r => <Cell key={r.nhan} fill={r.chenh >= 0 ? MAU_APP : '#64748b'} />)}
              <LabelList content={NhanChenh as never} />
            </Bar>
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      {/* Chú thích dưới biểu đồ, ở giữa, to rõ (người dùng 30/11/2026) */}
      <p className="mt-3 flex items-center justify-center gap-10 text-lg font-bold text-slate-800">
        <span className="inline-flex items-center gap-2.5"><span className="h-5 w-5 rounded-md" style={{ background: MAU_APP }} />Kho nhiều hơn SAP</span>
        <span className="inline-flex items-center gap-2.5"><span className="h-5 w-5 rounded-md" style={{ background: '#64748b' }} />SAP nhiều hơn Kho</span>
      </p>
    </>
  );
};

type Kieu = 'tung' | 'luyKe' | 'cungKy' | 'chenh';
export const BieuDoKy = ({ ky, theo, dangLoc }: { ky: MucKy[]; theo: 'thang' | 'nam'; dangLoc: boolean }) => {
  const [chonKieu, setKieu] = useState<Kieu>('luyKe');
  // So cùng kỳ / chênh từng tháng chỉ có ở Theo tháng
  const kieu: Kieu = theo === 'nam' && (chonKieu === 'cungKy' || chonKieu === 'chenh') ? 'luyKe' : chonKieu;
  const ds = dungKy(ky, theo);
  const cuoi = ds.at(-1);
  const tenKy = theo === 'nam' ? 'năm' : 'tháng';
  if (!cuoi) return <p className="py-6 text-center text-sm text-slate-500">Chưa có tháng nào có tiền SAP.</p>;
  const tongA = ds.reduce((x, d) => x + d.app, 0), tongS = ds.reduce((x, d) => x + d.sap, 0), ch = tongA - tongS;
  const kA = kieu === 'luyKe' ? 'lkApp' : 'app', kS = kieu === 'luyKe' ? 'lkSap' : 'sap';
  const cacNam = theo === 'nam' ? ['tat-ca'] : [...new Set(ds.map(d => d.nam))];
  // Luỹ kế: chỉ ghi số ở tháng cuối mỗi năm; từng tháng: ghi số khi ít cột (nhiều cột thì xem bằng di chuột)
  const ghiSo = (d: Diem) => (kieu === 'luyKe' ? d.cuoiNam : ds.length <= 13);
  const nhanSo = (khoa: 'app' | 'sap' | 'lkApp' | 'lkSap', mau: string, duoi: boolean, nam?: string) => {
    const NhanSo = ({ x = 0, y = 0, width = 0, index = 0 }: { x?: number | string; y?: number | string; width?: number | string; index?: number }) => {
      const d = ds[index];
      if (!d || !ghiSo(d) || (nam && theo === 'thang' && d.nam !== nam)) return <g />;
      const cx = Number(x) + Number(width) / 2;
      return (
        // Luỹ kế: đường cao hơn ghi số phía trên, đường thấp hơn ghi phía dưới (không chồng nhau)
        <text x={cx} y={Number(y) + ((kieu === 'luyKe' ? (khoa === 'lkApp' ? d.lkApp < d.lkSap : d.lkSap <= d.lkApp) : duoi) ? 24 : -12)} textAnchor="middle" fontSize={15} fontWeight={800} fill={mau} stroke="#fff" strokeWidth={3} paintOrder="stroke">
          {kieu === 'luyKe' ? `${d.nhan}: ` : ''}{fmtTy(d[khoa])}
        </text>
      );
    };
    return NhanSo;
  };
  return (
    <>
      {/* So cùng kỳ có ô tóm tắt riêng */}
      {kieu !== 'cungKy' && <div className="mb-3 flex flex-wrap items-stretch gap-2.5 text-base">
        <span className="self-center pr-1 font-semibold text-slate-600">Cộng {ds.length} {tenKy} ({ds[0].nhan}{ds.length > 1 ? ` – ${cuoi.nhan}` : ''}):</span>
        <span className="rounded-lg bg-teal-50 px-4 py-2"><span className="text-slate-600">Kho </span><b className="text-2xl tabular-nums text-teal-700">{fmtTy(tongA)}</b></span>
        <span className="rounded-lg bg-slate-50 px-4 py-2"><span className="text-slate-600">SAP </span><b className="text-2xl tabular-nums text-slate-700">{fmtTy(tongS)}</b></span>
        <span className={`rounded-lg px-4 py-2 ${ch > 0 ? 'bg-teal-50 text-teal-800' : 'bg-slate-100 text-slate-800'}`}>
          {ch > 0 ? 'Kho nhiều hơn' : 'SAP nhiều hơn'} <b className="text-2xl tabular-nums">{fmtTy(Math.abs(ch))}</b> tỷ
        </span>
        {dangLoc && <span className="self-center text-sm text-slate-500">Cả công ty, không theo bộ lọc</span>}
      </div>}
      <div className="mb-1 flex items-center justify-between gap-2">
        {kieu === 'tung' || kieu === 'luyKe' ? (
          <p className="flex gap-4 text-base font-semibold text-slate-700">
            <span className="inline-flex items-center gap-1.5"><Cham mau={MAU_APP} />Kho</span>
            <span className="inline-flex items-center gap-1.5"><Cham mau={XANH} />SAP</span>
          </p>
        ) : <span />}
        <div className="inline-flex overflow-hidden rounded-lg border border-slate-300" role="group" aria-label="Kiểu">
          {([['tung', `Từng ${tenKy}`], ['luyKe', 'Luỹ kế'], ...(theo === 'thang' ? [['cungKy', 'So cùng kỳ'], ['chenh', 'Chênh từng tháng']] : [])] as [Kieu, string][]).map(([k, l]) => (
            <button key={k} type="button" aria-pressed={kieu === k} onClick={() => setKieu(k)}
              className={`px-3.5 py-1.5 text-sm font-semibold ${kieu === k ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}>{l}</button>
          ))}
        </div>
      </div>
      {kieu === 'cungKy' ? <CungKy ds={ds} /> : kieu === 'chenh' ? <Chenh ds={ds} /> : (
      <div style={{ height: 400 }} role="img" aria-label={ds.map(d => `${d.nhan}: Kho ${fmtTien(d[kA])}, SAP ${fmtTien(d[kS])}`).join('; ')}>
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={ds} margin={{ top: 32, right: 72, bottom: 20, left: 24 }} barGap={2} barCategoryGap={theo === 'nam' ? '40%' : '22%'}>
            <CartesianGrid vertical={false} stroke="#e2e8f0" />
            <XAxis dataKey="nhan" tickLine={false} axisLine={{ stroke: '#cbd5e1' }} tick={{ fontSize: 15, fill: '#334155', fontWeight: 600 }} interval={0} />
            <YAxis width={52} tickLine={false} axisLine={false} tick={{ fontSize: 14, fill: '#475569' }} tickFormatter={fmtTruc} />
            <Tooltip cursor={{ fill: '#f1f5f9' }} content={({ active, payload }) => {
              const d = active ? payload?.[0]?.payload as Diem | undefined : undefined;
              return d ? (
                <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 shadow-md">
                  <p className="font-semibold text-slate-900">{d.nhan}</p>
                  <p>Kho: <b>{fmtTien(d.app)}</b> · luỹ kế{theo === 'thang' ? ' từ đầu năm' : ''} <b>{fmtTien(d.lkApp)}</b></p>
                  <p>SAP: <b>{fmtTien(d.sap)}</b> · luỹ kế{theo === 'thang' ? ' từ đầu năm' : ''} <b>{fmtTien(d.lkSap)}</b></p>
                  <p>Chênh (Kho − SAP): <b>{fmtTien(d[kA] - d[kS])}</b></p>
                </div>
              ) : null;
            }} />
            {kieu === 'luyKe' ? cacNam.flatMap(n => [
              // Mỗi năm một đoạn riêng (luỹ kế tính lại từ tháng 1), không nối qua năm
              <Line key={`a${n}`} dataKey={(d: Diem) => (theo === 'nam' || d.nam === n ? d.lkApp : null)} name="Kho" stroke={MAU_APP} strokeWidth={3} dot={{ r: 4, fill: MAU_APP }} isAnimationActive={false}>
                <LabelList content={nhanSo('lkApp', '#0f766e', false, n) as never} />
              </Line>,
              <Line key={`s${n}`} dataKey={(d: Diem) => (theo === 'nam' || d.nam === n ? d.lkSap : null)} name="SAP" stroke={XANH} strokeWidth={3} dot={{ r: 4, fill: XANH }} isAnimationActive={false}>
                <LabelList content={nhanSo('lkSap', '#334155', true, n) as never} />
              </Line>,
            ]) : [
              <Bar key="a" dataKey="app" name="Kho" fill={MAU_APP} radius={[4, 4, 0, 0]} maxBarSize={48} isAnimationActive={false}>
                <LabelList dataKey="app" content={nhanSo('app', '#0f766e', false) as never} />
              </Bar>,
              <Bar key="s" dataKey="sap" name="SAP" fill={XANH} radius={[4, 4, 0, 0]} maxBarSize={48} isAnimationActive={false}>
                <LabelList dataKey="sap" content={nhanSo('sap', '#334155', false) as never} />
              </Bar>,
            ]}
          </ComposedChart>
        </ResponsiveContainer>
      </div>
      )}
    </>
  );
};
