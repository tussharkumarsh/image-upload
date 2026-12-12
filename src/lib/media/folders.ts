import "server-only";
import { createClient } from "@/lib/supabase/server";

export type FolderOption = { id: string; client_id: string; parent_id: string | null; name: string; path: string };

/** All folders the user can see (RLS), each with a "Parent / Child" path label, sorted by client then path. */
export async function loadFolders(clientId?: string): Promise<FolderOption[]> {
  const supabase = await createClient();
  let query = supabase.from("media_folders").select("id, client_id, parent_id, name").is("deleted_at", null);
  if (clientId) query = query.eq("client_id", clientId);
  const { data } = await query;
  const rows = (data ?? []) as Omit<FolderOption, "path">[];
  const byId = new Map(rows.map((r) => [r.id, r]));

  const pathOf = (row: Omit<FolderOption, "path">): string => {
    const parts: string[] = [];
    let current: Omit<FolderOption, "path"> | undefined = row;
    const seen = new Set<string>();
    while (current && !seen.has(current.id) && parts.length < 20) {
      seen.add(current.id);
      parts.unshift(current.name);
      current = current.parent_id ? byId.get(current.parent_id) : undefined;
    }
    return parts.join(" / ");
  };

  return rows
    .map((r) => ({ ...r, path: pathOf(r) }))
    .sort((a, b) => a.client_id.localeCompare(b.client_id) || a.path.localeCompare(b.path));
}
