"use client";
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, ChartNoAxesColumn, Clock, FileText, Newspaper, PenLine, Search, Sunrise, UserRound, UsersRound, type LucideIcon } from "lucide-react";
import { fmtDay } from "@/lib/format";
import { useStore } from "@/lib/store";

type Choice = { id: string; label: string; hint?: string; icon: LucideIcon; run: () => void };

/** Jump anywhere: Ctrl K on Windows, ⌘K on a Mac, or the search button. */
export function Quick() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const key = (e: globalThis.KeyboardEvent) => {
      if (e.key.toLowerCase() !== "k" || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
      e.preventDefault();
      // Another panel is open: finishing or closing that comes first.
      if (!document.querySelector("dialog[open]:not(.quick)")) setOpen((o) => !o);
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, []);
  return (
    <>
      <button className="round" onClick={() => setOpen(true)} aria-label="Search and jump" aria-haspopup="dialog" aria-keyshortcuts="Control+K Meta+K"><Search size={19} strokeWidth={1.9} aria-hidden="true" /></button>
      {open && <Palette onClose={() => setOpen(false)} />}
    </>
  );
}

function Palette({ onClose }: { onClose: () => void }) {
  const { queue, write, setYou, email } = useStore();
  const router = useRouter();
  const box = useRef<HTMLDialogElement>(null);
  const list = useId();
  const [find, setFind] = useState("");
  const [at, setAt] = useState(0);
  useEffect(() => { box.current!.showModal(); }, []);

  const all = useMemo<Choice[]>(() => {
    const go = (href: string) => () => router.push(href);
    const mark = email === null ? undefined : "Samples only";
    return [
      { id: "write", label: "Write a post", icon: PenLine, run: () => write({}) },
      { id: "today", label: "Today", icon: Sunrise, run: go("/") },
      { id: "plan", label: "Plan", icon: CalendarClock, run: go("/plan") },
      { id: "results", label: "Results", icon: ChartNoAxesColumn, run: go("/results") },
      { id: "time", label: "Find the best time to post", icon: Clock, run: go("/timing") },
      { id: "you", label: "You: LinkedIn, agents, sign out", icon: UserRound, run: () => setYou(true) },
      { id: "ideas", label: "Ideas to write about", hint: mark, icon: Newspaper, run: go("/research") },
      { id: "people", label: "People to meet", hint: mark, icon: UsersRound, run: go("/people") },
      ...queue.map((q) => ({ id: q.id, label: q.topic, hint: q.at ? fmtDay(q.at) : "No time yet", icon: FileText, run: () => write({ item: q }) })),
    ];
  }, [queue, email, router, write, setYou]);
  const words = find.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const shown = all.filter((c) => words.every((w) => c.label.toLowerCase().includes(w))).slice(0, words.length ? 8 : 6);
  const on = Math.min(at, shown.length - 1);

  const pick = (c?: Choice) => { if (!c) return; onClose(); c.run(); };
  const key = (e: KeyboardEvent) => {
    const by = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (by && shown.length) { e.preventDefault(); setAt((on + by + shown.length) % shown.length); }
    if (e.key === "Enter") { e.preventDefault(); pick(shown[on]); }
  };
  return (
    <dialog ref={box} className="quick" aria-label="Search and jump" onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="quick-box">
        <div className="quick-find"><Search size={20} aria-hidden="true" />
          <input autoFocus placeholder="Where to?" aria-label="Search and jump" role="combobox" aria-expanded="true" aria-controls={list} aria-activedescendant={shown[on] && `${list}-${on}`} value={find} onChange={(e) => { setFind(e.target.value); setAt(0); }} onKeyDown={key} />
          <button className="link small" onClick={onClose}>Close</button>
        </div>
        <ul id={list} role="listbox" aria-label="Results">
          {shown.map((c, i) => (
            <li key={c.id} id={`${list}-${i}`} role="option" aria-selected={i === on} onPointerMove={() => setAt(i)} onClick={() => pick(c)}>
              <c.icon size={19} strokeWidth={1.7} aria-hidden="true" /><span className="grow">{c.label}</span>{c.hint && <span className="muted small">{c.hint}</span>}
            </li>
          ))}
        </ul>
        {!shown.length && <p className="muted quick-none" role="status">Nothing matches that.</p>}
      </div>
    </dialog>
  );
}
