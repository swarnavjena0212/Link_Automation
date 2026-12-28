"use client";
import { useRouter } from "next/navigation";
import { useState, type DragEvent } from "react";
import { FileUp } from "lucide-react";
import { importPosts, removePosts } from "@/app/actions";
import { fmtDate, fmtNum } from "@/lib/format";
import { ImportError, readExport, titleOf, type ImportResult } from "@/lib/linkedin-import";
import { useStore } from "@/lib/store";
import { Sheet } from "./Sheet";

export function ImportSheet({ open, onClose, has }: { open: boolean; onClose: () => void; has: number }) {
  return <Sheet open={open} onClose={onClose} title="Import from LinkedIn">{open && <Importer onClose={onClose} has={has} />}</Sheet>;
}

/** Splits posts into requests small enough for the server to accept. */
function batches(posts: ImportResult["posts"]) {
  const out: ImportResult["posts"][] = [[]];
  let size = 0;
  for (const p of posts) {
    const n = new Blob([p.body]).size * 1.2 + p.url.length + 60;
    if (size + n > 400_000 || out[out.length - 1].length >= 200) { out.push([]); size = 0; }
    out[out.length - 1].push(p); size += n;
  }
  return out;
}

function Importer({ onClose, has }: { onClose: () => void; has: number }) {
  const router = useRouter();
  const { say } = useStore();
  const [found, setFound] = useState<ImportResult | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [over, setOver] = useState(false);
  const [sure, setSure] = useState(false);

  const read = async (file?: File) => {
    if (!file || busy) return;
    setError(""); setFound(null); setBusy("Reading your file");
    try {
      const result = await readExport(file);
      if (result.posts.length) setFound(result);
      else setError(result.skipped ? "None of the posts in that file could be read. Tell Claude, so the reader can be fixed." : "That file has no posts in it.");
    } catch (e) { setError(e instanceof ImportError ? e.message : "That file couldn't be read. Try downloading it again."); }
    setBusy("");
  };
  const save = async () => {
    if (!found) return;
    setError("");
    let done = 0;
    for (const part of batches(found.posts)) {
      setBusy(`Saving ${fmtNum(done)} of ${fmtNum(found.posts.length)}`);
      const { ok } = await importPosts(part).catch(() => ({ ok: false }));
      if (!ok) { setBusy(""); if (done) router.refresh(); return setError(`${done ? `Saved ${fmtNum(done)} posts, then stopped.` : "Nothing was saved."} Press Import to try again. It won't create doubles.`); }
      done += part.length;
    }
    router.refresh();
    say(done === 1 ? "Imported 1 post" : `Imported ${fmtNum(done)} posts`);
    onClose();
  };
  const clear = async () => {
    setBusy("Removing");
    const { ok } = await removePosts().catch(() => ({ ok: false }));
    setBusy("");
    if (!ok) return setError("Couldn't remove them. Try again.");
    router.refresh(); say("Removed your imported posts"); onClose();
  };
  const drop = (e: DragEvent) => { e.preventDefault(); setOver(false); void read(e.dataTransfer.files[0]); };

  return (
    <div className="editor">
      <h2 className="sheet-title">Import from LinkedIn</h2>
      <ol className="steps">
        <li>Open <a className="link inline" href="https://www.linkedin.com/mypreferences/d/download-my-data" target="_blank" rel="noopener noreferrer">LinkedIn&apos;s download page</a>.</li>
        <li>Choose the larger download and request it. LinkedIn emails you when it&apos;s ready, which can take a day or two.</li>
        <li>Add the ZIP here. You don&apos;t need to open it.</li>
      </ol>
      <label className="drop" data-over={over || undefined} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
        <FileUp size={26} strokeWidth={1.6} aria-hidden="true" />
        <strong>{found ? "Choose a different file" : "Choose the ZIP, or drop it here"}</strong>
        <input type="file" className="sr" accept=".zip,.csv" disabled={!!busy} onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ""; }} />
      </label>
      <p className="muted small">The file is read on your computer. Only your posts are saved, never your messages or contacts.</p>
      {found && (
        <section aria-live="polite">
          <h3>Found {fmtNum(found.posts.length)} {found.posts.length === 1 ? "post" : "posts"}</h3>
          <ul className="found">{found.posts.slice(0, 3).map((p) => <li key={p.url}>{titleOf(p.body)}<span className="muted small">{fmtDate(p.at)} {new Date(p.at).getFullYear()}</span></li>)}</ul>
          {found.partial && <p className="muted small">This is LinkedIn&apos;s smaller download. It only has posts you made with a photo, and LinkedIn turned emoji and symbols into question marks. Import the larger download later and it will replace these.</p>}
          {found.skipped > 0 && <p className="muted small">{fmtNum(found.skipped)} {found.skipped === 1 ? "row" : "rows"} had no usable date or link and will be left out.</p>}
        </section>
      )}
      {error && <p className="error" role="alert">{error}</p>}
      {(found || busy) && <button className="btn" disabled={!!busy} onClick={save}>{busy || `Import ${fmtNum(found!.posts.length)} ${found!.posts.length === 1 ? "post" : "posts"}`}</button>}
      {has > 0 && !found && !busy && (sure
        ? <div className="editor-actions"><button className="btn soft danger" onClick={clear}>Remove all {fmtNum(has)}</button><button className="btn soft" onClick={() => setSure(false)}>Keep them</button></div>
        : <button className="link" onClick={() => setSure(true)}>Remove imported posts</button>)}
    </div>
  );
}
