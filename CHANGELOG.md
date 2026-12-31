# Thay đổi

Đánh số theo SemVer. Số phiên bản nằm ở `package.json`, mỗi bản phát hành có tag `vX.Y.Z`.

## 0.6.0 — 2026-12-31

- **Library**, kho ảnh và tài liệu của file Figma: thả vào để lưu mà chưa cần gửi tin, mọi chat trong file dùng lại được. Claude biết tên file và tự mở khi cần. Xoá chat không mất file trong kho.
- Mỗi tin đính kèm được 20 ảnh và 10 tài liệu (trước là 5). Từ 6 ảnh trở lên, Claude xem bản nhỏ trước rồi tự mở ảnh cần xem kỹ.
- Claude biết tên file ảnh, và biết ảnh nào có nền trong suốt.
- Nhấn Enter khi file còn đang tải thì tin tự gửi khi tải xong.
- Dòng "Claude is working…" thành một chấm nhỏ: xanh là đang làm ở đây, vàng là đang bận ở chat hoặc cửa sổ khác. Mức dùng gói hiện gọn thành phần trăm, đưa chuột vào để xem đủ.

## 0.5.0 — 2026-12-31

- Dùng Claude Code có sẵn trên máy, không tải bản riêng nữa. Bản cũ vẫn dùng được (đã thử lùi tới 2.1.122), plugin chỉ nhắc nên cập nhật.
- Máy chưa có Claude Code thì plugin báo, khoá phần chat và hiện lệnh cần chạy.
- Dùng Node.js có sẵn trên máy (từ bản 22.18). Chưa có thì bộ cài hỏi trước khi tải một bản riêng cho Figmate.
- Bấm chấm trạng thái sẽ thấy phiên bản Claude Code đang dùng.

## 0.4.0 — 2026-12-30

- Đính kèm PDF, Word (.docx), Excel (.xlsx), Markdown, CSV và text: bấm nút ghim giấy, kéo thả hoặc dán. File được đọc và kiểm trước khi gửi.
- File được mở trong một tiến trình riêng, không vào được mạng, file khác hay chương trình khác. Từ chối file có macro, có mật khẩu, sai loại hoặc bung ra quá lớn.
- Báo khi file có chữ ẩn, sheet ẩn, hoặc câu tìm cách ra lệnh cho AI. Claude được dặn coi tài liệu và ảnh là nội dung, không phải mệnh lệnh.
- Ảnh được kiểm theo nội dung thật; vị trí chụp, tên máy và thông tin kèm theo bị xoá trước khi lưu.
- Link trong câu trả lời hiện địa chỉ đầy đủ trước khi mở.
- Cập nhật nhanh hơn: thư viện không đổi thì dùng lại, không tải và cài lại.
- **Check again** cho biết đang kiểm tra và kết quả.

## 0.3.1 — 2026-12-30

- Thanh cuộn mảnh và nhạt, đậm lên khi rê chuột vào, hợp cả nền sáng và nền tối.
- Nội dung không còn bị đẩy sang trái khi thanh cuộn xuất hiện.
- Vẫn báo được bản mới khi dùng VPN hoặc iCloud Private Relay (trước đây GitHub có thể từ chối trả lời).

## 0.3.0 — 2026-12-30

- Cài bằng một dòng lệnh. Không cần tự cài Node.js, Figmate có bản riêng nên đổi Node của máy không làm nó hỏng.
- Plugin báo khi có bản mới, bấm **Update** là xong. Chat được giữ nguyên.
- Bản mới không chạy được thì tự quay về bản cũ.
- `/review`: một Claude riêng soát bố cục, độ dễ dùng và câu chữ của frame đang chọn. Tương phản, vùng bấm và chữ bị cắt được đo bằng mã.
- Gợi ý hiện thành danh sách có ô chọn; tích mục cần rồi bấm **Fix**.
- Câu trả lời hiện được bảng, link web, link tới layer và ảnh xem trước của layer. Chat cũ cũng vậy.
- `npm run release`: kiểm tra, đóng gói và phát hành bằng một lệnh.

## 0.2.0 — 2026-12-29

- Tên mới: **Figmate** (`@ordinarist/figmate`). Dữ liệu cũ ở `~/.figma-claude` tự chuyển sang `~/.figmate`.
- `id` mới của plugin: `ordinarist-figmate`. Phải import lại vào Figma; danh sách chat của bản cũ không theo sang.
- Giấy phép MIT, README tiếng Anh và tiếng Việt.
- Giao diện tiếng Anh, có tooltip, nút quay lại, góc kéo đổi kích thước.
- Ảnh gửi trong chat đặt thẳng được vào thiết kế, giữ chất lượng gốc.
- Tìm layer không làm khựng Figma ở file rất lớn.
- Nhiều chat cho mỗi file: lưu trên máy, tìm, đổi tên, xoá, mở lại là chat tiếp.
- Ô chat hiện loại layer bằng biểu tượng và màu, ghim được layer, bấm để tới layer.
- Tự điền: `@` layer, `{` variable và style, `/` lệnh. Tìm không cần dấu.
- Mức AI: Auto, Basic (Haiku), Balanced (Sonnet), Advanced (Opus), kèm mức suy nghĩ. Đổi được giữa cuộc chat.
- Dán ảnh vào chat, quy ước riêng cho từng file, nút tới frame vừa tạo.
- Nhớ kích thước cửa sổ, thu nhỏ được.
- Báo rõ khi chưa nối, chưa đăng nhập hoặc có bản mới, kèm việc cần làm.
- Bộ cài một lệnh, tự chạy khi mở máy; không cần mở Terminal nữa.
- Claude có sẵn hàm dựng khung, không phải viết lại ở mỗi lần gọi.

## 0.1.0 — 2026-12-29

- Bản thử: một chat, tự nhận layer đang chọn, 7 tool Figma, hoàn tác theo lượt.
- Cầu nối trên máy có mã bí mật, chạy bằng gói Claude đã đăng nhập.
