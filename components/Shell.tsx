"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { CalendarClock, ChartNoAxesColumn, Compass, Sunrise } from "lucide-react";
import { StoreProvider, useStore } from "@/lib/store";
import { lightAt } from "@/lib/daylight";
import { minutesOf } from "@/lib/format";
import { sun } from "@/lib/scene";
import type { Workspace } from "@/lib/workspace";
import { Earth } from "./Earth";
import { Quick } from "./Quick";
import { QueueSheet } from "./Sheets";
import { You } from "./You";

const NAV = [
  { href: "/", label: "Today", icon: Sunrise },
  { href: "/plan", label: "Plan", icon: CalendarClock },
  { href: "/results", label: "Results", icon: ChartNoAxesColumn },
  { href: "/research", label: "Discover", icon: Compass },
];
/** Screens that belong to a tab without being one. */
const HOME: Record<string, string> = { "/timing": "/plan", "/people": "/research" };
// Signed in, your posts are real. These parts still wait for real numbers.
const SAMPLE: Record<string, string> = { "/plan": "Sample activity", "/timing": "Sample activity", "/research": "Sample ideas", "/people": "Sample people" };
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
        {ready && <><Light /><QueueSheet /></>}
        <ToastView />
      </StoreProvider>
    </MotionConfig>
  );
}

function Nav({ ready }: { ready: boolean }) {
  const path = usePathname();
  const { queue, email, next } = useStore();
  const waiting = queue.filter((q) => q.status === "review").length;
  return (
    <header className="nav">
      <a className="skip" href="#main">Skip to content</a>
      <Link href="/" className="brand">Sundial</Link>
      <nav className="tabs" aria-label="Main">
        {NAV.filter((n) => email === null || n.href !== "/research").map(({ href, label, icon: Icon }) => {
          const on = (HOME[path] ?? path) === href;
          return (
            <Link key={href} href={href} className="tab" aria-current={on ? "page" : undefined}>
              {on && <motion.span layoutId="tab" className="tab-bg" transition={{ type: "spring", bounce: 0, visualDuration: 0.3 }} />}
              <Icon size={22} strokeWidth={1.7} aria-hidden="true" />
              <span>{label}</span>
              {href === "/plan" && waiting > 0 && <b className="count" aria-label={`${waiting} need your OK`}>{waiting}</b>}
            </Link>
          );
        })}
      </nav>
      <div className="corner">
        <span className="sample">{email === null ? "Sample data" : path === "/" ? next && "Sample activity" : SAMPLE[path]}</span>
        {ready && <><Quick /><You /></>}
      </div>
    </header>
  );
}

/** The accent colour is the colour of the light: orange at dawn, blue by day, violet at night. */
function Light() {
  useEffect(() => {
    let was = "";
    const paint = (ts: number) => { const c = lightAt(minutesOf(ts)); if (c !== was) document.documentElement.style.setProperty("--sun", was = c); };
    paint(sun.get() || Date.now());
    return sun.on("change", paint);
  }, []);
  return null;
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
