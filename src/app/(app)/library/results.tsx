/* eslint-disable @next/next/no-img-element -- signed, short-lived Supabase URLs; no image optimizer on the Free plan */
"use client";

import Link from "next/link";
import { useState } from "react";
import { downloadZip } from "client-zip";
import { BULK_MAX_BYTES, BULK_MAX_FILES } from "@/lib/config";
import { formatBytes } from "@/lib/format";
import { getBulkDownloadLinks } from "./bulk-actions";

export type ResultItem = {
  id: string;
  name: string;
  fileType: string;
  size: number;
  thumbUrl: string | null;
  clientName: string;
  folderPath: string;
  status: string;
  uploaded: string;
};

export function LibraryResults({
  items,
  view,
  multiClient,
  selectable,
}: {
  items: ResultItem[];
  view: "grid" | "list";
  multiClient: boolean;
  selectable: boolean;
}) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const selectedItems = items.filter((i) => selected.has(i.id));
  const selectedBytes = selectedItems.reduce((s, i) => s + i.size, 0);
  const tooMany = selectedItems.length > BULK_MAX_FILES || selectedBytes > BULK_MAX_BYTES;

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const allSelected = items.length > 0 && items.every((i) => selected.has(i.id));
  const toggleAll = () => setSelected(allSelected ? new Set() : new Set(items.map((i) => i.id)));

  async function download() {
    setBusy(true);
    setMessage("Preparing ZIP…");
    try {
      const res = await getBulkDownloadLinks([...selected]);
      if (!res.ok) {
        setMessage(res.error);
        return;
      }
      let done = 0;
      async function* inputs() {
        for (const f of res.ok ? res.files : []) {
          const response = await fetch(f.url);
          if (!response.ok || !response.body) throw new Error(`Could not fetch ${f.name}`);
          done++;
          setMessage(`Adding file ${done} of ${res.ok ? res.files.length : 0}…`);
          yield { name: f.name, input: response.body, size: f.size, lastModified: new Date() };
        }
      }
      const blob = await downloadZip(inputs()).blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `media-${new Date().toISOString().slice(0, 10)}.zip`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setMessage(`Downloaded ${res.files.length} file${res.files.length === 1 ? "" : "s"}.`);
    } catch (err) {
      setMessage(err instanceof Error ? err.message : "Download failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  const checkbox = (i: ResultItem) =>
    selectable ? (
      <input
        type="checkbox"
        aria-label={`Select ${i.name}`}
        checked={selected.has(i.id)}
        onChange={() => toggle(i.id)}
        className="h-4 w-4"
      />
    ) : null;

  return (
    <div className="space-y-4">
      {selectable ? (
        <div className="sticky top-0 z-10 flex flex-wrap items-center gap-3 rounded-xl border border-slate-200 bg-white/95 p-3 text-sm backdrop-blur">
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={allSelected} onChange={toggleAll} className="h-4 w-4" />
            Select all on this page
          </label>
          <span className="text-slate-500">
            {selectedItems.length} selected · {formatBytes(selectedBytes)}
          </span>
          <button
            type="button"
            onClick={download}
            disabled={busy || selectedItems.length === 0 || tooMany}
            className="rounded-lg bg-slate-900 px-3 py-2 font-medium text-white hover:bg-slate-800 disabled:opacity-50"
          >
            Download ZIP
          </button>
          {tooMany ? (
            <span className="text-red-600">Limit is {BULK_MAX_FILES} files and {formatBytes(BULK_MAX_BYTES)}.</span>
          ) : null}
          {message ? <span role="status" className="text-slate-700">{message}</span> : null}
        </div>
      ) : null}

      {view === "grid" ? (
        <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
          {items.map((i) => (
            <li key={i.id} className="relative">
              {selectable ? (
                <div className="absolute left-2 top-2 z-[1] rounded bg-white/90 p-1">{checkbox(i)}</div>
              ) : null}
              <Link
                href={`/library/${i.id}`}
                className={`block overflow-hidden rounded-xl border bg-white hover:border-slate-400 ${selected.has(i.id) ? "border-slate-900 ring-2 ring-slate-900/20" : "border-slate-200"}`}
              >
                <div className="relative aspect-square bg-slate-100">
                  {i.thumbUrl ? (
                    <img src={i.thumbUrl} alt={i.name} loading="lazy" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full items-center justify-center text-xs uppercase text-slate-400">{i.fileType}</div>
                  )}
                  {i.fileType === "video" ? (
                    <span className="absolute bottom-2 left-2 rounded bg-black/70 px-1.5 py-0.5 text-xs text-white">Video</span>
                  ) : null}
                </div>
                <div className="p-2">
                  <p className="truncate text-sm font-medium text-slate-900" title={i.name}>{i.name}</p>
                  <p className="truncate text-xs text-slate-500">
                    {multiClient ? `${i.clientName} · ` : ""}{formatBytes(i.size)}
                  </p>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-5">
          <table className="w-full text-left text-sm">
            <thead className="text-slate-500">
              <tr>
                {selectable ? <th className="w-8 py-2" /> : null}
                <th className="py-2 pr-4 font-medium">File</th>
                {multiClient ? <th className="py-2 pr-4 font-medium">Client</th> : null}
                <th className="py-2 pr-4 font-medium">Folder</th>
                <th className="py-2 pr-4 font-medium">Status</th>
                <th className="py-2 pr-4 text-right font-medium">Size</th>
                <th className="py-2 text-right font-medium">Uploaded</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.map((i) => (
                <tr key={i.id}>
                  {selectable ? <td className="py-2">{checkbox(i)}</td> : null}
                  <td className="py-2 pr-4">
                    <Link href={`/library/${i.id}`} className="font-medium text-slate-900 hover:underline">{i.name}</Link>
                    <span className="ml-2 text-xs uppercase text-slate-400">{i.fileType}</span>
                  </td>
                  {multiClient ? <td className="py-2 pr-4">{i.clientName}</td> : null}
                  <td className="py-2 pr-4">{i.folderPath || "—"}</td>
                  <td className="py-2 pr-4 capitalize">{i.status.replace("_", " ")}</td>
                  <td className="py-2 pr-4 text-right tabular-nums">{formatBytes(i.size)}</td>
                  <td className="py-2 text-right">{i.uploaded}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
