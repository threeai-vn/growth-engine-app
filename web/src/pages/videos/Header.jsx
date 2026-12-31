// Thanh trên trang Video ngắn (gọn lại 25/12/2026): 1 dòng chặng · tìm · lọc · đối thủ · thêm. Việc của riêng chặng nào thì chỉ hiện ở chặng đó, dòng dưới.
import { useEffect, useMemo, useState } from "react";
import { api } from "../../lib/api.js";
import { pageUrl } from "../../lib/terms.js";
import { restartServer } from "../../lib/toast.js";
import { openComp } from "../../shell/Competitors.jsx";
import { Bar, Btn, Find, Loc, Sel, Seg, Tick, chanName } from "../../shell/Bar.jsx";
import Go from "../../shell/Go.jsx";
import { useV } from "./ctx.js";
import { LABEL, PLAT_NAME, STATS } from "./util.js";

const SORT = [["outlier", "Vượt trội so với kênh"], ["metric", "Nhiều lượt xem"], ["ts", "Mới nhất"], ["comments", "Nhiều bình luận"]];
const VIEWS = [["grid", "Lưới"], ["list", "Danh sách"], ["pair", "Mẫu và bản của mình"], ["slide", "Lướt ngang"]];

export default function Header() {
  const V = useV();
  const { DATA, STATE, LIVE, ready, STAT, setStat, VIEW, setView, sort, setSort, acc, setAcc, plat, setPlat, minx, setMinx, q, setQ, all, setAll,
    mine, filtered, cnt, NOCOMP, projects, pid, comp, bulkMsg, bulkRun, staleRun, bulkKeys, setDlg, openPhone } = V;
  const plats = useMemo(() => [...new Set(mine.map(v => v.platform))], [mine]);
  // Danh sách đối thủ: chỉ kênh của dự án (có video top hoặc nằm trong danh sách đối thủ), nhiều video xếp trước
  const accOpts = useMemo(() => {
    const counts = {}, amap = {};
    (projects || []).forEach(p => (p.accounts || []).forEach(a => { amap[a] = p.id; }));
    mine.forEach(v => { if (v.top) counts[v.account] = (counts[v.account] || 0) + 1; });
    return Object.keys(DATA.accounts).filter(k => !projects || counts[k] || amap[k] === pid).sort((x, y) => (counts[y] || 0) - (counts[x] || 0)).map(k => [k, counts[k] || 0]);
  }, [DATA, mine, projects, pid]);
  const mineKeys = useMemo(() => new Set(mine.map(v => v.key)), [mine]);
  const nRun = Object.entries(STATE).filter(([k, x]) => x.running && mineKeys.has(k)).length;
  const nStale = Object.entries(STATE).filter(([k, x]) => mineKeys.has(k) && x.stale && x.stale.lib && !x.running).length;
  const nm = k => chanName(DATA.accounts[k] || { handle: k.split(":")[1] });
  const reset = () => { setAcc(""); setPlat(""); setMinx("0"); setAll(false); };
  const chips = NOCOMP ? [] : [acc && { label: nm(acc), clear: () => setAcc("") }, plat && { label: PLAT_NAME[plat] || plat, clear: () => setPlat("") },
    minx !== "0" && { label: `Từ ${minx} lần trung bình kênh`, clear: () => setMinx("0") }, all && { label: "Có cả video thường", clear: () => setAll(false) }].filter(Boolean);
  const phoneView = () => { const l = filtered; if (l.length) openPhone((l.find(v => (STATE[v.key] || {}).rendered) || l[0]).key); };

  // Việc riêng của từng chặng
  const S = [];
  if (LIVE && ready) {
    if (comp.busy) S.push(<button key="scan" type="button" className="gb-chip" onClick={openComp}>Đang quét {comp.busy} kênh</button>);
    if (nRun) S.push(<span key="run">{nRun} việc đang chạy</span>);
    if (STAT === "mau" && !NOCOMP) S.push(<Btn key="read" title="Máy đọc nội dung các video mẫu đang hiện, lúc dựng sẽ nhanh hơn" onClick={bulkRun}>Đọc trước các video đang hiện</Btn>);
    if (bulkMsg) S.push(<span key="msg">{bulkMsg}</span>);
    if (STAT === "mp4" && bulkKeys.length) S.push(<Btn key="bulk" main onClick={() => setDlg("bulk")}>Hẹn giờ {bulkKeys.length} video</Btn>);
    if (STAT === "mp4") S.push(<ReelCoverBtn key="cover" pid={pid} keys={bulkKeys} />);
    if (["mp4", "sched", "used"].includes(STAT)) S.push(<Go key="yt" className="gb-b" to={pageUrl("yt", pid)} title="Đưa các video đã lên Facebook sang YouTube: tải về, chép tiêu đề, mô tả, tag">Đưa sang YouTube</Go>);
    if (nStale && ["clone", "review", "mp4"].includes(STAT)) S.push(<Btn key="stale" onClick={e => { e.currentTarget.disabled = true; staleRun(); }}>Xuất lại {nStale} video dựng theo luật cũ</Btn>);
  }

  return <>
    <Bar chips={chips} strip={S.length ? S : null}>
      <Seg label="Chặng" value={STAT} onChange={setStat} items={(LIVE ? STATS : STATS.slice(0, 1)).filter(([k]) => !NOCOMP || k !== "mau").map(([k, l]) => [k, l, ready && LIVE ? cnt[k] || 0 : null, k === "review"])} />
      <Find value={q} onChange={setQ} placeholder="Tìm video" />
      <Loc on={chips.length > 0} onReset={reset}>
        {!NOCOMP && <>
          <Sel label="Kênh" value={acc} onChange={setAcc} options={[["", `Tất cả (${accOpts.length})`], ...accOpts.map(([k, n]) => [k, `${nm(k)} · ${n} video`])]} />
          {plats.length > 1 && <Sel label="Nền tảng" value={plat} onChange={setPlat} options={[["", "Tất cả"], ...plats.map(p => [p, PLAT_NAME[p] || LABEL[p] || p])]} />}
          <Sel label="Sắp xếp" value={sort} onChange={setSort} options={SORT} />
          <Sel label="Vượt trội" value={minx} onChange={setMinx} options={[["0", "Mọi mức"], ["1.5", "Từ 1,5 lần"], ["2", "Từ 2 lần"], ["3", "Từ 3 lần"], ["5", "Từ 5 lần"]]} /></>}
        <Sel label="Kiểu xem" value={VIEW} onChange={setView} options={VIEWS.filter(([k]) => LIVE || k !== "pair")} />
        {!NOCOMP && <Tick label="Hiện cả video thường" on={all} onChange={setAll} />}
        <Btn onClick={phoneView}>Lướt trên điện thoại</Btn>
      </Loc>
      {LIVE && <Btn k="comp" onClick={openComp}>Đối thủ <i>{comp.n}</i></Btn>}
      {LIVE && <Btn main k="plus" onClick={() => setDlg("add")}>Thêm video</Btn>}
    </Bar>
    <div className="offline">Khu dựng video chưa kết nối được máy chủ của app. <button className="btn" type="button" onClick={restartServer}>Khởi động lại</button></div>
  </>;
}

