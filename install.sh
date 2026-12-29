#!/bin/bash
# Cài Figmate trên máy Mac này.  bash install.sh [--login | --remove | --dry-run]
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
node=""
while IFS= read -r n; do
  if [ -x "$n" ] && "$n" -e 'const [a, b] = process.versions.node.split(".").map(Number); process.exit(a > 22 || (a === 22 && b >= 18) ? 0 : 1)' 2>/dev/null; then node="$n"; break; fi
done < <(type -aP node; echo /opt/homebrew/bin/node; echo /usr/local/bin/node)
if [ -z "$node" ]; then
  echo "Cần Node.js 22.18 trở lên. Tải bản LTS ở https://nodejs.org, cài xong thì chạy lại lệnh này." >&2
  exit 1
fi
exec "$node" "$here/scripts/install.mjs" "$@"
