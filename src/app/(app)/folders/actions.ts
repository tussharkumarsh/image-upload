"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { firstIssue, type ActionState } from "@/lib/action-state";
import { logAudit } from "@/lib/audit";
import { getCurrentUser } from "@/lib/auth";
import { getClientAccess } from "@/lib/media/access";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

const uuid = z.uuid("Invalid id");
const name = z.string().trim().min(1, "Enter a folder name").max(120, "Name is too long");

const createSchema = z.object({ clientId: uuid, parentId: z.union([uuid, z.literal("")]), name });

export async function createFolderAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Please sign in again." };
  const parsed = createSchema.safeParse({
    clientId: formData.get("clientId"),
    parentId: formData.get("parentId") ?? "",
    name: formData.get("name"),
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const d = parsed.data;

  const access = await getClientAccess(user, d.clientId);
  if (!access.canEdit) return { error: "You don't have edit access for this client." };

  // RLS checks edit permission; the composite key keeps the parent inside the same client.
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("media_folders")
    .insert({ client_id: d.clientId, parent_id: d.parentId || null, name: d.name, created_by: user.id })
    .select("id")
    .single();
  if (error || !data) return { error: "Could not create the folder." };

  await logAudit({ actorId: user.id, action: "folder.create", entityType: "folder", entityId: data.id, clientId: d.clientId });
  refresh();
  return { success: "Folder created." };
}

const renameSchema = z.object({ folderId: uuid, name });

export async function renameFolderAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Please sign in again." };
  const parsed = renameSchema.safeParse({ folderId: formData.get("folderId"), name: formData.get("name") });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("media_folders")
    .update({ name: parsed.data.name })
    .eq("id", parsed.data.folderId)
    .is("deleted_at", null)
    .select("id, client_id");
  if (error || !data?.length) return { error: "Could not rename the folder." };

  await logAudit({ actorId: user.id, action: "folder.rename", entityType: "folder", entityId: parsed.data.folderId, clientId: data[0].client_id });
  refresh();
  return { success: "Renamed." };
}

/** Deletes an EMPTY folder (no files, no subfolders) by marking it deleted. */
export async function deleteFolderAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Please sign in again." };
  const id = uuid.safeParse(formData.get("folderId"));
  if (!id.success) return { error: "Invalid folder." };

  const supabase = await createClient();
  const { data: folder } = await supabase
    .from("media_folders")
    .select("id, client_id")
    .eq("id", id.data)
    .is("deleted_at", null)
    .maybeSingle();
  if (!folder) return { error: "Folder not found." };
  const access = await getClientAccess(user, folder.client_id);
  if (!access.canEdit) return { error: "You don't have edit access for this client." };

  const [{ count: files }, { count: children }] = await Promise.all([
    supabase.from("media_files").select("id", { count: "exact", head: true }).eq("folder_id", folder.id).is("deleted_at", null),
    supabase.from("media_folders").select("id", { count: "exact", head: true }).eq("parent_id", folder.id).is("deleted_at", null),
  ]);
  if ((files ?? 0) > 0 || (children ?? 0) > 0) return { error: "Move or delete what's inside this folder first." };

  // RLS hides deleted folders from non-admins, so the soft delete runs server-side after the checks above.
  const { error } = await createAdminClient()
    .from("media_folders")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", folder.id)
    .eq("client_id", folder.client_id);
  if (error) return { error: "Could not delete the folder." };

  await logAudit({ actorId: user.id, action: "folder.delete", entityType: "folder", entityId: folder.id, clientId: folder.client_id });
  refresh();
  return { success: "Folder deleted." };
}
