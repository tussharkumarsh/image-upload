import { PageHeader } from "@/components/page-header";
import { listLevel } from "@/lib/blob";
import { SEGMENT } from "@/lib/paths";
import { Uploader, type ClientOption } from "./uploader";

export const dynamic = "force-dynamic";

export default async function UploadPage({ searchParams }: PageProps<"/upload">) {
  const sp = await searchParams;
  const pick = (v: string | string[] | undefined) => (typeof v === "string" && SEGMENT.test(v) ? v : "");
  const { folders: clientSlugs } = await listLevel("");
  const clients: ClientOption[] = await Promise.all(
    clientSlugs.map(async (slug) => ({ slug, folders: (await listLevel(`${slug}/`)).folders })),
  );
  const client = clientSlugs.includes(pick(sp.client)) ? pick(sp.client) : "";
  const folder = client && clients.find((c) => c.slug === client)?.folders.includes(pick(sp.folder)) ? pick(sp.folder) : "";

  return (
    <div className="space-y-6">
      <PageHeader title="Upload" description="Choose the client and folder, then add images or videos (up to 50 MB each)." />
      <Uploader clients={clients} initialClient={client} initialFolder={folder} />
    </div>
  );
}
