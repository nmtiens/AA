import React from 'react';

import { Activity, Download, Table as TableIcon, PlusSquare, MinusSquare } from 'lucide-react';
import { MetricSwitcher } from '../shared/MetricSwitcher';
import { formatNumber } from '../../utils/numberParsers';
import { khung, soO, table, tdB, tfoot, thB, thead, trong0 } from '../../../shared/bangBaoCao';
import type { MetricType, WorkshopPivotData } from '../../types';

export interface CardMetrics {
  coTheSX: number;
  vecniFitting: number;
  chuyenKhac: number;
  coPhieuChuaSX: number;
  chuaTheSX: number;
  vuongSL: number;
  chuaTrienKhai: number;
  chuaXepNhom?: number;
}

interface ProductionStatusSectionProps {
  sectionRef: React.Ref<HTMLDivElement>;
  pivotWorkshopRef: React.Ref<HTMLDivElement>;
  pivotWorkshopData: WorkshopPivotData | null;
  workshopMetric: MetricType;
  setWorkshopMetric: React.Dispatch<React.SetStateAction<MetricType>>;
  expandedBops: Set<string>;
  setExpandedBops: React.Dispatch<React.SetStateAction<Set<string>>>;
  handleExportProductionStatus: () => void;
  /** Bấm 1 số trong bảng => danh sách hạng mục. status null = dòng Tổng của BOP; bop null = dòng TỔNG; xuong null = cột Tổng */
  onCellClick?: (o: { bop: string | null; status: string | null; xuong: string | null }) => void;
}

