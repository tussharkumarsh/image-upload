import "server-only";
import { del, rename } from "@vercel/blob";
import { listLevel } from "./blob";
import { SEGMENT, parseFilePath, slugify } from "./paths";
import { indexPath, registerShortLink } from "./shortlinks";

const CACHE_MAX_AGE = 60 * 60 * 24 * 30;

/** "sofa-red-5nhkp9.jpg" -> { base: "sofa-red", code: "5nhkp9", ext: "jpg" } */
function splitName(file: string) {
  const m = file.match(/^(.+)-([a-z0-9]{6})\.([a-z0-9]{2,5})$/);
  return m ? { base: m[1], code: m[2], ext: m[3] } : null;
}

export async function destinationExists(client: string, folder: string | null) {
  if (!SEGMENT.test(client) || (folder !== null && !SEGMENT.test(folder))) return false;
  const { folders: clients } = await listLevel("");
  if (!clients.includes(client)) return false;
  if (folder === null) return true;
  return (await listLevel(`${client}/`)).folders.includes(folder);
}

/**
 * Moves and/or renames one file. The 6-character code stays the same, so the
 * file's short link (/s/<code>.<ext>) keeps working.
 */
export async function moveFile(from: string, client: string, folder: string | null, newName?: string) {
  const parsed = parseFilePath(from);
  const parts = parsed ? splitName(parsed.file) : null;
  if (!parsed || !parts) throw new Error("Invalid file.");
  const base = newName !== undefined ? slugify(newName.replace(/\.[a-z0-9]{2,5}$/i, ""), 40) : parts.base;
  if (!base) throw new Error("Enter a name with letters or numbers.");
  const to = `${client}/${folder ? `${folder}/` : ""}${base}-${parts.code}.${parts.ext}`;
  if (to === from) return from;
  await rename(from, to, { access: "public", addRandomSuffix: false, allowOverwrite: false, cacheControlMaxAge: CACHE_MAX_AGE });
  const oldIndex = indexPath(from);
  await Promise.all([oldIndex ? del(oldIndex).catch(() => undefined) : undefined, registerShortLink(to).catch(() => undefined)]);
  return to;
}
