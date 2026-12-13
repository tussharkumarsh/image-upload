import { NextResponse, type NextRequest } from "next/server";
import { UNLOCK_COOKIE, isUnlocked, passwordEnabled } from "@/lib/guard";

const OPEN_PATHS = ["/unlock", "/m/", "/s/"];

export async function proxy(request: NextRequest) {
  if (!passwordEnabled()) return NextResponse.next();
  const path = request.nextUrl.pathname;
  if (OPEN_PATHS.some((p) => path === p || path.startsWith(p))) return NextResponse.next();
  if (await isUnlocked(request.cookies.get(UNLOCK_COOKIE)?.value)) return NextResponse.next();

  if (path.startsWith("/api/")) return NextResponse.json({ error: "Locked" }, { status: 401 });
  const url = request.nextUrl.clone();
  url.pathname = "/unlock";
  url.search = "";
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
