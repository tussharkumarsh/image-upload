"use server";

import { createFolder, del, list } from "@vercel/blob";
import { updateTag } from "next/cache";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { ActionState } from "@/lib/action-state";
import { BLOB_TAG } from "@/lib/blob";
import { UNLOCK_COOKIE, appPassword, isUnlocked, normalizePassword, safeEqual, unlockToken } from "@/lib/guard";
import { SEGMENT, parseFilePath, slugify } from "@/lib/paths";
import { canWrite } from "@/lib/session";
import { indexPath, registerShortLink } from "@/lib/shortlinks";

const LOCKED: ActionState = { error: "Unlock the app first." };

export async function createClientAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await canWrite())) return LOCKED;
  const slug = slugify(String(formData.get("name") ?? ""));
  if (!slug) return { error: "Enter a client name (letters or numbers)." };
  const existing = await list({ prefix: `${slug}/`, limit: 1 });
  if (existing.blobs.length > 0) return { error: "A client with this name already exists." };
  await createFolder(`${slug}/`);
  updateTag(BLOB_TAG);
  redirect(`/c/${slug}`);
}

export async function createFolderAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await canWrite())) return LOCKED;
  const client = String(formData.get("client") ?? "");
  const slug = slugify(String(formData.get("name") ?? ""));
  if (!SEGMENT.test(client)) return { error: "Unknown client." };
  if (!slug) return { error: "Enter a folder name (letters or numbers)." };
  await createFolder(`${client}/${slug}/`);
  updateTag(BLOB_TAG);
  return { success: `Folder "${slug}" is ready.` };
}

/** Lets the upload page create a folder on the fly; returns the folder slug. */
export async function ensureFolderAction(client: string, name: string): Promise<{ ok: true; folder: string } | { ok: false; error: string }> {
  if (!(await canWrite())) return { ok: false, error: "Unlock the app first." };
  const slug = slugify(name);
  if (!SEGMENT.test(client)) return { ok: false, error: "Unknown client." };
  if (!slug) return { ok: false, error: "Enter a folder name (letters or numbers)." };
  await createFolder(`${client}/${slug}/`);
  updateTag(BLOB_TAG);
  return { ok: true, folder: slug };
}

export async function deleteFileAction(pathname: string): Promise<{ ok: boolean; error?: string }> {
  if (!(await canWrite())) return { ok: false, error: "Unlock the app first." };
  if (!parseFilePath(pathname)) return { ok: false, error: "Invalid file." };
  const index = indexPath(pathname);
  await del(index ? [pathname, index] : pathname);
  updateTag(BLOB_TAG);
  return { ok: true };
}

/** Deletes an EMPTY folder or client (only its marker). */
export async function deleteFolderAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  if (!(await canWrite())) return LOCKED;
  const client = String(formData.get("client") ?? "");
  const folder = String(formData.get("folder") ?? "");
  if (!SEGMENT.test(client) || (folder && !SEGMENT.test(folder))) return { error: "Invalid folder." };
  const prefix = folder ? `${client}/${folder}/` : `${client}/`;
  const contents = await list({ prefix, limit: 5 });
  const real = contents.blobs.filter((b) => b.pathname !== prefix);
  if (real.length > 0) return { error: "Delete or move the files inside first." };
  if (contents.blobs.some((b) => b.pathname === prefix)) await del(prefix);
  updateTag(BLOB_TAG);
  redirect(folder ? `/c/${client}` : "/");
}

/** Called by the uploader after files finish: saves short codes and refreshes the lists. */
export async function refreshListingAction(pathnames: string[] = []) {
  if (!(await canWrite())) return;
  await Promise.all(pathnames.filter((p) => parseFilePath(p)).slice(0, 200).map((p) => registerShortLink(p).catch(() => undefined)));
  updateTag(BLOB_TAG);
}

export async function unlockAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const token = await unlockToken();
  if (!token) redirect("/");
  const candidate = normalizePassword(String(formData.get("password") ?? ""));
  const expected = appPassword();
  if (candidate.length === 0 || !safeEqual(candidate, expected)) return { error: "Wrong password." };
  const store = await cookies();
  store.set(UNLOCK_COOKIE, token, { httpOnly: true, secure: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 24 * 30 });
  redirect("/");
}

export async function lockAction() {
  const store = await cookies();
  if (await isUnlocked(store.get(UNLOCK_COOKIE)?.value)) store.delete(UNLOCK_COOKIE);
  redirect("/unlock");
}
