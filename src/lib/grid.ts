import "server-only";
import type { GridFile } from "@/components/file-grid";
import type { FileItem } from "./blob";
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
