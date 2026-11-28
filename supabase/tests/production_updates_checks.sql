-- =========================================================
-- supabase/tests/production_updates_checks.sql
-- DYE CUT LAB — prove production updates are private, can only be posted by the project's factory while the
-- order is being made, need a photo for the quality check, and can never be edited
-- =========================================================
--
-- Paste into the Supabase SQL Editor and Run (after applying
-- 20261125000000_production_updates.sql).
--
-- Same shape as the other checks here: ONE transaction, throwaway accounts and
-- projects, and a deliberate error at the end whose message is the report. The
-- error rolls everything back, so NOTHING is saved. A red "ERROR: PRODUCTION UPDATES REPORT ..."
-- box is the expected result. Every line should end with PASS.
--
-- Requires: 20260928120000_accounts_and_roles.sql,
--           20260929000000_lock_project_tables.sql,
--           20261125000000_production_updates.sql

do $$
declare
  cust     uuid := '00000000-0000-4000-8000-0000000000a1';
  cust2    uuid := '00000000-0000-4000-8000-0000000000a2';
  staff    uuid := '00000000-0000-4000-8000-0000000000c1';
  fac_usr  uuid := '00000000-0000-4000-8000-0000000000d1';
  fac2_usr uuid := '00000000-0000-4000-8000-0000000000d2';
  fac      uuid := '00000000-0000-4000-8000-0000000000f1';
  fac2     uuid := '00000000-0000-4000-8000-0000000000f2';
  p1       uuid := gen_random_uuid();   -- in Production, factory 1, owner cust
  p2       uuid := gen_random_uuid();   -- at Proof (not being made yet)
  p3       uuid := gen_random_uuid();   -- in Production but no factory
  p4       uuid := gen_random_uuid();   -- in Production, factory 1, owner cust2
  p5       uuid := gen_random_uuid();   -- already Shipping
  n1       text;
  n4       text;
  u1       public.production_updates;
  u2       public.production_updates;
  u3       public.production_updates;
  u4       public.production_updates;
  pst      text;
  report   text := '';
  n        bigint;
  blocked  boolean;
