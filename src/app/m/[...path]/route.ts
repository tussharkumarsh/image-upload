import { BlobNotFoundError, head } from "@vercel/blob";
import { NextResponse, type NextRequest } from "next/server";
import { parseFilePath } from "@/lib/paths";

/** Short public link: /m/<client>/<folder>/<file> redirects to the file in Vercel Blob. */
export async function GET(_request: NextRequest, { params }: RouteContext<"/m/[...path]">) {
  const { path } = await params;
  const pathname = path.join("/");
  if (!parseFilePath(pathname)) return new NextResponse("Not found", { status: 404 });
  try {
    const blob = await head(pathname);
    return NextResponse.redirect(blob.url, {
      status: 302,
      headers: { "Cache-Control": "public, max-age=300, s-maxage=3600" },
    });
  } catch (error) {
    if (error instanceof BlobNotFoundError) {
      return new NextResponse("Not found", { status: 404, headers: { "Cache-Control": "public, max-age=60" } });
    }
    return new NextResponse("Temporarily unavailable", { status: 503 });
  }
}
