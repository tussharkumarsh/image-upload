import { ALLOWED_EXTENSIONS, ALLOWED_TYPES, MAX_UPLOAD_BYTES, type AllowedType } from "./config";

/**
 * Storage layout in the Blob store:
 *   <client>/                     client (a folder marker)
 *   <client>/<folder>/            folder inside a client (a folder marker)
 *   <client>/<folder>/<file>      a file (files can also sit directly in <client>/)
 * Every segment is a lowercase slug, so links stay short and readable.
 */
export const SEGMENT = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const FILE = /^[a-z0-9]+(?:-[a-z0-9]+)*-[a-z0-9]{6}\.[a-z0-9]{2,5}$/;

export function slugify(value: string, max = 60) {
  return value
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max)
    .replace(/-+$/g, "");
}

export function extensionOf(name: string) {
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

export function randomSuffix() {
  const chars = "abcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(6));
  return Array.from(bytes, (b) => chars[b % chars.length]).join("");
}

/** Builds "<client>/<folder>/<name>-<suffix>.<ext>" from an uploaded file name. */
export function buildFilePath(client: string, folder: string | null, originalName: string) {
  const ext = extensionOf(originalName);
  const base = slugify(originalName.slice(0, originalName.length - ext.length - 1), 40) || "file";
  return `${client}/${folder ? `${folder}/` : ""}${base}-${randomSuffix()}.${ext === "jpeg" ? "jpg" : ext}`;
}

/** Splits and validates a file pathname. Returns null if it doesn't follow the layout. */
export function parseFilePath(pathname: string) {
  const parts = pathname.split("/");
  if (parts.length < 2 || parts.length > 3) return null;
  const file = parts[parts.length - 1];
  const dirs = parts.slice(0, -1);
  if (!dirs.every((d) => SEGMENT.test(d)) || !FILE.test(file)) return null;
  if (!ALLOWED_EXTENSIONS.includes(extensionOf(file))) return null;
  return { client: dirs[0], folder: dirs[1] ?? null, file };
}

export function validateUpload(name: string, type: string, size: number): string | null {
  if (!(type in ALLOWED_TYPES)) return "Only JPG, PNG, WebP, GIF, MP4 and WebM files are allowed.";
  const ext = extensionOf(name);
  if (!(ALLOWED_TYPES[type as AllowedType] as readonly string[]).includes(ext)) return "The file extension doesn't match its type.";
  if (size <= 0) return "The file is empty.";
  if (size > MAX_UPLOAD_BYTES) return "The file is larger than 50 MB.";
  return null;
}

export function isVideo(pathname: string) {
  return ["mp4", "webm"].includes(extensionOf(pathname));
}

/** "diwali-offer-a1b2c3.jpg" -> "diwali-offer.jpg" for display. */
export function displayName(pathname: string) {
  const file = pathname.split("/").pop() ?? pathname;
  return file.replace(/-[a-z0-9]{6}(\.[a-z0-9]+)$/, "$1");
}

/** "ziii-decor" -> "Ziii Decor" for display. */
export function titleOf(slug: string) {
  return slug.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}
