"use client";
import { useMemo, useState } from "react";
import { Chart, ChartTable } from "@/components/Chart";
import { Change, Count, Head, Segmented } from "@/components/bits";
import { PostSheet } from "@/components/Sheets";
import { TimeMachine } from "@/components/TimeMachine";
import { METRICS, POSTS, series, total, type Metric, type Post } from "@/lib/data";
import { dayOffset, fmtDate, fmtDay, fmtNum } from "@/lib/format";

type Sort = "new" | "impressions" | "comments";
const rate = (p: Post) => ((p.counts.likes + p.counts.comments + p.counts.reposts) / p.counts.impressions) * 100;

const NEWEST = [...POSTS].sort((a, b) => b.publishedAt - a.publishedAt);
const MOMENTS = NEWEST.map((p) => ({ id: p.id, at: p.publishedAt, title: p.topic, note: `${fmtNum(p.counts.impressions)} impressions · ${fmtNum(p.counts.likes)} likes` }));

/** The sample version, shown until someone is signed in. */
export function SamplePosts() {
  const [sort, setSort] = useState<Sort>("new");
  const [open, setOpen] = useState<Post | null>(null);
  const list = useMemo(() => [...POSTS].sort((a, b) => (sort === "new" ? b.publishedAt - a.publishedAt : b.counts[sort] - a.counts[sort])), [sort]);
  return (
    <>
    <TimeMachine items={MOMENTS} onOpen={(i) => setOpen(NEWEST[i])} />
    <div className="page after">
      <Numbers />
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
    </>
  );
}

const show = (m: Metric) => (n: number) => (m === "rate" ? `${n.toFixed(1)}%` : fmtNum(n));

function Numbers() {
  const [metric, setMetric] = useState<Metric>("impressions");
  const [days, setDays] = useState(30);
  const [table, setTable] = useState(false);
  const points = useMemo(() => series(metric, days).map((d) => ({
    label: fmtDate(d.at), value: d.value, mark: POSTS.find((p) => dayOffset(p.publishedAt) === dayOffset(d.at))?.topic,
  })), [metric, days]);
  const name = METRICS.find((m) => m.id === metric)!.label;
  return (
    <>
      <Head title="Last month"><Segmented label="Period" value={days} onChange={setDays} options={[{ id: 7, label: "7 days" }, { id: 30, label: "30 days" }]} /></Head>
      <div className="glass group results">
        <div className="metrics" role="group" aria-label="Choose what the chart shows">
          {METRICS.map((m) => {
            const t = total(m.id, days);
            return (
              <button key={m.id} aria-pressed={m.id === metric} onClick={() => setMetric(m.id)}>
                <span>{m.label}</span><strong><Count value={t.value} format={show(m.id)} /></strong><Change pct={t.change} />
              </button>
            );
          })}
        </div>
        {table ? <ChartTable points={points} name={name} format={show(metric)} /> : <Chart points={points} name={name} format={show(metric)} height={230} />}
        <div className="between foot">
          <p className="muted small">Compared with the previous {days} days</p>
          <button className="link small" onClick={() => setTable(!table)}>{table ? "Show chart" : "Show table"}</button>
        </div>
      </div>
    </>
  );
}
