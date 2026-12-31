// Dàn ý theo cụm thông tin (09/12/2026). Một kịch bản → các CỤM (mỗi "## " của file talking-head = 1 cụm ≈ 1 khung 4 thông tin),
// mỗi cụm có các NHỊP ("### "). Teleprompter chế độ "Dàn ý" chỉ hiện đủ chữ ở chỗ phải chuẩn từng chữ
// (mở bài, câu chốt, chốt + mời); phần giữa chỉ hiện tên nhịp + từ khoá (chữ **đậm**) để anh nói bằng lời của mình.
// Nguồn: resources/luat-chung/4-thong-tin.md (khung 1 video = 1 ý), mở nhiều bản, có lời mời ở cuối.

const strip = s => s.replace(/\[[^\]]*\]/g, "").replace(/\*\*|__/g, "").replace(/⏸/g, "").trim();
const bolds = s => [...s.matchAll(/\*\*([^*]+)\*\*/g)].map(m => m[1].replace(/\[[^\]]*\]/g, "").trim().replace(/[,.:;!?]+$/, "")).filter(Boolean);
const words = s => s.split(/\s+/).filter(Boolean).length;
const MOI = /discord|zalo|nhóm|group|link|theo dõi|đăng ký|tham gia|bình luận|nhắn|follow|subscribe/i;   // dấu hiệu của lời mời
const uniq = a => [...new Set(a.filter(Boolean))];

function kindOf(title, i, n) {
  if (/^A\b|mở bài/i.test(title)) return "mo";
  if (/câu chốt/i.test(title)) return "chot";
  if (/mời|chốt \+|kết/i.test(title) || i === n - 1) return "end";
  return "body";
}

