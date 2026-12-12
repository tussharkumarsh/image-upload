-- =============================================================================
-- Media platform: initial schema (NEW resources only)
--
-- SAFETY: this migration is purely additive. It creates only:
--   * schema  media_private            (helper functions, not exposed to the API)
--   * tables  public.media_*           (9 tables)
--   * view    public.media_client_storage_usage
--   * bucket  media-library            (private, 50 MB, images/videos only)
-- It never alters, drops, renames or writes to any existing table, column,
-- function, trigger, policy, bucket or auth setting. Every CREATE is guarded
-- so a name collision stops the migration instead of changing existing objects.
-- =============================================================================

begin;

-- Abort if anything with our names already exists (never touch it).
do $$
begin
  if exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relname like 'media\_%'
  ) or exists (select 1 from pg_namespace where nspname = 'media_private')
    or exists (select 1 from storage.buckets where id = 'media-library') then
    raise exception 'media_* objects already exist; refusing to continue';
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Private schema for helper functions (not in the Data API's exposed schemas)
-- -----------------------------------------------------------------------------
create schema media_private;
revoke all on schema media_private from public, anon;
grant usage on schema media_private to authenticated, service_role;

-- -----------------------------------------------------------------------------
-- Tables
-- -----------------------------------------------------------------------------
create table public.media_user_profiles (
  -- Same id as the Supabase Auth user. Deliberately NO foreign key to auth.users,
  -- so this migration adds nothing (not even an FK trigger or lock) to any existing table.
  id          uuid primary key,
  email       text not null,
  full_name   text,
  role        text not null default 'team_member'
              check (role in ('super_admin', 'team_member', 'client')),
  is_active   boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.media_clients (
  id                   uuid primary key default gen_random_uuid(),
  name                 text not null check (char_length(name) between 1 and 120),
  slug                 text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description          text,
  status               text not null default 'active' check (status in ('active', 'archived')),
  storage_quota_bytes  bigint check (storage_quota_bytes is null or storage_quota_bytes > 0),
  allow_client_upload  boolean not null default false,
  allow_client_delete  boolean not null default false,
  created_by           uuid references public.media_user_profiles (id) on delete set null,
  created_at           timestamptz not null default now(),
  updated_at           timestamptz not null default now(),
  deleted_at           timestamptz
);

create table public.media_client_members (
  id           uuid primary key default gen_random_uuid(),
  client_id    uuid not null references public.media_clients (id) on delete cascade,
  user_id      uuid not null references public.media_user_profiles (id) on delete cascade,
  member_type  text not null check (member_type in ('team', 'client')),
  can_upload   boolean not null default false,
  can_edit     boolean not null default false,
  can_delete   boolean not null default false,
  can_publish  boolean not null default false,
  created_at   timestamptz not null default now(),
  unique (client_id, user_id)
);

create table public.media_folders (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references public.media_clients (id) on delete cascade,
  parent_id   uuid,
  name        text not null check (char_length(name) between 1 and 120),
  created_by  uuid references public.media_user_profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  deleted_at  timestamptz,
  unique (id, client_id),
  -- a sub-folder must belong to the same client as its parent
  foreign key (parent_id, client_id) references public.media_folders (id, client_id) on delete cascade,
  check (parent_id is null or parent_id <> id)
);

create table public.media_files (
  id                 uuid primary key default gen_random_uuid(),
  client_id          uuid not null references public.media_clients (id) on delete restrict,
  folder_id          uuid,
  original_filename  text not null check (char_length(original_filename) between 1 and 255),
  stored_filename    text not null,
  file_type          text not null check (file_type in ('image', 'video', 'document')),
  mime_type          text not null check (mime_type in (
                       'image/jpeg', 'image/png', 'image/webp', 'image/gif',
                       'video/mp4', 'video/webm')),
  size_bytes         bigint not null check (size_bytes > 0 and size_bytes <= 52428800),
  width              integer check (width is null or width > 0),
  height             integer check (height is null or height > 0),
  duration_seconds   numeric(10, 2) check (duration_seconds is null or duration_seconds >= 0),
  checksum_sha256    text,
  storage_bucket     text not null default 'media-library' check (storage_bucket = 'media-library'),
  storage_path       text not null unique,
  thumbnail_path     text,
  public_path        text,
  public_url         text,
  description        text,
  publication_status text not null default 'draft'
                     check (publication_status in ('draft', 'pending_review', 'published', 'rejected', 'unpublished')),
  published_at       timestamptz,
  published_by       uuid references public.media_user_profiles (id) on delete set null,
  upload_status      text not null default 'pending' check (upload_status in ('pending', 'ready', 'failed')),
  uploaded_by        uuid references public.media_user_profiles (id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  deleted_at         timestamptz,
  deleted_by         uuid references public.media_user_profiles (id) on delete set null,
  unique (id, client_id),
  -- a file can only sit in a folder of its own client
  foreign key (folder_id, client_id) references public.media_folders (id, client_id) on delete set null (folder_id)
);

create table public.media_tags (
  id          uuid primary key default gen_random_uuid(),
  client_id   uuid not null references public.media_clients (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 60),
  color       text check (color is null or color ~ '^#[0-9a-fA-F]{6}$'),
  created_at  timestamptz not null default now(),
  unique (id, client_id)
);

create table public.media_file_tags (
  file_id    uuid not null,
  tag_id     uuid not null,
  client_id  uuid not null,
  primary key (file_id, tag_id),
  -- file and tag must belong to the same client
  foreign key (file_id, client_id) references public.media_files (id, client_id) on delete cascade,
  foreign key (tag_id, client_id) references public.media_tags (id, client_id) on delete cascade
);

create table public.media_publication_requests (
  id            uuid primary key default gen_random_uuid(),
  file_id       uuid not null,
  client_id     uuid not null,
  requested_by  uuid references public.media_user_profiles (id) on delete set null,
  decision      text not null default 'pending' check (decision in ('pending', 'approved', 'rejected')),
  decided_by    uuid references public.media_user_profiles (id) on delete set null,
  decided_at    timestamptz,
  note          text,
  created_at    timestamptz not null default now(),
  foreign key (file_id, client_id) references public.media_files (id, client_id) on delete cascade
);

create table public.media_audit_log (
  id           bigint generated always as identity primary key,
  actor_id     uuid,
  client_id    uuid,
  action       text not null,
  entity_type  text not null,
  entity_id    uuid,
  details      jsonb not null default '{}'::jsonb,
  created_at   timestamptz not null default now()
);

-- -----------------------------------------------------------------------------
-- Indexes (FK columns and common filters)
-- -----------------------------------------------------------------------------
create index media_client_members_user_idx   on public.media_client_members (user_id, client_id);
create unique index media_folders_name_uq    on public.media_folders
  (client_id, coalesce(parent_id, '00000000-0000-0000-0000-000000000000'::uuid), lower(name))
  where deleted_at is null;
create index media_folders_parent_idx        on public.media_folders (parent_id);
create index media_files_client_created_idx  on public.media_files (client_id, created_at desc) where deleted_at is null;
create index media_files_folder_idx          on public.media_files (folder_id, client_id);
create index media_files_uploaded_by_idx     on public.media_files (uploaded_by);
create index media_files_status_idx          on public.media_files (client_id, publication_status) where deleted_at is null;
create index media_files_name_idx            on public.media_files (client_id, lower(original_filename));
create unique index media_tags_name_uq       on public.media_tags (client_id, lower(name));
create index media_file_tags_tag_idx         on public.media_file_tags (tag_id, client_id);
create index media_file_tags_file_idx        on public.media_file_tags (file_id, client_id);
create index media_pub_req_file_idx          on public.media_publication_requests (file_id, client_id);
create index media_pub_req_client_idx        on public.media_publication_requests (client_id, decision);
create index media_audit_client_idx          on public.media_audit_log (client_id, created_at desc);
create index media_clients_created_by_idx    on public.media_clients (created_by);
create index media_folders_created_by_idx    on public.media_folders (created_by);
create index media_files_published_by_idx    on public.media_files (published_by);
create index media_files_deleted_by_idx      on public.media_files (deleted_by);
create index media_pub_req_requested_idx     on public.media_publication_requests (requested_by);
create index media_pub_req_decided_idx       on public.media_publication_requests (decided_by);

-- -----------------------------------------------------------------------------
-- Helper functions (security definer, empty search_path, private schema)
-- -----------------------------------------------------------------------------
create function media_private.is_super_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.media_user_profiles p
    where p.id = (select auth.uid()) and p.role = 'super_admin' and p.is_active
  );
$$;

create function media_private.can_access_client(p_client_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select media_private.is_super_admin() or exists (
    select 1
    from public.media_client_members m
    join public.media_user_profiles p on p.id = m.user_id
    join public.media_clients c on c.id = m.client_id
    where m.client_id = p_client_id
      and m.user_id = (select auth.uid())
      and p.is_active
      and c.deleted_at is null
  );
$$;

-- p_permission: 'upload' | 'edit' | 'delete' | 'publish'
create function media_private.has_client_permission(p_client_id uuid, p_permission text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select media_private.is_super_admin() or exists (
    select 1
    from public.media_client_members m
    join public.media_user_profiles p on p.id = m.user_id
    join public.media_clients c on c.id = m.client_id
    where m.client_id = p_client_id
      and m.user_id = (select auth.uid())
      and p.is_active
      and c.deleted_at is null
      and c.status = 'active'
      and case
        when m.member_type = 'team' then
          case p_permission
            when 'upload'  then m.can_upload
            when 'edit'    then m.can_edit
            when 'delete'  then m.can_delete
            when 'publish' then m.can_publish
            else false
          end
        when m.member_type = 'client' then
          case p_permission
            when 'upload' then c.allow_client_upload
            when 'delete' then c.allow_client_delete
            else false
          end
        else false
      end
  );
$$;

create function media_private.set_updated_at()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Browser sessions may edit descriptive metadata only. Structural and
-- publication columns change only through server actions (service role).
create function media_private.guard_file_update()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if new.client_id          is distinct from old.client_id
    or new.storage_path       is distinct from old.storage_path
    or new.storage_bucket     is distinct from old.storage_bucket
    or new.stored_filename    is distinct from old.stored_filename
    or new.mime_type          is distinct from old.mime_type
    or new.size_bytes         is distinct from old.size_bytes
    or new.file_type          is distinct from old.file_type
    or new.publication_status is distinct from old.publication_status
    or new.published_at       is distinct from old.published_at
    or new.published_by       is distinct from old.published_by
    or new.public_path        is distinct from old.public_path
    or new.public_url         is distinct from old.public_url
    or new.upload_status      is distinct from old.upload_status
    or new.uploaded_by        is distinct from old.uploaded_by
    or new.deleted_at         is distinct from old.deleted_at
    or new.deleted_by         is distinct from old.deleted_by
    or new.created_at         is distinct from old.created_at then
      raise exception 'This change must go through the server' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

revoke all on all functions in schema media_private from public, anon;
grant execute on all functions in schema media_private to authenticated, service_role;

create trigger media_user_profiles_updated_at before update on public.media_user_profiles
  for each row execute function media_private.set_updated_at();
create trigger media_clients_updated_at before update on public.media_clients
  for each row execute function media_private.set_updated_at();
create trigger media_folders_updated_at before update on public.media_folders
  for each row execute function media_private.set_updated_at();
create trigger media_files_updated_at before update on public.media_files
  for each row execute function media_private.set_updated_at();
create trigger media_files_guard before update on public.media_files
  for each row execute function media_private.guard_file_update();

-- -----------------------------------------------------------------------------
-- Storage usage view (respects the caller's RLS)
-- -----------------------------------------------------------------------------
create view public.media_client_storage_usage
with (security_invoker = true) as
select
  f.client_id,
  count(*) filter (where f.file_type = 'image')                as image_count,
  count(*) filter (where f.file_type = 'video')                as video_count,
  count(*) filter (where f.file_type = 'document')             as document_count,
  coalesce(sum(f.size_bytes), 0)::bigint                        as total_bytes,
  max(f.created_at)                                             as last_upload_at
from public.media_files f
where f.deleted_at is null and f.upload_status = 'ready'
group by f.client_id;

-- -----------------------------------------------------------------------------
-- Grants: nothing for anon; authenticated only what RLS then narrows
-- (project default privileges would otherwise grant everything to anon)
-- -----------------------------------------------------------------------------
revoke all on public.media_user_profiles, public.media_clients, public.media_client_members,
  public.media_folders, public.media_files, public.media_tags, public.media_file_tags,
  public.media_publication_requests, public.media_audit_log, public.media_client_storage_usage
  from anon, authenticated;

grant select                         on public.media_user_profiles        to authenticated;
grant update (full_name)             on public.media_user_profiles        to authenticated;
grant select, insert, update         on public.media_clients              to authenticated;
grant select, insert, update, delete on public.media_client_members       to authenticated;
grant select, insert, update, delete on public.media_folders              to authenticated;
grant select, update                 on public.media_files                to authenticated;
grant select, insert, update, delete on public.media_tags                 to authenticated;
grant select, insert, delete         on public.media_file_tags            to authenticated;
grant select, insert                 on public.media_publication_requests to authenticated;
grant select                         on public.media_audit_log            to authenticated;
grant select                         on public.media_client_storage_usage to authenticated;

-- -----------------------------------------------------------------------------
-- Row Level Security (only on the NEW tables)
-- -----------------------------------------------------------------------------
alter table public.media_user_profiles        enable row level security;
alter table public.media_clients              enable row level security;
alter table public.media_client_members       enable row level security;
alter table public.media_folders              enable row level security;
alter table public.media_files                enable row level security;
alter table public.media_tags                 enable row level security;
alter table public.media_file_tags            enable row level security;
alter table public.media_publication_requests enable row level security;
alter table public.media_audit_log            enable row level security;

-- Profiles
create policy media_profiles_select on public.media_user_profiles for select to authenticated
  using (id = (select auth.uid()) or (select media_private.is_super_admin()));
create policy media_profiles_update_self on public.media_user_profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- Clients
create policy media_clients_select on public.media_clients for select to authenticated
  using ((select media_private.can_access_client(id)));
create policy media_clients_insert on public.media_clients for insert to authenticated
  with check ((select media_private.is_super_admin()));
create policy media_clients_update on public.media_clients for update to authenticated
  using ((select media_private.is_super_admin())) with check ((select media_private.is_super_admin()));

-- Members
create policy media_members_select on public.media_client_members for select to authenticated
  using (user_id = (select auth.uid()) or (select media_private.is_super_admin()));
create policy media_members_insert on public.media_client_members for insert to authenticated
  with check ((select media_private.is_super_admin()));
create policy media_members_update on public.media_client_members for update to authenticated
  using ((select media_private.is_super_admin())) with check ((select media_private.is_super_admin()));
create policy media_members_delete on public.media_client_members for delete to authenticated
  using ((select media_private.is_super_admin()));

-- Folders
create policy media_folders_select on public.media_folders for select to authenticated
  using ((select media_private.can_access_client(client_id))
         and (deleted_at is null or (select media_private.is_super_admin())));
create policy media_folders_insert on public.media_folders for insert to authenticated
  with check ((select media_private.has_client_permission(client_id, 'edit')));
create policy media_folders_update on public.media_folders for update to authenticated
  using ((select media_private.has_client_permission(client_id, 'edit')))
  with check ((select media_private.has_client_permission(client_id, 'edit')));
create policy media_folders_delete on public.media_folders for delete to authenticated
  using ((select media_private.is_super_admin()));

-- Files (insert, soft delete and publishing happen only via server actions)
create policy media_files_select on public.media_files for select to authenticated
  using ((select media_private.can_access_client(client_id))
         and (deleted_at is null or (select media_private.is_super_admin())));
create policy media_files_update on public.media_files for update to authenticated
  using ((select media_private.has_client_permission(client_id, 'edit')))
  with check ((select media_private.has_client_permission(client_id, 'edit')));

-- Tags
create policy media_tags_select on public.media_tags for select to authenticated
  using ((select media_private.can_access_client(client_id)));
create policy media_tags_insert on public.media_tags for insert to authenticated
  with check ((select media_private.has_client_permission(client_id, 'edit')));
create policy media_tags_update on public.media_tags for update to authenticated
  using ((select media_private.has_client_permission(client_id, 'edit')))
  with check ((select media_private.has_client_permission(client_id, 'edit')));
create policy media_tags_delete on public.media_tags for delete to authenticated
  using ((select media_private.has_client_permission(client_id, 'edit')));

-- File tags
create policy media_file_tags_select on public.media_file_tags for select to authenticated
  using ((select media_private.can_access_client(client_id)));
create policy media_file_tags_insert on public.media_file_tags for insert to authenticated
  with check ((select media_private.has_client_permission(client_id, 'edit')));
create policy media_file_tags_delete on public.media_file_tags for delete to authenticated
  using ((select media_private.has_client_permission(client_id, 'edit')));

-- Publication requests (decisions are made by server actions)
create policy media_pub_req_select on public.media_publication_requests for select to authenticated
  using ((select media_private.can_access_client(client_id)));
create policy media_pub_req_insert on public.media_publication_requests for insert to authenticated
  with check ((select media_private.has_client_permission(client_id, 'edit'))
              and requested_by = (select auth.uid())
              and decision = 'pending' and decided_by is null and decided_at is null);

-- Audit log (written by server only)
create policy media_audit_select on public.media_audit_log for select to authenticated
  using ((select media_private.is_super_admin()));

-- -----------------------------------------------------------------------------
-- NEW private storage bucket. No storage.objects policies are added: the
-- browser only uses signed URLs issued by the server after permission checks.
-- -----------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'media-library', 'media-library', false, 52428800,
  array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'video/mp4', 'video/webm']
);

commit;
