"""Chạy LLM CLI không tương tác, 2 chế độ quyền:
- read: chỉ đọc file (phân tích câu chuyện, gợi ý ý tưởng) → trả stdout.
- edit: đọc/ghi file trong thư mục reel, KHÔNG chạy lệnh shell (viết film.html, sfx.txt, sửa theo góp ý).
Thêm CLI mới: thêm 1 preset vào PRESETS."""
from __future__ import annotations

import shutil
import subprocess
from pathlib import Path


CLI_DIR = Path(__file__).resolve().parent.parent / "data" / "ai-cli"   # công cụ app tự cài (Codex), không đụng npm toàn máy


def _exe(name: str) -> str:
    own = CLI_DIR / "node_modules/.bin" / name
    return shutil.which(name) or (str(own) if own.is_file() else str(Path.home() / ".local/bin" / name))


def _claude(mode, prompt, cwd, dirs):
    add = [x for d in dirs for x in ("--add-dir", str(d))]
    if mode == "web":   # đọc file + tìm và đọc trang web (research có nguồn), không ghi, không shell
        return [_exe("claude"), "-p", prompt, "--allowedTools", "Read,WebSearch,WebFetch", "--disallowedTools", "Bash,Write,Edit", *add]
    if mode == "read":
        return [_exe("claude"), "-p", prompt, "--allowedTools", "Read", "--disallowedTools", "Bash,Write,Edit", *add]
    return [_exe("claude"), "-p", prompt, "--permission-mode", "acceptEdits",
            "--allowedTools", "Read,Write,Edit,Glob,Grep", "--disallowedTools", "Bash", *add]


def _gemini(mode, prompt, cwd, dirs):
    inc = [x for d in dirs for x in ("--include-directories", str(d))]
    # plan = chỉ đọc; auto_edit = tự duyệt sửa file, lệnh shell vẫn cần duyệt → headless thì bị từ chối
    return [_exe("gemini"), "-p", prompt, "--approval-mode", "plan" if mode in ("read", "web") else "auto_edit", *inc]


def _codex(mode, prompt, cwd, dirs):
    # chưa kiểm trên máy này (chưa cài codex). workspace-write vẫn cho chạy lệnh trong sandbox của thư mục.
    return [_exe("codex"), "exec", "--skip-git-repo-check", "-C", str(cwd),
            "--sandbox", "read-only" if mode in ("read", "web") else "workspace-write", prompt]


PRESETS = {"claude": _claude, "gemini": _gemini, "codex": _codex}


def cmd(cli: str, mode: str, prompt: str, cwd: Path, dirs: list[Path]) -> list[str]:
    if cli not in PRESETS:
        raise ValueError(f"LLM CLI chưa hỗ trợ: {cli} (có: {', '.join(PRESETS)})")
    return PRESETS[cli](mode, prompt, cwd, dirs)


def ask(cli: str, prompt: str, cwd: Path, dirs: list[Path], timeout: int = 300, web: bool = False) -> subprocess.CompletedProcess:
    """Chế độ read: trả kết quả (stdout). web=True: cho thêm tìm và đọc trang web (claude: WebSearch, WebFetch)."""
    return subprocess.run(cmd(cli, "web" if web else "read", prompt, cwd, dirs), cwd=str(cwd), capture_output=True, text=True,
                          timeout=timeout, stdin=subprocess.DEVNULL)


def start_edit(cli: str, prompt: str, cwd: Path, dirs: list[Path], log) -> subprocess.Popen:
    """Chế độ edit: chạy nền, ghi log."""
    return subprocess.Popen(cmd(cli, "edit", prompt, cwd, dirs), cwd=str(cwd), stdout=log,
                            stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL)
