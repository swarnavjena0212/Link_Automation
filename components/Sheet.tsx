"use client";
import { useEffect, useRef, type ReactNode } from "react";
import { AnimatePresence, motion } from "motion/react";
import { X } from "lucide-react";

/** Side panel. Slides in from the right; drag or flick it right to dismiss. */
export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  return <AnimatePresence>{open && <Panel onClose={onClose} title={title}>{children}</Panel>}</AnimatePresence>;
}

function Panel({ onClose, title, children }: { onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    const back = document.activeElement as HTMLElement | null;
    d.showModal(); // the browser handles focus trapping and Escape
    document.documentElement.style.overflow = "hidden";
    return () => { document.documentElement.style.overflow = ""; back?.focus?.(); };
  }, []);
  return (
    <dialog ref={ref} className="sheet-root" aria-label={title} onCancel={(e) => { e.preventDefault(); onClose(); }}>
      <motion.div className="scrim" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />
      <motion.div className="sheet" initial={{ x: "105%" }} animate={{ x: 0 }} exit={{ x: "105%" }}
        transition={{ type: "spring", bounce: 0, visualDuration: 0.35 }}
        drag="x" dragDirectionLock dragConstraints={{ left: 0, right: 0 }} dragElastic={{ left: 0.04, right: 1 }}
        onDragEnd={(_, i) => { if (i.offset.x + i.velocity.x * 0.2 > 200) onClose(); }}>
        <button className="icon-btn close" onClick={onClose} aria-label="Close"><X size={20} aria-hidden="true" /></button>
        {children}
      </motion.div>
    </dialog>
  );
}