// File talking-head/*.md → { chot, khuon, sections:[{id, title, kind, alts?, subs:[{title, lines, keys, pause}]}] }
// cue = true (tab Quay): giữ dòng "[…]" thành sub.cues và giữ cả đoạn chỉ diễn, không lời.
export function fromMd(md, cue) {
  const L = String(md || "").split("\n");
  const head = { chot: "", khuon: "", why: "" };
  const secs = []; let sec = null, sub = null;
  for (const raw of L) {
    const s = raw.trim();
    if (!sec) {
      const m = /^\*\*Câu chốt:\*\*\s*(.+)/.exec(s); if (m) head.chot = strip(m[1]);
      const k = /^\*\*Khuôn:\*\*\s*([^.*]+)/.exec(s); if (k) head.khuon = k[1].trim();
      if (/\*\*Vì sao khuôn này/.test(s)) head.why = strip(s.replace(/^.*\*\*Vì sao khuôn này:?\*\*:?/, ""));
    }
    if (/^##\s/.test(s) && !/^###/.test(s)) { sec = { title: s.replace(/^##\s+/, "").replace(/\s*\(\d+:\d+.*?\)/, "").replace(/\s*→.*$/, "").trim(), subs: [] }; secs.push(sec); sub = null; continue; }
    if (/^###\s/.test(s)) { if (!sec) { sec = { title: "", subs: [] }; secs.push(sec); } sub = { title: s.replace(/^###\s+/, "").trim(), lines: [], keys: [], pause: false }; sec.subs.push(sub); continue; }
    const tk = /^\[Tiêu đề khớp:\s*([^·\]]+)/.exec(s);
    if (tk && sub) sub.tieude = tk[1].trim();
    if (cue && sub && !tk && /^\[.+\]$/.test(s)) (sub.cues = sub.cues || []).push(s.slice(1, -1));
    if (/^>\s?/.test(s) && sec) {
      if (!sub) { sub = { title: "", lines: [], keys: [], pause: false }; sec.subs.push(sub); }
      const t = s.replace(/^>\s?/, "");
      sub.keys.push(...bolds(t)); if (/⏸/.test(t)) sub.pause = true;
      const c = strip(t); if (c) sub.lines.push(c);
    }
  }
  const spokenSecs = secs.map(x => ({ ...x, subs: x.subs.filter(u => u.lines.length || (u.cues || []).length) })).filter(x => x.subs.length);
  const sections = spokenSecs.map((x, i) => {
    const kind = kindOf(x.title, i, spokenSecs.length);
    const o = { id: "s" + i, title: x.title, kind, subs: x.subs.map(u => ({ ...u, keys: uniq(u.keys) })) };
    if (kind === "mo") {   // các bản mở A1, A2… là lựa chọn; phần còn lại (Câu nối) quay chung
      const alts = o.subs.filter(u => /^A\d/.test(u.title));
      if (alts.length > 1) { o.alts = alts; o.subs = o.subs.filter(u => !/^A\d/.test(u.title)); }
    }
    return o;
  });
  if (!head.chot) { const c = sections.find(x => x.kind === "chot"); if (c) head.chot = c.subs.flatMap(u => u.lines).join(" "); }
  return { ...head, src: "md", sections };
}

// Bài giảng 3 phút (educate.json item) → dàn ý. Bài chỉ có ý tưởng: mở = câu hỏi (nói lại bằng lời mình), thân = các vế ẩn dụ, chốt = one_line.
export function fromEducate(it) {
  const sents = t => String(t || "").split(/(?<=[.?!…])\s+/).map(s => s.trim()).filter(Boolean);
  const sections = [];
  const alts = ((it.mo_alts || {}).alts || []).map(a => ({ title: `${a.kieu} · ${a.x}`, lines: sents(a.ref || a.cau), keys: [], pause: true }));
  sections.push({ id: "s0", title: "Mở · nói lại câu hỏi", kind: "mo", alts: alts.length > 1 ? alts : undefined,
    subs: [{ title: "Câu hỏi", lines: alts.length > 1 ? [it.mo_alts.noi].filter(Boolean) : [it.question], keys: [], pause: true }] });
  const segs = (it.segs || []).filter(s => s.say);
  const sub = s => ({ title: s.t === "illus" ? "Minh hoạ (giọng đọc trên hình)" : "Nói thẳng máy", lines: sents(s.say), keys: [], pause: false });
  if (segs.length) {   // có script: nhóm theo clip (mỗi clip = 1 cụm thông tin = 1 short); trước clip 1 là mở, sau clip cuối là kết
    const G = []; let seen = false;
    for (const s of segs) {
      const k = s.clip != null ? "c" + s.clip : seen ? "end" : "mo"; if (s.clip != null) seen = true;
      if (!G.length || G[G.length - 1].k !== k) G.push({ k, segs: [] });
      G[G.length - 1].segs.push(s);
    }
    sections.length = 0;
    G.forEach((g, gi) => {
      const subs = g.segs.map(sub); if (subs.length) subs[subs.length - 1].pause = true;
      if (g.k === "mo") {
        if (alts.length > 1) sections.push({ id: "s0", title: "Mở bài", kind: "mo", alts, subs: subs.slice(1) });
        else sections.push({ id: "s0", title: "Mở bài", kind: "mo", subs });
      } else if (g.k === "end") sections.push({ id: "se", title: "Chốt + mời", kind: "end", subs });
      else sections.push({ id: "s" + (gi + 1), title: `Cụm ${g.k.slice(1)} · ${sents(g.segs[0].say)[0].slice(0, 48)}`, kind: "body", subs });
    });
    return { chot: it.one_line || "", khuon: "Bài giảng 3 phút", why: "", src: "educate", sections };
  }
  if (it.metaphor) {
    const parts = String(it.metaphor).split(/[·:]/).map(s => s.trim()).filter(Boolean);
    sections.push({ id: "s1", title: "Tình huống", kind: "body", subs: [{ title: parts[0], lines: [parts[0]], keys: [], pause: true }] });
    sections.push({ id: "s2", title: "Đối chiếu", kind: "body", subs: parts.slice(1).map(p => ({ title: p, lines: [p], keys: [], pause: false })) });
  }
  sections.push({ id: "sc", title: "Câu chốt", kind: "chot", subs: [{ title: "Một câu", lines: [it.one_line], keys: [], pause: true }] });
  sections.push({ id: "se", title: "Chốt + mời", kind: "end", subs: [{ title: "Nhắc lại bằng lời, rồi mời", lines: ["Nhắc lại câu chốt bằng lời của mình.", "Mời người xem về một nơi: link, nhóm hoặc theo dõi kênh."], keys: [], pause: false }] });
  return { chot: it.one_line || "", khuon: "Bài giảng 3 phút", why: "", src: "educate", sections: sections.filter(x => x.subs.length) };
}

// Văn bản dán tay (không có cấu trúc) → mỗi đoạn trống dòng = 1 cụm, 4 dòng một nhịp
export function fromText(text) {
  const paras = String(text || "").split(/\n\s*\n/).map(p => p.split("\n").map(s => s.trim()).filter(Boolean)).filter(p => p.length);
  const sections = paras.map((p, i) => ({ id: "s" + i, title: `Cụm ${i + 1}`, kind: i === 0 ? "mo" : i === paras.length - 1 ? "end" : "body",
    subs: Array.from({ length: Math.ceil(p.length / 4) }, (_, j) => ({ title: p[j * 4].split(/\s+/).slice(0, 6).join(" "), lines: p.slice(j * 4, j * 4 + 4), keys: [], pause: false })) }));
  return { chot: "", khuon: "", why: "", src: "text", sections };
}

// Dàn ý → các nhịp phẳng cho teleprompter (chọn 1 bản mở). verb = phải nói đủ chữ (mở, chốt, kết).
export function beats(o, alt = 0) {
  const out = [];
  (o.sections || []).forEach((s, si) => {
    const subs = s.alts ? [s.alts[Math.min(alt, s.alts.length - 1)], ...s.subs] : s.subs;
    subs.forEach((u, ui) => out.push({ si, ui, sec: s.title, kind: s.kind, title: u.title, lines: u.lines, keys: u.keys, pause: u.pause, verb: s.kind !== "body" || !u.keys.length }));
  });
  return out;
}

// Lời nói đủ chữ (chế độ "Từng chữ") theo bản mở đang chọn
export const spokenOf = (o, alt = 0) => beats(o, alt).flatMap(b => b.lines).join("\n");

// Soát kịch bản theo "4 thông tin · Mạch lạc" + luật YouTube: [{ok, t, d}] (d = vì sao / cách sửa)
export function lint(o, alt = 0) {
  const S = o.sections || [], B = beats(o, alt);
  const body = S.filter(s => s.kind === "body");
  const yS = S.filter(s => /^[A-Z]\.\s*Ý\s*\d|^Ý\s*\d/i.test(s.title));
  const mo = S.find(s => s.kind === "mo");
  const nAlts = mo && mo.alts ? mo.alts.length : mo ? 1 : 0;
  const seen = new Set();   // "thứ mới" = chữ nhấn xuất hiện LẦN ĐẦU; nhắc lại cái đã nói không tính
  const crowded = B.map(b => { const nw = b.keys.filter(k => !seen.has(k.toLowerCase())); b.keys.forEach(k => seen.add(k.toLowerCase())); return { ...b, nw }; })
    .filter(b => b.kind === "body" && b.nw.length > 4);
  const maxW = o.src === "educate" ? 22 : 16;   // bài giảng 3 phút có luật riêng: câu ≤22 chữ (educate.json rules.max_words)
  const longL = B.flatMap(b => b.lines).filter(l => words(l) > maxW);
  const end = S[S.length - 1];
  const endTxt = end ? end.subs.flatMap(u => u.lines).join(" ") : "";
  const syl = B.reduce((n, b) => n + b.lines.reduce((m, l) => m + words(l), 0), 0);
  const chotW = words(o.chot || "");
  return [
    { ok: !!o.chot && chotW <= 15, t: o.chot ? `Câu chốt ${chotW} chữ` : "Chưa có câu chốt", d: !o.chot ? "Viết 1 câu ≤15 chữ. Không viết được là đang có 2 khái niệm: tách 2 video." : chotW > 15 ? "Dài quá 15 chữ, người xem khó nhắc lại." : o.chot },
    { ok: nAlts >= 3 || o.src !== "md", t: `Mở bài ${nAlts} bản`, d: nAlts >= 3 || o.src !== "md" ? "Quay nhiều bản mở, chọn bản hay nhất" : "Nên có ≥3 bản mở cùng dừng ở Câu nối (chọn bản nào giữ chân tốt nhất)." },
    { ok: yS.length <= 3, t: `${yS.length || body.length} ${yS.length ? "ý đỡ" : "cụm thân bài"}`, d: yS.length > 3 ? "Tối đa 3 ý đỡ. Dư thì gom nhóm hoặc dời sang bài sau." : "Đủ gọn" },
    { ok: !crowded.length, t: crowded.length ? `${crowded.length} nhịp quá 4 thứ mới` : "Mỗi nhịp ≤4 thứ mới", d: crowded.length ? crowded.map(b => `“${b.title}”: ${b.nw.join(", ")}`).join(" · ") + ". Chia nhịp hoặc hiện lần lượt." : "Khớp luật 4 thông tin" },
    { ok: S.some(s => /ví dụ|chạy một lượt|tình huống|minh hoạ|chuyện/i.test(s.title + " " + s.subs.map(u => u.title).join(" "))), t: "Có ví dụ / tình huống", d: "Ví dụ đi lại các ý trong cùng một tình huống quen" },
    { ok: !!end && MOI.test(endTxt + " " + end.title), t: "Kết có lời mời", d: "Mời người xem về đúng một nơi" },
    { ok: !!end && (end.kind === "end"), t: "Chốt lại bằng lời", d: "Cảnh chốt không được câm: nhắc lại câu chốt bằng lời trước khi mời" },
    { ok: !longL.length, t: longL.length ? `${longL.length} dòng dài >${maxW} tiếng` : "Mỗi dòng một hơi", d: longL.slice(0, 2).join(" · ") || "Dòng ngắn, đọc một hơi" },
    { ok: o.src !== "md" || !!o.khuon, t: o.khuon ? `Khuôn: ${o.khuon}` : "Chưa ghi khuôn", d: o.why || "Ghi khuôn + vì sao chọn ở đầu file" },
    { ok: true, t: `~${Math.round(syl / 165 * 60 / 6) / 10} phút nếu đọc đủ chữ`, d: `${syl} tiếng · 165 tiếng/phút` },
    ...youtube(o, alt),
  ];
}

// Gọn để gửi máy chủ (máy chấm mạch lạc so lời nói với dàn ý)
export const compact = (o, alt = 0) => ({
  chot: o.chot, khuon: o.khuon, src: o.src,
  sections: (o.sections || []).map(s => {
    const subs = s.alts ? [s.alts[Math.min(alt, s.alts.length - 1)], ...s.subs] : s.subs;
    return { id: s.id, title: s.title, kind: s.kind, subs: subs.map(u => ({ title: u.title, keys: u.keys, say: s.kind !== "body" ? u.lines.join(" ") : "" })) };
  }),
});

// Luật YouTube đo được trên chữ. Người xem thường ở lại khoảng 3 phút đầu: câu chốt và một việc dùng được phải tới trước phút 3; mở bài xong trong ~60 giây.
const SPS = 165 / 60;   // tiếng mỗi giây khi nói
function youtube(o, alt = 0) {
  if (o.src !== "md") return [];
  const B = beats(o, alt), secOf = b => b.lines.reduce((n, l) => n + words(l), 0) / SPS;
  const mo = o.sections.find(s => s.kind === "mo");
  const moSec = mo ? Math.max(...(mo.alts || [{ lines: [] }]).map(a => a.lines.reduce((n, l) => n + words(l), 0) / SPS)) + mo.subs.reduce((n, u) => n + u.lines.reduce((m, l) => m + words(l), 0) / SPS, 0) : 0;
  let t = 0, chotAt = null, moiAt = null;
  for (const b of B) {
    if (chotAt == null && b.kind === "chot") chotAt = t;
    if (moiAt == null && b.kind === "body" && MOI.test(b.lines.join(" ") + b.title)) moiAt = t;
    t += secOf(b);
  }
  const total = t, titles = (mo && mo.alts || []).map(a => a.tieude).filter(Boolean);
  const longT = titles.filter(x => x.length > 65), shortT = titles.filter(x => x.length < 36);
  const weakT = titles.filter(x => /^(vì sao|tại sao|đừng|dừng|sai lầm)/i.test(x));
  const mm = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, "0")}`;
  return [
    { ok: moSec <= 60, t: `Mở bài ~${Math.round(moSec)}s`, d: moSec <= 60 ? "Mở xong trong 60 giây" : "Mở dài quá 60 giây: rút bản mở dài nhất hoặc Câu nối, vào bước 1 sớm." },
    { ok: chotAt != null && chotAt <= 180, t: chotAt == null ? "Chưa có cụm Câu chốt" : `Câu chốt ở ${mm(chotAt)}`, d: chotAt != null && chotAt <= 180 ? "Trước phút 3: người đi sớm vẫn cầm được ý" : "Người xem kênh ở lại ~3 phút: đưa câu chốt và một việc dùng được lên trước phút 3." },
    ...(total > 360 ? [{ ok: moiAt != null && moiAt <= 300, t: moiAt == null ? "Chưa mời giữa bài" : `Mời giữa bài ở ${mm(moiAt)}`, d: moiAt != null && moiAt <= 300 ? "Lời mời 1 quanh phút 3, 15–20 giây, gắn đúng món gỡ kẹt" : "Bài dài trên 6 phút: thêm lời mời 1 quanh phút 3 (15–20 giây) rồi quay lại bài." }] : []),
    { ok: titles.length > 0 && !longT.length && !weakT.length, t: titles.length ? `${titles.length} tiêu đề khớp bản mở` : "Chưa có tiêu đề khớp bản mở",
      d: !titles.length ? "Mỗi bản mở cần một dòng [Tiêu đề khớp: … · Bìa: …]" : longT.length ? `Trên 65 ký tự: ${longT.join(" · ")}` : weakT.length ? `Mở bằng vì sao/đừng/sai lầm: ${weakT.join(" · ")}` : shortT.length ? `Ngắn dưới 36 ký tự, cân nhắc thêm số thật: ${shortT.join(" · ")}` : "36–65 ký tự, có số khi số là thật" },
  ];
}
