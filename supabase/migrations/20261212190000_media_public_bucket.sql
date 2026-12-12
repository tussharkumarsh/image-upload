-- =============================================================================
-- Media platform, Phase 4: public bucket for PUBLISHED files only.
--
-- Additive and isolated: adds ONE new storage bucket, "media-public".
-- It does not touch any existing table, bucket, policy, function or data.
-- No storage.objects policies are added: the bucket is public for reading
-- (public URLs), and only the server (secret key) writes or removes files,
-- after its own permission checks.
-- =============================================================================

begin;

do $$
begin
  if exists (select 1 from storage.buckets where id = 'media-public') then
    raise exception 'media-public bucket already exists; refusing to continue';
  end if;
end $$;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'media-public', 'media-public', true, 52428800,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm']
);

commit;
