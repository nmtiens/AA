import React, { useState } from 'react';
import { Bar, CartesianGrid, Cell, ComposedChart, LabelList, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fmtTy } from '../../utils/format';
import { Cham } from './BieuDoDoiChieu';
import { fmtTien, MAU_APP, XANH } from './xuLyBieuDo';
import { trongTien, type NgaySoSanh } from './xuLyTheoNgay';

// Kho so với SAP từng ngày (cột đôi) hoặc luỹ kế từ đầu tháng (2 đường). Sau ngày chốt vẽ nhạt / nét đứt. Bấm 1 ngày để lọc bảng.

const KIEU = { tung: 'Từng ngày', luyKe: 'Luỹ kế' } as const;
type Kieu = keyof typeof KIEU;
const fmtTruc = (v: number) => (v / 1000).toLocaleString('en-US', { maximumFractionDigits: 2 });

interface NhanP { x?: string | number; y?: string | number; index?: number }
/** Tổng ở ngày chốt: bên lớn hơn ghi phía trên, bên nhỏ hơn ghi bên phải phía dưới để không đè nhau và đè đường */
const nhanCuoi = (ds: NgaySoSanh[], den: number, ten: 'Kho' | 'SAP', coSap: boolean) => {
  const NhanCuoi = ({ x = 0, y = 0, index }: NhanP) => {
    const d = index === den - 1 ? ds[index] : undefined;
    if (!d) return <g />;
    const tren = !coSap || (ten === 'Kho' ? d.lkApp >= d.lkSap : d.lkSap > d.lkApp);
    // Số nhỏ sát trục: nâng lên để không đè số ngày
    const thap = Math.min(d.lkApp, d.lkSap) < 0.1 * Math.max(d.lkApp, d.lkSap);
    return (
      <text x={Number(x) + (tren ? 4 : 8)} y={Number(y) + (tren ? -10 : thap ? -4 : 16)} textAnchor={tren ? 'end' : 'start'} fontSize={17} fontWeight={800} fill={ten === 'Kho' ? '#0f766e' : '#334155'} stroke="#fff" strokeWidth={3} paintOrder="stroke">
        {ten} {fmtTy(ten === 'Kho' ? d.lkApp : d.lkSap)}
      </text>
    );
  };
  return NhanCuoi;
};

