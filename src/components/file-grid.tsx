"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { downloadZip } from "client-zip";
import { deleteFileAction } from "@/app/actions";
import { BULK_MAX_BYTES, BULK_MAX_FILES } from "@/lib/config";
import { formatBytes, formatDate } from "@/lib/format";

export type GridFile = {
  pathname: string;
  name: string;
  url: string;
  downloadUrl: string;
  shortUrl: string;
  size: number;
  uploadedAt: string;
  video: boolean;
};

const button = "rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100";

function FileCard({ file, selected, onToggle }: { file: GridFile; selected: boolean; onToggle: () => void }) {
  const router = useRouter();
  const [copied, setCopied] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(file.shortUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("Couldn't copy. Long-press the link instead.");
    }
  };
  const remove = () =>
    startTransition(async () => {
      const res = await deleteFileAction(file.pathname);
      if (!res.ok) setError(res.error ?? "Delete failed.");
      else router.refresh();
    });

  return (
    <li className={`overflow-hidden rounded-xl border bg-white ${selected ? "border-slate-900 ring-2 ring-slate-900/20" : "border-slate-200"}`}>
      <div className="relative aspect-square bg-slate-100">
        <label className="absolute left-2 top-2 z-[1] rounded bg-white/90 p-1">
          <span className="sr-only">Select {file.name}</span>
          <input type="checkbox" checked={selected} onChange={onToggle} className="h-4 w-4" />
        </label>
        <a href={file.shortUrl} target="_blank" rel="noopener noreferrer" className="block h-full w-full">
          {file.video ? (
            <video src={`${file.url}#t=0.5`} preload="metadata" disablePictureInPicture muted playsInline className="h-full w-full object-cover" />
          ) : (
            <Image
              src={file.url}
              alt={file.name}
              fill
              quality={70}
              sizes="(min-width: 1280px) 20vw, (min-width: 1024px) 25vw, (min-width: 640px) 33vw, 50vw"
              className="object-cover"
            />
          )}
        </a>
        {file.video ? <span className="absolute bottom-2 left-2 rounded bg-black/70 px-1.5 py-0.5 text-xs text-white">Video</span> : null}
      </div>
      <div className="space-y-2 p-2">
        <div>
          <p className="truncate text-sm font-medium text-slate-900" title={file.name}>{file.name}</p>
          <p className="text-xs text-slate-500">{formatBytes(file.size)} · {formatDate(file.uploadedAt)}</p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button type="button" onClick={copy} className={button} aria-live="polite">{copied ? "Copied" : "Copy link"}</button>
          <a href={`https://wa.me/?text=${encodeURIComponent(file.shortUrl)}`} target="_blank" rel="noopener noreferrer" className={button}>WhatsApp</a>
          <a href={file.downloadUrl} className={button}>Download</a>
          {confirming ? (
            <>
              <button type="button" onClick={remove} disabled={pending} className="rounded-lg bg-red-700 px-2.5 py-1.5 text-xs font-medium text-white disabled:opacity-60">
                {pending ? "Deleting…" : "Yes, delete"}
              </button>
              <button type="button" onClick={() => setConfirming(false)} className={button}>Cancel</button>
            </>
          ) : (
            <button type="button" onClick={() => setConfirming(true)} className="rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50">Delete</button>
          )}
        </div>
        {error ? <p role="alert" className="text-xs text-red-600">{error}</p> : null}
      </div>
    </li>
  );
}

export function FileGrid({ files, zipName }: { files: GridFile[]; zipName: string }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const chosen = files.filter((f) => selected.has(f.pathname));
  const bytes = chosen.reduce((s, f) => s + f.size, 0);
  const tooMany = chosen.length > BULK_MAX_FILES || bytes > BULK_MAX_BYTES;
  const allSelected = files.length > 0 && files.every((f) => selected.has(f.pathname));

  const toggle = (p: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(p)) next.delete(p);
      else next.add(p);
      return next;
    });

  async function downloadSelected() {
    setBusy(true);
    try {
      let done = 0;
      async function* inputs() {
        for (const f of chosen) {
          const res = await fetch(f.url);
          if (!res.ok || !res.body) throw new Error(`Could not fetch ${f.name}`);
          done++;
          setMessage(`Adding ${done} of ${chosen.length}…`);
          yield { name: f.pathname.split("/").pop() ?? f.name, input: res.body, size: f.size, lastModified: new Date(f.uploadedAt) };
        }
      }
      const blob = await downloadZip(inputs()).blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${zipName}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setMessage(`Downloaded ${chosen.length} file${chosen.length === 1 ? "" : "s"}.`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Download failed.");
    } finally {
      setBusy(false);
    }
  }

  if (files.length === 0) return <p className="text-sm text-slate-500">No files here yet.</p>;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white p-3 text-sm">
        <label className="flex items-center gap-2">
          <input type="checkbox" checked={allSelected} onChange={() => setSelected(allSelected ? new Set() : new Set(files.map((f) => f.pathname)))} className="h-4 w-4" />
          Select all
        </label>
        <span className="text-slate-500">{chosen.length} selected · {formatBytes(bytes)}</span>
        <button type="button" onClick={downloadSelected} disabled={busy || chosen.length === 0 || tooMany} className="rounded-lg bg-slate-900 px-3 py-1.5 font-medium text-white disabled:opacity-50">
          Download ZIP
        </button>
        {tooMany ? <span className="text-red-600">Limit is {BULK_MAX_FILES} files and {formatBytes(BULK_MAX_BYTES)}.</span> : null}
        {message ? <span role="status" className="text-slate-700">{message}</span> : null}
      </div>
      <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
        {files.map((f) => (
          <FileCard key={f.pathname} file={f} selected={selected.has(f.pathname)} onToggle={() => toggle(f.pathname)} />
        ))}
      </ul>
    </div>
  );
}
