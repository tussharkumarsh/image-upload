import "server-only";
import type { Destination, GridFile } from "@/components/file-grid";
import { listLevel, type FileItem } from "./blob";
import { shortUrl } from "./shortlinks";
import { displayName, isVideo, parseFilePath } from "./paths";

export function toGridFiles(files: FileItem[]): GridFile[] {
  return files
    .filter((f) => parseFilePath(f.pathname))
    .map((f) => ({
      pathname: f.pathname,
      name: displayName(f.pathname),
      url: f.url,
      downloadUrl: f.downloadUrl,
      shortUrl: shortUrl(f.pathname),
      size: f.size,
      uploadedAt: f.uploadedAt,
      video: isVideo(f.pathname),
    }));
}

/** Every client and its folders, for the "Move to" picker. */
export async function loadDestinations(): Promise<Destination[]> {
  const { folders: clients } = await listLevel("");
  return Promise.all(clients.map(async (client) => ({ client, folders: (await listLevel(`${client}/`)).folders })));
}
