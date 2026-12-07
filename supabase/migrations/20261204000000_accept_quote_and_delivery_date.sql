-- =========================================================
-- 20261204000000_accept_quote_and_delivery_date.sql
-- DYE CUT LAB — Gilbert's answers of Dec 4, 2026: "Accept quote" before the deposit, and an estimated delivery date
-- =========================================================
-- Three new columns on projects and ONE new function. No table, policy or grant is changed.
--
--   quote_accepted_at / quote_accepted_by   set when the customer presses "Accept quote"
--   estimated_delivery                      the factory's estimated delivery day (a calendar date)
--
-- Who can write them:
--   * quote_accepted_*  ONLY the function accept_quote() below. The customer's table grant lists its columns one
--     by one (see 20260929000000_lock_project_tables.sql), so these new columns are NOT writable by a customer.
--   * estimated_delivery  only the server (service role), after it has checked the caller is the project's own
--     factory (app/factory/deliveryActions.ts). A factory account has no UPDATE on projects.
--
-- accept_quote(project_number): only the project's owner, only while the quote is approved or the deposit has been
-- asked for, safe to press twice (it keeps the first time). The website offers the deposit only after this is set.
--
-- Safe to run twice. Apply it BEFORE (or together with) the code that uses it; the website tolerates the columns
-- being missing for a short while (it then skips the Accept step), but Accept quote cannot work until this is applied.

alter table public.projects add column if not exists quote_accepted_at timestamptz;
alter table public.projects add column if not exists quote_accepted_by uuid references auth.users (id) on delete set null;
alter table public.projects add column if not exists estimated_delivery date;

comment on column public.projects.quote_accepted_at is 'When the customer pressed Accept quote. Set only by accept_quote().';
comment on column public.projects.estimated_delivery is 'The factory''s estimated delivery day. Set by the server after checking the factory.';

create or replace function public.accept_quote(p_project_number text)
returns timestamptz
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  p public.projects;
  stamp timestamptz;
begin
  if auth.uid() is null then
    raise exception 'sign in first' using errcode = '28000';
  end if;

  select * into p from public.projects where project_number = p_project_number;
  if not found or p.owner_id is distinct from auth.uid() then
    raise exception 'only the owner can accept the quote' using errcode = '42501';
  end if;

  if p.quote_accepted_at is not null then
    return p.quote_accepted_at;
  end if;

  if lower(coalesce(p.status, '')) not in ('approved', 'payment') then
    raise exception 'the quote is not ready to accept' using errcode = '55000';
  end if;

  stamp := now();
  update public.projects set quote_accepted_at = stamp, quote_accepted_by = auth.uid() where id = p.id;
  return stamp;
end
$$;

revoke all on function public.accept_quote(text) from public, anon;
grant execute on function public.accept_quote(text) to authenticated;

comment on function public.accept_quote(text) is
  'The project''s owner accepts the approved quote. Idempotent. The deposit is offered only after this.';

-- Check afterwards: run supabase/tests/accept_quote_checks.sql (rolled back, saves nothing).
