/**
 * Optional shared password. When APP_PASSWORD is set, every page, upload and
 * delete needs the unlock cookie; public file links (/m/...) never do.
 * Works in the proxy and on the server (Web Crypto only).
 */
export const UNLOCK_COOKIE = "media_unlock";

/**
 * Trims spaces and one pair of surrounding quotes, so a value saved in Vercel
 * as "secret" or 'secret ' still matches what people type.
 */
export function normalizePassword(value: string | undefined | null) {
  let v = (value ?? "").trim();
  if (v.length >= 2 && (v[0] === '"' || v[0] === "'") && v[v.length - 1] === v[0]) v = v.slice(1, -1).trim();
  return v;
}

export function appPassword() {
  return normalizePassword(process.env.APP_PASSWORD);
}

export function passwordEnabled() {
  return appPassword().length > 0;
}

export async function unlockToken(): Promise<string | null> {
  const password = appPassword();
  if (!password) return null;
  const data = new TextEncoder().encode(`media-library:${password}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function safeEqual(a: string, b: string) {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

/** True when no password is configured, or the cookie value matches. */
export async function isUnlocked(cookieValue: string | undefined) {
  const expected = await unlockToken();
  if (!expected) return true;
  return Boolean(cookieValue) && safeEqual(cookieValue!, expected);
}
