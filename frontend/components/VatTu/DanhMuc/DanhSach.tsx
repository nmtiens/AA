import React, { useState } from 'react';
import type { BangAnh } from '../../../services/vtDanhMucApi';
import { ngayNam, so } from '../../../utils/vatTuFormat';
import { AnhNoiBoImg } from '../../BanVatTu/AnhNoiBo';
import { BangTran, CuaSo, LOP_RONG, THE, meo, type CotVt } from '../chung';
import { dongTrung, xuatDanhSach, type MoDanhSach } from './excel';
import { NutXuat } from './NutXuat';
import { anhDaiDien, gia, nhomDay, tenNhomDm, trieu, type KhoDm, type KhongMa, type MaDm } from './xuLy';

const CHUA_CHAC = 'Ảnh ghép tự động, chưa chắc đúng mã';
/** Ảnh đại diện 1 mã; chưa có ảnh: ô gạch; viền cam = chưa chắc đúng mã */
export const AnhMa: React.FC<{ anh: BangAnh[string] | undefined; ten: string; lop: string }> = ({ anh, ten, lop }) => {
  const trong = <span className={`${lop} flex items-center justify-center border border-dashed border-slate-300 bg-slate-100 text-center text-[0.625rem] leading-tight text-slate-400`}>chưa có ảnh</span>;
  if (!anh) return trong;
  return (
    <span className={`block ${lop} overflow-hidden ${anh[1] ? '' : 'outline-dashed outline-2 outline-[#E8833A]'}`} {...meo(anh[1] ? null : CHUA_CHAC)}>
      <AnhNoiBoImg anh={anhDaiDien(anh)} alt={ten} className="h-full w-full" duPhong={trong} />
    </span>
  );
};

/** Cột của các danh sách mã trong cửa sổ */
const cotMa = (kho: KhoDm): CotVt<MaDm>[] => [
  { ten: 'Mã', f: x => x.ma }, { ten: 'Tên', f: x => x.ten }, { ten: 'Nhóm', f: x => nhomDay(kho.du, x.nhom) }, { ten: 'ĐVT', f: x => x.dvt },
  { ten: 'Số lần mua', so: true, f: x => so(x.po) },
  ...(kho.du.coGia ? [
    { ten: 'Tổng tiền (triệu)', so: true, f: (x: MaDm) => trieu(x.tien) }, { ten: 'Giá gần nhất (đ)', so: true, f: (x: MaDm) => gia(x.gN) },
    { ten: 'NCC gần nhất', f: (x: MaDm) => x.ncc },
  ] : []),
  { ten: 'Mua gần nhất', so: true, f: x => ngayNam(x.d1) },
];

