// Hàm thuần của biểu đồ Kho so với SAP theo ngày (tiền triệu). Dòng đã lọc xưởng / công trình / tìm.

type NgayTheoKhoa = Record<string, number[][]> | undefined;
export interface NgaySoSanh {
  ngay: number; app: number; sap: number; huy: number;
  /** Luỹ kế từ đầu tháng */
  lkApp: number; lkSap: number;
  /** Đường luỹ kế: phần tới ngày chốt (liền) và phần sau (nét đứt, nối từ ngày chốt); null: không vẽ */
  duongApp: number | null; duongSap: number | null; duongAppSau: number | null; duongSapSau: number | null;
  sau: boolean;
}
const gon = (v: number): number => Math.round(v * 1e6) / 1e6 || 0;
const soNgay = (thang: string): number => new Date(Date.UTC(Number(thang.slice(0, 4)), Number(thang.slice(5, 7)), 0)).getUTCDate();
/** Ngày chốt trong tháng: 0 nếu chốt trước tháng này */
export const ngayDen = (thang: string, den: string): number =>
  (den < `${thang}-01` ? 0 : den.slice(0, 7) === thang ? Number(den.slice(8, 10)) : soNgay(thang));

/** Mỗi ngày của tháng 1 mục; cộng các ngày tới ngày chốt = Tổng Kho / Tổng SAP, cộng hết = cả tháng */
export const gopNgay = (dong: { khoa: string }[], theoKhoa: NgayTheoKhoa, thang: string, den: string): NgaySoSanh[] => {
  const chot = ngayDen(thang, den);
  const o = Array.from({ length: soNgay(thang) }, () => [0, 0, 0]);
  let cuoiApp = chot, cuoiSap = chot;
  for (const d of dong) {
    for (const [ngay, app = 0, sap = 0, huy = 0] of theoKhoa?.[d.khoa] ?? []) {
      const v = o[ngay - 1];
      if (!v) continue;
      v[0] += app;
      v[1] += sap;
      v[2] += huy;
      if (app) cuoiApp = Math.max(cuoiApp, ngay);
      if (sap) cuoiSap = Math.max(cuoiSap, ngay);
    }
  }
  let lkApp = 0, lkSap = 0;
  return o.map(([app, sap, huy], i) => {
    const ngay = i + 1, lien = ngay <= chot;
    lkApp += app;
    lkSap += sap;
    const a = gon(lkApp), s = gon(lkSap);
    const sauCua = (cuoi: number, v: number) => (cuoi > chot && ngay >= chot && ngay <= cuoi ? v : null);
    return {
      ngay, app: gon(app), sap: gon(sap), huy: gon(huy), lkApp: a, lkSap: s,
      duongApp: lien ? a : null, duongSap: lien ? s : null, duongAppSau: sauCua(cuoiApp, a), duongSapSau: sauCua(cuoiSap, s), sau: !lien,
    };
  });
};
/** Lệnh / dòng có phát sinh trong ngày (kể cả tiền 0) */
export const coNgay = (theoKhoa: NgayTheoKhoa, khoa: string, ngay: number): boolean => (theoKhoa?.[khoa] ?? []).some(x => x[0] === ngay);
/** Không bên nào có tiền */
export const trongTien = (ds: NgaySoSanh[]): boolean => ds.every(x => !x.app && !x.sap);
