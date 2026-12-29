# Spec 0.2.0 — Giao diện hằng ngày (đợt A)

Ngày: 2026-12-29 · Trạng thái: chờ duyệt

> **Sửa sau lần thử đầu trong Figma thật (2026-12-29), thay cho các chỗ khác bên dưới:** tên là Figmate; chữ trong plugin bằng tiếng Anh; mức AI là Auto · Basic (Haiku) · Balanced (Sonnet) · Advanced (Opus); nút quay lại thay cho ☰; quy ước nằm trong **Customize** (`/rules`); dữ liệu ở `~/.figmate`; ảnh gửi trong chat đặt được vào thiết kế và được lưu bản gốc cùng chat. `id` trong manifest **không đổi**, vì Figma gắn ID file và tuỳ chọn đã lưu với nó.

## Vì sao

Bản 0.1.0 dựng được trang thật tốt, nhưng cần mở Terminal mỗi lần, đóng plugin là mất chat, và tên model khó hiểu với người không quen. Mục tiêu: người làm thiết kế, không cần rành kỹ thuật, tự dùng được hằng ngày.

**Không làm trong bản này:** `/review`, `/ux-check`, kho ảnh, mở URL, đọc file Figma khác, chat tham chiếu nhau, bám cạnh màn hình, tự cập nhật, phát hành công khai.

**Coi là hỏng nếu:** mất nội dung chat, sửa nhầm frame gốc, hoặc người dùng phải mở Terminal sau khi đã cài.

## Các hướng đã cân nhắc

1. **Nâng dần plugin hiện có (đã chọn).** Tận dụng phần chạy tốt; cửa sổ vẫn nổi.
2. App riêng cạnh Figma: ghim cạnh được, nhưng vẫn phải mở plugin, thành hai cửa sổ.
3. Làm cả 8 gợi ý một lần: chờ lâu, khó biết phần nào có ích.

## 1. Kết nối Claude Code

Không làm màn tích hợp riêng. Agent SDK đã kèm Claude Code, nên không cần cài thêm. Việc duy nhất cần có là **đăng nhập**, và bộ cài lo việc đó.

Khi có trục trặc, ô chat được thay bằng một thẻ nêu **một** việc cần làm và nút "Kiểm tra lại". Bấm chấm trạng thái ở đầu cửa sổ cũng mở thẻ này.

| Tình trạng | Nội dung thẻ |
|---|---|
| Không nối được cầu nối quá 5 giây | "Chưa nối được với Claude trên máy này." Cách sửa: chạy lại bộ cài, kèm nút chép lệnh |
| Chưa đăng nhập | "Claude chưa đăng nhập trên máy này." Kèm nút chép lệnh đăng nhập |
| Đăng nhập không phải tài khoản claude.ai | "Máy này đang dùng khoá API, không phải gói Claude." Kèm nút chép lệnh đăng nhập |
| Plugin và cầu nối khác phiên bản | "Vừa có bản mới. Đóng plugin rồi mở lại." |
| Bình thường | Chấm xanh; thẻ hiện "Đã nối · gói Max" và phiên bản |

Kiểm bằng `claude auth status` của bản kèm trong SDK, không gửi tin nhắn nên không tốn hạn mức. Email và tên tổ chức không được gửi sang plugin hay ghi log.

## 2. Nhiều chat

- Nút ☰ mở danh sách chat của file, mới nhất trên cùng, có ô tìm theo tên. Đổi tên; xoá có hỏi lại.
- Tên mặc định: 40 ký tự đầu của tin nhắn đầu tiên.
- Mở lại plugin thì vào chat dùng gần nhất.
- Mỗi file một lượt chạy tại một thời điểm, kể cả khi mở hai cửa sổ. Trong lúc chạy vẫn xem được chat khác; chat đang chạy có chấm báo.
- Không xoá được chat đang chạy.
- Lưu ở `~/.figma-claude/chats/<fileId>/<chatId>.json`, quyền 0600. Cầu nối ghi, không phải plugin, nên đóng plugin giữa chừng không mất phần đã có.
- `fileId` là UUID ngẫu nhiên lưu trong file Figma. Bản nhân đôi của file dùng chung ID nên thấy chung danh sách.
- Claude Code có thể tự dọn phiên cũ. Khi không tiếp tục được phiên, tạo phiên mới kèm 20 tin nhắn gần nhất.
- Xoá chat thì xoá luôn phiên Claude tương ứng.

## 3. Layer trong ô chat

| Loại hiện | Loại Figma | Biểu tượng | Màu |
|---|---|---|---|
| Frame | FRAME | `#` | xanh dương |
| Section | SECTION | `▭` | xám |
| Component | COMPONENT, COMPONENT_SET | `❖` | tím |
| Instance | INSTANCE | `◇` | tím |
| Nhóm | GROUP | `⬚` | xám |
| Chữ | TEXT | `T` | cam |
| Ảnh | layer có fill ảnh | `▣` | xanh lá |
| Hình | còn lại | `○` | xám |

