# Media Library

Client-wise image and video management platform. Next.js (App Router, TypeScript, Tailwind) with Supabase Auth, Postgres and Storage, deployed on Vercel.

## Safety rules

This app shares a Supabase project with another live application. It must only ever touch its own resources:

- Tables, views and functions prefixed `media_` (helper functions live in the `media_private` schema).
- The `media-library` storage bucket (and, once approved, `media-public`).
- Migrations in `supabase/migrations/` are additive only: no `alter`, `drop`, `truncate` or data changes on anything that isn't `media_*`.

## Local setup

1. `npm install`
2. Copy `.env.example` to `.env.local` and fill in the values from Supabase Dashboard > Project Settings > API Keys.
3. `npm run dev` and open http://localhost:3000

`SUPABASE_SECRET_KEY` is server-only. Never prefix it with `NEXT_PUBLIC_`, never import `src/lib/supabase/admin.ts` from a Client Component, and never commit `.env*` files.

## First Super Admin

Accounts are created by a Super Admin inside the app. To create the very first one:

1. Supabase Dashboard > Authentication > Users > Add user (email + password, auto-confirm).
2. In the SQL editor, insert the profile for that user:

```sql
insert into public.media_user_profiles (id, email, full_name, role)
select id, email, 'Your Name', 'super_admin' from auth.users where email = 'you@example.com';
```

## Limits

- Max file size: 50 MB (Supabase Free plan limit). Set in `src/lib/config.ts` and on the bucket.
- Formats: JPG, JPEG, PNG, WEBP, GIF, MP4, WEBM.

## Scripts

- `npm run dev`: start the dev server
- `npm run lint`: ESLint
- `npm run typecheck`: TypeScript
- `npm run build`: production build
