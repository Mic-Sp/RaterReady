import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { auth } from "./lib/auth";
import { prisma } from "./lib/prisma";
import { AuthorizationError, authorizeSession } from "./server/auth/guards";
import { routeAccess } from "./server/auth/route-policy";
import type { NextAuthRequest } from "next-auth";
import { missingPageResponse } from "./lib/page-not-found";

import { tourDestination } from "./lib/tour-intent";
import { assessmentReturnPath, assessmentSessionDenied } from "./lib/assessment-return";

const checkAccess: (request: NextAuthRequest, event: NextFetchEvent) => Promise<Response> = async (request) => {
  const access = routeAccess(request.nextUrl.pathname);
  try {
    await authorizeSession(prisma, request.auth,
      access === "admin" ? "ADMIN_REVIEWER" : access === "candidate" ? "CANDIDATE" : undefined);
    return NextResponse.next();
  } catch (error) {
    const status = error instanceof AuthorizationError ? error.status : 401;
    const sharedTour = request.nextUrl.pathname + request.nextUrl.search === tourDestination;
    if (sharedTour && status === 403 && request.method === "GET" && request.headers.get("accept")?.includes("text/html")) {
      return NextResponse.redirect(new URL("/admin", request.url));
    }
    // Browser page navigation goes to sign-in. APIs, RSC and mutation requests retain
    // an explicit denial; never redirect/replay an unauthorized POST or Server Action.
    if (status === 401 && ["GET", "HEAD"].includes(request.method)
      && request.headers.get("accept")?.includes("text/html") && !request.nextUrl.pathname.startsWith("/api/")) {
      // Default-private paths get the branded 404 without executing the requested route.
      // Known role routes still lead to sign-in, and actions keep their explicit denial.
      if (access === "authenticated") return missingPageResponse(request.method);
      const login = new URL("/login", request.url);
      const target = assessmentReturnPath(request.nextUrl.pathname + request.nextUrl.search);
      if (sharedTour) login.searchParams.set("tour", "1");
      else if (target) login.searchParams.set("redirectTo", target);
      const response = NextResponse.redirect(login);
      response.headers.set("Cache-Control", "no-store");
      return response;
    }
    if (status === 401 && request.headers.has("next-action") && assessmentReturnPath(request.nextUrl.pathname)) {
      return new Response(assessmentSessionDenied, { status, headers: { "Content-Type": "text/plain", "Cache-Control": "no-store" } });
    }
    return NextResponse.json({ error: status === 403 ? "Forbidden." : "Authentication required." },
      { status, headers: { "Cache-Control": "no-store" } });
  }
};
const protect = auth(checkAccess);

/**
 * Next.js 16 request middleware (proxy convention). Public routes bypass auth; all other
 * requests require a fresh active session. Admin pages/APIs additionally require the DB role.
 * Independent guards remain mandatory inside future protected handlers and Server Actions.
 */
export async function proxy(request: NextRequest, event: NextFetchEvent) {
  if (routeAccess(request.nextUrl.pathname) === "public") {
    const response = NextResponse.next();
    // Anonymous verification must never retain a cached positive result after consent withdrawal or lifecycle restriction.
    if (request.nextUrl.pathname.startsWith("/verify/")) response.headers.set("Cache-Control", "private, no-store, max-age=0");
    return response;
  }
  return protect(request, event);
}

export const config = {
  matcher: ["/((?!_next/static(?:/|$)|_next/image(?:/|$)|favicon\\.ico$|icon\\.svg$|robots\\.txt$|sitemap\\.xml$).*)"],
};
