"use client";
export default function ErrorPage() {
  return (
    <main className="oops">
      <h1>Couldn&apos;t load your dashboard</h1>
      <p className="muted">Your posts are safe. Check your connection, then try again.</p>
      <button className="btn" onClick={() => location.reload()}>Try again</button>
    </main>
  );
}
