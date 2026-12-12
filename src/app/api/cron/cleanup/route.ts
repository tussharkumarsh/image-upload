import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { MEDIA_BUCKET } from "@/lib/config";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

const STALE_HOURS = 24;
const BATCH = 200;

function authorized(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const given = request.headers.get("authorization") ?? "";
  const expected = `Bearer ${secret}`;
  const a = Buffer.from(given);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Daily cleanup (Vercel Cron): removes uploads that never finished.
 * Only touches media_files rows with upload_status pending/failed older than
 * 24 hours and their objects in the media-library bucket. Nothing else.
 */
export async function GET(request: NextRequest) {
  if (!authorized(request)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const admin = createAdminClient();
  const cutoff = new Date(Date.now() - STALE_HOURS * 60 * 60 * 1000).toISOString();
  const { data: rows, error } = await admin
    .from("media_files")
    .select("id, client_id, storage_path")
    .in("upload_status", ["pending", "failed"])
    .lt("created_at", cutoff)
    .limit(BATCH);
  if (error) return NextResponse.json({ error: "Query failed" }, { status: 500 });
  if (!rows?.length) return NextResponse.json({ removed: 0 });

  const paths = rows.flatMap((r) => [r.storage_path as string, `${r.client_id}/thumbs/${r.id}.jpg`]);
  const { error: storageError } = await admin.storage.from(MEDIA_BUCKET).remove(paths);
  if (storageError) return NextResponse.json({ error: "Storage cleanup failed" }, { status: 500 });

  const ids = rows.map((r) => r.id as string);
  const { error: deleteError } = await admin
    .from("media_files")
    .delete()
    .in("id", ids)
    .in("upload_status", ["pending", "failed"]);
  if (deleteError) return NextResponse.json({ error: "Row cleanup failed" }, { status: 500 });

  return NextResponse.json({ removed: ids.length });
}
