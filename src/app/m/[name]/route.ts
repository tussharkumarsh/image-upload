import { NextResponse, type NextRequest } from "next/server";
import { PUBLIC_BUCKET } from "@/lib/config";
import { publicEnv } from "@/lib/env";
import { SHORT_NAME_PATTERN } from "@/lib/media/publish";

/**
 * Short public link: /m/Ab3x9KqZ.jpg redirects to the file in the public
 * media-public bucket. Only published files exist there; unpublished or
 * deleted files are removed, so their links stop working.
 */
export async function GET(_request: NextRequest, { params }: RouteContext<"/m/[name]">) {
  const { name } = await params;
  if (!SHORT_NAME_PATTERN.test(name)) {
    return new NextResponse("Not found", { status: 404 });
  }
  const target = `${publicEnv().NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/${PUBLIC_BUCKET}/${name}`;
  return NextResponse.redirect(target, {
    status: 302,
    headers: { "Cache-Control": "public, max-age=300" },
  });
}
