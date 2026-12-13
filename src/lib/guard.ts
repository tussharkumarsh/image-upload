/**
 * Optional shared password. When APP_PASSWORD is set, every page, upload and
 * delete needs the unlock cookie; public file links (/m/...) never do.
 * Works in the proxy and on the server (Web Crypto only).
 */
export const UNLOCK_COOKIE = "media_unlock";

export function passwordEnabled() {
  return Boolean(process.env.APP_PASSWORD);
}

export async function unlockToken(): Promise<string | null> {
  const password = process.env.APP_PASSWORD;
  if (!password) return null;
  const data = new TextEncoder().encode(`media-library:${password}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

function safeEqual(a: string, b: string) {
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
