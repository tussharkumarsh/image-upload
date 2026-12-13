import type { Metadata } from "next";
import Link from "next/link";
import { lockAction } from "./actions";
import { passwordEnabled } from "@/lib/guard";
import "./globals.css";

export const metadata: Metadata = {
  title: "Media Library",
  description: "Client-wise image and video library",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col bg-slate-50">
        <header className="border-b border-slate-200 bg-white">
          <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-4 py-3">
            <Link href="/" className="font-semibold text-slate-900">Media Library</Link>
            <nav aria-label="Main" className="flex items-center gap-1 text-sm">
              <Link href="/" className="rounded-lg px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-100">Clients</Link>
              <Link href="/upload" className="rounded-lg bg-slate-900 px-3 py-1.5 font-medium text-white hover:bg-slate-800">Upload</Link>
              {passwordEnabled() ? (
                <form action={lockAction}>
                  <button type="submit" className="rounded-lg px-3 py-1.5 font-medium text-slate-500 hover:bg-slate-100">Lock</button>
                </form>
              ) : null}
            </nav>
          </div>
        </header>
        <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">{children}</main>
      </body>
    </html>
  );
}
