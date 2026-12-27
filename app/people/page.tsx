"use client";
import { useState } from "react";
import { AnimatePresence, motion, useMotionValue, useTransform } from "motion/react";
import { MapPin, UserPlus, X } from "lucide-react";
import { Face, Head } from "@/components/bits";
import type { Person } from "@/lib/data";
import { useStore } from "@/lib/store";

export default function People() {
  const { people, approved, decide, unapprove } = useStore();
  const [dir, setDir] = useState(1);
  const choose = (p: Person, yes: boolean) => { setDir(yes ? 1 : -1); decide(p, yes); };
  const top = people[0];
  return (
    <div className="page">
      <Head title="People" />
      <div className="split people">
        <section aria-label="Suggested people">
          <div className="deck">
            <AnimatePresence custom={dir} initial={false}>
              {people.slice(0, 3).map((p, i) => <Card key={p.id} p={p} i={i} dir={dir} onChoose={choose} />).reverse()}
            </AnimatePresence>
            {!top && <div className="deck-empty"><h2>That is everyone for now</h2><p className="muted">New people appear here as the Matchmaker finds them.</p></div>}
          </div>
          {top && (
            <div className="deck-actions">
              <button className="btn soft" onClick={() => choose(top, false)}><X size={18} aria-hidden="true" />Skip</button>
              <button className="btn" onClick={() => choose(top, true)}><UserPlus size={18} aria-hidden="true" />Connect</button>
            </div>
          )}
        </section>
        <section aria-labelledby="ok">
          <h2 id="ok">Your connect list</h2>
          {approved.length ? (
            <ul className="mini">
              {approved.map((p) => <li key={p.id}><Face name={p.name} hue={p.hue} /><div className="grow"><strong>{p.name}</strong><p className="muted small">{p.role}</p></div><button className="link" onClick={() => unapprove(p)} aria-label={`Remove ${p.name}`}>Remove</button></li>)}
            </ul>
          ) : <p className="muted">Swipe right on someone, or press Connect. Nobody hears from you until you choose them.</p>}
        </section>
      </div>
    </div>
  );
}

function Card({ p, i, dir, onChoose }: { p: Person; i: number; dir: number; onChoose: (p: Person, yes: boolean) => void }) {
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-300, 300], [-9, 9]);
  const yes = useTransform(x, [30, 130], [0, 1]);
  const no = useTransform(x, [-130, -30], [1, 0]);
  return (
    <motion.article className="card" style={{ x, rotate, zIndex: 3 - i }} aria-hidden={i > 0} inert={i > 0}
      variants={{ away: (d: number) => ({ x: d * 640, opacity: 0, transition: { type: "spring", bounce: 0, visualDuration: 0.4 } }) }}
      initial={{ scale: 0.88, y: 40, opacity: 0 }} animate={{ scale: 1 - i * 0.05, y: i * 20, opacity: 1, x: 0 }} exit="away" custom={dir}
      transition={{ type: "spring", bounce: 0.12, visualDuration: 0.35 }}
      drag={i === 0 ? "x" : false} dragConstraints={{ left: 0, right: 0 }} dragElastic={1} whileDrag={{ cursor: "grabbing" }}
      onDragEnd={(_, g) => { const end = g.offset.x + g.velocity.x * 0.25; if (Math.abs(end) > 170) onChoose(p, end > 0); }}>
      <motion.span className="stamp yes" style={{ opacity: yes }}>Connect</motion.span>
      <motion.span className="stamp no" style={{ opacity: no }}>Skip</motion.span>
      <Face name={p.name} hue={p.hue} size={84} />
      <h2>{p.name}</h2>
      <p>{p.role}</p>
      <p className="muted small place"><MapPin size={15} aria-hidden="true" />{p.place} · {p.signals.mutuals} in common</p>
      <p className="why">{p.why}</p>
      <div className="msg"><span className="muted small">Opening message</span><p>{p.message}</p></div>
    </motion.article>
  );
}
