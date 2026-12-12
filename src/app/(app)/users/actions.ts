"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { firstIssue, type ActionState } from "@/lib/action-state";
import { logAudit } from "@/lib/audit";
import { getSuperAdminOrNull } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";

const NOT_ALLOWED: ActionState = { error: "Only a Super Admin can do this." };
const ROLES = ["super_admin", "team_member", "client"] as const;

const password = z
  .string()
  .min(10, "Password must be at least 10 characters")
  .max(72, "Password is too long");

const createUserSchema = z.object({
  email: z.email("Enter a valid email address").transform((v) => v.toLowerCase().trim()),
  fullName: z.string().trim().min(1, "Enter a name").max(120),
  role: z.enum(ROLES),
  password,
});

export async function createUserAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await getSuperAdminOrNull();
  if (!admin) return NOT_ALLOWED;

  const parsed = createUserSchema.safeParse({
    email: formData.get("email"),
    fullName: formData.get("fullName"),
    role: formData.get("role"),
    password: formData.get("password"),
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  const d = parsed.data;

  const supa = createAdminClient();
  const { data: created, error: createError } = await supa.auth.admin.createUser({
    email: d.email,
    password: d.password,
    email_confirm: true,
    app_metadata: { app: "media-library" },
  });
  if (createError || !created.user) {
    const exists = createError?.message?.toLowerCase().includes("already");
    return { error: exists ? "An account with this email already exists." : "Could not create the account." };
  }

  const { error: profileError } = await supa.from("media_user_profiles").insert({
    id: created.user.id,
    email: d.email,
    full_name: d.fullName,
    role: d.role,
  });
  if (profileError) {
    // Roll back the login we just created so no half-made account is left behind.
    await supa.auth.admin.deleteUser(created.user.id);
    return { error: "Could not create the account profile." };
  }

  await logAudit({
    actorId: admin.id,
    action: "user.create",
    entityType: "user",
    entityId: created.user.id,
    details: { role: d.role },
  });
  refresh();
  return { success: `Account created for ${d.email}. Share the password with them privately.` };
}

const idSchema = z.uuid();

/** Loads a profile through the admin client. Only users that have a media profile can be managed here. */
async function loadManagedProfile(userId: string) {
  const supa = createAdminClient();
  const { data } = await supa.from("media_user_profiles").select("id, role, is_active").eq("id", userId).maybeSingle();
  return data;
}

export async function setUserActiveAction(formData: FormData): Promise<void> {
  const admin = await getSuperAdminOrNull();
  if (!admin) return;
  const userId = idSchema.safeParse(formData.get("userId"));
  const active = formData.get("active") === "true";
  if (!userId.success || userId.data === admin.id) return; // never lock yourself out

  const profile = await loadManagedProfile(userId.data);
  if (!profile) return;

  const supa = createAdminClient();
  await supa.from("media_user_profiles").update({ is_active: active }).eq("id", userId.data);
  // Block or restore sign-in for this media account.
  await supa.auth.admin.updateUserById(userId.data, { ban_duration: active ? "none" : "876000h" });

  await logAudit({ actorId: admin.id, action: active ? "user.activate" : "user.deactivate", entityType: "user", entityId: userId.data });
  refresh();
}

const roleSchema = z.object({ userId: z.uuid(), role: z.enum(ROLES) });

export async function setUserRoleAction(formData: FormData): Promise<void> {
  const admin = await getSuperAdminOrNull();
  if (!admin) return;
  const parsed = roleSchema.safeParse({ userId: formData.get("userId"), role: formData.get("role") });
  if (!parsed.success || parsed.data.userId === admin.id) return; // can't demote yourself

  const profile = await loadManagedProfile(parsed.data.userId);
  if (!profile || profile.role === parsed.data.role) return;

  const supa = createAdminClient();
  await supa.from("media_user_profiles").update({ role: parsed.data.role }).eq("id", parsed.data.userId);
  // Membership type must follow the role, so drop memberships that no longer fit.
  await supa.from("media_client_members").delete().eq("user_id", parsed.data.userId);

  await logAudit({
    actorId: admin.id,
    action: "user.role",
    entityType: "user",
    entityId: parsed.data.userId,
    details: { from: profile.role, to: parsed.data.role },
  });
  refresh();
}

const resetSchema = z.object({ userId: z.uuid(), password });

export async function resetPasswordAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const admin = await getSuperAdminOrNull();
  if (!admin) return NOT_ALLOWED;
  const parsed = resetSchema.safeParse({ userId: formData.get("userId"), password: formData.get("password") });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const profile = await loadManagedProfile(parsed.data.userId);
  if (!profile) return { error: "User not found." };

  const supa = createAdminClient();
  const { error } = await supa.auth.admin.updateUserById(parsed.data.userId, { password: parsed.data.password });
  if (error) return { error: "Could not set the password." };

  await logAudit({ actorId: admin.id, action: "user.password_reset", entityType: "user", entityId: parsed.data.userId });
  return { success: "Password updated. Share it with the user privately." };
}
