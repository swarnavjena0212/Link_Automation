"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Chart, ChartTable } from "@/components/Chart";
import { Change, Count, Segmented, Switch } from "@/components/bits";
import { LinkedInRow } from "@/components/LinkedIn";
import { NextPost } from "@/components/NextPost";
import { PostSheet, QueueSheet } from "@/components/Sheets";
import { AGENTS, METRICS, POSTS, series, total, type Metric, type Post, type QueueItem } from "@/lib/data";
import { dayOffset, fmtDate, fmtDay, fmtNum } from "@/lib/format";
import { titleOf } from "@/lib/linkedin-import";
import { useNow, useStore } from "@/lib/store";
import { signOut } from "@/app/actions";

const show = (m: Metric) => (n: number) => (m === "rate" ? `${n.toFixed(1)}%` : fmtNum(n));

export default function Today() {
  const { next, agents, toggleAgent, sources, email, latest, linkedin } = useStore();
  const now = useNow();
  const connected = !!linkedin?.account && linkedin.account.until > now;
  const reading = sources.filter((s) => s.on).length;
  const [metric, setMetric] = useState<Metric>("impressions");
  const [days, setDays] = useState(30);
  const [table, setTable] = useState(false);
  const [post, setPost] = useState<Post | null>(null);
  const [read, setRead] = useState<QueueItem | null>(null);

  const points = useMemo(() => series(metric, days).map((d) => ({
    label: fmtDate(d.at), value: d.value, mark: POSTS.find((p) => dayOffset(p.publishedAt) === dayOffset(d.at))?.topic,
  })), [metric, days]);
  const name = METRICS.find((m) => m.id === metric)!.label;

  return (
    <>
    <NextPost item={next} onRead={setRead} />
    <div className="page today">

      <section aria-labelledby="res">
        <div className="between">
          <h2 id="res">Results</h2>
          <Segmented label="Period" value={days} onChange={setDays} options={[{ id: 7, label: "7 days" }, { id: 30, label: "30 days" }]} />
        </div>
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
      </section>

      <section aria-labelledby="lp">
        <div className="between"><h2 id="lp">Latest posts</h2><Link href="/posts" className="link">See all</Link></div>
        <ul className="glass group list">
          {email !== null && latest.map((p) => (
            <li key={p.id}><a className="item" href={p.url} target="_blank" rel="noopener noreferrer">
              <span className="grow"><strong>{titleOf(p.body)}</strong><span className="muted small">{fmtDay(p.at)}</span></span>
            </a></li>
          ))}
          {email !== null && !latest.length && <li><Link className="item" href="/posts"><span className="grow"><strong>Import your past posts</strong><span className="muted small">Your real posts will show here</span></span></Link></li>}
          {email === null && POSTS.slice(0, 3).map((p) => (
            <li key={p.id}><button className="item" onClick={() => setPost(p)}>
              <span className="grow"><strong>{p.topic}</strong><span className="muted small">{fmtDay(p.publishedAt)}</span></span>
              <span className="figure">{fmtNum(p.counts.impressions)}<span className="muted small">impressions</span></span>
            </button></li>
          ))}
        </ul>
      </section>

      <LinkedInRow />

      <section aria-labelledby="ag">
        <h2 id="ag">Agents</h2>
        <ul className="glass group list">
          {AGENTS.map((a) => (
            <li key={a.id} className="item">
              <div className="grow"><Link href={a.href}><strong>{a.name}</strong></Link><span className="muted small">{!agents[a.id] ? a.off : a.id === "poster" && linkedin && !connected ? "Connect LinkedIn first. Nothing can go out yet" : a.id === "scout" ? `Reading ${reading} website${reading === 1 ? "" : "s"} for ideas` : a.on}</span></div>
              <Switch on={agents[a.id]} onChange={() => toggleAgent(a.id)} label={`${a.name} agent`} />
            </li>
          ))}
        </ul>
        {email !== null && <form action={signOut} className="account"><span className="muted small">Signed in as {email}</span><button className="link small">Sign out</button></form>}
      </section>

    </div>
      <PostSheet post={post} onClose={() => setPost(null)} />
      <QueueSheet item={read} onClose={() => setRead(null)} />
    </>
  );
}
