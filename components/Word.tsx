"use client";
import { useEffect, useRef, type CSSProperties } from "react";
import { calm } from "@/lib/scene";

/**
 * Giant lettering that rises from behind the planet, and stretches toward the mouse.
 * One variable font covers every width, so letters change shape instead of swapping.
 */
export function Word({ text, small, className = "" }: { text: string; small?: string; className?: string }) {
  const box = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (calm()) return;
    const el = box.current!;
    let raf = 0, mouse: { x: number; y: number } | null = null;
    const pull = new WeakMap<Element, number>();
    const step = () => {
      raf = 0;
      let moving = false;
      const size = el.offsetHeight || 1;
      const letters = [...el.children] as HTMLElement[];
      const spots = letters.map((l) => l.getBoundingClientRect()); // read everything first, then write
      letters.forEach((l, i) => {
        const b = spots[i];
        const far = mouse ? Math.hypot(mouse.x - (b.left + b.width / 2), (mouse.y - (b.top + b.height / 2)) * 0.8) / size : 9;
        const goal = Math.exp(-((far / 0.75) ** 2)), was = pull.get(l) ?? 0;
        const now = was + (goal - was) * 0.14;
        if (Math.abs(goal - now) > 0.004) moving = true;
        pull.set(l, now);
        l.style.fontVariationSettings = `"wdth" ${(96 + now * 26).toFixed(1)}, "wght" ${Math.round(720 + now * 180)}`;
      });
      if (moving) raf = requestAnimationFrame(step);
    };
    const wake = () => { raf ||= requestAnimationFrame(step); };
    const move = (e: PointerEvent) => { if (e.pointerType === "mouse") { mouse = { x: e.clientX, y: e.clientY }; wake(); } };
    const leave = () => { mouse = null; wake(); };
    addEventListener("pointermove", move);
    document.documentElement.addEventListener("pointerleave", leave);
    return () => { cancelAnimationFrame(raf); removeEventListener("pointermove", move); document.documentElement.removeEventListener("pointerleave", leave); };
  }, []);
  return (
    <span className={`word ${className}`} style={{ "--n": Math.max(5, text.length) } as CSSProperties}>
      <span className="sr">{text}{small && ` ${small}`}</span>
      <span ref={box} className="letters" aria-hidden="true">{[...text].map((c, i) => <span key={i} style={{ "--i": i } as CSSProperties}>{c === " " ? "\u00a0" : c}</span>)}</span>
      {small && <small aria-hidden="true">{small}</small>}
    </span>
  );
}
