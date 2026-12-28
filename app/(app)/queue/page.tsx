"use client";
import { useState, type FormEvent } from "react";
import { Check, CircleDashed, Clock, Plus, Sheet as SheetIcon } from "lucide-react";
import { Head } from "@/components/bits";
import { QueueSheet } from "@/components/Sheets";
import type { QueueItem } from "@/lib/data";
import { toInput } from "@/lib/format";
import { spring, sun } from "@/lib/scene";
import { useStore } from "@/lib/store";

const STATUS = {
  ready: { label: "Ready", icon: Check }, review: { label: "Needs your OK", icon: Clock }, draft: { label: "Draft", icon: CircleDashed },
};

const PROBLEM = {
  refused: "LinkedIn didn't accept this. Nothing was published",
  limit: "LinkedIn's daily limit was reached. Nothing was published",
  login: "LinkedIn needs connecting again. Nothing was published",
};

export default function Queue() {
  const { queue, updateQueue, say, agents, email } = useStore();
  const [open, setOpen] = useState<QueueItem | "new" | null>(null);
  const list = [...queue].sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity));
  return (
    <div className="page">
      <Head title="Queue"><button className="btn" onClick={() => setOpen("new")}><Plus size={18} aria-hidden="true" />New post</button></Head>
      <SheetLink />
      {!list.length && <div className="glass group queue-empty"><h2>Your queue is empty</h2><p className="muted">Write your first post, give it a time, and it appears here.</p></div>}
      {!!list.length && <ul className="glass group queue">
        {list.map((q) => {
          const S = STATUS[q.status];
          const past = q.at !== null && q.at < Date.now();
          return (
            <li key={q.id} onPointerEnter={() => q.at && spring(sun, q.at)} onPointerLeave={() => spring(sun, Date.now())} onFocus={() => q.at && spring(sun, q.at)}>
              <div className="grow">
                <button className="q-title" onClick={() => setOpen(q)}>{q.topic}</button>
                <span className="muted small">{[q.expert, q.row && `Sheet row ${q.row}`].filter(Boolean).join(" · ")}</span>
              </div>
              <div className="q-time">
                <input type="datetime-local" aria-label={`Posting time for ${q.topic}`} value={q.at ? toInput(q.at) : ""} disabled={q.sending}
                  onChange={(e) => updateQueue(q.id, { at: e.target.value ? new Date(e.target.value).getTime() : null })} />
                {q.problem ? <span className="warn small">{PROBLEM[q.problem]}</span> : past && !q.sending && <span className="warn small">{email && agents.poster && q.status === "ready" && Date.now() - q.at! < 900_000 ? "Going out now. Refresh to check" : "This time has passed"}</span>}
              </div>
              <div className="q-state">
                {q.sending ? <button className="btn soft" onClick={() => setOpen(q)}>Check LinkedIn</button> : q.status === "review" ? (
                  <button className="btn" onClick={() => { updateQueue(q.id, { status: "ready" }); say(email && agents.poster && !past ? "Approved. It publishes at its time" : "Approved", () => updateQueue(q.id, { status: "review" })); }}>Approve</button>
                ) : <span className={`state ${q.status}`}><S.icon size={16} aria-hidden="true" />{S.label}</span>}
              </div>
            </li>
          );
        })}
      </ul>}
      <QueueSheet item={open} onClose={() => setOpen(null)} />
    </div>
  );
}

function SheetLink() {
  const { sheet, setSheet } = useStore();
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!/^https:\/\/docs\.google\.com\/spreadsheets\/d\/[\w-]+/.test(url.trim())) return setError("Paste the full link to a Google Sheet. It starts with docs.google.com/spreadsheets.");
    setError("");
    setSheet(url.trim());
  };
  if (sheet) return (
    <div className="glass group sheet-link"><SheetIcon size={22} aria-hidden="true" /><p className="grow"><strong>Sheet link added.</strong> Reading topics from it is the next thing to build.</p><button className="link" onClick={() => setSheet(null)}>Change</button></div>
  );
  return (
    <form className="glass group sheet-link" onSubmit={submit} noValidate>
      <SheetIcon size={22} aria-hidden="true" />
      <label className="grow" htmlFor="sheet"><strong>Google Sheet with your topics</strong></label>
      <input id="sheet" type="url" placeholder="https://docs.google.com/spreadsheets/..." value={url} onChange={(e) => setUrl(e.target.value)} aria-invalid={!!error} aria-describedby={error ? "sheet-err" : undefined} />
      <button className="btn">Add sheet</button>
      {error && <p id="sheet-err" className="error" role="alert">{error}</p>}
    </form>
  );
}
