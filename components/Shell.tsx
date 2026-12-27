"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore, type ReactNode } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { CalendarClock, ChartNoAxesColumn, Clock, Newspaper, Sunrise, UsersRound } from "lucide-react";
import { StoreProvider, useNow, useStore } from "@/lib/store";
import { levelOf, scoreAt } from "@/lib/timing";
import type { Workspace } from "@/lib/workspace";
import { Earth } from "./Earth";

const NAV = [
  { href: "/", label: "Today", icon: Sunrise },
  { href: "/timing", label: "Best time", icon: Clock },
  { href: "/posts", label: "Posts", icon: ChartNoAxesColumn },
  { href: "/queue", label: "Queue", icon: CalendarClock },
  { href: "/research", label: "Research", icon: Newspaper },
  { href: "/people", label: "People", icon: UsersRound },
];
// Signed in, your queue is real. These parts still wait for LinkedIn and the other agents.
const SAMPLE: Record<string, string> = { "/": "Sample results", "/timing": "Sample activity", "/research": "Sample ideas", "/people": "Sample people" };
const noop = () => () => {};

export function Shell({ workspace, children }: { workspace: Workspace | null; children: ReactNode }) {
  // Screens depend on the viewer's clock and timezone, so they render in the browser only.
  const ready = useSyncExternalStore(noop, () => true, () => false);
  return (
    <MotionConfig reducedMotion="user">
      <StoreProvider workspace={workspace}>
        <Nav ready={ready} />
        {ready && <Earth />}
        <main id="main">{ready ? children : <div className="boot" />}</main>
        <ToastView />
      </StoreProvider>
    </MotionConfig>
  );
}

function Nav({ ready }: { ready: boolean }) {
  const path = usePathname();
  const { queue, agents, email } = useStore();
  const now = useNow();
  const good = ready && agents.timer && levelOf(scoreAt(now)) !== "quiet";
  const waiting = queue.filter((q) => q.status === "review").length;
  return (
    <header className="nav">
      <a className="skip" href="#main">Skip to content</a>
      <Link href="/" className="brand">Sundial</Link>
      <nav className="tabs" aria-label="Main">
        {NAV.map(({ href, label, icon: Icon }) => {
          const on = path === href;
          return (
            <Link key={href} href={href} className="tab" aria-current={on ? "page" : undefined}>
              {on && <motion.span layoutId="tab" className="tab-bg" transition={{ type: "spring", bounce: 0, visualDuration: 0.3 }} />}
              <Icon size={22} strokeWidth={1.7} aria-hidden="true" />
              <span>{label}</span>
              {href === "/timing" && good && <i className="now-dot" role="img" aria-label="Now is a good time to post" />}
              {href === "/queue" && waiting > 0 && <b className="count" aria-label={`${waiting} need your OK`}>{waiting}</b>}
            </Link>
          );
        })}
      </nav>
      <span className="sample">{email === null ? "Sample data" : SAMPLE[path]}</span>
    </header>
  );
}

function ToastView() {
  const { toast, dismiss } = useStore();
  return (
    <div className="toast-area" role="status">
      <AnimatePresence>
        {toast && (
          <motion.div key={toast.id} className="toast" initial={{ y: -24, opacity: 0, scale: 0.96 }} animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: -24, opacity: 0, scale: 0.96 }} transition={{ type: "spring", bounce: 0, visualDuration: 0.3 }}>
            <span>{toast.text}</span>
            {toast.undo && <button onClick={() => { toast.undo!(); dismiss(); }}>Undo</button>}
            {toast.href && <a href={toast.href} target="_blank" rel="noopener noreferrer">View</a>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
