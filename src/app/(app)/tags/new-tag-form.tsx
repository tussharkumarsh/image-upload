"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton, inputClass, labelClass } from "@/components/ui";
import { initialActionState } from "@/lib/action-state";
import { createTagAction } from "./actions";

export function NewTagForm({ clientId }: { clientId: string }) {
  const [state, action] = useActionState(createTagAction, initialActionState);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="clientId" value={clientId} />
      <div>
        <label htmlFor="name" className={labelClass}>Tag name</label>
        <input id="name" name="name" required maxLength={60} className={inputClass} />
      </div>
      <div>
        <label htmlFor="color" className={labelClass}>Colour</label>
        <input id="color" name="color" type="color" defaultValue="#64748b" className="h-9 w-16 rounded border border-slate-300" />
      </div>
      <div className="flex items-center gap-3">
        <SubmitButton pendingLabel="Creating…">Create tag</SubmitButton>
        <FormMessage state={state} />
      </div>
    </form>
  );
}
