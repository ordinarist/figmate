# Cài đặt và cập nhật dễ hơn (0.3.0)

**Vì sao:** cài mới phải tự lo Node.js, tải và giải nén; cập nhật phải làm lại gần hết; cầu nối hỏng khi Node của máy đổi.

**Mục tiêu:** cài bằng một dòng lệnh, cập nhật bằng một nút, phát hành bằng một lệnh. Không làm: tự cập nhật ngầm, bản cho Windows, ứng dụng `.pkg`.

## Các hướng đã cân nhắc

1. **Một dòng lệnh + nút Update (đã chọn).** Không tốn phí, dùng lại bộ cài đang có.
2. `.pkg` bấm đúp: cần Apple Developer 99 USD/năm, vẫn phải tự làm phần cập nhật.
3. Homebrew: phải cài thêm Homebrew, cập nhật vẫn cần Terminal.

## Thiết kế

- **`install.sh` dùng cho cả hai cách.** Đứng cạnh mã thì cài từ mã đó. Chạy qua `curl … | bash`, hoặc có `--update X.Y.Z`, thì tải `figmate.zip` từ GitHub Releases rồi chạy `install.sh` trong đó. Toàn bộ nằm trong một hàm gọi ở dòng cuối, nên tải dở thì không chạy gì.
- **Node riêng** ở `~/.figmate/node/<phiên bản>`. Phiên bản và SHA-256 ghi cứng trong `install.sh`. Bản Node cũ chỉ bị xoá khi bản mới đã chạy được.
- **Quay về bản cũ:** giữ `app.old` và file tự chạy cũ tới khi cầu nối mới trả lời đúng phiên bản. Không được thì đặt lại cả hai.
- **Kiểm tra bản mới:** cầu nối hỏi GitHub nhiều nhất một lần mỗi ngày, lúc plugin mở, hoặc khi bấm "Check again". Không gửi gì về người dùng. Lỗi mạng thì im lặng. Chỉ cầu nối chạy từ `~/.figmate/app` mới đề nghị cập nhật, bản đang phát triển thì không.
- **Khi bấm Update:** từ chối nếu có lượt đang chạy ở bất kỳ file nào; trong lúc cập nhật không nhận tin nhắn mới. Bộ cài chạy tách khỏi cầu nối, vì nó sẽ thay cầu nối. Nhật ký ở `~/.figmate/update.log`.
- **Phiên bản do cầu nối quyết định**, plugin chỉ gửi "update", không gửi được phiên bản hay địa chỉ.
- **`npm run release`:** kiểm tra, gắn tag, đóng gói, đẩy lên GitHub và tạo Release với ghi chú lấy từ `CHANGELOG.md`.

**Tin cậy:** ai ghi được vào repo GitHub thì đưa được mã vào các máy bấm Update. Vì vậy cập nhật luôn cần người bấm.
