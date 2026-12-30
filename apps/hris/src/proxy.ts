import { NextResponse, type NextRequest } from "next/server";

/**
 * Passes the current requested path + query string via an internal request header
 * so Server Components (e.g. AppProtectedLayout) can preserve email deep links
 * across `/login?next=...` redirects.
 */
export function proxy(request: NextRequest) {
  const requestHeaders = new Headers(request.headers);
  const fullPath = `${request.nextUrl.pathname}${request.nextUrl.search}`;
  requestHeaders.set("x-pspk-pathname", fullPath);

  return NextResponse.next({
    request: {
      headers: requestHeaders,
    },
  });
}

export const config = {
  matcher: [
    "/((?!api|_next/static|_next/image|favicon.ico|icon.png|manifest.webmanifest|sw.js).*)",
  ],
};
