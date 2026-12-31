"""Bộ não chung cho các agent Pydantic AI: gọi Claude Code CLI (21/12/2026, tách khỏi Xưởng Sản Xuất).
Dùng: Agent(FunctionModel(nao.brain, model_name="claude-code"), …)"""
from __future__ import annotations

import json
import re
import subprocess
import uuid
from pathlib import Path

from pydantic_ai.messages import (ModelResponse, RetryPromptPart, SystemPromptPart, TextPart, ToolCallPart,
                                  ToolReturnPart, UserPromptPart)
from pydantic_ai.models.function import AgentInfo

ROOT = Path(__file__).resolve().parent.parent


def _txt(c, lim=7000) -> str:
    s = c if isinstance(c, str) else json.dumps(c, ensure_ascii=False, default=str)
    return s if len(s) <= lim else s[:lim] + f"\n…(cắt bớt {len(s) - lim} ký tự)"


def _prompt(messages, info: AgentInfo) -> str:
    out = []
    for m in messages:
        for p in m.parts:
            if isinstance(p, SystemPromptPart):
                out.append(f"[HỆ THỐNG]\n{p.content}")
            elif isinstance(p, UserPromptPart):
                out.append(f"[ANH TÍN]\n{p.content if isinstance(p.content, str) else _txt(p.content)}")
            elif isinstance(p, ToolReturnPart):
                out.append(f"[KẾT QUẢ CÔNG CỤ {p.tool_name}]\n{_txt(p.content)}")
            elif isinstance(p, RetryPromptPart):
                out.append(f"[LỖI, LÀM LẠI{' · ' + p.tool_name if p.tool_name else ''}]\n{_txt(p.content, 2500)}")
            elif isinstance(p, ToolCallPart):
                out.append(f"[BẠN GỌI {p.tool_name}]\n{_txt(p.args, 2500)}")
            elif isinstance(p, TextPart):
                out.append(f"[BẠN]\n{p.content}")
    tools = [*info.function_tools, *info.output_tools]
    spec = "\n\n".join(f"- {t.name}: {t.description or ''}\n  tham số (JSON schema): {json.dumps(t.parameters_json_schema, ensure_ascii=False)}" for t in tools)
    out_names = ", ".join(t.name for t in info.output_tools)
    head = (info.instructions or "") + "\n\n"
    return (head + "CÔNG CỤ:\n" + spec + "\n\nHỘI THOẠI ĐẾN GIỜ:\n\n" + "\n\n".join(out) +
            f"\n\n---\nBước tiếp theo của bạn: trả về DUY NHẤT một khối JSON, không chữ nào khác:\n"
            '{"calls": [{"tool": "<tên công cụ>", "args": {…}}]}\n'
            f"Có thể gọi nhiều công cụ một lần. Khi đã đủ để trả lời người dùng, gọi công cụ {out_names} (một mình nó) với câu trả lời cuối.")


def brain(messages, info: AgentInfo) -> ModelResponse:
    import llm
    p = _prompt(messages, info)
    r = subprocess.run([llm._exe("claude"), "-p", p, "--allowedTools", "Read", "--disallowedTools", "Bash,Write,Edit,WebSearch,WebFetch"],
                       cwd=str(ROOT), capture_output=True, text=True, timeout=420, stdin=subprocess.DEVNULL)
    raw = (r.stdout or "").strip()
    m = re.search(r"\{.*\}", raw, re.S)
    try:
        calls = json.loads(m.group(0)).get("calls") if m else None
    except Exception:
        calls = None
    if not calls:
        return ModelResponse(parts=[TextPart(raw[:4000] or (r.stderr or "Claude không trả lời")[:500])])
    return ModelResponse(parts=[ToolCallPart(tool_name=c.get("tool", ""), args=c.get("args") or {}, tool_call_id=f"c{uuid.uuid4().hex[:8]}") for c in calls])
