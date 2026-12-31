"""Eval máy soát: đo máy báo ĐÚNG tới đâu trước khi tin nó.

    .venv/bin/python tools/gate_eval.py            # chạy bộ mẫu có đáp án + tổng hợp nhãn anh gắn khi duyệt
    .venv/bin/python tools/gate_eval.py -v         # in từng ca sai

Hai nguồn đáp án:
1. resources/eval/zh_check_cases.jsonl: ca soạn tay {kind: pinyin|gloss, han, val, expect: ok|sai, note}.
   Sửa tools/zh_check.py thì chạy file này trước và sau; số "báo đúng" / "bắt được" tụt thì không giữ bản sửa.
2. data/eval/labels.jsonl: nhãn tự ghi khi anh duyệt (tick "không cần sửa" = báo nhầm · Điều chỉnh / tick chưa chắc = lỗi thật).
Báo đúng (precision) = trong các điểm máy báo, bao nhiêu là lỗi thật. Bắt được (recall) = trong các lỗi thật, máy báo bao nhiêu.
"""
from __future__ import annotations

import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "tools"))
CASES = ROOT / "resources/eval/zh_check_cases.jsonl"
LABELS = ROOT / "data/eval/labels.jsonl"


def group(text: str) -> str:
    """Nhóm của 1 điểm soát theo chữ đầu dòng: Vùng an toàn / Nhịp đọc / Thanh điệu / Lời đọc / Chữ / Chữ nhiễu."""
    m = re.match(r"([^:(]+)", text or "")
    return (m.group(1).strip() if m else "Khác") or "Khác"


def pct(a: int, b: int) -> str:
    return f"{100 * a / b:.0f}%" if b else "—"


def run_cases(verbose: bool = False) -> dict:
    import zh_check
    rows = [json.loads(x) for x in CASES.read_text().splitlines() if x.strip()]
    st = defaultdict(Counter)
    for r in rows:
        got = zh_check.check_pinyin(r["han"], r["val"]) if r["kind"] == "pinyin" else zh_check.check_gloss(r["han"], r["val"])
        flag, real = bool(got), r["expect"] == "sai"
        k = ("tp" if real else "fp") if flag else ("fn" if real else "tn")
        st[r["kind"]][k] += 1
        if verbose and k in ("fp", "fn"):
            print(f"  {'BÁO NHẦM' if k == 'fp' else 'BỎ SÓT '} [{r['kind']}] {r['han']} \"{r['val']}\" · {r.get('note', '')}")
    out = {}
    for kind, c in st.items():
        out[kind] = {"precision": c["tp"] / (c["tp"] + c["fp"]) if c["tp"] + c["fp"] else None,
                     "recall": c["tp"] / (c["tp"] + c["fn"]) if c["tp"] + c["fn"] else None, **{k: c[k] for k in ("tp", "fp", "fn", "tn")}}
    return out


def labels_summary(pid: str | None = None, since: float = 0) -> dict:
    """Nhãn mới nhất của mỗi điểm (key + câu báo) → báo đúng theo nhóm + số lỗi máy bỏ sót."""
    if not LABELS.exists():
        return {"groups": {}, "miss": 0, "n": 0}
    last = {}
    for ln in LABELS.read_text().splitlines():
        try:
            x = json.loads(ln)
        except Exception:
            continue
        if (pid and x.get("pid") != pid) or x.get("t", 0) < since:
            continue
        last[(x.get("key"), x.get("text"))] = x
    g = defaultdict(Counter)
    miss = 0
    for x in last.values():
        if x.get("label") == "miss":
            miss += 1
        elif x.get("label") in ("tp", "fp"):
            g[group(x.get("text", ""))][x["label"]] += 1
    groups = {k: {"tp": c["tp"], "fp": c["fp"], "precision": c["tp"] / (c["tp"] + c["fp"]) if c["tp"] + c["fp"] else None} for k, c in g.items()}
    tp, fp = sum(c["tp"] for c in g.values()), sum(c["fp"] for c in g.values())
    return {"groups": groups, "miss": miss, "n": tp + fp, "precision": tp / (tp + fp) if tp + fp else None}


def main() -> None:
    v = "-v" in sys.argv
    print("1 · Bộ mẫu có đáp án (resources/eval/zh_check_cases.jsonl)")
    for kind, r in run_cases(v).items():
        print(f"   {kind:7s} báo đúng {pct(r['tp'], r['tp'] + r['fp']):>5}   bắt được {pct(r['tp'], r['tp'] + r['fn']):>5}   "
              f"(lỗi thật bắt được {r['tp']} · báo nhầm {r['fp']} · bỏ sót {r['fn']} · đúng là ổn {r['tn']})")
    s = labels_summary()
    print(f"\n2 · Nhãn anh gắn khi duyệt (data/eval/labels.jsonl): {s['n']} điểm đã có nhãn · máy bỏ sót {s['miss']}")
    for k, r in sorted(s["groups"].items()):
        print(f"   {k:14s} báo đúng {pct(r['tp'], r['tp'] + r['fp']):>5}   ({r['tp']} thật · {r['fp']} nhầm)")


if __name__ == "__main__":
    main()
