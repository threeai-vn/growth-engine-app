---
name: pick-topic
description: Decide whether a video idea is worth filming, then package it. Checks one idea or a list against real channel data and the brand's audience, gives a clear verdict (film, re-angle, drop), 10 titles and 3 thumbnail ideas. Use before writing a script, or when the user says "pick a topic", "is this idea good", "what should I film next", "title ideas", "chọn đề", "đề này có nên quay không", "tuần này quay gì", "tìm ý tưởng video", "đặt tiêu đề", "10 tiêu đề". For the script itself use write-script.
---

# Pick a topic

Output: a verdict the user can act on today, not a list of possibilities. Reply in the brand's language.

## 1. Read first

- `brand.md`: look in the current folder, then the project folder, then its `brand/` folder. If missing, ask for the audience and the call to action in one question, and offer to save the answers from `${CLAUDE_PLUGIN_ROOT}/templates/brand.md`.
- `${CLAUDE_PLUGIN_ROOT}/references/benchmarks.md`: topic, title and format numbers.
- The brand's published videos and backlog, if listed. Never recommend something already filmed unless the angle is new, and say what is new.

No idea given? Propose 5 from the audience's stuck points, real questions and the true-stories folder, then judge all 5.

## 2. Three gates

Judge each idea on evidence. Quote the number and its sample size.

| Gate | Pass when |
|---|---|
| **Demand** | The topic is at or above 1.0x in the benchmarks, or 3 comparable videos clearly beat their own channel's usual views |
| **Fit** | The audience in `brand.md` can do one useful thing right after watching |
| **Proof** | The speaker has done it and can show it: a real story, number or screen |

- All three pass: **Film**.
- Demand or Fit is weak but a nearby angle fixes it: **Re-angle**, and write the new angle.
- Proof is missing: ask for it. Do not invent it. If the speaker has none, **Drop** or turn it into "I try it for real".
- Fit fails and no angle fixes it: **Drop**, with one sentence why.

Limits to respect:
- Fewer than 20 videos in a group is a hint, not proof. Say so.
- The topic numbers cover Vietnamese YouTube about AI. For another niche, say the data does not cover it and look at 3 to 5 channels in that niche. If you cannot look, mark Demand as "not checked"; never fill it with a guess.
- Multipliers show what goes together, not what causes views.

## 3. Package the winner

1. **One takeaway**, 15 words or fewer, sayable out loud. If you need two sentences, it is two videos.
2. **Format** from the benchmarks, with the reason.
3. **10 titles** in at least 4 different patterns. Then run the checker and fix every ✗:

```
python3 "${CLAUDE_SKILL_DIR}/scripts/check_titles.py" "title 1" "title 2" ...
```

4. Mark the best 3 and say why in a few words. Name the job, not only the tool. Every number must be real.
5. **3 thumbnail ideas**: one subject, one object, 4 words or fewer, never repeating the title.

## 4. Report

Verdict first, then the reason with numbers, takeaway, format, best 3 titles, other 7, thumbnails, and what the speaker must supply before filming. For a list of ideas, rank them in one table and package only the first.

End by offering `write-script` for the winner. Add it to the backlog only if the user agrees.