begin
  -- ---------- setup (as the database owner) ----------
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
    (cust,     '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'prod-test-customer@example.test',  '{}', '{}', now(), now()),
    (cust2,    '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'prod-test-customer2@example.test', '{}', '{}', now(), now()),
    (staff,    '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'prod-test-staff@example.test',     '{}', '{}', now(), now()),
    (fac_usr,  '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'prod-test-factory@example.test',   '{}', '{}', now(), now()),
    (fac2_usr, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'prod-test-factory2@example.test',  '{}', '{}', now(), now());

  insert into public.factories (id, name, active) values (fac, 'Production test factory 1', true), (fac2, 'Production test factory 2', true);
  update public.profiles set role = 'dcl_staff' where id = staff;
  update public.profiles set role = 'factory', factory_id = fac  where id = fac_usr;
  update public.profiles set role = 'factory', factory_id = fac2 where id = fac2_usr;

  insert into public.projects (id, title, owner_id, factory_id, status) values
    (p1, 'PROD test: in production',   cust,  fac,  'production'),
    (p2, 'PROD test: at proof',        cust,  fac,  'proof'),
    (p3, 'PROD test: no factory',      cust,  null, 'production'),
    (p4, 'PROD test: other customer',  cust2, fac,  'production'),
    (p5, 'PROD test: already shipping', cust, fac,  'shipping');
  select project_number into n1 from public.projects where id = p1;
  select project_number into n4 from public.projects where id = p4;

  -- ---------- the factory posts updates ----------
  perform set_config('request.jwt.claims', json_build_object('sub', fac_usr, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  insert into public.production_updates (project_id, step, note) values (p1, 'printing', 'Printing started')
  returning * into u1;
  report := report || E'\nthe factory posts a milestone for its own project in Production: ' || case when u1.id is not null then 'PASS' else 'FAIL' end;
  report := report || E'\nthe database fills in the factory and who posted it: ' || case when u1.factory_id = fac and u1.created_by = fac_usr then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    insert into public.production_updates (project_id, step, factory_id, created_by, created_at)
    values (p1, 'printing', fac2, cust, now() - interval '5 days');
  exception when insufficient_privilege then blocked := true;
  end;
  report := report || E'\nthe poster cannot choose the factory, the author or the time: ' || case when blocked then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    insert into public.production_updates (project_id, step) values (p1, 'shipping');
  exception when check_violation then blocked := true;
  end;
  report := report || E'\na step that is not on the list is refused: ' || case when blocked then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    insert into public.production_updates (project_id, step, note) values (p1, 'qc', 'No photo');
  exception when check_violation then blocked := true;
  end;
  report := report || E'\na quality-check update without a photo is refused: ' || case when blocked then 'PASS' else 'FAIL' end;

  insert into public.production_updates (project_id, step, note, photo_path, photo_name, photo_type, photo_size)
  values (p1, 'qc', 'All pieces checked', n1 || '/production/1-qc.jpg', 'qc.jpg', 'image/jpeg', 240000)
  returning * into u2;
  report := report || E'\na quality-check update with a photo is accepted: ' || case when u2.id is not null and u2.step = 'qc' then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    insert into public.production_updates (project_id, step, photo_path, photo_name, photo_type, photo_size)
    values (p1, 'packing', 'DCL-OTHER/production/x.jpg', 'x.jpg', 'image/jpeg', 1000);
  exception when check_violation then blocked := true;
  end;
  report := report || E'\na photo outside the project''s own folder is refused: ' || case when blocked then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    insert into public.production_updates (project_id, step, photo_path, photo_name, photo_type, photo_size)
    values (p1, 'packing', n1 || '/production/x.pdf', 'x.pdf', 'application/pdf', 1000);
  exception when check_violation then blocked := true;
  end;
  report := report || E'\na photo that is not a picture is refused: ' || case when blocked then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    insert into public.production_updates (project_id, step, photo_path, photo_name, photo_type, photo_size)
    values (p1, 'packing', n1 || '/production/huge.jpg', 'huge.jpg', 'image/jpeg', 99999999);
  exception when check_violation then blocked := true;
  end;
  report := report || E'\na photo over 25 MB is refused: ' || case when blocked then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    insert into public.production_updates (project_id, step, photo_path) values (p1, 'packing', n1 || '/production/half.jpg');
  exception when check_violation then blocked := true;
  end;
  report := report || E'\na photo with details missing is refused: ' || case when blocked then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    insert into public.production_updates (project_id, step, note) values (p1, 'packing', repeat('x', 1001));
  exception when check_violation then blocked := true;
  end;
  report := report || E'\na note over 1000 characters is refused: ' || case when blocked then 'PASS' else 'FAIL' end;

  -- ---------- where the project must be ----------
  blocked := false;
  begin
    insert into public.production_updates (project_id, step) values (p2, 'printing');
  exception when check_violation then blocked := true;
  end;
  report := report || E'\nan update before the order reaches Production is refused: ' || case when blocked then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    insert into public.production_updates (project_id, step) values (p5, 'packing');
  exception when check_violation then blocked := true;
  end;
  report := report || E'\nan update once the order is Shipping is refused: ' || case when blocked then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    insert into public.production_updates (project_id, step) values (p3, 'printing');
  exception when check_violation or insufficient_privilege then blocked := true;
  end;
  report := report || E'\na project with no factory cannot have updates: ' || case when blocked then 'PASS' else 'FAIL' end;
  execute 'reset role';

  -- Quality check is also a stage where updates may be posted (the stage is moved as the server would)
  perform set_config('request.jwt.claims', '', true);
  update public.projects set status = 'qc' where id = p1;
  perform set_config('request.jwt.claims', json_build_object('sub', fac_usr, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.production_updates (project_id, step, note) values (p1, 'packing', 'Packing the boxes')
  returning * into u3;
  report := report || E'\nan update is accepted while the project is in Quality check: ' || case when u3.id is not null then 'PASS' else 'FAIL' end;
  execute 'reset role';

  -- ---------- another factory ----------
  perform set_config('request.jwt.claims', json_build_object('sub', fac2_usr, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  blocked := false;
  begin
    insert into public.production_updates (project_id, step) values (p1, 'printing');
  exception when insufficient_privilege then blocked := true;
  end;
  report := report || E'\nanother factory cannot post for this project: ' || case when blocked then 'PASS' else 'FAIL' end;
  select count(*) into n from public.production_updates;
  report := report || E'\nanother factory sees none of this project''s updates: ' || n || ' (want 0) ' || case when n = 0 then 'PASS' else 'FAIL' end;
  execute 'reset role';

  -- ---------- the customer cannot post or edit ----------
  perform set_config('request.jwt.claims', json_build_object('sub', cust, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  blocked := false;
  begin
    insert into public.production_updates (project_id, step) values (p1, 'printing');
  exception when insufficient_privilege then blocked := true;
  end;
  report := report || E'\nthe customer cannot post an update: ' || case when blocked then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    update public.production_updates set note = 'changed' where id = u1.id;
  exception when insufficient_privilege then blocked := true;
  end;
  report := report || E'\nthe customer cannot edit an update: ' || case when blocked then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    delete from public.production_updates where id = u1.id;
  exception when insufficient_privilege then blocked := true;
  end;
  report := report || E'\nthe customer cannot delete an update: ' || case when blocked then 'PASS' else 'FAIL' end;
  execute 'reset role';

  -- ---------- an update can never be edited, even with the server key ----------
  perform set_config('request.jwt.claims', '', true);
  blocked := false;
  begin
    update public.production_updates set note = 'rewritten' where id = u1.id;
  exception when check_violation then blocked := true;
  end;
  report := report || E'\nan update cannot be edited, even with the server key: ' || case when blocked then 'PASS' else 'FAIL' end;

  -- the team can post for a project with a factory
  perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.production_updates (project_id, step, note) values (p4, 'materials', 'Materials arrived (relayed by the team)')
  returning * into u4;
  report := report || E'\nthe team can post an update for a project that has a factory: ' || case when u4.id is not null and u4.factory_id = fac then 'PASS' else 'FAIL' end;
  execute 'reset role';

  -- ---------- who can see what ----------
  perform set_config('request.jwt.claims', json_build_object('sub', cust, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.production_updates;
  report := report || E'\nthe customer reads the updates of their own project only: ' || n || ' (want 3) ' || case when n = 3 then 'PASS' else 'FAIL' end;
  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub', cust2, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.production_updates;
  report := report || E'\nanother customer reads only their own: ' || n || ' (want 1) ' || case when n = 1 then 'PASS' else 'FAIL' end;
  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub', fac_usr, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.production_updates;
  report := report || E'\nthe factory reads every update of its own projects: ' || n || ' (want 4) ' || case when n = 4 then 'PASS' else 'FAIL' end;
  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.production_updates;
  report := report || E'\nthe team reads every update: ' || n || ' (want 4) ' || case when n = 4 then 'PASS' else 'FAIL' end;
  blocked := false;
  begin
    update public.production_updates set note = 'team edit' where id = u1.id;
  exception when insufficient_privilege then blocked := true;
  end;
  report := report || E'\nthe team cannot edit an update either: ' || case when blocked then 'PASS' else 'FAIL' end;
  execute 'reset role';

  execute 'set local role anon';
  blocked := false;
  begin
    perform count(*) from public.production_updates;
  exception when insufficient_privilege then blocked := true;
  end;
  report := report || E'\na signed-out visitor cannot read updates: ' || case when blocked then 'PASS' else 'FAIL' end;
  execute 'reset role';

  -- ---------- deleting a project removes its updates ----------
  delete from public.projects where id = p1;
  select count(*) into n from public.production_updates where project_id = p1;
  report := report || E'\ndeleting a project removes its updates: ' || n || ' (want 0) ' || case when n = 0 then 'PASS' else 'FAIL' end;

  -- ---------- report + roll everything back ----------
  raise exception 'PRODUCTION UPDATES REPORT (nothing was saved):%', report;
end
$$;
