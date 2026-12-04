-- =========================================================
-- supabase/tests/accept_quote_checks.sql
-- DYE CUT LAB — prove only the owner can accept an approved quote, twice is harmless, a customer cannot write the
-- acceptance or the delivery date directly, and a factory cannot accept
-- =========================================================
--
-- Paste into the Supabase SQL Editor and Run (after applying
-- 20261204000000_accept_quote_and_delivery_date.sql).
--
-- Same shape as the other checks here: ONE transaction, throwaway accounts and
-- projects, and a deliberate error at the end whose message is the report. The
-- error rolls everything back, so NOTHING is saved. A red "ERROR: ACCEPT QUOTE REPORT ..."
-- box is the expected result. Every line should end with PASS.
--
-- Requires: 20260928120000_accounts_and_roles.sql,
--           20260929000000_lock_project_tables.sql,
--           20261204000000_accept_quote_and_delivery_date.sql

do $$
declare
  cust     uuid := '00000000-0000-4000-8000-0000000000a1';
  cust2    uuid := '00000000-0000-4000-8000-0000000000a2';
  fac_usr  uuid := '00000000-0000-4000-8000-0000000000d1';
  fac      uuid := '00000000-0000-4000-8000-0000000000f1';
  p1       uuid := gen_random_uuid();   -- approved, owner cust
  p2       uuid := gen_random_uuid();   -- still a lead, owner cust
  p1_num   text;
  p2_num   text;
  first_at timestamptz;
  again_at timestamptz;
  report   text := '';
  blocked  boolean;
  got      timestamptz;
begin
  -- ---------- setup (as the database owner) ----------
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
    (cust,    '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'accept-test-customer@example.test',  '{}', '{}', now(), now()),
    (cust2,   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'accept-test-customer2@example.test', '{}', '{}', now(), now()),
    (fac_usr, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'accept-test-factory@example.test',   '{}', '{}', now(), now());

  insert into public.factories (id, name, active) values (fac, 'Accept test factory', true);
  update public.profiles set role = 'factory', factory_id = fac where id = fac_usr;

  insert into public.projects (id, title, owner_id, factory_id, status) values
    (p1, 'ACCEPT test: approved', cust, fac, 'approved'),
    (p2, 'ACCEPT test: lead',     cust, fac, 'lead');
  select project_number into p1_num from public.projects where id = p1;
  select project_number into p2_num from public.projects where id = p2;

  -- ---------- the owner accepts ----------
  perform set_config('request.jwt.claims', json_build_object('sub', cust, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  first_at := public.accept_quote(p1_num);
  report := report || E'\nthe owner accepts an approved quote: ' || case when first_at is not null then 'PASS' else 'FAIL' end;

  again_at := public.accept_quote(p1_num);
  report := report || E'\npressing it twice keeps the first time: ' || case when again_at = first_at then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    perform public.accept_quote(p2_num);
  exception when others then blocked := (sqlstate = '55000');
  end;
  report := report || E'\na quote that is not approved yet cannot be accepted: ' || case when blocked then 'PASS' else 'FAIL' end;

  -- the customer cannot write the acceptance or the delivery date directly
  blocked := false;
  begin
    update public.projects set quote_accepted_at = now() where id = p2;
  exception when insufficient_privilege then blocked := true;
  end;
  report := report || E'\na customer cannot write quote_accepted_at directly: ' || case when blocked then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    update public.projects set estimated_delivery = current_date + 10 where id = p1;
  exception when insufficient_privilege then blocked := true;
  end;
  report := report || E'\na customer cannot write the delivery date: ' || case when blocked then 'PASS' else 'FAIL' end;
  execute 'reset role';

  -- ---------- someone else cannot accept ----------
  perform set_config('request.jwt.claims', json_build_object('sub', cust2, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  blocked := false;
  begin
    perform public.accept_quote(p1_num);
  exception when others then blocked := (sqlstate = '42501');
  end;
  report := report || E'\nanother customer cannot accept it: ' || case when blocked then 'PASS' else 'FAIL' end;
  execute 'reset role';

  -- ---------- the factory cannot accept ----------
  perform set_config('request.jwt.claims', json_build_object('sub', fac_usr, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  blocked := false;
  begin
    perform public.accept_quote(p1_num);
  exception when others then blocked := (sqlstate = '42501');
  end;
  report := report || E'\nthe factory cannot accept a quote: ' || case when blocked then 'PASS' else 'FAIL' end;
  execute 'reset role';

  -- ---------- signed out ----------
  execute 'set local role anon';
  blocked := false;
  begin
    perform public.accept_quote(p1_num);
  exception when insufficient_privilege then blocked := true;
  end;
  report := report || E'\na signed-out visitor cannot call it: ' || case when blocked then 'PASS' else 'FAIL' end;
  execute 'reset role';

  -- ---------- the server (database owner) can set the delivery date ----------
  update public.projects set estimated_delivery = current_date + 10 where id = p1;
  select quote_accepted_at into got from public.projects where id = p1;
  report := report || E'\nthe server can set the delivery date and the acceptance is still there: ' || case when got = first_at then 'PASS' else 'FAIL' end;

  -- ---------- report + roll everything back ----------
  raise exception 'ACCEPT QUOTE REPORT (nothing was saved):%', report;
end
$$;
