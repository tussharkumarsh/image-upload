"use client";

import { useCallback, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import * as tus from "tus-js-client";
import { inputClass, labelClass } from "@/components/ui";
import { MAX_UPLOAD_BYTES, MEDIA_BUCKET } from "@/lib/config";
import { publicEnv } from "@/lib/env";
import { formatBytes } from "@/lib/format";
import { probeMedia } from "@/lib/media/thumbnail";
import { sniffMime, validateFileMeta } from "@/lib/media/validation";
import { abandonUpload, completeUpload, createUploadSlot } from "./actions";

type Folder = { id: string; client_id: string; name: string; path: string };
type ClientOption = { id: string; name: string };

type Status = "queued" | "checking" | "uploading" | "finishing" | "done" | "error" | "duplicate" | "skipped";

type Item = {
  key: string;
  file: File;
  status: Status;
  progress: number;
  error?: string;
  slot?: { fileId: string; path: string; token: string; thumbPath: string; thumbToken: string };
};

const ACCEPT = "image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm,.jpg,.jpeg,.png,.webp,.gif,.mp4,.webm";

function storageEndpoint() {
  // Direct storage host is recommended for large uploads.
  const url = new URL(publicEnv().NEXT_PUBLIC_SUPABASE_URL);
  const host = url.hostname.endsWith(".supabase.co") ? url.hostname.replace(".supabase.co", ".storage.supabase.co") : url.hostname;
  return `${url.protocol}//${host}${url.port ? `:${url.port}` : ""}/storage/v1/upload/resumable/sign`;
}

function tusUpload(file: Blob, objectName: string, token: string, contentType: string, onProgress: (p: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const upload = new tus.Upload(file, {
      endpoint: storageEndpoint(),
      retryDelays: [0, 2000, 5000, 10000, 20000],
      chunkSize: 6 * 1024 * 1024, // Supabase requires exactly 6 MB chunks
      uploadDataDuringCreation: true,
      removeFingerprintOnSuccess: true,
      headers: { apikey: publicEnv().NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY, "x-signature": token },
      metadata: { bucketName: MEDIA_BUCKET, objectName, contentType, cacheControl: "3600" },
      onProgress: (sent, total) => onProgress(total ? Math.round((sent / total) * 100) : 0),
      onError: (err) => reject(err),
      onSuccess: () => resolve(),
    });
    // Resume an interrupted upload of the same file if the browser remembers one.
    upload.findPreviousUploads().then((previous) => {
      if (previous.length > 0) upload.resumeFromPreviousUpload(previous[0]);
      upload.start();
    }, reject);
  });
}

async function readHead(file: File) {
  return new Uint8Array(await file.slice(0, 32).arrayBuffer());
}

