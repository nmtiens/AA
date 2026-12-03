import { useCallback, useMemo } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../../context/AuthContext';
import { DS_VIEW, QUYEN_GIA, VIEW_VT, type SoView } from './khai';
import { docLoc, duongView, ghiLoc, locKhiDi, type DatLoc, type LocVatTu } from './locVatTu';

export interface BoLocVatTu {
  /** View đang đứng (theo đường dẫn) */
  v: SoView;
  loc: LocVatTu;
  /** Sang view khác: giữ nhom, ghi tu (như VT.di của bản mẫu); giuNhom = false thì không giữ nhom */
  di: (v: SoView, o?: DatLoc, giuNhom?: boolean) => void;
  /** Đổi khoá lọc của view đang đứng, giữ khoá khác; null = bỏ (như VT.dat) */
  dat: (o: DatLoc) => void;
  boLoc: () => void;
  /** Người dùng có quyền xem view không (nút sang view không có quyền thì nên ẩn) */
  coView: (v: SoView) => boolean;
  coGia: boolean;
}

export const useLocVatTu = (): BoLocVatTu => {
  const { pathname } = useLocation();
  const [q, datQ] = useSearchParams();
  const chuyen = useNavigate();
  const { hasPermission } = useAuth();
  const v = DS_VIEW.find(x => VIEW_VT[x].duong === pathname) ?? 1;
  const loc = useMemo(() => docLoc(q), [q]);
  const di = useCallback((den: SoView, o: DatLoc = {}, giu = true) => {
    chuyen(duongView(den, locKhiDi(loc, v, den, o, giu)));
  }, [chuyen, loc, v]);
  const dat = useCallback((o: DatLoc) => datQ(ghiLoc({ ...loc, ...o })), [datQ, loc]);
  const boLoc = useCallback(() => datQ(new URLSearchParams()), [datQ]);
  return { v, loc, di, dat, boLoc, coView: x => hasPermission(VIEW_VT[x].quyen), coGia: hasPermission(QUYEN_GIA) };
};
