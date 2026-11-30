import { hanPhienBan } from '../server/data.js';
import express from 'express';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { pool, timedQuery, withTransaction } from '../db.js';
import { parseBotEnd } from '../vuongMacPush.js';
import { gopKhac } from '../server/vuongMacNhom.js';
import {
  notify, findMentionedIds, idsByFullName, idsByUsername, recipientsFor, displayName,
} from '../notifications.js';
import { authenticateJWT } from '../server/auth.js';
import { validateBody } from '../server/validation.js';
import { expandWorkshops, workshopGroupOf, workshopGroupSql } from '../server/workshopGroups.js';
import { canonicalProjectName, ensureProjectAliases, expandProjectNames, normNameSql } from '../server/projectAlias.js';
import { app } from '../server/app.js';
import { userHasPermission, loadUserAccess } from '../server/permissions.js';
import { giuHamSong } from '../server/sharedCache.js';
import { taoNhoNgan, taoNhoTheoKhoa } from '../server/nhoNgan.js';
import { cachedByVersions, createCache } from '../server/cache.js';
import { materialCodesCte } from './data.js';
import { docLocVuongMac, dkLoai, dkLoaiTien, dkNguoiXuLy, dkCongDoan, dkUuTien, hoac } from '../server/vuongMacLoc.js';
import {
  chiTietTienSchema, kiemChiTietTien, docChiTietTien, cungChiTiet, moTaChiTietTien, tachDanhSachHex,
  trieuSangVnd, lamTronVnd, coGiaCongNgoai, locGoiYVatTu, chuanHoaHex, LOAI_TIEN, type ChiTietTien, type DongSanPham,
} from '../server/vuongMacTien.js';

// ============================================================================
// VƯỚNG MẮC SẢN XUẤT (6M: 5M + Money) — QUY TRÌNH XỬ LÝ
//
//   open ──(nhận xử lý)──> doing ──(báo xong)──> done ──(người báo xác nhận)──> closed
//     │                      │                     │
//     └──────(báo xong)──────┘        (chưa đạt: mở lại)──> doing
//
// - open   : mới báo, chưa ai nhận          - done   : người xử lý báo xong, chờ người báo xác nhận
// - doing  : người xử lý đã nhận, đang làm   - closed : người báo (hoặc cùng phòng ban / Admin) đã xác nhận
// is_resolved = status IN ('done','closed') để màn hình cũ vẫn chạy.
//
// Quyền (server tính cho từng dòng, trả về trong `perms`):
//   edit   : sửa nội dung / người xử lý / BOT / ưu tiên   — Admin, người tạo, cùng phòng ban người tạo, người xử lý
//   work   : nhận xử lý, báo xong, xin thêm thời gian     — như edit
//   close  : xác nhận đóng, mở lại                         — Admin, người tạo, cùng phòng ban người tạo
//   delete : xoá                                           — Admin, người tạo, cùng phòng ban người tạo
//
// Cột quy trình (status, priority, stage, xuong, accepted_*, closed_*, escalated_at) do file
// backend/sql/2026-10-10_vuong_mac_quy_trinh.sql tạo. Chưa chạy SQL: vẫn chạy với 2 trạng thái cũ,
// các thao tác cần cột mới trả 409 kèm hướng dẫn.
// ============================================================================

// money (M6): HEX vướng về tiền — một HEX nhiều đơn giá, sai / chưa có giá… (cột category là text, không cần SQL)
const FIVE_M_CATEGORIES = ['man', 'material', 'machine', 'method', 'measurement', 'money'] as const;
export const VM_STATUSES = ['open', 'doing', 'done', 'closed'] as const;
type VmStatus = typeof VM_STATUSES[number];
const PRIORITIES = ['normal', 'high', 'urgent'] as const;
type Priority = typeof PRIORITIES[number];

const vuongMacCreateSchema = z.object({
  hex: z.string().min(1),
  category: z.enum(FIVE_M_CATEGORIES),
  content: z.string().min(1).max(2000),
  handler: z.string().max(200).optional().nullable(),
  bot: z.string().max(200).optional().nullable(),
  solution: z.string().max(2000).optional().nullable(),
  note: z.string().max(2000).optional().nullable(),
  priority: z.enum(PRIORITIES).optional(),
  // Chi tiết M6 Tiền (chỉ category money) — kiểm sâu ở kiemChiTietTien (server/vuongMacTien.ts)
  chiTiet: chiTietTienSchema.optional().nullable(),
});
const vuongMacUpdateSchema = z.object({
  category: z.enum(FIVE_M_CATEGORIES).optional(),
  content: z.string().min(1).max(2000).optional(),
  // Cũ: isResolved true = báo xong (done), false = mở lại
  isResolved: z.boolean().optional(),
  resolvedNote: z.string().max(2000).optional().nullable(),
  // Mới: đổi trạng thái theo quy trình + ghi chú kèm (bắt buộc khi báo xong / mở lại)
  status: z.enum(VM_STATUSES).optional(),
  statusNote: z.string().max(2000).optional().nullable(),
  priority: z.enum(PRIORITIES).optional(),
  handler: z.string().max(200).optional().nullable(),
  bot: z.string().max(200).optional().nullable(),
  solution: z.string().max(2000).optional().nullable(),
  note: z.string().max(2000).optional().nullable(),
  // Chi tiết M6 Tiền: gửi => ghi lại (null = xoá); không gửi => giữ (đổi sang loại 6M khác thì tự xoá)
  chiTiet: chiTietTienSchema.optional().nullable(),
});
const vuongMacExtendSchema = z.object({
  content: z.string().trim().min(1).max(2000),
  bot: z.string().trim().min(1).max(200),
  note: z.string().max(2000).optional().nullable(),
});
const commentSchema = z.object({ content: z.string().trim().min(1).max(2000) });

const BASE_COLUMN_LIST = [
  'id', 'hex', 'category', 'content', 'is_resolved', 'created_by', 'created_at',
  'updated_by', 'updated_at', 'handler', 'bot', 'solution', 'note',
  'resolved_note', 'resolved_by', 'resolved_at',
];
// Cột của quy trình mới (chỉ có sau khi chạy SQL 2026-10-10)
const WORKFLOW_COLUMN_LIST = [
  'status', 'priority', 'stage', 'xuong', 'ten_cong_trinh', 'ma_cong_trinh', 'ten_hang_muc',
  'accepted_at', 'accepted_by', 'closed_at', 'closed_by', 'escalated_at',
];
const WORKFLOW_SQL_HINT = 'Máy chủ chưa chạy file SQL backend/sql/2026-10-10_vuong_mac_quy_trinh.sql — thao tác này cần cột quy trình mới';
const CHI_TIET_SQL_HINT = 'Máy chủ chưa chạy file SQL backend/sql/2026-11-16_vuong_mac_chi_tiet.sql — chưa lưu được chi tiết M6 Tiền';

// ---------- Cột quy trình (escalated_at) + cột chi_tiet (M6) đã có trên DB chưa (kiểm lại mỗi phút cho tới khi đủ) ----------
let workflowReady: boolean | null = null;
// Cột chi_tiet (jsonb, SQL 2026-11-16): cập nhật cùng lần kiểm với workflowReady. Mọi nơi dùng selectVm / vmCols đều
// gọi hasWorkflowSchema() trước nên cờ này luôn đã được đọc.
let chiTietReady = false;
let workflowCheckedAt = 0;
export async function hasWorkflowSchema(): Promise<boolean> {
  if (workflowReady === true && chiTietReady) return true;
  if (workflowReady !== null && Date.now() - workflowCheckedAt < 60_000) return workflowReady;
  try {
    const r = await pool.query(
      `SELECT column_name FROM information_schema.columns
       WHERE table_schema = current_schema() AND table_name = 'vuong_mac' AND column_name IN ('escalated_at', 'chi_tiet')`);
    const cols = new Set(r.rows.map(row => String(row.column_name)));
    workflowReady = cols.has('escalated_at');
    chiTietReady = cols.has('chi_tiet');
  } catch {
    workflowReady = false;
    chiTietReady = false;
  }
  workflowCheckedAt = Date.now();
  return workflowReady;
}
/** Cột chi_tiet (M6) đã có chưa — gọi sau hasWorkflowSchema() */
const coCotChiTiet = () => chiTietReady;

const vmCols = (ready: boolean, alias = 'vm') => [
  ...BASE_COLUMN_LIST.map(c => `${alias}.${c}`),
  ...WORKFLOW_COLUMN_LIST.map(c => (ready ? `${alias}.${c}` : `NULL AS ${c}`)),
  chiTietReady ? `${alias}.chi_tiet` : 'NULL::jsonb AS chi_tiet',
].join(', ');

// Dòng sản xuất mới nhất của HEX: công trình / hạng mục / xưởng / công đoạn / hạn nhập kho
const PRODUCTION_LATERAL = `
  LEFT JOIN LATERAL (
    SELECT ten_cong_trinh, ten_hang_muc, xuong_chinh, ma_cong_trinh, bop, tinh_trang, tinh_trang_ipo,
           ten_pc, ten_pm, ngay_khnk_tuan, ngay_khnk_thang, ngay_can_giao
    FROM production_status_app
    WHERE hex::text = vm.hex
    ORDER BY updated_at DESC NULLS LAST, id DESC LIMIT 1
  ) p ON TRUE`;
const PRODUCTION_COLS = `
  p.ten_cong_trinh AS p_ten_cong_trinh, p.ten_hang_muc AS p_ten_hang_muc, p.xuong_chinh AS p_xuong_chinh,
  p.ma_cong_trinh AS p_ma_cong_trinh, p.bop AS p_bop, p.tinh_trang AS p_tinh_trang, p.tinh_trang_ipo AS p_tinh_trang_ipo,
  p.ten_pc AS p_ten_pc, p.ten_pm AS p_ten_pm, p.ngay_khnk_tuan AS p_khnk_tuan, p.ngay_khnk_thang AS p_khnk_thang,
  p.ngay_can_giao AS p_ngay_can_giao`;

// SELECT đầy đủ 1 vướng mắc: cột + phòng ban người tạo + lịch sử gia hạn + id ảnh (+ dòng sản xuất nếu withProduction)
const selectVm = (ready: boolean, withProduction: boolean) => `
  SELECT ${vmCols(ready)}, u.department AS created_department,
    COALESCE((
      SELECT json_agg(json_build_object(
               'id', e.id, 'content', e.content, 'bot', e.bot, 'oldBot', e.old_bot,
               'note', e.note, 'createdBy', e.created_by, 'createdAt', e.created_at
             ) ORDER BY e.created_at, e.id)
      FROM vuong_mac_extension e WHERE e.vuong_mac_id = vm.id
    ), '[]'::json) AS extensions,
    COALESCE((
      SELECT json_agg(ph.id ORDER BY ph.id)
      FROM vuong_mac_photo ph WHERE ph.vuong_mac_id = vm.id
    ), '[]'::json) AS photos
    ${withProduction ? `, ${PRODUCTION_COLS}` : ''}
  FROM vuong_mac vm
  LEFT JOIN users u ON u.username = vm.created_by
  ${withProduction ? PRODUCTION_LATERAL : ''}`;

// ---------- PHÂN QUYỀN ----------
const normDept = (d?: string | null) => (d ?? '').trim().toLowerCase();
const isSameDept = (a?: string | null, b?: string | null) => {
  const x = normDept(a);
  return x !== '' && x === normDept(b);
};
const sameName = (a?: string | null, b?: string | null) =>
  (a ?? '').trim().toLowerCase() !== '' && (a ?? '').trim().toLowerCase() === (b ?? '').trim().toLowerCase();

interface VuongMacActor {
  username: string;
  role: string;
  department: string | null;
  /** Họ tên (users.full_name) — để nhận ra "tôi là người xử lý" theo cột Người xử lý */
  fullName: string | null;
  /** Tài khoản còn hoạt động (đã khoá / bị xoá => không được thao tác dù token còn hạn) */
  active: boolean;
}

// Dòng users mà middleware GHI vừa đọc thẳng DB (xem app.use('/api/vuong-mac') bên dưới) — handler dùng lại, khỏi đọc lần 2
interface VmActorRow { department: string | null; full_name: string | null; is_active: boolean; role: string | null }
type ReqCoActor = Request & { vmActorRow?: VmActorRow };

const getVuongMacActor = async (req: Request): Promise<VuongMacActor> => {
  const row = (req as ReqCoActor).vmActorRow;
  if (row) {
    // Đường GHI: đúng dòng vừa đọc từ DB trong chính request này (kiểm chặt như trước, không qua cache)
    return {
      username: req.user!.username,
      // Role theo DB (token có thể còn role cũ tới 8 giờ sau khi bị hạ quyền)
      role: String(row.role ?? ''),
      department: row.department ?? null,
      fullName: row.full_name ?? null,
      active: row.is_active === true,
    };
  }
  // Đường ĐỌC (GET, POST /list, /hex-bulk): dùng cache quyền 60 giây của middleware chung (cùng dòng users, admin sửa
  // user thì cache bị xoá ngay ở instance đó) => không thêm câu SELECT users nào. Tài khoản khoá: role = '' và
  // active = false nên permsOf vẫn trả không quyền như trước.
  const a = await loadUserAccess(req.user!.id);
  return { username: req.user!.username, role: a.role, department: a.department, fullName: a.fullName, active: a.active };
};

const isHandler = (me: VuongMacActor, handler: string | null) =>
  !!handler && (sameName(handler, me.fullName) || sameName(handler, me.username));

// "Việc của tôi": tôi là người xử lý hoặc tôi tạo
const isMine = (me: VuongMacActor, handler: string | null, createdBy: string | null) =>
  (!!createdBy && createdBy === me.username) || isHandler(me, handler);

export interface VmPerms { edit: boolean; work: boolean; close: boolean; delete: boolean }
const permsOf = (me: VuongMacActor, createdBy: string | null, createdDept: string | null, handler: string | null): VmPerms => {
  // Tài khoản đã khoá / không còn: không có quyền thao tác nào (JWT còn hạn tới 8 giờ)
  if (!me.active) return { edit: false, work: false, close: false, delete: false };
  const admin = me.role === 'ADMIN';
  const reporterSide = admin || (!!createdBy && createdBy === me.username) || isSameDept(me.department, createdDept);
  const handlerSide = reporterSide || isHandler(me, handler);
  return { edit: handlerSide, work: handlerSide, close: reporterSide, delete: reporterSide };
};
// Giữ tên cũ cho các chỗ còn gọi (ảnh, xoá…): = quyền edit
const canModifyVuongMac = (me: VuongMacActor, createdBy: string | null, createdDept: string | null, handler: string | null = null) =>
  permsOf(me, createdBy, createdDept, handler).edit;