export const ProductionStatusSection: React.FC<ProductionStatusSectionProps> = ({
  sectionRef,
  pivotWorkshopRef,
  pivotWorkshopData,
  workshopMetric,
  setWorkshopMetric,
  expandedBops,
  setExpandedBops,
  handleExportProductionStatus,
  onCellClick,
}) => {
  const soXuong = (v: number) => trong0(v, x => formatNumber(x, workshopMetric));
  // Ô có số => bấm mở danh sách hạng mục (người dùng 28/11/2026)
  const oSo = (v: number | undefined, o: { bop: string | null; status: string | null; xuong: string | null }) => {
    const n = v || 0;
    if (!onCellClick || !n) return soXuong(n);
    return (
      <button type="button" onClick={e => { e.stopPropagation(); onCellClick(o); }}
        title="Bấm để xem danh sách hạng mục"
        className="tabular-nums underline-offset-2 hover:text-blue-700 hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded">
        {soXuong(n)}
      </button>
    );
  };
  return (
    <div
      ref={sectionRef}
      id="production-status-section"
      className="scroll-mt-24 w-full bg-white p-5 rounded-xl shadow-sm border border-slate-200 flex flex-col gap-8"
    >
  

      <div className="flex flex-row justify-between items-start border-b border-slate-100 pb-4">
        <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
          <Activity className="w-5 h-5 text-wood-600" /> TÌNH TRẠNG SẢN XUẤT
        </h3>
        <button
          onClick={handleExportProductionStatus}
          className="p-1.5 text-slate-500 hover:text-wood-600 hover:bg-wood-50 rounded-lg transition-colors border border-slate-200"
          title="Xuất dữ liệu sản xuất"
        >
          <Download size={16} />
        </button>
      </div>

      <div ref={pivotWorkshopRef}>
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center mb-4 gap-3">
          <h4 className="text-sm font-bold text-slate-700 flex items-center gap-2 uppercase tracking-wide">
            <TableIcon className="w-4 h-4 text-wood-500" /> Tình trạng × Khu vực sản xuất
            {workshopMetric !== 'COUNT_HEX' && <span className="normal-case font-semibold text-slate-600">(tỷ)</span>}
          </h4>
          <MetricSwitcher current={workshopMetric} onChange={setWorkshopMetric} />
        </div>
        {pivotWorkshopData ? (
          <div className={`${khung} max-h-[70vh]`}>
            <table className={`${table} min-w-[900px]`}>
              <thead className={thead}>
                <tr>
                  <th className={`${thB} min-w-[150px] text-center`}>
                    <div className="flex items-center justify-between">
                      <span>BOP</span>
                      <div className="ml-2 flex gap-1">
                        <button
                          onClick={() => setExpandedBops(new Set(pivotWorkshopData.uniqueBops))}
                          className="rounded p-1 text-slate-700 hover:bg-emerald-400"
                          title="Mở rộng tất cả"
                        >
                          <PlusSquare size={14} />
                        </button>
                        <button
                          onClick={() => setExpandedBops(new Set())}
                          className="rounded p-1 text-slate-700 hover:bg-emerald-400"
                          title="Thu gọn tất cả"
                        >
                          <MinusSquare size={14} />
                        </button>
                      </div>
                    </div>
                  </th>
                  <th className={`${thB} sticky left-0 z-[3] min-w-[180px] bg-emerald-300 text-center`}>Tình trạng</th>
                  {pivotWorkshopData.uniqueWorkshops.map((w: string) => (
                    <th key={w} className={`${thB} whitespace-nowrap text-center`}>{w}</th>
                  ))}
                  <th className={`${thB} text-center`}>Tổng</th>
                </tr>
              </thead>
              <tbody>
                {pivotWorkshopData.uniqueBops.map((bop) => {
                  const isExpanded = expandedBops.has(bop);
                  const toggleExpand = () => {
                    const next = new Set(expandedBops);
                    if (isExpanded) next.delete(bop);
                    else next.add(bop);
                    setExpandedBops(next);
                  };

                  const bopRows = pivotWorkshopData.rows.filter((r) => r.bop === bop);

                  return (
                    <React.Fragment key={bop}>
                      <tr className="cursor-pointer bg-white hover:bg-amber-50" onClick={toggleExpand}>
                        <td className={`${tdB} whitespace-nowrap font-bold`}>
                          <div className="flex items-center gap-2">
                            <button className="text-slate-400 hover:text-slate-800">
                              {isExpanded ? <MinusSquare size={14} /> : <PlusSquare size={14} />}
                            </button>
                            {bop || '-'}
                          </div>
                        </td>
                        <td className={`${tdB} sticky left-0 z-[1] whitespace-nowrap bg-white font-bold`}>
                          Tổng ({bopRows.length})
                        </td>
                        {pivotWorkshopData.uniqueWorkshops.map((w: string) => (
                          <td key={w} className={`${tdB} ${soO} font-semibold`}>
                            {oSo(pivotWorkshopData.bopTotals[bop]?.[w], { bop, status: null, xuong: w })}
                          </td>
                        ))}
                        <td className={`${tdB} ${soO} font-bold`}>{oSo(pivotWorkshopData.bopRowTotals[bop], { bop, status: null, xuong: null })}</td>
                      </tr>

                      {isExpanded &&
                        bopRows.map((rowItem) => (
                          <tr key={rowItem.key} className="bg-slate-50">
                            <td className={tdB}></td>
                            <td className={`${tdB} sticky left-0 z-[1] whitespace-nowrap bg-slate-50 pl-6`}>
                              {rowItem.status}
                            </td>
                            {pivotWorkshopData.uniqueWorkshops.map((w: string) => {
                              const matrix = pivotWorkshopData?.matrix || {};
                              return (
                                <td key={w} className={`${tdB} ${soO}`}>{oSo(matrix?.[rowItem.key]?.[w], { bop, status: rowItem.status, xuong: w })}</td>
                              );
                            })}
                            <td className={`${tdB} ${soO} font-bold`}>{oSo(pivotWorkshopData.rowTotals[rowItem.key], { bop, status: rowItem.status, xuong: null })}</td>
                          </tr>
                        ))}
                    </React.Fragment>
                  );
                })}
              </tbody>
              <tfoot className={tfoot}>
                <tr>
                  <td colSpan={2} className={`${tdB} left-0 !z-[3] text-center`}>TỔNG</td>
                  {pivotWorkshopData.uniqueWorkshops.map((w: string) => (
                    <td key={w} className={`${tdB} ${soO}`}>{oSo(pivotWorkshopData.colTotals[w], { bop: null, status: null, xuong: w })}</td>
                  ))}
                  <td className={`${tdB} ${soO}`}>{oSo(pivotWorkshopData.grandTotal, { bop: null, status: null, xuong: null })}</td>
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <div className="p-8 text-center text-slate-500 bg-slate-50 rounded-lg">
            Không có dữ liệu
          </div>
        )}
      </div>
    </div>
  );
};