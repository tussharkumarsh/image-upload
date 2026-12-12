"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton, inputClass, labelClass } from "@/components/ui";
import { initialActionState } from "@/lib/action-state";
import { changePasswordAction, updateProfileAction } from "./actions";

export function ProfileForm({ fullName }: { fullName: string }) {
  const [state, action] = useActionState(updateProfileAction, initialActionState);
  return (
    <form action={action} className="space-y-3">
      <div className="space-y-1">
        <label htmlFor="fullName" className={labelClass}>
          Name
        </label>
        <input id="fullName" name="fullName" required maxLength={120} defaultValue={fullName} className={inputClass} />
      </div>
      <FormMessage state={state} />
      <SubmitButton>Save</SubmitButton>
    </form>
  );
}

export function PasswordForm() {
  const [state, action] = useActionState(changePasswordAction, initialActionState);
  return (
    <form action={action} className="space-y-3">
      {[
        { id: "current", label: "Current password", auto: "current-password" },
        { id: "next", label: "New password (min 10 characters)", auto: "new-password" },
        { id: "confirm", label: "Repeat new password", auto: "new-password" },
      ].map((f) => (
        <div key={f.id} className="space-y-1">
          <label htmlFor={f.id} className={labelClass}>
            {f.label}
          </label>
          <input id={f.id} name={f.id} type="password" required autoComplete={f.auto} className={inputClass} />
        </div>
      ))}
      <FormMessage state={state} />
      <SubmitButton pendingLabel="Changing…">Change password</SubmitButton>
    </form>
  );
}
