"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton, inputClass, labelClass } from "@/components/ui";
import { initialActionState } from "@/lib/action-state";
import { createClientAction } from "./actions";

export function NewClientForm() {
  const [state, action] = useActionState(createClientAction, initialActionState);
  return (
    <form action={action} className="space-y-3">
      <div className="space-y-1">
        <label htmlFor="name" className={labelClass}>
          Client name
        </label>
        <input id="name" name="name" required maxLength={120} className={inputClass} placeholder="e.g. Client A" />
      </div>
      <div className="space-y-1">
        <label htmlFor="description" className={labelClass}>
          Description (optional)
        </label>
        <input id="description" name="description" maxLength={1000} className={inputClass} placeholder="Website and social media" />
      </div>
      <FormMessage state={state} />
      <SubmitButton pendingLabel="Creating…">Create client</SubmitButton>
    </form>
  );
}
