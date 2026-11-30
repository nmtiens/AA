"""Đọc nội dung bản vẽ PDF (thư mục 04_BẢN VẼ PM TRIỂN KHAI) -> bảng ban_ve_muc_luc: trang nào ghi HEX / mã món nào.

Dùng cho Hồ sơ công trình > Concept > bấm "Đã triển khai" > xem file bản vẽ của từng hạng mục.
Danh sách file lấy từ bảng cong_trinh_tai_lieu (quet_tai_lieu_ct.py chạy trước). Chỉ đọc file MỚI hoặc ĐÃ SỬA; không sửa file nào.
PDF scan (không có chữ) đọc được 0 chữ nên không có mục lục - vẫn đánh dấu đã đọc.

Chạy:  python -X utf8 muc_luc_ban_ve.py --ct CT26-041          (chạy thử 1 công trình, không ghi DB)
       python -X utf8 muc_luc_ban_ve.py --ct CT26-041 --ghi    (ghi DB)
       python -X utf8 muc_luc_ban_ve.py --ghi                  (mọi công trình, tối đa --phut phút, lần sau làm tiếp)
"""
import argparse
import os
import re
import sys
import time
import unicodedata

from quet_tai_lieu_ct import doc_env, file_sql

GOC = r"G:\Shared drives\PPD-Production Planning Department\005_PROJECT"
# HEX 9 số (2 số đầu = năm) đứng riêng, hoặc 9 số cuối của mã nhà máy 13 số
RE_HEX = re.compile(r"(?<!\d)(?:1\d{3})?(2[4-9](?:0[1-9]|1[0-2])\d{5})(?!\d)")
# Mã món: CH01, CH-01B, TA31.1, SF03.C, ID01.5A, CR01, D01A (1 chữ cái thì phải có chữ đuôi)
RE_MA = re.compile(r"(?<![A-Z0-9])(?:[A-Z]{2,4}[- ]?\d{2,3}(?:\.\d{1,2}[A-Z]?|\.?[A-Z])?|[A-Z][- ]?\d{2}[A-Z])(?![A-Z0-9])")
BO_MA = re.compile(r"^(?:CT|PO|TK|REV|PTE|BV|IPO|NO|TEL|QT|QD|MM|CM|KG|RAL|SUS|ISO|NCS|EM|DM|AA)\d|^[XRA]\d")


def khong_dau(s):
    return unicodedata.normalize('NFD', s.replace('Đ', 'D').replace('đ', 'd')).encode('ascii', 'ignore').decode().upper()


def chuan_ma(m):
    """'CH-01 B' -> CH01B; 'SF03.C' -> SF03C; 'TA31.1' giữ dấu chấm (cùng cách với core/ghepBanVe.ts)"""
    return re.sub(r'\.(?=[A-Z])', '', re.sub(r'[\s-]', '', m))


def doc_pdf(duong):
    import fitz
    kq = []
    with fitz.open(duong) as d:
        for i, p in enumerate(d):
            if i >= 400:
                break
            t = khong_dau(p.get_text())
            hx = sorted(set(RE_HEX.findall(t)))
            ma = sorted({m for m in (chuan_ma(x) for x in RE_MA.findall(t)) if not BO_MA.match(m)})[:60]
            if hx or ma:
                kq.append((i + 1, hx, ma))
    return kq


def ket_noi():
    import psycopg2
    url = doc_env()
    return psycopg2.connect(url if 'sslmode=' in url else url + ('&' if '?' in url else '?') + 'sslmode=require', connect_timeout=30)


