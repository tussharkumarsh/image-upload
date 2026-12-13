import { redirect } from "next/navigation";
import { Card } from "@/components/page-header";
import { passwordEnabled } from "@/lib/guard";
import { UnlockForm } from "../forms";

export default function UnlockPage() {
  if (!passwordEnabled()) redirect("/");
  return (
    <div className="mx-auto max-w-sm pt-10">
      <Card title="Enter the password">
        <UnlockForm />
      </Card>
    </div>
  );
}
