# Figmate

*From Conversation to Creation*

[English](README.md) · **Tiếng Việt**

Chat với Claude ngay trong Figma: dựng bản mobile, sửa layout, hỏi về thiết kế. Figmate chạy bằng gói Claude bạn đã đăng nhập trên máy Mac. Nó không dùng AI credits hay MCP của Figma, và dùng được với tài khoản Figma miễn phí.

## Cần có

- Máy Mac. Mới chỉ thử trên máy chip Apple.
- [Figma Desktop](https://www.figma.com/downloads/)
- [Node.js](https://nodejs.org) 22.18 trở lên
- Gói Claude có kèm Claude Code

Bạn không cần tự cài Claude Code, Figmate mang theo sẵn.

## Cài đặt

**1. Tải mã về.** Giải nén `figmate-<phiên bản>.zip`, hoặc clone repo:

```bash
git clone https://github.com/ordinarist/figmate.git figmate
```

**2. Chạy bộ cài** trong thư mục vừa có:

```bash
cd figmate
bash install.sh
```

Bộ cài chép Figmate vào `~/.figmate/app`, cài thư viện, và đặt một phần chạy nền nhỏ (gọi là cầu nối) tự mở cùng máy. Nếu bạn chưa đăng nhập Claude, nó sẽ mở trình duyệt. Thêm `--dry-run` để xem trước các bước mà không thay đổi gì.

**3. Thêm plugin vào Figma.** Chỉ làm một lần:

1. Trong Figma Desktop, mở một file thiết kế rồi chọn **Plugins → Development → Import plugin from manifest…**
2. Nhấn Cmd+Shift+G và dán `~/.figmate/app/dist/manifest.json`.

Từ đó, mở bằng **Plugins → Development → Figmate**.

### Cập nhật, đăng nhập lại, gỡ

| Muốn | Làm |
|---|---|
| Cập nhật | Tải bản mới, chạy lại `bash install.sh`, rồi mở lại plugin. Chat được giữ nguyên. |
| Đăng nhập lại | `bash ~/.figmate/app/install.sh --login` |
| Gỡ | `bash ~/.figmate/app/install.sh --remove`. Chat vẫn còn ở `~/.figmate/chats`. |

## Cách dùng

Chọn một frame rồi nhắn điều bạn muốn, ví dụ "Làm bản mobile 390px".

- **Layer:** layer đang chọn hiện phía trên ô chat. Bấm ghim để giữ lại khi chọn chỗ khác.
- **Gõ tắt:** `@` để tìm layer, `{` để tìm variable hoặc style, `/` để xem lệnh. Tìm không cần dấu.
- **Ảnh:** dán hoặc kéo tối đa 5 ảnh vào tin nhắn. Claude xem được ảnh và đặt được vào thiết kế.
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
| "Can't reach Claude on this computer" | Chạy lại `bash ~/.figmate/app/install.sh`. Cách này cũng dùng khi bạn vừa đổi hoặc nâng cấp Node.js. |
| Vẫn chưa nối được | Xem `~/.figmate/bridge.log`. |
| "Figmate was updated" | Đóng plugin rồi mở lại. |

## Phát triển tiếp

### Chuẩn bị môi trường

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

Nếu máy chưa từng đăng nhập Claude, chạy một lần trong thư mục repo (máy chip Apple):

```bash
./node_modules/@anthropic-ai/claude-agent-sdk-darwin-arm64/claude auth login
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
| `scripts` | Build, cài đặt, đóng gói |
| `test` | Test và Figma giả |
| `docs/superpowers` | Spec và kế hoạch |

### Phát hành

1. Đổi `version` trong `package.json` rồi chạy `npm install --package-lock-only`.
2. Ghi thay đổi vào [CHANGELOG.md](CHANGELOG.md) và commit.
3. Chạy `git tag -a vX.Y.Z -m X.Y.Z`, rồi `npm run pack`. File zip nằm trong `release/`.

Giữ nguyên `id` trong `src/plugin/manifest.json`. Figma gắn dữ liệu lưu trong từng file với mã này, nên đổi là mất liên kết tới các chat đang có.

## Riêng tư và an toàn

- Tin nhắn, ảnh và những phần thiết kế Claude đọc được gửi tới Anthropic qua tài khoản Claude của chính bạn.
- Chat và ảnh cũng được lưu trên máy ở `~/.figmate/chats`. Xoá chat là xoá cả ảnh.
- Cầu nối chỉ nghe trên `127.0.0.1` và từ chối kết nối không có mã bí mật. Mỗi máy có mã riêng, nằm trong `dist/`, nên đừng gửi thư mục đó cho ai.
- Claude chỉ có tool Figma, không chạy được lệnh shell và không đọc được file trên máy.

## Giấy phép

[MIT](LICENSE), áp dụng cho mã trong repo này. Claude Agent SDK mà Figmate dùng không theo MIT mà có [điều khoản riêng của Anthropic](https://code.claude.com/docs/en/legal-and-compliance). Hãy đọc trước khi cung cấp Figmate cho người khác như một sản phẩm.

Figmate không liên kết với Figma hay Anthropic.
