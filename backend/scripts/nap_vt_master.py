# -*- coding: utf-8 -*-
"""Nạp MASTER DATA VẬT TƯ.xlsx (ZMM60 đủ, ~29 nghìn mã) vào bảng vt_master (backend/sql/2026-11-27_vt_master.sql).

  python scripts/nap_vt_master.py              CHẠY KHÔ: đọc file + in thống kê
  python scripts/nap_vt_master.py --ghi        xoá hết vt_master rồi ghi lại (1 giao dịch) + bump table_versions('vt_master')
  thêm --master "<file>"                       file khác file mặc định
  thêm --cho-phep-giam                         ghi dù số mã giảm > 30% so với DB

Dùng lại doc_master / ket_noi của nap_ban_vat_tu.py (cùng thư mục). DATABASE_URL lấy như tool đó.
"""
import argparse, datetime, os, sys

sys.stdout.reconfigure(encoding='utf-8')
sys.dont_write_bytecode = True
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import nap_ban_vat_tu as nb  # noqa: E402

COT = ['ma_vat_tu', 'ten', 'dvt', 'nhom_sap', 'ten_nhom_sap', 'loai_vat_tu', 'gia_binh_quan', 'price_unit', 'mau', 'xuat_xu',
       'ngay_file']
GIAM_TOI_DA = 0.3


def nhom3(v):
    """'115' / '115 - Phụ kiện' / 115.0 => '115'"""
    if v is None:
        return None
    s = str(v).strip().split(' - ', 1)[0].strip()
    if s.endswith('.0'):
        s = s[:-2]
    return s or None


def ten_nhom(ma, ten):
    if not ten:
        return None
    t = str(ten).strip()
    return t[len(ma) + 3:].strip() if ma and t.startswith(f'{ma} - ') else t


def doc(duong_dan):
    ms = nb.doc_master(duong_dan)
    ngay = datetime.datetime.fromtimestamp(os.path.getmtime(duong_dan), datetime.timezone.utc)
    ds = []
    for m, d in ms.items():
        n = nhom3(d['nhom_sap'])
        ds.append(dict(ma_vat_tu=str(m), ten=d['ten_master'], dvt=d['dvt'], nhom_sap=n, ten_nhom_sap=ten_nhom(n, d['ten_nhom_sap']),
                       loai_vat_tu=d['loai_vat_tu'], gia_binh_quan=d['gia_binh_quan'], price_unit=d['price_unit'], mau=d['mau'],
                       xuat_xu=d['xuat_xu'], ngay_file=ngay))
    return ds


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--master', default=nb.FILE_MASTER)
    ap.add_argument('--ghi', action='store_true')
    ap.add_argument('--cho-phep-giam', action='store_true')
    a = ap.parse_args()
    ds = doc(a.master)
    dai = {}
    for d in ds:
        dai[len(d['ma_vat_tu'])] = dai.get(len(d['ma_vat_tu']), 0) + 1
    khong_nhom = sum(1 for d in ds if not d['nhom_sap'])
    print(f'Đọc {a.master}: {len(ds):,} mã · độ dài mã {dict(sorted(dai.items()))} · không có nhóm {khong_nhom:,}')
    la = [d['ma_vat_tu'] for d in ds if len(d['ma_vat_tu']) != 12][:20]
    if la:
        print(f'  mã dài khác 12 (20 mã đầu, người dùng kiểm): {", ".join(la)}')
    if not ds:
        raise SystemExit('File đọc ra 0 mã — KHÔNG ghi')
    if not a.ghi:
        print('CHẠY KHÔ — thêm --ghi để ghi DB')
        return
    from psycopg2.extras import execute_values
    cn = nb.ket_noi()
    try:
        with cn.cursor() as c:
            c.execute("SELECT to_regclass('vt_master')")
            if c.fetchone()[0] is None:
                raise SystemExit('Chưa có bảng vt_master — chạy backend/sql/2026-11-27_vt_master.sql trước')
            c.execute('SELECT count(*) FROM vt_master')
            cu = c.fetchone()[0]
        cn.commit()
        if cu and len(ds) < cu * (1 - GIAM_TOI_DA) and not a.cho_phep_giam:
            raise SystemExit(f'File có {len(ds):,} mã, DB đang có {cu:,} (giảm > {int(GIAM_TOI_DA * 100)}%) — KHÔNG ghi; '
                             'đúng là giảm thật thì chạy lại với --cho-phep-giam')
        with cn:
            with cn.cursor() as c:
                c.execute('DELETE FROM vt_master')
                execute_values(c, f'INSERT INTO vt_master ({", ".join(COT)}) VALUES %s',
                               [tuple(d[k] for k in COT) for d in ds], page_size=2000)
                c.execute("UPDATE table_versions SET last_updated = now() WHERE table_name = 'vt_master'")
                if c.rowcount == 0:
                    c.execute("INSERT INTO table_versions (table_name, last_updated) VALUES ('vt_master', now())")
        print(f'ĐÃ GHI DB: vt_master {len(ds):,} mã (trước {cu:,}) · bump table_versions vt_master')
    finally:
        cn.close()


if __name__ == '__main__':
    main()
