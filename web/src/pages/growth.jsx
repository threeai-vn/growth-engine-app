// Hướng dẫn dùng Growth Engine (29/12/2026): giải nghĩa từ A tới Z cho người dùng. Ví dụ trên trang là kết quả thật của lần chạy thử 28–29/12.
// Danh sách skill và tình trạng hồ sơ kênh lấy sống từ /api/growth (tools/chatskill.py). Bản chữ: docs/SKILL.md, sửa một bên thì sửa cả hai.
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { api, mem } from "../lib/api.js";
import { useTitle } from "../lib/app.jsx";
import { pageUrl } from "../lib/terms.js";
import Go from "../shell/Go.jsx";
import "./growth.css";

const CHANG = [
  { ten: "Chọn đề", ai: "may", skill: ["pick-topic"], hoi: "Đề này có đáng quay không?",
    dua: "Một ý, một danh sách đề, hoặc để trống", doc: "Hồ sơ kênh, số liệu 1.561 video AI tiếng Việt, bài kênh đã đăng",
    lam: "Cho đề đi qua 3 cổng: có người cần, hợp người xem của kênh, bạn có bằng chứng thật. Rồi viết 10 tiêu đề, 3 ý ảnh bìa.",
    soat: "Tiêu đề dài quá 65 ký tự, viết hoa hết, trùng nhau, mở bằng kiểu hay thua",
    ra: "Quay, đổi góc, hoặc bỏ. Kèm lý do có số", quyet: "Chọn góc và tiêu đề",
    vd: ["Đề: “Dọn 36 skill Claude”", "Đổi góc rồi quay, nhưng chưa quay hôm nay. Ít người có 36 skill để dọn, nên đừng kể mình dọn nhà. Hãy dạy người xem gộp vài prompt hay dùng thành một skill."] },
  { ten: "Viết kịch bản", ai: "may", skill: ["write-script", "write-short-script"], hoi: "Nói gì trước máy?",
    dua: "Đề đã chọn và chuyện thật của bạn", doc: "Hồ sơ kênh, khuôn kịch bản, kịch bản cũ để khỏi lặp",
    lam: "Khoá một câu chốt, viết 3 bản mở bài. Mỗi bước đi theo nhịp: chuyện thật, luật rút ra, việc nhỏ làm ngay.",
    soat: "Câu chốt quá 15 chữ, câu chốt tới sau phút 3, dòng dài quá một hơi, thiếu lời mời",
    ra: "File kịch bản đọc được trên máy nhắc chữ", quyet: "Chọn bản mở, điền chỗ máy hỏi",
    vd: ["Kịch bản 5,6 phút, máy soát 0 lỗi", "Câu chốt: “Mỗi skill làm một việc, và tên nói ra kết quả.” Chỗ thiếu chuyện thật, máy để lại câu hỏi: [ĐIỀN: có lần nào Claude chọn nhầm skill kịch bản không?]"] },
  { ten: "Quay, dựng", ai: "anh", nhom: "Edit", hoi: "Ai làm khúc này?",
    dua: "Clip bạn quay, hoặc không cần quay với nhóm Video AI", doc: "Kịch bản đã chốt, bộ nhận diện của dự án",
    lam: "Cắt lời thừa, thêm hình minh hoạ, phụ đề, ảnh bìa. Dùng skill dựng riêng cho từng kênh ở nhóm Edit, Video AI, Hình.",
    soat: "Mỗi skill dựng có bước kiểm riêng", ra: "Video và ảnh bìa nằm trong khay", quyet: "Quay, xem bản dựng, duyệt hoặc góp ý",
    vd: ["Chặng này chưa có skill dùng chung", "Đang dùng các skill dựng làm riêng cho kênh của bạn. Bản dùng chung cho mọi kênh nằm trong phần sắp làm ở cuối trang."] },
  { ten: "Viết caption", ai: "may", skill: ["write-caption"], hoi: "Đăng kèm chữ gì?",
    dua: "Kịch bản hoặc video đã xong, và nơi đăng", doc: "Hồ sơ kênh: giọng, nơi mời về, link, hashtag",
    lam: "Viết riêng cho từng nơi: bài Facebook 4 nhịp, mô tả YouTube, dòng ngắn cho Shorts, bình luận ghim.",
    soat: "Dòng đầu bị cắt, thiếu câu hỏi, sai số hashtag, dính ký hiệu lạ",
    ra: "Chữ dán được ngay", quyet: "Đọc lại, điền link còn trống",
    vd: ["Dòng mở bài Facebook", "Bạn gõ “viết kịch bản”, còn Claude phải tự đoán xem nên dùng skill nào trong ba cái."] },
  { ten: "Duyệt, đăng", ai: "anh", trang: ["duyetnhanh", "Mở Duyệt bài đăng"], hoi: "Khi nào lên kênh?",
    dua: "Bài trong khay", doc: "Lịch của trang, giờ còn trống",
    lam: "Xếp bài đã duyệt vào hàng chờ. Máy chỉ hẹn giờ khi bạn bảo, hoặc khi bạn đã bật Tự động đăng.",
    soat: "Bài chưa duyệt thì không lên", ra: "Bài đã hẹn giờ trên Lịch", quyet: "Duyệt, góp ý, hoặc bỏ đề",
    vd: ["Máy không tự đăng", "Skill chỉ viết ra chữ. Duyệt bài và cho bài lên luôn là việc của bạn."] },
  { ten: "Soát số", ai: "may", skill: ["review-performance"], hoi: "Yếu ở khâu nào?",
    dua: "Link hoặc tên video, thêm tỷ lệ bấm nếu có", doc: "Lượt xem, người đăng ký, đường giữ chân của video YouTube dài",
    lam: "So với các video khác của chính kênh ở cùng số ngày tuổi. Chỉ ra một khâu yếu nhất, không liệt kê mười lỗi.",
    soat: "Dưới 100 lượt xem thì báo còn sớm. Dưới 2.000 thì không kết luận về tỷ lệ đăng ký",
    ra: "Một khâu yếu, một việc sửa, một điều nên lặp lại", quyet: "Sửa gì, và đề kế tiếp là gì",
    vd: ["Video “Xin việc khi chưa có kinh nghiệm”", "2 ngày đầu 320 lượt xem, video ở giữa kênh được 187. Nhưng tới phút 3 chỉ còn 17% người xem, giữa kênh là 27%. Bài sau cần đưa một bước dùng được trước phút 3."] },
];

