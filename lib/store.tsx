"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { FINDINGS, PEOPLE, QUEUE, SOURCES, type AgentId, type Finding, type Person, type QueueItem, type Source } from "./data";
import { createItem, createSource, deleteItem, saveSetting, switchSource, updateItem } from "@/app/actions";
import { settle } from "./queue";
import { matchScore } from "./scoring";
import type { SheetReply } from "@/app/sheet/route";
import type { LinkedIn, Workspace } from "./workspace";

type Toast = { id: number; text: string; undo?: () => void; href?: string };
/** What the editor is open on: a saved post, or a new one that may already have a time. */
export type Writing = { item?: QueueItem; at?: number };
/** What the last look at the Google Sheet found. */
export type SheetNews = { reading: boolean; at: number | null; error: string | null; notes: string[] };
type Patch = Partial<Pick<QueueItem, "topic" | "body" | "expert" | "at" | "status">>;
type Store = {
  email: string | null; // null while running on sample data
  linkedin: LinkedIn | null;
  dropItem: (id: string, alsoSaved?: boolean) => void; markSending: (id: string, on: boolean) => void;
  writing: Writing | null; write: (w: Writing | null) => void; // the post editor, open from any screen
  you: boolean; setYou: (open: boolean) => void; // the side panel with your connection and agents
  queue: QueueItem[]; updateQueue: (id: string, patch: Patch) => void;
  addItem: (fields: Pick<QueueItem, "topic" | "body" | "expert" | "at">) => string; removeItem: (id: string) => void;
  addDraft: (f: Finding) => void; next: QueueItem | undefined;
  people: Person[]; approved: Person[]; decide: (p: Person, yes: boolean) => void; unapprove: (p: Person) => void;
  findings: Finding[]; drafted: string[];
  sources: Source[]; addSource: (host: string) => void; toggleSource: (id: string) => void;
  agents: Record<AgentId, boolean>; toggleAgent: (id: AgentId) => void;
  sheet: string | null; sheetNews: SheetNews; readSheet: (url?: string) => Promise<string | null>; dropSheet: () => void;
  toast: Toast | null; say: (text: string, undo?: () => void, href?: string) => void; dismiss: () => void;
};
const Ctx = createContext<Store | null>(null);

