"use client";

import { upload } from "@vercel/blob/client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { Card } from "@/components/page-header";
import { inputClass, labelClass } from "@/components/ui";
import { ALLOWED_CONTENT_TYPES } from "@/lib/config";
import { formatBytes } from "@/lib/format";
import { buildFilePath, titleOf, validateUpload } from "@/lib/paths";
import { ensureFolderAction, refreshListingAction } from "../actions";

export type ClientOption = { slug: string; folders: string[] };

type Item = { id: string; file: File; progress: number; status: "waiting" | "uploading" | "done" | "error"; error?: string };

const NEW_FOLDER = "__new__";
const MULTIPART_ABOVE = 6 * 1024 * 1024;

export function Uploader({ clients, initialClient, initialFolder }: { clients: ClientOption[]; initialClient: string; initialFolder: string }) {
  const router = useRouter();
  const [client, setClient] = useState(initialClient);
  const [folder, setFolder] = useState(initialFolder);
  const [extraFolders, setExtraFolders] = useState<Record<string, string[]>>({});
  const [newFolderName, setNewFolderName] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ error?: string; success?: string }>({});
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const folders = useMemo(() => {
    const base = clients.find((c) => c.slug === client)?.folders ?? [];
    return [...new Set([...base, ...(extraFolders[client] ?? [])])].sort();
  }, [clients, client, extraFolders]);

  if (clients.length === 0) {
    return (
      <Card title="No clients yet">
        <p className="text-sm text-slate-600">
          Create a client first on the <Link href="/" className="underline">Clients</Link> page.
        </p>
      </Card>
    );
  }

  function addFiles(list: FileList | null) {
    if (!list) return;
    const next: Item[] = Array.from(list).map((file) => {
      const error = validateUpload(file.name, file.type, file.size) ?? undefined;
      return { id: `${file.name}-${file.size}-${Math.random()}`, file, progress: 0, status: error ? "error" : "waiting", error };
    });
    setItems((prev) => [...prev, ...next]);
    setMessage({});
  }

  function patch(id: string, change: Partial<Item>) {
    setItems((prev) => prev.map((it) => (it.id === id ? { ...it, ...change } : it)));
  }

  async function resolveFolder(): Promise<string | null | false> {
    if (folder !== NEW_FOLDER) return folder || null;
    const res = await ensureFolderAction(client, newFolderName);
    if (!res.ok) {
      setMessage({ error: res.error });
      return false;
    }
    setExtraFolders((prev) => ({ ...prev, [client]: [...(prev[client] ?? []), res.folder] }));
    setFolder(res.folder);
    setNewFolderName("");
    return res.folder;
  }

  async function uploadOne(item: Item, target: string | null) {
    patch(item.id, { status: "uploading", progress: 0, error: undefined });
    for (let attempt = 0; attempt < 3; attempt++) {
      const pathname = buildFilePath(client, target, item.file.name);
      try {
        await upload(pathname, item.file, {
          access: "public",
          handleUploadUrl: "/api/upload",
          contentType: item.file.type,
          multipart: item.file.size > MULTIPART_ABOVE,
          onUploadProgress: ({ percentage }) => patch(item.id, { progress: Math.round(percentage) }),
        });
        patch(item.id, { status: "done", progress: 100 });
        return pathname;
      } catch (e) {
        const text = e instanceof Error ? e.message : "Upload failed.";
        // A name clash is very unlikely (random suffix), but retry with a new one if it happens.
        if (/already exists/i.test(text) && attempt < 2) continue;
        patch(item.id, { status: "error", error: text });
        return null;
      }
    }
    return null;
  }

  async function start() {
    setMessage({});
    if (!client) return setMessage({ error: "Choose a client." });
    if (!folder) return setMessage({ error: "Choose a folder (or create a new one)." });
    const queue = items.filter((it) => it.status === "waiting" || (it.status === "error" && !validateUpload(it.file.name, it.file.type, it.file.size)));
    if (queue.length === 0) return setMessage({ error: "Add at least one valid file." });
    setBusy(true);
    try {
      const target = await resolveFolder();
      if (target === false) return;
      const done: string[] = [];
      // Three at a time keeps big batches moving without flooding the connection.
      for (let i = 0; i < queue.length; i += 3) {
        const results = await Promise.all(queue.slice(i, i + 3).map((it) => uploadOne(it, target)));
        for (const r of results) if (r) done.push(r);
      }
      const ok = done.length;
      await refreshListingAction(done);
      router.refresh();
      const where = target ? `${titleOf(client)} / ${titleOf(target)}` : titleOf(client);
      setMessage(ok === queue.length ? { success: `Uploaded ${ok} file(s) to ${where}.` } : { error: `${ok} of ${queue.length} uploaded. See the errors below.` });
    } finally {
      setBusy(false);
    }
  }

  const doneTarget = folder && folder !== NEW_FOLDER ? `/c/${client}/${folder}` : client ? `/c/${client}` : "/";

  return (
    <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
      <Card title="1. Where to save">
        <div className="space-y-4">
          <div className="space-y-1">
            <label htmlFor="client" className={labelClass}>Client</label>
            <select id="client" className={inputClass} value={client} disabled={busy} onChange={(e) => { setClient(e.target.value); setFolder(""); }}>
              <option value="">Choose a client…</option>
              {clients.map((c) => (
                <option key={c.slug} value={c.slug}>{titleOf(c.slug)}</option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label htmlFor="folder" className={labelClass}>Folder</label>
            <select id="folder" className={inputClass} value={folder} disabled={busy || !client} onChange={(e) => setFolder(e.target.value)}>
              <option value="">Choose a folder…</option>
              {folders.map((f) => (
                <option key={f} value={f}>{titleOf(f)}</option>
              ))}
              <option value={NEW_FOLDER}>+ New folder…</option>
            </select>
          </div>
          {folder === NEW_FOLDER ? (
            <div className="space-y-1">
              <label htmlFor="newFolder" className={labelClass}>New folder name</label>
              <input id="newFolder" className={inputClass} value={newFolderName} disabled={busy} onChange={(e) => setNewFolderName(e.target.value)} placeholder="e.g. Diwali 2026" />
            </div>
          ) : null}
        </div>
      </Card>

      <Card title="2. Files">
        <div className="space-y-4">
          <div
            onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => { e.preventDefault(); setDragging(false); if (!busy) addFiles(e.dataTransfer.files); }}
            className={`flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-8 text-center ${dragging ? "border-slate-900 bg-slate-50" : "border-slate-300"}`}
          >
            <p className="text-sm text-slate-600">Drag images or videos here, or</p>
            <button type="button" disabled={busy} onClick={() => inputRef.current?.click()} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium hover:bg-slate-100 disabled:opacity-60">
              Choose files
            </button>
            <input ref={inputRef} type="file" multiple hidden accept={ALLOWED_CONTENT_TYPES.join(",")} onChange={(e) => { addFiles(e.target.files); e.target.value = ""; }} />
            <p className="text-xs text-slate-500">JPG, PNG, WebP, GIF, MP4, WebM · up to 50 MB each</p>
          </div>

          {items.length ? (
            <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200">
              {items.map((it) => (
                <li key={it.id} className="flex items-center gap-3 p-3 text-sm">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-slate-900">{it.file.name}</p>
                    <p className="text-xs text-slate-500">{formatBytes(it.file.size)}</p>
                    {it.status === "uploading" ? (
                      <div className="mt-1 h-1.5 rounded bg-slate-100"><div className="h-1.5 rounded bg-slate-900" style={{ width: `${it.progress}%` }} /></div>
                    ) : null}
                    {it.error ? <p className="text-xs text-red-600">{it.error}</p> : null}
                  </div>
                  <span className="shrink-0 text-xs text-slate-500">
                    {it.status === "done" ? "✓ Done" : it.status === "uploading" ? `${it.progress}%` : it.status === "error" ? "Failed" : "Ready"}
                  </span>
                  {!busy && it.status !== "uploading" ? (
                    <button type="button" aria-label={`Remove ${it.file.name}`} onClick={() => setItems((p) => p.filter((x) => x.id !== it.id))} className="shrink-0 text-slate-400 hover:text-slate-700">✕</button>
                  ) : null}
                </li>
              ))}
            </ul>
          ) : null}

          {message.error ? <p role="alert" className="text-sm text-red-600">{message.error}</p> : null}
          {message.success ? (
            <p role="status" className="text-sm text-emerald-700">
              {message.success} <Link href={doneTarget} className="underline">Open folder</Link>
            </p>
          ) : null}

          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={start} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-60">
              {busy ? "Uploading…" : "Upload"}
            </button>
            {items.some((it) => it.status === "done") && !busy ? (
              <button type="button" onClick={() => setItems((p) => p.filter((it) => it.status !== "done"))} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm hover:bg-slate-100">
                Clear finished
              </button>
            ) : null}
          </div>
        </div>
      </Card>
    </div>
  );
}
