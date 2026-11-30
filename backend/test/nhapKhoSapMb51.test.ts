import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  chuoiThang, dungDongThang, dungMaTran, dungNgay, KET_QUA, khacDonVi, khoangThang, laThang, mocThang, phanLoai, SQL_APP_THANG, SQL_LENH_APP, SQL_LENH_SAP,
  sqlMaTran, sqlSapThang, tyLeKhop, type LuyKe, type SoLenh,
} from '../src/server/doiChieuMb51.js';
import { gopThamSo } from '../src/server/gopThamSo.js';

// Đối chiếu nhập kho MB51 theo lệnh (server/doiChieuMb51.ts). Chỉ hàm thuần.
const so = (x: Partial<SoLenh>): SoLenh => ({
  sap: 0, sapSau: 0, huy: 0, huySau: 0, app: 0, appSau: 0, appNgayDo: 0, sapNgayDo: 0, appLk: 0, tt: 0, ttSau: 0, gt: 0, gtSau: 0, gtHuy: 0, dvtSap: ['SET'], dvtApp: ['SET'], soDong: 1, soCt: 1, ...x,
});
const kl = (x: Partial<SoLenh>, lk: Partial<LuyKe> | null = null) => {
  const o = so(x), k = phanLoai(o, lk && { sap: 0, app: 99, khacDvt: false, ...lk });
  assert.ok(Math.abs(k.ttKhop + k.ttCho + k.ttKiem - o.tt) < 1e-9, 'tiền chia cộng lại đúng tiền tháng');
  return k;
};
const tien = (x: Partial<SoLenh>, lk: Partial<LuyKe> | null = null) => { const k = kl(x, lk); return [k.ketQua, k.ttKhop, k.ttCho, k.ttKiem]; };

