#!/bin/bash
# Cài hoặc cập nhật Figmate trên máy Mac này.
#   curl -fsSL https://raw.githubusercontent.com/ordinarist/figmate/main/install.sh | bash
# Trong thư mục mã:  bash install.sh [--login | --remove | --dry-run | --update X.Y.Z]
set -euo pipefail

REPO=https://github.com/ordinarist/figmate
NODE_DIST=https://nodejs.org/dist
# Đổi NODE thì lấy hai mã SHA-256 mới ở https://nodejs.org/dist/<phiên bản>/SHASUMS256.txt
NODE=v24.24.0
NODE_ARM64=a729e07b7a04780eaf657544ab0a6d6c25a64a06f835cbc4caf50d9fe4126e14
NODE_X64=584e8ea7a28ae61bd74d550c23883026b6febf7c0def35588a0ff62128875272
PLACES="$HOME/.local/bin /opt/homebrew/bin /usr/local/bin"
SELF="${BASH_SOURCE[0]:-}" # trống khi chạy qua curl | bash
TMP=""

stop() { echo "$1" >&2; exit 1; }
download() { curl -fsSL --proto "=https" --retry 3 --connect-timeout 20 -o "$2" "$1"; }

# Tải một bản phát hành rồi chạy bộ cài nằm trong đó.
from_release() {
  local path="$1"; shift
  TMP="$(mktemp -d)"
  echo "Đang tải Figmate…"
  download "$REPO/releases/$path/figmate.zip" "$TMP/figmate.zip" || stop "Không tải được Figmate. Kiểm tra mạng rồi thử lại."
  unzip -q "$TMP/figmate.zip" -d "$TMP/app" || stop "File tải về bị hỏng. Thử lại lần nữa."
  local found=("$TMP"/app/*/install.sh)
  [ -f "${found[0]}" ] || stop "File tải về không phải Figmate."
  # Qua curl | bash thì đầu vào là chính script này, còn bước đăng nhập cần bàn phím.
  if (: </dev/tty) 2>/dev/null; then /bin/bash "${found[0]}" "$@" </dev/tty; else /bin/bash "${found[0]}" "$@" </dev/null; fi
}

node_ok() { [ -x "$1" ] && "$1" -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 18) ? 0 : 1)' 2>/dev/null; }

# Node.js có sẵn trên máy. Chỗ cố định trước, vì đường dẫn của nvm đổi theo phiên bản.
machine_node() {
  while IFS= read -r node; do
    case "$node" in "$HOME"/.figmate/*) continue ;; esac
    if node_ok "$node"; then return; fi
  done < <(for dir in $PLACES; do echo "$dir/node"; done; type -aP node || true)
  return 1
}

# Bản đã tải cho Figmate từ trước.
own_node() {
  while IFS= read -r node; do
    if node_ok "$node"; then return; fi
  done < <(ls -d "$HOME"/.figmate/node/v*/bin/node 2>/dev/null || true)
  return 1
}

find_node() {
  if machine_node || own_node; then return; fi
  local answer=""
  echo "Figmate cần Node.js 22.18 trở lên, máy này chưa có."
  printf "Tải một bản riêng cho Figmate (khoảng 50 MB, không đụng tới máy)? [y/N] "
  read -r answer || true
  echo
  case "$answer" in
    y | Y | yes | co | có) download_node ;;
    *) stop "Đã dừng, chưa cài gì. Cài Node.js ở https://nodejs.org rồi chạy lại lệnh này." ;;
  esac
}

download_node() {
  local home="$HOME/.figmate" arch=x64 sum="$NODE_X64"
  node="$home/node/$NODE/bin/node"
  if [ "$(/usr/sbin/sysctl -in hw.optional.arm64 2>/dev/null)" = 1 ]; then arch=arm64 sum="$NODE_ARM64"; fi
  mkdir -p -m 700 "$home"
  mkdir -p "$home/node"
  TMP="$(mktemp -d "$home/node/.new.XXXXXX")"
  echo "Đang tải Node.js $NODE cho riêng Figmate (khoảng 50 MB)…"
  download "$NODE_DIST/$NODE/node-$NODE-darwin-$arch.tar.gz" "$TMP/node.tar.gz" || stop "Không tải được Node.js. Kiểm tra mạng rồi thử lại."
  echo "$sum  $TMP/node.tar.gz" | shasum -a 256 -c - >/dev/null 2>&1 || stop "File Node.js tải về không đúng bản gốc nên đã dừng. Thử lại lần nữa."
  mkdir "$TMP/node"
  tar -xzf "$TMP/node.tar.gz" -C "$TMP/node" --strip-components 1 --exclude '*/include' --exclude '*/share'
  node_ok "$TMP/node/bin/node" || stop "Node.js tải về không chạy được trên máy này."
  rm -rf "${home:?}/node/$NODE"
  mv "$TMP/node" "$home/node/$NODE"
  rm -rf "$TMP"
}

main() {
  trap '[ -z "$TMP" ] || rm -rf "$TMP"' EXIT
  [ "$(uname)" = Darwin ] || stop "Bộ cài này chỉ dành cho macOS."
  if [ "${1:-}" = --update ]; then
    [[ "${2:-}" =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || stop "Cần số phiên bản, ví dụ: --update 1.2.3"
    from_release "download/v$2" --quiet
    return
  fi
  local here=""
  if [ -f "$SELF" ]; then here="$(cd "$(dirname "$SELF")" && pwd)"; fi
  if [ -z "$here" ] || [ ! -f "$here/scripts/install.mjs" ]; then
    from_release latest/download "$@"
    return
  fi
  local node=""
  case " $* " in
    *" --dry-run "* | *" --remove "* | *" --login "*) machine_node || own_node || stop "Máy chưa có Node.js 22.18 trở lên. Cài ở https://nodejs.org rồi chạy lại." ;;
    *) find_node ;;
  esac
  FIGMATE_NODE="$node" "$node" "$here/scripts/install.mjs" "$@"
}

main "$@"
