import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

const AUTH_COOKIE = "authToken";
// Pages anyone can open: the landing page, the sign-in pages, and reporting
// an accident without an account (/report, /track, and a report's private link /r/...)
const PUBLIC_PAGES = ["/", "/login", "/register", "/report", "/track"];
const PUBLIC_PREFIXES = ["/r/"];

// A fast first gate: no session cookie, no app pages. The API still checks
// every request, and the app verifies the session with /auth/me on load.
export function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const signedIn = req.cookies.has(AUTH_COOKIE);

  if (PUBLIC_PAGES.includes(pathname) || PUBLIC_PREFIXES.some((p) => pathname.startsWith(p))) return NextResponse.next();

  if (!signedIn) {
    const url = req.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?redirect=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }

  const res = NextResponse.next();
  res.headers.set("Cache-Control", "no-store");
  return res;
}

export const config = {
  // Everything except the API proxy, Next internals and static files
  matcher: ["/((?!api|_next/static|_next/image|images/|favicon.ico|.*\\.(?:svg|png|jpg|ico)$).*)"],
};
