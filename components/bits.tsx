"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { animate, useReducedMotion } from "motion/react";
import { ArrowDownRight, ArrowUpRight } from "lucide-react";

export function Change({ pct }: { pct: number }) {
  const up = pct >= 0;
  const Icon = up ? ArrowUpRight : ArrowDownRight;
  return <span className={up ? "change up" : "change down"}><Icon size={15} aria-hidden="true" /><span className="sr">{up ? "up" : "down"} </span>{Math.abs(Math.round(pct))}%</span>;
}
export function Switch({ on, onChange, label }: { on: boolean; onChange: () => void; label: string }) {
  return <button className="switch" role="switch" aria-checked={on} aria-label={label} onClick={onChange}><span /></button>;
}
export function Face({ name, size = 40 }: { name: string; size?: number }) {
  return <span className="face" aria-hidden="true" style={{ width: size, height: size, fontSize: size * 0.36 }}>{name.split(" ").map((n) => n[0]).join("")}</span>;
}
export function Head({ title, children }: { title: string; children?: ReactNode }) {
  return <header className="head"><h1>{title}</h1>{children}</header>;
}
export function Segmented<T extends string | number>({ value, options, onChange, label }: { value: T; options: { id: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="seg" role="group" aria-label={label}>
      {options.map((o) => <button key={o.id} aria-pressed={o.id === value} onClick={() => onChange(o.id)}>{o.label}</button>)}
    </div>
  );
}

/** A number that counts to its new value. Interrupting it continues from what is on screen. */
export function Count({ value, format }: { value: number; format: (n: number) => string }) {
  const still = useReducedMotion();
  const [n, setN] = useState(value);
  const live = useRef(value);
  useEffect(() => {
    const set = (v: number) => { live.current = v; setN(v); };
    if (still) return set(value);
    const a = animate(live.current, value, { type: "spring", bounce: 0, visualDuration: 0.45, onUpdate: set });
    return () => a.stop();
  }, [value, still]);
  return <>{format(n)}</>;
}
