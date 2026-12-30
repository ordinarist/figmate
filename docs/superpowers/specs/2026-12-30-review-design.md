# Soát thiết kế, danh sách có ô chọn, và câu trả lời đọc được (0.3.0)

**Vì sao:** khi hỏi Claude nhận xét một frame, bảng trong câu trả lời in thành chữ thô, và muốn sửa thì phải gõ lại từng điểm.

**Các hướng:** (1) một lệnh `/review` soát cả hình thức lẫn trải nghiệm, viết thêm chữ để thu hẹp — **đã chọn**; (2) hai lệnh `/review` và `/ux-check` — bỏ, vì nhiều lỗi thuộc cả hai và phải đọc frame hai lần.

## Câu trả lời

- Bảng, link web (`http`/`https`, mở bằng trình duyệt), link layer `[tên](layer:ID)`, ảnh layer `![tên](layer:ID)`.
- Ảnh layer chụp lúc cuộn tới, theo thiết kế hiện tại. Ảnh web chỉ thành link: plugin vẫn chặn mọi kết nối ngoài cầu nối.
- Layer đã xoá thì nút mờ đi.

## Danh sách có ô chọn

- Tool `show_points`: mức độ, tiêu đề, vấn đề, cách sửa, layer. Dùng cho mọi đề xuất chưa làm, không riêng `/review`.
- Lưu trong chat. Mục High tích sẵn. Bấm Fix gửi số thứ tự; **cầu nối lấy nội dung từ bản đã lưu**, không tin chữ từ giao diện. Mục đã gửi được đánh dấu.

## `/review`

- Phiên Claude riêng, không lưu lại, không thấy cuộc chat, chỉ có tool đọc. Không đụng tới phiên và mức AI của chat chính.
- Chat chính được cho biết kết quả soát ở tin nhắn sau đó, để hỏi tiếp được.
- Tool `measure`: tương phản trên nền trơn, chữ trên ảnh, chữ dưới 12, vùng bấm dưới 44 (frame rộng tới 600), layer tràn khỏi frame, chữ bị cắt.
- Auto dùng Balanced. Phải chọn layer trước.

**Không làm:** comment thật trên Figma, tự soát sau mỗi lần dựng.

## Kế hoạch

1. `markdown.ts` + `chat.ts` + `code.ts`: hiển thị, link, ảnh.
2. `protocol.ts`, `tools.ts`, `server.ts`, `prompt.ts`, `chat.ts`: danh sách có ô chọn.
3. `measure.ts`, `turn.ts`, `composer.ts`: `/review`.
4. Test đơn vị, giao diện trong Chrome, một lượt Claude thật.
