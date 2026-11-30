// File trong thư mục dự án (Drive): loại nào xem trước được, và bản PDF cùng bộ của file CAD (người dùng 25/11/2026: bấm .dwg ra màn đen).

export interface FileNho { ten: string; duongDan: string; driveId: string | null; sua?: string | null }

const duoi = (ten: string) => (/\.([A-Za-z0-9]+)$/.exec(ten)?.[1] ?? '').toLowerCase();
/** Drive không xem trước được: CAD, file nén, file đặc biệt */
export const khongXemTruoc = (ten: string): boolean => ['dwg', 'dxf', 'rar', 'zip', '7z', 'skp', 'max', '3dm', 'rvt'].includes(duoi(ten));
/** File rác máy sinh ra (khoá CAD, bản lưu tạm, lối tắt…) — không hiện trong danh sách */
export const fileRac = (ten: string): boolean => ['bak', 'dwl', 'dwl2', 'tmp', 'log', 'lnk', 'crdownload', 'ini', 'db'].includes(duoi(ten)) || ten.startsWith('~$');

const gon = (ten: string) => ten.replace(/\.[^.]+$/, '').toUpperCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const thuMucCha = (d: string, n: number) => d.split('/').slice(0, -1 - n).join('/');

/** PDF của cùng bộ bản vẽ: trùng tên lên trước; không có thì PDF gần nhất (cùng thư mục, rồi lùi dần tối đa 2 cấp) */
export const pdfCungBo = <T extends FileNho>(f: FileNho, ds: T[], toiDa = 12): { trungTen: boolean; ds: T[] } => {
  const pdf = ds.filter(x => duoi(x.ten) === 'pdf' && x.driveId);
  const trung = pdf.filter(x => gon(x.ten) === gon(f.ten));
  if (trung.length) return { trungTen: true, ds: trung.slice(0, toiDa) };
  for (let n = 0; n <= 2; n += 1) {
    const goc = thuMucCha(f.duongDan, n);
    if (goc.split('/').filter(Boolean).length < 4 && n > 0) break;   // lùi tới thư mục chung (vd 02_BẢN VẼ TÍNH PHIẾU) thì dừng: không còn cùng bộ
    const gan = pdf.filter(x => x.duongDan.startsWith(`${goc}/`));
    if (gan.length) return { trungTen: false, ds: gan.sort((a, b) => (b.sua ?? '').localeCompare(a.sua ?? '')).slice(0, toiDa) };
  }
  return { trungTen: false, ds: [] };
};
export const linkTai = (id: string): string => `https://drive.google.com/uc?export=download&id=${encodeURIComponent(id)}`;