describe('MB51: phân loại 1 lệnh trong 1 tháng', () => {
  it('khớp, dung sai 0,01', () => {
    assert.deepEqual(tien({ sap: 5, app: 5.01, tt: 10 }), ['khop', 10, 0, 0]);
    assert.equal(kl({ sap: 5, app: 5.02, tt: 10 }).ketQua, 'appNhieu');
    assert.equal(kl({ sap: 27.07, app: 27.06 }).ketQua, 'khop');
    assert.equal(kl({ sap: 1467.36, app: 1467.369 }).ketQua, 'khop');
  });
  it('khác tháng chỉ khi luỹ kế cả chuỗi tháng liền nhau bằng nhau', () => {
    assert.deepEqual(tien({ sap: 2, app: 5, tt: 10 }, { sap: 7, app: 7 }), ['lechThang', 10, 0, 0]);
    assert.equal(kl({ sap: 2, app: 5 }, { sap: 7, app: 7, khacDvt: true }).ketQua, 'appNhieu');
    assert.equal(kl({ sap: 2, app: 5 }, { sap: 9, app: 7 }).ketQua, 'appNhieu');
    assert.equal(kl({ sap: 2, app: 5 }).ketQua, 'appNhieu');
  });
  it('app nhiều: tiền khớp theo tỷ lệ SL, SAP chưa có chứng từ ghi rõ; SAP nhiều: cả tiền, app SL 0 thì cần kiểm tra', () => {
    assert.deepEqual(tien({ sap: 4, app: 5, tt: 10 }), ['appNhieu', 8, 0, 2]);
    assert.equal(kl({ sap: 4, app: 5 }).phu, null);
    assert.equal(kl({ app: 5, dvtSap: [], soCt: 0 }).phu, 'sapChuaNhap');
    assert.deepEqual(tien({ sap: 6, app: 5, tt: 10 }), ['sapNhieu', 10, 0, 0]);
    assert.deepEqual(tien({ sap: 6, tt: 10 }), ['sapNhieu', 0, 0, 10]);
    assert.equal(kl({ sap: 6, soDong: 0, dvtApp: [] }).ketQua, 'chiSap');
    assert.deepEqual([tyLeKhop(1, -2), tyLeKhop(-1, 2), tyLeKhop(3, 2)], [0, 0, 1]);
  });
  it('SAP hủy (102): app còn số trong tháng hoặc từ tháng trước; huỷ một phần vẫn là app nhiều', () => {
    assert.deepEqual(tien({ sap: 0, huy: -2, app: 2, tt: 10 }), ['daHuy', 0, 0, 10]);
    assert.equal(kl({ sap: -1, huy: -1, soDong: 0, dvtApp: [], appLk: 1 }).ketQua, 'daHuy');
    assert.equal(kl({ sap: -1, huy: -1, soDong: 0, dvtApp: [] }).ketQua, 'chiSap');
    // hủy một phần số app đã nhập từ tháng trước: chưa kết luận
    assert.equal(kl({ sap: -1, huy: -1, soDong: 0, dvtApp: [], appLk: 10 }).ketQua, 'chiSap');
    assert.equal(kl({ sap: 5, huy: -36, app: 41 }).ketQua, 'appNhieu');
    // app đã trừ như SAP
    assert.equal(kl({ sap: -36, huy: -36, app: -36, appLk: 4 }).ketQua, 'khop');
    assert.equal(kl({ sap: -2, huy: -2, app: -5, appLk: 4 }).ketQua, 'sapNhieu');
    // huỷ sau ngày "đến" chưa tính
    assert.equal(kl({ sap: 0, huy: -2, sapSau: -2, huySau: -2, app: 2, tt: 4 }).ketQua, 'choSap');
  });
  it('nhập bộ phận; app âm rồi dương bù nhau', () => {
    assert.deepEqual(tien({ tt: 7 }), ['boPhan', 0, 7, 0]);
    assert.equal(kl({ tt: 0 }).ketQua, 'khop');
    assert.equal(kl({ app: -3, tt: -5 }).ketQua, 'sapNhieu');
  });
  it('sau ngày "đến" là chờ, không phải lệch', () => {
    assert.deepEqual(tien({ sap: 4, app: 6, appSau: 2, tt: 12, ttSau: 4 }), ['choSap', 8, 4, 0]);
    assert.equal(kl({ sap: 2, sapSau: 2, soDong: 0, dvtApp: [] }).ketQua, 'choSap');
    assert.deepEqual(tien({ sap: 4, app: 8, appSau: 2, tt: 16, ttSau: 4 }), ['appNhieu', 8, 4, 4]);
    assert.deepEqual(tien({ sap: 4, app: 5, appNgayDo: 1, tt: 10 }), ['choSap', 8, 2, 0]);
  });
  it('SAP ghi sau ngày "đến" bù cho App', () => {
    assert.deepEqual(tien({ sap: 296, sapSau: 111, app: 296, tt: 10 }), ['khop', 10, 0, 0]);
    assert.equal(kl({ sap: 5, sapSau: 5, app: 5, tt: 10 }).ketQua, 'khop');
    const d = kl({ sap: 10, sapSau: 7, app: 4, tt: 10 });
    assert.deepEqual([d.ketQua, d.phu, d.bu, d.ttKhop], ['choSap', 'choApp', 1, 10]);
    const n = kl({ sap: 2, sapSau: 2, app: 5, tt: 10 });
    assert.deepEqual([n.ketQua, n.phu, n.ttKhop, n.ttKiem], ['appNhieu', null, 4, 6]);
    assert.equal(kl({ sap: 3, sapSau: 3, huy: -2, app: 3, tt: 1 }).ketQua, 'khop');
  });
  it('SAP vượt App đúng ngày cuối của app là chờ App; chỉ có chứng từ sau ngày "đến" mà khác ĐVT vẫn là chờ', () => {
    assert.deepEqual([kl({ sap: 5, app: 4, sapNgayDo: 1, tt: 8 }).ketQua, kl({ sap: 5, app: 4, sapNgayDo: 1 }).phu], ['choSap', 'choApp']);
    assert.equal(kl({ sap: 2, sapNgayDo: 2, soDong: 0, dvtApp: [] }).ketQua, 'choSap');
    assert.equal(kl({ sap: 6, app: 4, sapNgayDo: 1 }).ketQua, 'sapNhieu');
    assert.equal(kl({ sap: 2, sapSau: 2, app: 2, appSau: 2, tt: 3, ttSau: 3, dvtApp: ['M2'] }).ketQua, 'choSap');
  });
  it('ĐVT: bỏ dấu, SAP viết tắt 3 ký tự; M khác M2', () => {
    assert.equal(khacDonVi(['TAM'], ['TẤM']), false);
    assert.equal(khacDonVi(['THU'], ['THÙNG']), false);
    assert.equal(khacDonVi(['PCS'], ['PC', 'pcs']), false);
    assert.equal(khacDonVi(['PC'], ['PCS']), false);
    assert.equal(khacDonVi(['M'], ['M2']), true);
    assert.equal(khacDonVi([], ['M2']), false);
    assert.equal(kl({ sap: 1, app: 1, tt: 5, dvtApp: ['PCS'] }).ttKiem, 5);
  });
});

