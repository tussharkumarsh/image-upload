"use server";

import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { firstIssue, type ActionState } from "@/lib/action-state";
import { logAudit } from "@/lib/audit";
import { getSuperAdminOrNull } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const NOT_ALLOWED: ActionState = { error: "Only a Super Admin can do this." };

const uuid = z.uuid("Invalid id");

function slugify(name: string) {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
}

const clientSchema = z.object({
  name: z.string().trim().min(1, "Enter a client name").max(120, "Name is too long"),
  description: z.string().trim().max(1000, "Description is too long").optional(),
});

export async function createClientAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await getSuperAdminOrNull();
  if (!admin) return NOT_ALLOWED;

  const parsed = clientSchema.safeParse({
    name: formData.get("name"),
    description: formData.get("description") || undefined,
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const base = slugify(parsed.data.name) || "client";
  const supabase = await createClient();

  // RLS: only a Super Admin may insert. Retry with a suffix if the slug is taken.
  for (let attempt = 0; attempt < 5; attempt++) {
    const slug = attempt === 0 ? base : `${base}-${attempt + 1}`;
    const { data, error } = await supabase
      .from("media_clients")
      .insert({ name: parsed.data.name, description: parsed.data.description ?? null, slug, created_by: admin.id })
      .select("id")
      .single();
    if (!error && data) {
      await logAudit({ actorId: admin.id, action: "client.create", entityType: "client", entityId: data.id, clientId: data.id });
      redirect(`/clients/${data.id}`);
    }
    if (error?.code !== "23505") return { error: "Could not create the client. Please try again." };
  }
  return { error: "A client with a similar name already exists." };
}

const updateSchema = clientSchema.extend({
  id: uuid,
  status: z.enum(["active", "archived"]),
  quotaMb: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v ? Number(v) : null))
    .refine((v) => v === null || (Number.isInteger(v) && v > 0 && v <= 1_000_000), "Quota must be a whole number of MB"),
  allowClientUpload: z.boolean(),
  allowClientDelete: z.boolean(),
});

export async function updateClientAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await getSuperAdminOrNull();
  if (!admin) return NOT_ALLOWED;

  const parsed = updateSchema.safeParse({
    id: formData.get("id"),
    name: formData.get("name"),
    description: formData.get("description") || undefined,
    status: formData.get("status"),
    quotaMb: formData.get("quotaMb") || undefined,
    allowClientUpload: formData.get("allowClientUpload") === "on",
    allowClientDelete: formData.get("allowClientDelete") === "on",
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const d = parsed.data;

  const supabase = await createClient();
  const { error } = await supabase
    .from("media_clients")
    .update({
      name: d.name,
      description: d.description ?? null,
      status: d.status,
      storage_quota_bytes: d.quotaMb === null ? null : d.quotaMb * 1024 * 1024,
      allow_client_upload: d.allowClientUpload,
      allow_client_delete: d.allowClientDelete,
    })
    .eq("id", d.id);
  if (error) return { error: "Could not save the client." };

  await logAudit({
    actorId: admin.id,
    action: "client.update",
    entityType: "client",
    entityId: d.id,
    clientId: d.id,
    details: { status: d.status, allowClientUpload: d.allowClientUpload, allowClientDelete: d.allowClientDelete },
  });
  refresh();
  return { success: "Saved." };
}

const addMemberSchema = z.object({ clientId: uuid, userId: uuid });

export async function addMemberAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await getSuperAdminOrNull();
  if (!admin) return NOT_ALLOWED;

  const parsed = addMemberSchema.safeParse({ clientId: formData.get("clientId"), userId: formData.get("userId") });
  if (!parsed.success) return { error: "Choose a person to add." };

  const supabase = await createClient();
  const { data: profile } = await supabase
    .from("media_user_profiles")
    .select("id, role, is_active")
    .eq("id", parsed.data.userId)
    .maybeSingle();
  if (!profile || !profile.is_active) return { error: "That user is not active." };
  if (profile.role === "super_admin") return { error: "Super Admins already see every client." };

  const isClient = profile.role === "client";
  const { error } = await supabase.from("media_client_members").insert({
    client_id: parsed.data.clientId,
    user_id: parsed.data.userId,
    member_type: isClient ? "client" : "team",
    // Team defaults from the approved plan: upload and edit on; delete and publish off.
    can_upload: !isClient,
    can_edit: !isClient,
    can_delete: false,
    can_publish: false,
  });
  if (error) {
    return { error: error.code === "23505" ? "That person is already a member." : "Could not add the member." };
  }

  await logAudit({
    actorId: admin.id,
    action: "member.add",
    entityType: "member",
    entityId: parsed.data.userId,
    clientId: parsed.data.clientId,
  });
  refresh();
  return { success: "Member added." };
}

const PERMISSIONS = ["can_upload", "can_edit", "can_delete", "can_publish"] as const;

const memberPermSchema = z.object({
  memberId: uuid,
  clientId: uuid,
  permission: z.enum(PERMISSIONS),
  value: z.enum(["true", "false"]),
});

export async function setMemberPermissionAction(formData: FormData): Promise<void> {
  const admin = await getSuperAdminOrNull();
  if (!admin) return;

  const parsed = memberPermSchema.safeParse({
    memberId: formData.get("memberId"),
    clientId: formData.get("clientId"),
    permission: formData.get("permission"),
    value: formData.get("value"),
  });
  if (!parsed.success) return;

  const supabase = await createClient();
  const { error } = await supabase
    .from("media_client_members")
    .update({ [parsed.data.permission]: parsed.data.value === "true" })
    .eq("id", parsed.data.memberId)
    .eq("client_id", parsed.data.clientId)
    .eq("member_type", "team");
  if (!error) {
    await logAudit({
      actorId: admin.id,
      action: "member.permission",
      entityType: "member",
      entityId: parsed.data.memberId,
      clientId: parsed.data.clientId,
      details: { [parsed.data.permission]: parsed.data.value === "true" },
    });
  }
  refresh();
}

const removeSchema = z.object({ memberId: uuid, clientId: uuid });

export async function removeMemberAction(formData: FormData): Promise<void> {
  const admin = await getSuperAdminOrNull();
  if (!admin) return;

  const parsed = removeSchema.safeParse({ memberId: formData.get("memberId"), clientId: formData.get("clientId") });
  if (!parsed.success) return;

  const supabase = await createClient();
  const { error } = await supabase
    .from("media_client_members")
    .delete()
    .eq("id", parsed.data.memberId)
    .eq("client_id", parsed.data.clientId);
  if (!error) {
    await logAudit({
      actorId: admin.id,
      action: "member.remove",
      entityType: "member",
      entityId: parsed.data.memberId,
      clientId: parsed.data.clientId,
    });
  }
  refresh();
}
