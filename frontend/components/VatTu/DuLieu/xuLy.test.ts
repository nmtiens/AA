import { describe, expect, it } from 'vitest';
import {
  BIT_CHUA_NHAN, BIT_DONG_LOI, BIT_THIEU_NHO, cauTomTat, chonTtNhieu, cong, demChip, demDvt, docBac, docDsBac, docDsDvt, dsLoiHopLe, ghiDsDvt, nhanDsBac, docXemHuy, docKy, ghiKy, gomNhom, gonDan, I, loiHopLe, locKhoi, nhanBac, nhanLoi, theoBac, theoTt,
  boThieuNho, tachDongThieu, tachTt, tenKhoaTt, thuongDau, timCt, ttCuaLoc, viecSua,
} from './xuLy';
import { bangXuat, cotDuoc, COT_MAC_DINH, docCotLuu, DS_COT, sangCsv } from './cot';

// [nhóm, ĐVT, tt, cờ, bậc, n, yc, nhận, còn, tiền PR, tiền nhận, tiền còn]
const K = {
  nhom: ['101', '115'], dvt: ['M2', ''], tt: ['chuaMua', 'tre', 'du', 'choNhuCau', 'theoNhuCau'],
  dong: [
    [0, 0, 0, 1, 4, 3, 10, 0, 10, 0, 0, 0],
    [1, 0, 1, 32, 1, 2, 5, 1, 4, 9, 2, 7],
    [1, 1, 2, 2048, -1, 4, 8, 8, 0, 0, 0, 0],
    [0, 0, 3, 0, 0, 1, 1, 0, 1, 0, 0, 0],
    [1, 0, 4, 0, 2, 5, 5, 0, 5, 50, 0, 50],
  ],
};
describe('view 5: khối gom', () => {
  it('lọc trạng thái, lỗi, ĐVT (kể cả ĐVT trống), bậc tuổi và bỏ qua khoá', () => {
    expect(locKhoi(K, {}).length).toBe(5);
    expect(locKhoi(K, { tt: 'tre' }).map(d => d[I.n])).toEqual([2]);
    expect(locKhoi(K, { tt: 'tre', dvt: 'M2' }, { tt: true }).length).toBe(4);
    expect(locKhoi(K, { loi: 'thieuMa' }).length).toBe(1);
    expect(locKhoi(K, { dvt: '' }).map(d => d[I.n])).toEqual([4]);
    expect(locKhoi(K, { bac: '4' }).map(d => d[I.n])).toEqual([3]);
    expect(locKhoi(K, { bac: '4' }, { bac: true }).length).toBe(5);
    // chọn nhiều (28/11/2026): OR trong khoá, AND giữa khoá; ĐVT trống trong danh sách = '~'
    expect(locKhoi(K, { bac: '4,0' }).map(d => d[I.n])).toEqual([3, 1]);
    expect(locKhoi(K, { dvt: 'M2,~' }).length).toBe(5);
    expect(locKhoi(K, { dvt: '~', tt: 'veDu' }).map(d => d[I.n])).toEqual([4]);
    expect(locKhoi(K, { loi: 'thieuMa,poTrong' }).map(d => d[I.n])).toEqual([3, 2]);
    expect(locKhoi(K, { loi: 'thieuMa,poTrong', bac: '1' }).map(d => d[I.n])).toEqual([2]);
    expect(cong(theoTt(K, K.dong, ['tre']), I.tienCon)).toBe(7);
    expect(cong([[0, 0, 0, 0, 0, 1, 1, 1, 1]], I.tien)).toBe(0); // không quyền giá: thiếu cột tiền
  });
  it('chip trạng thái: tách chờ nhu cầu khỏi chưa mua, theo nhu cầu khỏi trễ', () => {
    const c = demChip(K, K.dong);
    expect(c.map(x => [x.k, x.n])).toEqual([['chuaMua', 3], ['choNhuCau', 1], ['tre', 2], ['nhuCau', 5], ['veDu', 4]]);
    expect(demChip(K, [], ['tre']).map(x => x.k)).toEqual(['tre']);
  });
  it('bậc tuổi: chưa mua / chờ nhu cầu, trễ / theo nhu cầu', () => {
    const b = theoBac(K, K.dong);
    expect(b.chuaMua[4]).toEqual([3, 0]);
    expect(b.chuaMua[0]).toEqual([0, 1]);
    expect(b.quaHan[1]).toEqual([2, 0]);
    expect(b.quaHan[2]).toEqual([0, 5]);
    expect(docBac('3')).toBe(3);
    expect(docBac('5')).toBeUndefined();
    expect(docBac('')).toBeUndefined();
    // nhãn bậc: dòng trễ là số ngày quá hạn, không phải tuổi PR
    expect(nhanBac(4, ['tre'])).toBe('quá hạn > 180 ngày');
    expect(nhanBac(4, ['tre', 'nhuCau'])).toBe('quá hạn > 180 ngày');
    expect(nhanBac(2, ['chuaMua'])).toBe('tuổi PR 31–90 ngày');
    expect(nhanBac(0, [])).toBe('tuổi PR / quá hạn 0–14 ngày');
    expect(docDsBac('4,x,1,4,9')).toEqual([1, 4]);
    expect(docDsBac(undefined)).toEqual([]);
    expect(nhanDsBac([3], ['tre'])).toBe('quá hạn 91–180 ngày');
    expect(nhanDsBac([3, 4], ['tre'])).toBe('quá hạn 91–180, > 180 ngày');
  });
  it('chọn nhiều: ĐVT, lỗi, trạng thái', () => {
    expect(docDsDvt(undefined)).toBeNull();
    expect(docDsDvt('')).toEqual(['']); // URL cũ: dòng không ghi ĐVT
    expect(docDsDvt('M, KG,~')).toEqual(['M', 'KG', '']);
    expect(ghiDsDvt([])).toBeNull();
    expect(ghiDsDvt([''])).toBe('');
    expect(ghiDsDvt(['M', ''])).toBe('M,~');
    expect(docDsDvt(ghiDsDvt(['KG', '']) ?? undefined)).toEqual(['KG', '']);
    expect(dsLoiHopLe('thieuMa,x,betong117,thieuMa', false)).toEqual(['thieuMa']);
    expect(dsLoiHopLe('thieuMa,betong117', true)).toEqual(['thieuMa', 'betong117']);
    expect(dsLoiHopLe(undefined, true)).toEqual([]);
    expect(chonTtNhieu(['tre'], ['tre', 'dangVe'])).toEqual(['dangVe']);
    expect(chonTtNhieu(['dangVe'], ['dangVe', 'tre'])).toEqual(['tre']);
    expect(chonTtNhieu([], ['chuaMua', 'tre', 'dangVe'])).toEqual(['chuaMua', 'tre']); // Chọn tất cả
    expect(chonTtNhieu(['tre'], ['tre', 'chuaMua'])).toEqual(['tre', 'chuaMua']);
    expect(demDvt(K, K.dong, 'KG,~')).toEqual([['M2', 11], ['', 4], ['KG', 0]]);
  });
  it('về đủ không ghi ngày về: khoá lọc riêng (link mục Đặt – Mua), không ở bảng việc sửa ngay', () => {
    const k = { nhom: ['1'], dvt: ['M'], tt: ['du', 'tre'], dong: [[0, 0, 0, 16384, -1, 7, 0, 0, 0, 0, 0, 0], [0, 0, 1, 0, 1, 2, 0, 0, 0, 0, 0, 0]] };
    expect(loiHopLe('khongNgayVe', false)).toBe('khongNgayVe');
    expect(locKhoi(k, { loi: 'khongNgayVe' }).map(d => d[I.n])).toEqual([7]);
    expect(viecSua(k, k.dong, false)).toEqual([{ k: 'khongNgayVe', cho: 0, tong: 7 }]);
    expect(nhanLoi(16384)).toBe('Về đủ không ghi ngày về');
  });
  it('việc sửa: còn chờ / tổng, cờ thông tin xếp cuối, lỗi giá ẩn khi không quyền', () => {
    const v = viecSua(K, K.dong, true);
    expect(v.map(x => [x.k, x.cho, x.tong])).toEqual([['thieuMa', 3, 3], ['poTrong', 2, 2], ['khongMa', 0, 4]]);
    expect(nhanLoi(1 | 32)).toBe('Thiếu mã SAP; Trống tình trạng PO');
    expect(nhanLoi(8, false)).toBe('');
    expect(BIT_DONG_LOI & 2048).toBe(0);
  });
  it('gom nhóm (xếp theo tiền chờ về khi có quyền giá), ĐVT', () => {
    const g = gomNhom(K, K.dong, true);
    expect(g.map(x => [x.ma, x.n, x.choN, x.tre, x.cho, x.loi])).toEqual([['115', 11, 7, 2, 57, 2], ['101', 4, 4, 0, 0, 3]]);
    expect(g[0].tt).toEqual({ tre: 2, veDu: 4, nhuCau: 5 });
    expect(gomNhom(K, K.dong, false)[0].ma).toBe('115');
    expect(demDvt(K, K.dong, 'KG')).toEqual([['M2', 11], ['KG', 0]]);
  });
  it('khoá lọc', () => {
    expect(ttCuaLoc('dangVe')).toContain('giaCong');
    expect(ttCuaLoc('dangVe')).not.toContain('choNhuCau');
    expect(ttCuaLoc('la')).toBeNull();
    // 02/12/2026: giaCong tách khỏi khac; nhận trạng thái gốc (link mục 2 tt=tamDung) + khoá phụ dongThieu5
    expect(ttCuaLoc('khac')).toEqual(['tamDung']);
    expect(ttCuaLoc('giaCong')).toEqual(['giaCong']);
    expect(tachTt('tamDung,khac,motPhan,x')).toEqual(['khac', 'motPhan']);
    expect(ttCuaLoc('tamDung')).toEqual(['tamDung']);
    expect(ttCuaLoc('motPhan')).toEqual(['motPhan']);
    expect(tenKhoaTt('khac')).toBe('Tạm dừng');
    expect(tenKhoaTt('motPhan')).toBe('Đang về đúng hẹn (đã về một phần)');
    expect(tenKhoaTt('dongThieu5')).toBe('Đóng thiếu ≥ 5%');
    expect(ttCuaLoc('dongThieu5')).toEqual(['dongThieu']);
    expect(boThieuNho('dongThieu5')).toBe(true);
    expect(boThieuNho('dongThieu5,dongThieu')).toBe(false);
    expect(boThieuNho('dongThieu')).toBe(false);
    expect(loiHopLe('betong117', false)).toBeUndefined();
    expect(loiHopLe('betong117', true)).toBe('betong117');
    // cờ sấy dm³ không lộ giá: ai cũng thấy / lọc được (02/12/2026)
    expect(loiHopLe('sayDm3', false)).toBe('sayDm3');
    expect(nhanLoi(32768 + 8, false)).toBe('Đã quy đổi SL dm³ → m³');
    expect(loiHopLe('thieuPo', true)).toBeUndefined(); // cờ đã bỏ 27/11
    expect(docXemHuy('huy,806,x')).toBe(true);
    expect(docXemHuy('806,4xx,800,401')).toBe(false); // URL cũ: khoá ẩn đã bỏ 02/12/2026
    expect(docXemHuy(undefined)).toBe(false);
    expect(docXemHuy(undefined, 'tre,huy')).toBe(true);
    expect(gonDan(' 14\n15;\t16 , 17 ')).toBe('14 15 16 17');
    expect(cauTomTat(5, 0, 2, String)).toBe('2 dòng chưa mua, không dòng nào trễ hạn');
    expect(cauTomTat(5, 3, 2, String)).toBe('3 dòng trễ hạn giao, 2 dòng chưa mua');
  });
  it('khoảng ngày PR trên URL', () => {
    expect(docKy('2026-01-01~2026-03-31')).toEqual({ tu: '2026-01-01', den: '2026-03-31' });
    expect(docKy('~2026-03-31')).toEqual({ tu: null, den: '2026-03-31' });
    expect(docKy('2026-05-01~2026-03-31')).toEqual({ tu: '2026-03-31', den: '2026-05-01' });
    expect(docKy('x')).toEqual({ tu: null, den: null });
    expect(ghiKy(null, null)).toBeNull();
    expect(ghiKy('2026-01-01', null)).toBe('2026-01-01~');
  });
});
it('tìm công trình', () => {
  const ds = [{ ct: 'CT26-083', ten: 'MARRIOTT', n: 1 }, { ct: 'CT26-084', ten: 'Đá', n: 1 }, { ct: '-', ten: 'MARRIOTT X', n: 1 }];
  expect(timCt('ct26-083; CT26-084, la', ds)).toEqual(['CT26-083', 'CT26-084']);
  expect(timCt('marr', ds)).toEqual(['CT26-083']);
  expect(timCt('CT26', ds)).toEqual([]);
  expect(timCt('-', ds)).toEqual(['-']);
  expect(timCt('CT26', null)).toEqual(['CT26']);
});
describe('view 5: đóng thiếu, chữ thường đầu câu', () => {
  it('đóng thiếu < 5% không tính, tách chưa nhận gì / nhận thiếu', () => {
    const k = { nhom: ['1'], dvt: ['M'], tt: ['dongThieu', 'du'], dong: [
      [0, 0, 0, BIT_THIEU_NHO, -1, 3, 0, 0, 0, 0, 0, 1], [0, 0, 0, BIT_CHUA_NHAN, -1, 2, 0, 0, 0, 0, 0, 20],
      [0, 0, 0, 0, -1, 4, 0, 0, 0, 0, 0, 30], [0, 0, 1, 0, -1, 9, 0, 0, 0, 0, 0, 0],
    ] };
    expect(tachDongThieu(k, k.dong)).toEqual({ n: 6, tien: 50, chuaNhan: 2, nhanThieu: 4, nho: 3, tienNho: 1 });
    // thẻ "Đóng mà còn thiếu ≥ 5%" lọc dongThieu5: bảng ra đúng n của thẻ (02/12/2026)
    expect(cong(locKhoi(k, { tt: 'dongThieu5' }), I.n)).toBe(6);
    expect(cong(locKhoi(k, { tt: 'dongThieu' }), I.n)).toBe(9);
    expect(cong(locKhoi(k, { tt: 'dongThieu5,veDu' }), I.n)).toBe(15);
    expect(cong(locKhoi(k, { tt: 'dongThieu5' }, { tt: true }), I.n)).toBe(18);
  });
  it('giữ chữ viết tắt', () => {
    expect(thuongDau('Trống tình trạng PO')).toBe('trống tình trạng PO');
    expect(thuongDau('CCLD')).toBe('CCLD');
    expect(thuongDau('HỦY')).toBe('HỦY');
    expect(thuongDau('Đóng không PO')).toBe('đóng không PO');
  });
});
describe('view 5: cột và xuất file', () => {
  it('cột mặc định vừa khung, có tiền còn lại', () => {
    expect(COT_MAC_DINH.length).toBeLessThanOrEqual(13);
    expect(COT_MAC_DINH).toContain('tienCon');
    expect(COT_MAC_DINH).not.toContain('thanhTien');
  });
  it('cột theo quyền giá và cột đã lưu', () => {
    expect(cotDuoc(false).some(c => c.gia)).toBe(false);
    expect(docCotLuu('["po","ma","la"]')).toEqual(['ma', 'po']);
    expect(docCotLuu('hỏng')).toEqual(COT_MAC_DINH);
    expect(docCotLuu('[]')).toEqual(COT_MAC_DINH);
  });
  it('bảng xuất + CSV', () => {
    const cot = ['ma', 'tt', 'han', 'yc', 'thanhTien', 'ten'].map(k => DS_COT.find(c => c.k === k)!);
    const b = bangXuat(cot, [['1000', 'du', '2026-11-03', 2.5, 12986.999999999998, '=A "x"'], [null, 'la', null, null, null, 'a,b']], { du: 'Về đủ' }, m => m);
    const l = DS_COT.find(c => c.k === 'loi')!;
    expect(bangXuat([l], [[33]], {}, m => m, co => `cờ ${co}`)[1]).toEqual(['cờ 33']);
    expect(b[0][4]).toBe('Thành tiền (triệu đ)');
    expect(b[1]).toEqual(['1000', 'Về đủ', '03/11/2026', 2.5, 12987, '=A "x"']);
    expect(sangCsv(b).split('\r\n')[1]).toBe(`1000,Về đủ,03/11/2026,2.5,12987,"'=A ""x"""`);
    expect(sangCsv(b).split('\r\n')[2]).toBe(',la,,,,"a,b"');
  });
});
