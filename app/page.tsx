"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import { Chart, ChartTable } from "@/components/Chart";
import { Change, Face, Segmented, Switch } from "@/components/bits";
import { PostSheet, QueueSheet } from "@/components/Sheets";
import { Sky } from "@/components/Sky";
import { AGENTS, METRICS, POSTS, series, total, type Metric, type Post, type QueueItem } from "@/lib/data";
import { dayOffset, fmtDate, fmtDay, fmtNum } from "@/lib/format";
import { useStore } from "@/lib/store";

const show = (m: Metric) => (n: number) => (m === "rate" ? `${n.toFixed(1)}%` : fmtNum(n));

export default function Today() {
  const { next, agents, toggleAgent, people, sources } = useStore();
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
      <Sky item={next} onRead={setRead} />
      <div className="page today">
        <section className="results" aria-labelledby="res">
          <div className="between">
            <h2 id="res">How your posts are doing</h2>
            <Segmented label="Period" value={days} onChange={setDays} options={[{ id: 7, label: "7 days" }, { id: 30, label: "30 days" }]} />
          </div>
          <div className="surface">
            <div className="metrics" role="group" aria-label="Choose what the chart shows">
              {METRICS.map((m) => {
                const t = total(m.id, days);
                return (
                  <button key={m.id} aria-pressed={m.id === metric} onClick={() => setMetric(m.id)}>
                    <span>{m.label}</span><strong>{show(m.id)(t.value)}</strong><Change pct={t.change} />
                  </button>
                );
              })}
            </div>
            {table ? <ChartTable points={points} name={name} format={show(metric)} /> : <Chart points={points} name={name} format={show(metric)} height={270} />}
            <div className="between foot">
              <p className="muted small">{table ? "" : <><i className="key" />Day a post went out. </>}Change is against the {days} days before.</p>
              <button className="link" onClick={() => setTable(!table)}>{table ? "Show chart" : "Show table"}</button>
            </div>
          </div>
        </section>

        <section aria-labelledby="ag">
          <h2 id="ag">Your agents</h2>
          <ul className="agents">
            {AGENTS.map((a) => (
              <li key={a.id} data-on={agents[a.id]}>
                <div><Link href={a.href}>{a.name}</Link><p className="muted">{!agents[a.id] ? a.off : a.id === "scout" ? `Reading ${reading} website${reading === 1 ? "" : "s"} for ideas` : a.on}</p></div>
                <Switch on={agents[a.id]} onChange={() => toggleAgent(a.id)} label={`${a.name} agent`} />
              </li>
            ))}
          </ul>
        </section>

        <section className="latest" aria-labelledby="lp">
          <div className="between"><h2 id="lp">Latest posts</h2><Link href="/posts" className="link">All posts</Link></div>
          <ul className="rows">
            {POSTS.slice(0, 4).map((p) => (
              <li key={p.id}><button onClick={() => setPost(p)}>
                <span className="grow"><strong>{p.topic}</strong><span className="muted small">{fmtDay(p.publishedAt)}</span></span>
                <span className="figure"><strong>{fmtNum(p.counts.impressions)}</strong><span className="muted small">impressions</span></span>
                <span className="figure hide-s"><strong>{p.counts.comments}</strong><span className="muted small">comments</span></span>
              </button></li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="pp">
          <div className="between"><h2 id="pp">People to meet</h2><Link href="/people" className="link">See all</Link></div>
          {people.length ? (
            <ul className="mini">
              {people.slice(0, 3).map((p) => <li key={p.id}><Face name={p.name} hue={p.hue} /><div><strong>{p.name}</strong><p className="muted small">{p.why}</p></div></li>)}
            </ul>
          ) : <p className="muted">You have seen everyone for today.</p>}
        </section>
      </div>
      <PostSheet post={post} onClose={() => setPost(null)} />
      <QueueSheet item={read} onClose={() => setRead(null)} />
    </>
  );
}
