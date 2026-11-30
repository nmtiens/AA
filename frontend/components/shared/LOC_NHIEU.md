# Bộ lọc chọn nhiều dùng chung

## Tệp

| Tệp | Nội dung |
|---|---|
| `frontend/components/shared/LocNhieu.tsx` | Thành phần `LocNhieu` (ô bấm + hộp chọn) |
| `frontend/components/shared/danhSachLoc.ts` | Phần thuần: tìm không dấu, bật/tắt, chọn/bỏ theo danh sách đang hiện, chữ trên nút, cửa sổ ảo, đọc/ghi tham số URL/API. Test: `danhSachLoc.test.ts` |
| `frontend/components/Dashboard/components/shared/DashboardFilter.tsx` | Lớp bọc giữ props cũ, bên trong là `LocNhieu` — nơi đang dùng không phải sửa |
| `backend/src/server/locNhieu.ts` | `docDanhSach`, `docDanhSachHoa`, `docDanhSachSo`, `dkThuocDanhSach`. Test: `backend/test/locNhieu.test.ts` |

## Dùng

```tsx
import { LocNhieu } from '../shared/LocNhieu';

<LocNhieu label="Xưởng" options={dsXuong} selectedValues={xuong} onChange={setXuong} />
// options: string[] | {value,label}[] | {code,name}[] (FilterOption của SearchableSelect)
// kieu="gon" + icon + widthClass: 1 dòng như SearchableSelect
// emptyLabel (mặc định "Tất cả"), toiDaTen (mặc định 2 => "A, B" rồi "3 đã chọn"),
// canhPhai, singleSelect (bấm là đóng), onClearAll (gọi khi bấm "Bỏ chọn" lúc không tìm), disabled
```

- Không chọn gì = không lọc ("Tất cả"). Đừng gửi cả danh sách khi người dùng bấm "Chọn tất cả" mà
  bằng đủ mọi lựa chọn — tuỳ nơi, có thể coi như rỗng.
- Đang gõ tìm: "Chọn mục khớp" / "Bỏ mục khớp" chỉ tác động các dòng đang hiện, giữ phần đã chọn khác.
- Phím: ↓/Enter/Space trên nút để mở; trong hộp ↑ ↓ PageUp PageDown, Enter (hoặc Space ở danh sách) để tick;
  Esc đóng và trả con trỏ về nút (không đóng luôn cửa sổ `ModalShell`); Tab / bấm-chạm ngoài để đóng.
- Màn chạm (`pointer: coarse`): dòng + nút cao 44px, không tự bật bàn phím ảo.
- Danh sách dài: chỉ vẽ các dòng đang thấy (dòng cao cố định), hàng nghìn mục vẫn mượt.
- Thay `SearchableSelect` đang giữ chuỗi CSV:
  `selectedValues={tachDanhSach(value)} onChange={v => onChange(noiPhay(v))}`.

## Quy ước tham số

| Loại giá trị | Gửi | Hàm frontend | Backend đọc |
|---|---|---|---|
| Mã, xưởng, tình trạng, ĐVT, nhóm SP, số | `?xuong=X1,X2` | `noiPhay(ds)` / `ghiThamSo(q, k, ds)` | `docDanhSach` / `docDanhSachHoa` / `docDanhSachSo` |
| Tên có thể chứa dấu phẩy (công trình, khách hàng) | `?congTrinh=A, B\|C\|` (luôn có `\|` cuối, kể cả 1 tên) | `noiTen(ds)` / `ghiThamSo(q, k, ds, 'ten')` | `parseNameList` (projectAlias.ts) hoặc `docDanhSachHoa` |
| Lặp tham số `?x=a&x=b` | được | `docThamSo(q, k)` | `docDanhSach` nhận mảng |

- Rỗng => xoá khoá (không gửi `?x=`).
- URL trang (HashRouter): `hashCoThamSo(location.hash, 'xuong', ds)` trả hash mới — dùng `replace`, không đẩy
  lịch sử mỗi lần tick; đọc lại bằng `docThamSoHash(location.hash, 'xuong')`.
- SQL: `const dk = dkThuocDanhSach('p.dvt', ds, params); if (dk) where.push(dk);`
  (so sau khi viết hoa + gộp khoảng trắng, `= ANY($n::text[])`). Công trình vẫn dùng
  `projectNameCondition` / `expandProjectNames` để gom các cách viết tên.

## Chỗ backend đang tách danh sách (đã có trước)

- `server/projectAlias.ts` `parseNameList` — tên công trình (`|` hoặc `,`).
- `routes/overview.ts` `splitUpper`, dòng ~81/243 (`dates`); `routes/stock.ts` ~41-43 (xưởng, tình trạng);
  `routes/khsx.ts` ~28-34 (`numList`, xưởng); `routes/trend.ts` `tachXuong` (chỉ xưởng — công trình / ĐVT /
  nhóm SP ở trend + `/api/detail` vẫn 1 giá trị); `routes/vuongMac.ts` ~618/630; `routes/bopM2.ts` `cts`;
  `routes/botTongHop.ts` `ipo` (`|`).
