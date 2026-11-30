// ============================================================================
// PHẦN THUẦN CỦA BỘ LỌC CHỌN NHIỀU (LocNhieu.tsx) + ĐỌC/GHI DANH SÁCH VÀO URL / THAM SỐ API
// Không đụng React/DOM để test bằng vitest (danhSachLoc.test.ts). Hướng dẫn: LOC_NHIEU.md cùng thư mục.
// ============================================================================

/** Một lựa chọn: chuỗi trơn, {value,label} hoặc {code,name} (FilterOption của SearchableSelect) */
export type LuaChonVao = string | { value: string; label?: string } | { code: string; name?: string };
export interface LuaChon { value: string; label: string; }

export const chuanLuaChon = (ds: readonly LuaChonVao[]): LuaChon[] =>
  ds.map(o => {
    if (typeof o === 'string') return { value: o, label: o };
    if ('code' in o) return { value: o.code, label: o.name ?? o.code };
    return { value: o.value, label: o.label ?? o.value };
  });

/** Bỏ dấu tiếng Việt + viết thường để tìm "cong trinh" ra "CÔNG TRÌNH" */
export const boDau = (s: string): string =>
  s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd');

/** Lọc theo ô tìm: mọi từ gõ vào đều phải có trong nhãn (không dấu, không phân biệt hoa thường) */
export const locTheoTu = (ds: LuaChon[], tu: string): LuaChon[] => {
  const cacTu = boDau(tu).split(/\s+/).filter(Boolean);
  if (!cacTu.length) return ds;
  return ds.filter(o => {
    const nhan = boDau(o.label === o.value ? o.label : `${o.label} ${o.value}`);
    return cacTu.every(t => nhan.includes(t));
  });
};

/** Bật/tắt 1 giá trị. chonMot => chọn lại cái đang chọn thì bỏ, chọn cái khác thì thay */
export const batTat = (dang: readonly string[], v: string, chonMot = false): string[] => {
  if (chonMot) return dang.includes(v) ? [] : [v];
  return dang.includes(v) ? dang.filter(x => x !== v) : [...dang, v];
};

/** "Chọn tất cả" theo danh sách đang hiện (đang tìm thì chỉ thêm các mục khớp, giữ mục đã chọn trước) */
export const chonHetDangHien = (dang: readonly string[], dangHien: readonly LuaChon[]): string[] => {
  const co = new Set(dang);
  return [...dang, ...dangHien.map(o => o.value).filter(v => !co.has(v))];
};

/** "Bỏ chọn" theo danh sách đang hiện (không tìm => bỏ hết) */
export const boChonDangHien = (dang: readonly string[], dangHien: readonly LuaChon[], dangTim: boolean): string[] => {
  if (!dangTim) return [];
  const bo = new Set(dangHien.map(o => o.value));
  return dang.filter(v => !bo.has(v));
};

/** Chữ trên nút: "Tất cả" / "A" / "A, B" / "3 đã chọn" */
export const tomTatChon = (
  dang: readonly string[],
  nhanCua: (v: string) => string,
  chuTrong = 'Tất cả',
  toiDaTen = 2,
): string => {
  if (!dang.length) return chuTrong;
  if (dang.length <= toiDaTen) return dang.map(nhanCua).join(', ');
  return `${dang.length} đã chọn`;
};

/** Cửa sổ dòng cần vẽ của danh sách dài (dòng cao cố định) */
export const cuaSoAo = (
  cuon: number, cao: number, caoDong: number, tong: number, du = 8,
): { dau: number; cuoi: number } => {
  const dau = Math.max(0, Math.floor(cuon / caoDong) - du);
  const cuoi = Math.min(tong, Math.ceil((cuon + cao) / caoDong) + du);
  return { dau, cuoi: Math.max(dau, cuoi) };
};

// ---------------------------------------------------------------------------
// THAM SỐ API / URL — khớp backend/src/server/locNhieu.ts (docDanhSach) và projectAlias.parseNameList
//   noiPhay: mã, xưởng, tình trạng, số…            => 'X1,X2'
//   noiTen : tên có thể chứa dấu phẩy (công trình)  => 'A|B|' (luôn có "|" cuối, kể cả 1 tên)
// ---------------------------------------------------------------------------

const sach = (ds: readonly string[]) => [...new Set(ds.map(v => String(v ?? '').trim()).filter(Boolean))];

export const noiPhay = (ds: readonly string[]): string => sach(ds).join(',');
export const noiTen = (ds: readonly string[]): string => {
  const s = sach(ds);
  return s.length ? `${s.join('|')}|` : '';
};

/** Tách lại chuỗi do noiPhay/noiTen ghi (tự nhận kiểu "|" hay ","), mảng = lặp tham số */
export const tachDanhSach = (raw: string | readonly string[] | null | undefined): string[] => {
  const nguon = raw == null ? [] : typeof raw === 'string' ? [raw] : raw;
  const ra: string[] = [];
  for (const s of nguon) {
    if (!s) continue;
    for (const p of s.split(s.includes('|') ? '|' : ',')) {
      const v = p.trim();
      if (v && !ra.includes(v)) ra.push(v);
    }
  }
  return ra;
};

/** Ghi danh sách vào URLSearchParams (rỗng => xoá khoá). kieu 'ten' cho tên chứa dấu phẩy */
export const ghiThamSo = (q: URLSearchParams, khoa: string, ds: readonly string[], kieu: 'phay' | 'ten' = 'phay'): URLSearchParams => {
  const s = kieu === 'ten' ? noiTen(ds) : noiPhay(ds);
  if (s) q.set(khoa, s); else q.delete(khoa);
  return q;
};

/** Đọc danh sách từ URLSearchParams (gộp cả khi khoá bị lặp) */
export const docThamSo = (q: URLSearchParams, khoa: string): string[] => tachDanhSach(q.getAll(khoa));

/**
 * Đọc/ghi phần query trong hash của HashRouter ("#/trang?ct=A|B|&xuong=X1").
 * Trả hash mới; gọi window.location.replace / navigate với chuỗi này (không đẩy lịch sử mỗi lần tick).
 */
export const hashCoThamSo = (hash: string, khoa: string, ds: readonly string[], kieu: 'phay' | 'ten' = 'phay'): string => {
  const h = hash.startsWith('#') ? hash.slice(1) : hash;
  const i = h.indexOf('?');
  const duong = i < 0 ? h : h.slice(0, i);
  const q = new URLSearchParams(i < 0 ? '' : h.slice(i + 1));
  ghiThamSo(q, khoa, ds, kieu);
  const s = q.toString();
  return `#${duong}${s ? `?${s}` : ''}`;
};

export const docThamSoHash = (hash: string, khoa: string): string[] => {
  const i = hash.indexOf('?');
  return i < 0 ? [] : docThamSo(new URLSearchParams(hash.slice(i + 1)), khoa);
};
