/** App-wide limits. Keep in sync with the media-library bucket settings. */
export const MEDIA_BUCKET = "media-library";

/** Public bucket: holds copies of PUBLISHED files only. */
export const PUBLIC_BUCKET = "media-public";

/** 50 MB: Supabase Free plan maximum and the limit chosen for this project. */
export const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;

/** Files above this size use resumable (TUS) uploads. */
export const RESUMABLE_THRESHOLD_BYTES = 6 * 1024 * 1024;

export const ALLOWED_MIME_TYPES = {
  "image/jpeg": { type: "image", extensions: ["jpg", "jpeg"] },
  "image/png": { type: "image", extensions: ["png"] },
  "image/webp": { type: "image", extensions: ["webp"] },
  "image/gif": { type: "image", extensions: ["gif"] },
  "video/mp4": { type: "video", extensions: ["mp4"] },
  "video/webm": { type: "video", extensions: ["webm"] },
} as const;

export type AllowedMimeType = keyof typeof ALLOWED_MIME_TYPES;
export type MediaFileType = "image" | "video" | "document";
export type MediaRole = "super_admin" | "team_member" | "client";

/** Bulk ZIP download limits (the ZIP is built in the browser). */
export const BULK_MAX_FILES = 100;
export const BULK_MAX_BYTES = 300 * 1024 * 1024;
