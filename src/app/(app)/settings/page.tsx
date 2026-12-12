import type { Metadata } from "next";
import { Card, PageHeader } from "@/components/page-header";
import { requireUser } from "@/lib/auth";
import { PasswordForm, ProfileForm } from "./forms";

export const metadata: Metadata = { title: "Settings · Media Library" };

export default async function SettingsPage() {
  const user = await requireUser();
  return (
    <div className="space-y-6">
      <PageHeader title="Profile and settings" description={user.email} />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card title="Profile">
          <ProfileForm fullName={user.fullName ?? ""} />
        </Card>
        <Card title="Change password">
          <PasswordForm />
        </Card>
      </div>
    </div>
  );
}
