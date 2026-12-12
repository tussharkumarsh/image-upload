import type { Metadata } from "next";
import { Card, PageHeader } from "@/components/page-header";
import { requireSuperAdmin } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { setUserActiveAction, setUserRoleAction } from "./actions";
import { CreateUserForm } from "./create-user-form";
import { ResetPasswordForm } from "./reset-password-form";

export const metadata: Metadata = { title: "Users · Media Library" };

const ROLE_LABEL: Record<string, string> = {
  super_admin: "Super Admin",
  team_member: "Team Member",
  client: "Client login",
};

export default async function UsersPage() {
  const me = await requireSuperAdmin();
  const supabase = await createClient();
  const { data: users } = await supabase
    .from("media_user_profiles")
    .select("id, email, full_name, role, is_active, created_at")
    .order("created_at", { ascending: false });

  return (
    <div className="space-y-6">
      <PageHeader title="Users" description="Every account that can sign in to the media library." />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <Card>
          <ul className="divide-y divide-slate-100">
            {(users ?? []).map((u) => {
              const isMe = u.id === me.id;
              return (
                <li key={u.id} className="space-y-2 py-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-medium text-slate-900">
                        {u.full_name ?? u.email} {isMe ? <span className="text-xs text-slate-500">(you)</span> : null}
                      </p>
                      <p className="text-xs text-slate-500">
                        {u.email} · {ROLE_LABEL[u.role] ?? u.role} · added {formatDate(u.created_at)}
                        {u.is_active ? "" : " · deactivated"}
                      </p>
                    </div>
                    {!isMe ? (
                      <div className="flex flex-wrap items-center gap-2">
                        <form action={setUserRoleAction} className="flex items-center gap-1">
                          <input type="hidden" name="userId" value={u.id} />
                          <label className="sr-only" htmlFor={`role-${u.id}`}>
                            Role
                          </label>
                          <select
                            id={`role-${u.id}`}
                            name="role"
                            defaultValue={u.role}
                            className="rounded-lg border border-slate-300 px-2 py-1 text-xs"
                          >
                            <option value="team_member">Team Member</option>
                            <option value="client">Client login</option>
                            <option value="super_admin">Super Admin</option>
                          </select>
                          <button type="submit" className="rounded-lg border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100">
                            Change role
                          </button>
                        </form>
                        <form action={setUserActiveAction}>
                          <input type="hidden" name="userId" value={u.id} />
                          <input type="hidden" name="active" value={u.is_active ? "false" : "true"} />
                          <button
                            type="submit"
                            className={`rounded-lg border px-2 py-1 text-xs ${
                              u.is_active ? "border-red-300 text-red-700 hover:bg-red-50" : "border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                            }`}
                          >
                            {u.is_active ? "Deactivate" : "Reactivate"}
                          </button>
                        </form>
                      </div>
                    ) : null}
                  </div>
                  {!isMe ? <ResetPasswordForm userId={u.id} /> : null}
                </li>
              );
            })}
          </ul>
          <p className="mt-4 text-xs text-slate-500">Changing someone&apos;s role removes their client assignments; add them again on the client page.</p>
        </Card>
        <Card title="Create account">
          <CreateUserForm />
        </Card>
      </div>
    </div>
  );
}
