"use client";
import { useMemo, useState, type FormEvent } from "react";
import { Clock, Heart, MessageCircle, Repeat2 } from "lucide-react";
import { activityFor, type Activity, type Post, type QueueItem } from "@/lib/data";
import { photosUrl } from "@/lib/photos";
import { DAY, fmtAgo, fmtDate, fmtDay, fmtNum, fmtTime, minutesOf, toInput } from "@/lib/format";
import { useNow, useStore } from "@/lib/store";
import { nextBest } from "@/lib/timing";
import { Segmented } from "./bits";
import { Chart } from "./Chart";
import { PostNow } from "./LinkedIn";
import { Sheet } from "./Sheet";

const ICON = { like: Heart, comment: MessageCircle, repost: Repeat2 };
const VERB = { like: "liked this", comment: "commented", repost: "reposted this" };
const FILTERS: { id: "all" | Activity["kind"]; label: string }[] = [
  { id: "all", label: "All" }, { id: "comment", label: "Comments" }, { id: "like", label: "Likes" }, { id: "repost", label: "Reposts" },
];

export function PostSheet({ post, onClose }: { post: Post | null; onClose: () => void }) {
  return <Sheet open={!!post} onClose={onClose} title="Post details">{post && <PostDetail post={post} />}</Sheet>;
}

function PostDetail({ post }: { post: Post }) {
  const [filter, setFilter] = useState<(typeof FILTERS)[number]["id"]>("all");
  const c = post.counts;
  const daily = useMemo(() => post.daily.map((value, i) => ({ value, label: fmtDate(post.publishedAt + i * DAY) })), [post]);
  const rows: [string, string][] = [
    ["Impressions", fmtNum(c.impressions)], ["Likes", fmtNum(c.likes)], ["Comments", fmtNum(c.comments)],
    ["Reposts", fmtNum(c.reposts)], ["Saves", fmtNum(c.saves)], ["Link clicks", fmtNum(c.clicks)],
  ];
  const feed = activityFor(post).filter((a) => filter === "all" || a.kind === filter);
  return (
    <>
      <p className="muted">{fmtDay(post.publishedAt)}, {fmtTime(minutesOf(post.publishedAt))} · {post.format}</p>
      <h2 className="sheet-title">{post.topic}</h2>
      <p className="post-body">{post.body}</p>
      <dl className="facts">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
      <h3>Impressions since posting</h3>
      <Chart name="Impressions" height={180} format={fmtNum} points={daily} />
      <div className="between"><h3>Latest activity</h3></div>
      <Segmented label="Filter activity" value={filter} options={FILTERS} onChange={setFilter} />
      <ul className="feed">
        {feed.map((a) => {
          const Icon = ICON[a.kind];
          return (
            <li key={a.id}>
              <Icon size={18} aria-hidden="true" />
              <div><p><strong>{a.who}</strong> {VERB[a.kind]}</p>{a.text && <p className="quote">{a.text}</p>}<p className="muted small">{a.role} · {fmtAgo(a.agoMin)}</p></div>
            </li>
          );
        })}
      </ul>
    </>
  );
}

const LIMIT = 3000; // LinkedIn's own limit for one post

/** Write or edit a post. Any screen opens it with `write` from the store. */
export function QueueSheet() {
  const { writing, write } = useStore();
  const close = () => write(null);
  return <Sheet open={!!writing} onClose={close} title={writing?.item ? "Edit post" : "New post"}>{writing && <Editor item={writing.item ?? null} start={writing.at} onClose={close} />}</Sheet>;
}

function Editor({ item, start, onClose }: { item: QueueItem | null; start?: number; onClose: () => void }) {
  const { queue, addItem, updateQueue, removeItem, say, agents } = useStore();
  const best = nextBest(useNow());
  const live = item && (queue.find((q) => q.id === item.id) ?? item);
  const [topic, setTopic] = useState(item?.topic ?? "");
  const [body, setBody] = useState(item?.body ?? "");
  const [expert, setExpert] = useState(item?.expert ?? "");
  const [at, setAt] = useState(item?.at ? toInput(item.at) : start ? toInput(start) : "");
  const [error, setError] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!topic.trim()) return setError("Give the post a title, so you can find it in your plan.");
    if (body.length > LIMIT) return setError(`LinkedIn allows ${fmtNum(LIMIT)} characters. This is ${fmtNum(body.length - LIMIT)} over.`);
    const fields = { topic: topic.trim(), body, expert: expert.trim(), at: at ? new Date(at).getTime() : null };
    if (item) updateQueue(item.id, fields); else addItem(fields);
    say(item ? "Changes saved" : "Added to your plan");
    onClose();
  };
  return (
    <form className="editor" onSubmit={submit} noValidate>
      <h2 className="sheet-title">{item ? "Edit post" : "New post"}</h2>
      {live?.sending && <PostNow item={live} changed={false} onClose={onClose} />}
      <label>Title, only you see this<input value={topic} maxLength={300} onChange={(e) => setTopic(e.target.value)} aria-invalid={!!error && !topic.trim()} /></label>
      <label>Post text<textarea rows={11} value={body} onChange={(e) => setBody(e.target.value)} aria-invalid={body.length > LIMIT} /></label>
      <p className={`small ${body.length > LIMIT ? "error" : "muted"}`}>{fmtNum(body.length)} of {fmtNum(LIMIT)} characters</p>
      {live?.file && <p className="small">Photos go out with this post. <a className="link" href={photosUrl(live.file)} target="_blank" rel="noopener noreferrer">Open them</a></p>}
      <label>Subject<input value={expert} maxLength={100} placeholder="For example, AI agents" onChange={(e) => setExpert(e.target.value)} /></label>
      <label>Posting time<input type="datetime-local" value={at} onChange={(e) => setAt(e.target.value)} /></label>
      {agents.timer && toInput(best.at) !== at && at !== (start ? toInput(start) : null) && <button type="button" className="chip" onClick={() => setAt(toInput(best.at))}><Clock size={16} aria-hidden="true" />Use the best time: {fmtDay(best.at)}, {fmtTime(best.min)}</button>}
      {error && <p className="error" role="alert">{error}</p>}
      <div className="editor-actions">
        <button className="btn" disabled={live?.sending}>{item ? "Save" : "Add to plan"}</button>
        {item && <button type="button" className="btn soft danger" onClick={() => { removeItem(item.id); onClose(); }}>Delete</button>}
      </div>
      {live && !live.sending && <PostNow item={live} changed={body !== live.body} onClose={onClose} />}
    </form>
  );
}
