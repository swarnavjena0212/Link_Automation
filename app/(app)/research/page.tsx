"use client";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Check, Plus } from "lucide-react";
import { Head, Switch } from "@/components/bits";
import { fmtAgo } from "@/lib/format";
import { useStore } from "@/lib/store";

export default function Research() {
  const { findings, drafted, addDraft, sources, addSource, toggleSource, agents } = useStore();
  const [url, setUrl] = useState("");
  const [error, setError] = useState("");
  const add = (e: FormEvent) => {
    e.preventDefault();
    let host = "";
    try { host = new URL(/^https?:\/\//.test(url.trim()) ? url.trim() : `https://${url.trim()}`).hostname.replace(/^www\./, ""); } catch {}
    if (!host.includes(".")) return setError("Enter a website, like example.com");
    if (sources.some((s) => s.url === host)) return setError("That website is already on the list");
    addSource(host);
    setUrl(""); setError("");
  };
  return (
    <div className="page">
      <Head title="Ideas"><nav className="seg" aria-label="Discover"><Link href="/research" aria-current="page">Ideas</Link><Link href="/people">People</Link></nav>{!agents.scout && <span className="state">Researcher is paused</span>}</Head>
      <div className="split">
        <section aria-labelledby="ideas">
          <h2 id="ideas">Ideas for your next post</h2>
          <ul className="glass group ideas">
            {findings.map((f) => {
              const done = drafted.includes(f.id);
              return (
                <li key={f.id}>
                  <p className="muted small">{f.source} · {fmtAgo(f.agoMin)}</p>
                  <h3>{f.title}</h3>
                  <p className="muted">{f.summary}</p>
                  <button className="btn soft" disabled={done} onClick={() => addDraft(f)}>{done ? <><Check size={17} aria-hidden="true" />In your plan</> : <><Plus size={17} aria-hidden="true" />Add to plan</>}</button>
                </li>
              );
            })}
          </ul>
        </section>
        <section aria-labelledby="src">
          <h2 id="src">Websites it reads</h2>
          <ul className="glass group list">
            {sources.map((s) => (
              <li key={s.id} className="item">
                <div className="grow"><strong>{s.url}</strong><span className="muted small">{!s.on ? "Off" : s.checked ? `Checked ${s.checked}` : "Not checked yet"}</span></div>
                <Switch on={s.on} label={`Read ${s.url}`} onChange={() => toggleSource(s.id)} />
              </li>
            ))}
          </ul>
          <form className="add" onSubmit={add} noValidate>
            <input aria-label="Website to add" placeholder="example.com" value={url} onChange={(e) => setUrl(e.target.value)} aria-invalid={!!error} aria-describedby={error ? "src-err" : undefined} />
            <button className="btn">Add</button>
            {error && <p id="src-err" className="error" role="alert">{error}</p>}
          </form>
        </section>
      </div>
    </div>
  );
}
