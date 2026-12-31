"""Art assets của một dự án: sổ đăng ký các HÌNH VẼ BẰNG CODE dùng lại được (nhân vật, bàn tay, thẻ, nhãn…) để xem động trên trang Art assets
và để máy dựng gọi lại thay vì tự vẽ mới mỗi bài.

File: projects/<pid>/assets.json → {"items": [{id, name, group, call, code, bg, note}]}
  call : một dòng mẫu gọi hàm (đưa vào prompt dựng và nút "Chép lệnh gọi")
  code : thân hàm JS chạy với biến t (giây), vẽ quanh tâm (0,0) trong ô 400×400 · dùng mọi hàm của bộ vẽ dự án
Bộ vẽ nạp theo project.json → film.lib + film.libs (file thật nằm ở projects/<pid>/lib-*.js, bản chạy ở data/).
"""
from __future__ import annotations

import json
import re
import shutil
import time

import project as PRJ

GROUPS = ["Nhân vật", "Bàn tay", "Khối + thẻ", "Chữ + nhãn", "Biểu tượng", "Thương hiệu", "Khác"]


def _file(pid: str):
    return PRJ.PROJECTS / pid / "assets.json"


def libs(pid: str) -> list[str]:
    fc = PRJ.load(pid).get("film") or {}
    out = ["lib.js"]
    for n in [fc.get("lib") or "lib.js", *(fc.get("libs") or [])]:
        if n not in out:
            out.append(n)
    return out


def load(pid: str) -> dict:
    try:
        d = json.loads(_file(pid).read_text())
    except Exception:
        d = {}
    d.setdefault("items", [])
    return d


def state(pid: str) -> dict:
    d = load(pid)
    return {"items": d["items"], "libs": libs(pid), "groups": GROUPS, "project": PRJ.load(pid).get("name") or pid, "file": str(_file(pid))}


def save_item(pid: str, it: dict) -> dict:
    name = str(it.get("name") or "").strip()
    code = str(it.get("code") or "").strip()
    if not name or not code:
        raise ValueError("Cần tên và đoạn code vẽ")
    d = load(pid)
    iid = str(it.get("id") or "").strip() or re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-") or f"a{int(time.time())}"
    row = {"id": iid, "name": name[:60], "group": it.get("group") if it.get("group") in GROUPS else "Khác", "call": str(it.get("call") or "").strip()[:300],
           "code": code[:6000], "bg": str(it.get("bg") or "#f4f4f0")[:20], "note": str(it.get("note") or "").strip()[:300]}
    for i, x in enumerate(d["items"]):
        if x["id"] == iid:
            d["items"][i] = row
            break
    else:
        d["items"].append(row)
    _file(pid).write_text(json.dumps(d, ensure_ascii=False, indent=1))
    return row


def del_item(pid: str, iid: str) -> None:
    f = _file(pid)
    if not f.exists():
        return
    tr = PRJ.ROOT / "data" / ".trash" / f"assets-{pid}"
    tr.mkdir(parents=True, exist_ok=True)
    shutil.copy2(f, tr / f"assets-{int(time.time())}.json")   # giữ bản trước khi gỡ
    d = load(pid)
    d["items"] = [x for x in d["items"] if x["id"] != iid]
    f.write_text(json.dumps(d, ensure_ascii=False, indent=1))


def note(pid: str) -> str:
    """Đoạn chèn vào prompt dựng: danh sách asset đã đăng ký kèm mẫu gọi."""
    its = [x for x in load(pid)["items"] if x.get("call")]
    if not its:
        return ""
    L = ["", "", f"ART ASSETS ĐÃ ĐĂNG KÝ của dự án ({_file(pid)}): đây là hình dùng CHUNG cho mọi bài. Cần thứ nào thì GỌI đúng hàm dưới đây, "
         "KHÔNG tự vẽ lại một phiên bản khác (nhân vật, bàn tay, thẻ, nhãn phải giống nhau giữa các bài). Thiếu hình thì mới vẽ thêm, cùng nét với bộ này:"]
    for g in GROUPS:
        for x in its:
            if x.get("group") == g:
                L.append(f"- [{g}] {x['name']}: {x['call']}" + (f"  · {x['note']}" if x.get("note") else ""))
    return "\n".join(L) + "\n"
