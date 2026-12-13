import { NextResponse, type NextRequest } from "next/server";
import { resolveShortLink } from "@/lib/shortlinks";

/** Files up to this size are served from this domain (and cached by Vercel's CDN); bigger ones redirect. */
const SERVE_MAX_BYTES = 10 * 1024 * 1024;

/** Short public link: /s/<code>.<ext>. The address bar keeps the short URL. */
export async function GET(_request: NextRequest, { params }: RouteContext<"/s/[name]">) {
  const { name } = await params;
  let url: string | null;
  try {
    url = await resolveShortLink(name.toLowerCase());
  } catch {
    return new NextResponse("Temporarily unavailable", { status: 503 });
  }
  if (!url) return new NextResponse("Not found", { status: 404, headers: { "Cache-Control": "public, max-age=60" } });

  const upstream = await fetch(url);
  if (!upstream.ok || !upstream.body) return new NextResponse("Not found", { status: 404 });
  const size = Number(upstream.headers.get("content-length") ?? "0");
  if (!size || size > SERVE_MAX_BYTES) {
    await upstream.body.cancel();
    return NextResponse.redirect(url, { status: 302, headers: { "Cache-Control": "public, max-age=300, s-maxage=3600" } });
  }
  return new NextResponse(upstream.body, {
    headers: {
      "Content-Type": upstream.headers.get("content-type") ?? "application/octet-stream",
      "Content-Length": String(size),
      "Content-Disposition": `inline; filename="${name}"`,
      "Cache-Control": "public, max-age=3600, s-maxage=86400",
    },
  });
}
