import { createCache, cachedByVersions } from '../server/cache.js';
import { dangKyVt, docNhomSap, type NhomSap } from '../server/vatTuChung.js';

// GET /api/vat-tu/nhom — danh sách nhóm SAP {ma, ten} (đủ mọi nhóm, 02/12/2026 bỏ cờ ẩn) cho ô lọc "Nhóm SAP" của 5 view. Chỉ có tên, không có số
// => không phụ thuộc quyền giá; ai xem được ít nhất 1 view đều đọc được. Đổi theo phiên bản vat_tu + ban_vt + vt_master (tên nhóm
// ưu tiên vt_master từ 27/11/2026).
const cacheNhomSap = createCache<NhomSap[]>(1);

dangKyVt('nhom', [1, 2, 3, 4, 5], async ({ pb }) => ({
  nhom: await cachedByVersions(cacheNhomSap, 'nhom2', [], () => docNhomSap(), `${pb.capNhat.vat_tu}|${pb.capNhat.ban_vt}|${pb.capNhat.vt_master}`, '', false),
}));