const GOI = [
  ["Bạn gõ /pick-topic và đề", "Menu / chỉ điền tên skill. Phần sau là lời của bạn."],
  ["App chuyển cho Claude", "Lệnh đứng đầu tin. Trang đang mở và tệp đính kèm đi theo phía sau."],
  ["Claude mở đúng file hướng dẫn", "Mỗi skill là một file ghi từng bước phải làm, đọc gì, trả ra gì."],
  ["Đọc hồ sơ kênh và số liệu", "Nhờ vậy cùng một skill mà mỗi kênh ra một giọng."],
  ["Viết nháp rồi chạy máy soát", "Máy soát là đoạn mã đếm chữ, đếm giây, không phải AI tự khen. Còn ✗ thì sửa rồi chạy lại."],
  ["Trả kết quả và chỗ còn thiếu", "Thứ máy không biết thì hỏi bạn, không tự bịa."],
];

const LOTRINH = [["design-post", "Bài ảnh"], ["design-thumbnail", "Ảnh bìa"], ["score-thumbnail", "Chấm điểm ảnh bìa"], ["generate-voiceover", "Giọng đọc"], ["edit-short", "Dựng reel"], ["edit-long-video", "Dựng video dài"],
  ["edit-livestream", "Cắt buổi live"], ["make-tutorial", "Video hướng dẫn"], ["make-voiceover-short", "Reel giọng đọc"], ["clip-shorts", "Tách reel từ video dài"], ["create-lead-magnet", "Quà tặng kéo khách"],
  ["run-video-pipeline", "Chạy cả chuỗi"], ["run-weekly-review", "Soát kênh mỗi tuần"], ["study-channel", "Học một kênh mẫu"]];

