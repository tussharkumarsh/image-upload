import type { Metadata } from "next";
import Link from "next/link";
import { Card, PageHeader } from "@/components/page-header";
import { requireRole } from "@/lib/auth";
import { getClientAccess } from "@/lib/media/access";
import { createClient } from "@/lib/supabase/server";
import { deleteTagAction } from "./actions";
import { NewTagForm } from "./new-tag-form";

export const metadata: Metadata = { title: "Tags · Media Library" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function TagsPage({ searchParams }: PageProps<"/tags">) {
  const user = await requireRole("super_admin", "team_member");
  const sp = await searchParams;
  const requested = typeof sp.client === "string" && UUID.test(sp.client) ? sp.client : "";

  const supabase = await createClient();
  const { data: clients } = await supabase.from("media_clients").select("id, name").is("deleted_at", null).order("name");
  const list = clients ?? [];
  const clientId = list.some((c) => c.id === requested) ? requested : (list[0]?.id ?? "");

  if (!clientId) {
    return (
      <div className="space-y-6">
        <PageHeader title="Tags" />
        <Card><p className="text-sm text-slate-500">No clients available.</p></Card>
      </div>
    );
  }

  const [access, { data: tags }, { data: links }] = await Promise.all([
    getClientAccess(user, clientId),
    supabase.from("media_tags").select("id, name, color").eq("client_id", clientId).order("name"),
    supabase.from("media_file_tags").select("tag_id").eq("client_id", clientId).limit(10000),
  ]);
  const counts = new Map<string, number>();
  for (const l of links ?? []) counts.set(l.tag_id as string, (counts.get(l.tag_id as string) ?? 0) + 1);

  return (
    <div className="space-y-6">
      <PageHeader title="Tags" description="Tags are per client and help you filter the library." />
      {list.length > 1 ? (
        <nav aria-label="Clients" className="flex flex-wrap gap-2">
          {list.map((c) => (
            <Link
              key={c.id}
              href={`/tags?client=${c.id}`}
              aria-current={c.id === clientId ? "page" : undefined}
              className={`rounded-full px-3 py-1 text-sm ${c.id === clientId ? "bg-slate-900 text-white" : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"}`}
            >
              {c.name}
            </Link>
          ))}
        </nav>
      ) : null}
      <div className={`grid gap-6 ${access.canEdit ? "lg:grid-cols-[1fr_320px]" : ""}`}>
        <Card title={access.client?.name}>
          {tags?.length ? (
            <ul className="divide-y divide-slate-100">
              {tags.map((t) => (
                <li key={t.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="flex items-center gap-2 text-sm">
                    <span aria-hidden className="inline-block h-3 w-3 rounded-full" style={{ backgroundColor: (t.color as string | null) ?? "#94a3b8" }} />
                    <Link href={`/library?client=${clientId}&tag=${t.id}`} className="font-medium text-slate-900 hover:underline">{t.name}</Link>
                    <span className="text-slate-500">{counts.get(t.id as string) ?? 0} files</span>
                  </span>
                  {access.canEdit ? (
                    <form action={deleteTagAction}>
                      <input type="hidden" name="tagId" value={t.id} />
                      <button type="submit" className="text-sm font-medium text-red-700 hover:underline">Delete</button>
                    </form>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">No tags yet.</p>
          )}
        </Card>
        {access.canEdit ? (
          <Card title="New tag">
            <NewTagForm clientId={clientId} />
          </Card>
        ) : null}
      </div>
    </div>
  );
}
