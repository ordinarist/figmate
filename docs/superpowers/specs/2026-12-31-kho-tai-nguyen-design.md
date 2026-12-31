# Kho tài nguyên của file (0.6.0)

**Mục đích:** đưa một lần nhiều ảnh và tài liệu (logo, ảnh sản phẩm, banner, bảng giá) vào file, rồi mọi chat dùng lại được. AI chỉ xem khi cần. Là nguyên liệu cho bộ component base sau này.

## Người dùng đã chọn
- Giới hạn mỗi tin tăng từ 5 lên 10–20 ảnh.
- Tải lên mà AI chưa cần đọc ngay.
- Tài nguyên thuộc về **file Figma**, không thuộc từng chat.

## Người dùng thấy gì
**Nút Library** cạnh nút ghim giấy, mở một khung trong cửa sổ:

```
┌ Library ─────────────── 14 ┐
│ [+ Add files]  [Search   ] │
│ ▣ logo    ▣ banner  ▣ sp-1 │
│ ▣ sp-2    ▣ sp-3    ▣ sp-4 │
│ ▤ bang-gia.xlsx            │
│ 2 selected [Attach][Delete]│
└────────────────────────────┘
```

- **Chỉ lưu:** thả vào Library. Không gửi tin, không tốn hạn mức.
- **Cho AI xem:** thả hoặc dán vào ô chat như hiện nay. File cũng tự vào Library.
- **Dùng lại:** chọn trong Library rồi bấm Attach.
- Tải lên từng file, có trạng thái riêng. Một file hỏng không chặn các file khác.
- Xoá thì hỏi lại. Ảnh đã đặt trong thiết kế không bị ảnh hưởng.

## AI nhận gì
| Trường hợp | AI nhận |
|---|---|
| 1–5 ảnh đính kèm | Ảnh rõ (cạnh dài 1568 px) như hiện nay |
| 6–20 ảnh đính kèm | Ảnh nhỏ (320 px), mỗi ảnh có số và tên |
| Có trong Library, không đính kèm | Chỉ số, tên file, loại, kích thước; tối đa 60 mục mới nhất |

- Tool mới `view_images`: xem rõ tối đa 5 ảnh, hoặc ảnh nhỏ tối đa 20 ảnh.
- Tool mới `list_library`: tìm theo tên khi kho có hơn 60 mục.
- `place_image` và `read_file` dùng được với mọi mục trong Library. Ảnh đặt vào thiết kế là bản nét.
- PDF: AI chỉ xem được khi người dùng đính kèm. Chưa đính kèm thì AI nhắc họ chọn PDF trong Library.
- `/review` chỉ thấy thứ được đính kèm trong tin đó.

## Giới hạn
Mỗi tin 20 ảnh và 10 tài liệu; các PDF trong một tin cộng lại tối đa 20 MB. Mỗi tài liệu 20 MB. Kho tối đa 200 mục và 1 GB; đầy thì báo, không tự xoá.

## Lưu trữ
- `~/.figmate/chats/<file>/library/`: `index.json` và mỗi mục một bản gốc, thêm ảnh 1568 px và 320 px, hoặc phần chữ đã rút.
- Số thứ tự tăng dần theo file, không dùng lại số đã xoá, để chat cũ không trỏ nhầm.
- File trùng nội dung thì dùng lại mục đã có.
- Xoá chat không xoá Library. Gỡ Figmate vẫn giữ, như chat.
- **Chat cũ:** ảnh và tài liệu của chat trước 0.6.0 ở nguyên chỗ cũ và vẫn dùng được trong chat đó. Số của Library bắt đầu sau số lớn nhất từng dùng trong các chat cũ của file, nên không trùng.

## An toàn
Giữ mọi lớp kiểm của 0.4.0: xét theo nội dung, đọc tài liệu trong tiến trình riêng, xoá thông tin kèm theo ảnh. Tên file là chữ của người lạ: được làm sạch, escape và coi là nội dung, không phải mệnh lệnh.

## Cách khác đã cân nhắc
- **Chỉ tăng số 5 thành 20:** nhanh nhất, nhưng tin có thể vượt 128 MB, AI phải xem hết, chat mới lại tải lại.
- **Ghép một tấm ảnh tổng hợp:** AI khó phân biệt ô nhỏ. Gửi từng ảnh nhỏ kèm tên rõ hơn và không phải ghép.
- **Để ảnh trong một page Figma:** tốn một trong ba page của Figma Free, và làm bẩn file giao cho khách.

## Đạt khi
1. Thả 20 ảnh một lần: đủ 20 ảnh vào Library, cửa sổ không treo.
2. Chat mới, không đính kèm gì, nhắn "đặt logo vào header": AI dùng đúng `logo.png`.
3. Đính kèm 12 ảnh sản phẩm: AI đặt đúng ảnh theo tên, bản nét.
4. Chat cũ có ảnh từ 0.5.0 vẫn đặt được ảnh đó.
5. Xoá chat, ảnh trong Library vẫn còn.

## Chưa làm
SVG, thư mục và nhãn, chia sẻ Library giữa các file, tải ảnh từ link.