export function StoreProvider({ workspace, children }: { workspace: Workspace | null; children: ReactNode }) {
  const [queue, setQueue] = useState(workspace?.queue ?? QUEUE);
  const [decisions, setDecisions] = useState<Record<string, boolean>>({});
  const [drafted, setDrafted] = useState<string[]>([]);
  const [sources, setSources] = useState(workspace?.sources ?? SOURCES);
  const [agents, setAgents] = useState<Record<AgentId, boolean>>(workspace?.agents ?? { poster: true, timer: true, scout: true, matcher: true });
  const [sheet, setSheet] = useState<string | null>(workspace?.sheet ?? null);
  const [sheetNews, setSheetNews] = useState<SheetNews>({ reading: false, at: null, error: null, notes: [] });
  const [you, setYou] = useState(false);
  const [writing, write] = useState<Writing | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);

  const say = useCallback((text: string, undo?: () => void, href?: string) => setToast({ id: Date.now(), text, undo, href }), []);
  const dismiss = useCallback(() => setToast(null), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(dismiss, 6000);
    return () => clearTimeout(t);
  }, [toast, dismiss]);

  // Undo buttons outlive the screen that made them, so they look posts up here, never in an old copy.
  const latest = useRef(queue);
  useEffect(() => { latest.current = queue; }, [queue]);

  // A sheet reading replaces the whole queue, so it must never land on top of a change made meanwhile.
  const changes = useRef(0), saving = useRef(0), reading = useRef(false), lastRead = useRef(0);

  // Screens change at once and save behind the scenes. If saving fails, the change is taken back.
  const save = (run: () => Promise<{ ok: boolean }>, revert: () => void) => {
    if (!workspace) return;
    changes.current++; saving.current++;
    run().catch(() => ({ ok: false })).then(({ ok }) => { saving.current--; if (!ok) { revert(); say("That didn't save. Check your connection and try again."); } });
  };
  const insert = (item: QueueItem) => {
    const { id, topic, body, expert, at, status, file } = item;
    setQueue((q) => [...q, item]);
    save(() => createItem(id, { topic, body, expert, at, status, file }), () => setQueue((q) => q.filter((i) => i.id !== id)));
  };
  const remove = (id: string) => {
    const gone = latest.current.find((i) => i.id === id);
    setQueue((q) => q.filter((i) => i.id !== id));
    save(() => deleteItem(id), () => gone && setQueue((q) => [...q, gone]));
  };

  /** Brings in the Google Sheet. Give a link to choose a sheet. Returns what went wrong, or null. */
  const readSheet = async (url?: string): Promise<string | null> => {
    if (!workspace) { if (url) setSheet(url); return null; }
    if (reading.current) return null;
    reading.current = true;
    setSheetNews((n) => ({ ...n, reading: true }));
    let error: string | null = null, added = 0, changed = 0;
    try {
      for (let tries = 0; ; tries++) {
        for (let i = 0; saving.current && i < 50; i++) await new Promise((r) => setTimeout(r, 100));
        const before = changes.current;
        const r = await fetch("/sheet", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ url, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone }) });
        const reply: SheetReply = r.redirected ? { ok: false, why: "You've been signed out. Refresh the page to sign in." } : await r.json();
        if (!reply.ok) { error = reply.why; break; }
        added += reply.added; changed += reply.changed;
        if (url) setSheet(reply.url);
        if (changes.current !== before || saving.current) { if (tries < 4) continue; error = "Your plan was busy. Try again."; break; }
        setQueue(reply.queue);
        setSheetNews({ reading: false, at: Date.now(), error: null, notes: reply.notes });
        break;
      }
    } catch { error = "Couldn't reach the dashboard. Check your connection and try again."; }
    reading.current = false; lastRead.current = Date.now();
    if (error) setSheetNews((n) => ({ ...n, reading: false, error: url ? null : error }));
    else if (added || changed) say([added && `${added} ${added === 1 ? "post" : "posts"} added`, changed && `${changed} updated`].filter(Boolean).join(", ") + " from your sheet");
    return error;
  };
  // Look at the sheet when the dashboard opens, and on coming back to it, say from editing the sheet.
  const look = useRef(() => {});
  useEffect(() => { look.current = () => { if (workspace && sheet && !writing && Date.now() - lastRead.current > 30_000) void readSheet(); }; });
  useEffect(() => {
    const back = () => { if (document.visibilityState === "visible") look.current(); };
    back();
    document.addEventListener("visibilitychange", back); window.addEventListener("focus", back);
    return () => { document.removeEventListener("visibilitychange", back); window.removeEventListener("focus", back); };
  }, []);

  const ranked = useMemo(() => [...PEOPLE].sort((a, b) => matchScore(b) - matchScore(a)), []);
  const forget = useCallback((id: string) => setDecisions(({ [id]: _, ...rest }) => rest), []);

  const value: Store = {
    email: workspace?.email ?? null,
    you, setYou, writing, write,
    linkedin: workspace?.linkedin ?? null,
    // A published post has already left the saved queue, so only the screen needs to catch up.
    dropItem: (id, alsoSaved) => { changes.current++; if (alsoSaved) remove(id); else setQueue((q) => q.filter((i) => i.id !== id)); },
    markSending: (id, on) => { changes.current++; setQueue((q) => q.map((i) => (i.id === id ? { ...i, sending: on } : i))); },
    queue,
    updateQueue: (id, patch) => {
      const was = latest.current.find((i) => i.id === id);
      if (!was) return;
      const now = settle({ ...was, ...patch, problem: null });
      const back = Object.fromEntries([...Object.keys(patch), "status"].map((k) => [k, was[k as keyof QueueItem]]));
      setQueue((q) => q.map((i) => (i.id === id ? now : i)));
      // Approving covers exactly what was on screen, even if the sheet has changed the saved copy since.
      const seen = now.status === "ready" ? { body: now.body, at: now.at, file: now.file } : {};
      save(() => updateItem(id, { ...seen, ...patch, status: now.status }), () => setQueue((q) => q.map((i) => (i.id === id ? { ...i, ...back } : i))));
    },
    addItem: (fields) => {
      const item = settle({ id: crypto.randomUUID(), row: null, status: "draft", ...fields });
      insert(item);
      return item.id;
    },
    removeItem: (id) => {
      const gone = latest.current.find((i) => i.id === id);
      if (!gone) return;
      remove(id);
      say("Post deleted", () => insert(gone));
    },
    addDraft: (f) => {
      const id = crypto.randomUUID();
      insert({ id, row: null, topic: f.title, body: "", expert: "Research", at: null, status: "draft" });
      setDrafted((d) => [...d, f.id]);
      say("Added to your plan as a draft", () => {
        remove(id);
        setDrafted((d) => d.filter((x) => x !== f.id));
      });
    },
    next: queue.filter((i) => i.status === "ready" && i.at && i.at > Date.now()).sort((a, b) => a.at! - b.at!)[0],
    people: ranked.filter((p) => !(p.id in decisions)),
    approved: ranked.filter((p) => decisions[p.id]),
    decide: (p, yes) => {
      setDecisions((d) => ({ ...d, [p.id]: yes }));
      say(yes ? `${p.name} is on your connect list` : `Skipped ${p.name}`, () => forget(p.id));
    },
    unapprove: (p) => forget(p.id),
    findings: FINDINGS, drafted, sources, agents,
    addSource: (host) => {
      const id = crypto.randomUUID();
      setSources((l) => [...l, { id, url: host, on: true, checked: "" }]);
      save(() => createSource(id, host), () => setSources((l) => l.filter((x) => x.id !== id)));
    },
    toggleSource: (id) => {
      const on = !sources.find((x) => x.id === id)?.on;
      const set = (v: boolean) => setSources((l) => l.map((x) => (x.id === id ? { ...x, on: v } : x)));
      set(on);
      save(() => switchSource(id, on), () => set(!on));
    },
    toggleAgent: (id) => {
      const on = !agents[id];
      setAgents((a) => ({ ...a, [id]: on }));
      if (id === "poster" && workspace) say(on ? "On. Approved posts now publish to LinkedIn at their time" : "Off. Nothing publishes by itself");
      save(() => saveSetting({ [`${id}_on`]: on } as Parameters<typeof saveSetting>[0]), () => setAgents((a) => ({ ...a, [id]: !on })));
    },
    sheet, sheetNews, readSheet,
    dropSheet: () => { const was = sheet; setSheet(null); setSheetNews({ reading: false, at: null, error: null, notes: [] }); save(() => saveSetting({ sheet_url: null }), () => setSheet(was)); },
    toast, say, dismiss,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const s = useContext(Ctx);
  if (!s) throw new Error("useStore must be used inside StoreProvider");
  return s;
}

/** Current time, refreshed every 20 seconds. */
export function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 20_000);
    return () => clearInterval(t);
  }, []);
  return now;
}
