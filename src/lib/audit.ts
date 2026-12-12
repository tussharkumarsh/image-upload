import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

type AuditEntry = {
  actorId: string;
  action: string;
  entityType: string;
  entityId?: string | null;
  clientId?: string | null;
  details?: Record<string, unknown>;
};

/** Writes to media_audit_log. Never throws: a failed audit write must not undo the user's action. */
export async function logAudit(entry: AuditEntry) {
  try {
    const admin = createAdminClient();
    await admin.from("media_audit_log").insert({
      actor_id: entry.actorId,
      action: entry.action,
      entity_type: entry.entityType,
      entity_id: entry.entityId ?? null,
      client_id: entry.clientId ?? null,
      details: entry.details ?? {},
    });
  } catch (err) {
    console.error("audit log write failed", err instanceof Error ? err.message : "unknown error");
  }
}