export const BieuDoNgay = ({ ds, coSap, thang, den, chon, onChon }: {
  ds: NgaySoSanh[]; /** false: chưa có tiền SAP, chỉ vẽ Kho */ coSap: boolean; thang: string; den: number; chon: number | null; onChon: (n: number) => void;
}) => {
  const [kieu, setKieu] = useState<Kieu>('luyKe');
  const t = Number(thang.slice(5)), c = ds[den - 1], cuoi = ds.at(-1);
  const moTa = `${KIEU[kieu]} tháng ${t}. Tới ngày ${den}: Kho ${fmtTien(c?.lkApp ?? 0)}`
    + (coSap ? `, SAP ${fmtTien(c?.lkSap ?? 0)}, chênh ${fmtTien((c?.lkApp ?? 0) - (c?.lkSap ?? 0))}` : '')
    + (ds.some(x => x.sau && (x.app || x.sap)) ? `. Cả tháng: Kho ${fmtTien(cuoi?.lkApp ?? 0)}${coSap ? `, SAP ${fmtTien(cuoi?.lkSap ?? 0)}` : ''}` : '');
  const cot = (khoa: 'app' | 'sap', ten: string, mau: string) => (
    <Bar key={khoa} dataKey={khoa} name={ten} fill={mau} radius={[3, 3, 0, 0]} maxBarSize={18} isAnimationActive={false}>
      {ds.map(x => <Cell key={x.ngay} fill={mau} fillOpacity={x.sau ? 0.4 : 1} />)}
    </Bar>
  );
  const duong = (ten: 'Kho' | 'SAP', mau: string) => [
    <Line key={ten} dataKey={ten === 'Kho' ? 'duongApp' : 'duongSap'} stroke={mau} strokeWidth={3} dot={false} type="linear" isAnimationActive={false}>
      <LabelList content={nhanCuoi(ds, den, ten, coSap) as never} />
    </Line>,
    <Line key={`${ten}s`} dataKey={ten === 'Kho' ? 'duongAppSau' : 'duongSapSau'} stroke={mau} strokeWidth={2} strokeDasharray="4 4" strokeOpacity={0.7} dot={false} activeDot={false} type="linear" isAnimationActive={false} />,
  ];
  return (
    <>
      {/* Tóm tắt tới ngày so (người dùng 26/11/2026 "làm rõ hơn"): số to, chênh ghi chữ, phần sau ngày so tách riêng */}
      {c && (
        <div className="mb-3 flex flex-wrap items-stretch gap-2.5 text-base">
          <span className="self-center pr-1 font-semibold text-slate-600">Tới ngày {den}/{t}:</span>
          <span className="rounded-lg bg-teal-50 px-4 py-2"><span className="text-slate-600">Kho </span><b className="text-2xl tabular-nums text-teal-700">{fmtTy(c.lkApp)}</b></span>
          {coSap && <span className="rounded-lg bg-slate-50 px-4 py-2"><span className="text-slate-600">SAP </span><b className="text-2xl tabular-nums text-slate-700">{fmtTy(c.lkSap)}</b></span>}
          {coSap && (() => {
            const ch = c.lkApp - c.lkSap;
            return (
              <span className={`rounded-lg px-4 py-2 ${Math.abs(ch) < 5 ? 'bg-slate-100' : 'bg-amber-50'}`}>
                <span className="text-slate-600">{Math.abs(ch) < 5 ? 'Khớp' : ch > 0 ? 'Kho nhiều hơn' : 'SAP nhiều hơn'} </span>
                <b className="text-2xl tabular-nums text-slate-900">{fmtTy(Math.abs(ch))}</b><span className="text-slate-600"> tỷ</span>
              </span>
            );
          })()}
          {cuoi && cuoi.ngay > den && (cuoi.lkApp !== c.lkApp || cuoi.lkSap !== c.lkSap) && (
            <span className="self-center text-sm text-slate-500" title="Phần ghi sau ngày so tới chưa đem so, vẽ nét đứt">
              Sau ngày {den} (nét đứt, chưa so):{cuoi.lkApp !== c.lkApp ? ` Kho +${fmtTy(cuoi.lkApp - c.lkApp)}` : ''}{coSap && cuoi.lkSap !== c.lkSap ? ` SAP +${fmtTy(cuoi.lkSap - c.lkSap)}` : ''}
            </span>
          )}
        </div>
      )}
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2 text-base font-semibold text-slate-700">
        <span className="flex gap-4">
          <span className="inline-flex items-center gap-1.5"><Cham mau={MAU_APP} />Kho</span>
          {coSap && <span className="inline-flex items-center gap-1.5"><Cham mau={XANH} />SAP</span>}
        </span>
        <span className="inline-flex overflow-hidden rounded-lg border border-slate-300" role="group" aria-label="Kiểu biểu đồ">
          {(Object.keys(KIEU) as Kieu[]).map(k => (
            <button key={k} type="button" aria-pressed={kieu === k} onClick={() => setKieu(k)}
              className={`px-3.5 py-1.5 text-sm font-semibold ${kieu === k ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}>{KIEU[k]}</button>
          ))}
        </span>
      </div>
      {trongTien(ds) ? <p className="py-6 text-center text-sm text-slate-500">Không có tiền trong tháng.</p> : (
        <div className="overflow-x-auto">
          <div className="cursor-pointer" style={{ minWidth: kieu === 'tung' ? 560 : 300, height: 400 }} role="img" aria-label={moTa}>
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={ds} margin={{ top: 24, right: kieu === 'luyKe' && coSap ? 96 : 16, bottom: 0, left: 0 }} barGap={1} barCategoryGap="18%" accessibilityLayer={false}
                onClick={s => { const n = Number(s?.activeLabel); if (n > 0) onChon(n); }}>
                <CartesianGrid vertical={false} stroke="#e2e8f0" />
                <XAxis dataKey="ngay" tickLine={false} axisLine={{ stroke: '#cbd5e1' }} tick={{ fontSize: 14, fill: '#334155', fontWeight: 600 }} minTickGap={2} />
                <YAxis width={48} tickLine={false} axisLine={false} tick={{ fontSize: 14, fill: '#475569' }} tickFormatter={fmtTruc} />
                <ReferenceLine y={0} stroke="#cbd5e1" />
                {chon !== null && <ReferenceLine x={chon} stroke="#64748b" strokeDasharray="3 3" />}
                {den < ds.length && <ReferenceLine x={den} stroke="#94a3b8" label={{ value: `so tới ${den}`, position: 'insideTopLeft', fontSize: 13, fill: '#64748b' }} />}
                <Tooltip cursor={kieu === 'tung' ? { fill: '#f1f5f9' } : { stroke: '#cbd5e1' }} content={({ active, payload }) => {
                  const x = active ? payload?.[0]?.payload as NgaySoSanh | undefined : undefined;
                  return x ? (
                    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm tabular-nums text-slate-700 shadow-md">
                      <p className="font-semibold text-slate-900">Ngày {x.ngay}/{t}</p>
                      <table>
                        <thead><tr><td /><th className="pl-3 text-right font-medium">Trong ngày</th><th className="pl-3 text-right font-medium">Luỹ kế</th></tr></thead>
                        <tbody>
                          {([['Kho', x.app, x.lkApp], ...(coSap ? [['SAP', x.sap, x.lkSap], ['Chênh', x.app - x.sap, x.lkApp - x.lkSap]] : [])] as [string, number, number][]).map(([ten, a, b]) => (
                            <tr key={ten}><td>{ten}</td><td className="pl-3 text-right font-bold">{fmtTien(a)}</td><td className="pl-3 text-right font-bold">{fmtTien(b)}</td></tr>
                          ))}
                          {x.huy !== 0 && <tr><td>Hủy 102</td><td className="pl-3 text-right font-bold">{fmtTien(x.huy)}</td><td /></tr>}
                        </tbody>
                      </table>
                    </div>
                  ) : null;
                }} />
                {kieu === 'tung'
                  ? [cot('app', 'Kho', MAU_APP), ...(coSap ? [cot('sap', 'SAP', XANH)] : [])]
                  : [...duong('Kho', MAU_APP), ...(coSap ? duong('SAP', XANH) : [])]}
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </>
  );
};
