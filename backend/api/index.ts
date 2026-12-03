// ============================================================================
// ĐIỂM VÀO BACKEND (Express) — chỉ ghép các phần lại với nhau.
//
//   src/server/  : phần dùng chung
//     config.ts      biến môi trường bắt buộc (JWT_SECRET, ALLOWED_ORIGINS)
//     app.ts         instance Express + middleware hạ tầng + bắt buộc đăng nhập /api/*
//     auth.ts        JWT, phân quyền role, khoá warmup
//     validation.ts  validate body (zod) + schema đăng nhập / user
//     data.ts        whitelist cột, đọc bảng, phiên bản bảng, cache all-data, SQL helpers
//     common.ts      giới hạn song song, hằng số tiền, ngày giờ VN
//   src/routes/  : mỗi file một nhóm API, tự đăng ký route lên `app` khi được import
//   src/server/xuong/ : tính toán mục Xưởng (trạng thái, phân bổ giờ công, đồng hồ, token thiết bị)
//   src/vuongMacPush.ts : Web Push + cron nhắc hạn BOT
//
// Thứ tự import các file route bên dưới = thứ tự đăng ký route (giữ như file cũ).
// ============================================================================
import type { Request, Response, NextFunction } from 'express';
import { app } from '../src/server/app.js';
import { authenticateJWT } from '../src/server/auth.js';
import { registerVuongMacPush } from '../src/vuongMacPush.js';