const canAddToVuongMacThread = async (actor: VuongMacActor, hex: string, category: string) => {
  if (actor.role === 'ADMIN') return true;
  const r = await pool.query(
    `SELECT vm.created_by, vm.handler, u.department AS created_department
     FROM vuong_mac vm
     LEFT JOIN users u ON u.username = vm.created_by
     WHERE vm.hex = $1 AND vm.category = $2`,
    [hex, category]
  );
  if (r.rows.length === 0) return true;
  return r.rows.some(
    row => row.created_by === actor.username || isSameDept(actor.department, row.created_department) || isHandler(actor, row.handler)
  );
};

// ---------- Hạn BOT ----------
const DUE_SOON_MS = 24 * 60 * 60 * 1000;
type DueState = 'overdue' | 'soon' | 'ok' | 'none';
/** Hạn duy nhất: bot_end; dòng cũ chưa có thì đọc từ chữ bot */
const hanCua = (row: { bot?: string | null; bot_end?: Date | string | null }): Date | null =>
  (row.bot_end ? new Date(row.bot_end) : parseBotEnd(row.bot ?? null));
const dueState = (row: { bot?: string | null; bot_end?: Date | string | null }, now = Date.now()): DueState => {
  const end = hanCua(row);
  if (!end) return 'none';
  const left = end.getTime() - now;
  return left < 0 ? 'overdue' : left <= DUE_SOON_MS ? 'soon' : 'ok';
};
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/;

// Hạn nhập kho của hạng mục: KH tuần → KH tháng (quy tắc chung, utils/productionMetrics.deadlineOf).
// KH kỳ đã ĐẠT (đã nhập đủ SL trong kỳ) thì bỏ qua, chuyển sang nguồn tiếp theo.
interface PlanMet { tuan: boolean; thang: boolean }
const planDate = (tuan: unknown, thang: unknown, met?: PlanMet): string | null => {
  const t = met?.tuan ? null : String(tuan ?? '').match(/^\d{4}-\d{2}-\d{2}/);
  if (t) return t[0];
  const m = met?.thang ? null : String(thang ?? '').match(/^\d{4}-\d{2}-\d{2}/);
  return m ? m[0] : null;
};
// KH kỳ đã đạt của các HEX — cùng công thức /api/production/plan-met (routes/data.ts) nhưng chỉ tính cho
// HEX đang trả về (≤ 1 trang). Lỗi => coi như chưa đạt (giữ hạn như trước), không làm hỏng danh sách.
// Nhớ theo từng HEX 90 giây: kết quả chỉ đổi khi ETL nạp lại bảng sản xuất / nhập kho, không phụ thuộc người dùng.
// Mở lại trang, /item ngay sau /all, fetchOne sau khi lưu => không chạy lại câu nối nhap_kho. Lỗi thì KHÔNG nhớ.
const planMetNho = taoNhoTheoKhoa<PlanMet>(90_000, 2000);
const planMetOf = async (hexes: string[]): Promise<Map<string, PlanMet>> => {
  const tatCa = [...new Set(hexes.filter(Boolean))];
  const { co: out, thieu: list } = planMetNho.tach(tatCa);
  if (list.length === 0) return out;
  try {
    const r = await timedQuery(
      `WITH p AS (
         SELECT DISTINCT ON (hex::text) hex::text AS hex,
           CASE WHEN ngay_khnk_tuan ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}' THEN LEFT(ngay_khnk_tuan, 10)::date END AS kt,
           sl_khnk_tuan AS st, ngay_khnk_thang AS kth, sl_khnk_thang AS sth
         FROM production_status_app
         WHERE hex::text = ANY($1::text[]) AND (COALESCE(sl_khnk_tuan, 0) > 0 OR COALESCE(sl_khnk_thang, 0) > 0)
         ORDER BY hex::text, updated_at DESC NULLS LAST, id DESC
       ), n AS (
         SELECT x.hex::text AS hex, x.date, SUM(COALESCE(x.so_luong_nhap_kho, 0)) AS sl
         FROM nhap_kho x JOIN p ON p.hex = x.hex::text GROUP BY 1, 2
       )
       SELECT p.hex,
         -- Tuần ISO cắt trong năm dương lịch của ngày KH — cùng cách với /api/production/plan-met
         (p.kt IS NOT NULL AND p.st > 0 AND COALESCE(SUM(n.sl) FILTER (WHERE
            n.date >= GREATEST(DATE_TRUNC('week', p.kt)::date, DATE_TRUNC('year', p.kt)::date)
            AND n.date < LEAST(DATE_TRUNC('week', p.kt)::date + 7, (DATE_TRUNC('year', p.kt) + INTERVAL '1 year')::date)), 0) >= p.st) AS tuan_met,
         (p.kth IS NOT NULL AND p.sth > 0 AND COALESCE(SUM(n.sl) FILTER (WHERE
            n.date >= DATE_TRUNC('month', p.kth)::date AND n.date < (DATE_TRUNC('month', p.kth) + INTERVAL '1 month')::date), 0) >= p.sth) AS thang_met
       FROM p LEFT JOIN n ON n.hex = p.hex
       GROUP BY p.hex, p.kt, p.st, p.kth, p.sth`,
      [list],
      { timeoutMs: 15000 }
    );
    const moi = new Map<string, PlanMet>();
    for (const row of r.rows) moi.set(row.hex, { tuan: row.tuan_met === true, thang: row.thang_met === true });
    for (const hex of list) {
      const v = moi.get(hex);
      if (v) out.set(hex, v);
      // HEX không có dòng KH: nhớ "chưa đạt" (nơi gọi coi thiếu = chưa đạt nên kết quả như cũ) để lần sau khỏi hỏi lại
      planMetNho.ghi(hex, v ?? { tuan: false, thang: false });
    }
  } catch (error) {
    console.error('Lỗi tính KH kỳ đã đạt (vướng mắc):', error);
  }
  return out;
};
const stageOf = (bop: unknown): string | null => String(bop ?? '').trim().toUpperCase().match(/^(P\d{3}|GCVT)/)?.[1] ?? null;
const statusOf = (row: any): VmStatus =>
  (VM_STATUSES as readonly string[]).includes(row.status) ? row.status : row.is_resolved ? 'closed' : 'open';

// Chuyển 1 dòng vuong_mac (kèm extensions, photos, dòng sản xuất nếu có) sang JSON trả cho client
const mapVuongMacRow = (
  row: any,
  actor: VuongMacActor,
  createdDepartment: string | null = row.created_department ?? null,
  planMet?: PlanMet
) => {
  const perms = permsOf(actor, row.created_by, createdDepartment, row.handler);
  const hasProd = 'p_ten_cong_trinh' in row;
  const rawCt = hasProd ? (row.p_ten_cong_trinh ?? row.ten_cong_trinh) : row.ten_cong_trinh;
  return {
    id: row.id,
    hex: row.hex,
    category: row.category,
    content: row.content,
    isResolved: row.is_resolved,
    status: statusOf(row),
    priority: ((PRIORITIES as readonly string[]).includes(row.priority) ? row.priority : 'normal') as Priority,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedBy: row.updated_by,
    updatedAt: row.updated_at,
    handler: row.handler,
    bot: row.bot,
    solution: row.solution,
    note: row.note,
    // Chi tiết M6 Tiền (chỉ category money, còn lại null) — server/vuongMacTien.ts
    chiTiet: docChiTietTien(row.category, row.chi_tiet),
    resolvedNote: row.resolved_note,
    resolvedBy: row.resolved_by,
    resolvedAt: row.resolved_at,
    acceptedAt: row.accepted_at ?? null,
    acceptedBy: row.accepted_by ?? null,
    closedAt: row.closed_at ?? null,
    closedBy: row.closed_by ?? null,
    escalatedAt: row.escalated_at ?? null,
    extensions: Array.isArray(row.extensions) ? row.extensions : [],
    photos: Array.isArray(row.photos) ? row.photos : [],          // danh sách id ảnh
    createdDepartment,
    // Công đoạn / xưởng LÚC BÁO (cột lưu) — công đoạn hiện tại lấy ở bop
    stage: row.stage ?? (hasProd ? stageOf(row.p_bop) : null),
    xuong: workshopGroupOf(row.xuong ?? (hasProd ? row.p_xuong_chinh : null)) || null,
    congTrinh: rawCt ? canonicalProjectName(rawCt) : null,
    maCongTrinh: (hasProd ? row.p_ma_cong_trinh : null) ?? row.ma_cong_trinh ?? null,
    hangMuc: (hasProd ? row.p_ten_hang_muc : null) ?? row.ten_hang_muc ?? null,
    // Thông tin sản xuất hiện tại (chỉ khi truy vấn có nối bảng sản xuất)
    bop: hasProd ? (row.p_bop ?? null) : undefined,
    tinhTrang: hasProd ? (row.p_tinh_trang ?? null) : undefined,
    tinhTrangIpo: hasProd ? (row.p_tinh_trang_ipo ?? null) : undefined,
    pc: hasProd ? (row.p_ten_pc ?? null) : undefined,
    pm: hasProd ? (row.p_ten_pm ?? null) : undefined,
    deadline: hasProd ? planDate(row.p_khnk_tuan, row.p_khnk_thang, planMet) : undefined,
    ngayCanGiao: hasProd ? (row.p_ngay_can_giao ?? null) : undefined,
    perms,
    canModify: perms.edit,
  };
};
type VmRow = ReturnType<typeof mapVuongMacRow>;

const fetchOne = async (id: number | string, me: VuongMacActor) => {
  const ready = await hasWorkflowSchema();
  const r = await pool.query(`${selectVm(ready, true)} WHERE vm.id = $1`, [id]);
  if (!r.rows[0]) return null;
  const met = await planMetOf([r.rows[0].hex]);
  return mapVuongMacRow(r.rows[0], me, undefined, met.get(r.rows[0].hex));
};

// Dòng sản xuất hiện tại của 1 HEX (để lưu snapshot công đoạn / xưởng / công trình lúc báo)
const productionOfHex = async (hex: string) => {
  const r = await pool.query(
    `SELECT bop, xuong_chinh, ten_cong_trinh, ma_cong_trinh, ten_hang_muc
     FROM production_status_app WHERE hex::text = $1
     ORDER BY updated_at DESC NULLS LAST, id DESC LIMIT 1`, [hex]);
  const p = r.rows[0];
  if (!p) return null;
  return {
    stage: stageOf(p.bop),
    xuong: workshopGroupOf(p.xuong_chinh) || null,
    tenCongTrinh: p.ten_cong_trinh ?? null, maCongTrinh: p.ma_cong_trinh ?? null, tenHangMuc: p.ten_hang_muc ?? null,
  };
};

// ---------- Ảnh đính kèm vướng mắc: tải lên / xem / xoá ----------
const MAX_PHOTOS_PER_ITEM = 5;
const isJpeg = (b: Buffer) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;

// Tải 1 ảnh lên (body = bytes JPEG thô, mỗi request 1 ảnh)
// Thao tác GHI (tạo / sửa / bình luận / gia hạn / xoá…) yêu cầu tài khoản còn hoạt động: JWT còn hạn tới 8 giờ sau khi
// tài khoản bị khoá. POST chỉ đọc (/list, /hex-bulk) và mọi GET bỏ qua. Khoá => 401 (frontend tự đăng xuất).
app.use('/api/vuong-mac', (req: Request, res: Response, next: () => void) => {
  if (req.method === 'GET' || req.method === 'OPTIONS' || /^\/(list|hex-bulk)\/?$/i.test(req.path)) return next();
  authenticateJWT(req, res, async () => {
    try {
      // Đọc thẳng DB (không cache) đủ 4 cột rồi gắn vào req: handler (getVuongMacActor) dùng lại đúng dòng này thay vì
      // đọc bảng users lần nữa — vẫn kiểm chặt từng request, bớt 1 câu
      const r = await pool.query('SELECT department, full_name, is_active, role FROM users WHERE id = $1', [req.user!.id]);
      if (r.rows[0]?.is_active !== true) { res.status(401).json({ success: false, message: 'Tài khoản đã bị khoá hoặc không còn tồn tại' }); return; }
      (req as ReqCoActor).vmActorRow = r.rows[0];
      next();
    } catch (error) {
      console.error('Lỗi kiểm tra tài khoản vướng mắc:', error);
      res.status(500).json({ success: false, message: 'Lỗi hệ thống' });
    }
  });
});

app.post(
  '/api/vuong-mac/:id/photos',
  authenticateJWT,
  express.raw({ type: 'image/*', limit: '2mb' }),
  async (req: Request, res: Response) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) return res.status(400).json({ success: false, message: 'ID không hợp lệ' });

      const buf = req.body as Buffer;
      if (!Buffer.isBuffer(buf) || buf.length === 0) {
        return res.status(400).json({ success: false, message: 'Không có dữ liệu ảnh' });
      }
      if (!isJpeg(buf)) {
        return res.status(400).json({ success: false, message: 'Chỉ nhận ảnh JPEG' });
      }

      const me = await getVuongMacActor(req);
      await hasWorkflowSchema(); // đọc cờ cột chi_tiet
      const existing = await pool.query(
        `SELECT vm.created_by, vm.handler, vm.category, u.department AS created_department${coCotChiTiet() ? ', vm.chi_tiet' : ''}
         FROM vuong_mac vm LEFT JOIN users u ON u.username = vm.created_by
         WHERE vm.id = $1`,
        [id]
      );
      if (existing.rows.length === 0) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy vướng mắc' });
      }
      const old = existing.rows[0];
      if (!canModifyVuongMac(me, old.created_by, old.created_department, old.handler)) {
        return res.status(403).json({ success: false, message: 'Không có quyền thêm ảnh' });
      }

      const cnt = await pool.query('SELECT COUNT(*) FROM vuong_mac_photo WHERE vuong_mac_id = $1', [id]);
      // M6 "Một HEX nhiều giá": thêm 1 ảnh sản phẩm dùng chung cho cả nhóm mã (cột hình ảnh của bảng mã)
      const ctAnh = docChiTietTien(old.category, old.chi_tiet);
      const toiDa = MAX_PHOTOS_PER_ITEM + (ctAnh?.loai === 'nhieu_gia' ? 1 : 0);
      if (Number(cnt.rows[0].count) >= toiDa) {
        return res.status(400).json({ success: false, message: `Tối đa ${toiDa} ảnh` });
      }

      const r = await pool.query(
        `INSERT INTO vuong_mac_photo (vuong_mac_id, data, mime, size, created_by)
         VALUES ($1, $2, 'image/jpeg', $3, $4) RETURNING id`,
        [id, buf, buf.length, me.username]
      );
      res.json({ success: true, data: { id: r.rows[0].id } });
    } catch (error) {
      console.error('Lỗi upload ảnh vuong-mac:', error);
      res.status(500).json({ success: false, message: 'Lỗi hệ thống' });
    }
  }
);

