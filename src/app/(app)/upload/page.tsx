import type { Metadata } from "next";
import Link from "next/link";
import { Card, PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/auth";
import { formatBytes } from "@/lib/format";
import { MAX_UPLOAD_BYTES } from "@/lib/config";
import { getUploadableClients } from "@/lib/media/access";
import { loadFolders } from "@/lib/media/folders";
import { Uploader } from "./uploader";

export const metadata: Metadata = { title: "Upload · Media Library" };

export default async function UploadPage() {
  const user = await requireUser();
  const clients = await getUploadableClients(user);
  const allowed = new Set(clients.map((c) => c.id));
  const folders = (await loadFolders()).filter((f) => allowed.has(f.client_id));

  return (
    <div className="space-y-6">
      <PageHeader
        title="Upload"
        description={`Images (JPG, PNG, WebP, GIF) and videos (MP4, WebM), up to ${formatBytes(MAX_UPLOAD_BYTES)} each.`}
      >
        <Link href="/library" className="text-sm font-medium text-slate-700 hover:underline">
          Go to library
        </Link>
      </PageHeader>
      <Card>
        {clients.length > 0 ? (
          <Uploader
            clients={clients}
            folders={folders.map((f) => ({ id: f.id, client_id: f.client_id, name: f.name, path: f.path }))}
          />
        ) : (
          <p className="text-sm text-slate-500">You don&apos;t have upload access to any client yet. Ask a Super Admin.</p>
        )}
      </Card>
    </div>
  );
}
