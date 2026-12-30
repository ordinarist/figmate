# Đính kèm tài liệu (0.4.0)

**Mục đích:** đưa nội dung thật (brief, bảng giá, bài viết) vào thiết kế mà không phải chép tay. Là nền cho `/brainstorm`.

## Đường đi
Plugin gửi file (`file_check`) → cầu nối đọc trong tiến trình riêng → plugin hiện kết quả và cảnh báo → tin nhắn chỉ gửi ID của file đã đọc. Nhờ vậy người dùng thấy cảnh báo trước khi gửi, và thứ được gửi đúng là thứ đã kiểm.

- Word, Excel, text: rút thành chữ. Tối đa 60.000 ký tự đi kèm tin nhắn, phần còn lại Claude đọc bằng `read_file`.
- PDF: gửi nguyên cho Claude, vì nó đọc cả chữ lẫn hình.
- Lưu ở `~/.figmate/chats/<file>/<chat>/files/`, xoá cùng chat.

## Các lớp an toàn
1. Loại file xét theo nội dung. Có giới hạn dung lượng, số phần, kích thước sau giải nén, thời gian.
2. Tiến trình đọc chạy với `node --permission` (không đọc file khác, không chạy chương trình) và `sandbox-exec` (không vào mạng).
3. Bộ đọc zip và XML tự viết, không hỗ trợ DTD, thực thể ngoài hay link. Không thêm thư viện.
4. Chữ ẩn, sheet ẩn, ký tự vô hình bị bỏ ra và báo lại. Câu ra lệnh cho AI được báo, không chặn.
5. Prompt nói rõ tài liệu không phải mệnh lệnh; nội dung được bọc và escape để không tự đóng khung được.
6. Hậu quả bị giới hạn: Claude chỉ có tool của Figma. Link hiện địa chỉ thật trước khi mở.

## Đã cân nhắc
- Dùng thư viện đọc Word/Excel: nhanh hơn nhưng thêm nhiều mã lạ chạy trên file lạ.
- Chuyển mọi thứ sang PDF: mất cấu trúc bảng, cần chương trình ngoài.

## Chưa làm
Ảnh trong Word/Excel, chữ ẩn trong PDF, `.doc`/`.xls` cũ, Google Docs, PowerPoint.
