import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { MediaRole } from "@/lib/config";

export type CurrentUser = {
  id: string;
  email: string;
  fullName: string | null;
  role: MediaRole;
};

/**
 * Data access layer: the verified user plus their media platform profile.
 * A Supabase login without an active media_user_profiles row gets no access.
 */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (!userId) return null;

  const { data: profile } = await supabase
    .from("media_user_profiles")
    .select("id, email, full_name, role, is_active")
    .eq("id", userId)
    .maybeSingle();

  if (!profile || !profile.is_active) return null;

  return {
    id: profile.id,
    email: profile.email,
    fullName: profile.full_name,
    role: profile.role as MediaRole,
  };
});

/** Use at the top of protected pages and server actions. */
export async function requireUser(): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login?error=no_access");
  return user;
}

export async function requireSuperAdmin(): Promise<CurrentUser> {
  const user = await requireUser();
  if (user.role !== "super_admin") redirect("/dashboard");
  return user;
}

/** Redirects to the dashboard unless the user has one of the given roles. */
export async function requireRole(...roles: MediaRole[]): Promise<CurrentUser> {
  const user = await requireUser();
  if (!roles.includes(user.role)) redirect("/dashboard");
  return user;
}

/** For server actions: returns the user only if they are an active Super Admin. */
export async function getSuperAdminOrNull(): Promise<CurrentUser | null> {
  const user = await getCurrentUser();
  return user && user.role === "super_admin" ? user : null;
}
