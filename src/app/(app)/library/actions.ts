"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { firstIssue, type ActionState } from "@/lib/action-state";
import { logAudit } from "@/lib/audit";
import { getCurrentUser, getSuperAdminOrNull } from "@/lib/auth";
import { MEDIA_BUCKET } from "@/lib/config";
import { getClientAccess } from "@/lib/media/access";
import { removeFromPublic } from "@/lib/media/publish";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const uuid = z.uuid("Invalid id");

/** Loads a file through RLS, so the caller can only act on files they can see. */
async function loadVisibleFile(fileId: string) {
  const supabase = await createClient();
  const { data } = await supabase
    .from("media_files")
    .select("id, client_id, storage_path, thumbnail_path, public_path, deleted_at, original_filename")
    .eq("id", fileId)
    .maybeSingle();
  return data;
}

const detailsSchema = z.object({
  fileId: uuid,
  description: z.string().trim().max(2000, "Description is too long"),
  folderId: z.union([uuid, z.literal("")]),
});

export async function updateFileDetailsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Please sign in again." };
  const parsed = detailsSchema.safeParse({
    fileId: formData.get("fileId"),
    description: formData.get("description") ?? "",
    folderId: formData.get("folderId") ?? "",
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const d = parsed.data;

  const file = await loadVisibleFile(d.fileId);
  if (!file || file.deleted_at) return { error: "File not found." };
  const access = await getClientAccess(user, file.client_id);
  if (!access.canEdit) return { error: "You don't have edit access for this client." };

  // RLS (edit permission) and the composite folder key keep this inside the same client.
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("media_files")
    .update({ description: d.description || null, folder_id: d.folderId || null })
    .eq("id", d.fileId)
    .select("id");
  if (error || !data?.length) return { error: "Could not save. Check that the folder belongs to this client." };

  await logAudit({ actorId: user.id, action: "file.update", entityType: "file", entityId: d.fileId, clientId: file.client_id, details: { folderId: d.folderId || null } });
  refresh();
  return { success: "Saved." };
}

const tagsSchema = z.object({
  fileId: uuid,
  tagIds: z.array(uuid).max(50, "Too many tags"),
  newTag: z.string().trim().max(60, "Tag name is too long"),
});

export async function setFileTagsAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Please sign in again." };
  const parsed = tagsSchema.safeParse({
    fileId: formData.get("fileId"),
    tagIds: formData.getAll("tagIds"),
    newTag: formData.get("newTag") ?? "",
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const d = parsed.data;

  const file = await loadVisibleFile(d.fileId);
  if (!file || file.deleted_at) return { error: "File not found." };
  const access = await getClientAccess(user, file.client_id);
  if (!access.canEdit) return { error: "You don't have edit access for this client." };

  const supabase = await createClient();
  const wanted = new Set(d.tagIds);

  if (d.newTag) {
    const { data: existing } = await supabase
      .from("media_tags")
      .select("id")
      .eq("client_id", file.client_id)
      .ilike("name", d.newTag.replace(/[%_\\]/g, (c) => `\\${c}`))
      .maybeSingle();
    if (existing) {
      wanted.add(existing.id);
    } else {
      const { data: created, error } = await supabase
        .from("media_tags")
        .insert({ client_id: file.client_id, name: d.newTag })
        .select("id")
        .single();
      if (error || !created) return { error: "Could not create the tag." };
      wanted.add(created.id);
    }
  }

  const { data: current } = await supabase.from("media_file_tags").select("tag_id").eq("file_id", d.fileId);
  const have = new Set((current ?? []).map((r) => r.tag_id as string));
  const toRemove = [...have].filter((id) => !wanted.has(id));
  const toAdd = [...wanted].filter((id) => !have.has(id));

  if (toRemove.length) {
    const { error } = await supabase.from("media_file_tags").delete().eq("file_id", d.fileId).in("tag_id", toRemove);
    if (error) return { error: "Could not update tags." };
  }
  if (toAdd.length) {
    // The composite keys reject a tag from another client.
    const { error } = await supabase
      .from("media_file_tags")
      .insert(toAdd.map((tagId) => ({ file_id: d.fileId, tag_id: tagId, client_id: file.client_id })));
    if (error) return { error: "Could not update tags." };
  }

  await logAudit({ actorId: user.id, action: "file.tags", entityType: "file", entityId: d.fileId, clientId: file.client_id, details: { added: toAdd.length, removed: toRemove.length } });
  refresh();
  return { success: "Tags saved." };
}

/** Soft delete: needs delete permission. The file stays in storage until a Super Admin removes it for good. */
export async function deleteFileAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) return;
  const id = uuid.safeParse(formData.get("fileId"));
  if (!id.success) return;
  const file = await loadVisibleFile(id.data);
  if (!file || file.deleted_at) return;
  const access = await getClientAccess(user, file.client_id);
  if (!access.canDelete) return;

  // A deleted file must not stay reachable through its public link.
  if (!(await removeFromPublic(file.public_path))) return;
  const admin = createAdminClient();
  const { error } = await admin
    .from("media_files")
    .update({
      deleted_at: new Date().toISOString(),
      deleted_by: user.id,
      ...(file.public_path ? { publication_status: "unpublished", public_path: null, public_url: null } : {}),
    })
    .eq("id", file.id)
    .is("deleted_at", null);
  if (error) return;
  await logAudit({ actorId: user.id, action: "file.delete", entityType: "file", entityId: file.id, clientId: file.client_id });
  redirect("/library");
}

export async function restoreFileAction(formData: FormData): Promise<void> {
  const admin = await getSuperAdminOrNull();
  if (!admin) return;
  const id = uuid.safeParse(formData.get("fileId"));
  if (!id.success) return;
  const file = await loadVisibleFile(id.data);
  if (!file || !file.deleted_at) return;

  const db = createAdminClient();
  const { error } = await db.from("media_files").update({ deleted_at: null, deleted_by: null }).eq("id", file.id);
  if (error) return;
  await logAudit({ actorId: admin.id, action: "file.restore", entityType: "file", entityId: file.id, clientId: file.client_id });
  refresh();
}

/** Permanent delete: Super Admin only, and only for files already in the bin. */
export async function purgeFileAction(formData: FormData): Promise<void> {
  const admin = await getSuperAdminOrNull();
  if (!admin) return;
  const id = uuid.safeParse(formData.get("fileId"));
  if (!id.success) return;
  const file = await loadVisibleFile(id.data);
  if (!file || !file.deleted_at) return;

  if (!(await removeFromPublic(file.public_path))) return;
  const db = createAdminClient();
  const paths = [file.storage_path, file.thumbnail_path].filter((p): p is string => Boolean(p));
  const { error: storageError } = await db.storage.from(MEDIA_BUCKET).remove(paths);
  if (storageError) return;
  const { error } = await db.from("media_files").delete().eq("id", file.id).not("deleted_at", "is", null);
  if (error) return;
  await logAudit({
    actorId: admin.id,
    action: "file.purge",
    entityType: "file",
    entityId: file.id,
    clientId: file.client_id,
    details: { filename: file.original_filename },
  });
  redirect("/library?deleted=1");
}
