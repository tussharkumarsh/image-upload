import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, PageHeader } from "@/components/page-header";
import { requireRole } from "@/lib/auth";
import { formatBytes, formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { removeMemberAction, setMemberPermissionAction } from "../actions";
import { AddMemberForm } from "./add-member-form";
import { ClientSettingsForm } from "./client-settings-form";

export const metadata: Metadata = { title: "Client · Media Library" };

const PERMISSIONS = [
  { key: "can_upload", label: "Upload" },
  { key: "can_edit", label: "Edit" },
  { key: "can_delete", label: "Delete" },
  { key: "can_publish", label: "Publish" },
] as const;

type MemberRow = {
  id: string;
  user_id: string;
  member_type: "team" | "client";
  can_upload: boolean;
  can_edit: boolean;
  can_delete: boolean;
  can_publish: boolean;
};

export default async function ClientDetailsPage({ params }: PageProps<"/clients/[id]">) {
  const user = await requireRole("super_admin", "team_member");
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  const supabase = await createClient();
  const { data: client } = await supabase
    .from("media_clients")
    .select("id, name, slug, description, status, storage_quota_bytes, allow_client_upload, allow_client_delete, created_at")
    .eq("id", id)
    .is("deleted_at", null)
    .maybeSingle();
  if (!client) notFound(); // RLS hides clients the user isn't assigned to.

  const isAdmin = user.role === "super_admin";
  const { data: usage } = await supabase
    .from("media_client_storage_usage")
    .select("image_count, video_count, total_bytes")
    .eq("client_id", id)
    .maybeSingle();

  let members: (MemberRow & { name: string; email: string })[] = [];
  let candidates: { id: string; label: string }[] = [];
  if (isAdmin) {
    const [{ data: memberRows }, { data: profiles }] = await Promise.all([
      supabase
        .from("media_client_members")
        .select("id, user_id, member_type, can_upload, can_edit, can_delete, can_publish")
        .eq("client_id", id),
      supabase.from("media_user_profiles").select("id, email, full_name, role, is_active").order("email"),
    ]);
    const byId = new Map((profiles ?? []).map((p) => [p.id as string, p]));
    members = ((memberRows ?? []) as MemberRow[]).map((m) => {
      const p = byId.get(m.user_id);
      return { ...m, name: p?.full_name ?? p?.email ?? "Unknown user", email: p?.email ?? "" };
    });
    const memberIds = new Set(members.map((m) => m.user_id));
    candidates = (profiles ?? [])
      .filter((p) => p.is_active && p.role !== "super_admin" && !memberIds.has(p.id))
      .map((p) => ({
        id: p.id,
        label: `${p.full_name ?? p.email} (${p.role === "client" ? "client login" : "team"}) · ${p.email}`,
      }));
  }

  const quota = client.storage_quota_bytes ? Number(client.storage_quota_bytes) : null;
  const used = Number(usage?.total_bytes ?? 0);

  return (
    <div className="space-y-6">
      <PageHeader title={client.name} description={client.description ?? undefined}>
        <Link href="/clients" className="text-sm text-slate-600 hover:underline">
          ← All clients
        </Link>
      </PageHeader>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {[
          { label: "Images", value: String(Number(usage?.image_count ?? 0)) },
          { label: "Videos", value: String(Number(usage?.video_count ?? 0)) },
          { label: "Storage used", value: quota ? `${formatBytes(used)} of ${formatBytes(quota)}` : formatBytes(used) },
          { label: "Created", value: formatDate(client.created_at) },
        ].map((s) => (
          <div key={s.label} className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-sm text-slate-500">{s.label}</p>
            <p className="mt-1 text-lg font-semibold text-slate-900">{s.value}</p>
          </div>
        ))}
      </div>

      {isAdmin ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <Card title="Client settings">
            <ClientSettingsForm
              client={{
                id: client.id,
                name: client.name,
                description: client.description,
                status: client.status,
                storage_quota_bytes: quota,
                allow_client_upload: client.allow_client_upload,
                allow_client_delete: client.allow_client_delete,
              }}
            />
          </Card>

          <Card title="Members">
            <div className="space-y-4">
              {members.length === 0 ? (
                <p className="text-sm text-slate-500">No members yet.</p>
              ) : (
                <ul className="divide-y divide-slate-100">
                  {members.map((m) => (
                    <li key={m.id} className="space-y-2 py-3">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-medium text-slate-900">{m.name}</p>
                          <p className="text-xs text-slate-500">
                            {m.email} · {m.member_type === "client" ? "Client login" : "Team member"}
                          </p>
                        </div>
                        <form action={removeMemberAction}>
                          <input type="hidden" name="memberId" value={m.id} />
                          <input type="hidden" name="clientId" value={client.id} />
                          <button type="submit" className="text-xs text-red-700 hover:underline">
                            Remove
                          </button>
                        </form>
                      </div>
                      {m.member_type === "team" ? (
                        <div className="flex flex-wrap gap-2">
                          {PERMISSIONS.map((perm) => {
                            const on = m[perm.key];
                            return (
                              <form key={perm.key} action={setMemberPermissionAction}>
                                <input type="hidden" name="memberId" value={m.id} />
                                <input type="hidden" name="clientId" value={client.id} />
                                <input type="hidden" name="permission" value={perm.key} />
                                <input type="hidden" name="value" value={on ? "false" : "true"} />
                                <button
                                  type="submit"
                                  aria-pressed={on}
                                  className={`rounded-full border px-3 py-1 text-xs ${
                                    on
                                      ? "border-slate-900 bg-slate-900 text-white"
                                      : "border-slate-300 bg-white text-slate-600 hover:bg-slate-100"
                                  }`}
                                >
                                  {perm.label} {on ? "on" : "off"}
                                </button>
                              </form>
                            );
                          })}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-500">
                          Client logins can view, download and share. Upload: {client.allow_client_upload ? "on" : "off"}. Delete:{" "}
                          {client.allow_client_delete ? "on" : "off"} (set in Client settings).
                        </p>
                      )}
                    </li>
                  ))}
                </ul>
              )}
              <AddMemberForm clientId={client.id} candidates={candidates} />
            </div>
          </Card>
        </div>
      ) : (
        <Card>
          <p className="text-sm text-slate-600">
            You can work with this client&apos;s media library. Ask a Super Admin to change client settings or members.
          </p>
        </Card>
      )}
    </div>
  );
}
