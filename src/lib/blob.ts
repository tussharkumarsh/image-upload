import "server-only";
import { list } from "@vercel/blob";
import { unstable_cache } from "next/cache";
import { SEGMENT } from "./paths";

export const BLOB_TAG = "blob-listing";

export type FileItem = { pathname: string; url: string; downloadUrl: string; size: number; uploadedAt: string };
export type FolderListing = { folders: string[]; files: FileItem[] };

function toItem(b: { pathname: string; url: string; downloadUrl: string; size: number; uploadedAt: Date }): FileItem {
  return { pathname: b.pathname, url: b.url, downloadUrl: b.downloadUrl, size: b.size, uploadedAt: new Date(b.uploadedAt).toISOString() };
}

/** Lists one level: sub-folders (as slugs) and files directly inside `prefix` ("" for the root). */
async function listLevelUncached(prefix: string): Promise<FolderListing> {
  const folders = new Set<string>();
  const files: FileItem[] = [];
  let cursor: string | undefined;
  do {
    const page = await list({ prefix, mode: "folded", cursor, limit: 1000 });
    for (const f of page.folders) {
      const slug = f.slice(prefix.length).replace(/\/$/, "");
      if (SEGMENT.test(slug)) folders.add(slug);
    }
    for (const b of page.blobs) {
      if (!b.pathname.endsWith("/")) files.push(toItem(b));
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  files.sort((a, b) => b.uploadedAt.localeCompare(a.uploadedAt));
  return { folders: [...folders].sort(), files };
}

/**
 * Cached for an hour and cleared after every change, so browsing doesn't use
 * up the Blob store's monthly list operations.
 */
export const listLevel = unstable_cache(listLevelUncached, ["blob-list-level"], { tags: [BLOB_TAG], revalidate: 3600 });

/** Base URL for short links: PUBLIC_SITE_URL, else Vercel's production domain. */
export function siteUrl(): string {
  const explicit = process.env.PUBLIC_SITE_URL?.trim().replace(/\/+$/, "");
  if (explicit) return explicit;
  const vercel = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  return vercel ? `https://${vercel}` : "http://localhost:3000";
}

export function shortUrl(pathname: string) {
  return `${siteUrl()}/m/${pathname}`;
}
