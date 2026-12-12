import type { Metadata } from "next";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in · Media Library" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const { error } = await searchParams;
  return (
    <main className="flex min-h-full flex-1 items-center justify-center bg-slate-50 px-4">
      <div className="w-full max-w-sm rounded-2xl border border-slate-200 bg-white p-8 shadow-sm">
        <h1 className="text-xl font-semibold text-slate-900">Media Library</h1>
        <p className="mt-1 mb-6 text-sm text-slate-500">Sign in with the account your administrator created.</p>
        {error === "no_access" ? (
          <p role="alert" className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
            This account doesn&apos;t have access to the media library. Ask your administrator.
          </p>
        ) : null}
        <LoginForm />
      </div>
    </main>
  );
}
