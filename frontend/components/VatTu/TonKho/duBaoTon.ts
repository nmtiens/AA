// Hàm thuần dự đoán tồn + xu hướng nhóm của view 4 Tồn kho (test: duBaoTon.test.ts).
// Người dùng chốt 30/11/2026: dự đoán = GIỮ NGUYÊN mức hiện tại + dải dao động lịch sử p10–p90 của mức thay đổi sau h tuần
// (4 và 8 tuần), ghi rõ sai số thử lại. Đường thẳng 12 tuần chỉ để so (thử lại sai hơn nên không vẽ).
// Chuỗi vào là chuỗi TUẦN đã chèn tuần thiếu chốt = null (duongTuan), nên "sau h tuần" = sau h ô.

/** Bách phân vị nội suy tuyến tính (như numpy mặc định); mảng rỗng => NaN */
export const phanVi = (a: number[], p: number): number => {
  if (!a.length) return NaN;
  const s = [...a].sort((x, y) => x - y), k = (s.length - 1) * p, d = Math.floor(k), t = k - d;
  return d + 1 < s.length ? s[d] + (s[d + 1] - s[d]) * t : s[d];
};
const tb = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : NaN);

export interface DuBaoH {
  /** số tuần tới */
  h: number;
  /** dải thay đổi lịch sử sau h tuần (cùng đơn vị chuỗi) */
  p10: number; p90: number;
  /** sai số tuyệt đối trung bình khi thử lại cách giữ nguyên, trên mọi điểm gốc */
  saiGiu: number;
  /** sai số thử lại đường thẳng 12 tuần (điểm gốc có đủ 12 tuần trước) và của giữ nguyên trên CÙNG các điểm gốc đó */
  saiThang: number | null; saiGiuCung: number | null;
  /** số lần thử (cặp điểm có số) */
  n: number; nThang: number;
}
/** Số điểm thay đổi tối thiểu mới tính dải (ít hơn thì dải không có nghĩa) */
export const TOI_THIEU = 8;
/** Cửa sổ đường thẳng để so */
const CUA_SO = 12;

/** Đường thẳng bình phương nhỏ nhất qua các điểm có số trong [a, b]; trả về giá trị dự đoán ở chỉ số x */
const duongThang = (v: Array<number | null>, a: number, b: number, x: number): number | null => {
  const p: Array<[number, number]> = [];
  for (let i = Math.max(0, a); i <= b; i++) { const y = v[i]; if (y !== null && y !== undefined) p.push([i, y]); }
  if (p.length < Math.ceil(CUA_SO * 0.66)) return null;
  const mx = tb(p.map(q => q[0])), my = tb(p.map(q => q[1]));
  const sxx = p.reduce((s, q) => s + (q[0] - mx) ** 2, 0), sxy = p.reduce((s, q) => s + (q[0] - mx) * (q[1] - my), 0);
  const k = sxx ? sxy / sxx : 0;
  return my + k * (x - mx);
};

/** Dự đoán + thử lại cho từng h; chuỗi quá ngắn thì bỏ h đó */
export const duBaoTon = (v: Array<number | null>, hs: number[] = [4, 8]): DuBaoH[] => hs.flatMap(h => {
  const doi: number[] = [], eT: number[] = [], eG: number[] = [];
  for (let t = 0; t + h < v.length; t++) {
    const a = v[t], b = v[t + h];
    if (a === null || a === undefined || b === null || b === undefined) continue;
    doi.push(b - a);
    if (t >= CUA_SO - 1) {
      const d = duongThang(v, t - CUA_SO + 1, t, t + h);
      if (d !== null) { eT.push(Math.abs(d - b)); eG.push(Math.abs(b - a)); }
    }
  }
  if (doi.length < TOI_THIEU) return [];
  return [{
    h, p10: phanVi(doi, 0.1), p90: phanVi(doi, 0.9), saiGiu: tb(doi.map(Math.abs)),
    saiThang: eT.length ? tb(eT) : null, saiGiuCung: eG.length ? tb(eG) : null, n: doi.length, nThang: eT.length,
  }];
});

/**
 * Lần chốt "bật lại" (nghi file thiếu, không phải tồn đổi thật): giảm / tăng mạnh rồi tuần sau quay về gần như cũ.
 * Mạnh = mỗi bước ≥ 2 lần trung vị |thay đổi 1 tuần|; quay về = tổng 2 bước ≤ 1/4 bước nhỏ hơn. Trả chỉ số điểm giữa.
 */
export const chotBatLai = (v: Array<number | null>): number[] => {
  const buoc: number[] = [];
  for (let i = 1; i < v.length; i++) { const a = v[i - 1], b = v[i]; if (a !== null && a !== undefined && b !== null && b !== undefined) buoc.push(Math.abs(b - a)); }
  const nguong = 2 * phanVi(buoc, 0.5);
  if (!(nguong > 0)) return [];
  const ra: number[] = [];
  for (let i = 1; i + 1 < v.length; i++) {
    const a = v[i - 1], b = v[i], c = v[i + 1];
    if (a === null || a === undefined || b === null || b === undefined || c === null || c === undefined) continue;
    const x = b - a, y = c - b;
    if (Math.sign(x) !== -Math.sign(y) || Math.abs(x) < nguong || Math.abs(y) < nguong) continue;
    if (Math.abs(x + y) <= Math.min(Math.abs(x), Math.abs(y)) / 4) ra.push(i);
  }
  return ra;
};

/** Chỉ số điểm có số gần nhất ở hoặc trước i (không có => -1) */
export const coSoTruoc = (v: Array<number | null>, i: number): number => {
  for (let k = Math.min(i, v.length - 1); k >= 0; k--) if (v[k] !== null && v[k] !== undefined) return k;
  return -1;
};

/**
 * Thay đổi tồn từng nhóm giữa 2 lần chốt (chỉ số trong ngay). Nhóm thiếu số (bị giấu) ở 1 trong 2 đầu thì bỏ.
 * Trả xếp giảm theo thay đổi (tăng nhiều nhất trước, giảm nhiều nhất cuối).
 */
export const doiNhom = (tonNgay: Record<string, Array<number | null>>, iTu: number, iDen: number, loc: (n: string) => boolean = () => true) =>
  Object.entries(tonNgay).filter(([n]) => loc(n)).flatMap(([n, v]) => {
    const a = v[iTu], b = v[iDen];
    return a === null || a === undefined || b === null || b === undefined ? [] : [{ n, tu: a, den: b, d: b - a }];
  }).sort((x, y) => y.d - x.d);
