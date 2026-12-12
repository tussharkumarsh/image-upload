export type ActionState = { error?: string; success?: string };

export const initialActionState: ActionState = {};

/** First Zod issue message, for showing next to a form. */
export function firstIssue(error: { issues: { message: string }[] }): string {
  return error.issues[0]?.message ?? "Invalid input";
}
