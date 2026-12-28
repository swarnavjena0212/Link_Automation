"use client";
import { useMemo, useState } from "react";
import { ExternalLink, Upload } from "lucide-react";
import { fmtDay, fmtNum, fmtTime, minutesOf } from "@/lib/format";
import { hasLink, titleOf } from "@/lib/linkedin-import";
import type { MyPost } from "@/lib/workspace";
import { Head } from "./bits";
import { ImportSheet } from "./ImportSheet";
import { Sheet } from "./Sheet";
import { TimeMachine } from "./TimeMachine";

const PAGE = 50;
const when = (at: number) => (Date.now() - at < 300 * 86_400_000 ? fmtDay(at) : new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }));

export function MyPosts({ posts }: { posts: MyPost[] }) {
  const [importing, setImporting] = useState(false);
  const [open, setOpen] = useState<MyPost | null>(null);
  const [shown, setShown] = useState(PAGE);
  const [find, setFind] = useState("");
  const moments = useMemo(() => posts.map((p) => ({ id: p.id, at: p.at, title: titleOf(p.body) })), [posts]);
  const list = useMemo(() => { const q = find.trim().toLowerCase(); return q ? posts.filter((p) => p.body.toLowerCase().includes(q)) : posts; }, [posts, find]);
  const button = <button className={posts.length ? "btn soft" : "btn"} onClick={() => setImporting(true)}><Upload size={18} aria-hidden="true" />{posts.length ? "Import again" : "Import from LinkedIn"}</button>;

  return (
    <>
    {!!posts.length && <TimeMachine items={moments} onOpen={(i) => setOpen(posts[i])} />}
    <div className={posts.length ? "page after" : "page"}>
      {posts.length ? (
        <>
          <header className="head"><div><h2 className="big">All your posts</h2><p className="muted">{fmtNum(posts.length)} since {new Date(posts[posts.length - 1].at).toLocaleDateString("en-GB", { month: "long", year: "numeric" })}. Likes and impressions appear here once LinkedIn shares them.</p></div>{button}</header>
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
          <Head title="Results" />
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
    </>
  );
}
