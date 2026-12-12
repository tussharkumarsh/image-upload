"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton, inputClass, labelClass } from "@/components/ui";
import { initialActionState } from "@/lib/action-state";
import { createUserAction } from "./actions";

export function CreateUserForm() {
  const [state, action] = useActionState(createUserAction, initialActionState);
  return (
    <form action={action} className="space-y-3">
      <div className="space-y-1">
        <label htmlFor="fullName" className={labelClass}>
          Full name
        </label>
        <input id="fullName" name="fullName" required maxLength={120} className={inputClass} />
      </div>
      <div className="space-y-1">
        <label htmlFor="email" className={labelClass}>
          Email
        </label>
        <input id="email" name="email" type="email" required className={inputClass} autoComplete="off" />
      </div>
      <div className="space-y-1">
        <label htmlFor="role" className={labelClass}>
          Role
        </label>
        <select id="role" name="role" defaultValue="team_member" className={inputClass}>
          <option value="team_member">Team Member</option>
          <option value="client">Client login</option>
          <option value="super_admin">Super Admin</option>
        </select>
      </div>
      <div className="space-y-1">
        <label htmlFor="password" className={labelClass}>
          First password (min 10 characters)
        </label>
        <input id="password" name="password" type="text" required minLength={10} className={inputClass} autoComplete="new-password" />
      </div>
      <FormMessage state={state} />
      <SubmitButton pendingLabel="Creating…">Create account</SubmitButton>
    </form>
  );
}
