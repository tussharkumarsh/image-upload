"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton, inputClass, labelClass } from "@/components/ui";
import { initialActionState } from "@/lib/action-state";
import { createClientAction, createFolderAction, deleteFolderAction, unlockAction } from "./actions";

export function NewClientForm() {
  const [state, action] = useActionState(createClientAction, initialActionState);
  return (
    <form action={action} className="space-y-3">
      <div>
        <label htmlFor="client-name" className={labelClass}>Client name</label>
        <input id="client-name" name="name" required maxLength={60} placeholder="e.g. Ziii Decor" className={inputClass} />
      </div>
      <div className="flex items-center gap-3">
        <SubmitButton pendingLabel="Creating…">Create client</SubmitButton>
        <FormMessage state={state} />
      </div>
    </form>
  );
}

export function NewFolderForm({ client }: { client: string }) {
  const [state, action] = useActionState(createFolderAction, initialActionState);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="client" value={client} />
      <div>
        <label htmlFor="folder-name" className={labelClass}>Folder name</label>
        <input id="folder-name" name="name" required maxLength={60} placeholder="e.g. Diwali 2026" className={inputClass} />
      </div>
      <div className="flex items-center gap-3">
        <SubmitButton pendingLabel="Creating…">Create folder</SubmitButton>
        <FormMessage state={state} />
      </div>
    </form>
  );
}

export function DeleteFolderForm({ client, folder, label }: { client: string; folder?: string; label: string }) {
  const [state, action] = useActionState(deleteFolderAction, initialActionState);
  return (
    <form action={action} className="flex flex-wrap items-center gap-3">
      <input type="hidden" name="client" value={client} />
      <input type="hidden" name="folder" value={folder ?? ""} />
      <SubmitButton variant="danger" pendingLabel="Deleting…">{label}</SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}

export function UnlockForm() {
  const [state, action] = useActionState(unlockAction, initialActionState);
  return (
    <form action={action} className="space-y-3">
      <div>
        <label htmlFor="password" className={labelClass}>Password</label>
        <input id="password" name="password" type="password" required autoComplete="current-password" autoCapitalize="none" autoCorrect="off" spellCheck={false} className={inputClass} />
      </div>
      <div className="flex items-center gap-3">
        <SubmitButton pendingLabel="Checking…">Unlock</SubmitButton>
        <FormMessage state={state} />
      </div>
    </form>
  );
}
