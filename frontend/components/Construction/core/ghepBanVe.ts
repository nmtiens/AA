// Ghép hạng mục (HEX) với file bản vẽ PDF của dự án (người dùng 25/11/2026 "đã triển khai có bản vẽ tương ứng không").
// 3 mức, mức chắc lên trước:
//   hex — HEX nằm trong tên / đường dẫn file hoặc trong nội dung PDF (bảng ban_ve_muc_luc)
//   ma  — mã món trong tên hạng mục (CH01, TA31.1, SF03.C…) có trong nội dung PDF hoặc tên file
//   ten — từ khoá tên hạng mục trùng tên thư mục / file (có thể sai, người xem tự xét)

export interface FileBanVe { driveId: string; ten: string; duongDan: string; sua: string | null }
export interface MucLuc { driveId: string; trang: number; hex: string[]; ma: string[] }
export type MucGhep = 'hex' | 'ma' | 'ten';
export interface BanVeGhep { file: FileBanVe; muc: MucGhep; trang: number[] }
export const TEN_MUC: Record<MucGhep, string> = { hex: 'đúng HEX', ma: 'theo mã món', ten: 'có thể, theo tên' };

export const khongDau = (s: string): string => s.replace(/[Đđ]/g, 'D').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();
const RE_MA = /(?<![A-Z0-9])(?:[A-Z]{2,4}[- ]?\d{2,3}(?:\.\d{1,2}[A-Z]?|\.?[A-Z])?|[A-Z][- ]?\d{2}[A-Z])(?![A-Z0-9])/g;
/** Mã vật liệu hoàn thiện (dùng chung nhiều hạng mục) và mã không phải món */
const BO_MA = /^(?:MTL|MCC|TCP|FAB|ML|WV|TL|GO|MT|WD|ST|GL|LM|PT|CT|PO|TK|REV|PTE|BV|IPO|RAL|SUS|EM|DM)\d|^[XRA]\d/;
export const chuanMa = (m: string): string => m.replace(/[\s-]/g, '').replace(/\.(?=[A-Z])/g, '');
const maTrong = (s: string): string[] => [...new Set([...s.matchAll(RE_MA)].map(x => chuanMa(x[0])).filter(x => !BO_MA.test(x)))];
/** Tên hạng mục bỏ đuôi mã công trình */
const goc = (ten: string): string => khongDau(ten).replace(/_?(?:CT|PO|EM|DM)\d{2}-[0-9A-Z]+.*$/, '');
export const maMon = (ten: string): string[] => maTrong(goc(ten).replace(/_/g, ' '));

// Từ cùng nghĩa giữa tên hạng mục (Anh) và tên thư mục (Việt)
const CUNG_NGHIA: [RegExp, string][] = [[/\bHOI ?NGHI\b/g, 'CONFERENCE'], [/\bLOUNGE ARMCHAIR\b/g, 'GHE'], [/\bRECEPTION\b|\bLE TAN\b/g, 'LETAN'], [/\bBUILT\b/g, ''], [/\bTHANG BO\b/g, 'THANG'],
  [/\bQUAY BAR\b/g, 'QUAYBAR'], [/\bCRENDENZA\b|\bCREDENZA\b|\bCR ?01\b/g, 'CREDENZA'], [/\bLEN CHAN\b/g, 'LENCHAN'], [/\bBAC THANG\b|\bCAU THANG\b|\bTAY VIN\b/g, 'CAUTHANG'], [/\bBAN TRON\b/g, 'BANTRON'], [/\bTRANG TRI\b/g, 'TRANGTRI']];
const BO_TU = new Set(['VA', 'CUA', 'CHO', 'THEO', 'TANG', 'PHONG', 'APEC', 'PUBLIC', 'VIP', 'LOBBY', 'LB', 'PL', 'TKSX', 'PC', 'CT', 'PDF', 'CAD', 'BAN', 'VE', 'SAN', 'XUAT', 'REV', 'PTE', 'FINAL', 'OK', 'NEW', 'BO', 'MA', 'MUC', 'SW', 'NW', 'NE', 'SE', 'DO', 'ROI', 'FITOUT', 'TRIEN', 'KHAI', 'TINH', 'PHIEU', 'PM']);
/** Một từ này là đủ chắc để gợi ý; các từ khác cần ít nhất 2 */
const TU_MANH = new Set(['VANITY', 'QUAYBAR', 'CREDENZA', 'LENCHAN', 'CAUTHANG', 'BANTRON', 'LOGO']);
const tuKhoa = (s: string): Set<string> => {
  let t = khongDau(s).replace(/[^A-Z0-9]+/g, ' ');
  for (const [re, moi] of CUNG_NGHIA) t = t.replace(re, moi);
  // 'CUA' (cửa) là từ chính của hạng mục cửa, chỉ bỏ khi là giới từ — giữ lại dưới dạng CUADI nếu đứng đầu hoặc sau số / KHUNG VACH
  t = t.replace(/^CUA\b|\b(\d+(?: BO)?|VACH|TKSX CT PC \d+|INOX|GO) CUA\b|\bCUA (?=BOC|INOX|GO|DONG|\d|ID)/g, m => m.replace('CUA', 'CUADI'));
  return new Set(t.split(' ').filter(x => x.length > 2 && !/^\d+$/.test(x) && !BO_TU.has(x)));
};
const tangCua = (s: string): string[] => [...new Set([...khongDau(s).replace(/_/g, ' ').matchAll(/(?<![A-Z0-9])(?:TANG|T|L)\s?([1-9](?:\s?[,+-]\s?[1-9])*)(?![0-9A-Z])/g)].flatMap(x => x[1].match(/[1-9]/g) ?? []))];

