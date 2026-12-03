import React, { useState } from 'react';
import { Download } from 'lucide-react';
import { useToast } from '../../../context/ToastContext';
import { CHAM } from '../chung';

/** Nút Xuất Excel: khoá khi đang xuất, lỗi báo toast */
export const NutXuat: React.FC<{ onXuat: () => Promise<void>; khoa?: boolean }> = ({ onXuat, khoa = false }) => {
  const { showToast } = useToast();
  const [dang, datDang] = useState(false);
  const bam = async () => {
    datDang(true);
    try {
      await onXuat();
    } catch (e) {
      console.error('Lỗi xuất Excel danh mục vật tư:', e);
      showToast('Không xuất được file Excel, hãy thử lại', 'error');
    } finally {
      datDang(false);
    }
  };
  return (
    <button type="button" onClick={() => void bam()} disabled={dang || khoa}
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 ${CHAM}`}>
      <Download size={15} aria-hidden />{dang ? 'Đang xuất…' : 'Xuất Excel'}
    </button>
  );
};
