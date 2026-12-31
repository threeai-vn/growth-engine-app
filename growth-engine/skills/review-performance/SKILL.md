---
name: review-performance
description: Review a published YouTube video on day 2, 7 or 28, find the weakest link (title and thumbnail, opening, first three minutes, or turning viewers into subscribers) by comparing it with the channel's own videos at the same age, and give one fix. Use when the user says "how did this video do", "review my video", "why is it underperforming", "check my channel", "soát sau đăng", "video này sao rồi", "vì sao ít view", "xem số liệu kênh", "bài sau sửa gì". Read-only; it never changes anything on the channel.
---

# Review a published video

Output: one weakest link, one fix, one thing to repeat. Reply in the brand's language.

## 1. Get the numbers

**Automatic**, when the `composio` command is signed in to the channel:

```
python3 "${CLAUDE_SKILL_DIR}/scripts/youtube_review.py" fetch --out <data.json> [--account <alias>] [--videos 12]
```

The account alias may be in `brand.md`. It gathers recent long videos, skipping shorts and livestreams, with views and subscribers counted over the same number of days for each one, plus the audience-retention curve.

**By hand**, if that fails: ask for a YouTube Studio export or screenshot, and write a JSON list with `id, title, age_days, views, subs, at30, at180, ctr` (unknown = null).

Click-through rate is not available automatically. Ask for it only for the video under review and 5 recent ones: YouTube Studio → Content → Analytics → Reach. Pass it with `--ctr=id=6.4,id2=5.1`.

## 2. Compare

```
python3 "${CLAUDE_SKILL_DIR}/scripts/youtube_review.py" report <data.json> --video=<id> [--ctr=…]
```

It compares with the middle of the channel's other videos at the same age. Do not compare with other channels or with a best-ever video. If ads brought views, say so before anything else: paid views are not proof the topic works. Retention at 3:00 is only fair between videos of similar length.

## 3. Decide

| Weakest link | Fix now | Next video |
|---|---|---|
| **Clicks** (low click-through) | Change title or thumbnail, one at a time, wait 48 hours | Choose the title before filming |
| **Opening** (many gone by 0:30) | Nothing in the video; check that title and opening promise the same thing | Show the result in the first 10 seconds |
| **First step** (many gone by 3:00) | Add chapters | One usable step before 3:00, shorter setup |
| **Turning into subscribers** | Pin a comment with the right item | Invite right after the hardest step |
| **Reach** (all fine, few views) | Leave it alone | Pick a wider topic with `pick-topic` |

By day: at **2 days** touch only title and thumbnail. At **7 days** judge the opening and first step. At **28 days** judge the topic and update what you believe.

Be honest about size. Under 100 views, say it is too early. Under 2,000 views, subscriber rates are noise. Fewer than 5 videos to compare is a hint. One video shows what happened, not why; phrase causes as guesses to test.

Then look at the retention curve for the steepest drop, open the transcript at that second, and say what was happening there. If you have no transcript, give the time and ask.

## 4. Report

One sentence verdict. A small table with this video against the channel's middle. The weakest link, one fix for now, one change for the next video, one thing worth repeating. Offer to add the lesson to the channel's notes; write only if the user agrees.