// GET đọc dữ liệu (/all, /stats, /item, /log): tài khoản đã khoá / không còn => 401 (frontend tự đăng xuất) như /photo.
// Dùng cache quyền 60 giây (permissions.loadUserAccess) — admin khoá tài khoản thì cache được xoá ngay.
const requireActiveUser = async (req: Request, res: Response, next: () => void) => {
  try {
    if (!(await loadUserAccess(req.user!.id)).active) {
      res.status(401).json({ success: false, message: 'Tài khoản đã bị khoá hoặc không còn tồn tại' });
      return;
    }
    next();
  } catch (error) {
    console.error('Lỗi kiểm tra tài khoản vướng mắc:', error);
    res.status(500).json({ success: false, message: 'Lỗi hệ thống' });
  }
};

// Lấy 1 ảnh (cần token nên client fetch -> blob -> objectURL).
// Quyền xem ảnh = quyền xem vướng mắc: mọi tài khoản ĐANG HOẠT ĐỘNG (danh sách vướng mắc
// không lọc phòng ban). Chỉ trả ảnh thuộc vướng mắc còn tồn tại; tài khoản đã bị khoá thì
// không xem được dù token cũ còn hạn.
app.get('/api/vuong-mac/photo/:photoId', authenticateJWT, async (req: Request, res: Response) => {
  try {
    const photoId = Number(req.params.photoId);
    if (!Number.isInteger(photoId) || photoId <= 0) return res.status(400).json({ error: 'Invalid id' });

    // Cache quyền 60 giây (như requireActiveUser): mỗi ảnh khỏi tốn 1 câu SELECT users; admin khoá thì cache bị xoá ngay
    if (!(await loadUserAccess(req.user!.id)).active) return res.status(401).json({ error: 'Tài khoản không còn hoạt động' });

    const r = await pool.query(
      `SELECT ph.data
       FROM vuong_mac_photo ph
       JOIN vuong_mac vm ON vm.id = ph.vuong_mac_id
       WHERE ph.id = $1`,
      [photoId]
    );
    if (r.rows.length === 0) return res.status(404).json({ error: 'Not found' });
    // Upload chỉ nhận JPEG (kiểm tra magic bytes) -> luôn trả image/jpeg, không tin cột mime
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=31536000, immutable');
    res.send(r.rows[0].data);
  } catch (error) {
    console.error('Lỗi lấy ảnh vuong-mac:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// Xóa 1 ảnh
app.delete('/api/vuong-mac/photo/:photoId', authenticateJWT, async (req: Request, res: Response) => {
  try {
    const photoId = Number(req.params.photoId);
    if (!Number.isInteger(photoId)) return res.status(400).json({ success: false, message: 'ID không hợp lệ' });

    const me = await getVuongMacActor(req);
    const r = await pool.query(
      `SELECT vm.created_by, vm.handler, u.department AS created_department
       FROM vuong_mac_photo ph
       JOIN vuong_mac vm ON vm.id = ph.vuong_mac_id
       LEFT JOIN users u ON u.username = vm.created_by
       WHERE ph.id = $1`,
      [photoId]
    );
    if (r.rows.length === 0) return res.status(404).json({ success: false, message: 'Không tìm thấy ảnh' });
    if (!canModifyVuongMac(me, r.rows[0].created_by, r.rows[0].created_department, r.rows[0].handler)) {
      return res.status(403).json({ success: false, message: 'Không có quyền xóa ảnh' });
    }
    await pool.query('DELETE FROM vuong_mac_photo WHERE id = $1', [photoId]);
    res.json({ success: true });
  } catch (error) {
    console.error('Lỗi xóa ảnh vuong-mac:', error);
    res.status(500).json({ success: false, message: 'Lỗi hệ thống' });
  }
});

// Lấy toàn bộ vướng mắc cho danh sách hex (không nối bảng sản xuất: nơi gọi đã có sẵn dữ liệu sản xuất)
app.post('/api/vuong-mac/list', authenticateJWT, async (req: Request, res: Response) => {
  try {
    const hexes = Array.isArray(req.body?.hexes)
      ? req.body.hexes.map((h: unknown) => String(h)).filter(Boolean)
      : [];
    if (hexes.length === 0) return res.json({});
    if (hexes.length > 2000) return res.status(400).json({ error: 'Too many hexes' });

    const actor = await getVuongMacActor(req);
    const ready = await hasWorkflowSchema();
    const r = await timedQuery(
      `${selectVm(ready, false)}
       WHERE vm.hex = ANY($1::text[])
       ORDER BY vm.hex, vm.created_at ASC`,
      [hexes]
    );

    const out: Record<string, any[]> = {};
    r.rows.forEach(row => {
      if (!out[row.hex]) out[row.hex] = [];
      out[row.hex].push(mapVuongMacRow(row, actor));
    });
    res.json(out);
  } catch (error) {
    console.error('Lỗi /api/vuong-mac/list:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// 1 vướng mắc (mở từ thông báo / đường dẫn chia sẻ)
app.get('/api/vuong-mac/item/:id', authenticateJWT, requireActiveUser, async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ success: false, message: 'ID không hợp lệ' });
    const me = await getVuongMacActor(req);
    const row = await fetchOne(id, me);
    if (!row) return res.status(404).json({ success: false, message: 'Không tìm thấy vướng mắc (có thể đã bị xoá)' });
    res.json({ success: true, data: row });
  } catch (error) {
    console.error('Lỗi /api/vuong-mac/item:', error);
    res.status(500).json({ success: false, message: 'Lỗi hệ thống' });
  }
});

// ============================================================================
// DANH SÁCH (app điện thoại + màn quản lý)
//   status : open (chưa xong: open+doing) | resolved (done+closed) | all      — tương thích cũ
//   st     : danh sách trạng thái cụ thể, ngăn bằng dấu phẩy (open,doing,done,closed) — ưu tiên hơn status
//   status : ... | notclosed (chưa đóng: open+doing+done — khớp "Việc tôi đã báo" khi đi cùng mine=reporter, không gửi st)
//   mine   : 1 (tôi tạo hoặc tôi xử lý) | assignee (tôi xử lý, hoặc tôi tạo mà chưa giao ai) | reporter (tôi tạo) | confirm (tôi tạo, chờ tôi xác nhận)
//   handler: tên người xử lý | __none__ (chưa giao);  stage: P001… | GCVT | "Chưa rõ" (theo cột lưu, không có thì theo bop)
//   due    : overdue | soon (theo hạn BOT, chỉ dòng chưa xong)
//   Chọn nhiều: category, loaiTien, priority, due, stage, xuong ngăn ","; handler, congTrinh ngăn "|" (luôn có "|" cuối) — xem server/vuongMacLoc.ts
//   sort   : bot (hạn BOT gần nhất) | oldest | priority | (mặc định: mới tạo trước)
//   xuong, congTrinh, handler, stage, priority, category, q, from, to, page, pageSize
// ============================================================================
// handler=__none__ (chưa giao) — đọc ở server/vuongMacLoc.ts (VM_NONE)
const STAGE_UNKNOWN = 'CHƯA RÕ';
// congTrinh=__none__ : không xác định được công trình (tên rỗng ở cả dòng sản xuất lẫn bản ghi) — nhóm "Chưa rõ" của dashboard
const PROJECT_NONE = '__none__';
app.get('/api/vuong-mac/all', authenticateJWT, requireActiveUser, async (req: Request, res: Response) => {
  try {
    const status = String(req.query.status || 'open');
    const stList = String(req.query.st || '').split(',').map(s => s.trim()).filter(s => (VM_STATUSES as readonly string[]).includes(s)) as VmStatus[];
    // Bộ lọc chọn nhiều (category / loaiTien / priority / due / stage: phẩy; handler / congTrinh: "|") — 1 giá trị cũ vẫn đọc được
    const loc = docLocVuongMac(req.query as Record<string, unknown>, { categories: FIVE_M_CATEGORIES, loaiTien: LOAI_TIEN, priorities: PRIORITIES });
    const q = String(req.query.q || '').trim();
    const page = Math.max(1, Number(req.query.page) || 1);
    const pageSize = Math.min(200, Math.max(1, Number(req.query.pageSize) || 30));

    const mine = String(req.query.mine || '');
    const dueSet = new Set<string>(loc.due);
    const sort = String(req.query.sort || '');
    const from = String(req.query.from || '');
    const to = String(req.query.to || '');
    // xuong=__none__ (hoặc 'Chưa rõ'): không xác định được xưởng — nhóm "Chưa rõ" của dashboard byXuong
    const xuongRaw = String(req.query.xuong || '').split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
    const xuongNone = xuongRaw.some(x => x === PROJECT_NONE.toUpperCase() || x === STAGE_UNKNOWN);
    const xuongList = expandWorkshops(xuongRaw.filter(x => x !== PROJECT_NONE.toUpperCase() && x !== STAGE_UNKNOWN));
    if ((from && !DAY_RE.test(from)) || (to && !DAY_RE.test(to))) {
      return res.status(400).json({ success: false, message: 'Ngày không hợp lệ' });
    }

    const me = await getVuongMacActor(req);
    const ready = await hasWorkflowSchema();
    const conds: string[] = [];
    const params: any[] = [];

    // Trạng thái
    const statusExpr = ready ? 'b.status' : `(CASE WHEN b.is_resolved THEN 'closed' ELSE 'open' END)`;
    if (stList.length) {
      // Chưa chạy SQL: doing ~ open, done ~ closed
      const mapped = ready ? stList : [...new Set(stList.map(s => (s === 'doing' ? 'open' : s === 'done' ? 'closed' : s)))];
      params.push(mapped);
      conds.push(`${statusExpr} = ANY($${params.length}::text[])`);
    } else if (status === 'open') conds.push('b.is_resolved = FALSE');
    else if (status === 'resolved') conds.push('b.is_resolved = TRUE');
    // Chưa đóng (open+doing+done) — khớp phép đếm "Việc tôi đã báo" (stats mine.reported)
    else if (status === 'notclosed') conds.push(ready ? `b.status <> 'closed'` : 'b.is_resolved = FALSE');

    const dkCat = dkLoai(loc.category, params);
    if (dkCat) conds.push(dkCat);
    // loaiTien (chỉ khi danh sách loại có money, cột chi_tiet đã có): nhieu_gia | gia_thap_gcvt | vat_tu_vuot_gia | none (chưa phân loại)
    // Lọc ở câu SQL nên tổng + phân trang đúng theo bộ lọc
    if (coCotChiTiet()) {
      const dkTien = dkLoaiTien(loc.category, loc.loaiTien, params);
      if (dkTien) conds.push(dkTien);
    }
    // Thoát ký tự đại diện % _ \ trong chữ tìm (như hex-search)
    const likeEsc = (v: string) => v.replace(/[\\%_]/g, m => `\\${m}`);
    if (q) {
      params.push(`%${likeEsc(q)}%`);
      const n = params.length;
      conds.push(`(b.content ILIKE $${n} OR b.handler ILIKE $${n} OR b.created_by ILIKE $${n}
                   OR b.hex ILIKE $${n} OR COALESCE(b.p_ten_cong_trinh, b.ten_cong_trinh) ILIKE $${n}
                   OR COALESCE(b.p_ten_hang_muc, b.ten_hang_muc) ILIKE $${n})`);
    }
    if (from) {
      params.push(from);
      conds.push(`b.created_at >= ($${params.length}::date::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')`);
    }
    if (to) {
      params.push(to);
      conds.push(`b.created_at < (($${params.length}::date + 1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')`);
    }
    // Chỉ đẩy tham số thực sự dùng: tham số khai báo mà câu lệnh không tham chiếu => Postgres báo
    // "could not determine data type of parameter" (lỗi 500 khi lọc "Tôi báo" / "Tôi xử lý")
    const creatorCond = () => { params.push(me.username); return `b.created_by = $${params.length}`; };
    // Người xử lý = họ tên HOẶC tên đăng nhập của tôi (như isHandler)
    const handlerCond = () => {
      params.push(me.fullName ?? '', me.username);
      const n = params.length - 1;
      return `(($${n}::text <> '' AND LOWER(TRIM(b.handler)) = LOWER(TRIM($${n}::text)))
               OR LOWER(TRIM(b.handler)) = LOWER(TRIM($${n + 1}::text)))`;
    };
    // "Tôi phải xử lý" = tôi là người xử lý, hoặc tôi báo mà chưa giao ai (như stats mine.open)
    if (mine === 'assignee') conds.push(`(${handlerCond()} OR (${creatorCond()} AND COALESCE(TRIM(b.handler), '') = ''))`);
    else if (mine === 'reporter') conds.push(creatorCond());
    else if (mine === 'confirm') conds.push(`${creatorCond()} AND ${statusExpr} = 'done'`);
    else if (mine) conds.push(`(${creatorCond()} OR ${handlerCond()})`);
    if (xuongList.length || xuongNone) {
      // Như dashboard: nhóm xưởng của (xưởng lưu lúc báo, không có thì xưởng dòng sản xuất) HOẶC xưởng dòng sản xuất khớp;
      // "Chưa rõ" = nhóm xưởng rỗng
      const xuongExpr = workshopGroupSql(`COALESCE(${ready ? 'b.xuong, ' : ''}b.p_xuong_chinh)`);
      const ors: string[] = [];
      if (xuongList.length) {
        params.push(xuongList);
        const n = params.length;
        ors.push(`${xuongExpr} = ANY($${n}::text[])`, `UPPER(TRIM(COALESCE(b.p_xuong_chinh, ''))) = ANY($${n}::text[])`);
      }
      if (xuongNone) ors.push(`${xuongExpr} = ''`);
      conds.push(`(${ors.join(' OR ')})`);
    }
    // Tên công trình: dòng sản xuất trước, rỗng thì lấy tên lưu lúc báo (như dashboard byProject)
    const projectExpr = `COALESCE(NULLIF(TRIM(b.p_ten_cong_trinh), ''), b.ten_cong_trinh)`;
    if (loc.congTrinhNone || loc.congTrinh.length) {
      const ve: string[] = [];
      if (loc.congTrinhNone) ve.push(`COALESCE(TRIM(${projectExpr}), '') = ''`);
      // Client gửi tên chuẩn (canonicalProjectName) => mở rộng ra mọi cách viết của cùng công trình, so khớp
      // chính xác (đã chuẩn hoá). Tên không mở rộng được (tên lạ / bảng tên lỗi) => giữ ILIKE '%tên%' như cũ.
      let daSan = true;
      try { await ensureProjectAliases(); } catch (error) { daSan = false; console.error('Lỗi mở rộng tên công trình (vướng mắc):', error); }
      const chinhXac: string[] = [];
      for (const ten of loc.congTrinh) {
        let names: string[] = [];
        if (daSan) {
          try { names = expandProjectNames([ten]); } catch (error) { console.error('Lỗi mở rộng tên công trình (vướng mắc):', error); }
        }
        if (names.length > 1) chinhXac.push(...names);
        else { params.push(`%${likeEsc(ten)}%`); ve.push(`${projectExpr} ILIKE $${params.length}`); }
      }
      if (chinhXac.length) { params.push([...new Set(chinhXac)]); ve.push(`${normNameSql(projectExpr)} = ANY($${params.length}::text[])`); }
      const dk = hoac(ve);
      if (dk) conds.push(dk);
    }
    // handler=__none__ : "Chưa giao" (chưa có người xử lý); nhiều người => ngăn "|"
    const dkHandler = dkNguoiXuLy(loc.handler, loc.handlerNone, params);
    if (dkHandler) conds.push(dkHandler);
    // Công đoạn như byStage của dashboard: cột lưu lúc báo, không có thì suy từ bop dòng sản xuất (stageOf);
    // "Chưa rõ" = không xác định được
    const stageExpr = `COALESCE(b.stage, substring(UPPER(TRIM(b.p_bop)) from '^(P[0-9]{3}|GCVT)'))`;
    const dkStage = dkCongDoan(stageExpr, loc.stage, loc.stageChuaRo, params);
    if (dkStage) conds.push(dkStage);
    if (ready) { const dkPri = dkUuTien(loc.priority, params); if (dkPri) conds.push(dkPri); }

    // Lọc / sắp theo hạn BOT phải đọc BOT (dạng chữ) nên làm ở Node: lấy hết dòng khớp rồi tự phân trang.
    // Chỉ áp cho vướng mắc CHƯA xong nên số dòng nhỏ.
    const byBot = dueSet.size > 0 || sort === 'bot';
    if (dueSet.size) conds.push('b.is_resolved = FALSE');
    if (!byBot) params.push(pageSize, (page - 1) * pageSize);

    const orderBy = sort === 'oldest'
      ? 'b.is_resolved ASC, b.created_at ASC'
      : sort === 'priority' && ready
        ? `b.is_resolved ASC, CASE b.priority WHEN 'urgent' THEN 0 WHEN 'high' THEN 1 ELSE 2 END, b.created_at DESC`
        : 'b.is_resolved ASC, b.created_at DESC';

    const r = await timedQuery(
      `WITH base AS (${selectVm(ready, true)})
       SELECT b.*, COUNT(*) OVER() AS total
       FROM base b
       ${conds.length ? 'WHERE ' + conds.join(' AND ') : ''}
       ORDER BY ${orderBy}
       ${byBot ? '' : `LIMIT $${params.length - 1} OFFSET $${params.length}`}`,
      params,
      { timeoutMs: 20000 }
    );

    let rows = r.rows;
    let total = rows[0] ? Number(rows[0].total) : 0;
    if (byBot) {
      const now = Date.now();
      if (dueSet.size) rows = rows.filter(row => dueSet.has(dueState(row, now)));
      if (sort === 'bot') {
        // Chưa xong trước; trong đó hạn BOT sớm nhất trước, không có BOT xuống cuối
        const endOf = (row: any) => hanCua(row)?.getTime() ?? Number.POSITIVE_INFINITY;
        rows = [...rows].sort((a, b) =>
          Number(a.is_resolved) - Number(b.is_resolved) || endOf(a) - endOf(b));
      }
      total = rows.length;
      rows = rows.slice((page - 1) * pageSize, page * pageSize);
    }

    res.json({
      success: true,
      total,
      page,
      pageSize,
      workflow: ready,
      data: await (async () => {
        const met = await planMetOf(rows.map(row => row.hex));
        return rows.map(row => mapVuongMacRow(row, me, undefined, met.get(row.hex)));
      })(),
    });
  } catch (e) {
    console.error('Lỗi /api/vuong-mac/all:', e);
    res.status(500).json({ success: false, message: 'Lỗi hệ thống' });
  }
});

// ============================================================================
// SỐ LIỆU MÀN "TỔNG QUAN" (app điện thoại): việc của tôi, theo trạng thái / hạn / loại / xưởng / công trình
// ============================================================================
interface VmStatsTho { rows: any[]; day: { created_today: unknown; resolved_today: unknown; closed_today: unknown } }
const vmStatsNho = taoNhoNgan<VmStatsTho>(() => hanPhienBan(20_000), 2);
// 1 câu thay cho 2 câu chạy song song (trước chiếm cả 2 kết nối của pool): 3 số đếm hôm nay (luôn đúng 1 dòng) nối
// trái với các vướng mắc chưa đóng => không có dòng mở nào vẫn còn 1 dòng mang 3 số đếm (id NULL, bỏ ở Node).
const docVmStats = async (ready: boolean): Promise<VmStatsTho> => {
  const r = await timedQuery(
    `WITH d AS (SELECT (date_trunc('day', now() AT TIME ZONE 'Asia/Ho_Chi_Minh') AT TIME ZONE 'Asia/Ho_Chi_Minh') AS start)
     SELECT c.created_today, c.resolved_today, c.closed_today, o.*
     FROM (
       SELECT
         (SELECT COUNT(*) FROM vuong_mac, d WHERE created_at >= d.start) AS created_today,
         (SELECT COUNT(*) FROM vuong_mac, d WHERE is_resolved AND resolved_at >= d.start) AS resolved_today
         ${ready ? `, (SELECT COUNT(*) FROM vuong_mac, d WHERE closed_at >= d.start) AS closed_today` : ', 0 AS closed_today'}
     ) c
     LEFT JOIN (
       SELECT vm.id, vm.category, vm.handler, vm.created_by, vm.bot, vm.is_resolved, vm.created_at,
              ${ready ? 'vm.status, vm.priority, vm.xuong, vm.escalated_at, vm.ten_cong_trinh,' : `NULL AS status, NULL AS priority, NULL AS xuong, NULL AS escalated_at, NULL AS ten_cong_trinh,`}
              EXISTS (SELECT 1 FROM vuong_mac_extension e WHERE e.vuong_mac_id = vm.id) AS has_ext,
              p.ten_cong_trinh AS p_ten_cong_trinh, p.xuong_chinh AS p_xuong_chinh
       FROM vuong_mac vm
       LEFT JOIN LATERAL (
         SELECT ten_cong_trinh, xuong_chinh FROM production_status_app
         WHERE hex::text = vm.hex ORDER BY updated_at DESC NULLS LAST, id DESC LIMIT 1
       ) p ON TRUE
       WHERE ${ready ? `vm.status <> 'closed'` : 'vm.is_resolved = FALSE'}
     ) o ON TRUE`
  );
  return tachVmStats(r.rows);
};
/** Tách kết quả câu gộp /stats: 3 số đếm lấy ở dòng đầu, dòng không có vướng mắc (id NULL) bị bỏ. Hàm thuần. */
const tachVmStats = (rows: any[]): VmStatsTho => ({
  rows: rows.filter(row => row.id !== null && row.id !== undefined),
  day: {
    created_today: rows[0]?.created_today ?? 0,
    resolved_today: rows[0]?.resolved_today ?? 0,
    closed_today: rows[0]?.closed_today ?? 0,
  },
});
// Bảng điều khiển: dòng thô theo (cột quy trình, mốc đầu kỳ) nhớ 60 giây — đổi bộ lọc xưởng / kỳ trong cùng 12 tuần
// là trúng (lọc làm ở Node). Không phụ thuộc người dùng; quyền vẫn kiểm trước khi đọc bản nhớ.
const vmDashboardNho = taoNhoNgan<any[]>(() => hanPhienBan(60_000), 4);
// Vướng mắc đang mở gộp theo công trình (/by-project bên dưới): vướng mắc đổi bất kỳ lúc nào (không có phiên bản bảng)
// => giữ 1 phút, dùng chung lượt đang tính
type VmByProject = { ma: string; ten: string; open: number; overdue: number }[];
const vmByProjectNho = taoNhoNgan<VmByProject>(() => hanPhienBan(60_000), 1);
/** Gọi ngay sau mỗi thao tác ghi thành công: người vừa thao tác thấy số mới ở instance này */
const xoaNhoVuongMac = () => { vmStatsNho.xoa(); vmDashboardNho.xoa(); vmByProjectNho.xoa(); };

app.get('/api/vuong-mac/stats', authenticateJWT, requireActiveUser, async (req: Request, res: Response) => {
  try {
    const me = await getVuongMacActor(req);
    const ready = await hasWorkflowSchema();
    // Dữ liệu thô (dòng chưa đóng + 3 số đếm hôm nay) không phụ thuộc người dùng: nhớ 20 giây, xoá ngay khi có thao tác
    // ghi ở instance này. Phần "của tôi" + quá hạn / sắp hạn vẫn tính bên dưới theo `me` và giờ hiện tại ở mỗi request.
    const { rows: openRows, day: dayRow } = await vmStatsNho.lay(String(ready), () => docVmStats(ready));
    const openR = { rows: openRows }, dayR = { rows: [dayRow] };

    const now = Date.now();
    const s = {
      open: 0, doing: 0, waiting: 0, overdue: 0, soon: 0, extended: 0, noBot: 0, urgent: 0, escalated: 0,
      mine: { open: 0, overdue: 0, soon: 0, doing: 0, waiting: 0, reported: 0 },
      byCategory: {} as Record<string, number>,
      byStatus: { open: 0, doing: 0, done: 0 } as Record<string, number>,
    };
    const projects = new Map<string, { open: number; overdue: number }>();
    const xuongs = new Map<string, { open: number; overdue: number }>();
    for (const row of openR.rows) {
      const st = statusOf(row);
      const d = dueState(row, now);
      const active = st === 'open' || st === 'doing';
      s.byStatus[st] = (s.byStatus[st] ?? 0) + 1;
      if (st === 'done') s.waiting++;
      const creator = row.created_by === me.username;
      const handlerMe = isHandler(me, row.handler);
      if (creator && st !== 'closed') s.mine.reported++;
      if (creator && st === 'done') s.mine.waiting++;
      if (!active) continue;
      s.open++;
      if (st === 'doing') s.doing++;
      if (d === 'overdue') s.overdue++;
      else if (d === 'soon') s.soon++;
      else if (d === 'none') s.noBot++;
      if (row.has_ext) s.extended++;
      if (row.priority === 'urgent') s.urgent++;
      if (row.escalated_at) s.escalated++;
      s.byCategory[row.category] = (s.byCategory[row.category] ?? 0) + 1;
      if (handlerMe || (creator && !row.handler)) {
        s.mine.open++;
        if (st === 'doing') s.mine.doing++;
        if (d === 'overdue') s.mine.overdue++;
        else if (d === 'soon') s.mine.soon++;
      }
      const name = String(row.p_ten_cong_trinh ?? '').trim() || String(row.ten_cong_trinh ?? '').trim();
      if (name) {
        const k = canonicalProjectName(name);
        const e = projects.get(k) ?? { open: 0, overdue: 0 };
        e.open++; if (d === 'overdue') e.overdue++;
        projects.set(k, e);
      }
      const x = workshopGroupOf(row.xuong ?? row.p_xuong_chinh ?? '');
      if (x) {
        const e = xuongs.get(x) ?? { open: 0, overdue: 0 };
        e.open++; if (d === 'overdue') e.overdue++;
        xuongs.set(x, e);
      }
    }
    const topProjects = [...projects.entries()]
      .map(([name, e]) => ({ name, ...e }))
      .sort((a, b) => b.overdue - a.overdue || b.open - a.open)
      .slice(0, 5);
    const byXuong = [...xuongs.entries()]
      .map(([name, e]) => ({ name, ...e }))
      .sort((a, b) => b.overdue - a.overdue || b.open - a.open);

    res.json({
      success: true,
      workflow: ready,
      ...s,
      createdToday: Number(dayR.rows[0]?.created_today ?? 0),
      resolvedToday: Number(dayR.rows[0]?.resolved_today ?? 0),
      closedToday: Number(dayR.rows[0]?.closed_today ?? 0),
      topProjects,
      byXuong,
      fullName: me.fullName,
      generatedAt: new Date(now).toISOString(),
    });
  } catch (e) {
    console.error('Lỗi /api/vuong-mac/stats:', e);
    res.status(500).json({ success: false, message: 'Lỗi hệ thống' });
  }
});

// ============================================================================
// BẢNG ĐIỀU KHIỂN CHO QUẢN LÝ (desktop): kỳ [from, to] (mặc định 30 ngày), lọc xưởng.
// Trả: tổng theo trạng thái / hạn; theo loại, xưởng, công đoạn, người xử lý, công trình;
// tuổi vướng mắc chưa xong; chuỗi theo tuần 12 tuần; thời gian nhận / xử lý / đóng trung bình.
// ============================================================================
const hoursBetween = (a: unknown, b: unknown) => {
  const x = a ? new Date(String(a)).getTime() : NaN, y = b ? new Date(String(b)).getTime() : NaN;
  return Number.isFinite(x) && Number.isFinite(y) && y >= x ? (y - x) / 3_600_000 : null;
};
const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);
const vnDay = (d: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(d);
// Cộng ngày / thứ Hai đầu tuần trên CHUỖI ngày 'YYYY-MM-DD' bằng giờ UTC — không phụ thuộc múi giờ máy chủ (trước
// dùng getDay()/setDate() theo giờ máy: chạy UTC như Vercel thì tuần bắt đầu thứ Ba, vướng mắc thứ Hai lệch tuần)
const addDaysStr = (day: string, n: number) => { const d = new Date(`${day}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const mondayOf = (day: string) => { const d = new Date(`${day}T00:00:00Z`); return addDaysStr(day, -((d.getUTCDay() + 6) % 7)); };

app.get('/api/vuong-mac/dashboard', authenticateJWT, async (req: Request, res: Response) => {
  try {
    // Bảng điều khiển quản lý: cần quyền "Vướng mắc sản xuất (quản lý)" như menu bản máy tính (/all, /stats để mở cho app)
    if (!(await userHasPermission(req, 'vuong_mac'))) return res.status(403).json({ error: 'Không có quyền xem bảng điều khiển vướng mắc' });
    const ready = await hasWorkflowSchema();
    const today = vnDay(new Date());
    const to = DAY_RE.test(String(req.query.to || '')) ? String(req.query.to) : today;
    const from = DAY_RE.test(String(req.query.from || '')) ? String(req.query.from) : addDaysStr(to, -29);
    const xuongList = expandWorkshops(String(req.query.xuong || '').split(',').map(s => s.trim().toUpperCase()).filter(Boolean));

    // 12 tuần gần nhất (thứ Hai -> Chủ nhật) cho chuỗi theo tuần
    const seriesFrom = addDaysStr(mondayOf(to), -7 * 11);
    const lo = from < seriesFrom ? from : seriesFrom;

    const r = { rows: await vmDashboardNho.lay(`${ready}|${lo}`, async () => (await timedQuery(
      `SELECT vm.id, vm.hex, vm.category, vm.content, vm.handler, vm.created_by, vm.created_at, vm.bot, vm.is_resolved,
              vm.resolved_at, vm.updated_at,
              ${ready
                ? 'vm.status, vm.priority, vm.stage, vm.xuong, vm.ten_cong_trinh, vm.accepted_at, vm.closed_at, vm.escalated_at,'
                : 'NULL AS status, NULL AS priority, NULL AS stage, NULL AS xuong, NULL AS ten_cong_trinh, NULL AS accepted_at, vm.resolved_at AS closed_at, NULL AS escalated_at,'}
              p.ten_cong_trinh AS p_ten_cong_trinh, p.xuong_chinh AS p_xuong_chinh, p.bop AS p_bop,
              EXISTS (SELECT 1 FROM vuong_mac_extension e WHERE e.vuong_mac_id = vm.id) AS has_ext
       FROM vuong_mac vm
       LEFT JOIN LATERAL (
         SELECT ten_cong_trinh, xuong_chinh, bop FROM production_status_app
         WHERE hex::text = vm.hex ORDER BY updated_at DESC NULLS LAST, id DESC LIMIT 1
       ) p ON TRUE
       WHERE ${ready ? `vm.status <> 'closed'` : 'vm.is_resolved = FALSE'}
          OR vm.created_at >= ($1::date::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')
          OR vm.resolved_at >= ($1::date::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')
          ${ready ? `OR vm.closed_at >= ($1::date::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')` : ''}`,
      [lo],
      { timeoutMs: 20000 }
    )).rows) };

    const now = Date.now();
    const inPeriod = (ts: unknown) => { const d = ts ? vnDay(new Date(String(ts))) : ''; return !!d && d >= from && d <= to; };
    type Agg = { open: number; doing: number; waiting: number; overdue: number; soon: number; created: number; done: number; closed: number; doneHours: number[] };
    const newAgg = (): Agg => ({ open: 0, doing: 0, waiting: 0, overdue: 0, soon: 0, created: 0, done: 0, closed: 0, doneHours: [] });
    const group = (m: Map<string, Agg>, k: string) => { let e = m.get(k); if (!e) { e = newAgg(); m.set(k, e); } return e; };
    const byCategory = new Map<string, Agg>(), byXuong = new Map<string, Agg>(), byStage = new Map<string, Agg>(),
      byHandler = new Map<string, Agg>(), byProject = new Map<string, Agg>();
    const totals = newAgg();
    let noBot = 0, escalated = 0, urgent = 0, extendedActive = 0;
    const acceptHours: number[] = [], doneHours: number[] = [], closeHours: number[] = [];
    const aging = { d1: 0, d3: 0, d7: 0, d14: 0, more: 0 };
    const weeks = new Map<string, { start: string; created: number; done: number; closed: number }>();
    for (let i = 0; i < 12; i++) {
      const k = addDaysStr(seriesFrom, i * 7);
      weeks.set(k, { start: k, created: 0, done: 0, closed: 0 });
    }
    const weekKeyOf = (ts: unknown) => {
      if (!ts) return null;
      const k = mondayOf(vnDay(new Date(String(ts))));
      return weeks.has(k) ? k : null;
    };
    // Người xử lý gộp không phân biệt hoa / thường (lọc handler= ở /all cũng vậy); hiện cách viết gặp đầu tiên
    const handlerDisplay = new Map<string, string>();
    const oldest: any[] = [];

    for (const row of r.rows) {
      const st = statusOf(row);
      const xuong = workshopGroupOf(row.xuong ?? row.p_xuong_chinh ?? '') || 'Chưa rõ';
      if (xuongList.length && !xuongList.includes(xuong) && !xuongList.includes(String(row.p_xuong_chinh ?? '').toUpperCase().trim())) continue;
      const stage = row.stage ?? stageOf(row.p_bop) ?? 'Chưa rõ';
      // Tên dòng sản xuất trước, rỗng thì tên lưu lúc báo (khớp lọc congTrinh / __none__ của /all)
      const projectName = String(row.p_ten_cong_trinh ?? '').trim() || String(row.ten_cong_trinh ?? '').trim();
      const project = projectName ? canonicalProjectName(projectName) : 'Chưa rõ';
      const hRaw = String(row.handler ?? '').trim();
      const hKey = hRaw.toLowerCase();
      if (hRaw && !handlerDisplay.has(hKey)) handlerDisplay.set(hKey, hRaw);
      const handlerName = hRaw ? handlerDisplay.get(hKey)! : 'Chưa giao';
      const groups = [totals, group(byCategory, row.category), group(byXuong, xuong), group(byStage, stage),
        group(byHandler, handlerName), group(byProject, project)];
      const active = st === 'open' || st === 'doing';
      const d = active ? dueState(row, now) : 'none';

      if (active) {
        for (const g of groups) { g.open++; if (st === 'doing') g.doing++; if (d === 'overdue') g.overdue++; else if (d === 'soon') g.soon++; }
        if (d === 'none') noBot++;
        if (row.has_ext) extendedActive++;
        if (row.escalated_at) escalated++;
        if (row.priority === 'urgent') urgent++;
        const ageH = hoursBetween(row.created_at, new Date().toISOString()) ?? 0;
        if (ageH <= 24) aging.d1++; else if (ageH <= 72) aging.d3++; else if (ageH <= 168) aging.d7++; else if (ageH <= 336) aging.d14++; else aging.more++;
        oldest.push({ id: row.id, hex: row.hex, content: row.content, handler: row.handler, status: st, priority: row.priority ?? 'normal',
          createdAt: row.created_at, bot: row.bot, due: d, xuong, project, ageHours: Math.round(ageH), escalated: !!row.escalated_at });
      } else if (st === 'done') {
        for (const g of groups) g.waiting++;
      }
      if (inPeriod(row.created_at)) for (const g of groups) g.created++;
      if (row.is_resolved && inPeriod(row.resolved_at)) {
        for (const g of groups) g.done++;
        const h = hoursBetween(row.created_at, row.resolved_at);
        if (h !== null) { doneHours.push(h); for (const g of groups) g.doneHours.push(h); }
      }
      if (st === 'closed' && inPeriod(row.closed_at)) {
        for (const g of groups) g.closed++;
        const h = hoursBetween(row.created_at, row.closed_at);
        if (h !== null) closeHours.push(h);
      }
      if (row.accepted_at && inPeriod(row.accepted_at)) {
        const h = hoursBetween(row.created_at, row.accepted_at);
        if (h !== null) acceptHours.push(h);
      }
      const wc = weekKeyOf(row.created_at); if (wc) weeks.get(wc)!.created++;
      const wd = row.is_resolved ? weekKeyOf(row.resolved_at) : null; if (wd) weeks.get(wd)!.done++;
      const wz = st === 'closed' ? weekKeyOf(row.closed_at) : null; if (wz) weeks.get(wz)!.closed++;
    }

    const out = (m: Map<string, Agg>, limit?: number) => gopKhac([...m.entries()]
      .map(([name, g]) => ({ name, open: g.open, doing: g.doing, waiting: g.waiting, overdue: g.overdue, soon: g.soon,
        created: g.created, done: g.done, closed: g.closed, avgDoneHours: avg(g.doneHours) }))
      .sort((a, b) => b.overdue - a.overdue || b.open - a.open || b.created - a.created), limit ?? 999);
    // Vướng mắc chưa xong lâu nhất: quá hạn trước, rồi tuổi lớn nhất
    oldest.sort((a, b) => Number(b.due === 'overdue') - Number(a.due === 'overdue') || b.ageHours - a.ageHours);

    res.json({
      success: true,
      workflow: ready,
      period: { from, to },
      generatedAt: new Date(now).toISOString(),
      totals: {
        open: totals.open, doing: totals.doing, waiting: totals.waiting, overdue: totals.overdue, soon: totals.soon,
        noBot, escalated, urgent, extended: extendedActive,
        created: totals.created, done: totals.done, closed: totals.closed,
        avgAcceptHours: avg(acceptHours), avgDoneHours: avg(doneHours), avgCloseHours: avg(closeHours),
      },
      byCategory: out(byCategory),
      byXuong: out(byXuong),
      byStage: out(byStage),
      byHandler: out(byHandler, 30),
      byProject: out(byProject, 15),
      aging,
      weekly: [...weeks.values()],
      oldest: oldest.slice(0, 20),
    });
  } catch (e) {
    console.error('Lỗi /api/vuong-mac/dashboard:', e);
    res.status(500).json({ success: false, message: 'Lỗi hệ thống' });
  }
});

// Gửi thông báo (lưu hộp thông báo + đẩy tới máy chủ của Google / Apple) SAU khi đã trả lời: thông báo chỉ tới NGƯỜI
// KHÁC nên người thao tác không cần chờ. Trên Vercel việc nền được đăng ký waitUntil (instance không bị đóng băng giữa
// chừng); không đăng ký được thì CHỜ như cũ để không mất thông báo. Chạy ở máy: tiến trình sống, cứ để chạy.
// Lỗi chỉ ghi log (notify vốn đã nuốt lỗi) — thao tác chính đã lưu xong.
const guiNen = async (viec: () => Promise<void>): Promise<void> => {
  const p = viec().catch(e => console.error('[vuong-mac] lỗi gửi thông báo nền', e));
  if (!giuHamSong(p) && process.env.VERCEL) await p;
};

// ============================================================================
// TẠO MỚI
// ============================================================================
app.post(
  '/api/vuong-mac',
  authenticateJWT,
  validateBody(vuongMacCreateSchema),
  async (req: Request, res: Response) => {
    try {
      const { hex, category, content, handler, bot, solution, note, priority } = req.body;
      // Chi tiết M6 Tiền: kiểm theo loại (nhieu_gia cần HEX trùng, gia_thap_gcvt cần giải trình); loại 6M khác => null
      const kiem = kiemChiTietTien(category, req.body.chiTiet, String(hex));
      if (!kiem.ok) return res.status(400).json({ success: false, message: kiem.message });
      const chiTiet: ChiTietTien | null = kiem.value;
      if (chiTiet?.anhSp) delete chiTiet.anhSp; // vướng mắc mới chưa có ảnh nào — ảnh gắn sau bằng PUT
      const me = await getVuongMacActor(req);
      const actor = me.username;

      const ready = await hasWorkflowSchema(); // đã nhớ trong instance
      if (chiTiet && !coCotChiTiet()) return res.status(409).json({ success: false, message: CHI_TIET_SQL_HINT });
      // Kiểm quyền và đọc dòng sản xuất độc lập nhau: chạy song song (2 kết nối của pool). Bị 403 thì chỉ thừa 1 câu đọc.
      const [duocThem, prod] = await Promise.all([
        canAddToVuongMacThread(me, hex, category),
        ready ? productionOfHex(String(hex)) : null,
      ]);
      if (!duocThem) {
        return res.status(403).json({ success: false, message: 'Chỉ thành viên cùng phòng ban mới được thêm vướng mắc vào mục này' });
      }
      const hasHandler = !!(handler ?? '').trim();

      // Thêm vướng mắc + ghi nhật ký trong 1 transaction (nhật ký lỗi thì không thêm)
      const row = await withTransaction(async (client) => {
        const cols = ['hex', 'category', 'content', 'created_by', 'updated_by', 'handler', 'bot', 'bot_end', 'solution', 'note'];
        const vals: any[] = [hex, category, content, actor, actor, handler || null, bot || null, parseBotEnd(bot), solution || null, note || null];
        if (ready) {
          // Có người xử lý ngay từ đầu => coi như đã giao (đang xử lý); chưa có => mới
          cols.push('status', 'priority', 'stage', 'xuong', 'ten_cong_trinh', 'ma_cong_trinh', 'ten_hang_muc');
          vals.push(hasHandler ? 'doing' : 'open', priority ?? 'normal', prod?.stage ?? null, prod?.xuong ?? null,
            prod?.tenCongTrinh ?? null, prod?.maCongTrinh ?? null, prod?.tenHangMuc ?? null);
          if (hasHandler) { cols.push('accepted_at', 'accepted_by'); vals.push(new Date(), actor); }
        }
        if (chiTiet) { cols.push('chi_tiet'); vals.push(JSON.stringify(chiTiet)); }
        const result = await client.query(
          `INSERT INTO vuong_mac (${cols.join(', ')}) VALUES (${vals.map((_, i) => `$${i + 1}`).join(', ')})
           RETURNING id, hex`,
          vals
        );
        const inserted = result.rows[0];
        // M6 có chi tiết: ghi kèm mô tả (detail) + bản chụp { chiTiet } (snapshot). Màn "đã xoá" chỉ đọc snapshot của DELETE.
        await client.query(
          `INSERT INTO vuong_mac_log (vuong_mac_id, hex, action, category, content_after, detail, snapshot, actor)
           VALUES ($1, $2, 'CREATE', $3, $4, $5, $6::jsonb, $7)`,
          [inserted.id, hex, category, content,
            chiTiet ? `Chi tiết M6: ${moTaChiTietTien(chiTiet)}` : null,
            chiTiet ? JSON.stringify({ chiTiet }) : null, actor]
        );
        return inserted;
      });

      xoaNhoVuongMac();
      // Thông báo: người được tag > người xử lý > cùng phòng ban (mỗi người 1 thông báo) — gửi ở NỀN (xem guiNen)
      await guiNen(async () => {
        const who = await displayName(actor);
        await notify({ id: row.id, hex, category }, [
          { kind: 'mention', userIds: await findMentionedIds(content, solution, note),
            title: `${who} đã nhắc đến bạn — HEX ${hex}`, body: content },
          { kind: 'assigned', userIds: await idsByFullName(handler),
            title: `Bạn được giao xử lý vướng mắc — HEX ${hex}`, body: content },
          { kind: 'new_in_dept', userIds: await recipientsFor(actor, me.department),
            title: `Vướng mắc mới của ${who} — HEX ${hex}`, body: content },
        ], actor);
      });

      res.json({ success: true, data: await fetchOne(row.id, me) });
    } catch (error) {
      console.error('Lỗi tạo vuong-mac:', error);
      res.status(500).json({ success: false, message: 'Lỗi hệ thống' });
    }
  }
);

// ============================================================================
// SỬA + ĐỔI TRẠNG THÁI THEO QUY TRÌNH
// ============================================================================
const STATUS_LABEL: Record<VmStatus, string> = { open: 'Mới', doing: 'Đang xử lý', done: 'Chờ xác nhận', closed: 'Đã đóng' };

app.put(
  '/api/vuong-mac/:id',
  authenticateJWT,
  validateBody(vuongMacUpdateSchema),
  async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      // id phải là số nguyên (chữ => lỗi 22P02 của Postgres thành 500)
      if (!/^\d+$/.test(String(id))) return res.status(400).json({ success: false, message: 'id không hợp lệ' });
      const me = await getVuongMacActor(req);
      const actor = me.username;
      const ready = await hasWorkflowSchema();

      const existing = await pool.query(
        `SELECT vm.*, u.department AS created_department
         FROM vuong_mac vm
         LEFT JOIN users u ON u.username = vm.created_by
         WHERE vm.id = $1`,
        [id]
      );
      if (existing.rows.length === 0) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy vướng mắc' });
      }
      const old = existing.rows[0];
      const perms = permsOf(me, old.created_by, old.created_department, old.handler);
      if (!perms.edit) {
        return res.status(403).json({ success: false, message: 'Chỉ người tạo, người xử lý, cùng phòng ban người tạo hoặc Admin được thao tác' });
      }

      const { category, content, isResolved, resolvedNote, statusNote, priority, handler, bot, solution, note } = req.body;
      const noteClean = String(statusNote ?? resolvedNote ?? '').trim();

      // Trạng thái hiện tại / đích (tương thích isResolved cũ)
      const cur = statusOf(old);
      let target: VmStatus | undefined = req.body.status;
      if (!target && isResolved !== undefined) {
        target = isResolved ? (cur === 'closed' ? 'closed' : 'done') : (old.accepted_at ? 'doing' : 'open');
      }
      if (target === cur) target = undefined;

      const fields: string[] = ['updated_by = $1', 'updated_at = now()'];
      const values: any[] = [actor];
      let idx = 2;
      const push = (col: string, val: any) => { fields.push(`${col} = $${idx}`); values.push(val); idx++; };
      const logs: string[] = [];
      const events: Parameters<typeof notify>[1] = [];
      const who = await displayName(actor);
      // Người quan tâm tới trạng thái: người tạo + người xử lý + những người được tag
      const watchers = async (handlerName?: string | null, ...texts: (string | null | undefined)[]) =>
        [...(await idsByUsername(old.created_by)), ...(await idsByFullName(handlerName ?? old.handler)),
         ...(await findMentionedIds(...texts))];

      if (category !== undefined) push('category', category);
      if (content !== undefined) push('content', content);
      // Chi tiết M6 Tiền: gửi chiTiet => kiểm theo loại 6M sau khi sửa; không gửi mà đổi sang loại khác money => xoá
      const effCategory = String(category ?? old.category);
      const chiTietCu = docChiTietTien(old.category, old.chi_tiet);
      let chiTietMoi: ChiTietTien | null | undefined;
      if (req.body.chiTiet !== undefined) {
        const kiem = kiemChiTietTien(effCategory, req.body.chiTiet, String(old.hex));
        if (!kiem.ok) return res.status(400).json({ success: false, message: kiem.message });
        chiTietMoi = kiem.value;
        // Ảnh sản phẩm M6 chỉ được trỏ ảnh của chính vướng mắc này
        if (chiTietMoi?.anhSp) {
          const co = await pool.query('SELECT 1 FROM vuong_mac_photo WHERE vuong_mac_id = $1 AND id = $2', [id, chiTietMoi.anhSp]);
          if (!co.rows.length) delete chiTietMoi.anhSp;
        }
      } else if (effCategory !== 'money' && old.chi_tiet != null) {
        chiTietMoi = null;
      }
      if (chiTietMoi !== undefined && (!cungChiTiet(chiTietCu, chiTietMoi) || (chiTietMoi === null && old.chi_tiet != null))) {
        if (!coCotChiTiet()) return res.status(409).json({ success: false, message: CHI_TIET_SQL_HINT });
        push('chi_tiet', chiTietMoi ? JSON.stringify(chiTietMoi) : null);
        if (!cungChiTiet(chiTietCu, chiTietMoi)) logs.push(`Chi tiết M6: ${moTaChiTietTien(chiTietCu)} → ${moTaChiTietTien(chiTietMoi)}`);
      } else {
        chiTietMoi = undefined;
      }
      let newHandler: string | null | undefined;
      if (handler !== undefined) {
        newHandler = (handler ?? '').trim() || null;
        push('handler', newHandler);
      }
      if (bot !== undefined) {
        push('bot', bot || null);
        push('bot_end', parseBotEnd(bot));
        // Đổi hạn: ghi lại hạn cũ (trước log trống, không biết đã dời từ đâu) và bỏ cờ leo thang để lần quá hạn
        // mới vẫn được báo quản lý
        if ((bot || null) !== (old.bot || null)) {
          logs.push(`BOT: ${old.bot || '—'} → ${bot || '—'}`);
          if (ready) push('escalated_at', null);
        }
      }
      if (solution !== undefined) push('solution', solution || null);
      if (note !== undefined) push('note', note || null);
      if (priority !== undefined && priority !== old.priority) {
        if (!ready) return res.status(409).json({ success: false, message: WORKFLOW_SQL_HINT });
        push('priority', priority);
        logs.push(`Ưu tiên: ${old.priority ?? 'normal'} → ${priority}`);
      }

      if (target) {
        const needReady = target === 'doing' || target === 'closed';
        if (needReady && !ready) return res.status(409).json({ success: false, message: WORKFLOW_SQL_HINT });
        const allowed: Record<VmStatus, VmStatus[]> = {
          open: ['doing', 'done', 'closed'],
          doing: ['open', 'done', 'closed'],
          done: ['doing', 'open', 'closed'],
          closed: ['doing', 'open'],
        };
        if (!allowed[cur].includes(target)) {
          return res.status(400).json({ success: false, message: `Không chuyển được từ "${STATUS_LABEL[cur]}" sang "${STATUS_LABEL[target]}"` });
        }
        const reopening = (cur === 'done' || cur === 'closed') && (target === 'doing' || target === 'open');
        // Quyền theo bước: báo xong / nhận xử lý = work; xác nhận đóng / mở lại = close
        if ((target === 'closed' || reopening) && !perms.close) {
          return res.status(403).json({ success: false, message: 'Chỉ người báo (hoặc cùng phòng ban người báo / Admin) mới xác nhận đóng hay mở lại được' });
        }
        if ((target === 'done' || target === 'doing') && !reopening && !perms.work) {
          return res.status(403).json({ success: false, message: 'Bạn không phải người xử lý của vướng mắc này' });
        }
        if ((target === 'done' || reopening || (target === 'closed' && cur !== 'done')) && !noteClean) {
          return res.status(400).json({
            success: false,
            message: target === 'done' ? 'Vui lòng nhập nội dung đã xử lý' : reopening ? 'Vui lòng ghi lý do mở lại' : 'Vui lòng ghi lý do đóng',
          });
        }
        if (ready) push('status', target);

        if (target === 'doing' && cur === 'open') {
          push('accepted_at', new Date()); push('accepted_by', actor);
          // Chưa có người xử lý => người nhận chính là người xử lý
          const effHandler = newHandler !== undefined ? newHandler : old.handler;
          if (!effHandler && me.fullName) { newHandler = me.fullName; push('handler', me.fullName); }
          logs.push(`Nhận xử lý${noteClean ? `: ${noteClean}` : ''}`);
          events.push({ kind: 'accepted', userIds: await idsByUsername(old.created_by),
            title: `${who} đã nhận xử lý vướng mắc — HEX ${old.hex}`, body: old.content });
        } else if (target === 'open' && cur === 'doing') {
          push('accepted_at', null); push('accepted_by', null);
          logs.push(`Trả lại, chưa xử lý${noteClean ? `: ${noteClean}` : ''}`);
        } else if (target === 'done') {
          push('is_resolved', true); push('resolved_note', noteClean); push('resolved_by', actor);
          fields.push('resolved_at = now()');
          if (ready && !old.accepted_at) { push('accepted_at', new Date()); push('accepted_by', actor); }
          logs.push(`Đánh dấu đã xử lý: ${noteClean}`);
          events.push({ kind: 'resolved', userIds: await watchers(newHandler, noteClean),
            title: `${who} đã xử lý xong vướng mắc — HEX ${old.hex}, chờ xác nhận`, body: noteClean });
        } else if (target === 'closed') {
          push('is_resolved', true);
          if (!old.is_resolved) { push('resolved_note', noteClean || 'Đóng trực tiếp'); push('resolved_by', actor); fields.push('resolved_at = now()'); }
          push('closed_at', new Date()); push('closed_by', actor);
          logs.push(`Xác nhận đóng${noteClean ? `: ${noteClean}` : ''}`);
          events.push({ kind: 'closed', userIds: await watchers(newHandler, noteClean),
            title: `${who} đã xác nhận đóng vướng mắc — HEX ${old.hex}`, body: noteClean || old.content });
        } else if (reopening) {
          push('is_resolved', false);
          fields.push('resolved_note = NULL', 'resolved_by = NULL', 'resolved_at = NULL');
          if (ready) { push('closed_at', null); push('closed_by', null); }
          if (target === 'open' && ready) { push('accepted_at', null); push('accepted_by', null); }
          logs.push(`Mở lại: ${noteClean}`);
          events.push({ kind: 'reopened', userIds: await watchers(newHandler, noteClean),
            title: `${who} đã mở lại vướng mắc — HEX ${old.hex}`, body: noteClean });
        }
      }

      if (fields.length === 2 && logs.length === 0) {
        return res.status(400).json({ success: false, message: 'Không có gì để lưu' });
      }

      values.push(id);
      const detail = logs.length ? logs.join('\n') : null;
      // Loại thao tác STATUS chỉ có sau khi chạy SQL quy trình (ràng buộc CHECK của vuong_mac_log)
      const action = target && ready ? 'STATUS' : 'UPDATE';

      // Cập nhật + ghi nhật ký trong 1 transaction
      const row = await withTransaction(async (client) => {
        const result = await client.query(
          `UPDATE vuong_mac SET ${fields.join(', ')} WHERE id = $${idx} RETURNING id, hex, category, content, handler, solution, note, resolved_note`,
          values
        );
        const updated = result.rows[0];
        // Đổi chi tiết M6: bản chụp { chiTiet (mới), chiTietTruoc } vào snapshot
        await client.query(
          `INSERT INTO vuong_mac_log (vuong_mac_id, hex, action, category, content_before, content_after, detail, snapshot, actor)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9)`,
          [updated.id, updated.hex, action, updated.category, old.content, updated.content, detail,
            chiTietMoi !== undefined ? JSON.stringify({ chiTiet: chiTietMoi, chiTietTruoc: chiTietCu }) : null, actor]
        );
        return updated;
      });

      xoaNhoVuongMac();
      // Thông báo — gửi ở NỀN (xem guiNen)
      await guiNen(async () => {
        const oldMentions = await findMentionedIds(old.content, old.solution, old.note, old.resolved_note);
        const newMentions = await findMentionedIds(row.content, row.solution, row.note, row.resolved_note);
        const freshMentions = [...newMentions].filter(uid => !oldMentions.has(uid));   // chỉ báo người MỚI được tag
        const handlerChanged = newHandler !== undefined && !!newHandler && !sameName(newHandler, old.handler);
        await notify({ id: row.id, hex: row.hex, category: row.category }, [
          { kind: 'mention', userIds: freshMentions, title: `${who} đã nhắc đến bạn — HEX ${row.hex}`, body: noteClean || row.content },
          { kind: 'assigned', userIds: handlerChanged ? await idsByFullName(newHandler) : [],
            title: `Bạn được giao xử lý vướng mắc — HEX ${row.hex}`, body: row.content },
          ...events,
        ], actor);
      });

      res.json({ success: true, data: await fetchOne(row.id, me) });
    } catch (error) {
      console.error('Lỗi sửa vuong-mac:', error);
      res.status(500).json({ success: false, message: 'Lỗi hệ thống' });
    }
  }
);

// ============================================================================
// BÌNH LUẬN (trao đổi trong 1 vướng mắc): ghi vào nhật ký, báo cho người tạo / người xử lý / người được tag
// ============================================================================
app.post('/api/vuong-mac/:id/comment', authenticateJWT, validateBody(commentSchema), async (req: Request, res: Response) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isInteger(id)) return res.status(400).json({ success: false, message: 'ID không hợp lệ' });
    const me = await getVuongMacActor(req);
    const old = (await pool.query('SELECT id, hex, category, content, handler, created_by FROM vuong_mac WHERE id = $1', [id])).rows[0];
    if (!old) return res.status(404).json({ success: false, message: 'Không tìm thấy vướng mắc' });
    const content = String(req.body.content).trim();
    // Chưa chạy SQL quy trình: ràng buộc CHECK cũ không nhận 'COMMENT' => ghi UPDATE kèm nhãn
    const ready = await hasWorkflowSchema();
    const r = await pool.query(
      `INSERT INTO vuong_mac_log (vuong_mac_id, hex, action, category, content_after, detail, actor)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id, acted_at`,
      [old.id, old.hex, ready ? 'COMMENT' : 'UPDATE', old.category, ready ? content : old.content, ready ? null : `Bình luận: ${content}`, me.username]
    );
    // Thông báo — gửi ở NỀN (xem guiNen)
    await guiNen(async () => {
      const who = await displayName(me.username);
      await notify({ id: old.id, hex: old.hex, category: old.category }, [
        { kind: 'mention', userIds: await findMentionedIds(content), title: `${who} đã nhắc đến bạn — HEX ${old.hex}`, body: content },
        { kind: 'comment', userIds: [...(await idsByUsername(old.created_by)), ...(await idsByFullName(old.handler))],
          title: `${who} bình luận — HEX ${old.hex}`, body: content },
      ], me.username);
    });
    res.json({ success: true, data: { id: r.rows[0].id, actedAt: r.rows[0].acted_at, actor: me.username, content } });
  } catch (error) {
    console.error('Lỗi bình luận vuong-mac:', error);
    res.status(500).json({ success: false, message: 'Lỗi hệ thống' });
  }
});

// "Cần thêm thời gian"
app.post(
  '/api/vuong-mac/:id/extend',
  authenticateJWT,
  validateBody(vuongMacExtendSchema),
  async (req: Request, res: Response) => {
    try {
      const { id } = req.params;
      // id phải là số nguyên (chữ => lỗi 22P02 của Postgres thành 500)
      if (!/^\d+$/.test(String(id))) return res.status(400).json({ success: false, message: 'id không hợp lệ' });
      const { content, bot, note } = req.body;
      const me = await getVuongMacActor(req);
      const actor = me.username;

      const botEnd = parseBotEnd(bot);
      if (!botEnd) {
        return res.status(400).json({ success: false, message: 'BOT không đúng định dạng "HH:mm dd/MM/yyyy - HH:mm dd/MM/yyyy"' });
      }

      const existing = await pool.query(
        `SELECT vm.*, u.department AS created_department
         FROM vuong_mac vm
         LEFT JOIN users u ON u.username = vm.created_by
         WHERE vm.id = $1`,
        [id]
      );
      if (existing.rows.length === 0) {
        return res.status(404).json({ success: false, message: 'Không tìm thấy vướng mắc' });
      }
      const old = existing.rows[0];

      if (!permsOf(me, old.created_by, old.created_department, old.handler).work) {
        return res.status(403).json({ success: false, message: 'Chỉ người xử lý, người tạo, cùng phòng ban người tạo hoặc Admin được thao tác' });
      }
      if (old.is_resolved) {
        return res.status(400).json({ success: false, message: 'Vướng mắc đã xử lý, không thể xin thêm thời gian' });
      }

      const noteClean = (note ?? '').trim();
      const detail = [
        `Cần thêm thời gian: ${content}`,
        `BOT: ${old.bot || '—'} → ${bot}`,
        noteClean ? `Ghi chú: ${noteClean}` : null,
      ].filter(Boolean).join('\n');

      const ready = await hasWorkflowSchema();
      // 3 bước (thêm gia hạn, đổi BOT, ghi nhật ký) trong 1 transaction
      await withTransaction(async (client) => {
        await client.query(
          `INSERT INTO vuong_mac_extension (vuong_mac_id, content, bot, old_bot, note, created_by)
           VALUES ($1, $2, $3, $4, $5, $6)`,
          [old.id, content, bot, old.bot || null, noteClean || null, actor]
        );
        await client.query(
          // Gia hạn => bỏ cờ leo thang để lần quá hạn mới vẫn được báo quản lý
          `UPDATE vuong_mac SET bot = $1, bot_end = $2, updated_by = $3, updated_at = now()${ready ? ', escalated_at = NULL' : ''} WHERE id = $4`,
          [bot, botEnd, actor, old.id]
        );
        await client.query(
          `INSERT INTO vuong_mac_log (vuong_mac_id, hex, action, category, content_before, content_after, detail, actor)
           VALUES ($1, $2, 'UPDATE', $3, $4, $4, $5, $6)`,
          [old.id, old.hex, old.category, old.content, detail, actor]
        );
      });

      xoaNhoVuongMac();
      // Thông báo — gửi ở NỀN (xem guiNen)
      await guiNen(async () => {
        const who = await displayName(actor);
        await notify({ id: old.id, hex: old.hex, category: old.category }, [
          { kind: 'mention', userIds: await findMentionedIds(content, noteClean),
            title: `${who} đã nhắc đến bạn — HEX ${old.hex}`, body: content },
          { kind: 'extend',
            userIds: [...(await idsByFullName(old.handler)), ...(await recipientsFor(old.created_by, old.created_department))],
            title: `${who} xin thêm thời gian — HEX ${old.hex}`, body: `${content}\nBOT mới: ${bot}` },
        ], actor);
      });

      res.json({ success: true, data: await fetchOne(old.id, me) });
    } catch (error) {
      console.error('Lỗi extend vuong-mac:', error);
      res.status(500).json({ success: false, message: 'Lỗi hệ thống' });
    }
  }
);

// Xóa
app.delete('/api/vuong-mac/:id', authenticateJWT, async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    // id phải là số nguyên (chữ => lỗi 22P02 của Postgres thành 500)
    if (!/^\d+$/.test(String(id))) return res.status(400).json({ success: false, message: 'id không hợp lệ' });
    const me = await getVuongMacActor(req);
    const actor = me.username;

    const existing = await pool.query(
      `SELECT vm.*, u.department AS created_department
       FROM vuong_mac vm
       LEFT JOIN users u ON u.username = vm.created_by
       WHERE vm.id = $1`,
      [id]
    );
    if (existing.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Không tìm thấy vướng mắc' });
    }
    const old = existing.rows[0];
    if (!permsOf(me, old.created_by, old.created_department, old.handler).delete) {
      return res.status(403).json({ success: false, message: 'Chỉ người tạo, cùng phòng ban người tạo hoặc Admin được xóa' });
    }

    // Chụp lại toàn bộ thông tin TRƯỚC khi xóa (lịch sử gia hạn bị xóa theo CASCADE)
    const ext = await pool.query(
      `SELECT id, content, bot, old_bot AS "oldBot", note, created_by AS "createdBy", created_at AS "createdAt"
       FROM vuong_mac_extension WHERE vuong_mac_id = $1 ORDER BY created_at, id`,
      [old.id]
    );
    const { canModify: _omit, perms: _p, ...snapshot } = mapVuongMacRow(
      { ...old, extensions: ext.rows }, me, old.created_department
    );

    await withTransaction(async (client) => {
      await client.query('DELETE FROM vuong_mac WHERE id = $1', [id]);
      await client.query(
        `INSERT INTO vuong_mac_log (vuong_mac_id, hex, action, category, content_before, snapshot, actor)
         VALUES ($1, $2, 'DELETE', $3, $4, $5::jsonb, $6)`,
        [old.id, old.hex, old.category, old.content, JSON.stringify(snapshot), actor]
      );
    });

    xoaNhoVuongMac();
    res.json({ success: true, message: 'Đã xóa vướng mắc' });
  } catch (error) {
    console.error('Lỗi xóa vuong-mac:', error);
    res.status(500).json({ success: false, message: 'Lỗi hệ thống' });
  }
});

// Nhật ký theo hex (?id= : chỉ 1 vướng mắc)
app.get('/api/vuong-mac/log/:hex', authenticateJWT, requireActiveUser, async (req: Request, res: Response) => {
  try {
    const { hex } = req.params;
    const id = Number(req.query.id) || null;
    const r = await timedQuery(
      `SELECT id, vuong_mac_id, hex, action, category, content_before, content_after, detail, snapshot, actor, acted_at
       FROM vuong_mac_log
       WHERE hex = $1 AND ($2::int IS NULL OR vuong_mac_id = $2)
       ORDER BY acted_at DESC
       LIMIT 500`,
      [hex, id]
    );
    res.json(r.rows.map(row => ({
      id: row.id,
      vuongMacId: row.vuong_mac_id,
      action: row.action,
      category: row.category,
      contentBefore: row.content_before,
      contentAfter: row.content_after,
      detail: row.detail,
      snapshot: row.snapshot ?? null,
      actor: row.actor,
      actedAt: row.acted_at,
    })));
  } catch (error) {
    console.error('Lỗi lấy log vuong-mac:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// Danh sách xưởng (nhà máy) cho dropdown
// Vướng mắc đang mở (chưa xử lý xong) gộp theo công trình — cho Báo cáo tiến độ công trình (cột "VM" + ô cảnh báo).
// Khoá: mã công trình (bảng sản xuất, dòng mới nhất của HEX) + tên chuẩn; máy khách khớp theo mã trước, tên sau.
// Bản nhớ 1 phút (vmByProjectNho, khai báo cạnh /stats) — bị xoá ngay khi có thao tác ghi ở instance này
app.get('/api/vuong-mac/by-project', authenticateJWT, async (_req: Request, res: Response) => {
  try {
    {
      const value = await vmByProjectNho.lay('', async () => {
        const r = await timedQuery(
          `SELECT COALESCE(NULLIF(TRIM(p.ma_cong_trinh), ''), '') AS ma,
                  COALESCE(NULLIF(TRIM(p.ten_cong_trinh), ''), '') AS ten,
                  COUNT(*)::int AS open,
                  COUNT(*) FILTER (WHERE vm.bot_end IS NOT NULL AND vm.bot_end < NOW())::int AS overdue
           FROM vuong_mac vm
           ${PRODUCTION_LATERAL}
           WHERE vm.is_resolved = FALSE
           GROUP BY 1, 2`,
          [],
          { timeoutMs: 20000 }
        );
        const value: VmByProject = r.rows.map(row => ({
          ma: String(row.ma), ten: canonicalProjectName(String(row.ten)), open: Number(row.open), overdue: Number(row.overdue),
        }));
        return value;
      });
      res.json(value);
    }
  } catch (error) {
    console.error('Lỗi /api/vuong-mac/by-project:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

app.get('/api/vuong-mac/xuong', authenticateJWT, async (_req: Request, res: Response) => {
  try {
    const r = await timedQuery(
      `SELECT DISTINCT TRIM(xuong_chinh) AS name
       FROM production_status_app
       WHERE xuong_chinh IS NOT NULL AND TRIM(xuong_chinh) <> ''
       ORDER BY 1`
    );
    // Tên xưởng ĐÃ GỘP (setup gộp xưởng), bỏ trùng
    res.json([...new Set(r.rows.map(row => workshopGroupOf(row.name)).filter(Boolean))].sort());
  } catch (error) {
    console.error('Lỗi /api/vuong-mac/xuong:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// Danh sách "Người xử lý" cho ô chọn: họ tên (users.full_name) của các tài khoản đang hoạt động.
// Mọi người đã đăng nhập đều gọi được (API /api/users/* chỉ dành cho ADMIN) nên CHỈ trả về họ tên.
app.get('/api/vuong-mac/handlers', authenticateJWT, async (_req: Request, res: Response) => {
  try {
    const r = await pool.query(
      `SELECT DISTINCT TRIM(full_name) AS name
       FROM users
       WHERE is_active AND full_name IS NOT NULL AND TRIM(full_name) <> ''
       ORDER BY 1`
    );
    res.set('Cache-Control', 'private, max-age=300');
    res.json(r.rows.map(row => row.name as string));
  } catch (error) {
    console.error('Lỗi /api/vuong-mac/handlers:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// Người xử lý + phòng ban (gợi ý giao việc theo loại 6M: vật tư -> phòng mua hàng / PC, tiền -> kế toán / kinh doanh…)
app.get('/api/vuong-mac/people', authenticateJWT, async (_req: Request, res: Response) => {
  try {
    const r = await pool.query(
      `SELECT TRIM(full_name) AS name, COALESCE(TRIM(department), '') AS department
       FROM users WHERE is_active AND full_name IS NOT NULL AND TRIM(full_name) <> ''
       ORDER BY 2, 1`
    );
    res.set('Cache-Control', 'private, max-age=300');
    res.json(r.rows);
  } catch (error) {
    console.error('Lỗi /api/vuong-mac/people:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

// ============================================================================
// M6 TIỀN: tra giá các HEX + gợi ý "vật tư vượt giá" (hàm thuần ở server/vuongMacTien.ts)
// ĐƠN VỊ (đọc DB thật 16/11/2026): production_status_app.don_gia_co_oh = VNĐ, tri_gia_don_hang_tong = TRIỆU đồng,
// vat_tu.thanh_tien = VNĐ  =>  2 API dưới đây trả MỌI số tiền bằng VNĐ (trị giá nhân 1.000.000, làm tròn đồng).
// ============================================================================

// Tổng tiền vật tư (VNĐ) theo HEX trên TOÀN bảng vat_tu — cùng cách khớp mã như /api/material/by-hex
// (routes/data.ts materialCodesCte): ô ma_nha_may (dãy 13 số bỏ 4 số đầu / dãy 9 số) hoặc mã 13 số ở item_note_pr.
// Bỏ dòng PR đã HỦY (như hex-counts / tab BOM). Dòng mua gộp cho nhiều HEX: CHIA ĐỀU thanh_tien cho số HEX trong ô
// (không chia thì 1 cây vải mua cho 4 hạng mục bị cộng đủ tiền vào cả 4). Chỉ đếm/chia cho HEX CÓ THẬT trong bảng sản
// xuất: ô gõ sai mã (DB 16/11: 4 dòng, vd '1004260409307 1004260519569' chỉ 1 mã có thật) không làm giảm phần của HEX thật.
// HEX không khớp dòng vật tư nào: không có khoá. CÁCH CHIA ĐỀU chờ chủ app xác nhận (giao diện ghi rõ "đã chia đều").
// ~29k dòng vật tư, ~0,8 s => nhớ theo phiên bản bảng vat_tu + bảng sản xuất (chỉ đổi khi ETL nạp).
const tongVatTuCache = createCache<Record<string, number>>(1);
const layTongVatTuTheoHex = () => cachedByVersions(tongVatTuCache, 'tong-vat-tu', ['material', 'production'], async () => {
  const r = await timedQuery(
    `WITH ${materialCodesCte(`AND UPPER(COALESCE(v.trang_thai, '') || ' ' || COALESCE(v.trang_thai_sap, '')) NOT LIKE '%HỦY%'`)},
     p AS (SELECT DISTINCT hex::text AS hex FROM production_status_app WHERE hex IS NOT NULL),
     x AS (SELECT DISTINCT m.id, m.hex FROM m JOIN p ON p.hex = m.hex),
     d AS (SELECT id, COUNT(*) AS n FROM x GROUP BY id)
     SELECT x.hex, SUM(COALESCE(v.thanh_tien, 0) / d.n) AS tong
     FROM x JOIN d ON d.id = x.id JOIN vat_tu v ON v.id = x.id
     GROUP BY x.hex`,
    [],
    { timeoutMs: 30000, workMemMb: 32 }
  );
  const out: Record<string, number> = {};
  for (const row of r.rows) {
    const t = lamTronVnd(row.tong);
    if (t !== null) out[String(row.hex)] = t;
  }
  return out;
}, '', '', false);

// Tổng vật tư là tiền mua vật tư => chỉ trả cho người có quyền quản lý vướng mắc hoặc "Xem Giá/NCC" vật tư (ADMIN có cả)
const duocXemTienVatTu = async (req: Request) =>
  (await userHasPermission(req, 'vuong_mac')) || (await userHasPermission(req, 'materials_view_price'));

// GET /api/vuong-mac/tra-gia?hexes=a,b,c (<= 50 mã; mã nhà máy 13 số tự cắt về HEX)
// -> { ketQua: { [mã gửi lên]: { tenHangMuc, tenCongTrinh, maCongTrinh, donGia, triGia, dvt, coGiaCongNgoai, tongVatTu,
//      maNhaMay, moTa, nhomSp, xuong, bop, ipo, soLuong, pm, pc } },  (nhóm cuối cho bảng chi tiết M6 "một HEX nhiều giá")
//      coGiaVatTu }  — tiền VNĐ. Mã không có trong bảng sản xuất: không có khoá trong ketQua.
// tongVatTu = null khi HEX không khớp dòng vật tư nào, hoặc người xem không có quyền xem tiền vật tư (coGiaVatTu = false).
// Dùng cho form báo M6 (Một HEX nhiều giá: hiện giá cạnh từng mã; Giá thấp GCVT / Vật tư vượt giá: số của HEX chính).
app.get('/api/vuong-mac/tra-gia', authenticateJWT, requireActiveUser, async (req: Request, res: Response) => {
  try {
    const ma = tachDanhSachHex(req.query.hexes);
    if (ma.length === 0) return res.json({ ketQua: {}, coGiaVatTu: false });
    if (ma.length > 50) return res.status(400).json({ success: false, message: 'Tối đa 50 mã HEX mỗi lần tra' });
    const hexOf = new Map<string, string>(ma.map((m): [string, string] => [m, chuanHoaHex(m) ?? m]));
    const [r, coGiaVatTu] = await Promise.all([
      timedQuery(
        `SELECT DISTINCT ON (hex::text) hex::text AS hex, ten_hang_muc, ten_cong_trinh, ma_cong_trinh,
                don_gia_co_oh, tri_gia_don_hang_tong, dvt, co_gia_cong_ngoai,
                ma_nha_may, mo_ta_san_pham, phan_loai_nhom_san_pham, xuong_chinh, bop, tinh_trang_ipo,
                so_luong_don_hang_tong, ten_pm, ten_pc
         FROM production_status_app
         WHERE hex::text = ANY($1::text[])
         ORDER BY hex::text, updated_at DESC NULLS LAST, id DESC`,
        [[...new Set(hexOf.values())]],
        { timeoutMs: 15000 }
      ),
      duocXemTienVatTu(req),
    ]);
    let tong: Record<string, number> | null = null;
    if (coGiaVatTu && r.rows.length) {
      // Lỗi tính tổng vật tư không làm hỏng phần giá sản phẩm
      try { tong = await layTongVatTuTheoHex(); } catch (error) { console.error('Lỗi tổng vật tư theo HEX (M6):', error); }
    }
    const theoHex = new Map<string, any>();
    for (const row of r.rows) theoHex.set(String(row.hex), row);
    const ketQua: Record<string, {
      tenHangMuc: string | null; tenCongTrinh: string | null; maCongTrinh: string | null; donGia: number | null;
      triGia: number | null; dvt: string | null; coGiaCongNgoai: boolean; tongVatTu: number | null;
      maNhaMay: string | null; moTa: string | null; nhomSp: string | null; xuong: string | null; bop: string | null;
      ipo: string | null; soLuong: number | null; pm: string | null; pc: string | null;
    }> = {};
    const chu = (v: unknown) => (v == null || String(v).trim() === '' ? null : String(v).trim());
    for (const m of ma) {
      const h = hexOf.get(m)!;
      const row = theoHex.get(h);
      if (!row) continue;
      ketQua[m] = {
        tenHangMuc: row.ten_hang_muc ?? null,
        tenCongTrinh: row.ten_cong_trinh ? canonicalProjectName(row.ten_cong_trinh) : null,
        maCongTrinh: row.ma_cong_trinh ?? null,
        donGia: lamTronVnd(row.don_gia_co_oh),                 // VNĐ (gốc)
        triGia: trieuSangVnd(row.tri_gia_don_hang_tong),        // triệu -> VNĐ
        dvt: row.dvt ?? null,
        coGiaCongNgoai: coGiaCongNgoai(row.co_gia_cong_ngoai),
        tongVatTu: tong ? (tong[h] ?? null) : null,             // VNĐ
        maNhaMay: chu(row.ma_nha_may), moTa: chu(row.mo_ta_san_pham), nhomSp: chu(row.phan_loai_nhom_san_pham),
        xuong: chu(row.xuong_chinh), bop: chu(row.bop), ipo: chu(row.tinh_trang_ipo),
        soLuong: row.so_luong_don_hang_tong == null || !Number.isFinite(Number(row.so_luong_don_hang_tong)) ? null : Number(row.so_luong_don_hang_tong),
        pm: chu(row.ten_pm), pc: chu(row.ten_pc),
      };
    }
    res.json({ ketQua, coGiaVatTu });
  } catch (error) {
    console.error('Lỗi /api/vuong-mac/tra-gia:', error);
    res.status(500).json({ success: false, message: 'Lỗi hệ thống' });
  }
});

// GET /api/vuong-mac/m6/goi-y-vat-tu -> { ds: [{ hex, tenHangMuc, tenCongTrinh, triGia, tongVatTu, chenh }] } (VNĐ)
// Hạng mục không HỦY, trị giá > 0, tổng vật tư > trị giá; chênh giảm dần, tối đa 300. Chỉ người quản lý vướng mắc
// (quyền "vuong_mac" như /dashboard; ADMIN có sẵn). Nhớ theo phiên bản vat_tu + bảng sản xuất (+ bảng tên công trình):
// mở lại trang không chạy lại câu nào, chỉ tính lại sau khi ETL nạp.
const goiYVatTuCache = createCache<ReturnType<typeof locGoiYVatTu>>(1);
app.get('/api/vuong-mac/m6/goi-y-vat-tu', authenticateJWT, async (req: Request, res: Response) => {
  try {
    if (!(await userHasPermission(req, 'vuong_mac'))) return res.status(403).json({ success: false, message: 'Không có quyền xem gợi ý M6' });
    const ds = await cachedByVersions(goiYVatTuCache, 'goi-y-vat-tu', ['material', 'production'], async () => {
      const tong = await layTongVatTuTheoHex();
      const hexes = Object.keys(tong).filter(h => tong[h] > 0);
      if (hexes.length === 0) return [];
      const r = await timedQuery(
        `SELECT DISTINCT ON (hex::text) hex::text AS hex, ten_hang_muc, ten_cong_trinh, tri_gia_don_hang_tong, tinh_trang
         FROM production_status_app
         WHERE hex::text = ANY($1::text[])
         ORDER BY hex::text, updated_at DESC NULLS LAST, id DESC`,
        [hexes],
        { timeoutMs: 20000 }
      );
      return locGoiYVatTu(r.rows as DongSanPham[], tong, 300, canonicalProjectName);
    });
    // Vướng mắc M6 "vật tư vượt giá" CHƯA ĐÓNG đã báo cho các HEX gợi ý (không nhớ: báo xong phải thấy ngay) —
    // giao diện hiện "Đã báo #id" thay nút Báo M6 để khỏi báo trùng. Câu nhỏ (lọc category + loại), chỉ khi có cột.
    const daBao = new Map<string, number>();
    const ready = await hasWorkflowSchema(); // cũng cập nhật cờ cột chi_tiet
    if (ds.length && coCotChiTiet()) {
      const r = await timedQuery(
        `SELECT DISTINCT ON (hex) hex, id FROM vuong_mac
         WHERE category = 'money' AND chi_tiet->>'loai' = 'vat_tu_vuot_gia' AND hex = ANY($1::text[])
           AND ${ready ? `status <> 'closed'` : 'is_resolved = FALSE'}
         ORDER BY hex, created_at DESC, id DESC`,
        [ds.map(d => d.hex)],
        { timeoutMs: 10000 }
      );
      for (const row of r.rows) daBao.set(String(row.hex), Number(row.id));
    }
    res.json({ ds: ds.map(d => ({ ...d, daBaoId: daBao.get(d.hex) ?? null })) });
  } catch (error) {
    console.error('Lỗi /api/vuong-mac/m6/goi-y-vat-tu:', error);
    res.status(500).json({ success: false, message: 'Lỗi hệ thống' });
  }
});

// Cột "mã nhà máy" (12 số) trong production_status_app. Đổi tên nếu cột thực tế khác.
const FACTORY_CODE_COL = 'ma_nha_may';
const HEX_HIT_COLS = `hex::text AS hex, ${FACTORY_CODE_COL}::text AS ma_nha_may,
                ten_cong_trinh, ten_hang_muc, xuong_chinh, ma_cong_trinh, ten_pc, ten_pm,
                bop, tinh_trang, tinh_trang_ipo, phan_loai_nhom_san_pham,
                tri_gia_don_hang_tong, thanh_tien_tinh_phieu, thanh_tien_nhap_kho_luy_ke,
                ngay_khnk_tuan, ngay_khnk_thang, ngay_can_giao`;
// met: KH kỳ đã đạt của HEX (planMetOf) — bỏ qua KH tuần/tháng đã nhập đủ, giống /all và /item
const mapHexHit = (row: any, met?: PlanMet) => ({
  hex: row.hex,
  maNhaMay: row.ma_nha_may,
  congTrinh: row.ten_cong_trinh ? canonicalProjectName(row.ten_cong_trinh) : row.ten_cong_trinh,
  maCongTrinh: row.ma_cong_trinh,
  hangMuc: row.ten_hang_muc,
  xuong: workshopGroupOf(row.xuong_chinh) || row.xuong_chinh,
  pc: row.ten_pc,
  pm: row.ten_pm,
  bop: row.bop,
  stage: stageOf(row.bop),
  tinhTrang: row.tinh_trang,
  tinhTrangIpo: row.tinh_trang_ipo,
  phanLoai: row.phan_loai_nhom_san_pham,
  triGia: row.tri_gia_don_hang_tong,
  thanhTienPhieu: row.thanh_tien_tinh_phieu,
  thanhTienKho: row.thanh_tien_nhap_kho_luy_ke,
  deadline: planDate(row.ngay_khnk_tuan, row.ngay_khnk_thang, met),
  ngayCanGiao: row.ngay_can_giao ?? null,
});

// Tìm hex: theo xưởng (tuỳ chọn) + từ khoá (mã hex / công trình / hạng mục / xưởng)
// ?limit= số dòng tối đa (mặc định 50, tối đa 501). Trang Tra cứu xin 501 để biết còn nữa hay không (> 500 => bị cắt)
app.get('/api/vuong-mac/hex-search', authenticateJWT, async (req: Request, res: Response) => {
  try {
    const q = String(req.query.q || '').trim();
    const limit = Math.min(501, Math.max(1, Number(req.query.limit) || 50));
    const xuongList = expandWorkshops(String(req.query.xuong || '').split(',').map(s => s.trim().toUpperCase()).filter(Boolean));
    if (q.length < 2 && xuongList.length === 0) return res.json([]);

    const conds: string[] = ['hex IS NOT NULL'];
    const params: any[] = [];
    if (xuongList.length) {
      params.push(xuongList);
      conds.push(`UPPER(TRIM(xuong_chinh)) = ANY($${params.length}::text[])`);
    }
    if (q) {
      params.push(`%${q.replace(/[%_\\]/g, '\\$&')}%`);
      const n = params.length;
      conds.push(`(hex::text ILIKE $${n} OR ${FACTORY_CODE_COL}::text ILIKE $${n}
                   OR ten_cong_trinh ILIKE $${n} OR ten_hang_muc ILIKE $${n} OR xuong_chinh ILIKE $${n})`);
    }

    const r = await timedQuery(
      `SELECT * FROM (
         SELECT DISTINCT ON (hex::text) ${HEX_HIT_COLS}
         FROM production_status_app
         WHERE ${conds.join(' AND ')}
         ORDER BY hex::text, updated_at DESC NULLS LAST, id DESC
       ) t
       ORDER BY hex
       LIMIT ${limit}`,
      params
    );
    const met = await planMetOf(r.rows.map(row => row.hex));
    res.json(r.rows.map(row => mapHexHit(row, met.get(row.hex))));
  } catch (error) {
    console.error('Lỗi /api/vuong-mac/hex-search:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

app.post('/api/vuong-mac/hex-bulk', authenticateJWT, async (req: Request, res: Response) => {
  try {
    const codes = Array.from(new Set(
      (Array.isArray(req.body?.codes) ? req.body.codes : [])
        .map((c: unknown) => String(c).trim()).filter(Boolean)
    )).slice(0, 200) as string[];
    const xuongs = (Array.isArray(req.body?.xuongs) ? req.body.xuongs : [])
      .map((x: unknown) => String(x).trim().toUpperCase()).filter(Boolean) as string[];
    if (codes.length === 0) return res.json({ hits: [], missing: [] });

    const params: any[] = [codes];
    let xuongCond = '';
    if (xuongs.length) {
      // Xưởng đã gộp (setup gộp xưởng) -> mọi mã gốc, giống hex-search
      params.push(expandWorkshops(xuongs));
      xuongCond = `AND UPPER(TRIM(xuong_chinh)) = ANY($2::text[])`;
    }

    const r = await timedQuery(
      `SELECT DISTINCT ON (hex::text) ${HEX_HIT_COLS}
       FROM production_status_app
       WHERE hex IS NOT NULL
         AND (TRIM(hex::text) = ANY($1::text[]) OR TRIM(${FACTORY_CODE_COL}::text) = ANY($1::text[]))
         ${xuongCond}
       ORDER BY hex::text, updated_at DESC NULLS LAST, id DESC
       LIMIT 500`,
      params
    );

    const found = new Set<string>();
    const met = await planMetOf(r.rows.map(row => row.hex));
    r.rows.forEach(row => { found.add(String(row.hex).trim()); if (row.ma_nha_may) found.add(String(row.ma_nha_may).trim()); });

    res.json({
      hits: r.rows.map(row => mapHexHit(row, met.get(row.hex))),
      missing: codes.filter(c => !found.has(c)),
    });
  } catch (error) {
    console.error('Lỗi /api/vuong-mac/hex-bulk:', error);
    res.status(500).json({ error: 'Internal Server Error' });
  }
});

export type { VmRow };
export { isMine };
