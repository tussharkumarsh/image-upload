import Link from "next/link";
import { Card, PageHeader } from "@/components/page-header";
import { listLevel } from "@/lib/blob";
import { titleOf } from "@/lib/paths";
import { NewClientForm } from "./forms";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const { folders: clients } = await listLevel("");
  return (
    <div className="space-y-6">
      <PageHeader title="Clients" description="Each client has its own folders of images and videos." />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
        <Card>
          {clients.length ? (
            <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {clients.map((c) => (
                <li key={c}>
                  <Link href={`/c/${c}`} className="block rounded-xl border border-slate-200 bg-white p-4 hover:border-slate-400">
                    <p className="font-medium text-slate-900">{titleOf(c)}</p>
                    <p className="text-xs text-slate-500">{c}</p>
                  </Link>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-slate-500">No clients yet. Create the first one.</p>
          )}
        </Card>
        <Card title="New client">
          <NewClientForm />
        </Card>
      </div>
    </div>
  );
}
