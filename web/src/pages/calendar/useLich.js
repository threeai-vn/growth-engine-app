// Dữ liệu trang Lịch: của 1 dự án.
//   Đã đăng + Đã hẹn = Trang Facebook (GET /api/mine, số Insights thật)
import { useEffect, useMemo, useState } from "react";
import { api } from "../../lib/api.js";
import { toast } from "../../lib/toast.js";
import { addDays, dayOf, fmtOf } from "./util.js";

export function useLich(pid, t) {
  const [D, setD] = useState(null), [busy, setBusy] = useState(false);
  useEffect(() => {
    let dead = false; setD(null);
    api("/api/mine?p=" + encodeURIComponent(pid)).then(r => { if (!dead) setD(r && !r.error ? r : {}); });
    return () => { dead = true; };
  }, [pid]);
  const scan = async () => {
    setBusy(true);
    const r = await api("/api/mine_scan?p=" + encodeURIComponent(pid), true);
    setBusy(false);
    if (r.error) return toast(r.error, { err: true });
    setD(r); toast("Đã cập nhật số liệu từ Facebook");
  };
  const c = useMemo(() => D && Object.values(D.channels || {}).find(x => x.source === "insights"), [D]);

  // ---- lớp Đăng / Hẹn: Trang Facebook ----
  const M = useMemo(() => {
    if (!c) return null;
    const pub = (c.videos || []).filter(v => v.ts).map(v => ({ ...v, f: fmtOf(v) }));
    const now = Date.now() / 1000;
    const sch = (c.upcoming || []).filter(u => u.ts && u.ts > now).map(u => ({ ...u, sched: true, f: fmtOf({ ...u, sched: true }) }));
    const by = {};
    for (const x of [...pub, ...sch]) (by[dayOf(x.ts)] ||= []).push(x);
    Object.values(by).forEach(a => a.sort((p, q) => p.ts - q.ts));
    return { pub, sch, by, daily: c.daily || {} };
  }, [c]);

  // ---- 30 ngày tới còn trống ngày nào, đã hẹn tới ngày nào ----
  const O = useMemo(() => {
    if (!M) return null;
    const empty = Array.from({ length: 30 }, (_, i) => addDays(t, i)).filter(d => !(M.by[d] || []).length);
    return { empty, lastSched: M.sch.length ? dayOf(Math.max(...M.sch.map(x => x.ts))) : null };
  }, [M, t]);

  return { ready: !!D, c, M, O, scan, busy };
}
