---
name: write-caption
description: Write or fix the title, caption, description, hashtags and pinned comment that go with a finished post or video, for Facebook, YouTube, Shorts, TikTok, Instagram or LinkedIn, in the brand's voice, then run an automatic check. Use when the user says "write a caption", "video description", "hashtags", "post text", "viết caption", "viết mô tả", "mô tả YouTube", "gắn tag", "soát caption", "bình luận ghim". Does not publish or schedule anything.
---

# Write a caption

Output: text to paste as is, one block per platform. Reply in the brand's language.

## 1. Read first

- `brand.md` (current folder, project folder, or its `brand/` folder) for voice, call to action, link and hashtags. If the link is `TODO`, write `[LINK]` and say so; never guess a link.
- The post itself: the script, transcript or image. Never describe something that is not in it. No source? Ask for it.

## 2. Write

**Post text (Facebook, LinkedIn), four beats:**
1. **Touch:** one line about what the reader is living through. It stands alone, 110 characters or fewer.
2. **Why:** 1 to 3 sentences, a real scene or example, no definitions.
3. **Do:** one thing to do today, or a list of 2 to 5 short lines.
4. **Ask:** a question they can answer in five seconds, about them.

Then source (if any), invitation with link, hashtags on one line.

**YouTube description:** the item and link on line one, 2 to 3 sentences on what the video does, what viewers can do after, chapters, tools used, one next video.
- Chapters come from the real transcript or edit. Without times, leave `[TIME]`. The first chapter is 0:00.
- Also give one pinned comment: a question that names the step people get stuck on, plus the link.

**Shorts, TikTok, Instagram:** one sentence, 150 characters or fewer, then hashtags.

**Title:** 60 characters or fewer for a post or short, 65 for a long video. Main keyword in the first half.

**Voice:** write as if speaking to one person. Turn numbers into something easy to picture ("8 in 10 people"), without rounding past the truth. Explain trade words. Delete any sentence that would fit any other post.

**Facebook and LinkedIn do not read Markdown.** Use `•` or `1.` for lists, never `**` or `-`.

Hashtags follow `brand.md`. If it has none, use 3 that match the content and say this is a default. They help little on Facebook and YouTube; the first line does the work.

## 3. Check

Save each block to a text file, then:

```
python3 "${CLAUDE_SKILL_DIR}/scripts/check_caption.py" <file.txt> --platform facebook|linkedin|youtube|short [--link "<link>"] [--tags N]
```

Fix every ✗. Then read it aloud once and rewrite whatever makes you stumble.

## 4. Report

The finished text in code blocks, one per platform, then anything still in brackets. Posting is the user's step.
