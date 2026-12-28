"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { FINDINGS, PEOPLE, QUEUE, SOURCES, type AgentId, type Finding, type Person, type QueueItem, type Source } from "./data";
import { createItem, createSource, deleteItem, saveSetting, switchSource, updateItem } from "@/app/actions";
import { settle } from "./queue";
import { matchScore } from "./scoring";
import type { LinkedIn, Workspace } from "./workspace";

type Toast = { id: number; text: string; undo?: () => void; href?: string };
/** What the editor is open on: a saved post, or a new one that may already have a time. */
export type Writing = { item?: QueueItem; at?: number };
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
  sheet: string | null; setSheet: (url: string | null) => void;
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

  // Screens change at once and save behind the scenes. If saving fails, the change is taken back.
  const save = (run: () => Promise<{ ok: boolean }>, revert: () => void) => {
    if (!workspace) return;
    run().catch(() => ({ ok: false })).then(({ ok }) => { if (!ok) { revert(); say("That didn't save. Check your connection and try again."); } });
  };
  const insert = (item: QueueItem) => {
    const { id, topic, body, expert, at, status } = item;
    setQueue((q) => [...q, item]);
    save(() => createItem(id, { topic, body, expert, at, status }), () => setQueue((q) => q.filter((i) => i.id !== id)));
  };
  const remove = (id: string) => {
    const gone = latest.current.find((i) => i.id === id);
    setQueue((q) => q.filter((i) => i.id !== id));
    save(() => deleteItem(id), () => gone && setQueue((q) => [...q, gone]));
  };

  const ranked = useMemo(() => [...PEOPLE].sort((a, b) => matchScore(b) - matchScore(a)), []);
  const forget = useCallback((id: string) => setDecisions(({ [id]: _, ...rest }) => rest), []);

  const value: Store = {
    email: workspace?.email ?? null,
    you, setYou, writing, write,
    linkedin: workspace?.linkedin ?? null,
    // A published post has already left the saved queue, so only the screen needs to catch up.
    dropItem: (id, alsoSaved) => (alsoSaved ? remove(id) : setQueue((q) => q.filter((i) => i.id !== id))),
    markSending: (id, on) => setQueue((q) => q.map((i) => (i.id === id ? { ...i, sending: on } : i))),
    queue,
    updateQueue: (id, patch) => {
      const was = latest.current.find((i) => i.id === id);
      if (!was) return;
      const now = settle({ ...was, ...patch, problem: null });
      const back = Object.fromEntries([...Object.keys(patch), "status"].map((k) => [k, was[k as keyof QueueItem]]));
      setQueue((q) => q.map((i) => (i.id === id ? now : i)));
      save(() => updateItem(id, { ...patch, status: now.status }), () => setQueue((q) => q.map((i) => (i.id === id ? { ...i, ...back } : i))));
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
    sheet,
    setSheet: (url) => { const was = sheet; setSheet(url); save(() => saveSetting({ sheet_url: url }), () => setSheet(was)); }, toast, say, dismiss,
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
