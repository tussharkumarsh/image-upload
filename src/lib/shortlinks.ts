import "server-only";
import { list, put } from "@vercel/blob";
import { unstable_cache } from "next/cache";
import { BLOB_TAG, siteUrl } from "./blob";
import { parseFilePath } from "./paths";

/**
 * Short links look like /s/5nhkp9.jpg, using the 6-character code every file
 * name already ends with. A zero-content marker blob "_s/<code>/<pathname>"
 * maps the code back to the file (one list call, cached).
 */
const INDEX = "_s/";
const NAME = /^([a-z0-9]{6})\.([a-z0-9]{2,5})$/;

export function shortName(pathname: string) {
  const m = pathname.match(/-([a-z0-9]{6})\.([a-z0-9]{2,5})$/);
  return m ? `${m[1]}.${m[2]}` : null;
}

export function shortUrl(pathname: string) {
  const name = shortName(pathname);
  return name ? `${siteUrl()}/s/${name}` : `${siteUrl()}/m/${pathname}`;
}

export function indexPath(pathname: string) {
  const name = shortName(pathname);
  return name ? `${INDEX}${name.split(".")[0]}/${pathname}` : null;
}

export async function registerShortLink(pathname: string) {
  const path = parseFilePath(pathname) ? indexPath(pathname) : null;
  if (!path) return;
  await put(path, "1", { access: "public", addRandomSuffix: false, allowOverwrite: true, contentType: "text/plain" });
}

async function resolveUncached(name: string): Promise<string | null> {
  const m = name.match(NAME);
  if (!m) return null;
  const [, code, ext] = m;
  const prefix = `${INDEX}${code}/`;
  const hit = (await list({ prefix, limit: 20 })).blobs.find((b) => b.pathname.endsWith(`-${code}.${ext}`));
  if (hit) return hit.url.replace(`/${prefix}`, "/");

  // Files uploaded before short codes existed: scan once, then remember.
  let cursor: string | undefined;
  do {
    const page = await list({ cursor, limit: 1000 });
    const found = page.blobs.find((b) => !b.pathname.startsWith(INDEX) && b.pathname.endsWith(`-${code}.${ext}`) && parseFilePath(b.pathname));
    if (found) {
      await registerShortLink(found.pathname);
      return found.url;
    }
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
  return null;
}

export const resolveShortLink = unstable_cache(resolveUncached, ["short-link"], { tags: [BLOB_TAG], revalidate: 86400 });
