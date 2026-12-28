"use client";
import { useEffect } from "react";
import { UserRound } from "lucide-react";
import { signOut } from "@/app/actions";
import { AGENTS } from "@/lib/data";
import { useNow, useStore } from "@/lib/store";
import { Switch } from "./bits";
import { LinkedInRow, useLinkedInResult } from "./LinkedIn";
import { Sheet } from "./Sheet";

/** Everything you set up once: the LinkedIn connection, the agents and your account. */
export function You() {
  const { you, setYou, email, linkedin, agents, toggleAgent } = useStore();
  const now = useNow();
  useLinkedInResult();
  const connected = !!linkedin?.account && linkedin.account.until > now;
  const needs = !!linkedin?.available && !connected;
  // Signed in, say plainly which agents don't do real work yet.
  const note = (id: string, on: string) => {
    if (email === null) return on;
    if (id === "poster") return connected ? on : "Connect LinkedIn first. Nothing can go out yet";
    return id === "timer" ? "Suggests times, using sample activity for now" : "Not built yet. Shows samples for now";
  };
  return (
    <>
      <button className="you" onClick={() => setYou(true)} aria-haspopup="dialog" aria-label={needs ? "You. LinkedIn needs connecting" : "You"}>
        <UserRound size={20} strokeWidth={1.8} aria-hidden="true" />{needs && <i />}
      </button>
      <Sheet open={you} onClose={() => setYou(false)} title="You">
        <div className="you-body">
          <h2 className="sheet-title">You</h2>
          <LinkedInRow />
          <section aria-labelledby="ag">
            <h3 id="ag">Agents</h3>
            <ul className="group list plain">
              {AGENTS.map((a) => (
                <li key={a.id} className="item">
                  <div className="grow"><strong>{a.name}</strong><span className="muted small">{agents[a.id] ? note(a.id, a.on) : a.off}</span></div>
                  <Switch on={agents[a.id]} onChange={() => toggleAgent(a.id)} label={`${a.name} agent`} />
                </li>
              ))}
            </ul>
          </section>
          {email !== null && <form action={signOut} className="account"><span className="muted small">Signed in as {email}</span><button className="btn soft">Sign out</button></form>}
        </div>
      </Sheet>
    </>
  );
}