- Layer ngoài cùng của trang: tên và kích thước, `Trang chủ 1920×7202`. Layer bên trong: `Hero › Tiêu đề` (frame cha gần nhất và tên).
- Rê chuột thấy tên loại đầy đủ. Không chỉ dựa vào màu: luôn có biểu tượng.
- Trên 5 layer đang chọn thì gom: `12 layer: 8 Chữ, 4 Ảnh`, bấm để mở ra.
- **Đang chọn** đổi theo canvas. **Đã ghim** (viền đậm) giữ tới khi bỏ. Ghim bằng nút trên chip hoặc bằng `@`.
- Bấm chip thì canvas đi tới layer. Layer đã xoá thì chip báo "không còn".

## 4. Tự điền

- `@` tìm layer trong trang Figma đang mở, frame lên trước. Chọn thì chèn `@Tên` và ghim layer. Trùng tên thì thành `@Tên (2)`.
- `{` tìm variable và style. Chọn thì chèn `{tên}`; gửi kèm ID nếu chữ đó còn trong tin nhắn.
- `/` ở đầu tin: `/mobile` (điền "Làm bản mobile 390px cho frame này") và `/quy-uoc` (mở quy ước của file).
- Chỉ mở khi ký tự đứng đầu dòng hoặc sau khoảng trắng, nên email không kích hoạt. Tối đa 8 kết quả.
- ↑↓ chọn, Enter/Tab nhận, Esc đóng. Enter khi bộ gõ tiếng Việt đang ghép chữ thì không nhận, không gửi.

## 5. Mức AI

Menu dưới ô chat, áp dụng từ tin nhắn kế tiếp, lưu theo từng chat; chat mới dùng lựa chọn gần nhất.

- Mức: **Auto** (mặc định) · **Cơ bản (Haiku)** · **Cân bằng (Sonnet)** · **Chuyên sâu (Opus)**. Dùng tên gọi chung `haiku`, `sonnet`, `opus` để luôn là bản mới nhất.
- Suy nghĩ: **Auto** (= Vừa) · **Nhanh** · **Vừa** · **Kỹ**, tương ứng `low`, `medium`, `high`.
- Auto: Haiku nhận tin nhắn cùng loại và kích thước layer, trả về một trong ba mức. Quá 8 giây hoặc lỗi thì dùng Cân bằng. Trong một chat chỉ nâng, không hạ so với mức đã dùng lần trước.
- Người dùng tự chọn mức thì dùng đúng mức đó, kể cả thấp hơn.
- Dưới câu trả lời: `Auto · Chuyên sâu (Opus) · 42 giây · 11 thao tác`.

## 6. Bổ sung

- **Cửa sổ:** 400×640, kéo đổi được, nhớ kích thước. Figma tự nhớ vị trí nếu plugin không đặt vị trí. Thu nhỏ còn 240×44, Claude vẫn chạy tiếp.
- **Ảnh trong chat:** dán hoặc kéo vào, tối đa 5 ảnh PNG/JPEG/WebP mỗi tin. Thu cạnh dài về 1568px trước khi gửi. Lịch sử chỉ giữ ảnh nhỏ 160px.
- **Tới frame:** sau lượt có tạo frame mới ở ngoài cùng, hiện nút cho tối đa 3 frame.
- **Quy ước của file:** ghi chú tối đa 2.000 ký tự, gửi kèm mọi chat trong file. Claude được đề xuất, chỉ lưu khi người dùng bấm Lưu.
- **Hàm dựng khung có sẵn** cho Claude: tạo frame, đặt chữ, đặt vị trí tuyệt đối, tra layer bản sao từ ID bản gốc.
- **Chat trống:** hai nút "Làm bản mobile" và "Hỏi về frame này".

## 7. Cài đặt và phiên bản

- `npm run pack` tạo `release/figma-claude-<version>.zip` từ tag git `v<version>`. Gói không có mã bí mật, `dist/`, `node_modules/` hay thư mục `tmp/`.
- Trên Mac: giải nén, chạy `bash install.sh`. Script kiểm Node ≥ 22.18, chép vào `~/.figma-claude/app`, cài thư viện đã khoá phiên bản, build với mã bí mật của máy, mở đăng nhập Claude nếu cần, đặt cầu nối tự chạy (LaunchAgent `local.figma-claude`).
- Đường dẫn manifest cố định nên chỉ import vào Figma một lần; cài bản mới đè lên, giữ nguyên chat.
- `bash install.sh --remove` gỡ tự chạy và ứng dụng, giữ chat, có in chỗ lưu.
- Bản này là `0.2.0`; ghi `CHANGELOG.md`, tag sau khi thử trong Figma thật.

## An toàn (giữ như 0.1.0)

- Cầu nối chỉ nghe `127.0.0.1`, cần mã bí mật. Claude chỉ có tool Figma: không shell, không đọc file.
- Mọi ID từ plugin phải đúng dạng UUID trước khi dùng làm đường dẫn. Tên layer, tên biến và quy ước được escape trong prompt.
- Log của cầu nối không có nội dung chat.

## Để người làm tự quyết

Kiểu dáng chi tiết trong khuôn khổ biến màu của Figma, chia nhỏ hàm bên trong từng file, câu chữ phụ.
