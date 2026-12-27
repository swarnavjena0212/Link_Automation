"use client";
import { useState } from "react";
import { Heart, MessageCircle, Repeat2 } from "lucide-react";
import { activityFor, type Activity, type Post, type QueueItem } from "@/lib/data";
import { DAY, fmtAgo, fmtDate, fmtDay, fmtNum, fmtTime, minutesOf } from "@/lib/format";
import { Segmented } from "./bits";
import { Chart } from "./Chart";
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
      <Chart name="Impressions" height={180} format={fmtNum} points={post.daily.map((value, i) => ({ value, label: fmtDate(post.publishedAt + i * DAY) }))} />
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

export function QueueSheet({ item, onClose }: { item: QueueItem | null; onClose: () => void }) {
  return (
    <Sheet open={!!item} onClose={onClose} title="Scheduled post">
      {item && (
        <>
          <p className="muted">{item.at ? `${fmtDay(item.at)}, ${fmtTime(minutesOf(item.at))}` : "No time yet"} · {item.expert}</p>
          <h2 className="sheet-title">{item.topic}</h2>
          <p className="post-body">{item.body || "The post has not been written yet."}</p>
        </>
      )}
    </Sheet>
  );
}
