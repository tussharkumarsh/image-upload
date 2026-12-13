import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, PageHeader } from "@/components/page-header";
import { FileGrid } from "@/components/file-grid";
import { listLevel } from "@/lib/blob";
import { loadDestinations, toGridFiles } from "@/lib/grid";
import { SEGMENT, titleOf } from "@/lib/paths";
import { DeleteFolderForm } from "../../../forms";

export const dynamic = "force-dynamic";

export default async function FolderPage({ params }: PageProps<"/c/[client]/[folder]">) {
  const { client, folder } = await params;
  if (!SEGMENT.test(client) || !SEGMENT.test(folder)) notFound();
  const [{ folders }, { files }] = await Promise.all([listLevel(`${client}/`), listLevel(`${client}/${folder}/`)]);
  if (!folders.includes(folder)) notFound();
  const destinations = await loadDestinations();

  return (
    <div className="space-y-6">
      <nav aria-label="Breadcrumb" className="text-sm text-slate-500">
        <Link href="/" className="hover:underline">Clients</Link> / <Link href={`/c/${client}`} className="hover:underline">{titleOf(client)}</Link> / <span className="text-slate-900">{titleOf(folder)}</span>
      </nav>
      <PageHeader title={titleOf(folder)} description={`${files.length} file${files.length === 1 ? "" : "s"}`}>
        <Link href={`/upload?client=${client}&folder=${folder}`} className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800">
          Upload here
        </Link>
      </PageHeader>
      <FileGrid files={toGridFiles(files)} zipName={`${client}-${folder}`} destinations={destinations} current={{ client, folder }} />
      {files.length === 0 ? (
        <Card title="Delete folder">
          <DeleteFolderForm client={client} folder={folder} label="Delete this empty folder" />
        </Card>
      ) : null}
    </div>
  );
}
