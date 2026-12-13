/** 50 MB per file. */
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

export const ALLOWED_TYPES = {
  "image/jpeg": ["jpg", "jpeg"],
  "image/png": ["png"],
  "image/webp": ["webp"],
  "image/gif": ["gif"],
  "video/mp4": ["mp4"],
  "video/webm": ["webm"],
} as const;

export type AllowedType = keyof typeof ALLOWED_TYPES;
export const ALLOWED_CONTENT_TYPES = Object.keys(ALLOWED_TYPES) as AllowedType[];
export const ALLOWED_EXTENSIONS: string[] = Object.values(ALLOWED_TYPES).flat();

/** Bulk ZIP download limits (the ZIP is built in the browser). */
export const BULK_MAX_FILES = 100;
export const BULK_MAX_BYTES = 300 * 1024 * 1024;
