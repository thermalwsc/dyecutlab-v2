-- =========================================================
-- 20261125000000_production_updates.sql
-- DYE CUT LAB — production milestones and quality-check photos, posted by the factory
-- =========================================================
--
-- Apply by pasting this file into the Supabase SQL editor (or `supabase db push`).
-- Requires: 20260928120000_accounts_and_roles.sql (is_dcl_team(), my_factory_id(), factories),
--           20260929000000_lock_project_tables.sql (projects, owner_id, factory_id, status, project_number).
--
-- Week 9. Once the customer approves the proof, the order is being made. The factory posts a short update
-- as each step is done (materials, printing, finishing, assembly, packing) and a quality-check update with
-- a photo before the order ships. The customer and the team follow it on the project page.
--
-- What it adds
--   • public.production_updates: one row per update. The factory, who posted it and when are filled in
--     by the database, so none of them can be forged. A quality-check update must have a photo.
--
-- Who can do what
--   • the factory assigned to the project: posts updates while the project is in Production or Quality
--     check, and reads its own.
--   • the DYE CUT LAB team: reads every update, and can post one for any project that has a factory.
--   • the customer who owns the project: reads its updates.
--   • everyone else, and anyone signed out: nothing.
--   • nobody can edit or delete an update. The history stays as it was posted.
--
-- What does NOT change: no existing table, policy or function is touched.
--
-- Files: a photo is stored in the private `project-files` bucket under the project's own number (for
-- example DCL-00110/production/1700000000000-qc.jpg). This table only records where it is.

create table if not exists public.production_updates (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null references public.projects (id) on delete cascade,
  factory_id   uuid not null references public.factories (id),
  step         text not null check (step in ('materials', 'printing', 'finishing', 'assembly', 'packing', 'qc')),
  note         text check (note is null or char_length(note) <= 1000),
  photo_path   text check (photo_path is null or (btrim(photo_path) <> '' and char_length(photo_path) <= 300)),
  photo_name   text check (photo_name is null or (btrim(photo_name) <> '' and char_length(photo_name) <= 200)),
  photo_type   text check (photo_type is null or photo_type in ('image/png', 'image/jpeg', 'image/webp')),
  photo_size   integer check (photo_size is null or (photo_size > 0 and photo_size <= 26214400)),
  created_by   uuid references auth.users (id) on delete set null,
  created_at   timestamptz not null default now(),
  -- a photo is all or nothing, and a quality-check update always has one
  constraint production_updates_photo_complete check (
    (photo_path is null and photo_name is null and photo_type is null and photo_size is null)
    or (photo_path is not null and photo_name is not null and photo_type is not null and photo_size is not null)
  ),
  constraint production_updates_qc_has_photo check (step <> 'qc' or photo_path is not null)
);

create index if not exists production_updates_project_idx on public.production_updates (project_id, created_at desc);
create index if not exists production_updates_factory_idx on public.production_updates (factory_id, created_at desc);

comment on table public.production_updates is
  'A production milestone or quality-check photo the factory posted for a project. Never edited or deleted. Customer, team and the project''s factory can read it.';

-- The database fills in everything the poster must not choose, and checks where the project is.
create or replace function public.production_updates_prepare()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  proj public.projects;
begin
  select * into proj from public.projects where id = new.project_id;
  if not found then
    raise exception 'That project does not exist.' using errcode = '23514';
  end if;
  if proj.factory_id is null then
    raise exception 'This project has no factory assigned, so it cannot have production updates.' using errcode = '23514';
  end if;
  if proj.status is null or proj.status not in ('production', 'qc') then
    raise exception 'Production updates can only be posted while the project is in Production or Quality check.' using errcode = '23514';
  end if;
  if new.photo_path is not null
     and (proj.project_number is null
          or left(new.photo_path, char_length(proj.project_number) + 1) <> proj.project_number || '/') then
    raise exception 'The photo must be stored in this project''s own folder.' using errcode = '23514';
  end if;

  new.factory_id := proj.factory_id;
  new.created_by := auth.uid();
  new.created_at := now();
  return new;
end;
$$;

drop trigger if exists production_updates_prepare on public.production_updates;
create trigger production_updates_prepare
  before insert on public.production_updates
  for each row execute function public.production_updates_prepare();

-- An update is never edited, not even with the server's own key. (Deleting a whole project still removes
-- its updates, so deletes are not blocked here.)
create or replace function public.production_updates_no_edit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'A production update cannot be edited. Post a new one instead.' using errcode = '23514';
end;
$$;

drop trigger if exists production_updates_no_edit on public.production_updates;
create trigger production_updates_no_edit
  before update on public.production_updates
  for each row execute function public.production_updates_no_edit();

-- ---------------------------------------------------------
-- Access
-- ---------------------------------------------------------
alter table public.production_updates enable row level security;

revoke all on table public.production_updates from anon, authenticated;
grant select on table public.production_updates to authenticated;
-- Only what the poster may type. No update, no delete, for anyone.
grant insert (project_id, step, note, photo_path, photo_name, photo_type, photo_size) on table public.production_updates to authenticated;

drop policy if exists production_updates_team_select on public.production_updates;
create policy production_updates_team_select on public.production_updates for select to authenticated
  using (public.is_dcl_team());

drop policy if exists production_updates_factory_select on public.production_updates;
create policy production_updates_factory_select on public.production_updates for select to authenticated
  using (factory_id = (select public.my_factory_id()));

drop policy if exists production_updates_owner_select on public.production_updates;
create policy production_updates_owner_select on public.production_updates for select to authenticated
  using (
    exists (
      select 1 from public.projects p
      where p.id = production_updates.project_id and p.owner_id = (select auth.uid())
    )
  );

drop policy if exists production_updates_insert on public.production_updates;
create policy production_updates_insert on public.production_updates for insert to authenticated
  with check (
    public.is_dcl_team()
    or exists (
      select 1 from public.projects p
      where p.id = production_updates.project_id and p.factory_id = (select public.my_factory_id())
    )
  );

-- Check afterwards (read-only). Expect: RLS on.
--   select relname, relrowsecurity from pg_class where oid = 'public.production_updates'::regclass;
-- Full proof (nothing is saved): paste supabase/tests/production_updates_checks.sql.
