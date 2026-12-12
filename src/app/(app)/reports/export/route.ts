import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth";
import { loadClientReport } from "@/lib/media/report";

export const dynamic = "force-dynamic";

function csvCell(value: string | number | null) {
  const s = value === null ? "" : String(value);
  // Quote everything and neutralise spreadsheet formulas.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.role === "client") return NextResponse.json({ error: "Not allowed" }, { status: 403 });

  const rows = await loadClientReport();
  const header = ["Client", "Status", "Images", "Videos", "Storage (MB)", "Quota (MB)", "Published", "Last upload"];
  const lines = [
    header.map(csvCell).join(","),
    ...rows.map((r) =>
      [
        r.name,
        r.status,
        r.images,
        r.videos,
        (r.bytes / (1024 * 1024)).toFixed(2),
        r.quotaBytes === null ? "" : (r.quotaBytes / (1024 * 1024)).toFixed(0),
        r.published,
        r.lastUpload ? r.lastUpload.slice(0, 10) : "",
      ]
        .map(csvCell)
        .join(","),
    ),
  ];
  const date = new Date().toISOString().slice(0, 10);
  return new NextResponse(`﻿${lines.join("\r\n")}\r\n`, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="media-report-${date}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
