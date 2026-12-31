#!/bin/zsh
# Bấm đúp 1 lần: Terminal tự mở, cài công cụ nền, bật Growth Engine, mở trang Bắt đầu và chạy tiếp hết phần còn lại.
# Bấm lại lúc nào cũng được: có rồi thì bỏ qua.
cd "$(dirname "$0")" || exit 1
R="$PWD"; L=com.growthengine.serve; P="$HOME/Library/LaunchAgents/$L.plist"; U=http://127.0.0.1:8765
export PATH="$HOME/.local/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
buoc(){ print -P "\n%B── $1%b" }
hong(){ print -P "\n%F{red}✗ $1%f\nChụp màn hình này gửi cho người hỗ trợ, rồi bấm đúp file này để chạy lại."; exit 1 }
[[ "$(uname -m)" == arm64 ]] || hong "Cần Mac chip Apple (M1 trở lên)."

buoc "1/4 Công cụ nền"
if ! command -v brew >/dev/null; then
  echo "Máy chưa có Homebrew. macOS sẽ hỏi mật khẩu máy 1 lần (gõ không hiện chữ là bình thường)."
  sudo -v || hong "Chưa có mật khẩu máy."
  NONINTERACTIVE=1 /bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/Homebrew/install/HEAD/install.sh)" || hong "Không cài được Homebrew."
fi
T=()
for x in ffmpeg:ffmpeg node:node uv:uv yt-dlp:yt-dlp rubberband:rubberband; do command -v ${x%%:*} >/dev/null || T+=(${x##*:}); done
(( $#T )) && { brew install $T || hong "Không cài được: $T" }
[[ -d "/Applications/Google Chrome.app" ]] || brew install --cask google-chrome || hong "Không cài được Google Chrome."
echo "✓ Đủ"

buoc "2/4 Growth Engine"
[[ -x .venv/bin/python ]] || uv venv --python 3.12 .venv || hong "Không tạo được môi trường Python."
uv pip install --quiet --python .venv/bin/python -r resources/goi/base.txt || hong "Không cài được thư viện Python."
[[ -x web/node_modules/.bin/vite ]] || npm ci --prefix web --no-audit --no-fund || hong "Không cài được giao diện."
echo "✓ Đủ"

buoc "3/4 Bật máy chủ"
if ! curl -fs "$U/api/cai" >/dev/null; then
  if [[ ! -f "$P" ]]; then
    mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
    .venv/bin/python - "$R" "$P" <<'PY' || hong "Không ghi được cấu hình tự bật."
import plistlib, sys
from pathlib import Path
r, p, h = sys.argv[1], Path(sys.argv[2]), Path.home()
log = str(h / "Library/Logs/growth-engine-serve.log")
p.write_bytes(plistlib.dumps({"Label": "com.growthengine.serve", "ProgramArguments": [f"{r}/.venv/bin/python", f"{r}/radar.py", "serve"], "WorkingDirectory": r,
    "EnvironmentVariables": {"RR_NO_OPEN": "1", "PATH": f"{h}/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"},
    "RunAtLoad": True, "StandardOutPath": log, "StandardErrorPath": log}))
PY
  fi
  launchctl bootstrap "gui/$(id -u)" "$P" 2>/dev/null || launchctl kickstart "gui/$(id -u)/$L"
  for i in {1..60}; do curl -fs "$U/api/cai" >/dev/null && break; sleep 1; done
  curl -fs "$U/api/cai" >/dev/null || hong "Máy chủ chưa lên. Nhật ký: ~/Library/Logs/growth-engine-serve.log"
fi
echo "✓ Đang chạy"

buoc "4/4 Kết nối Claude và cài công nghệ"
curl -fs -X POST -d '{}' "$U/api/cai_chay" >/dev/null || hong "Không bật được bước cài."
for i in {1..40}; do curl -fs "$U/app/batdau" >/dev/null && break; sleep 1; done
open "$U/app/batdau"
echo "✓ Trang Bắt đầu đã mở, máy tự chạy tiếp ở đó. Đóng cửa sổ này được."
