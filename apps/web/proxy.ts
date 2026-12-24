import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE, authEnabled, sameString, sessionToken } from "@/lib/auth";

/** Sends visitors without a valid session to /login when DASHBOARD_PASSWORD is set. */
export async function proxy(req: NextRequest) {
  if (!authEnabled()) return NextResponse.next();
  const cookie = req.cookies.get(SESSION_COOKIE)?.value ?? "";
  if (sameString(cookie, await sessionToken())) return NextResponse.next();

  if (req.nextUrl.pathname.startsWith("/api/")) return new NextResponse("Unauthorized", { status: 401 });
  const login = new URL("/login", req.url);
  login.searchParams.set("next", req.nextUrl.pathname + req.nextUrl.search);
  return NextResponse.redirect(login);
}

export const config = {
  // Everything except the login page, static assets, and the calls that check their own secret (schedules and the worker).
  matcher: ["/((?!login|api/cron/|api/worker/|_next/static|_next/image|favicon.ico).*)"],
};
