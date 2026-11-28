-- =========================================================
-- supabase/tests/shipments_checks.sql
-- DYE CUT LAB — prove shipping records are private, can only be posted by the project's factory once the order
-- is shipped, need a carrier and a tracking number, and can never be edited
-- =========================================================
--
-- Paste into the Supabase SQL Editor and Run (after applying
-- 20261126000000_shipments.sql).
--
-- Same shape as the other checks here: ONE transaction, throwaway accounts and
-- projects, and a deliberate error at the end whose message is the report. The
-- error rolls everything back, so NOTHING is saved. A red "ERROR: SHIPMENTS REPORT ..."
-- box is the expected result. Every line should end with PASS.
--
-- Requires: 20260928120000_accounts_and_roles.sql,
--           20260929000000_lock_project_tables.sql,
--           20261126000000_shipments.sql

do $$
declare
  cust     uuid := '00000000-0000-4000-8000-0000000000a1';
  cust2    uuid := '00000000-0000-4000-8000-0000000000a2';
  staff    uuid := '00000000-0000-4000-8000-0000000000c1';
  fac_usr  uuid := '00000000-0000-4000-8000-0000000000d1';
  fac2_usr uuid := '00000000-0000-4000-8000-0000000000d2';
  fac      uuid := '00000000-0000-4000-8000-0000000000f1';
  fac2     uuid := '00000000-0000-4000-8000-0000000000f2';
  p1       uuid := gen_random_uuid();   -- Shipping, factory 1, owner cust
  p2       uuid := gen_random_uuid();   -- still in QC (not shipped)
  p3       uuid := gen_random_uuid();   -- Shipping but no factory
  p4       uuid := gen_random_uuid();   -- Shipping, factory 1, owner cust2
  p5       uuid := gen_random_uuid();   -- Delivered, factory 1, owner cust
  s1       public.shipments;
  s2       public.shipments;
  s3       public.shipments;
  s4       public.shipments;
  report   text := '';
  n        bigint;
  blocked  boolean;