def ghi(url_dong, sql_bang=None):
    from psycopg2.extras import execute_values
    cn = ket_noi()
    try:
        with cn:
            with cn.cursor() as c:
                c.execute("SET LOCAL statement_timeout = 60000")
                c.execute("SET LOCAL idle_in_transaction_session_timeout = 60000")
                if sql_bang:
                    c.execute(sql_bang)
                for did, ct, sua, trang in url_dong:
                    c.execute('DELETE FROM ban_ve_muc_luc WHERE drive_id = %s AND ma_ct = %s', (did, ct))
                    execute_values(c, 'INSERT INTO ban_ve_muc_luc (drive_id, ma_ct, sua_luc, trang, hex, ma_mon) VALUES %s',
                                   [(did, ct, sua, 0, [], [])] + [(did, ct, sua, t, h, m) for t, h, m in trang])
    finally:
        cn.close()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--ct', help='chỉ 1 mã công trình')
    ap.add_argument('--ghi', action='store_true')
    ap.add_argument('--phut', type=int, default=25, help='dừng sau chừng này phút, lần sau làm tiếp')
    a = ap.parse_args()
    try:
        import fitz  # noqa: F401
    except ImportError:
        raise SystemExit('Thiếu thư viện đọc PDF. Cài: python -m pip install pymupdf')
    cn = ket_noi()
    try:
        cn.set_session(readonly=True)
        with cn.cursor() as c:
            c.execute("SET statement_timeout = 60000")
            c.execute("SELECT to_regclass('public.ban_ve_muc_luc') IS NOT NULL")
            co_bang = c.fetchone()[0]
            c.execute("""SELECT t.drive_id, t.ma_ct, t.sua_luc, t.nam, t.thu_muc_ct, t.duong_dan FROM cong_trinh_tai_lieu t
                          WHERE NOT t.la_thu_muc AND t.drive_id IS NOT NULL AND t.ten ~* '\\.pdf$' AND t.duong_dan ~* '04_BẢN VẼ PM'
                            AND (%s::text IS NULL OR t.ma_ct = %s) ORDER BY t.sua_luc DESC NULLS LAST""", (a.ct, a.ct))
            ds = c.fetchall()
            da = {}
            if co_bang:
                c.execute('SELECT drive_id, ma_ct, sua_luc FROM ban_ve_muc_luc WHERE trang = 0')
                da = {(x[0], x[1]): x[2] for x in c.fetchall()}
        cn.rollback()
    finally:
        cn.close()
    can = [x for x in ds if da.get((x[0], x[1]), 'chua') != x[2]]
    print(f'{len(ds)} PDF bản vẽ, cần đọc {len(can)}')
    if a.ghi and not co_bang:
        ghi([], open(file_sql('2026-11-25_ban_ve_muc_luc.sql'), encoding='utf-8').read())
        print('Đã tạo bảng ban_ve_muc_luc')
    het = time.time() + a.phut * 60
    cho, so, loi, hx_ct = [], 0, 0, {}
    for did, ct, sua, nam, tm, dd in can:
        if time.time() > het:
            print('Hết giờ, lần sau làm tiếp')
            break
        p = os.path.join(GOC, nam or '', tm, *dd.split('/'))
        if not os.path.exists(p):
            loi += 1
            continue
        try:
            trang = doc_pdf('\\\\?\\' + p if len(p) > 250 else p)
        except Exception as e:  # noqa: BLE001 — 1 file hỏng / đang tải không chặn cả lượt
            loi += 1
            print(f'  Bỏ qua {dd.split("/")[-1]}: {str(e)[:80]}')
            continue
        so += 1
        for _, h, _m in trang:
            hx_ct.setdefault(ct, set()).update(h)
        cho.append((did, ct, sua, trang))
        if a.ghi and len(cho) >= 25:
            ghi(cho)
            cho = []
            print(f'  đã ghi {so}')
    if a.ghi and cho:
        ghi(cho)
    print(f'Đọc {so} file, bỏ qua {loi}; ' + ', '.join(f'{k}: {len(v)} HEX' for k, v in sorted(hx_ct.items())))
    if not a.ghi:
        print('CHẠY THỬ, chưa ghi DB (thêm --ghi)')


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main()
