import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, PageHeader } from "@/components/page-header";
import { FileGrid } from "@/components/file-grid";
import { listLevel } from "@/lib/blob";
import { loadDestinations, toGridFiles } from "@/lib/grid";
import { SEGMENT, titleOf } from "@/lib/paths";
import { DeleteFolderForm, NewFolderForm } from "../../forms";

export const dynamic = "force-dynamic";

export default async function ClientPage({ params }: PageProps<"/c/[client]">) {
  const { client } = await params;
  if (!SEGMENT.test(client)) notFound();
  const [{ folders: clients }, { folders, files }] = await Promise.all([listLevel(""), listLevel(`${client}/`)]);
  if (!clients.includes(client)) notFound();
  const destinations = files.length ? await loadDestinations() : [];

  return (
    <div className="space-y-6">
      <PageHeader title={titleOf(client)} description="Folders and files for this client.">
        <Link href={`/upload?client=${client}`} className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800">
          Upload here
        </Link>
      </PageHeader>
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <Card title="Folders">
          {folders.length ? (
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {folders.map((f) => (
                <li key={f}>
                  <Link href={`/c/${client}/${f}`} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-3 hover:border-slate-400">
                    <span aria-hidden>📁</span>
                    <span className="font-medium text-slate-900">{titleOf(f)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">No folders yet.</p>
          )}
        </Card>
        <div className="space-y-6">
          <Card title="New folder">
            <NewFolderForm client={client} />
          </Card>
          {folders.length === 0 && files.length === 0 ? (
            <Card title="Delete client">
              <DeleteFolderForm client={client} label="Delete this empty client" />
            </Card>
          ) : null}
        </div>
      </div>
      {files.length ? (
        <Card title="Files not in a folder">
          <FileGrid files={toGridFiles(files)} zipName={client} destinations={destinations} current={{ client, folder: null }} />
        </Card>
      ) : null}
    </div>
  );
}
