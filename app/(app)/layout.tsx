import type { ReactNode } from "react";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Shell } from "@/components/Shell";
import { supabaseEnv } from "@/lib/supabase/config";
import { loadWorkspace } from "@/lib/workspace";

export default async function AppLayout({ children }: { children: ReactNode }) {
  await connection(); // read the settings per visit, not once at build time
  if (!supabaseEnv()) return <Shell workspace={null}>{children}</Shell>;
  const workspace = await loadWorkspace();
  if (!workspace) redirect("/login");
  return <Shell key={workspace.userId} workspace={workspace}>{children}</Shell>;
}
