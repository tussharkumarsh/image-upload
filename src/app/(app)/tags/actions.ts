"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { firstIssue, type ActionState } from "@/lib/action-state";
import { logAudit } from "@/lib/audit";
import { getCurrentUser } from "@/lib/auth";
import { getClientAccess } from "@/lib/media/access";
import { createClient } from "@/lib/supabase/server";

const uuid = z.uuid("Invalid id");

const createSchema = z.object({
  clientId: uuid,
  name: z.string().trim().min(1, "Enter a tag name").max(60, "Tag name is too long"),
  color: z.union([z.string().regex(/^#[0-9a-fA-F]{6}$/, "Invalid colour"), z.literal("")]),
});

export async function createTagAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Please sign in again." };
  const parsed = createSchema.safeParse({
    clientId: formData.get("clientId"),
    name: formData.get("name"),
    color: formData.get("color") ?? "",
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const d = parsed.data;

  const access = await getClientAccess(user, d.clientId);
  if (!access.canEdit) return { error: "You don't have edit access for this client." };

  const supabase = await createClient();
  const { data: existing } = await supabase
    .from("media_tags")
    .select("id")
    .eq("client_id", d.clientId)
    .ilike("name", d.name.replace(/[%_\\]/g, (c) => `\\${c}`))
    .maybeSingle();
  if (existing) return { error: "That tag already exists." };

  const { data, error } = await supabase
    .from("media_tags")
    .insert({ client_id: d.clientId, name: d.name, color: d.color || null })
    .select("id")
    .single();
  if (error || !data) return { error: "Could not create the tag." };

  await logAudit({ actorId: user.id, action: "tag.create", entityType: "tag", entityId: data.id, clientId: d.clientId });
  refresh();
  return { success: "Tag created." };
}

export async function deleteTagAction(formData: FormData): Promise<void> {
  const user = await getCurrentUser();
  if (!user) return;
  const id = uuid.safeParse(formData.get("tagId"));
  if (!id.success) return;

  // RLS allows this only with edit permission on the tag's client.
  const supabase = await createClient();
  const { data } = await supabase.from("media_tags").delete().eq("id", id.data).select("id, client_id");
  if (data?.length) {
    await logAudit({ actorId: user.id, action: "tag.delete", entityType: "tag", entityId: id.data, clientId: data[0].client_id });
  }
  refresh();
}
