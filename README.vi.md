# Figmate

*From Conversation to Creation*

[English](README.md) · **Tiếng Việt**

Chat với Claude ngay trong Figma: dựng bản mobile, sửa layout, hỏi về thiết kế. Figmate chạy bằng gói Claude bạn đã đăng nhập trên máy Mac. Nó không dùng AI credits hay MCP của Figma, và dùng được với tài khoản Figma miễn phí.

## Cần có

- Máy Mac. Mới chỉ thử trên máy chip Apple.
- [Figma Desktop](https://www.figma.com/downloads/)
- Gói Claude có kèm Claude Code
- [Claude Code](https://code.claude.com/docs/en/setup): `curl -fsSL https://claude.ai/install.sh | bash`
- [Node.js](https://nodejs.org) từ bản 22.18. Nếu máy chưa có, bộ cài sẽ hỏi trước khi tải một bản riêng cho Figmate.

Figmate dùng Claude Code có sẵn trên máy và đăng nhập của nó, nhưng không dùng skill, hook, plugin hay file `CLAUDE.md` của bạn. Máy chưa có Claude Code thì plugin sẽ báo và khoá phần chat. Bản cũ vẫn dùng được (đã thử lùi tới 2.1.122), nhưng có thể dùng model Claude cũ hơn; chạy `claude update` để lên bản mới nhất.

## Cài đặt

**1. Chạy bộ cài.** Mở Terminal, dán dòng này rồi nhấn Enter:

```bash
curl -fsSL https://raw.githubusercontent.com/ordinarist/figmate/main/install.sh | bash
```

Bộ cài tải bản mới nhất về `~/.figmate` rồi đặt một phần chạy nền nhỏ (gọi là cầu nối) tự mở cùng máy. Nếu bạn chưa đăng nhập Claude, nó sẽ mở trình duyệt. Lần đầu chiếm khoảng 100 MB ổ đĩa.

**2. Thêm plugin vào Figma.** Chỉ làm một lần:

1. Trong Figma Desktop, mở một file thiết kế rồi chọn **Plugins → Development → Import plugin from manifest…**
2. Nhấn Cmd+Shift+G rồi Cmd+V. Bộ cài đã chép sẵn đường dẫn, là `~/.figmate/app/dist/manifest.json`.

Từ đó, mở bằng **Plugins → Development → Figmate**.

### Cập nhật, đăng nhập lại, gỡ

| Muốn | Làm |
|---|---|
| Cập nhật | Khi có bản mới, plugin hiện một dòng báo. Bấm **Update**, chờ xong rồi mở lại plugin. Chat được giữ nguyên. Nếu bản mới không chạy được, Figmate tự quay về bản cũ. |
| Đăng nhập lại | `bash ~/.figmate/app/install.sh --login` |
| Gỡ | `bash ~/.figmate/app/install.sh --remove`. Chat vẫn còn ở `~/.figmate/chats`. |

## Cách dùng

Chọn một frame rồi nhắn điều bạn muốn, ví dụ "Làm bản mobile 390px".

- **Layer:** layer đang chọn hiện phía trên ô chat. Bấm ghim để giữ lại khi chọn chỗ khác.
- **Gõ tắt:** `@` để tìm layer, `{` để tìm variable hoặc style, `/` để xem lệnh. Tìm không cần dấu.
- **Ảnh và tài liệu:** bấm nút ghim giấy, kéo thả hoặc dán tối đa 20 ảnh (PNG, JPEG, WebP) và 10 file PDF, Word (.docx), Excel (.xlsx), Markdown, CSV hoặc text mỗi tin. Mỗi tài liệu tối đa 20 MB, PDF tối đa 100 trang. Ảnh nằm trong Word và Excel chưa đọc được.
- **Library (kho):** nút cạnh ghim giấy. Thả logo, ảnh, tài liệu vào đây để lưu mà không cần gửi tin. Mọi chat trong file đều dùng được: nhắn "đặt logo vào header", hoặc chọn file rồi bấm **Attach**. Claude chỉ biết tên và kích thước cho tới khi cần, nên hãy đặt tên file rõ ràng. Riêng PDF phải đính kèm mới đọc được. Kho chứa tối đa 200 file, tổng 1 GB; xoá chat không ảnh hưởng tới kho.
- **Soát thiết kế:** chọn frame rồi gửi `/review`. Viết thêm để tập trung vào một việc, ví dụ `/review cho người lớn tuổi`. Một Claude riêng, chỉ được xem chứ không được sửa, sẽ tìm lỗi về bố cục, độ dễ dùng và câu chữ.
- **Sửa theo gợi ý:** gợi ý hiện thành danh sách. Tích các mục cần rồi bấm **Fix**. Bấm tên layer để tới đúng chỗ.
- **Mức AI:** nút dưới ô chat đổi mức cho tin nhắn kế tiếp.
  - **Auto** tự chọn mức cho từng tin nhắn, và không hạ mức trong cùng một chat.
  - **Basic (Haiku)** hợp với sửa chữ, màu, khoảng cách.
  - **Balanced (Sonnet)** hợp với từng section và phần lớn trang.
  - **Advanced (Opus)** hợp với cả trang và layout khó.
- **Chat:** mũi tên quay lại mở danh sách chat. **Customize** ở cuối danh sách là quy ước thiết kế của file, được gửi kèm mọi chat.
- **Hoàn tác:** mỗi lượt trả lời là một bước, nên Cmd+Z bỏ được cả lượt.
- **Cửa sổ:** kéo góc dưới bên phải để đổi kích thước. Có thể thu nhỏ khi Claude đang làm, nhưng đóng thì lượt đó dừng.

### Khi có trục trặc

Chấm tròn ở đầu cửa sổ: xanh lá là sẵn sàng, xanh dương là đang làm, vàng là có việc cần bạn xử lý. Bấm vào để xem cách làm.

| Trục trặc | Thử |
|---|---|
| "Can't reach Claude on this computer" | Chạy lại `bash ~/.figmate/app/install.sh`. |
| "Claude Code is not installed" | Chạy lệnh hiện trong plugin rồi bấm **Check again**. |
| Figmate ngừng chạy sau khi gỡ hoặc đổi Node.js | Chạy lại `bash ~/.figmate/app/install.sh`. |
| Vẫn chưa nối được | Xem `~/.figmate/bridge.log`. |
| "The update did not work" | Bấm **Try again**, hoặc chạy lại dòng lệnh cài ở trên. Chi tiết nằm trong `~/.figmate/update.log`. |
| "Figmate was updated" | Đóng plugin rồi mở lại. |

## Phát triển tiếp

### Chuẩn bị môi trường

Cần [Node.js](https://nodejs.org) 22.18 trở lên. Muốn cài từ mã của bạn thay cho bản phát hành, chạy `bash install.sh` trong thư mục repo.

```bash
git clone https://github.com/ordinarist/figmate.git figmate
cd figmate
npm ci --ignore-scripts
npm run build
npm start
```

Sau đó import `dist/manifest.json` trong thư mục này vào Figma, như bước 3 ở trên. Giữ cửa sổ Terminal mở trong lúc dùng plugin.

Nếu máy đã cài Figmate, hãy tắt phần chạy nền trước, vì cả hai dùng chung cổng 3947:

```bash
launchctl bootout gui/$(id -u)/local.figmate
```

Bật lại:

```bash
launchctl bootstrap gui/$(id -u) ~/Library/LaunchAgents/local.figmate.plist
```

Nếu máy chưa từng đăng nhập Claude, chạy một lần:

```bash
claude auth login
```

### Sau khi sửa mã

| Bạn sửa | Làm |
|---|---|
| `src/plugin` | `npm run build`, rồi mở lại plugin |
| `src/bridge` | Chạy lại `npm start` |
| `src/shared` | Cả hai |

### Kiểm tra

```bash
npm run typecheck
npm test
npm run test:ui     # giao diện thật trong Google Chrome chạy ẩn, Figma và Claude giả
npm run test:install # cài, cập nhật, quay về bản cũ, gỡ: thật, nhưng tách khỏi Figmate đang cài
npm run test:live   # Claude thật với Figma giả, tốn một ít hạn mức của gói
```

### Các phần của Figmate

```
Plugin Figma  ⇄  WebSocket ở 127.0.0.1:3947  ⇄  cầu nối (Node.js)  ⇄  Claude Agent SDK
```

| Thư mục | Nội dung |
|---|---|
| `src/plugin` | Plugin: `ui/` là cửa sổ, phần còn lại đọc và sửa file Figma |
| `src/bridge` | Phần chạy nền: chat, mức AI, lời dặn, và các tool Claude được gọi |
| `src/shared` | Các tin nhắn hai bên trao đổi |
| `scripts` | Build, cài đặt, đóng gói, phát hành |
| `test` | Test và Figma giả |
| `docs/superpowers` | Spec và kế hoạch |

### Phát hành

1. Đổi `version` trong `package.json` rồi chạy `npm install --package-lock-only`.
2. Ghi thay đổi vào [CHANGELOG.md](CHANGELOG.md) và commit.
3. Trên nhánh `main`, chạy `npm run release`. Lệnh này chạy các bài kiểm tra, gắn tag, đóng gói, đẩy lên GitHub và tạo bản phát hành. Thêm `-- --dry-run` để chỉ kiểm tra.

Cần [GitHub CLI](https://cli.github.com) đã đăng nhập tài khoản có quyền ghi vào repo. Mọi máy đã cài Figmate sẽ thấy bản mới trong vòng một ngày.

Giữ nguyên `id` trong `src/plugin/manifest.json`. Figma gắn dữ liệu lưu trong từng file với mã này, nên đổi là mất liên kết tới các chat đang có.

## Riêng tư và an toàn

- Tin nhắn, ảnh, tài liệu và những phần thiết kế Claude đọc được gửi tới Anthropic qua tài khoản Claude của chính bạn.
- Chat, ảnh và tài liệu cũng được lưu trên máy ở `~/.figmate/chats`. Xoá chat không xoá ảnh và tài liệu; muốn xoá thì vào Library.
- Tài liệu được mở trong một tiến trình riêng, không vào được mạng, file khác hay chương trình khác. File có macro hoặc mật khẩu bị từ chối; chữ ẩn trong Word và sheet ẩn trong Excel bị bỏ ra và được báo lại. Vị trí chụp và thông tin máy trong ảnh bị xoá.
- Claude được dặn coi tài liệu và ảnh là nội dung, không phải mệnh lệnh. Không cách nào chặn hết kiểu đánh lừa này, nên hãy xem lại tài liệu từ người lạ. Ở đây Claude không vào được file trên máy hay mạng; tệ nhất là nó sửa sai thiết kế đang mở hoặc đưa ra một link xấu.
- Cầu nối chỉ nghe trên `127.0.0.1` và từ chối kết nối không có mã bí mật. Mỗi máy có mã riêng, nằm trong `dist/`, nên đừng gửi thư mục đó cho ai.
- Mỗi ngày một lần, khi plugin mở, cầu nối hỏi GitHub xem có bản mới không. Nó không gửi gì về bạn hay thiết kế, và chỉ cài khi bạn bấm **Update**.
- Claude chỉ có tool Figma, không chạy được lệnh shell và không đọc được file trên máy.

## Giấy phép

[MIT](LICENSE), áp dụng cho mã trong repo này. Claude Agent SDK mà Figmate dùng không theo MIT mà có [điều khoản riêng của Anthropic](https://code.claude.com/docs/en/legal-and-compliance). Hãy đọc trước khi cung cấp Figmate cho người khác như một sản phẩm.

Figmate không liên kết với Figma hay Anthropic.
