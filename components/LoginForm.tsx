"use client";
import { useActionState, useState, useSyncExternalStore } from "react";
import { createAccount, signIn, type LoginState } from "@/app/actions";
import { Earth } from "./Earth";
import { Word } from "./Word";

type Mode = "create" | "signin";
const noop = () => () => {};

/** Create an account, then sign in, all on one page. Signing in opens the dashboard. */
export function LoginForm({ canCreate, start }: { canCreate: boolean; start: Mode }) {
  const ready = useSyncExternalStore(noop, () => true, () => false);
  const [mode, setMode] = useState(start);
  const [touched, setTouched] = useState(false);
  const [made, setMade] = useState<LoginState>({});
  const go = (to: Mode, from: LoginState = {}) => { setMade(from); setTouched(true); setMode(to); };
  return (
    <main className="login">
      {ready && <Earth />}
      <h1 className="login-title"><Word text="Sundial" /></h1>
      <div className="glass login-form">
        {mode === "create"
          ? <CreateForm focus={touched} onDone={(s) => go("signin", s)} />
          : <SignInForm focus={touched} made={made} />}
        {canCreate && (
          <p className="login-switch muted">
            {mode === "create" ? "Already have an account?" : "New here?"}{" "}
            <button type="button" className="link inline" onClick={() => go(mode === "create" ? "signin" : "create")}>{mode === "create" ? "Sign in" : "Create account"}</button>
          </p>
        )}
      </div>
    </main>
  );
}

function CreateForm({ focus, onDone }: { focus: boolean; onDone: (s: LoginState) => void }) {
  const [state, action, busy] = useActionState(async (was: LoginState, form: FormData) => {
    // Checked here for a quick answer, and again on the server.
    if (form.get("password") !== form.get("confirm")) return { email: String(form.get("email")), error: "The passwords don't match. Type them again." };
    const now = await createAccount(was, form);
    if (now.notice) onDone(now);
    return now;
  }, {});
  return (
    <form action={action}>
      <h2>Create account</h2>
      <label>Email<input name="email" type="email" autoComplete="username" defaultValue={state.email} autoFocus={focus} required /></label>
      <label>New password<input name="password" type="password" autoComplete="new-password" minLength={8} maxLength={72} placeholder="At least 8 characters" required /></label>
      <label>Confirm password<input name="confirm" type="password" autoComplete="new-password" maxLength={72} required /></label>
      {state.error && <p className="error" role="alert">{state.error}</p>}
      <button className="btn" disabled={busy}>{busy ? "Creating account" : "Create account"}</button>
    </form>
  );
}

function SignInForm({ focus, made }: { focus: boolean; made: LoginState }) {
  const [state, action, busy] = useActionState(signIn, made);
  return (
    <form action={action}>
      <h2>Sign in</h2>
      {state.notice && <p className="muted" role="status">{state.notice}</p>}
      <label>Email<input name="email" type="email" autoComplete="username" defaultValue={state.email} autoFocus={focus && !made.email} required /></label>
      <label>Password<input name="password" type="password" autoComplete="current-password" autoFocus={focus && !!made.email} required /></label>
      {state.error && <p className="error" role="alert">{state.error}</p>}
      <button className="btn" disabled={busy}>{busy ? "Signing in" : "Sign in"}</button>
    </form>
  );
}
