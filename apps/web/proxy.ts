import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

// Optimistic check only: no cookie means no session, so skip the round trip.
// The API still decides what a logged-in user may see.
export function proxy(request: NextRequest) {
  if (!request.cookies.has("access_token")) {
    const url = new URL("/login", request.url);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/chat/:path*", "/documents/:path*"],
};
