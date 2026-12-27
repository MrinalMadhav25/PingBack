import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

/** Refreshes the login session and redirects. Every API route still checks the login itself. */
export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (items, headers) => {
          for (const { name, value } of items) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of items) response.cookies.set(name, value, options);
          for (const [name, value] of Object.entries(headers ?? {})) response.headers.set(name, value);
        },
      },
    },
  );

  const { data } = await supabase.auth.getClaims();
  const email = data?.claims?.email;
  const isAdmin =
    typeof email === "string" && email.toLowerCase() === process.env.ADMIN_EMAIL?.toLowerCase();

  const { pathname } = request.nextUrl;
  if (pathname.startsWith("/dashboard") && !isAdmin) return redirectTo("/login", request, response);
  if (pathname === "/login" && isAdmin) return redirectTo("/dashboard", request, response);
  return response;
}

function redirectTo(path: string, request: NextRequest, from: NextResponse) {
  const redirect = NextResponse.redirect(new URL(path, request.url));
  // Keep refreshed session cookies, or the user would be signed out.
  for (const cookie of from.cookies.getAll()) redirect.cookies.set(cookie);
  return redirect;
}

// Webhooks, the tick, and public pages do not need a session.
export const config = {
  matcher: ["/dashboard/:path*", "/login"],
};
