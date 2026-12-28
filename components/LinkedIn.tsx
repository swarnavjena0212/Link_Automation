"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { disconnect, postNow, sendAgain, startConnect } from "@/app/linkedin/actions";
import type { QueueItem } from "@/lib/data";
import { fmtDate } from "@/lib/format";
import { useStore } from "@/lib/store";

const RESULT: Record<string, string> = {
  connected: "LinkedIn is connected", cancelled: "LinkedIn wasn't connected. You pressed cancel", failed: "Couldn't connect LinkedIn. Try again",
};

/** Says how connecting went, once LinkedIn sends you back. Runs where it is always on screen. */
export function useLinkedInResult() {
  const { say } = useStore();
  useEffect(() => {
    const result = new URLSearchParams(location.search).get("linkedin");
    if (!result) return;
    history.replaceState(null, "", location.pathname);
    if (Object.hasOwn(RESULT, result)) say(RESULT[result]);
  }, [say]);
}

/** The connection row in You. */
export function LinkedInRow() {
  const { linkedin, say } = useStore();
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  if (!linkedin) return null;
  const { account, available } = linkedin;
  const live = account && account.until > Date.now();
  const connect = async () => {
    setBusy(true);
    const url = await startConnect().catch(() => null);
    if (url) location.assign(url); else { setBusy(false); say(RESULT.failed); }
  };
  const end = async () => {
    setBusy(true);
    const { ok } = await disconnect().catch(() => ({ ok: false }));
    setBusy(false); setSure(false);
    say(ok ? "LinkedIn is disconnected" : "That didn't work. Try again");
  };
  return (
    <section aria-labelledby="li">
      <h3 id="li">LinkedIn</h3>
      <div className="group list plain"><div className="item">
        <div className="grow">
          <strong>{live ? account.name : account ? "Your connection has ended" : available ? "Not connected" : "Not set up yet"}</strong>
          <span className="muted small">{live ? `Connected until ${fmtDate(account.until)}` : available ? "Connect to publish approved posts" : "Waiting for your LinkedIn app"}</span>
        </div>
        {live
          ? sure ? <><button className="btn soft danger" disabled={busy} onClick={end}>Disconnect</button><button className="btn soft" onClick={() => setSure(false)}>Keep</button></> : <button className="link" onClick={() => setSure(true)}>Disconnect</button>
          : available && <button className="btn" disabled={busy} onClick={connect}>{busy ? "Opening LinkedIn" : account ? "Connect again" : "Connect"}</button>}
      </div></div>
    </section>
  );
}

/** Publishing one approved post, with a clear yes first. */
export function PostNow({ item, changed, onClose }: { item: QueueItem; changed: boolean; onClose: () => void }) {
  const { linkedin, say, dropItem, markSending } = useStore();
  const router = useRouter();
  const [step, setStep] = useState<"idle" | "sure" | "busy">("idle");
  const [error, setError] = useState("");
  if (!linkedin?.account || linkedin.account.until < Date.now() || (item.status !== "ready" && !item.sending)) return null;

  const post = async () => {
    setStep("busy"); setError("");
    const r = await postNow(item.id, item.body, item.file ?? "").catch(() => ({ state: "check" as const }));
    if (r.state === "posted") { dropItem(item.id); router.refresh(); say("Posted to LinkedIn", undefined, r.url ?? undefined); return onClose(); }
    setStep("idle");
    if (r.state === "check") markSending(item.id, true); else setError(r.why);
  };
  const retry = async () => {
    setStep("busy");
    const { ok } = await sendAgain(item.id).catch(() => ({ ok: false }));
    setStep("idle");
    if (ok) markSending(item.id, false); else setError("Give LinkedIn a minute, look once more, then try again.");
  };

  if (item.sending) return (
    <div className="post-now" role="alert">
      <p><strong>Check LinkedIn first.</strong> LinkedIn didn&apos;t confirm this post, so it may or may not be published.</p>
      <div className="editor-actions">
        <button type="button" className="btn" disabled={step === "busy"} onClick={() => { dropItem(item.id, true); say("Removed from your plan"); onClose(); }}>It&apos;s there</button>
        <button type="button" className="btn soft" disabled={step === "busy"} onClick={retry}>It isn&apos;t there</button>
      </div>
      {error && <p className="error">{error}</p>}
    </div>
  );
  return (
    <div className="post-now">
      {step === "idle"
        ? <button type="button" className="btn soft" disabled={changed} onClick={() => setStep("sure")}>{changed ? "Save before posting" : "Post now"}</button>
        : <>
          <p ref={(el) => el?.parentElement?.scrollIntoView({ block: "end" })}>This publishes to LinkedIn as <strong>{linkedin.account.name}</strong>. Anyone can see it.</p>
          <div className="editor-actions">
            <button type="button" className="btn" disabled={step === "busy"} onClick={post}>{step === "busy" ? "Posting" : "Post publicly"}</button>
            <button type="button" className="btn soft" disabled={step === "busy"} onClick={() => setStep("idle")}>Cancel</button>
          </div>
        </>}
      {error && <p className="error" role="alert">{error}</p>}
    </div>
  );
}
