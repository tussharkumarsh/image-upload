import Link from "next/link";
import { requireUser } from "@/lib/auth";

const ROLE_LABEL = {
  super_admin: "Super Admin",
  team_member: "Team Member",
  client: "Client",
} as const;

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();

  return (
    <div className="flex min-h-full flex-1 flex-col bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-7xl items-center justify-between px-4 py-3">
          <Link href="/dashboard" className="font-semibold text-slate-900">
            Media Library
          </Link>
          <div className="flex items-center gap-3 text-sm">
            <span className="hidden text-slate-600 sm:inline">
              {user.fullName ?? user.email} · {ROLE_LABEL[user.role]}
            </span>
            <form action="/auth/signout" method="post">
              <button type="submit" className="rounded-lg border border-slate-300 px-3 py-1.5 hover:bg-slate-100">
                Sign out
              </button>
            </form>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">{children}</main>
    </div>
  );
}
