---
name: write-script
description: Write, clean up or check a talking-to-camera script for a long video (about 3 to 20 minutes) in the brand's own voice, with 3 openings, one takeaway, steps built on true stories and one call to action, then run an automatic check. Use when the user says "write a script", "script this topic", "clean up my script", "check this script", "viết kịch bản", "kịch bản quay", "dọn kịch bản", "soát kịch bản", "viết lời cho video". Not for one-minute shorts, captions, or choosing the topic (use pick-topic).
---

# Write a script

Output: one script file ready to read on a teleprompter. Write in the brand's language.

## 1. Read first

- `brand.md` (current folder, project folder, or its `brand/` folder). If missing, ask for audience, voice and call to action in one question.
- `references/script-format.md`: the exact file layout. The checker and teleprompter depend on it.
- `${CLAUDE_PLUGIN_ROOT}/references/benchmarks.md`: formats and openings.
- The true-stories folder in `brand.md`, and earlier scripts on the same subject so nothing repeats.

If only checking a script, go to step 5. If cleaning up, keep the speaker's stories and wording; change the structure first.

## 2. Lock the idea

1. One takeaway, 15 words or fewer. Cannot write it? The video holds two ideas; split it.
2. One format. Default is step by step. Use mistakes and fixes for a problem viewers already have, breakdown for someone else's case. A personal story still runs on steps, with the story as the example.
3. Up to 3 supporting points for a short video, 5 to 7 steps for a longer how-to.
4. For each step: **Story** (true, with a number) → **Rule** (one sentence) → **Small task** (doable this week).

List the facts you have and the facts you lack. **Never invent a story, number, name, date, quote, or what the speaker once believed or felt.** Put `[ĐIỀN: question]` (Vietnamese) or `[FILL: question]` (English) on the line instead.

## 3. Write

- **Three openings**, using the three strongest styles for the format. Each delivers what its title promises within 10 seconds, uses a real number if there is one, and ends at the same bridge. No greeting, no channel introduction. Opening plus bridge stays under 60 seconds.
- **Takeaway and one usable step before minute 3.**
- One breath per line, 16 words or fewer (Vietnamese counts syllables).
- At most 4 new key terms (**bold**) per beat. Explain an unfamiliar word in the same sentence.
- One familiar situation runs through the whole video.
- **Call to action:** for videos over 6 minutes, invite once around minute 3 with the item that solves the step they are stuck on, and once at the end. Invite them to do something ("post your plan, I will take a look"), not just to join. One destination only, from `brand.md`.
- Close by saying the takeaway in other words, then the invitation.

Voice: spoken, plain, humble. Tell what went wrong too. No slogans, no self-praise, no metaphor mixed into a real scene, and "it" must always point at something clear. Obey `Never say` in `brand.md`.

## 4. Save

Save to the scripts folder in `brand.md` as `<next number>-<slug>.md`, or in the current folder if none. Do not overwrite an existing script; copy it first. Update the folder's `backlog.md` if there is one.

## 5. Check

```
python3 "${CLAUDE_SKILL_DIR}/scripts/check_script.py" <file.md> --cta "<destination name>"
```

Fix every ✗ and run it again. A ✗ may stay only when it waits for a fact from the user; say which. Then read it once as a viewer:
- Would someone who left at minute 3 already have something to use?
- Does every step have a story that really happened?
- Is there a sentence nobody would say out loud?

## 6. Report

Short: takeaway, format and why, the three openings in one line each, the questions still to answer, and any ✗ left. Do not paste the whole script unless asked.
