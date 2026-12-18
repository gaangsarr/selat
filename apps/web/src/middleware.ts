import { NextResponse, type NextRequest } from "next/server";
import { isOperatorHostname } from "@/lib/operator-host";

function applyOperatorSecurityHeaders(response: NextResponse): NextResponse {
  response.headers.set("X-Robots-Tag", "noindex, nofollow, noarchive");
  response.headers.set("X-Frame-Options", "DENY");
  response.headers.set("Referrer-Policy", "no-referrer");
  response.headers.set(
    "Permissions-Policy",
    "camera=(), microphone=(), geolocation=()"
  );
  return response;
}

export function middleware(request: NextRequest) {
  const host =
    request.headers.get("x-forwarded-host") || request.headers.get("host");
  const { pathname } = request.nextUrl;
  const isOperatorHost = isOperatorHostname(host);

  if (isOperatorHost) {
    if (pathname.startsWith("/api/")) {
      return applyOperatorSecurityHeaders(NextResponse.next());
    }

    if (pathname === "/" || pathname === "") {
      const rewriteUrl = request.nextUrl.clone();
      rewriteUrl.pathname = "/admin";
      return applyOperatorSecurityHeaders(NextResponse.rewrite(rewriteUrl));
    }

    // Keep operator URLs clean at the subdomain root and block student pages on operator.*
    const rootUrl = request.nextUrl.clone();
    rootUrl.pathname = "/";
    rootUrl.search = "";
    const status =
      pathname === "/admin" || pathname.startsWith("/admin/") ? 308 : 307;
    return applyOperatorSecurityHeaders(NextResponse.redirect(rootUrl, status));
  }

  // Main public domain: /admin does not exist (return 404)
  if (pathname === "/admin" || pathname.startsWith("/admin/")) {
    const notFoundUrl = request.nextUrl.clone();
    notFoundUrl.pathname = "/__selat_not_found__";
    notFoundUrl.search = "";
    const res = NextResponse.rewrite(notFoundUrl);
    res.headers.set("X-Robots-Tag", "noindex, nofollow");
    return res;
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon\\.ico|icon\\.svg|robots\\.txt|sitemap\\.xml|brand/|images/).*)",
  ],
};