export const CuaSoDanhSach: React.FC<{ kho: KhoDm; mo: MoDanhSach; onDong: () => void; onMa: (x: MaDm) => void }> = ({ kho, mo, onDong, onMa }) => {
  const coGia = kho.du.coGia;
  const nut = <div className="mt-2"><NutXuat onXuat={() => xuatDanhSach(kho, mo)} khoa={!mo.ds.length} /></div>;
  if (mo.loai === 'ma') {
    return (
      <CuaSo lon tieuDe={mo.td} phu={<>{so(mo.ds.length)} mã, bấm dòng mở hồ sơ{nut}</>} onDong={onDong}>
        <BangTran cao="max-h-full" cot={cotMa(kho)} dong={mo.ds} khoa={x => x.ma} bam={onMa} />
      </CuaSo>
    );
  }
  if (mo.loai === 'trung') {
    const dong = dongTrung(mo.ds);
    return (
      <CuaSo lon tieuDe={`${so(mo.ds.length)} tên đang có nhiều mã`} onDong={onDong}
        phu={<>Tên giống hệt sau khi bỏ dấu, hoa thường, gạch nối. Cùng tên nhưng khác ĐVT hoặc nhóm vẫn liệt kê.{nut}</>}>
        <BangTran cao="max-h-full" dong={dong} khoa={d => d.x.ma} bam={d => onMa(d.x)}
          cot={[{ ten: 'Bộ', f: (d, i) => (dong[i - 1]?.bo === d.bo ? '' : <b>{so(d.bo)}</b>) }, ...cotMa(kho).map(c => ({ ...c, f: (d: { x: MaDm }, i: number) => c.f(d.x, i) }))]} />
      </CuaSo>
    );
  }
  if (mo.loai === 'khongMa') {
    return (
      <CuaSo lon tieuDe={`${so(mo.ds.length)} tên đã mua nhưng chưa có mã SAP`} onDong={onDong}
        phu={<>{so(mo.ds.reduce((t, x) => t + x.dong, 0))} dòng mua, gom theo tên + ĐVT + nhóm{nut}</>}>
        <BangTran cao="max-h-full" dong={mo.ds} khoa={(_, i) => i} cot={[
          { ten: 'Nhóm', f: x => nhomDay(kho.du, x.nhom) }, { ten: 'Tên', f: x => x.ten }, { ten: 'ĐVT', f: x => x.dvt }, { ten: 'Số lần mua', so: true, f: x => so(x.po) },
          { ten: 'Dòng mua', so: true, f: x => so(x.dong) },
          ...(coGia ? [{ ten: 'Tổng tiền (triệu)', so: true, f: (x: KhongMa) => trieu(x.tien) }] : []), { ten: 'Mua gần nhất', so: true, f: x => ngayNam(x.cuoi) },
        ]} />
      </CuaSo>
    );
  }
  return (
    <CuaSo lon tieuDe={`${so(mo.ds.length)} mã mới yêu cầu, chưa có PO`} phu={<>Mã chỉ có PR đang mở, chưa từng có PO trong dữ liệu{nut}</>} onDong={onDong}>
      <BangTran cao="max-h-full" dong={mo.ds} khoa={x => x.ma} cot={[
        { ten: 'Mã', f: x => x.ma }, { ten: 'Tên', f: x => x.ten }, { ten: 'Nhóm', f: x => nhomDay(kho.du, x.nhom) },
        { ten: 'Dòng PR', so: true, f: x => so(x.dong) }, { ten: 'PR gần nhất', so: true, f: x => ngayNam(x.gan) },
      ]} />
    </CuaSo>
  );
};

export const NUT_THEM = 'mt-2 rounded-lg border border-slate-300 bg-white px-4 py-1.5 text-sm font-semibold hover:bg-slate-50 [@media(pointer:coarse)]:min-h-[40px]';
/** Số ô vẽ mỗi đợt của lưới ảnh */
const DOT_LUOI = 120;
export const LuoiAnh: React.FC<{ kho: KhoDm; ds: MaDm[]; anh: BangAnh; onMa: (x: MaDm) => void; dau: React.ReactNode }> = ({ kho, ds, anh, onMa, dau }) => {
  const [n, datN] = useState(DOT_LUOI);
  const co = ds.filter(x => anh[x.ma]), hien = co.slice(0, n);
  return (
    <section className={`${LOP_RONG.c12} ${THE}`}>
      <h2 className="text-lg font-bold leading-[1.3]">{so(co.length)} / {so(ds.length)} mã có ảnh</h2>
      <div className="mb-3 mt-0.5 text-xs text-slate-500">
        Ảnh mẫu từ sheet 03 · hiện {so(hien.length)} mã đầu, xếp theo {kho.du.coGia ? 'tổng tiền mua' : 'số lần mua'} · viền cam = ghép tự động, chưa chắc đúng mã
      </div>
      <div className="mb-2">{dau}</div>
      {!co.length && <p className="text-sm text-slate-500">Không có mã nào có ảnh theo bộ lọc.</p>}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(170px,1fr))]">
        {hien.map(x => (
          <button key={x.ma} type="button" onClick={() => onMa(x)} className="flex min-w-0 flex-col justify-start rounded-[10px] border border-slate-200 bg-white p-2 text-left text-[0.8125rem] hover:border-slate-400">
            <AnhMa anh={anh[x.ma]} ten="" lop="mb-1.5 h-[130px] w-full shrink-0 rounded-[7px]" />
            <b className="block break-words leading-[1.3]">{x.ten}</b>
            <small className="block text-xs text-slate-500">{x.ma} · {tenNhomDm(kho.du, x.nhom)}</small>
            {kho.du.coGia && <small className="block text-xs text-slate-500">Giá gần nhất {gia(x.gN)} đ/{x.dvt}</small>}
          </button>
        ))}
      </div>
      {co.length > n && (
        <div className="mt-1 text-center">
          <button type="button" onClick={() => datN(v => v + DOT_LUOI)} className={NUT_THEM}>
            Xem thêm ({so(co.length - n)} mã)
          </button>
        </div>
      )}
    </section>
  );
};
