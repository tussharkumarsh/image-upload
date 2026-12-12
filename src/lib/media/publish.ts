import "server-only";
import { MEDIA_BUCKET, PUBLIC_BUCKET } from "@/lib/config";
import { createAdminClient } from "@/lib/supabase/admin";

type PublishableFile = { id: string; client_id: string; storage_path: string; stored_filename: string };

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
export const SHORT_CODE_LENGTH = 8;
/** Matches the last part of a short link, e.g. "Ab3x9KqZ.jpg". */
export const SHORT_NAME_PATTERN = /^[A-Za-z0-9]{8}\.(jpg|jpeg|png|webp|gif|mp4|webm)$/;

function shortCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(SHORT_CODE_LENGTH));
  // 256 % 56 bias is negligible for unguessable-but-not-secret link codes.
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}

function extensionOf(storedFilename: string) {
  const ext = storedFilename.split(".").pop()?.toLowerCase() ?? "";
  return /^(jpg|jpeg|png|webp|gif|mp4|webm)$/.test(ext) ? ext : "bin";
}

/** Base URL of this app for short links: PUBLIC_SITE_URL, else Vercel's production domain. */
export function siteUrl(): string | null {
  const explicit = process.env.PUBLIC_SITE_URL?.trim().replace(/\/+$/, "");
  if (explicit) return explicit;
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  return vercel ? `https://${vercel}` : null;
}

/** The short link for a public object stored at the bucket root (e.g. "Ab3x9KqZ.jpg"). */
export function shortUrlFor(publicPath: string): string | null {
  const base = siteUrl();
  return base && SHORT_NAME_PATTERN.test(publicPath) ? `${base}/m/${publicPath}` : null;
}

/** Copies a private file into the public bucket under a short random name. Call only after a permission check. */
export async function copyToPublic(file: PublishableFile): Promise<{ path: string; url: string } | null> {
  const admin = createAdminClient();
  const ext = extensionOf(file.stored_filename);
  for (let attempt = 0; attempt < 3; attempt++) {
    const path = `${shortCode()}.${ext}`;
    // copy refuses to overwrite, so a (very unlikely) clash just retries with a new code.
    const { error } = await admin.storage
      .from(MEDIA_BUCKET)
      .copy(file.storage_path, path, { destinationBucket: PUBLIC_BUCKET });
    if (error) continue;
    const direct = admin.storage.from(PUBLIC_BUCKET).getPublicUrl(path).data.publicUrl;
    return { path, url: shortUrlFor(path) ?? direct };
  }
  return null;
}

/** Removes the public copy, if there is one. Returns false only when storage refused. */
export async function removeFromPublic(publicPath: string | null): Promise<boolean> {
  if (!publicPath) return true;
  const { error } = await createAdminClient().storage.from(PUBLIC_BUCKET).remove([publicPath]);
  return !error;
}