// 03/12/2026 (anh): reel không mặt tải hàng loạt thì nền tảng lấy khung đầu làm bìa → mỗi reel Chờ đăng chốt 1 bìa trong Xưởng (tools/reel_cover.py),
// máy dán vào khung đầu video. Nút báo còn bao nhiêu reel chưa chốt bìa, bấm mở thẳng bìa đầu tiên chưa chốt.
function ReelCoverBtn({ pid, keys }) {
  const [R, setR] = useState(null);
  const sig = keys.join(",");
  useEffect(() => { let dead = false; api("/api/reelcover?p=" + encodeURIComponent(pid)).then(r => { if (!dead) setR(r); }); return () => { dead = true; }; }, [pid, sig]);
  if (!R || !R.on || !keys.length) return null;
  const mine = R.list.filter(x => keys.includes(x.key)), left = mine.filter(x => x.st !== "ok");
  const to = pageUrl("thumbs", pid, "e=" + ((left[0] || mine[0] || {}).slug || ""));
  return <Go className="gb-b" to={to} title="Reel tải hàng loạt lấy khung đầu làm ảnh bìa: chốt bìa trong Xưởng, máy dán vào khung đầu video">{left.length ? `Chốt bìa ${left.length} reel` : "Bìa reel đã chốt"}</Go>;
}
