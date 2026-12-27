"use client";
import { useState, type FormEvent } from "react";
import { Check, CircleDashed, Clock, Sheet as SheetIcon } from "lucide-react";
import { Head } from "@/components/bits";
import { QueueSheet } from "@/components/Sheets";
import type { QueueItem } from "@/lib/data";
import { toInput } from "@/lib/format";
import { useStore } from "@/lib/store";

const STATUS = {
  ready: { label: "Ready", icon: Check }, review: { label: "Needs your OK", icon: Clock }, draft: { label: "Draft", icon: CircleDashed },
};

export default function Queue() {
  const { queue, updateQueue, say } = useStore();
  const [open, setOpen] = useState<QueueItem | null>(null);
  const list = [...queue].sort((a, b) => (a.at ?? Infinity) - (b.at ?? Infinity));
  return (
    <div className="page">
      <Head title="Queue" />
      <SheetLink />
      <ul className="queue">
        {list.map((q) => {
          const S = STATUS[q.status];
          const past = q.at !== null && q.at < Date.now();
          return (
            <li key={q.id}>
              <div className="grow">
                <button className="q-title" onClick={() => setOpen(q)}>{q.topic}</button>
                <span className="muted small">{q.expert}{q.row ? ` · Sheet row ${q.row}` : ""}</span>
              </div>
              <div className="q-time">
                <input type="datetime-local" aria-label={`Posting time for ${q.topic}`} value={q.at ? toInput(q.at) : ""}
                  onChange={(e) => updateQueue(q.id, { at: e.target.value ? new Date(e.target.value).getTime() : null })} />
                {past && <span className="warn small">This time has passed</span>}
              </div>
              <div className="q-state">
                {q.status === "review" ? (
                  <button className="btn" onClick={() => { updateQueue(q.id, { status: "ready" }); say("Approved", () => updateQueue(q.id, { status: "review" })); }}>Approve</button>
                ) : <span className={`state ${q.status}`}><S.icon size={16} aria-hidden="true" />{S.label}</span>}
              </div>
            </li>
          );
        })}
      </ul>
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
    <div className="sheet-link"><SheetIcon size={22} aria-hidden="true" /><p className="grow"><strong>Sheet link added.</strong> Topics will load once the database is connected.</p><button className="link" onClick={() => setSheet(null)}>Change</button></div>
  );
  return (
    <form className="sheet-link" onSubmit={submit} noValidate>
      <SheetIcon size={22} aria-hidden="true" />
      <label className="grow" htmlFor="sheet"><strong>Google Sheet with your topics</strong></label>
      <input id="sheet" type="url" placeholder="https://docs.google.com/spreadsheets/..." value={url} onChange={(e) => setUrl(e.target.value)} aria-invalid={!!error} aria-describedby={error ? "sheet-err" : undefined} />
      <button className="btn">Add sheet</button>
      {error && <p id="sheet-err" className="error" role="alert">{error}</p>}
    </form>
  );
}
