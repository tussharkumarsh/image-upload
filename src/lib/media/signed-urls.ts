import "server-only";
import { MEDIA_BUCKET } from "@/lib/config";
import { createAdminClient } from "@/lib/supabase/admin";

const ONE_HOUR = 60 * 60;

/**
 * Signed view URLs for paths the caller has ALREADY loaded through RLS.
 * Never pass paths that came straight from user input.
 */
export async function signPaths(paths: string[], expiresIn = ONE_HOUR): Promise<Map<string, string>> {
  const unique = [...new Set(paths.filter(Boolean))];
  const out = new Map<string, string>();
  if (unique.length === 0) return out;
  const admin = createAdminClient();
  const { data } = await admin.storage.from(MEDIA_BUCKET).createSignedUrls(unique, expiresIn);
  for (const item of data ?? []) {
    if (item.path && item.signedUrl) out.set(item.path, item.signedUrl);
  }
  return out;
}

export async function signDownload(path: string, filename: string, expiresIn = ONE_HOUR) {
  const admin = createAdminClient();
  const { data } = await admin.storage.from(MEDIA_BUCKET).createSignedUrl(path, expiresIn, { download: filename });
  return data?.signedUrl ?? null;
}