export interface ChiMuc { file: FileBanVe; hexTen: string; maTen: string[]; tu: Set<string>; tang: string[]; hex: Map<string, number[]>; ma: Map<string, number[]> }
/** Dựng sẵn 1 lần cho cả dự án; chỉ PDF thư mục bản vẽ PM */
export const dungChiMuc = (files: FileBanVe[], mucLuc: MucLuc[]): ChiMuc[] => {
  const theo = new Map<string, MucLuc[]>();
  for (const m of mucLuc) { const g = theo.get(m.driveId); if (g) g.push(m); else theo.set(m.driveId, [m]); }
  return files.filter(f => /\.pdf$/i.test(f.ten) && /04_BẢN VẼ PM/i.test(f.duongDan)).map(file => {
    const hex = new Map<string, number[]>(), ma = new Map<string, number[]>();
    const them = (b: Map<string, number[]>, k: string, t: number) => { const g = b.get(k); if (g) g.push(t); else b.set(k, [t]); };
    for (const m of theo.get(file.driveId) ?? []) { m.hex.forEach(h => them(hex, h, m.trang)); m.ma.forEach(x => them(ma, x, m.trang)); }
    const gan = file.duongDan.split('/').slice(3).join(' ');   // từ thư mục gói bản vẽ trở xuống
    return { file, hexTen: file.duongDan, maTen: maTrong(khongDau(gan).replace(/[_,/]/g, ' ')), tu: tuKhoa(gan), tang: tangCua(gan), hex, ma };
  });
};

/** Bản vẽ của 1 hạng mục, chắc nhất và mới nhất lên trước */
export const ghepBanVe = (hex: string, ten: string | null, ds: ChiMuc[], toiDa = 10): BanVeGhep[] => {
  const kq: (BanVeGhep & { diem: number })[] = [];
  const ma = maMon(ten ?? ''), tu = tuKhoa(goc(ten ?? '')), tang = tangCua(goc(ten ?? ''));
  for (const c of ds) {
    const hopTang = !tang.length || !c.tang.length || tang.some(x => c.tang.includes(x));
    const tr = c.hex.get(hex);
    if (tr || c.hexTen.includes(hex)) { kq.push({ file: c.file, muc: 'hex', trang: tr ?? [], diem: 300 }); continue; }
    const trMa = [...new Set(ma.flatMap(m => c.ma.get(m) ?? []))].sort((a, b) => a - b);
    const trung = trMa.length > 0 || ma.some(m => c.maTen.includes(m));
    if (trung) { kq.push({ file: c.file, muc: 'ma', trang: trMa, diem: 200 + (hopTang ? 20 : 0) }); continue; }
    const chung = [...tu].filter(x => c.tu.has(x));
    if (hopTang && (chung.length >= 2 || chung.some(x => TU_MANH.has(x)))) kq.push({ file: c.file, muc: 'ten', trang: [], diem: 100 + chung.length * 5 });
  }
  // Đã có bản chắc hơn thì bỏ gợi ý theo tên
  const chac = kq.some(x => x.muc !== 'ten');
  return kq.filter(x => !chac || x.muc !== 'ten')
    .sort((a, b) => b.diem - a.diem || (b.file.sua ?? '').localeCompare(a.file.sua ?? ''))
    .slice(0, toiDa).map(({ file, muc, trang }) => ({ file, muc, trang }));
};
/** '3, 5–8' */
export const chuTrang = (ds: number[]): string => {
  const ra: string[] = [];
  for (let i = 0; i < ds.length; i += 1) {
    let j = i;
    while (j + 1 < ds.length && ds[j + 1] === ds[j] + 1) j += 1;
    ra.push(j > i ? `${ds[i]}–${ds[j]}` : String(ds[i]));
    i = j;
  }
  return ra.join(', ');
};
