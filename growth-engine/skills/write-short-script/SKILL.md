---
name: write-short-script
description: Write or check a one-minute vertical video script (Reels, Shorts, TikTok) that carries one idea and one invitation, spoken to camera, with 3 openings and an automatic check. Also splits a long script into separate shorts to film. Use when the user says "write a short", "one-minute script", "reel script", "turn this into shorts to film", "viết kịch bản reel", "reel 1 phút", "kịch bản short", "tách thành reel quay riêng", "tin này làm reel". Not for long videos (write-script) or for cutting existing footage.
---

# Write a one-minute script

Output: one file per short, ready for a teleprompter, in the brand's language.

## 1. Read first

`brand.md` (current folder, project folder, or its `brand/` folder; if missing, ask for audience, voice and call to action in one question), the shorts section of `${CLAUDE_PLUGIN_ROOT}/references/benchmarks.md`, and `${CLAUDE_PLUGIN_ROOT}/skills/write-script/references/script-format.md` for the layout.

## 2. One idea

One takeaway, 15 words or fewer. No "also", no second point, no list. Two ideas means two shorts. When splitting a long script, each short gets its own opening; do not chop paragraphs.

Pick the shape:

| Shape | Use when | Middle part |
|---|---|---|
| **One tip** | You correct a belief or teach one move | A familiar situation, then the better way |
| **One true story** | The idea came from something that happened | Start → what was done → what happened, with a real number |
| **News and my take** | There is a recent, sourced event | Who said what, the catch, your view, one thing to do tonight |

For news: open the source yourself, note link and date, and quote only what is there. If you cannot check it, say so and do not write it as fact.

## 3. Write

| Seconds | Block | What it does |
|---|---|---|
| 0–5 | Opening, 3 versions + bridge | Speak at second 0. One sentence that stands alone, 18 words or fewer. No greeting |
| 5–20 | Situation | One real scene, used through the whole short |
| 20–30 | Takeaway | Say it plainly, then `⏸` |
| 30–48 | Example | The same scene done the new way, 3 moves at most |
| 48–60 | Close + invite | Takeaway in other words, then one sentence inviting them to one specific item at the brand's call to action |

- 130 to 200 words for Vietnamese (syllables). One breath per line, 16 words or fewer.
- Every line should be something the editor can show: a number, a screen, two columns, an object.
- **Never invent a story, number, name, date, quote, or what the speaker once believed or felt.** Use `[ĐIỀN: question]` or `[FILL: question]`.
- Obey the voice and `Never say` in `brand.md`.

## 4. Save and check

Save to the scripts folder in `brand.md` as `<next number>-short-<slug>.md`; never overwrite. Then:

```
python3 "${CLAUDE_PLUGIN_ROOT}/skills/write-script/scripts/check_script.py" <file.md> --short --cta "<destination name>"
```

Fix every ✗, unless it waits for a fact from the user.

## 5. Report

For each short: the takeaway, the three opening lines, and the questions still to answer. Nothing else.
