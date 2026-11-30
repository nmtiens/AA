# -*- coding: utf-8 -*-
"""Nạp bảng tra nhóm sản phẩm của tồn kho (sheet "PHÂN LOẠI NHÓM SẢN PHẨM" trong TON_KHO.xlsx) vào ton_kho_phan_loai
(backend/sql/2026-11-28_ton_kho_phan_loai.sql).

  python scripts/nap_ton_kho_phan_loai.py           CHẠY KHÔ: đọc file + in thống kê
  python scripts/nap_ton_kho_phan_loai.py --ghi     xoá hết rồi ghi lại (1 giao dịch) + bump table_versions('stock')
  thêm --file "<file>"                              file khác file mặc định
  thêm --cho-phep-giam                              ghi dù số khoá giảm > 30% so với DB

Mỗi khoá (HEX / mã SAP) giữ dòng ĐẦU TIÊN của bảng như Table.Distinct của file; khoá rỗng / HEX 0 bỏ (cùng quy tắc
tong_hop_ton_kho.py sau khi sửa 28/11/2026). DATABASE_URL lấy như nap_ban_vat_tu.py.
"""
import argparse, os, sys

sys.stdout.reconfigure(encoding='utf-8')
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import nap_ban_vat_tu as nb  # noqa: E402

FILE_MAC_DINH = r"G:\Shared drives\PPD-Production Planning Department\000_MASTER_DATA\07_TON_KHO\TON_KHO.xlsx"
SHEET = "PHÂN LOẠI NHÓM SẢN PHẨM"
PL = "PHÂN LOẠI NHÓM SẢN PHẨM"
GIAM_TOI_DA = 0.3


def chuoi(v):
    if v is None:
        return None
    if isinstance(v, float) and v.is_integer():
        v = int(v)
    s = str(v).strip()
    return s or None


def doc(duong_dan):
    from python_calamine import CalamineWorkbook
    rows = CalamineWorkbook.from_path(duong_dan).get_sheet_by_name(SHEET).to_python()
    tieu_de = [str(x).strip() for x in rows[0]]
    vt = {c: tieu_de.index(c) for c in ('HEX', 'MÃ ID SAP', PL)}
    kq = {}
    for r in rows[1:]:
        pl = chuoi(r[vt[PL]]) if vt[PL] < len(r) else None
        if not pl:
            continue
        hx = chuoi(r[vt['HEX']]) if vt['HEX'] < len(r) else None
        if hx and hx not in ('0',) and hx.isdigit():
            kq.setdefault(('hex', hx), pl)
        sap = chuoi(r[vt['MÃ ID SAP']]) if vt['MÃ ID SAP'] < len(r) else None
        if sap:
            kq.setdefault(('sap', sap), pl)
    return kq


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--file', default=FILE_MAC_DINH)
    ap.add_argument('--ghi', action='store_true')
    ap.add_argument('--cho-phep-giam', action='store_true')
    a = ap.parse_args()
    kq = doc(a.file)
    so_hex = sum(1 for k in kq if k[0] == 'hex')
    print(f'Đọc {a.file}: {len(kq)} khoá ({so_hex} HEX, {len(kq) - so_hex} mã SAP)')
    if not a.ghi:
        print('Chạy khô (thêm --ghi để ghi DB).')
        return 0
    if not kq:
        print('Không có khoá nào, không ghi.')
        return 1
    cn = nb.ket_noi()
    try:
        with cn.cursor() as c:
            c.execute('SELECT count(*) FROM ton_kho_phan_loai')
            cu = c.fetchone()[0]
            if cu and len(kq) < cu * (1 - GIAM_TOI_DA) and not a.cho_phep_giam:
                print(f'Số khoá giảm từ {cu} xuống {len(kq)} (> {int(GIAM_TOI_DA * 100)}%), không ghi. Thêm --cho-phep-giam nếu đúng.')
                return 1
            from psycopg2.extras import execute_values
            c.execute('DELETE FROM ton_kho_phan_loai')
            execute_values(c, 'INSERT INTO ton_kho_phan_loai (loai, khoa, phan_loai) VALUES %s',
                           [(l, k, pl) for (l, k), pl in kq.items()], page_size=2000)
            c.execute("UPDATE table_versions SET last_updated = now() WHERE table_name = 'stock'")
        cn.commit()
        print(f'Đã ghi {len(kq)} khoá (trước {cu}).')
    finally:
        cn.close()
    return 0


if __name__ == '__main__':
    sys.exit(main())
