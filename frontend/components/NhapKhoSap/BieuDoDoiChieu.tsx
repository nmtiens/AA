import React, { useState } from 'react';
import { Bar, BarChart, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fmtPt } from '../../utils/format';
import { BieuDoKy } from './BieuDoKy';
import { BieuDoNgay } from './BieuDoNgay';
import { fmtTyDau, type CauHien } from './xuLyCau';
import { fmtTien, MAU_APP, XANH, type NhomSoSanh, type Theo } from './xuLyBieuDo';
import type { NgaySoSanh } from './xuLyTheoNgay';

// Khối Kho so với SAP của trang Đối chiếu nhập kho: lý do chênh, theo ngày, cột đôi theo xưởng / công trình.
// Nhận dòng ĐÃ lọc xưởng / công trình / tìm (không lọc kết quả).

export const The = ({ tieuDe, phai, children, chu = '', vien = 'border-slate-200' }: {
  tieuDe: string; phai?: React.ReactNode; children: React.ReactNode; /** Màu chữ tiêu đề, màu viền */ chu?: string; vien?: string;
}) => (
  <section className={`flex min-w-0 flex-col rounded-xl border ${vien} bg-white p-4 shadow-sm`} aria-label={tieuDe}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className={`section-title !text-lg ${chu}`}>{tieuDe}</h3>
      {phai}
    </div>
    <div className="mt-3 flex min-h-0 min-w-0 flex-1 flex-col">{children}</div>
  </section>
);
export const Cham = ({ mau }: { mau: string }) => <span className="inline-block h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: mau }} aria-hidden />;

interface TickP { x?: number; y?: number; payload?: { value?: string } }
/** Nhãn dưới cột: tên nhóm + % SAP ghi nhận */
const nhanCot = (tra: Map<string, NhomSoSanh>) => {
  const NhanCot = ({ x = 0, y = 0, payload }: TickP) => {
    const n = tra.get(String(payload?.value ?? ''));
    return !n ? <g /> : (
      <g>
        <title>{n.ten}</title>
        <text x={x} y={y + 14} textAnchor="middle" fontSize={12} fontWeight={600} fill="#334155">{n.khoa}</text>
        <text x={x} y={y + 31} textAnchor="middle" fontSize={12} fontWeight={700} fill={n.pt !== null && n.pt < 80 ? '#dc2626' : '#047857'}>{n.pt === null ? '—' : fmtPt(n.pt)}</text>
      </g>
    );
  };
  return NhanCot;
};
const fmt1 = (v: unknown) => { const t = Number(v) / 1000; return Math.abs(t) < 0.05 ? '' : t.toLocaleString('en-US', { maximumFractionDigits: 1, minimumFractionDigits: 1 }); };

