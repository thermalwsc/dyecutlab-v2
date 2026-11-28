-- =========================================================
-- 20261123000000_proofs.sql
-- DYE CUT LAB — the factory's proofs, and the customer's approval of them
-- =========================================================
--
-- Apply by pasting this file into the Supabase SQL editor (or `supabase db push`).
-- Requires: 20260928120000_accounts_and_roles.sql (is_dcl_team(), my_factory_id(), factories),
--           20260929000000_lock_project_tables.sql (projects, owner_id, factory_id, status, project_number),
--           20261015010000_project_stage_guard.sql (only the team or the server moves a stage).
--
-- Week 9. After the deposit clears, the project is at Proof: the factory prepares a proof (a picture or
-- PDF of how the finished piece will look) and the customer approves it or asks for changes. Approving
-- a proof moves the project on to Production.
--
-- What it adds
--   • public.proofs: one row per proof the factory sends. The version number, the factory, who sent it
--     and when are filled in by the database, so none of them can be forged. A new proof replaces the
--     one still waiting, so the customer only ever decides on the latest.
--   • public.decide_proof(...): the ONE way a customer's decision is applied. In a single step it checks
--     that the person owns the project and the proof is the one waiting, saves "approved" or "changes
--     requested" (with what to change), and, on approval, moves the project from Proof to Production.
--
-- Who can do what
--   • the factory assigned to the project: sends proofs, and reads its own proofs and the customer's reply.
--   • the DYE CUT LAB team: reads every proof, and can send one for any project that has a factory.
--   • the customer who owns the project: reads its proofs. Decides only through the website's server.
--   • everyone else, and anyone signed out: nothing.
--   • nobody can edit or delete a proof through the website or API. A sent proof stays on record.
--
-- What does NOT change: no existing table, policy or function is touched, except that an approved proof
-- moves its project from Proof to Production, the step the plan describes.
--
-- Files: the proof file itself is stored in the private `project-files` bucket under the project's own
-- number (for example DCL-00110/proofs/box-v1.png). This table only records where it is.

-- ---------------------------------------------------------
-- 1. The proofs
-- ---------------------------------------------------------
create table if not exists public.proofs (
  id               uuid primary key default gen_random_uuid(),
  project_id       uuid not null references public.projects (id) on delete cascade,
  factory_id       uuid not null references public.factories (id),
  version          integer not null check (version > 0),
  file_path        text not null check (btrim(file_path) <> '' and char_length(file_path) <= 300),
  file_name        text not null check (btrim(file_name) <> '' and char_length(file_name) <= 200),
  content_type     text not null check (content_type in ('image/png', 'image/jpeg', 'image/webp', 'application/pdf')),
  size_bytes       integer not null check (size_bytes > 0 and size_bytes <= 52428800),
  note             text check (note is null or char_length(note) <= 1000),
  status           text not null default 'waiting' check (status in ('waiting', 'approved', 'changes_requested', 'replaced')),
  customer_comment text check (customer_comment is null or char_length(customer_comment) <= 1000),
  uploaded_by      uuid references auth.users (id) on delete set null,
  decided_by       uuid references auth.users (id) on delete set null,
  decided_at       timestamptz,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);

create unique index if not exists proofs_project_version_key on public.proofs (project_id, version);
create index if not exists proofs_project_idx on public.proofs (project_id, version desc);
create index if not exists proofs_factory_idx on public.proofs (factory_id, created_at desc);

comment on table public.proofs is
  'A proof the factory sent for a project, and the customer''s decision on it. Versions count up per project; a new proof replaces the one still waiting. Decisions are applied only by decide_proof().';

-- ---------------------------------------------------------
-- 2. The rules a new proof must follow
-- ---------------------------------------------------------
create or replace function public.proofs_prepare()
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
    raise exception 'This project has no factory assigned, so it cannot have a proof.' using errcode = '23514';
  end if;
  if proj.status is distinct from 'proof' then
    raise exception 'A proof can only be sent while the project is at the Proof stage.' using errcode = '23514';
  end if;
  if proj.project_number is null
     or left(new.file_path, char_length(proj.project_number) + 1) <> proj.project_number || '/' then
    raise exception 'The proof file must be stored in this project''s own folder.' using errcode = '23514';
  end if;

  -- the proof still waiting is replaced by this one (only this function may do that)
  perform set_config('dcl.proofs_system', '1', true);
  update public.proofs set status = 'replaced' where project_id = new.project_id and status = 'waiting';
  perform set_config('dcl.proofs_system', '', true);

  select coalesce(max(version), 0) + 1 into new.version from public.proofs where project_id = new.project_id;

  -- everything the sender must not choose
  new.factory_id := proj.factory_id;
  new.status := 'waiting';
  new.customer_comment := null;
  new.uploaded_by := auth.uid();
  new.decided_by := null;
  new.decided_at := null;
  new.created_at := now();
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists proofs_prepare on public.proofs;
create trigger proofs_prepare
  before insert on public.proofs
  for each row execute function public.proofs_prepare();

