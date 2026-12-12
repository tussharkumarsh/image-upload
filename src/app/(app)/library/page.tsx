/* eslint-disable @next/next/no-img-element -- signed, short-lived Supabase URLs; no image optimizer on the Free plan */
import type { Metadata } from "next";
import Link from "next/link";
import { Card, PageHeader } from "@/components/page-header";
import { inputClass, labelClass } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { formatBytes, formatDate } from "@/lib/format";
import { loadFolders } from "@/lib/media/folders";
import { signPaths } from "@/lib/media/signed-urls";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Library · Media Library" };

const PAGE_SIZE = 48;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const PUBLICATION = ["draft", "pending_review", "published", "rejected", "unpublished"] as const;

type Search = Record<string, string | string[] | undefined>;

function one(sp: Search, key: string) {
  const v = sp[key];
  return (Array.isArray(v) ? v[0] : v)?.trim() ?? "";
}

/** Keeps only characters that are safe inside a PostgREST or() filter. */
function cleanSearch(q: string) {
  return q.replace(/[^\p{L}\p{N} ._-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, 80);
}

export default async function LibraryPage({ searchParams }: PageProps<"/library">) {
  const user = await requireUser();
  const sp = (await searchParams) as Search;

  const clientId = UUID.test(one(sp, "client")) ? one(sp, "client") : "";
  const folderId = UUID.test(one(sp, "folder")) ? one(sp, "folder") : "";
  const tagId = UUID.test(one(sp, "tag")) ? one(sp, "tag") : "";
  const type = ["image", "video"].includes(one(sp, "type")) ? one(sp, "type") : "";
  const status = (PUBLICATION as readonly string[]).includes(one(sp, "status")) ? one(sp, "status") : "";
  const from = DATE.test(one(sp, "from")) ? one(sp, "from") : "";
  const to = DATE.test(one(sp, "to")) ? one(sp, "to") : "";
  const q = cleanSearch(one(sp, "q"));
  const view = one(sp, "view") === "list" ? "list" : "grid";
  const showDeleted = user.role === "super_admin" && one(sp, "deleted") === "1";
  const page = Math.max(1, Math.min(10_000, Number.parseInt(one(sp, "page") || "1", 10) || 1));

  const supabase = await createClient();
  const [{ data: clients }, folders, { data: tags }] = await Promise.all([
    supabase.from("media_clients").select("id, name").is("deleted_at", null).order("name"),
    loadFolders(),
    supabase.from("media_tags").select("id, client_id, name").order("name"),
  ]);
  const clientName = new Map((clients ?? []).map((c) => [c.id as string, c.name as string]));
  const folderPath = new Map(folders.map((f) => [f.id, f.path]));

  // Tag filter: find the tagged file ids first (RLS applies here too). Capped to keep the request URL short.
  let taggedIds: string[] | null = null;
  if (tagId) {
    const { data } = await supabase.from("media_file_tags").select("file_id").eq("tag_id", tagId).limit(300);
    taggedIds = (data ?? []).map((r) => r.file_id as string);
  }

  let files: {
    id: string;
    client_id: string;
    folder_id: string | null;
    original_filename: string;
    file_type: string;
    mime_type: string;
    size_bytes: number;
    thumbnail_path: string | null;
    storage_path: string;
    publication_status: string;
    created_at: string;
    deleted_at: string | null;
  }[] = [];
  let total = 0;

  if (taggedIds === null || taggedIds.length > 0) {
    let query = supabase
      .from("media_files")
      .select(
        "id, client_id, folder_id, original_filename, file_type, mime_type, size_bytes, thumbnail_path, storage_path, publication_status, created_at, deleted_at",
        { count: "exact" },
      )
      .eq("upload_status", "ready");
    query = showDeleted ? query.not("deleted_at", "is", null) : query.is("deleted_at", null);
    if (clientId) query = query.eq("client_id", clientId);
    if (folderId) query = query.eq("folder_id", folderId);
    if (type) query = query.eq("file_type", type);
    if (status) query = query.eq("publication_status", status);
    if (from) query = query.gte("created_at", `${from}T00:00:00Z`);
    if (to) query = query.lte("created_at", `${to}T23:59:59.999Z`);
    if (q) query = query.or(`original_filename.ilike.%${q}%,description.ilike.%${q}%`);
    if (taggedIds) query = query.in("id", taggedIds);
    const start = (page - 1) * PAGE_SIZE;
    const { data, count } = await query.order("created_at", { ascending: false }).range(start, start + PAGE_SIZE - 1);
    files = (data ?? []) as typeof files;
    total = count ?? 0;
  }

  // Thumbnails: the generated one, or the image itself for small images without one.
  const thumbSource = (f: (typeof files)[number]) =>
    f.thumbnail_path ?? (f.file_type === "image" && f.size_bytes <= 2 * 1024 * 1024 ? f.storage_path : null);
  const signed = await signPaths(files.map(thumbSource).filter((p): p is string => Boolean(p)));

  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const linkWith = (changes: Record<string, string>) => {
    const params = new URLSearchParams();
    const current: Record<string, string> = { client: clientId, folder: folderId, tag: tagId, type, status, from, to, q, view, deleted: showDeleted ? "1" : "", page: String(page) };
    for (const [k, v] of Object.entries({ ...current, ...changes })) {
      if (v && !(k === "page" && v === "1") && !(k === "view" && v === "grid")) params.set(k, v);
    }
    const s = params.toString();
    return s ? `/library?${s}` : "/library";
  };

  const visibleFolders = clientId ? folders.filter((f) => f.client_id === clientId) : folders;
  const visibleTags = (tags ?? []).filter((t) => !clientId || t.client_id === clientId);
  const multiClient = (clients ?? []).length > 1;

  return (
    <div className="space-y-6">
      <PageHeader title="Library" description={`${total} file${total === 1 ? "" : "s"}${showDeleted ? " in the bin" : ""}`}>
        <div className="flex gap-2 text-sm">
          <Link href={linkWith({ view: view === "grid" ? "list" : "grid", page: "1" })} className="rounded-lg border border-slate-300 bg-white px-3 py-2 font-medium text-slate-800 hover:bg-slate-100">
            {view === "grid" ? "List view" : "Grid view"}
          </Link>
          <Link href="/upload" className="rounded-lg bg-slate-900 px-3 py-2 font-medium text-white hover:bg-slate-800">
            Upload
          </Link>
        </div>
      </PageHeader>

      <Card>
        <form method="get" action="/library" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <input type="hidden" name="view" value={view === "list" ? "list" : ""} />
          <div className="sm:col-span-2">
            <label htmlFor="q" className={labelClass}>Search</label>
            <input id="q" name="q" defaultValue={q} placeholder="File name or description" className={inputClass} />
          </div>
          {multiClient ? (
            <div>
              <label htmlFor="client" className={labelClass}>Client</label>
              <select id="client" name="client" defaultValue={clientId} className={inputClass}>
                <option value="">All clients</option>
                {(clients ?? []).map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
            </div>
          ) : null}
          <div>
            <label htmlFor="type" className={labelClass}>Type</label>
            <select id="type" name="type" defaultValue={type} className={inputClass}>
              <option value="">Images and videos</option>
              <option value="image">Images</option>
              <option value="video">Videos</option>
            </select>
          </div>
          <div>
            <label htmlFor="folder" className={labelClass}>Folder</label>
            <select id="folder" name="folder" defaultValue={folderId} className={inputClass}>
              <option value="">Any folder</option>
              {visibleFolders.map((f) => (
                <option key={f.id} value={f.id}>
                  {multiClient && !clientId ? `${clientName.get(f.client_id) ?? ""}: ` : ""}{f.path}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="tag" className={labelClass}>Tag</label>
            <select id="tag" name="tag" defaultValue={tagId} className={inputClass}>
              <option value="">Any tag</option>
              {visibleTags.map((t) => (
                <option key={t.id} value={t.id}>
                  {multiClient && !clientId ? `${clientName.get(t.client_id as string) ?? ""}: ` : ""}{t.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="status" className={labelClass}>Status</label>
            <select id="status" name="status" defaultValue={status} className={inputClass}>
              <option value="">Any status</option>
              {PUBLICATION.map((s) => (
                <option key={s} value={s}>{s.replace("_", " ")}</option>
              ))}
            </select>
          </div>
          <div>
            <label htmlFor="from" className={labelClass}>Uploaded from</label>
            <input id="from" name="from" type="date" defaultValue={from} className={inputClass} />
          </div>
          <div>
            <label htmlFor="to" className={labelClass}>Uploaded to</label>
            <input id="to" name="to" type="date" defaultValue={to} className={inputClass} />
          </div>
          {user.role === "super_admin" ? (
            <label className="flex items-center gap-2 self-end pb-2 text-sm text-slate-700">
              <input type="checkbox" name="deleted" value="1" defaultChecked={showDeleted} /> Show deleted files
            </label>
          ) : null}
          <div className="flex items-end gap-2">
            <button type="submit" className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800">
              Apply
            </button>
            <Link href="/library" className="rounded-lg px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100">
              Clear
            </Link>
          </div>
        </form>
      </Card>

      {files.length === 0 ? (
        <Card>
          <p className="text-sm text-slate-500">No files match these filters.</p>
        </Card>
      ) : view === "grid" ? (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          {files.map((f) => {
            const src = signed.get(thumbSource(f) ?? "");
            return (
              <li key={f.id}>
                <Link href={`/library/${f.id}`} className="group block overflow-hidden rounded-xl border border-slate-200 bg-white hover:border-slate-400">
                  <div className="relative aspect-square bg-slate-100">
                    {src ? (
                      <img src={src} alt={f.original_filename} loading="lazy" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full items-center justify-center text-xs uppercase text-slate-400">{f.file_type}</div>
                    )}
                    {f.file_type === "video" ? (
                      <span className="absolute bottom-2 left-2 rounded bg-black/70 px-1.5 py-0.5 text-xs text-white">Video</span>
                    ) : null}
                  </div>
                  <div className="p-2">
                    <p className="truncate text-sm font-medium text-slate-900" title={f.original_filename}>{f.original_filename}</p>
                    <p className="truncate text-xs text-slate-500">
                      {multiClient ? `${clientName.get(f.client_id) ?? ""} · ` : ""}{formatBytes(Number(f.size_bytes))}
                    </p>
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-slate-500">
                <tr>
                  <th className="py-2 pr-4 font-medium">File</th>
                  {multiClient ? <th className="py-2 pr-4 font-medium">Client</th> : null}
                  <th className="py-2 pr-4 font-medium">Folder</th>
                  <th className="py-2 pr-4 font-medium">Status</th>
                  <th className="py-2 pr-4 text-right font-medium">Size</th>
                  <th className="py-2 text-right font-medium">Uploaded</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {files.map((f) => (
                  <tr key={f.id}>
                    <td className="py-2 pr-4">
                      <Link href={`/library/${f.id}`} className="font-medium text-slate-900 hover:underline">{f.original_filename}</Link>
                      <span className="ml-2 text-xs uppercase text-slate-400">{f.file_type}</span>
                    </td>
                    {multiClient ? <td className="py-2 pr-4">{clientName.get(f.client_id) ?? "—"}</td> : null}
                    <td className="py-2 pr-4">{f.folder_id ? (folderPath.get(f.folder_id) ?? "—") : "—"}</td>
                    <td className="py-2 pr-4 capitalize">{f.publication_status.replace("_", " ")}</td>
                    <td className="py-2 pr-4 text-right tabular-nums">{formatBytes(Number(f.size_bytes))}</td>
                    <td className="py-2 text-right">{formatDate(f.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}

      {pages > 1 ? (
        <nav aria-label="Pages" className="flex items-center justify-between text-sm">
          {page > 1 ? <Link href={linkWith({ page: String(page - 1) })} className="font-medium text-slate-800 hover:underline">← Previous</Link> : <span />}
          <span className="text-slate-500">Page {page} of {pages}</span>
          {page < pages ? <Link href={linkWith({ page: String(page + 1) })} className="font-medium text-slate-800 hover:underline">Next →</Link> : <span />}
        </nav>
      ) : null}
    </div>
  );
}