// Bỏ mục Lý do (người dùng 26/11/2026): lý do chênh đã có ở nút lọc bảng lệnh và khung Phải xử lý
const TEN_MUC = { ngay: 'Theo ngày', thang: 'Theo tháng', nam: 'Theo năm', xuong: 'Theo xưởng', ct: 'Theo công trình' } as const;
type Muc = keyof typeof TEN_MUC;
export const KhungSoSanh = ({ cau, lay, ngay, thang, den, ngayChon, onNgay, ky, dangLoc }: {
  /** null: chưa có tiền SAP, không có lý do, cột phải của cột đôi là phần SAP khớp */ cau: CauHien | null;
  ngay: NgaySoSanh[]; thang: string; den: number; ngayChon: number | null; onNgay: (n: number) => void; lay: (theo: Theo) => NhomSoSanh[];
  /** Tổng từng tháng đã nạp (cả công ty, tới ngày so), triệu */ ky: { thang: string; app: number; sap: number | null; huy: number }[]; dangLoc: boolean;
}) => {
  const coSap = !!cau;
  const tenSap = coSap ? 'SAP' : 'SAP khớp', tenApp = coSap ? 'Kho' : 'Kho nhập';
  const [theo, setChon] = useState<Muc>('ngay');
  const tatCa = theo === 'xuong' || theo === 'ct' ? lay(theo) : [];
  // Nhóm "Khác" gộp nhiều công trình sẽ chiếm hết thang nên không vẽ
  const ds = tatCa.filter(n => n.khoa !== '__khac').sort((a, b) => b.app - a.app);
  const tra = new Map(ds.map(n => [n.khoa, n]));
  return (
    <The tieuDe={!cau ? 'Kho nhập (tỷ đồng)' : cau.chenh === 0 ? 'Kho và SAP không chênh' : `Kho so với SAP: chênh ${fmtTyDau(cau.chenh)} tỷ`}
      phai={(
        <div className="inline-flex overflow-hidden rounded-lg border border-slate-300" role="group" aria-label="Xem">
          {(Object.keys(TEN_MUC) as Muc[]).map(k => (
            <button key={k} type="button" aria-pressed={theo === k} onClick={() => setChon(k)}
              className={`px-3.5 py-1.5 text-sm font-semibold ${theo === k ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 hover:bg-slate-50'}`}>{TEN_MUC[k]}</button>
          ))}
        </div>
      )}>
      {theo === 'ngay' ? <BieuDoNgay ds={ngay} coSap={coSap} thang={thang} den={den} chon={ngayChon} onChon={onNgay} />
        : theo === 'thang' || theo === 'nam' ? <BieuDoKy ky={ky} theo={theo} dangLoc={dangLoc} /> : (<>
      <p className="mb-1 flex gap-4 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5"><Cham mau={MAU_APP} />{tenApp}</span>
        <span className="inline-flex items-center gap-1.5"><Cham mau={XANH} />{tenSap}</span>
      </p>
      {!ds.length ? <p className="py-6 text-center text-sm text-slate-500">Không có tiền trong tháng.</p> : (
        <div className="overflow-x-auto">
          <div style={{ minWidth: ds.length * 74, height: 300, ...(ds.length < 4 ? { maxWidth: ds.length * 220, margin: '0 auto' } : {}) }} role="img"
            aria-label={ds.map(n => `${n.ten}: Kho ${fmtTien(n.app)}, SAP ${fmtTien(n.sap)}`).join('; ')}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={ds} margin={{ top: 20, right: 4, bottom: 18, left: 4 }} barGap={2} barCategoryGap="22%">
                <XAxis dataKey="khoa" interval={0} tickLine={false} axisLine={{ stroke: '#cbd5e1' }} tick={nhanCot(tra)} height={36} />
                <YAxis hide domain={[(v: number) => Math.min(0, v), 'auto']} />
                <Tooltip cursor={{ fill: '#f1f5f9' }} content={({ active, payload }) => {
                  const n = active ? payload?.[0]?.payload as NhomSoSanh | undefined : undefined;
                  return n ? (
                    <div className="max-w-xs whitespace-normal rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 shadow-md">
                      <p className="font-semibold text-slate-900">{n.ten}</p>
                      <p>{tenApp}: <b>{fmtTien(n.app)}</b></p>
                      <p>{tenSap}: <b>{fmtTien(n.sap)}</b>{n.pt === null ? '' : ` (${fmtPt(n.pt)})`}</p>
                      <p>{coSap ? 'Chênh' : 'Chưa khớp'}: <b>{fmtTien(n.chenh)}</b></p>
                      {n.huy !== 0 && <p>Trong SAP có hủy 102: <b>{fmtTien(n.huy)}</b></p>}
                    </div>
                  ) : null;
                }} />
                <Bar dataKey="app" name={tenApp} fill={MAU_APP} radius={[4, 4, 0, 0]} maxBarSize={34} isAnimationActive={false}>
                  <LabelList dataKey="app" position="top" formatter={fmt1} fontSize={11} fill="#475569" />
                </Bar>
                <Bar dataKey="sap" name={tenSap} fill={XANH} radius={[4, 4, 0, 0]} maxBarSize={34} isAnimationActive={false}>
                  <LabelList dataKey="sap" position="top" formatter={fmt1} fontSize={11} fill="#475569" />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
      </>)}
    </The>
  );
};
