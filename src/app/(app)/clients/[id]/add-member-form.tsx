"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton, inputClass } from "@/components/ui";
import { initialActionState } from "@/lib/action-state";
import { addMemberAction } from "../actions";

type Candidate = { id: string; label: string };

export function AddMemberForm({ clientId, candidates }: { clientId: string; candidates: Candidate[] }) {
  const [state, action] = useActionState(addMemberAction, initialActionState);
  if (candidates.length === 0) {
    return <p className="text-sm text-slate-500">Everyone who can be added is already a member. Create more users on the Users page.</p>;
  }
  return (
    <form action={action} className="flex flex-wrap items-start gap-2">
      <input type="hidden" name="clientId" value={clientId} />
      <label htmlFor="userId" className="sr-only">
        Person
      </label>
      <select id="userId" name="userId" required defaultValue="" className={`${inputClass} sm:w-72`}>
        <option value="" disabled>
          Choose a team member or client login…
        </option>
        {candidates.map((c) => (
          <option key={c.id} value={c.id}>
            {c.label}
          </option>
        ))}
      </select>
      <SubmitButton pendingLabel="Adding…">Add member</SubmitButton>
      <div className="w-full">
        <FormMessage state={state} />
      </div>
    </form>
  );
}
