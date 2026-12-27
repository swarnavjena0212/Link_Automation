"use client";
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { FINDINGS, PEOPLE, QUEUE, SOURCES, type AgentId, type Finding, type Person, type QueueItem, type Source } from "./data";
import { matchScore } from "./scoring";

type Toast = { id: number; text: string; undo?: () => void };
type Store = {
  queue: QueueItem[]; updateQueue: (id: string, patch: Partial<QueueItem>) => void;
  addDraft: (f: Finding) => void; next: QueueItem | undefined;
  people: Person[]; approved: Person[]; decide: (p: Person, yes: boolean) => void; unapprove: (p: Person) => void;
  findings: Finding[]; drafted: string[];
  sources: Source[]; setSources: (fn: (s: Source[]) => Source[]) => void;
  agents: Record<AgentId, boolean>; toggleAgent: (id: AgentId) => void;
  sheet: string | null; setSheet: (url: string | null) => void;
  toast: Toast | null; say: (text: string, undo?: () => void) => void; dismiss: () => void;
};
const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [queue, setQueue] = useState(QUEUE);
  const [decisions, setDecisions] = useState<Record<string, boolean>>({});
  const [drafted, setDrafted] = useState<string[]>([]);
  const [sources, setSources] = useState(SOURCES);
  const [agents, setAgents] = useState<Record<AgentId, boolean>>({ poster: true, scout: true, matcher: true });
  const [sheet, setSheet] = useState<string | null>(null);
  const [toast, setToast] = useState<Toast | null>(null);

  const say = useCallback((text: string, undo?: () => void) => setToast({ id: Date.now(), text, undo }), []);
  const dismiss = useCallback(() => setToast(null), []);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(dismiss, 6000);
    return () => clearTimeout(t);
  }, [toast, dismiss]);

  const ranked = useMemo(() => [...PEOPLE].sort((a, b) => matchScore(b) - matchScore(a)), []);
  const forget = useCallback((id: string) => setDecisions(({ [id]: _, ...rest }) => rest), []);

  const value: Store = {
    queue,
    updateQueue: (id, patch) => setQueue((q) => q.map((i) => (i.id === id ? { ...i, ...patch } : i))),
    addDraft: (f) => {
      const id = `d-${f.id}`;
      setQueue((q) => [...q, { id, row: null, topic: f.title, body: "", expert: "Research", at: null, status: "draft" }]);
      setDrafted((d) => [...d, f.id]);
      say("Added to your queue as a draft", () => {
        setQueue((q) => q.filter((i) => i.id !== id));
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
    findings: FINDINGS, drafted, sources, setSources, agents,
    toggleAgent: (id) => setAgents((a) => ({ ...a, [id]: !a[id] })),
    sheet, setSheet, toast, say, dismiss,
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
