import type { Metadata } from "next";
import Link from "next/link";
import { Card, PageHeader } from "@/components/page-header";
import { requireRole } from "@/lib/auth";
import { formatDate } from "@/lib/format";
import { getClientAccess } from "@/lib/media/access";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Review · Media Library" };

export default async function ReviewPage() {
  const user = await requireRole("super_admin", "team_member");
  const supabase = await createClient();

  // RLS limits this to clients the user can see; the publish check below narrows it further.
  const { data: requests } = await supabase
    .from("media_publication_requests")
    .select("id, file_id, client_id, note, created_at")
    .eq("decision", "pending")
    .order("created_at", { ascending: true })
    .limit(200);

  const clientIds = [...new Set((requests ?? []).map((r) => r.client_id as string))];
  const accessList = await Promise.all(clientIds.map((id) => getClientAccess(user, id)));
  const publishable = new Map(accessList.filter((a) => a.canPublish && a.client).map((a) => [a.client!.id, a.client!.name]));
  const visible = (requests ?? []).filter((r) => publishable.has(r.client_id as string));

  const fileIds = visible.map((r) => r.file_id as string);
  const { data: files } = fileIds.length
    ? await supabase.from("media_files").select("id, original_filename, file_type").in("id", fileIds).is("deleted_at", null)
    : { data: [] };
  const fileById = new Map((files ?? []).map((f) => [f.id as string, f]));

  return (
    <div className="space-y-6">
      <PageHeader title="Review" description="Publishing requests waiting for a decision." />
      <Card>
        {visible.length ? (
          <ul className="divide-y divide-slate-100">
            {visible.map((r) => {
              const f = fileById.get(r.file_id as string);
              if (!f) return null;
              return (
                <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <div>
                    <Link href={`/library/${f.id}`} className="font-medium text-slate-900 hover:underline">{f.original_filename}</Link>
                    <p className="text-xs text-slate-500">
                      {publishable.get(r.client_id as string)} · {f.file_type} · requested {formatDate(r.created_at as string)}
                    </p>
                    {r.note ? <p className="mt-1 text-sm text-slate-700">{r.note}</p> : null}
                  </div>
                  <Link href={`/library/${f.id}`} className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800">
                    Review
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="text-sm text-slate-500">Nothing to review.</p>
        )}
      </Card>
    </div>
  );
}
