"use client";

import { useActionState } from "react";
import { FormMessage, SubmitButton, inputClass } from "@/components/ui";
import { initialActionState } from "@/lib/action-state";
import { resetPasswordAction } from "./actions";

export function ResetPasswordForm({ userId }: { userId: string }) {
  const [state, action] = useActionState(resetPasswordAction, initialActionState);
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" name="userId" value={userId} />
      <label className="sr-only" htmlFor={`pw-${userId}`}>
        New password
      </label>
      <input
        id={`pw-${userId}`}
        name="password"
        type="text"
        minLength={10}
        required
        placeholder="New password"
        autoComplete="new-password"
        className={`${inputClass} w-44 py-1`}
      />
      <SubmitButton variant="secondary" className="py-1">
        Set password
      </SubmitButton>
      <FormMessage state={state} />
    </form>
  );
}
