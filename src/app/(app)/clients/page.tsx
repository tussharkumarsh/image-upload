import type { Metadata } from "next";
import Link from "next/link";
import { Card, PageHeader } from "@/components/page-header";
import { requireRole } from "@/lib/auth";
import { formatBytes } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import { NewClientForm } from "./new-client-form";

export const metadata: Metadata = { title: "Clients · Media Library" };

export default async function ClientsPage() {
  const user = await requireRole("super_admin", "team_member");
  const supabase = await createClient();

  // RLS returns all clients for a Super Admin and only assigned ones for a team member.
  const [{ data: clients }, { data: usage }] = await Promise.all([
    supabase
      .from("media_clients")
      .select("id, name, slug, description, status, created_at")
      .is("deleted_at", null)
      .order("name"),
    supabase.from("media_client_storage_usage").select("client_id, image_count, video_count, total_bytes"),
  ]);

  const usageByClient = new Map((usage ?? []).map((u) => [u.client_id as string, u]));
  const isAdmin = user.role === "super_admin";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Clients"
        description={isAdmin ? "Every client library in the platform." : "Clients you are assigned to."}
      />
      <div className={`grid gap-6 ${isAdmin ? "lg:grid-cols-[1fr_320px]" : ""}`}>
        <Card>
          {clients && clients.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-slate-500">
                  <tr>
                    <th className="py-2 pr-4 font-medium">Client</th>
                    <th className="py-2 pr-4 font-medium">Status</th>
                    <th className="py-2 pr-4 text-right font-medium">Images</th>
                    <th className="py-2 pr-4 text-right font-medium">Videos</th>
                    <th className="py-2 text-right font-medium">Storage</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {clients.map((c) => {
                    const u = usageByClient.get(c.id);
                    return (
                      <tr key={c.id}>
                        <td className="py-2 pr-4">
                          <Link href={`/clients/${c.id}`} className="font-medium text-slate-900 hover:underline">
                            {c.name}
                          </Link>
                          {c.description ? <p className="text-xs text-slate-500">{c.description}</p> : null}
                        </td>
                        <td className="py-2 pr-4">
                          <span
                            className={`rounded-full px-2 py-0.5 text-xs ${
                              c.status === "active" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {c.status === "active" ? "Active" : "Archived"}
                          </span>
                        </td>
                        <td className="py-2 pr-4 text-right tabular-nums">{Number(u?.image_count ?? 0)}</td>
                        <td className="py-2 pr-4 text-right tabular-nums">{Number(u?.video_count ?? 0)}</td>
                        <td className="py-2 text-right tabular-nums">{formatBytes(Number(u?.total_bytes ?? 0))}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-slate-500">
              {isAdmin ? "No clients yet. Create the first one." : "You haven't been assigned to any client yet."}
            </p>
          )}
        </Card>
        {isAdmin ? (
          <Card title="New client">
            <NewClientForm />
          </Card>
        ) : null}
      </div>
    </div>
  );
}
