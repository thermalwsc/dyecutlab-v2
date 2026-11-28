-- =========================================================
-- 20261126000000_shipments.sql
-- DYE CUT LAB — the shipping details and tracking number, posted by the factory
-- =========================================================
--
-- Apply by pasting this file into the Supabase SQL editor (or `supabase db push`).
-- Requires: 20260928120000_accounts_and_roles.sql (is_dcl_team(), my_factory_id(), factories),
--           20260929000000_lock_project_tables.sql (projects, owner_id, factory_id, status).
--
-- Week 9. Once the factory marks an order as shipped (which the website only allows after the customer's
-- final 50% is paid), the factory records how it was sent: the carrier and the tracking number, with an
-- optional tracking link and note. The customer and the team follow it on the project page.
--
-- What it adds
--   • public.shipments: one row per shipping record. The factory, who posted it and when are filled in by
--     the database, so none of them can be forged. A correction is a new record; the newest one is the
--     current one, and the older ones stay as history.
--
-- Who can do what
--   • the factory assigned to the project: posts a shipment while the project is Shipping (or Delivered),
--     and reads its own.
--   • the DYE CUT LAB team: reads every shipment, and can post one for any project that has a factory.
--   • the customer who owns the project: reads its shipments.
--   • everyone else, and anyone signed out: nothing.
--   • nobody can edit or delete a shipment record.
--
-- What does NOT change: no existing table, policy or function is touched.

create table if not exists public.shipments (
  id              uuid primary key default gen_random_uuid(),
  project_id      uuid not null references public.projects (id) on delete cascade,
  factory_id      uuid not null references public.factories (id),
  carrier         text not null check (carrier in ('ups', 'fedex', 'dhl', 'usps', 'sf_express', 'other')),
  carrier_name    text check (carrier_name is null or (btrim(carrier_name) <> '' and char_length(carrier_name) <= 80)),
  tracking_number text not null check (btrim(tracking_number) <> '' and char_length(tracking_number) between 4 and 100),
  tracking_url    text check (tracking_url is null or (tracking_url ~* '^https://[^[:space:]]+$' and char_length(tracking_url) <= 500)),
  note            text check (note is null or char_length(note) <= 500),
  created_by      uuid references auth.users (id) on delete set null,
  created_at      timestamptz not null default now(),
  -- "other" must say which carrier
  constraint shipments_other_named check (carrier <> 'other' or carrier_name is not null)
);

create index if not exists shipments_project_idx on public.shipments (project_id, created_at desc);
create index if not exists shipments_factory_idx on public.shipments (factory_id, created_at desc);

comment on table public.shipments is
  'The carrier and tracking number a factory posted when it shipped an order. Never edited or deleted; the newest record is the current one. Customer, team and the project''s factory can read it.';

-- The database fills in everything the poster must not choose, and checks where the project is.
create or replace function public.shipments_prepare()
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
    raise exception 'This project has no factory assigned, so it cannot have shipping details.' using errcode = '23514';
  end if;
  if proj.status is null or proj.status not in ('shipping', 'delivered') then
    raise exception 'Shipping details can only be added once the order is marked as shipped.' using errcode = '23514';
  end if;

  new.factory_id := proj.factory_id;
  new.created_by := auth.uid();
  new.created_at := now();
  return new;
end;
$$;

drop trigger if exists shipments_prepare on public.shipments;
create trigger shipments_prepare
  before insert on public.shipments
  for each row execute function public.shipments_prepare();

-- A shipping record is never edited, not even with the server's own key. (Deleting a whole project still
-- removes its records, so deletes are not blocked here.)
create or replace function public.shipments_no_edit()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'A shipping record cannot be edited. Post a new one instead.' using errcode = '23514';
end;
$$;

drop trigger if exists shipments_no_edit on public.shipments;
create trigger shipments_no_edit
  before update on public.shipments
  for each row execute function public.shipments_no_edit();

-- ---------------------------------------------------------
-- Access
-- ---------------------------------------------------------
alter table public.shipments enable row level security;

revoke all on table public.shipments from anon, authenticated;
grant select on table public.shipments to authenticated;
-- Only what the poster may type. No update, no delete, for anyone.
grant insert (project_id, carrier, carrier_name, tracking_number, tracking_url, note) on table public.shipments to authenticated;

drop policy if exists shipments_team_select on public.shipments;
create policy shipments_team_select on public.shipments for select to authenticated
  using (public.is_dcl_team());

drop policy if exists shipments_factory_select on public.shipments;
create policy shipments_factory_select on public.shipments for select to authenticated
  using (factory_id = (select public.my_factory_id()));

drop policy if exists shipments_owner_select on public.shipments;
create policy shipments_owner_select on public.shipments for select to authenticated
  using (
    exists (
      select 1 from public.projects p
      where p.id = shipments.project_id and p.owner_id = (select auth.uid())
    )
  );

drop policy if exists shipments_insert on public.shipments;
create policy shipments_insert on public.shipments for insert to authenticated
  with check (
    public.is_dcl_team()
    or exists (
      select 1 from public.projects p
      where p.id = shipments.project_id and p.factory_id = (select public.my_factory_id())
    )
  );

-- Check afterwards (read-only). Expect: RLS on.
--   select relname, relrowsecurity from pg_class where oid = 'public.shipments'::regclass;
-- Full proof (nothing is saved): paste supabase/tests/shipments_checks.sql.