import '../src/routes/data.js';       // /api/all-data, 12 bảng, production/*, check-versions, data-update-log
import '../src/routes/overview.js';   // /api/overview/*
import '../src/routes/tuyChonThoiGian.js'; // /api/overview/tuy-chon-thoi-gian (ngày, năm-tháng-tuần cho bộ lọc Tổng quan)
import '../src/routes/stock.js';      // /api/stock/*, /api/warmup
import '../src/routes/tonKhoVt.js';   // /api/ton-kho-vt/tong-hop, /api/ton-kho-vt/chi-tiet (tồn kho vật tư theo lần chốt tuần)
import '../src/routes/banVatTu.js';   // /api/ban-vat-tu/danh-sach, /anh/:id, /:ma/mua-hang (Danh mục vật tư — tra tồn kho nội bộ)
import '../src/routes/vatTu.js';      // /api/vat-tu/dat-mua/theo-nhom, theo-ma, dong, theo-thang (Đặt – Mua theo nhóm SAP, bảng vat_tu); /api/vat-tu/tieu-hao/tong-hop, chi-tiet (bảng xuat_tieu_hao_vt)
import '../src/routes/nhapKhoSap.js'; // /api/nhap-kho-sap/doi-chieu, lenh/:lenh (đối chiếu nhập kho SAP với app)
import '../src/routes/vtNhom.js';     // /api/vat-tu/nhom (danh sách nhóm SAP cho 5 view Vật tư)
import '../src/routes/vtDanhMuc.js';  // /api/vat-tu/danh-muc/* (view 1 Danh mục vật tư)
import '../src/routes/vtDatMua.js';   // /api/vat-tu/v2/* (view 2 Đặt – Mua)
import '../src/routes/vtTieuHao.js';  // /api/vat-tu/v3/* (view 3 Tiêu hao)
import '../src/routes/vtTonKho.js';   // /api/vat-tu/v4/* (view 4 Tồn kho)
import '../src/routes/vtDuLieu.js';   // /api/vat-tu/du-lieu/* (view 5 Dữ liệu PR/PO)
import '../src/routes/vtGiaCong.js';  // /api/vat-tu/gc/* (khối Loại gia công nhóm 806 ở view 2 / 3 / 4)
import '../src/routes/bopM2.js';     // /api/bop-m2?ct= (tình trạng vật liệu BOP-M2, tab BOM)
import '../src/routes/botTongHop.js'; // /api/bot-tong-hop (BÁO CÁO BOT như file MASTER_PROJECT_COORDINATION)
import '../src/routes/congTrinh.js';  // /api/cong-trinh/hang-muc (Tổng quan công trình theo file công trình)
import '../src/routes/khnkSheet.js';  // /api/khnk-sheet (kế hoạch nhập kho tháng — sheet năm của PRODUCTION STATUS.xlsx)
import '../src/routes/hoSoCongTrinh.js';  // /api/ho-so-cong-trinh (hồ sơ 1 công trình theo cây mục — bản thử 20/11/2026)
import '../src/routes/botCongDoan.js'; // /api/bot-cong-doan (ngày BOT theo HEX × công đoạn — các bộ phận nhập)
import '../src/routes/revenue.js';    // /api/revenue
import '../src/routes/settings.js';   // /api/view-project-mapping, /api/table-column-config
import '../src/routes/auth.js';       // /api/auth/*
import '../src/routes/users.js';      // /api/users/*
import '../src/routes/khsx.js';       // /api/khsx-nhapkho/summary
import '../src/routes/keHoachNgay.js'; // /api/khsx/ke-hoach-ngay (KH tuần theo ngày — cột Kế hoạch của Nhập kho mỗi ngày)
import '../src/routes/trend.js';      // /api/trend*, /api/filters/*, /api/detail
import '../src/routes/vuongMac.js';   // /api/vuong-mac/*
import '../src/routes/notifications.js'; // /api/notifications/* (hộp thông báo + cài đặt)
import '../src/routes/xuong.js';      // /api/xuong/* (mục Xưởng: sổ sự kiện, giờ công — docs/designs/xuong-checkin.md)
import '../src/routes/xuongSetup.js'; // /api/xuong/setup, huy, hex-tom-tat, trien-khai (phần máy tính của mục Xưởng)
import '../src/routes/xuongBaoCao.js'; // /api/xuong/bao-cao (báo cáo xưởng / tổ)
import '../src/routes/xuongPhanTich.js'; // /api/xuong/phan-tich (phân tích số liệu app: giờ trong ca, ngày trong xưởng)
import '../src/routes/xuongKeHoach.js'; // /api/xuong/ke-hoach-tuan (kế hoạch tuần đối chiếu MRA, cảnh báo)
import '../src/routes/xuongCongNhan.js'; // /api/xuong/cong-nhan (danh sách công nhân — chấm công theo người)
import '../src/routes/xuongTram.js';     // /api/xuong/tram/* (trạm quét theo tổ — docs/designs/xuong-tram-quet.md)
import '../src/routes/xuongThongBao.js'; // thông báo mục Xưởng + /api/cron/xuong (8h00, 16h30)
import '../src/routes/tongQuan.js';   // /api/tong-quan/san-xuat (máy chủ tính sẵn màn đầu Tổng quan bằng code của giao diện)
import '../src/routes/doDb.js';      // /api/do-db (ADMIN: đo độ trễ mạng tới DB)
import '../src/routes/hoiDap.js';    // /api/hoi-dap/* (Hỏi số liệu — tự tra theo danh mục bảng / cột, chỉ đọc)

const PORT = process.env.PORT || 5000;

app.get('/', (_req: Request, res: Response) => {
  res.send('Server Backend PostgreSQL đang hoạt động bình thường!');
});

// Push: /api/push/subscribe, /api/push/unsubscribe, /api/cron/vuong-mac-bot
registerVuongMacPush(app, { authenticateJWT });

// --- 404 cho các route không khớp ---
app.use((_req: Request, res: Response) => {
  res.status(404).json({ success: false, message: 'Không tìm thấy endpoint' });
});

// --- ERROR HANDLER TẬP TRUNG (bắt cả lỗi từ CORS callback) ---
app.use((err: Error & { status?: number }, _req: Request, res: Response, _next: NextFunction) => {
  // Lỗi có chủ đích kèm status 4xx (vd. CORS từ chối origin -> 403): trả đúng mã, không log như lỗi hệ thống
  if (err.status && err.status >= 400 && err.status < 500) {
    return res.status(err.status).json({ success: false, message: err.message });
  }
  console.error('Lỗi không được xử lý:', err);
  res.status(500).json({ success: false, message: 'Lỗi hệ thống' });
});

if (process.env.NODE_ENV !== 'production') {
  app.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

export default app;
