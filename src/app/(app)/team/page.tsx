import type { Metadata } from "next";
import Link from "next/link";
import { Card, PageHeader } from "@/components/page-header";
import { requireSuperAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Team · Media Library" };

const PERMS = [
  ["can_upload", "Upload"],
  ["can_edit", "Edit"],
  ["can_delete", "Delete"],
  ["can_publish", "Publish"],
] as const;

export default async function TeamPage() {
  await requireSuperAdmin();
  const supabase = await createClient();
  const [{ data: team }, { data: members }, { data: clients }] = await Promise.all([
    supabase
      .from("media_user_profiles")
      .select("id, email, full_name, is_active")
      .eq("role", "team_member")
      .order("full_name"),
    supabase.from("media_client_members").select("user_id, client_id, can_upload, can_edit, can_delete, can_publish").eq("member_type", "team"),
    supabase.from("media_clients").select("id, name").is("deleted_at", null),
  ]);

  const clientName = new Map((clients ?? []).map((c) => [c.id as string, c.name as string]));

  return (
    <div className="space-y-6">
      <PageHeader title="Team" description="Team members and the clients they work on. Assign people on each client's page.">
        <Link href="/users" className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800">
          Add a team member
        </Link>
      </PageHeader>
      <Card>
        {team && team.length > 0 ? (
          <ul className="divide-y divide-slate-100">
            {team.map((t) => {
              const assigned = (members ?? []).filter((m) => m.user_id === t.id);
              return (
                <li key={t.id} className="py-3">
                  <p className="text-sm font-medium text-slate-900">
                    {t.full_name ?? t.email}
                    {t.is_active ? null : <span className="ml-2 text-xs text-red-700">deactivated</span>}
                  </p>
                  <p className="text-xs text-slate-500">{t.email}</p>
                  {assigned.length > 0 ? (
                    <ul className="mt-2 flex flex-wrap gap-2">
                      {assigned.map((a) => (
                        <li key={a.client_id} className="rounded-lg border border-slate-200 px-2 py-1 text-xs">
                          <Link href={`/clients/${a.client_id}`} className="font-medium hover:underline">
                            {clientName.get(a.client_id) ?? "Client"}
                          </Link>
                          <span className="text-slate-500">
                            {" "}
                            · {PERMS.filter(([k]) => a[k]).map(([, l]) => l).join(", ") || "view only"}
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-1 text-xs text-slate-500">Not assigned to any client yet.</p>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">No team members yet.</p>
        )}
      </Card>
    </div>
  );
}
