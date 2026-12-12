import "server-only";
import { MEDIA_BUCKET, PUBLIC_BUCKET } from "@/lib/config";
import { createAdminClient } from "@/lib/supabase/admin";

type PublishableFile = { id: string; client_id: string; storage_path: string; stored_filename: string };

export function publicPathFor(file: { client_id: string; stored_filename: string }) {
  return `${file.client_id}/${file.stored_filename}`;
}

/** Copies a private file into the public bucket. Call only after a permission check. */
export async function copyToPublic(file: PublishableFile): Promise<{ path: string; url: string } | null> {
  const admin = createAdminClient();
  const path = publicPathFor(file);
  // Replace any earlier copy so a re-publish never fails on "already exists".
  await admin.storage.from(PUBLIC_BUCKET).remove([path]);
  const { error } = await admin.storage
    .from(MEDIA_BUCKET)
    .copy(file.storage_path, path, { destinationBucket: PUBLIC_BUCKET });
  if (error) return null;
  const { data } = admin.storage.from(PUBLIC_BUCKET).getPublicUrl(path);
  return { path, url: data.publicUrl };
}

/** Removes the public copy, if there is one. Returns false only when storage refused. */
export async function removeFromPublic(publicPath: string | null): Promise<boolean> {
  if (!publicPath) return true;
  const { error } = await createAdminClient().storage.from(PUBLIC_BUCKET).remove([publicPath]);
  return !error;
}
