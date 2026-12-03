# Nền chung 5 view Vật tư (23/11/2026)

Nhập mọi thứ từ `./chung` (index.ts). Định dạng số: `frontend/utils/vatTuFormat.ts` (tiền vào là TRIỆU; dấu số en-US như cả app).

## Phân vai tệp (mỗi agent chỉ sửa tệp của mình)

| View | Trang | Route backend | API | Quyền xem |
|---|---|---|---|---|
| 1 Danh mục | `VatTu/DanhMucVatTu.tsx` `/ban-vat-tu` | `routes/vtDanhMuc.ts` | `/api/vat-tu/danh-muc/*` | `ban_vat_tu` |
| 2 Đặt – Mua | `VatTu/DatMua.tsx` `/vat-tu/dat-mua` | `routes/vtDatMua.ts` | `/api/vat-tu/v2/*` | `materials` |
| 3 Tiêu hao | `VatTu/TieuHao.tsx` `/vat-tu/tieu-hao` | `routes/vtTieuHao.ts` | `/api/vat-tu/v3/*` | `vt_tieu_hao` |
| 4 Tồn kho | `VatTu/TonKho.tsx` `/charts/ton-kho-vat-tu` | `routes/vtTonKho.ts` | `/api/vat-tu/v4/*` | `chart_stock_vt` |
| 5 Dữ liệu PR/PO | `VatTu/DuLieuPrPo.tsx` `/materials` | `routes/vtDuLieu.ts` | `/api/vat-tu/du-lieu/*` | `materials` |

Phần riêng của view (hàm thuần, kiểu, cửa sổ) đặt ở `VatTu/DanhMuc/`, `v2/`, `v3/`, `TonKho/`, `DuLieu/`.
Khối "Loại gia công" (02/12/2026, nhóm 806 chia theo tên vật tư) dùng chung cho view 2 / 3 / 4: `VatTu/giaCong/` (xuLy.ts + test,
KhoiMuaGc.tsx, KhoiKhoGc.tsx), API `/api/vat-tu/gc/mua` + `/api/vat-tu/gc/kho?phan=ton|th` (mỗi trang 1 phần; `routes/vtGiaCong.ts`, `services/vtGiaCongApi.ts`); chỉ hiện khi lọc nhóm có 806.
PR có thêm luật theo NCC (Khung gỗ của xưởng chỉ làm kim loại => Khung sắt / inox, tiện ở xưởng đó => Kim loại; trường `kimLoai` của
luật + `NCC_KIM_LOAI` trong `server/loaiGiaCong.ts`).
Quy đổi đơn vị TẠM của vat_tu (`backend/src/server/heSoGiaVatTu.ts`, mọi view + /api/material cùng số): bê tông 117 / 499 chia ĐƠN GIÁ
1.000; sấy gỗ 806 ghi SL theo dm³ (ĐVT M3, SL ≥ 100, tên có SẤY) chia mọi cột SL + thành tiền 1.000, giữ đơn giá — trang chỉ ghi chú
"đã quy đổi"; view 5 có 2 cờ: `betong117` (bê tông, lộ mức giá => chỉ người có quyền giá) và `sayDm3` (bit 32768, sấy dm³, SL đã chia => ai cũng thấy). Tệp
trong `chung/`, `vatTuChung.ts`, `routes/vatTu.ts`: chỉ THÊM, báo lại khi thêm (view khác đang dùng). Component cũ (DatMua, TieuHao,
BanVatTu, TonKhoVatTu) chưa xoá; API cũ (`/api/vat-tu/dat-mua/*`, `/tieu-hao/*`, `/api/ton-kho-vt/*`, `/api/ban-vat-tu/*`) giữ nguyên.

## Bộ lọc trên URL — `useLocVatTu()`

`{ v, loc, di, dat, boLoc, coView, coGia }`. `di(view, khoá, giuNhom = true)` = `VT.di`; `dat(khoá)` = `VT.dat` (null = bỏ khoá). Ẩn nút
sang view không có quyền bằng `coView(n)`.

| Khoá | Nghĩa | View nhận |
|---|---|---|
| `nhom` | mã nhóm SAP, nhiều cách dấu phẩy, `-` = chưa gắn | 1–5 |
| `ma` | mã SAP (view 5: nhiều mã) | 1 (mở hồ sơ), 2, 3, 5 |
| `tab` | 3: `nhom`/`ct`/`ma` (mục 2 bỏ tab từ 27/11) | 3 |
| `tt` | trạng thái, nhiều: `chuaMua choNhuCau dungHen tre nhuCau dongThieu` (5 thêm `ccld khac veDu dongKhongPo dangVe`) | 2, 5 |
| `loi` | khoá lỗi dữ liệu (`thieuMa`, `nhanVuot`, …) | 5 |
| `bac` | B1–B6, nhiều | 4 |
| `ct` | mã công trình, nhiều (view 4 chỉ lọc khối CT + bảng mã tồn) | 4, 5 |
| `ky` | `tuan`/`thang`/`nam` | 4 |
| `dvt` | ĐVT (chuỗi trống là giá trị thật) | 5 |
| `loai` | `vt`/`ccdc`/`gc`/`tat` | 1 |
| `hs` | bộ lọc hồ sơ (`moi`, `motlan`, `thieu`, …) | 1 |
| `q` | ô tìm | 1, 5 |
| `xem` | 1: `luoi` = lưới ảnh · 5: `huy` = hiện dòng HỦY (khoá cũ `806,4xx,800,401` bị bỏ qua) | 1, 5 |
| `tu` | số view vừa rời (khung tự vẽ chip quay lại) | 1–5 |

