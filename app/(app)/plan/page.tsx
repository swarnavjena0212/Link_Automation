"use client";
import { useMemo, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Check, CircleDashed, Clock, Plus, Sheet as SheetIcon } from "lucide-react";
import { Orbit, TURN, type Day } from "@/components/Orbit";
import type { QueueItem } from "@/lib/data";
import { atDay, dayOffset, fmtAgo, fmtDay, fmtTime, minutesOf } from "@/lib/format";
import { CITIES, homeCity, launch } from "@/lib/scene";
import { HEADINGS, sheetRef } from "@/lib/sheet";
import { useNow, useStore } from "@/lib/store";
import { DAYS, bestMinute, nextSlot } from "@/lib/timing";

const STATUS = {
  ready: { label: "Ready", icon: Check }, review: { label: "Needs your OK", icon: Clock }, draft: { label: "Draft", icon: CircleDashed },
};
const PROBLEM = {
  refused: "LinkedIn didn't accept this. Nothing was published",
  limit: "LinkedIn's daily limit was reached. Nothing was published",
  login: "LinkedIn needs connecting again. Nothing was published",
  file: "The photos couldn't be sent. Check their link in your sheet. Nothing was published",
};

/** One question: what's going out, and when? */
export default function Plan() {
  const { queue, write, agents } = useStore();
  const now = useNow();
  const asked = Number(useSearchParams().get("day"));
  const [day, setDay] = useState(Number.isInteger(asked) && asked > 0 && asked < TURN ? asked : 0);

  const sorted = useMemo(() => [...queue].sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity)), [queue]);
  const on = (d: number) => sorted.filter((q) => q.at !== null && dayOffset(q.at, now) === d);
  /** The time a new post for this day starts with. Null once today has no time left. */
  const free = (d: number) => bestMinute(new Date(atDay(d)).getDay(), d === 0 ? nextSlot(now) : 0);

  const days: Day[] = Array.from({ length: TURN }, (_, d) => {
    const posts = on(d), min = free(d);
    return { at: atDay(d), title: posts[0]?.topic ?? null, more: Math.max(0, posts.length - 1), waiting: posts.some((q) => q.status === "review"), note: !agents.timer || min === null ? "Free" : `Best at ${fmtTime(min).replace(":00", "")}` };
  });
  const today = on(day), min = free(day);
  const groups: [string, QueueItem[]][] = [
    ["Time has passed", sorted.filter((q) => q.at !== null && dayOffset(q.at, now) < 0)],
    ["No time yet", sorted.filter((q) => q.at === null)],
    [`After ${fmtDay(atDay(TURN - 1))}`, sorted.filter((q) => q.at !== null && dayOffset(q.at, now) >= TURN)],
  ];

  return (
    <>
      <Orbit days={days} day={day} onDay={setDay} />
      <div className="page plan">
        <h1 className="sr">Plan</h1>
        <section aria-labelledby="day" aria-live="polite">
          <div className="between"><h2 id="day">{day < 2 ? fmtDay(atDay(day)) : new Date(atDay(day)).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}</h2>
            {min !== null && <button className={today.length ? "btn soft" : "btn"} onClick={() => write({ at: atDay(day, agents.timer ? min : Math.max(540, day === 0 ? nextSlot(now) : 0)) })}><Plus size={18} aria-hidden="true" />Write for this day</button>}
          </div>
          {today.length ? <ul className="glass group list">{today.map((q) => <Row key={q.id} q={q} now={now} />)}</ul>
            : <p className="muted free">{min === null ? "Today is nearly over. Turn to another day to plan a post." : agents.timer ? `Nothing planned. ${fmtTime(min)} is the best time that day.` : "Nothing planned."}</p>}
        </section>
        {groups.map(([name, list]) => !!list.length && (
          <section key={name}><h2>{name}</h2><ul className="glass group list">{list.map((q) => <Row key={q.id} q={q} now={now} />)}</ul></section>
        ))}
        <section aria-labelledby="gs"><h2 id="gs">Google Sheet</h2><SheetLink /></section>
      </div>
    </>
  );
}