describe('MB51: tháng, ngày "đến"', () => {
  const f = { thang: '2026-11', ngayCuoi: '2026-11-22', ngayChot: '2026-11-24' };
  it('file trong tháng, file sau tháng, app chậm hơn, file dở ngày', () => {
    assert.deepEqual(mocThang(f, '2026-11-25'), { thang: '2026-11', den: '2026-11-22', dangDo: true, appDo: false });
    assert.deepEqual(mocThang({ ...f, ngayCuoi: '2026-11-28', ngayChot: '2026-12-02' }, '2026-12-05'), { thang: '2026-11', den: '2026-11-30', dangDo: false, appDo: false });
    // file còn dở, sang tháng sau mới lưu lại
    assert.deepEqual(mocThang({ ...f, ngayChot: '2026-12-02' }, '2026-12-05'), { thang: '2026-11', den: '2026-11-22', dangDo: true, appDo: false });
    assert.deepEqual(mocThang(f, '2026-11-20'), { thang: '2026-11', den: '2026-11-20', dangDo: false, appDo: true });
  });
  it('chuỗi tháng liền nhau, qua năm', () => {
    assert.deepEqual([...chuoiThang(['2027-01', '2026-11', '2026-12', '2026-09'])], [
      ['2026-09', [0, 1]], ['2026-11', [1, 3]], ['2026-12', [1, 3]], ['2027-01', [1, 3]]]);
    assert.deepEqual(khoangThang('2026-12'), ['2026-12-01', '2027-01-01']);
    assert.equal(laThang('2026-13'), false);
  });
});

