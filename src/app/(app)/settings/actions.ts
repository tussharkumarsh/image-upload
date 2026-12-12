"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { firstIssue, type ActionState } from "@/lib/action-state";
import { getCurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

const nameSchema = z.object({ fullName: z.string().trim().min(1, "Enter your name").max(120) });

export async function updateProfileAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Please sign in again." };
  const parsed = nameSchema.safeParse({ fullName: formData.get("fullName") });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const supabase = await createClient();
  // Column grant + RLS: a user can change only their own full_name.
  const { error } = await supabase.from("media_user_profiles").update({ full_name: parsed.data.fullName }).eq("id", user.id);
  if (error) return { error: "Could not save your name." };
  refresh();
  return { success: "Saved." };
}

const passwordSchema = z
  .object({
    current: z.string().min(1, "Enter your current password"),
    next: z.string().min(10, "New password must be at least 10 characters").max(72),
    confirm: z.string(),
  })
  .refine((v) => v.next === v.confirm, { message: "The new passwords don't match", path: ["confirm"] });

export async function changePasswordAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) return { error: "Please sign in again." };
  const parsed = passwordSchema.safeParse({
    current: formData.get("current"),
    next: formData.get("next"),
    confirm: formData.get("confirm"),
  });
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  const supabase = await createClient();
  const { error: verifyError } = await supabase.auth.signInWithPassword({ email: user.email, password: parsed.data.current });
  if (verifyError) return { error: "Current password is incorrect." };

  const { error } = await supabase.auth.updateUser({ password: parsed.data.next });
  if (error) return { error: "Could not change the password." };
  return { success: "Password changed." };
}
