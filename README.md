# Media Library

A simple client-wise image and video library built with Next.js and Vercel Blob. There is no database and no user accounts.

## How it works

- Files are stored in a Vercel Blob store as `client/folder/file-name-xxxxxx.ext`.
- **Clients** page: create a client, then open it to add folders.
- **Upload** page: choose the client and the folder (or create a new folder right there), then drag in images or videos. JPG, PNG, WebP, GIF, MP4 and WebM up to 50 MB each.
- Each file has Copy link, WhatsApp share, Download and Delete. Select several files to download them as one ZIP.
- Short links look like `https://<your-domain>/s/5nhkp9.jpg` (the 6-character code at the end of every file name). Images up to 10 MB are served from your own domain; bigger files redirect to Vercel Blob. Older `/m/client/folder/file` links keep working.

## Environment variables

| Name | Required | What it is |
| --- | --- | --- |
| `BLOB_READ_WRITE_TOKEN` | yes | Added automatically when a Blob store is connected to the Vercel project. |
| `APP_PASSWORD` | no | If set, the app asks for this password before anyone can browse, upload or delete. Short `/m/...` links still work without it. |
| `PUBLIC_SITE_URL` | no | Base URL for short links. Defaults to the Vercel production domain. |

Copy `.env.example` to `.env.local` for local development. Never commit real values.

> Without `APP_PASSWORD`, anyone who knows the app URL can upload and delete files.

## Development

```bash
npm install
npm run dev        # http://localhost:3000
npm run lint
npm run typecheck
npm run build
```

Deployed on Vercel (region `bom1`).