const NHAN = { Channel: "tên kênh", Language: "ngôn ngữ", Audience: "người xem", "Not for": "không dành cho ai", Promise: "lời hứa", Topics: "mảng đề", "Speaker calls self / viewer": "cách xưng hô", Voice: "giọng", "Never say": "chữ cấm",
  "Call to action": "nơi mời về", Link: "link", Hashtags: "hashtag", "YouTube account alias": "tài khoản YouTube", "True stories folder": "kho chuyện thật", "Scripts folder": "chỗ lưu kịch bản", "Published videos": "video đã đăng" };

export default function Growth() {
  useTitle("Hướng dẫn");
  const nav = useNavigate(), [i, setI] = useState(0), [d, setD] = useState(null);
  useEffect(() => { api("/api/growth").then(setD); }, []);
  const list = (d && d.list) || [], ten = n => (list.find(x => x.name === n) || {}).vi || n;
  // Soạn sẵn trong ô chat, không tự gửi. Chữ anh đang gõ dở ở phiên mới vẫn giữ lại phía sau.
  const dung = (n, pj) => { const k = "rr-chatp-d-", cu = (mem(k) || "").replace(/^\/\S*\s*/, ""); mem(k, `/${n} ${cu}`); nav("/chat" + (pj ? "?pj=" + encodeURIComponent(pj) : "")); };
  const dien = p => { mem("rr-chatp-d-", `Đọc dự án ${p.name} rồi ${p.co ? "điền nốt các chỗ còn TODO trong" : "tạo"} projects/${p.id}/brand/brand.md theo mẫu growth-engine/templates/brand.md. Chỗ nào không chắc thì hỏi mình, đừng đoán.`); nav("/chat?pj=" + encodeURIComponent(p.id)); };
  const c = CHANG[i], nhom = [...new Set(list.map(x => x.nhom))];
  const phim = e => { const b = { ArrowRight: 1, ArrowLeft: -1 }[e.key]; if (!b) return; e.preventDefault(); const n = (i + b + CHANG.length) % CHANG.length; setI(n); e.currentTarget.children[n].focus(); };
  const cho = LOTRINH.filter(([n]) => !list.some(x => x.name === n));

  return <main className="pg-growth">
    <header>
      <h1>Growth Engine chạy thế nào</h1>
      <p>Đưa vào một ý, nhận về bài đăng được. Đăng xong, số liệu quay lại giúp chọn ý kế tiếp.</p>
    </header>

    <section aria-label="Một vòng làm nội dung">
      <div className="g-vong" role="tablist" aria-label="6 chặng" onKeyDown={phim}>
        {CHANG.map((x, k) => <button key={x.ten} type="button" role="tab" id={"g-t" + k} aria-selected={k === i} aria-controls="g-chang" tabIndex={k === i ? 0 : -1} className={x.ai} onClick={() => setI(k)}>
          <i>{k + 1}</i><b>{x.ten}</b><small>{x.ai === "may" ? "Máy làm" : "Bạn làm chính"}</small></button>)}
      </div>
      <div className="g-ve" aria-hidden="true"><span>Số liệu quay lại chọn đề kế tiếp</span></div>

      <div className="g-chang" id="g-chang" role="tabpanel" aria-labelledby={"g-t" + i}>
        <div>
          <h2>{c.hoi}</h2>
          <p className="lam">{c.lam}</p>
          <dl>
            <div><dt>Bạn đưa</dt><dd>{c.dua}</dd></div>
            <div><dt>Máy đọc</dt><dd>{c.doc}</dd></div>
            <div><dt>Máy soát</dt><dd>{c.soat}</dd></div>
            <div><dt>Bạn nhận</dt><dd>{c.ra}</dd></div>
            <div className="quyet"><dt>Bạn quyết</dt><dd>{c.quyet}</dd></div>
          </dl>
        </div>
        <aside>
          <small>{c.skill ? "Ví dụ thật" : "Nói rõ"}</small>
          <b>{c.vd[0]}</b><p>{c.vd[1]}</p>
          <div className="nut">
            {(c.skill || []).map(n => <button key={n} type="button" onClick={() => dung(n)}>{ten(n)}<code>/{n}</code></button>)}
            {c.nhom && list.filter(x => x.nhom === c.nhom).slice(0, 3).map(x => <button key={x.name} type="button" onClick={() => dung(x.name)}>{x.vi}<code>/{x.name}</code></button>)}
            {c.trang && <Go to={pageUrl(c.trang[0], "")}>{c.trang[1]}</Go>}
          </div>
        </aside>
      </div>
    </section>

    <section>
      <h2>Từ lúc bạn gõ / tới lúc có kết quả</h2>
      <ol className="g-goi">{GOI.map(([a, b]) => <li key={a}><b>{a}</b><p>{b}</p></li>)}</ol>
    </section>

    <section>
      <h2>Hồ sơ kênh quyết định bài có giống bạn không</h2>
      <p className="dan">Skill dùng chung cho mọi kênh. Phần riêng nằm trong một file cho mỗi dự án: nói với ai, xưng hô thế nào, chữ nào cấm, mời về đâu. Chưa có file này thì máy phải hỏi lại, hoặc viết ra giọng chung chung.</p>
      {d && d.error && <p className="dan">Chưa đọc được tình trạng hồ sơ: {d.error}</p>}
      <ul className="g-hs">{((d && d.brand) || []).map(p => <li key={p.id}>
        <b>{p.name}</b>
        <span className={!p.co ? "" : p.todo.length ? "do" : "du"}>{!p.co ? "Chưa có hồ sơ" : p.todo.length ? "Còn thiếu: " + p.todo.map(x => NHAN[x] || x).join(", ") : "Đủ"}</span>
        {(!p.co || p.todo.length > 0) && <button type="button" onClick={() => dien(p)}>{p.co ? "Điền nốt" : "Nhờ Claude tạo"}</button>}
      </li>)}</ul>
    </section>

    <section>
      <h2>Máy không làm gì</h2>
      <ul className="g-khong">
        <li><b>Không bịa chuyện, bịa số.</b> Thiếu thì để lại câu hỏi ngay trong kịch bản.</li>
        <li><b>Không tự đăng.</b> Bài chỉ lên khi bạn duyệt rồi bảo hẹn giờ, hoặc chính bạn bật Tự động đăng.</li>
        <li><b>Không tự thấy tỷ lệ bấm của YouTube.</b> Bạn chép từ YouTube Studio sang thì máy mới kết luận về tiêu đề, ảnh bìa.</li>
        <li><b>Không hứa bài sẽ viral.</b> Số liệu đề chỉ gom từ YouTube tiếng Việt về AI, và cho biết thứ hay đi cùng nhau, chưa phải nguyên nhân.</li>
      </ul>
    </section>

    <section>
      <h2>Mọi skill trong menu /</h2>
      <div className="g-nhom">{nhom.map(g => <div key={g}><h3>{g}</h3>{list.filter(x => x.nhom === g).map(x => <button key={x.name} type="button" title={"/" + x.name + (x.hint ? " · " + x.hint : "")} onClick={() => dung(x.name)}>{x.vi}{x.ge && <i title="Dùng được cho mọi kênh">Chung</i>}</button>)}</div>)}</div>
      <p className="dan"><i className="ge">Chung</i> là skill dùng được cho mọi kênh. Còn lại là skill làm riêng cho các kênh của bạn.</p>
    </section>

    {d && !d.error && <section>
      <h2>Đã xong {LOTRINH.length + 5 - cho.length} trên {LOTRINH.length + 5} skill dùng chung</h2>
      <p className="dan">Còn lại, chưa dùng được:</p>
      <ul className="g-cho">{cho.map(([n, v]) => <li key={n} title={n}>{v}</li>)}</ul>
    </section>}
  </main>;
}
