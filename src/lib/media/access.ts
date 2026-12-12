import "server-only";
import type { CurrentUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export type ClientAccess = {
  canView: boolean;
  canUpload: boolean;
  canEdit: boolean;
  canDelete: boolean;
  canPublish: boolean;
  isClientLogin: boolean;
  client: { id: string; name: string; status: string; storage_quota_bytes: number | null } | null;
};

const NONE: ClientAccess = {
  canView: false,
  canUpload: false,
  canEdit: false,
  canDelete: false,
  canPublish: false,
  isClientLogin: false,
  client: null,
};

/**
 * Mirrors media_private.has_client_permission() so the server can decide
 * before using the privileged client. Reads go through RLS, so a client the
 * user can't see returns "no access".
 */
export async function getClientAccess(user: CurrentUser, clientId: string): Promise<ClientAccess> {
  const supabase = await createClient();
  const { data: client } = await supabase
    .from("media_clients")
    .select("id, name, status, storage_quota_bytes, allow_client_upload, allow_client_delete")
    .eq("id", clientId)
    .is("deleted_at", null)
    .maybeSingle();
  if (!client) return NONE;

  const base = {
    client: {
      id: client.id as string,
      name: client.name as string,
      status: client.status as string,
      storage_quota_bytes: client.storage_quota_bytes === null ? null : Number(client.storage_quota_bytes),
    },
  };
  const active = client.status === "active";

  if (user.role === "super_admin") {
    return { ...base, canView: true, canUpload: active, canEdit: active, canDelete: true, canPublish: active, isClientLogin: false };
  }

  const { data: member } = await supabase
    .from("media_client_members")
    .select("member_type, can_upload, can_edit, can_delete, can_publish")
    .eq("client_id", clientId)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!member) return NONE;

  if (member.member_type === "client") {
    return {
      ...base,
      canView: true,
      canUpload: active && client.allow_client_upload,
      canEdit: false,
      canDelete: active && client.allow_client_delete,
      canPublish: false,
      isClientLogin: true,
    };
  }
  return {
    ...base,
    canView: true,
    canUpload: active && member.can_upload,
    canEdit: active && member.can_edit,
    canDelete: active && member.can_delete,
    canPublish: active && member.can_publish,
    isClientLogin: false,
  };
}

/** Clients the user may upload to (for pickers). */
export async function getUploadableClients(user: CurrentUser) {
  const supabase = await createClient();
  const { data: clients } = await supabase
    .from("media_clients")
    .select("id, name, status, allow_client_upload")
    .is("deleted_at", null)
    .eq("status", "active")
    .order("name");
  if (!clients) return [];
  if (user.role === "super_admin") return clients.map((c) => ({ id: c.id as string, name: c.name as string }));

  const { data: members } = await supabase
    .from("media_client_members")
    .select("client_id, member_type, can_upload")
    .eq("user_id", user.id);
  const byClient = new Map((members ?? []).map((m) => [m.client_id as string, m]));
  return clients
    .filter((c) => {
      const m = byClient.get(c.id);
      if (!m) return false;
      return m.member_type === "client" ? c.allow_client_upload : m.can_upload;
    })
    .map((c) => ({ id: c.id as string, name: c.name as string }));
}