Khoá view không nhận thì để khung tự vẽ chip bỏ lọc (không đưa vào `an`), trừ khi view báo rõ là không nhận.

## Thành phần

- `KhungVatTu {view, cau, tuoi?, locRieng?, an?, tenLoc?, ghiChu?, dangTai?, taiNgam?, loi?, onThuLai?, children}` — con là các khối trên lưới 12 cột. `ghiChu` = chữ cuối thanh lọc (không truyền = không có; khung không còn tự in dòng "Đang ẩn…").
- `TheSo {nhan, so, phu?, chuThich?, xh?, mau?, mauXh?, bam?}` (VT.kpi) · `KhungBieuDo {rong?, tieuDe, nguon?, chuThich?, chuGiai?, children}` (VT.the) ·
  `ChuGiai {muc:[[màu,chữ]], them?}` · `GiaiNetDut {chu}` · `CanChuY {ds:[{muc,vd,vi?,nut?,bam?}], rong?, trong?}` (≤ 3 thẻ) · `SucKhoe {ds:[{ten,bam?}]}`.
- `BangVatTu {tieuDe, nguon?, chuThich?, rong?, dau?, cuoi?, cot, dong, khoa, bam?, tong?, trong?, dot?, cao?}`; trong cửa sổ dùng `BangTran` (cùng props bảng).
  Cột `{ten, f(r,i), so?, tong?, lop?}`; cột đầu dòng TỔNG luôn ghi 'TỔNG'. Nút trong ô không kích hoạt bấm dòng. Vẽ từng 200 dòng (`dot`).
  Đổi bộ lọc muốn về 200 dòng đầu thì đặt `key` cho bảng.
- `CuaSo {tieuDe, phu?, onDong, lon?, children}` — chỉ vẽ khi mở; Esc / nền / nút Đóng; chồng nhiều lớp được. Rời view (bấm `di`) thì tự gỡ.
- Hình: `ThanhDonGian {dong:[{ten,v[],phai?,mau?}], lop:[{ten,mau}], dv?, f?, L?, bam?(d,k), nhan?}` · `CotDonGian {nhan[], v[], mau?, dv?, f?, net?, noi?, moc?, cao?, bam?(i), moTa?}` ·
  `CapThanh {dong:[{ten,a,b}], ta, tb, dv?, f?, L?, bam?(d), nhan?}` · `Dai100 {phan:[{ten,mau,v,t?}], dv?, bam?(p), nhan?}`. Không truyền W: hình tự đo khung.
- Nhỏ: `ChuThich {chu}` (ⓘ), `meo(chữ)` (chú thích rê chuột / chạm, rải vào phần tử), `bamDuoc(f)`, `Chip`, `NutTab`, `LocBac`, `NhanBac`, `ThanhO`, `Tia`, `DangTai`, `LoiTai`, `NUT_CHU`, `NutChu` (nút chữ trong ô), `CHAM` / `CHAM_O` (vùng chạm 40px), `xuatExcel` / `xuatBang`, `MAU`, `BAC`, `maMau`.
- Dữ liệu: `useTaiVatTu<T>(urlVatTu('v4/tong-quan', {nhom: loc.nhom}))` → `{du, dangTai, loi, taiLai}` (đang tải lại vẫn giữ số cũ); `goiVatTu` gọi tay;
  `useNhomSap()` + `tenNhom(ds, ma)`.
  Quy ước: `<KhungVatTu dangTai={dangTai && !du} taiNgam={dangTai && !!du} loi={loi} onThuLai={taiLai}>`.

## Quy ước API

- `dangKyVt('v4/tong-quan', [4], async ({query, homNay, coGia, pb}) => …)` (`backend/src/server/vatTuChung.ts`): lo 403, 400 (`throw new LoiThamSo('…')`), 500, quyền giá, phiên bản.
- Cache: `cachedByVersions(cache, khoá, [], tính, pb.khoa + (phụ thuộc ngày ? homNay : ''), '', false)`. Kết quả cache là bản ĐỦ; không có `coGia` thì
  cắt mọi tiền / đơn giá / NCC SAU cache bằng bản sao (không sửa đối tượng trong cache), hoặc đưa `coGia` vào khoá. Chỉ đưa tham số ĐÃ kiểm vào khoá.