-- ---------------------------------------------------------
-- 3. What may change afterwards
-- ---------------------------------------------------------
-- Only the two functions in this file set the flag. Everyone else, including the server key and the
-- SQL editor, is refused, so a proof cannot be approved by editing the row.
create or replace function public.proofs_check_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if coalesce(current_setting('dcl.proofs_system', true), '') <> '1' then
    raise exception 'A proof cannot be edited. Send a new one, or decide on it through the website.' using errcode = '23514';
  end if;

  if new.project_id is distinct from old.project_id
     or new.factory_id is distinct from old.factory_id
     or new.version is distinct from old.version
     or new.file_path is distinct from old.file_path
     or new.file_name is distinct from old.file_name
     or new.content_type is distinct from old.content_type
     or new.size_bytes is distinct from old.size_bytes
     or new.note is distinct from old.note
     or new.uploaded_by is distinct from old.uploaded_by
     or new.created_at is distinct from old.created_at then
    raise exception 'What a proof is cannot be changed.' using errcode = '23514';
  end if;

  if new.status is distinct from old.status then
    if old.status <> 'waiting' or new.status not in ('approved', 'changes_requested', 'replaced') then
      raise exception 'This proof can no longer change from % to %.', old.status, new.status using errcode = '23514';
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists proofs_check_change on public.proofs;
create trigger proofs_check_change
  before update on public.proofs
  for each row execute function public.proofs_check_change();

-- ---------------------------------------------------------
-- 4. The customer's decision, in one step
-- ---------------------------------------------------------
create or replace function public.decide_proof(
  p_proof_id uuid,
  p_user_id  uuid,
  p_decision text,
  p_comment  text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  pr     public.proofs;
  proj   public.projects;
  c      text := nullif(btrim(coalesce(p_comment, '')), '');
  moved  boolean := false;
begin
  if p_decision is null or p_decision not in ('approved', 'changes_requested') then
    raise exception 'A decision is either approved or changes requested.' using errcode = '23514';
  end if;
  if c is not null and char_length(c) > 1000 then
    raise exception 'The comment is too long.' using errcode = '23514';
  end if;

  select * into pr from public.proofs where id = p_proof_id for update;
  if not found then
    raise exception 'We could not find that proof.' using errcode = '23514';
  end if;
  select * into proj from public.projects where id = pr.project_id for update;

  if p_user_id is null or proj.owner_id is distinct from p_user_id then
    raise exception 'Only the owner of the project can decide on a proof.' using errcode = '42501';
  end if;

  -- a second click, or a proof that was replaced in the meantime, changes nothing
  if pr.status <> 'waiting' then
    return jsonb_build_object('result', 'already_' || pr.status, 'proof_id', pr.id);
  end if;
  if proj.status is distinct from 'proof' then
    raise exception 'The project is no longer at the Proof stage.' using errcode = '23514';
  end if;
  if p_decision = 'changes_requested' and c is null then
    raise exception 'Say what should change.' using errcode = '23514';
  end if;

  perform set_config('dcl.proofs_system', '1', true);
  update public.proofs
     set status = p_decision, customer_comment = c, decided_by = p_user_id, decided_at = now()
   where id = pr.id;
  perform set_config('dcl.proofs_system', '', true);

  if p_decision = 'approved' then
    update public.projects set status = 'production' where id = proj.id and status = 'proof';
    moved := found;
  end if;

  return jsonb_build_object('result', p_decision, 'proof_id', pr.id, 'project_id', proj.id, 'moved', moved);
end;
$$;

revoke all on function public.decide_proof(uuid, uuid, text, text) from public, anon, authenticated;
grant execute on function public.decide_proof(uuid, uuid, text, text) to service_role;

-- ---------------------------------------------------------
-- 5. Access
-- ---------------------------------------------------------
alter table public.proofs enable row level security;

revoke all on table public.proofs from anon, authenticated;
grant select on table public.proofs to authenticated;
-- Only what the sender may type. No update, no delete, for anyone.
grant insert (project_id, file_path, file_name, content_type, size_bytes, note) on table public.proofs to authenticated;

drop policy if exists proofs_team_select on public.proofs;
create policy proofs_team_select on public.proofs for select to authenticated
  using (public.is_dcl_team());

drop policy if exists proofs_factory_select on public.proofs;
create policy proofs_factory_select on public.proofs for select to authenticated
  using (factory_id = (select public.my_factory_id()));

drop policy if exists proofs_owner_select on public.proofs;
create policy proofs_owner_select on public.proofs for select to authenticated
  using (
    exists (
      select 1 from public.projects p
      where p.id = proofs.project_id and p.owner_id = (select auth.uid())
    )
  );

drop policy if exists proofs_insert on public.proofs;
create policy proofs_insert on public.proofs for insert to authenticated
  with check (
    public.is_dcl_team()
    or exists (
      select 1 from public.projects p
      where p.id = proofs.project_id and p.factory_id = (select public.my_factory_id())
    )
  );

-- Check afterwards (read-only). Expect: RLS on.
--   select relname, relrowsecurity from pg_class where oid = 'public.proofs'::regclass;
-- Full proof (nothing is saved): paste supabase/tests/proofs_checks.sql.
