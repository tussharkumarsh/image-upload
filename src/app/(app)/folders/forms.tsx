"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton, inputClass, labelClass } from "@/components/ui";
import { initialActionState } from "@/lib/action-state";
import { createFolderAction, deleteFolderAction, renameFolderAction } from "./actions";

export function NewFolderForm({ clientId, folders }: { clientId: string; folders: { id: string; path: string }[] }) {
  const [state, action] = useActionState(createFolderAction, initialActionState);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="clientId" value={clientId} />
      <div>
        <label htmlFor="name" className={labelClass}>Folder name</label>
        <input id="name" name="name" required maxLength={120} className={inputClass} />
      </div>
      <div>
        <label htmlFor="parentId" className={labelClass}>Inside</label>
        <select id="parentId" name="parentId" defaultValue="" className={inputClass}>
          <option value="">Top level</option>
          {folders.map((f) => (
            <option key={f.id} value={f.id}>{f.path}</option>
          ))}
        </select>
      </div>
      <div className="flex items-center gap-3">
        <SubmitButton pendingLabel="Creating…">Create folder</SubmitButton>
        <FormMessage state={state} />
      </div>
    </form>
  );
}

export function FolderRow({ id, name, path, canEdit }: { id: string; name: string; path: string; canEdit: boolean }) {
  const [renameState, rename] = useActionState(renameFolderAction, initialActionState);
  const [deleteState, remove] = useActionState(deleteFolderAction, initialActionState);
  return (
    <li className="py-3">
      <p className="text-sm font-medium text-slate-900">{path}</p>
      {canEdit ? (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <form action={rename} className="flex items-center gap-2">
            <input type="hidden" name="folderId" value={id} />
            <label htmlFor={`rename-${id}`} className="sr-only">New name</label>
            <input id={`rename-${id}`} name="name" defaultValue={name} required maxLength={120} className={`${inputClass} w-48`} />
            <SubmitButton variant="secondary">Rename</SubmitButton>
          </form>
          <form action={remove}>
            <input type="hidden" name="folderId" value={id} />
            <SubmitButton variant="danger" pendingLabel="Deleting…">Delete</SubmitButton>
          </form>
          <FormMessage state={renameState.error || renameState.success ? renameState : deleteState} />
        </div>
      ) : null}
    </li>
  );
}
