import React from 'react';

const ngayNgan = (s: string) => (/^\d{4}-\d{2}-\d{2}/.test(s) ? `${s.slice(8, 10)}/${s.slice(5, 7)}` : s);

/**
 * Khung trống CHUNG của 4 biểu đồ chi tiết (xu hướng / khu vực / công trình / group) khi khoảng ngày không có số
 * (vd "Hôm qua" mà nguồn chưa ghi ngày đó — người dùng 26/11/2026: "làm cho đồng bộ").
 */
export const KhongCoSo: React.FC<{ nhan: string; dateFrom: string; dateTo: string; loi?: boolean; onThuLai?: () => void }> = ({
  nhan, dateFrom, dateTo, loi = false, onThuLai,
}) => {
  // Gọi dữ liệu lỗi => nói rõ là lỗi, không báo nhầm "không có ... nào" (người dùng 28/11/2026: năm 2026 báo không có đơn)
  if (loi) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-2 px-4 text-center text-sm text-slate-500" role="alert">
        <span className="text-base font-semibold text-red-700">Không tải được dữ liệu</span>
        <span>Máy chủ hoặc mạng đang chậm / lỗi — số chưa được tính, không phải không có {nhan.toLocaleLowerCase('vi')}.</span>
        {onThuLai && (
          <button type="button" onClick={onThuLai}
            className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 hover:bg-slate-50">
            Thử lại
          </button>
        )}
      </div>
    );
  }
  const khoang = !dateFrom || !dateTo ? 'trong khoảng này'
    : dateFrom === dateTo ? `ngày ${ngayNgan(dateFrom)}` : `từ ${ngayNgan(dateFrom)} đến ${ngayNgan(dateTo)}`;
  return (
    <div className="h-full flex flex-col items-center justify-center gap-1 px-4 text-center text-sm text-slate-500">
      <span className="text-base font-semibold text-slate-700">Không có {nhan.toLocaleLowerCase('vi')} nào {khoang}</span>
      <span>Nguồn có thể chưa ghi ngày này — xem ngày dữ liệu mới nhất trên thẻ, hoặc chọn 7 ngày / Tháng này.</span>
    </div>
  );
};