describe('MB51: ma trận', () => {
  const moc = (t: string) => ({ thang: t, den: `${t}-28`, dangDo: false, appDo: false });
  const rows = [
    { thang: '2026-02', lenh: '1', sap: 3, so_ct: 1, dvt_sap: ['SET'] }, { thang: '2026-01', lenh: '1', app: 3, tt: 9, so_dong: 1, dvt_app: ['SET'] },
    { thang: '2026-01', lenh: '2', sap: 1, huy: -1, app: 1, tt: 4, so_dong: 1, so_ct: 3 }, { thang: '2026-01', lenh: '', tt: 2, so_dong: 2, app: 5 },
  ];
  it('luỹ kế qua tháng, đếm và tiền khớp tổng', () => {
    const m = dungMaTran([moc('2026-02'), moc('2026-01')], rows);
    assert.deepEqual(m.cacThang.map(t => t.thang), ['2026-01', '2026-02']);
    assert.equal(m.theoThang.get('2026-01')!.get('1')!.ketQua, 'lechThang');
    assert.equal(m.theoThang.get('2026-02')!.get('1')!.ketQua, 'lechThang');
    const t = m.cacThang[0];
    assert.deepEqual([t.tt, t.ttKhop, t.ttKiem, t.dem.khongLenh], [15, 13, 2, 2]);
    const app = [{ khoa: '1', hex: ['26'], xuong: ['2B', '2A'], sl: 3, tt: 9 }, { khoa: 'd:7', tt: 1.5 }, { khoa: 'd:8', tt: 0.5 }];
    const ds = dungDongThang(m.theoThang.get('2026-01')!, app, [{ lenh: '2', ten_sap: 'TỦ', id_sap_sap: ['31'], ct: ['CT1'] }]);
    for (const k of KET_QUA) assert.equal(ds.filter(d => d.ketQua === k).length, t.dem[k], k);
    assert.equal(ds.reduce((s, d) => s + d.tt, 0), t.tt);
    const d = ds.find(x => x.khoa === '2')!;
    assert.deepEqual([d.ten, d.idSap, d.ct, d.sap101, d.sap102, d.sap], ['TỦ', ['31'], ['CT1'], 2, -1, 1]);
  });
  it('giá trị SAP: cắt cùng ngày "đến", lệnh chỉ SAP có xưởng, tháng còn dòng trống thì null', () => {
    const gt = [
      { thang: '2026-01', lenh: '1', sap: 3, app: 3, tt: 9, tt_sau: 2, gt: 10, gt_sau: 1, gt_huy: -2, gt_trong: false, so_dong: 1 },
      { thang: '2026-01', lenh: '5', sap: 1, gt: 4, so_ct: 1, gt_trong: false }, { thang: '2026-01', lenh: '6', sap: 1, gt: 5, so_ct: 1 },
      { thang: '2026-01', lenh: '', tt: 3, tt_sau: 1, so_dong: 2 },
    ];
    const m = dungMaTran([moc('2026-01')], gt, true), t = m.cacThang[0];
    assert.deepEqual([t.tt, t.ttSau, t.gt, t.gtSau, t.gtHuy], [12, 3, 19, 1, -2]);
    const sap = [{ lenh: '5', xuong_id: '2A', plant: ['2003'] }, { lenh: '6', plant: ['2004'] }];
    const app = [{ khoa: '1', tt: 9 }, { khoa: 'd:1', tt: 2, ngay: '2026-01-28' }, { khoa: 'd:2', tt: 1, ngay: '2026-01-29' }];
    const ds = dungDongThang(m.theoThang.get('2026-01')!, app, sap, x => x, true, '2026-01-28');
    assert.equal(ds.reduce((s, d) => s + d.ttSap!, 0), 18);
    assert.equal(ds.reduce((s, d) => s + d.tt - d.ttSau, 0), 9);
    assert.deepEqual(ds.filter(d => d.tt === 0).map(d => d.xuong), [['2A'], ['Plant 2004']]);
    assert.equal(dungMaTran([moc('2026-01')], [...gt, { thang: '2026-01', lenh: '7', sap: 1, gt_trong: true }], true).cacThang[0].gt, null);
    assert.equal(dungMaTran([moc('2026-01')], rows).cacThang[0].gt, null);
  });
  it('tiền từng ngày: gộp cùng ngày, app âm, dòng không lệnh, lệnh chỉ SAP, 102; chưa có tiền SAP thì chỉ App', () => {
    const app = [{ khoa: '1', nd: [3, 1, 3], nt: [2, -1, 0.5] }, { khoa: 'd:9', nd: [5], nt: [4] }, { khoa: '7', nd: [2], nt: [0] }];
    const sap = [{ lenh: '1', nd: [3], nh: [false], nt: [2.5] }, { lenh: '8', nd: [4, 4], nh: [false, true], nt: [10, -3] }];
    assert.deepEqual(dungNgay(app, sap, true), { 1: [[1, -1], [3, 2.5, 2.5]], 'd:9': [[5, 4]], 7: [[2]], 8: [[4, 0, 7, -3]] });
    assert.deepEqual(dungNgay(app, sap)['8'], [[4]]);
  });
  it('1 tháng, hoặc 2 tháng không liền nhau: không có khác tháng', () => {
    assert.equal(dungMaTran([moc('2026-01')], rows).cacThang[0].dem.lechThang, 0);
    const xa = rows.map(r => (r.thang === '2026-02' ? { ...r, thang: '2026-03' } : r));
    assert.deepEqual(dungMaTran([moc('2026-01'), moc('2026-03')], xa).cacThang.map(t => [t.dem.appNhieu, t.dem.chiSap]), [[1, 0], [0, 1]]);
  });
  it('câu SQL ghép được tham số (1 lượt đi về)', () => {
    for (const coGia of [false, true]) assert.ok(gopThamSo(sqlMaTran(coGia), [['2026-01'], ['2026-01-31'], '2026-01-01', '2027-01-01']));
    assert.ok(gopThamSo(SQL_APP_THANG, ['2026-01-01', '2027-01-01']));
    for (const coGia of [false, true]) assert.ok(gopThamSo(sqlSapThang(coGia), ['2026-01', '2026-01-01', '2027-01-01']));
    for (const s of [SQL_LENH_APP, SQL_LENH_SAP]) assert.ok(gopThamSo(s, ['1000000001']));
  });
});
