"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useSyncExternalStore, type ReactNode } from "react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { CalendarClock, ChartNoAxesColumn, Moon, Newspaper, Sun, Sunrise, UsersRound } from "lucide-react";
import { StoreProvider, useStore } from "@/lib/store";

const NAV = [
  { href: "/", label: "Today", icon: Sunrise },
  { href: "/posts", label: "Posts", icon: ChartNoAxesColumn },
  { href: "/queue", label: "Queue", icon: CalendarClock },
  { href: "/research", label: "Research", icon: Newspaper },
  { href: "/people", label: "People", icon: UsersRound },
];
const noop = () => () => {};

export function Shell({ children }: { children: ReactNode }) {
  // Screens depend on the viewer's clock and timezone, so they render in the browser only.
  const ready = useSyncExternalStore(noop, () => true, () => false);
  return (
    <MotionConfig reducedMotion="user">
      <StoreProvider>
        <Nav />
        <main id="main">{ready ? children : <div className="boot" />}</main>
        <ToastView />
      </StoreProvider>
    </MotionConfig>
  );
}

function Nav() {
  const path = usePathname();
  const { queue } = useStore();
  const waiting = queue.filter((q) => q.status === "review").length;
  return (
    <header className="nav">
      <a className="skip" href="#main">Skip to content</a>
      <Link href="/" className="brand glass" aria-label="Sundial, go to Today">
        <svg viewBox="0 0 28 28" width="24" height="24" aria-hidden="true">
          <path d="M3 20a11 11 0 0 1 22 0" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="20.6" cy="11" r="4.6" fill="var(--sun)" />
        </svg>
        <span>Sundial</span>
      </Link>
      <nav className="tabs glass" aria-label="Main">
        {NAV.map(({ href, label, icon: Icon }) => {
          const on = path === href;
          return (
            <Link key={href} href={href} className="tab" aria-current={on ? "page" : undefined}>
              {on && <motion.span layoutId="tab" className="tab-bg" transition={{ type: "spring", bounce: 0, visualDuration: 0.3 }} />}
              <Icon size={19} aria-hidden="true" />
              <span>{label}</span>
              {href === "/queue" && waiting > 0 && <b className="count" aria-label={`${waiting} need your OK`}>{waiting}</b>}
            </Link>
          );
        })}
      </nav>
      <div className="nav-end">
      <span className="sample glass">Sample data</span>
      <button className="theme glass" onClick={flipTheme} aria-label="Switch light or dark theme">
        <Moon size={19} className="to-dark" aria-hidden="true" />
        <Sun size={19} className="to-light" aria-hidden="true" />
      </button>
      </div>
    </header>
  );
}

function flipTheme() {
  const root = document.documentElement;
  const dark = root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches;
  root.dataset.theme = dark ? "light" : "dark";
  try { localStorage.setItem("theme", root.dataset.theme); } catch {}
}

function ToastView() {
  const { toast, dismiss } = useStore();
  return (
    <div className="toast-area" role="status">
      <AnimatePresence>
        {toast && (
          <motion.div key={toast.id} className="toast" initial={{ y: 24, opacity: 0, scale: 0.96 }} animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 24, opacity: 0, scale: 0.96 }} transition={{ type: "spring", bounce: 0, visualDuration: 0.3 }}>
            <span>{toast.text}</span>
            {toast.undo && <button onClick={() => { toast.undo!(); dismiss(); }}>Undo</button>}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
