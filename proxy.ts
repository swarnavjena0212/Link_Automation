import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { cookieOptions, supabaseEnv } from "@/lib/supabase/config";

/** Keeps the session fresh and sends signed-out visitors to the login page. */
export async function proxy(request: NextRequest) {
  const env = supabaseEnv();
  if (!env) return NextResponse.next();
  let response = NextResponse.next({ request });
  const db = createServerClient(env.url, env.key, {
    cookieOptions,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (list, headers) => {
        for (const { name, value } of list) request.cookies.set(name, value);
        response = NextResponse.next({ request });
        for (const { name, value, options } of list) response.cookies.set(name, value, options);
        for (const [k, v] of Object.entries(headers ?? {})) response.headers.set(k, v);
      },
    },
  });
  // Nothing may run between creating the client and this call, or sessions can drop at random.
  const { data } = await db.auth.getClaims();
  const login = request.nextUrl.pathname === "/login";
  if (!!data?.claims !== login) return response;
  const away = NextResponse.redirect(new URL(login ? "/" : "/login", request.url));
  for (const c of response.cookies.getAll()) away.cookies.set(c);
  return away;
}

export const config = { matcher: ["/((?!linkedin/due$|_next/static|_next/image|earth/|icon.svg|favicon.ico).*)"] };
