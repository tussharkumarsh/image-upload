"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton, inputClass, labelClass } from "@/components/ui";
import { initialActionState } from "@/lib/action-state";
import { setFileTagsAction, updateFileDetailsAction } from "../actions";

export function FileDetailsForm({
  fileId,
  description,
  folderId,
  folders,
}: {
  fileId: string;
  description: string;
  folderId: string;
  folders: { id: string; path: string }[];
}) {
  const [state, action] = useActionState(updateFileDetailsAction, initialActionState);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="fileId" value={fileId} />
      <div>
        <label htmlFor="description" className={labelClass}>Description</label>
        <textarea id="description" name="description" defaultValue={description} rows={3} maxLength={2000} className={inputClass} />
      </div>
      <div>
        <label htmlFor="folderId" className={labelClass}>Folder</label>
        <select id="folderId" name="folderId" defaultValue={folderId} className={inputClass}>
          <option value="">No folder</option>
          {folders.map((f) => (
            <option key={f.id} value={f.id}>{f.path}</option>
          ))}
        </select>
      </div>
      <div className="flex items-center gap-3">
        <SubmitButton>Save</SubmitButton>
        <FormMessage state={state} />
      </div>
    </form>
  );
}

export function FileTagsForm({
  fileId,
  tags,
  selected,
}: {
  fileId: string;
  tags: { id: string; name: string }[];
  selected: string[];
}) {
  const [state, action] = useActionState(setFileTagsAction, initialActionState);
  const chosen = new Set(selected);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="fileId" value={fileId} />
      {tags.length > 0 ? (
        <fieldset className="flex flex-wrap gap-2">
          <legend className="sr-only">Tags</legend>
          {tags.map((t) => (
            <label key={t.id} className="flex items-center gap-1.5 rounded-full border border-slate-200 px-2.5 py-1 text-sm">
              <input type="checkbox" name="tagIds" value={t.id} defaultChecked={chosen.has(t.id)} />
              {t.name}
            </label>
          ))}
        </fieldset>
      ) : (
        <p className="text-sm text-slate-500">This client has no tags yet.</p>
      )}
      <div>
        <label htmlFor="newTag" className={labelClass}>Add a new tag</label>
        <input id="newTag" name="newTag" maxLength={60} placeholder="e.g. Diwali 2026" className={inputClass} />
      </div>
      <div className="flex items-center gap-3">
        <SubmitButton>Save tags</SubmitButton>
        <FormMessage state={state} />
      </div>
    </form>
  );
}