function Row({ q, now }: { q: QueueItem; now: number }) {
  const { write, updateQueue, say, agents, email } = useStore();
  const router = useRouter();
  const S = STATUS[q.status];
  const past = q.at !== null && q.at < now;
  const going = past && !!email && agents.poster && q.status === "ready" && now - q.at! < 900_000;
  const approve = () => {
    updateQueue(q.id, { status: "ready" });
    launch(CITIES.filter((c) => c !== homeCity()).map((c) => c.at));
    say(email && agents.poster && !past ? "Approved. It publishes at its time" : "Approved", () => updateQueue(q.id, { status: "review" }));
  };
  // The dial covers the next seven days. Anything later is set in the editor.
  const time = () => (agents.timer && (q.at === null || dayOffset(q.at, now) < DAYS) ? router.push(`/timing?post=${q.id}`) : write({ item: q }));
  return (
    <li className="item row">
      <div className="grow">
        <button className="row-title" onClick={() => write({ item: q })}>{q.topic}</button>
        <span className="muted small">{[q.expert, q.file && "With photos", q.row && `Sheet row ${q.row}`].filter(Boolean).join(" · ")}</span>
        {q.problem ? <span className="warn small">{PROBLEM[q.problem]}</span> : past && !q.sending && <span className="warn small">{going ? "Going out now. Refresh to check" : "This time has passed"}</span>}
      </div>
      {!q.sending && <button className="chip" onClick={time} aria-label={`${q.at ? "Change" : "Choose"} the time for ${q.topic}`}><Clock size={16} aria-hidden="true" />{q.at ? `${dayOffset(q.at, now) < 0 || dayOffset(q.at, now) >= TURN ? `${fmtDay(q.at)}, ` : ""}${fmtTime(minutesOf(q.at))}` : "Choose a time"}</button>}
      {q.sending ? <button className="btn soft" onClick={() => write({ item: q })}>Check LinkedIn</button>
        : q.status === "review" ? <button className="btn" onClick={approve}>Approve</button>
        : <span className={`state ${q.status}`}><S.icon size={16} aria-hidden="true" />{S.label}</span>}
    </li>
  );
}

function SheetLink() {
  const { sheet, sheetNews: news, readSheet, dropSheet, say, email } = useStore();
  const now = useNow();
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (news.reading) return;
    if (!sheetRef(url)) return setError("Paste the full link to a Google Sheet, copied from your browser's address bar.");
    setError("");
    setError((await readSheet(url.trim())) ?? "");
  };
  if (sheet) return (
    <div className="glass group sheet-link">
      <SheetIcon size={22} aria-hidden="true" />
      <div className="grow" role="status">
        <strong>{news.reading ? "Reading your sheet…" : news.error ? "Your sheet couldn't be read" : email ? "Your sheet is connected" : "Sheet link added"}</strong>
        <p className={`small ${news.error ? "warn" : "muted"}`}>{news.error ?? (!email ? "Sign in to read it." : news.at ? `Checked ${now - news.at < 60_000 ? "just now" : fmtAgo(Math.floor((now - news.at) / 60_000))}. New rows wait for your OK.` : "New rows wait for your OK.")}</p>
        {!news.error && !!news.notes.length && <ul className="notes small warn">{news.notes.slice(0, 5).map((n) => <li key={n}>{n}</li>)}{news.notes.length > 5 && <li>And {news.notes.length - 5} more.</li>}</ul>}
      </div>
      <a className="link" href={sheet} target="_blank" rel="noopener noreferrer">Open sheet</a>
      <button className="link" disabled={news.reading} onClick={dropSheet}>Disconnect</button>
      {email && <button className="btn soft" disabled={news.reading} onClick={() => void readSheet()}>Check now</button>}
    </div>
  );
  // Tabs between the headings put each one in its own column when pasted.
  const copy = () => navigator.clipboard.writeText(HEADINGS.join("\t")).then(() => say("Copied. Click the first cell of your sheet and paste"), () => say(`Type these in the first row: ${HEADINGS.join(", ")}`));
  return (
    <form className="glass group sheet-link" onSubmit={submit} noValidate>
      <SheetIcon size={22} aria-hidden="true" />
      <div className="grow">
        <label htmlFor="sheet"><strong>Fill your plan from a Google Sheet</strong></label>
        <p className="small muted">First row: {HEADINGS.join(", ")}. Photos is a Google Drive link to a PDF, and can stay empty. Then press Share and choose Anyone with the link, Viewer. Anyone who has the link can read it.</p>
      </div>
      <button type="button" className="link" onClick={copy}>Copy headings</button>
      <div className="sheet-url">
        <input id="sheet" type="url" placeholder="https://docs.google.com/spreadsheets/..." value={url} onChange={(e) => setUrl(e.target.value)} aria-invalid={!!error} aria-describedby={error ? "sheet-err" : undefined} />
        <button className="btn soft" disabled={news.reading}>{news.reading ? "Reading…" : "Connect"}</button>
      </div>
      {error && <p id="sheet-err" className="error" role="alert">{error}</p>}
    </form>
  );
}
