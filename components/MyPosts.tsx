"use client";
import { useMemo, useState } from "react";
import { ExternalLink, Upload } from "lucide-react";
import { fmtDay, fmtNum, fmtTime, minutesOf } from "@/lib/format";
import { hasLink, titleOf } from "@/lib/linkedin-import";
import type { MyPost } from "@/lib/workspace";
import { Count, Head } from "./bits";
import { Chart } from "./Chart";
import { ImportSheet } from "./ImportSheet";
import { Sheet } from "./Sheet";

const PAGE = 50;
const when = (at: number) => (Date.now() - at < 300 * 86_400_000 ? fmtDay(at) : new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }));

/** Posts per month for the last 12 months, oldest first. */
function byMonth(posts: MyPost[]) {
  const now = new Date();
  const points = Array.from({ length: 12 }, (_, i) => ({ value: 0, label: new Date(now.getFullYear(), now.getMonth() - 11 + i, 1).toLocaleDateString("en-GB", { month: "short", year: "numeric" }) }));
  for (const p of posts) {
    const d = new Date(p.at);
    const i = 11 - ((now.getFullYear() - d.getFullYear()) * 12 + now.getMonth() - d.getMonth());
    if (points[i]) points[i].value++;
  }
  return points;
}

export function MyPosts({ posts }: { posts: MyPost[] }) {
  const [importing, setImporting] = useState(false);
  const [open, setOpen] = useState<MyPost | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [find, setFind] = useState("");
  const months = useMemo(() => byMonth(posts), [posts]);
  const list = useMemo(() => { const q = find.trim().toLowerCase(); return q ? posts.filter((p) => p.body.toLowerCase().includes(q)) : posts; }, [posts, find]);
  const button = <button className="btn" onClick={() => setImporting(true)}><Upload size={18} aria-hidden="true" />{posts.length ? "Import again" : "Import from LinkedIn"}</button>;

  return (
    <div className="page">
      {posts.length ? (
        <>
          <p className="mega"><Count value={posts.length} format={fmtNum} /></p>
          <p className="mega-note">{posts.length === 1 ? "post" : "posts"} since {new Date(posts[posts.length - 1].at).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}</p>
          <section className="glass group results" aria-label="Posts per month">
            <h2 className="chart-title">Posts per month</h2>
            <Chart name="Posts" points={months} format={fmtNum} height={190} />
          </section>
          <Head title="Posts">{button}</Head>
          <input type="search" className="find" placeholder="Search your posts" aria-label="Search your posts" value={find} onChange={(e) => { setFind(e.target.value); setShown(PAGE); }} />
          {list.length ? (
            <ul className="glass group list">
              {list.slice(0, shown).map((p) => (
                <li key={p.id}><button className="item" onClick={() => setOpen(p)}><span className="grow"><strong>{titleOf(p.body)}</strong><span className="muted small">{when(p.at)}</span></span></button></li>
              ))}
            </ul>
          ) : <p className="muted">No posts mention that.</p>}
          {list.length > shown && <button className="link" onClick={() => setShown(shown + PAGE)}>Show more</button>}
        </>
      ) : (
        <>
          <Head title="Posts" />
          <div className="glass group queue-empty">
            <h2>Bring in your past posts</h2>
            <p className="muted">LinkedIn can give you a file of everything you&apos;ve posted. Add it here to see it all in one place.</p>
            <p>{button}</p>
          </div>
        </>
      )}
      <Sheet open={!!open} onClose={() => setOpen(null)} title="Post">{open && (
        <>
          <p className="muted">{when(open.at)}, {fmtTime(minutesOf(open.at))}</p>
          <h2 className="sheet-title">{titleOf(open.body)}</h2>
          {open.body && <p className="post-body">{open.body}</p>}
          <a className="link" href={open.url} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden="true" />&nbsp;{hasLink(open) ? "View on LinkedIn" : "See your posts on LinkedIn"}</a>
          <p className="muted small">LinkedIn&apos;s file doesn&apos;t include likes or impressions, so they aren&apos;t shown.</p>
        </>
      )}</Sheet>
      <ImportSheet open={importing} onClose={() => setImporting(false)} has={posts.length} />
    </div>
  );
}
