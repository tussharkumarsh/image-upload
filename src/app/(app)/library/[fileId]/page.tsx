/* eslint-disable @next/next/no-img-element -- signed, short-lived Supabase URLs; no image optimizer on the Free plan */
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/auth";
import { formatBytes, formatDate } from "@/lib/format";
import { getClientAccess } from "@/lib/media/access";
import { loadFolders } from "@/lib/media/folders";
import { signDownload, signPaths } from "@/lib/media/signed-urls";
import { createClient } from "@/lib/supabase/server";
import { deleteFileAction, purgeFileAction, restoreFileAction } from "../actions";
import { FileDetailsForm, FileTagsForm } from "./forms";
import { PublishPanel } from "./publish-panel";

export const metadata: Metadata = { title: "File · Media Library" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 py-1.5 text-sm">
      <dt className="text-slate-500">{label}</dt>
      <dd className="text-right text-slate-900">{children}</dd>
    </div>
  );
}

export default async function FileDetailsPage({ params }: PageProps<"/library/[fileId]">) {
  const user = await requireUser();
  const { fileId } = await params;
  if (!UUID.test(fileId)) notFound();

  const supabase = await createClient();
  const { data: file } = await supabase
    .from("media_files")
    .select(
      "id, client_id, folder_id, original_filename, file_type, mime_type, size_bytes, width, height, duration_seconds, storage_path, thumbnail_path, description, publication_status, public_url, upload_status, uploaded_by, created_at, updated_at, deleted_at",
    )
    .eq("id", fileId)
    .maybeSingle();
  if (!file || file.upload_status !== "ready") notFound();

  const access = await getClientAccess(user, file.client_id);
  if (!access.canView) notFound();

  const [folders, { data: tags }, { data: fileTags }, signed, downloadUrl] = await Promise.all([
    loadFolders(file.client_id),
    supabase.from("media_tags").select("id, name").eq("client_id", file.client_id).order("name"),
    supabase.from("media_file_tags").select("tag_id").eq("file_id", file.id),
    signPaths([file.storage_path, file.thumbnail_path].filter((p): p is string => Boolean(p))),
    signDownload(file.storage_path, file.original_filename),
  ]);
  const mediaUrl = signed.get(file.storage_path);
  const posterUrl = file.thumbnail_path ? signed.get(file.thumbnail_path) : undefined;
  const selectedTags = (fileTags ?? []).map((t) => t.tag_id as string);
  const tagNames = (tags ?? []).filter((t) => selectedTags.includes(t.id)).map((t) => t.name as string);
  const folderPath = folders.find((f) => f.id === file.folder_id)?.path;
  const isAdmin = user.role === "super_admin";

  return (
    <div className="space-y-6">
      <PageHeader title={file.original_filename} description={access.client?.name}>
        <Link href="/library" className="text-sm font-medium text-slate-700 hover:underline">← Back to library</Link>
      </PageHeader>

      {file.deleted_at ? (
        <div role="status" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          This file is in the bin (deleted {formatDate(file.deleted_at)}).
        </div>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-[1fr_360px]">
        <Card>
          <div className="flex min-h-64 items-center justify-center overflow-hidden rounded-lg bg-slate-900">
            {mediaUrl && file.file_type === "image" ? (
              <img src={mediaUrl} alt={file.description ?? file.original_filename} className="max-h-[70vh] w-auto object-contain" />
            ) : mediaUrl && file.file_type === "video" ? (
              <video src={mediaUrl} poster={posterUrl} controls preload="metadata" className="max-h-[70vh] w-full">
                <track kind="captions" />
              </video>
            ) : (
              <p className="p-8 text-sm text-slate-300">Preview not available.</p>
            )}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {downloadUrl ? (
              <a href={downloadUrl} className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800">
                Download original
              </a>
            ) : null}
          </div>
          <p className="mt-2 text-xs text-slate-500">Preview and download links are private and expire after one hour.</p>
        </Card>

        <div className="space-y-6">
          <Card title="Details">
            <dl className="divide-y divide-slate-100">
              <Row label="Type">{file.mime_type}</Row>
              <Row label="Size">{formatBytes(Number(file.size_bytes))}</Row>
              {file.width && file.height ? <Row label="Dimensions">{file.width} × {file.height}</Row> : null}
              {file.duration_seconds ? <Row label="Duration">{Number(file.duration_seconds).toFixed(1)} s</Row> : null}
              <Row label="Folder">{folderPath ?? "—"}</Row>
              <Row label="Status"><span className="capitalize">{file.publication_status.replace("_", " ")}</span></Row>
              <Row label="Uploaded">{formatDate(file.created_at)}</Row>
              <Row label="Tags">{tagNames.length ? tagNames.join(", ") : "—"}</Row>
            </dl>
            {!access.canEdit && file.description ? <p className="mt-3 text-sm text-slate-700">{file.description}</p> : null}
          </Card>

          {!file.deleted_at ? (
            <Card title="Publish and share">
              <PublishPanel
                fileId={file.id}
                title={file.original_filename}
                status={file.publication_status}
                publicUrl={file.public_url}
                canPublish={access.canPublish}
                canEdit={access.canEdit}
              />
            </Card>
          ) : null}

          {access.canEdit && !file.deleted_at ? (
            <>
              <Card title="Edit">
                <FileDetailsForm
                  fileId={file.id}
                  description={file.description ?? ""}
                  folderId={file.folder_id ?? ""}
                  folders={folders.map((f) => ({ id: f.id, path: f.path }))}
                />
              </Card>
              <Card title="Tags">
                <FileTagsForm fileId={file.id} tags={(tags ?? []).map((t) => ({ id: t.id as string, name: t.name as string }))} selected={selectedTags} />
              </Card>
            </>
          ) : null}

          {access.canDelete && !file.deleted_at ? (
            <Card title="Delete">
              <details>
                <summary className="cursor-pointer text-sm font-medium text-red-700">Move this file to the bin</summary>
                <p className="mt-2 text-sm text-slate-600">
                  The file disappears from the library. {isAdmin ? "You can restore it from the bin." : "A Super Admin can restore it."}
                </p>
                <form action={deleteFileAction} className="mt-3">
                  <input type="hidden" name="fileId" value={file.id} />
                  <button type="submit" className="rounded-lg border border-red-300 bg-white px-3 py-2 text-sm font-medium text-red-700 hover:bg-red-50">
                    Yes, delete
                  </button>
                </form>
              </details>
            </Card>
          ) : null}

          {isAdmin && file.deleted_at ? (
            <Card title="Bin">
              <div className="flex flex-wrap gap-2">
                <form action={restoreFileAction}>
                  <input type="hidden" name="fileId" value={file.id} />
                  <button type="submit" className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 hover:bg-slate-100">
                    Restore
                  </button>
                </form>
              </div>
              <details className="mt-4">
                <summary className="cursor-pointer text-sm font-medium text-red-700">Delete permanently</summary>
                <p className="mt-2 text-sm text-slate-600">This removes the file from storage. It can&apos;t be undone.</p>
                <form action={purgeFileAction} className="mt-3">
                  <input type="hidden" name="fileId" value={file.id} />
                  <button type="submit" className="rounded-lg bg-red-700 px-3 py-2 text-sm font-medium text-white hover:bg-red-800">
                    Delete permanently
                  </button>
                </form>
              </details>
            </Card>
          ) : null}
        </div>
      </div>
    </div>
  );
}
