import { describe, expect, it } from 'vitest';
import { chuTrang, dungChiMuc, ghepBanVe, maMon, type FileBanVe, type MucLuc } from './ghepBanVe';

const G = '02_SẢN XUẤT/04_BẢN VẼ PM TRIỂN KHAI/02_BẢN VẼ TÍNH PHIẾU/';
const f = (d: string, sua = '2026-10-01'): FileBanVe => ({ driveId: d, ten: d.split('/').pop()!, duongDan: G + d, sua });
const ml = (driveId: string, trang: number, hex: string[], ma: string[] = []): MucLuc => ({ driveId, trang, hex, ma });

const LOOSE = 'TKSX CT_PC_10 đồ rời tầng 1,2,3/bo.pdf', CUA = 'TKSX CT_PC_07 cửa/260814330 cua.pdf', VANITY = 'TKSX CT_PC_08 Vanity Public/20261003_Vanity Public T 1, 2, 3.pdf';
const ds = dungChiMuc([f(LOOSE), f(CUA), f(VANITY), f('a/x.dwg')], [ml(LOOSE, 3, [], ['TA31.1', 'CH01B']), ml(LOOSE, 4, [], ['TA31.1']), ml(LOOSE, 9, ['260814999'])]);

describe('maMon', () => {
  it('lấy mã món, bỏ mã vật liệu và mã công trình', () => {
    expect(maMon('BÀN-BALLROOM_TA31.1_T3_CT26-041')).toEqual(['TA31.1']);
    expect(maMon('SOFA-NE VIP LOBBY_SF03.C_T1_CT26-041')).toEqual(['SF03C']);
    expect(maMon('CỘT-VIP CONNER_MTL-30/MCC-30_T1_CT26-041')).toEqual([]);
  });
});
describe('ghepBanVe', () => {
  it('HEX trong nội dung, HEX trong tên file', () => {
    expect(ghepBanVe('260814999', 'A', ds)).toMatchObject([{ muc: 'hex', trang: [9] }]);
    expect(ghepBanVe('260814330', 'CỬA 1_T3_CT26-041', ds)[0]).toMatchObject({ muc: 'hex', file: { driveId: CUA } });
  });
  it('mã món kèm số trang', () => {
    expect(ghepBanVe('261299999', 'BÀN-BALLROOM_TA31.1_T3_CT26-041', ds)).toMatchObject([{ muc: 'ma', trang: [3, 4] }]);
    expect(ghepBanVe('261299999', 'GHẾ_CH01.B_T1_CT26-041', ds)).toMatchObject([{ muc: 'ma', trang: [3] }]);
  });
  it('từ khoá mạnh: theo tên; khác tầng thì không', () => {
    expect(ghepBanVe('261299999', 'VANITY_1825X600_T2_CT26-041', ds)).toMatchObject([{ muc: 'ten', file: { driveId: VANITY } }]);
    expect(ghepBanVe('261299999', 'VÁCH KÍNH LẠ_T1_CT26-041', ds)).toEqual([]);
  });
  it('bản mới lên trước', () => {
    const d2 = dungChiMuc([f('p/260814330 cu.pdf', '2026-09-01'), f('p/260814330 moi.pdf', '2026-11-01')], []);
    expect(ghepBanVe('260814330', 'x', d2).map(x => x.file.ten)).toEqual(['260814330 moi.pdf', '260814330 cu.pdf']);
  });
  it('chuTrang', () => { expect(chuTrang([3, 5, 6, 7, 9])).toBe('3, 5–7, 9'); });
});
