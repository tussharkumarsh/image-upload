import type { Metadata } from "next";
import Link from "next/link";
import { Card, PageHeader } from "@/components/page-header";
import { requireRole } from "@/lib/auth";
import { getClientAccess } from "@/lib/media/access";
import { loadFolders } from "@/lib/media/folders";
import { createClient } from "@/lib/supabase/server";
import { FolderRow, NewFolderForm } from "./forms";

export const metadata: Metadata = { title: "Folders · Media Library" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function FoldersPage({ searchParams }: PageProps<"/folders">) {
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
        <PageHeader title="Folders" />
        <Card><p className="text-sm text-slate-500">No clients available.</p></Card>
      </div>
    );
  }

  const [access, folders] = await Promise.all([getClientAccess(user, clientId), loadFolders(clientId)]);

  return (
    <div className="space-y-6">
      <PageHeader title="Folders" description="Organise each client's files into folders and subfolders." />
      {list.length > 1 ? (
        <nav aria-label="Clients" className="flex flex-wrap gap-2">
          {list.map((c) => (
            <Link
              key={c.id}
              href={`/folders?client=${c.id}`}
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
          {folders.length ? (
            <ul className="divide-y divide-slate-100">
              {folders.map((f) => (
                <FolderRow key={f.id} id={f.id} name={f.name} path={f.path} canEdit={access.canEdit} />
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">No folders yet.</p>
          )}
        </Card>
        {access.canEdit ? (
          <Card title="New folder">
            <NewFolderForm clientId={clientId} folders={folders.map((f) => ({ id: f.id, path: f.path }))} />
          </Card>
        ) : null}
      </div>
    </div>
  );
}
