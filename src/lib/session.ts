import "server-only";
import { cookies } from "next/headers";
import { UNLOCK_COOKIE, isUnlocked } from "./guard";

/** For server actions and route handlers: is this request allowed to change things? */
export async function canWrite() {
  const store = await cookies();
  return isUnlocked(store.get(UNLOCK_COOKIE)?.value);
}