export function Uploader({ clients, folders }: { clients: ClientOption[]; folders: Folder[] }) {
  const router = useRouter();
  const [clientId, setClientId] = useState(clients[0]?.id ?? "");
  const [folderId, setFolderId] = useState("");
  const [description, setDescription] = useState("");
  const [items, setItems] = useState<Item[]>([]);
  const [dragging, setDragging] = useState(false);
  const running = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  const update = useCallback((key: string, patch: Partial<Item>) => {
    setItems((prev) => prev.map((it) => (it.key === key ? { ...it, ...patch } : it)));
  }, []);

  const clientFolders = folders.filter((f) => f.client_id === clientId);

  async function uploadOne(item: Item, allowDuplicate = false) {
    const { file, key } = item;
    update(key, { status: "checking", error: undefined, progress: 0 });

    const metaError = validateFileMeta(file.name, file.type, file.size);
    if (metaError) return update(key, { status: "error", error: metaError });
    if (sniffMime(await readHead(file)) !== file.type) {
      return update(key, { status: "error", error: "The file content doesn't match its type." });
    }

    let slot = item.slot;
    if (!slot) {
      const res = await createUploadSlot({
        clientId,
        folderId: folderId || null,
        filename: file.name,
        mimeType: file.type,
        size: file.size,
        description: description || undefined,
        allowDuplicate,
      });
      if (!res.ok) return update(key, { status: res.duplicate ? "duplicate" : "error", error: res.error });
      slot = { fileId: res.fileId, path: res.path, token: res.token, thumbPath: res.thumbPath, thumbToken: res.thumbToken };
      update(key, { slot });
    }

    try {
      update(key, { status: "uploading" });
      const probe = await probeMedia(file);
      await tusUpload(file, slot.path, slot.token, file.type, (p) => update(key, { progress: p }));

      let hasThumbnail = false;
      if (probe.thumbnail) {
        try {
          await tusUpload(probe.thumbnail, slot.thumbPath, slot.thumbToken, "image/jpeg", () => {});
          hasThumbnail = true;
        } catch {
          // A missing thumbnail is not fatal.
        }
      }

      update(key, { status: "finishing", progress: 100 });
      const done = await completeUpload({
        fileId: slot.fileId,
        width: probe.width,
        height: probe.height,
        durationSeconds: probe.durationSeconds,
        hasThumbnail,
      });
      if (!done.ok) return update(key, { status: "error", error: done.error, slot: undefined });
      update(key, { status: "done" });
    } catch {
      // Keep the slot so Retry resumes the same upload.
      update(key, { status: "error", error: "Upload interrupted. Check your connection and retry." });
    }
  }

  async function runQueue(list: Item[]) {
    if (running.current) return;
    running.current = true;
    for (const it of list) {
      if (it.status === "queued") await uploadOne(it);
    }
    running.current = false;
    router.refresh();
  }

  function addFiles(files: FileList | File[]) {
    if (!clientId) return;
    const added: Item[] = Array.from(files).map((file) => ({
      key: `${file.name}-${file.size}-${file.lastModified}-${Math.random().toString(36).slice(2)}`,
      file,
      status: "queued",
      progress: 0,
    }));
    setItems((prev) => [...prev, ...added]);
    void runQueue(added);
  }

  async function retry(item: Item, allowDuplicate = false) {
    await uploadOne(item, allowDuplicate);
    router.refresh();
  }

  async function skip(item: Item) {
    if (item.slot) await abandonUpload(item.slot.fileId);
    update(item.key, { status: "skipped", slot: undefined });
  }

  if (clients.length === 0) {
    return <p className="text-sm text-slate-600">You don&apos;t have upload permission for any client. Ask a Super Admin.</p>;
  }

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <label htmlFor="client" className={labelClass}>
            Client
          </label>
          <select
            id="client"
            value={clientId}
            onChange={(e) => {
              setClientId(e.target.value);
              setFolderId("");
            }}
            className={inputClass}
          >
            {clients.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="folder" className={labelClass}>
            Folder
          </label>
          <select id="folder" value={folderId} onChange={(e) => setFolderId(e.target.value)} className={inputClass}>
            <option value="">No folder</option>
            {clientFolders.map((f) => (
              <option key={f.id} value={f.id}>
                {f.path}
              </option>
            ))}
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="description" className={labelClass}>
            Description (optional)
          </label>
          <input
            id="description"
            value={description}
            maxLength={2000}
            onChange={(e) => setDescription(e.target.value)}
            className={inputClass}
          />
        </div>
      </div>

      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (e.dataTransfer.files.length) addFiles(e.dataTransfer.files);
        }}
        className={`flex flex-col items-center justify-center gap-2 rounded-xl border-2 border-dashed p-8 text-center ${
          dragging ? "border-slate-900 bg-slate-100" : "border-slate-300 bg-white"
        }`}
      >
        <p className="text-sm text-slate-700">Drag photos and videos here, or</p>
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white hover:bg-slate-800"
        >
          Choose files
        </button>
        <p className="text-xs text-slate-500">JPG, PNG, WEBP, GIF, MP4, WEBM · up to {formatBytes(MAX_UPLOAD_BYTES)} each</p>
        <input
          ref={inputRef}
          type="file"
          multiple
          accept={ACCEPT}
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) addFiles(e.target.files);
            e.target.value = "";
          }}
        />
      </div>

      {items.length > 0 ? (
        <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
          {items.map((it) => (
            <li key={it.key} className="space-y-2 p-3">
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="truncate font-medium text-slate-900">{it.file.name}</span>
                <span className="shrink-0 text-xs text-slate-500">{formatBytes(it.file.size)}</span>
              </div>
              {it.status === "uploading" || it.status === "finishing" ? (
                <div className="h-2 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={it.progress} aria-valuemin={0} aria-valuemax={100}>
                  <div className="h-full bg-slate-900 transition-all" style={{ width: `${it.progress}%` }} />
                </div>
              ) : null}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {it.status === "queued" && <span className="text-slate-500">Waiting…</span>}
                {it.status === "checking" && <span className="text-slate-500">Checking…</span>}
                {it.status === "uploading" && <span className="text-slate-600">Uploading {it.progress}%</span>}
                {it.status === "finishing" && <span className="text-slate-600">Verifying…</span>}
                {it.status === "done" && <span className="text-emerald-700">Uploaded</span>}
                {it.status === "skipped" && <span className="text-slate-500">Skipped</span>}
                {it.status === "error" && (
                  <>
                    <span className="text-red-600">{it.error}</span>
                    <button type="button" onClick={() => retry(it)} className="rounded border border-slate-300 px-2 py-0.5 hover:bg-slate-100">
                      Retry
                    </button>
                    <button type="button" onClick={() => skip(it)} className="rounded px-2 py-0.5 text-slate-600 hover:underline">
                      Remove
                    </button>
                  </>
                )}
                {it.status === "duplicate" && (
                  <>
                    <span className="text-amber-700">{it.error}</span>
                    <button type="button" onClick={() => retry(it, true)} className="rounded border border-slate-300 px-2 py-0.5 hover:bg-slate-100">
                      Keep both
                    </button>
                    <button type="button" onClick={() => skip(it)} className="rounded px-2 py-0.5 text-slate-600 hover:underline">
                      Skip
                    </button>
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
