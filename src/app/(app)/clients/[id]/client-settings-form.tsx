"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton, inputClass, labelClass } from "@/components/ui";
import { initialActionState } from "@/lib/action-state";
import { updateClientAction } from "../actions";

type Props = {
  client: {
    id: string;
    name: string;
    description: string | null;
    status: string;
    storage_quota_bytes: number | null;
    allow_client_upload: boolean;
    allow_client_delete: boolean;
  };
};

export function ClientSettingsForm({ client }: Props) {
  const [state, action] = useActionState(updateClientAction, initialActionState);
  const quotaMb = client.storage_quota_bytes ? Math.round(client.storage_quota_bytes / (1024 * 1024)) : "";

  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={client.id} />
      <div className="space-y-1">
        <label htmlFor="name" className={labelClass}>
          Name
        </label>
        <input id="name" name="name" required maxLength={120} defaultValue={client.name} className={inputClass} />
      </div>
      <div className="space-y-1">
        <label htmlFor="description" className={labelClass}>
          Description
        </label>
        <input id="description" name="description" maxLength={1000} defaultValue={client.description ?? ""} className={inputClass} />
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <label htmlFor="status" className={labelClass}>
            Status
          </label>
          <select id="status" name="status" defaultValue={client.status} className={inputClass}>
            <option value="active">Active</option>
            <option value="archived">Archived (read-only)</option>
          </select>
        </div>
        <div className="space-y-1">
          <label htmlFor="quotaMb" className={labelClass}>
            Storage quota (MB, optional)
          </label>
          <input id="quotaMb" name="quotaMb" type="number" min={1} step={1} defaultValue={quotaMb} className={inputClass} />
        </div>
      </div>
      <fieldset className="space-y-2 rounded-lg border border-slate-200 p-3">
        <legend className="px-1 text-sm font-medium text-slate-700">Client login permissions</legend>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="allowClientUpload" defaultChecked={client.allow_client_upload} />
          Client can upload (uploads start as Draft)
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" name="allowClientDelete" defaultChecked={client.allow_client_delete} />
          Client can delete their own uploads
        </label>
      </fieldset>
      <FormMessage state={state} />
      <SubmitButton>Save client</SubmitButton>
    </form>
  );
}