begin
  -- ---------- setup (as the database owner) ----------
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
    (cust,     '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ship-test-customer@example.test',  '{}', '{}', now(), now()),
    (cust2,    '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ship-test-customer2@example.test', '{}', '{}', now(), now()),
    (staff,    '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ship-test-staff@example.test',     '{}', '{}', now(), now()),
    (fac_usr,  '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ship-test-factory@example.test',   '{}', '{}', now(), now()),
    (fac2_usr, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'ship-test-factory2@example.test',  '{}', '{}', now(), now());

  insert into public.factories (id, name, active) values (fac, 'Shipping test factory 1', true), (fac2, 'Shipping test factory 2', true);
  update public.profiles set role = 'dcl_staff' where id = staff;
  update public.profiles set role = 'factory', factory_id = fac  where id = fac_usr;
  update public.profiles set role = 'factory', factory_id = fac2 where id = fac2_usr;

  insert into public.projects (id, title, owner_id, factory_id, status) values
    (p1, 'SHIP test: shipping',          cust,  fac,  'shipping'),
    (p2, 'SHIP test: still in QC',       cust,  fac,  'qc'),
    (p3, 'SHIP test: no factory',        cust,  null, 'shipping'),
    (p4, 'SHIP test: other customer',    cust2, fac,  'shipping'),
    (p5, 'SHIP test: delivered',         cust,  fac,  'delivered');

  -- ---------- the factory posts a shipment ----------
  perform set_config('request.jwt.claims', json_build_object('sub', fac_usr, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  insert into public.shipments (project_id, carrier, tracking_number, tracking_url, note)
  values (p1, 'ups', '1Z999AA10123456784', 'https://www.ups.com/track?tracknum=1Z999AA10123456784', 'Left the factory today')
  returning * into s1;
  report := report || E'\nthe factory posts a shipment for its own project once it is Shipping: ' || case when s1.id is not null then 'PASS' else 'FAIL' end;
  report := report || E'\nthe database fills in the factory and who posted it: ' || case when s1.factory_id = fac and s1.created_by = fac_usr then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    insert into public.shipments (project_id, carrier, tracking_number, factory_id, created_by, created_at)
    values (p1, 'dhl', 'JD014600003SE', fac2, cust, now() - interval '5 days');
  exception when insufficient_privilege then blocked := true;
  end;
  report := report || E'\nthe poster cannot choose the factory, the author or the time: ' || case when blocked then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    insert into public.shipments (project_id, carrier, tracking_number) values (p1, 'pigeon', '123456789');
  exception when check_violation then blocked := true;
  end;
  report := report || E'\na carrier that is not on the list is refused: ' || case when blocked then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    insert into public.shipments (project_id, carrier, tracking_number) values (p1, 'ups', '   ');
  exception when check_violation then blocked := true;
  end;
  report := report || E'\na blank tracking number is refused: ' || case when blocked then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    insert into public.shipments (project_id, carrier, tracking_number) values (p1, 'ups', '123');
  exception when check_violation then blocked := true;
  end;
  report := report || E'\na tracking number that is too short is refused: ' || case when blocked then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    insert into public.shipments (project_id, carrier, tracking_number) values (p1, 'ups', repeat('9', 101));
  exception when check_violation then blocked := true;
  end;
  report := report || E'\na tracking number over 100 characters is refused: ' || case when blocked then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    insert into public.shipments (project_id, carrier, tracking_number) values (p1, 'other', 'LOCAL-12345');
  exception when check_violation then blocked := true;
  end;
  report := report || E'\n"other" without the carrier''s name is refused: ' || case when blocked then 'PASS' else 'FAIL' end;

  insert into public.shipments (project_id, carrier, carrier_name, tracking_number)
  values (p1, 'other', 'Local courier', 'LOCAL-12345')
  returning * into s2;
  report := report || E'\n"other" with the carrier''s name is accepted: ' || case when s2.id is not null and s2.carrier_name = 'Local courier' then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    insert into public.shipments (project_id, carrier, tracking_number, tracking_url)
    values (p1, 'ups', '1Z999AA10123456785', 'http://www.ups.com/track');
  exception when check_violation then blocked := true;
  end;
  report := report || E'\na tracking link that is not https is refused: ' || case when blocked then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    insert into public.shipments (project_id, carrier, tracking_number, tracking_url)
    values (p1, 'ups', '1Z999AA10123456785', 'javascript:alert(1)');
  exception when check_violation then blocked := true;
  end;
  report := report || E'\na tracking link that is a script is refused: ' || case when blocked then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    insert into public.shipments (project_id, carrier, tracking_number, note)
    values (p1, 'ups', '1Z999AA10123456785', repeat('x', 501));
  exception when check_violation then blocked := true;
  end;
  report := report || E'\na note over 500 characters is refused: ' || case when blocked then 'PASS' else 'FAIL' end;

  -- ---------- where the project must be ----------
  blocked := false;
  begin
    insert into public.shipments (project_id, carrier, tracking_number) values (p2, 'ups', '1Z999AA10123456786');
  exception when check_violation then blocked := true;
  end;
  report := report || E'\nshipping details before the order is marked shipped are refused: ' || case when blocked then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    insert into public.shipments (project_id, carrier, tracking_number) values (p3, 'ups', '1Z999AA10123456787');
  exception when check_violation or insufficient_privilege then blocked := true;
  end;
  report := report || E'\na project with no factory cannot have shipping details: ' || case when blocked then 'PASS' else 'FAIL' end;

  insert into public.shipments (project_id, carrier, tracking_number) values (p5, 'fedex', '794644790138')
  returning * into s3;
  report := report || E'\na correction is still accepted after the order is Delivered: ' || case when s3.id is not null then 'PASS' else 'FAIL' end;
  execute 'reset role';

  -- ---------- another factory ----------
  perform set_config('request.jwt.claims', json_build_object('sub', fac2_usr, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  blocked := false;
  begin
    insert into public.shipments (project_id, carrier, tracking_number) values (p1, 'ups', '1Z999AA10123456788');
  exception when insufficient_privilege then blocked := true;
  end;
  report := report || E'\nanother factory cannot post for this project: ' || case when blocked then 'PASS' else 'FAIL' end;
  select count(*) into n from public.shipments;
  report := report || E'\nanother factory sees none of this project''s shipments: ' || n || ' (want 0) ' || case when n = 0 then 'PASS' else 'FAIL' end;
  execute 'reset role';

  -- ---------- the customer cannot post or edit ----------
  perform set_config('request.jwt.claims', json_build_object('sub', cust, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  blocked := false;
  begin
    insert into public.shipments (project_id, carrier, tracking_number) values (p1, 'ups', '1Z999AA10123456789');
  exception when insufficient_privilege then blocked := true;
  end;
  report := report || E'\nthe customer cannot post shipping details: ' || case when blocked then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    update public.shipments set tracking_number = 'CHANGED-123' where id = s1.id;
  exception when insufficient_privilege then blocked := true;
  end;
  report := report || E'\nthe customer cannot edit a shipping record: ' || case when blocked then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    delete from public.shipments where id = s1.id;
  exception when insufficient_privilege then blocked := true;
  end;
  report := report || E'\nthe customer cannot delete a shipping record: ' || case when blocked then 'PASS' else 'FAIL' end;
  execute 'reset role';

  -- ---------- never edited, even with the server key ----------
  perform set_config('request.jwt.claims', '', true);
  blocked := false;
  begin
    update public.shipments set tracking_number = 'REWRITTEN-123' where id = s1.id;
  exception when check_violation then blocked := true;
  end;
  report := report || E'\na shipping record cannot be edited, even with the server key: ' || case when blocked then 'PASS' else 'FAIL' end;

  -- the team can post for a project that has a factory
  perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.shipments (project_id, carrier, tracking_number) values (p4, 'usps', '9400111899223197428490')
  returning * into s4;
  report := report || E'\nthe team can post shipping details for a project that has a factory: ' || case when s4.id is not null and s4.factory_id = fac then 'PASS' else 'FAIL' end;
  execute 'reset role';

  -- ---------- who can see what ----------
  perform set_config('request.jwt.claims', json_build_object('sub', cust, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.shipments;
  report := report || E'\nthe customer reads the shipments of their own projects only: ' || n || ' (want 3) ' || case when n = 3 then 'PASS' else 'FAIL' end;
  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub', cust2, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.shipments;
  report := report || E'\nanother customer reads only their own: ' || n || ' (want 1) ' || case when n = 1 then 'PASS' else 'FAIL' end;
  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub', fac_usr, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.shipments;
  report := report || E'\nthe factory reads every shipment of its own projects: ' || n || ' (want 4) ' || case when n = 4 then 'PASS' else 'FAIL' end;
  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.shipments;
  report := report || E'\nthe team reads every shipment: ' || n || ' (want 4) ' || case when n = 4 then 'PASS' else 'FAIL' end;
  blocked := false;
  begin
    update public.shipments set note = 'team edit' where id = s1.id;
  exception when insufficient_privilege then blocked := true;
  end;
  report := report || E'\nthe team cannot edit a shipping record either: ' || case when blocked then 'PASS' else 'FAIL' end;
  execute 'reset role';

  execute 'set local role anon';
  blocked := false;
  begin
    perform count(*) from public.shipments;
  exception when insufficient_privilege then blocked := true;
  end;
  report := report || E'\na signed-out visitor cannot read shipments: ' || case when blocked then 'PASS' else 'FAIL' end;
  execute 'reset role';

  -- ---------- deleting a project removes its shipments ----------
  delete from public.projects where id = p1;
  select count(*) into n from public.shipments where project_id = p1;
  report := report || E'\ndeleting a project removes its shipments: ' || n || ' (want 0) ' || case when n = 0 then 'PASS' else 'FAIL' end;

  -- ---------- report + roll everything back ----------
  raise exception 'SHIPMENTS REPORT (nothing was saved):%', report;
end
$$;
