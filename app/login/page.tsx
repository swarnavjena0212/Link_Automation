import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { LoginForm } from "@/components/LoginForm";
import { RETURNING, signupsOpen, supabaseEnv } from "@/lib/supabase/config";

export default async function Login() {
  await connection();
  if (!supabaseEnv()) redirect("/");
  const [open, jar] = await Promise.all([signupsOpen(), cookies()]);
  // First visit starts at "Create account". After that, it opens on "Sign in".
  return <LoginForm canCreate={open} start={open && !jar.has(RETURNING) ? "create" : "signin"} />;
}
