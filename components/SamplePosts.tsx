"use client";
import { useMemo, useState } from "react";
import { Count, Head, Segmented } from "@/components/bits";
import { PostSheet } from "@/components/Sheets";
import { POSTS, total, type Post } from "@/lib/data";
import { fmtDay, fmtNum } from "@/lib/format";

type Sort = "new" | "impressions" | "comments";
const rate = (p: Post) => ((p.counts.likes + p.counts.comments + p.counts.reposts) / p.counts.impressions) * 100;

/** The sample version, shown until someone is signed in. */
export function SamplePosts() {
  const [sort, setSort] = useState<Sort>("new");
  const [open, setOpen] = useState<Post | null>(null);
  const list = useMemo(() => [...POSTS].sort((a, b) => (sort === "new" ? b.publishedAt - a.publishedAt : b.counts[sort] - a.counts[sort])), [sort]);
  return (
    <div className="page">
      <p className="mega"><Count value={total("impressions", 30).value} format={fmtNum} /></p>
      <p className="mega-note">impressions in the last 30 days</p>
      <Head title="Posts">
        <Segmented label="Sort posts" value={sort} onChange={setSort} options={[{ id: "new", label: "Newest" }, { id: "impressions", label: "Most seen" }, { id: "comments", label: "Most discussed" }]} />
      </Head>
      <div className="glass table-wrap">
        <table className="posts">
          <thead><tr><th>Post</th><th className="num">Impressions</th><th className="num">Likes</th><th className="num">Comments</th><th className="num">Reposts</th><th className="num">Engagement</th></tr></thead>
          <tbody>
            {list.map((p) => (
              <tr key={p.id} onClick={() => setOpen(p)}>
                <td className="t-main"><button onClick={(e) => { e.stopPropagation(); setOpen(p); }}>{p.topic}</button><span className="muted small">{fmtDay(p.publishedAt)} · {p.format}</span></td>
                <td data-l="Impressions" className="num">{fmtNum(p.counts.impressions)}</td>
                <td data-l="Likes" className="num">{fmtNum(p.counts.likes)}</td>
                <td data-l="Comments" className="num">{fmtNum(p.counts.comments)}</td>
                <td data-l="Reposts" className="num">{fmtNum(p.counts.reposts)}</td>
                <td data-l="Engagement" className="num">{rate(p).toFixed(1)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <PostSheet post={open} onClose={() => setOpen(null)} />
    </div>
  );
}