- View 4: trang cũ cho người có `chart_stock_vt` xem giá trị gộp theo nhóm / lần chốt, chỉ giấu giá trị từng mã (xem tonKhoVt.ts) — giữ đúng luật đó.
- Kết quả nên kèm `{capNhat, homNay, coGia}`. Tiền triệu; ngày 'YYYY-MM-DD'; mã SAP chuỗi bỏ số 0 đầu. Không truy vấn song song quá 2 (`chayTungDot`).
- Định nghĩa dùng lại: `routes/vatTu.ts` (sqlNguon, sqlTrangThai, sqlHan, TRANG_THAI, TT_DANG_VE, sqlGopTieuHao, sqlDieuKienGop, docMaxNgay, thangTb3, congThang,
  phanTramHaoHut, soThangDuDung, tachTimKiem…); `vatTuChung.ts` (laNhom4xx/sqlNhom4xx, loaiMa/sqlLoaiMa — chỉ phân loại, sqlMaNhom, sqlKhoaMa, sqlNhomTheoMa, bacTon/sqlBacTon,
  sqlXuatRong, luiThang, mocThang, daySoThang, docThamSoNhom, docThamSoMa, docPhienBanVt, chayVt).
- Bậc B1–B6: `sqlXuatRong(chot, pb.coGop)` + `sqlBacTon(sl, x.sl3, x.sl12)`; đo lại 23/11 khớp đúng số mã từng bậc của bản mẫu.

## Đợt thiết kế lại 27/11/2026 (người dùng chốt)

- Hình mới `bieuDo2.tsx`: `CotChong {nhan, lop, v[i][k], net?, duong?, an?, bam?(i,k|null)}` · `DuongNhieu {nhan, chuoi:[{ten,mau,v,net?}], f, fTruc?, min?, max?, cao?, dai?, bam?(i)}`
  (cao ≤ 160 = small multiples) · `BangNhiet {cot, hang:[{ten,v,phai?,xam?}], thang(v)→0..1, f, cotPhai?, bam?(i,j), bamHang?}` ·
  `ChamPhanTan {diem:[{ten,x,y,r?,mau?,ghi?}], tx, ty, fx, fy, xMoc?, bam?}` · `Pareto {v[], moc=80, dvMuc}` (+ `phanMucChiem`, `diemPareto`) ·
  `ThacNuoc {buoc:[{ten,v,tong?,t?}], mauTang, mauGiam}`.
- Dữ liệu: bảng `vt_master` (ZMM60 đủ ~29 nghìn mã, PC01 nạp 07:00) — nguồn ưu tiên 1 của `sqlNhomTheoMa` và tên nhóm; `pb.capNhat.vt_master`.
  `ban_vt_master` vẫn chỉ là thuộc tính MP của mã đang tồn. `ton_kho_vt` nạp ĐỦ 10 kho (thêm KVT Hóa Chất / Bao Bì / GC Ngoài / CCDC) cho mọi tuần.
- 02/12/2026 BỎ ẩn mặc định (người dùng: tính đủ như file): 806, dải 4xx, mã đầu 800 vào số ở mọi view; chỉ còn bỏ dòng PR/PO HỦY. `laNhom4xx` / `sqlNhom4xx` / `loaiMa` chỉ để phân loại (vt / ccdc / gc), không loại khỏi số. Bộ lọc Nhóm SAP liệt kê đủ nhóm.
- Trạng thái PR thêm `ccld` (CCLD có / chưa PO — không còn chờ) và `choNhuCau` (chưa PO, ghi chú về theo nhu cầu SX — còn chờ, không phải "chưa mua thật").
- 27/11 chiều (vòng chỉnh 2): `MAU.dungHanPo` (xanh dương) / `MAU.kipNgayCan` (xanh lá) = màu CỐ ĐỊNH 2 thước đo giao hàng ở mọi mục ·
  `duDung(thang)` ở utils/vatTuFormat (> 60 tháng = '> 5 năm', ≥ 24 = năm) · `CotChong` thêm `tongLop` (lớp cộng vào số đỉnh cột), `anNhanDuong`;
  số đỉnh cột vẽ trên đường tham chiếu · `DuongNhieu` thêm `dangDo` (điểm tháng dở: nét đứt + chấm rỗng, nhãn ở tháng đủ) và `khongCham` theo chuỗi ·
  `BangNhiet` ô xam không in số · `Pareto` thêm `nhanGiaTri`, `xToiDa` · `ThacNuoc` vẽ dấu gãy khi trục bị cắt · `Dai100` thêm `fSo`, `anNhan` ·
  `DongThanh.meo` (tên đầy đủ khi rê chuột) · `ThanhO` tối thiểu 2px.
- Dòng nguồn KHÔNG ghi tên bảng DB (vat_tu, xuat_tieu_hao_vt, ton_kho_vt…): ngày dữ liệu đã có ở chip tuổi của KhungVatTu.
