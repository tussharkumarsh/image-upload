import { ALLOWED_MIME_TYPES, MAX_UPLOAD_BYTES, type AllowedMimeType, type MediaFileType } from "@/lib/config";

export function fileExtension(name: string): string {
  const dot = name.lastIndexOf(".");
  return dot === -1 ? "" : name.slice(dot + 1).toLowerCase();
}

export function isAllowedMime(mime: string): mime is AllowedMimeType {
  return Object.hasOwn(ALLOWED_MIME_TYPES, mime);
}

/** Returns an error message, or null when the name/type/size are acceptable. */
export function validateFileMeta(name: string, mime: string, size: number): string | null {
  if (!name || name.length > 255) return "File name is missing or too long.";
  if (!isAllowedMime(mime)) return "This file type isn't allowed. Use JPG, PNG, WEBP, GIF, MP4 or WEBM.";
  const ext = fileExtension(name);
  if (!(ALLOWED_MIME_TYPES[mime].extensions as readonly string[]).includes(ext)) {
    return "The file extension doesn't match its type.";
  }
  if (size <= 0) return "The file is empty.";
  if (size > MAX_UPLOAD_BYTES) return "The file is larger than 50 MB.";
  return null;
}

export function mediaTypeOf(mime: AllowedMimeType): MediaFileType {
  return ALLOWED_MIME_TYPES[mime].type;
}

/** Detects the real file type from its first bytes (needs at least 12). */
export function sniffMime(bytes: Uint8Array): AllowedMimeType | null {
  const b = bytes;
  const ascii = (start: number, end: number) => String.fromCharCode(...b.slice(start, end));
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && b[0] === 0x89 && ascii(1, 4) === "PNG" && b[4] === 0x0d && b[5] === 0x0a) return "image/png";
  if (b.length >= 6 && (ascii(0, 6) === "GIF87a" || ascii(0, 6) === "GIF89a")) return "image/gif";
  if (b.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  if (b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "video/webm";
  if (b.length >= 12 && ascii(4, 8) === "ftyp") return "video/mp4";
  return null;
}

/** True when the sniffed type is acceptable for the declared type. */
export function contentMatches(declared: AllowedMimeType, sniffed: AllowedMimeType | null): boolean {
  return sniffed === declared;
}
