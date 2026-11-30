// ============================================================================
// ĐỌC DANH SÁCH GIÁ TRỊ LỌC TỪ QUERY STRING (bộ lọc chọn nhiều)
// Quy ước đang có trong repo (giữ nguyên để client cũ vẫn chạy):
//   - Mã / xưởng / tình trạng / số: ngăn bằng dấu phẩy  ?xuong=X1,X2
//   - Tên (công trình, khách hàng…) có thể chứa dấu phẩy => client ngăn bằng "|" và luôn thêm "|" cuối
//     (?congTrinh=A|B|  hoặc 1 tên: ?congTrinh=A|) để server biết là kiểu "|" — xem parseNameList (projectAlias.ts).
//   - Lặp tham số (?xuong=X1&xuong=X2) Express đưa ra mảng => cũng đọc được.
// Hàm ở đây chỉ tách + dọn, không viết hoa (route nào cần thì truyền chuanHoa).
// Frontend dùng cặp ghi tương ứng ở frontend/components/shared/danhSachLoc.ts (noiPhay / noiTen).
// ============================================================================

export interface DocDanhSachTuyChon {
  /** Ép ngăn bằng ký tự này; mặc định tự nhận: có "|" thì ngăn "|", không thì ngăn "," */
  ngan?: ',' | '|';
  /** Chuẩn hoá từng giá trị (vd. viết hoa); mặc định trim */
  chuanHoa?: (v: string) => string;
  /** Giới hạn số giá trị (chống query quá dài làm câu SQL nặng) */
  toiDa?: number;
}

const tachMot = (s: string, ngan?: ',' | '|'): string[] => {
  if (!s) return [];
  const k = ngan ?? (s.includes('|') ? '|' : ',');
  return s.split(k);
};

/**
 * Đọc danh sách từ 1 tham số query: chuỗi 'a,b' / 'a|b|' / mảng (lặp tham số) / rỗng.
 * Bỏ giá trị rỗng, bỏ trùng (giữ thứ tự gặp đầu tiên).
 */
export const docDanhSach = (raw: unknown, tuyChon: DocDanhSachTuyChon = {}): string[] => {
  const { ngan, chuanHoa = (v: string) => v.trim(), toiDa } = tuyChon;
  const nguon = Array.isArray(raw) ? raw : raw == null ? [] : [raw];
  const ra: string[] = [];
  const daCo = new Set<string>();
  for (const muc of nguon) {
    if (muc == null || typeof muc === 'object') continue; // qs lồng (?a[b]=1) => bỏ
    for (const phan of tachMot(String(muc), ngan)) {
      const v = chuanHoa(phan);
      if (!v || daCo.has(v)) continue;
      daCo.add(v);
      ra.push(v);
      if (toiDa != null && ra.length >= toiDa) return ra;
    }
  }
  return ra;
};

/** Viết hoa + gộp khoảng trắng (mã xưởng, tình trạng, ĐVT, nhóm SP…) */
export const vietHoa = (v: string): string => v.trim().replace(/\s+/g, ' ').toUpperCase();

/** Danh sách viết hoa — thay cho `String(x).split(',').map(s => s.trim().toUpperCase()).filter(Boolean)` */
export const docDanhSachHoa = (raw: unknown, toiDa?: number): string[] =>
  docDanhSach(raw, { chuanHoa: vietHoa, toiDa });

/** Danh sách số dương (năm, tháng, tuần) */
export const docDanhSachSo = (raw: unknown): number[] =>
  docDanhSach(raw, { ngan: ',' }).map(Number).filter(n => Number.isFinite(n) && n > 0);

/**
 * Điều kiện SQL "cột thuộc danh sách" (so sau khi viết hoa + gộp khoảng trắng). Danh sách rỗng => null (không lọc).
 * Ví dụ: const dk = dkThuocDanhSach('p.dvt', ds, params); if (dk) where.push(dk);
 */
export const dkThuocDanhSach = (cotSql: string, ds: string[], params: unknown[]): string | null => {
  if (!ds.length) return null;
  params.push(ds.map(vietHoa));
  return `UPPER(TRIM(REGEXP_REPLACE(COALESCE(${cotSql}::text, ''), '\\s+', ' ', 'g'))) = ANY($${params.length}::text[])`;
};
