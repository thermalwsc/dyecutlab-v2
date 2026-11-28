-- =========================================================
-- supabase/tests/proofs_checks.sql
-- DYE CUT LAB — prove proofs are private, can only be sent by the project's factory at the Proof stage,
-- can only be decided by the customer who owns the project, and an approval moves it to Production
-- =========================================================
--
-- Paste into the Supabase SQL Editor and Run (after applying
-- 20261123000000_proofs.sql).
--
-- Same shape as the other checks here: ONE transaction, throwaway accounts and
-- projects, and a deliberate error at the end whose message is the report. The
-- error rolls everything back, so NOTHING is saved. A red "ERROR: PROOFS REPORT ..."
-- box is the expected result. Every line should end with PASS.
--
-- Requires: 20260928120000_accounts_and_roles.sql,
--           20260929000000_lock_project_tables.sql,
--           20261015010000_project_stage_guard.sql,
--           20261123000000_proofs.sql

do $$
declare
  cust     uuid := '00000000-0000-4000-8000-0000000000a1';
  cust2    uuid := '00000000-0000-4000-8000-0000000000a2';
  staff    uuid := '00000000-0000-4000-8000-0000000000c1';
  fac_usr  uuid := '00000000-0000-4000-8000-0000000000d1';
  fac2_usr uuid := '00000000-0000-4000-8000-0000000000d2';
  fac      uuid := '00000000-0000-4000-8000-0000000000f1';
  fac2     uuid := '00000000-0000-4000-8000-0000000000f2';
  p1       uuid := gen_random_uuid();   -- at Proof, factory 1, owner cust
  p2       uuid := gen_random_uuid();   -- at Approved (not at Proof yet)
  p3       uuid := gen_random_uuid();   -- at Proof but no factory
  p4       uuid := gen_random_uuid();   -- at Proof, factory 1, owner cust2
  n1       text;
  n4       text;
  pr1      public.proofs;
  pr2      public.proofs;
  pr3      public.proofs;
  pr4      public.proofs;
  res      jsonb;
  pst      text;
  report   text := '';
  n        bigint;
  blocked  boolean;
  rows_hit bigint;
begin
  -- ---------- setup (as the database owner) ----------
  insert into auth.users (id, instance_id, aud, role, email, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
  values
    (cust,     '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'proof-test-customer@example.test',  '{}', '{}', now(), now()),
    (cust2,    '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'proof-test-customer2@example.test', '{}', '{}', now(), now()),
    (staff,    '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'proof-test-staff@example.test',     '{}', '{}', now(), now()),
    (fac_usr,  '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'proof-test-factory@example.test',   '{}', '{}', now(), now()),
    (fac2_usr, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated', 'proof-test-factory2@example.test',  '{}', '{}', now(), now());

  insert into public.factories (id, name, active) values (fac, 'Proof test factory 1', true), (fac2, 'Proof test factory 2', true);
  update public.profiles set role = 'dcl_staff' where id = staff;
  update public.profiles set role = 'factory', factory_id = fac  where id = fac_usr;
  update public.profiles set role = 'factory', factory_id = fac2 where id = fac2_usr;

  insert into public.projects (id, title, owner_id, factory_id, status) values
    (p1, 'PROOF test: at proof',          cust,  fac,  'proof'),
    (p2, 'PROOF test: not at proof yet',  cust,  fac,  'approved'),
    (p3, 'PROOF test: no factory',        cust,  null, 'proof'),
    (p4, 'PROOF test: other customer',    cust2, fac,  'proof');
  select project_number into n1 from public.projects where id = p1;
  select project_number into n4 from public.projects where id = p4;

  -- ---------- the factory sends a proof ----------
  perform set_config('request.jwt.claims', json_build_object('sub', fac_usr, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';

  insert into public.proofs (project_id, file_path, file_name, content_type, size_bytes, note)
  values (p1, n1 || '/proofs/box-v1.png', 'box-v1.png', 'image/png', 120000, 'First proof')
  returning * into pr1;
  report := report || E'\nthe factory sends a proof for its own project at the Proof stage: ' || case when pr1.id is not null then 'PASS' else 'FAIL' end;
  report := report || E'\nthe first proof is version 1 and waiting: ' || case when pr1.version = 1 and pr1.status = 'waiting' then 'PASS' else 'FAIL' end;
  report := report || E'\nthe database fills in the factory and who sent it: ' || case when pr1.factory_id = fac and pr1.uploaded_by = fac_usr then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    insert into public.proofs (project_id, file_path, file_name, content_type, size_bytes, status, version, customer_comment)
    values (p1, n1 || '/proofs/forged.png', 'forged.png', 'image/png', 1000, 'approved', 99, 'forged');
  exception when insufficient_privilege then blocked := true;
  end;
  report := report || E'\nthe sender cannot choose the status, version or a customer comment: ' || case when blocked then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    insert into public.proofs (project_id, file_path, file_name, content_type, size_bytes)
    values (p1, 'DCL-OTHER/proofs/box.png', 'box.png', 'image/png', 1000);
  exception when check_violation then blocked := true;
  end;
  report := report || E'\na file outside the project''s own folder is refused: ' || case when blocked then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    insert into public.proofs (project_id, file_path, file_name, content_type, size_bytes)
    values (p1, n1 || '/proofs/run.exe', 'run.exe', 'application/x-msdownload', 1000);
  exception when check_violation then blocked := true;
  end;
  report := report || E'\na file type that is not an image or PDF is refused: ' || case when blocked then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    insert into public.proofs (project_id, file_path, file_name, content_type, size_bytes)
    values (p1, n1 || '/proofs/huge.pdf', 'huge.pdf', 'application/pdf', 99999999);
  exception when check_violation then blocked := true;
  end;
  report := report || E'\na file over 50 MB is refused: ' || case when blocked then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    insert into public.proofs (project_id, file_path, file_name, content_type, size_bytes)
    values (p2, (select project_number from public.projects where id = p2) || '/proofs/early.png', 'early.png', 'image/png', 1000);
  exception when check_violation then blocked := true;
  end;
  report := report || E'\na proof before the project reaches the Proof stage is refused: ' || case when blocked then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    insert into public.proofs (project_id, file_path, file_name, content_type, size_bytes)
    values (p3, (select project_number from public.projects where id = p3) || '/proofs/none.png', 'none.png', 'image/png', 1000);
  exception when check_violation or insufficient_privilege then blocked := true;
  end;
  report := report || E'\na project with no factory cannot have a proof: ' || case when blocked then 'PASS' else 'FAIL' end;

  -- a new proof replaces the one still waiting
  insert into public.proofs (project_id, file_path, file_name, content_type, size_bytes, note)
  values (p1, n1 || '/proofs/box-v2.pdf', 'box-v2.pdf', 'application/pdf', 220000, 'Second proof')
  returning * into pr2;
  report := report || E'\nthe next proof is version 2 and waiting: ' || case when pr2.version = 2 and pr2.status = 'waiting' then 'PASS' else 'FAIL' end;
  execute 'reset role';
  select status into pst from public.proofs where id = pr1.id;
  report := report || E'\nthe earlier waiting proof is marked replaced: ' || case when pst = 'replaced' then 'PASS' else 'FAIL' end;

  -- ---------- another factory ----------
  perform set_config('request.jwt.claims', json_build_object('sub', fac2_usr, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  blocked := false;
  begin
    insert into public.proofs (project_id, file_path, file_name, content_type, size_bytes)
    values (p1, n1 || '/proofs/other.png', 'other.png', 'image/png', 1000);
  exception when insufficient_privilege then blocked := true;
  end;
  report := report || E'\nanother factory cannot send a proof for this project: ' || case when blocked then 'PASS' else 'FAIL' end;
  select count(*) into n from public.proofs;
  report := report || E'\nanother factory sees no proofs of this one: ' || n || ' (want 0) ' || case when n = 0 then 'PASS' else 'FAIL' end;
  execute 'reset role';

  -- ---------- the customer cannot send or edit ----------
  perform set_config('request.jwt.claims', json_build_object('sub', cust, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  blocked := false;
  begin
    insert into public.proofs (project_id, file_path, file_name, content_type, size_bytes)
    values (p1, n1 || '/proofs/mine.png', 'mine.png', 'image/png', 1000);
  exception when insufficient_privilege then blocked := true;
  end;
  report := report || E'\nthe customer cannot send a proof: ' || case when blocked then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    update public.proofs set status = 'approved' where id = pr2.id;
  exception when insufficient_privilege then blocked := true;
  end;
  report := report || E'\nthe customer cannot approve by editing the row: ' || case when blocked then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    delete from public.proofs where id = pr2.id;
  exception when insufficient_privilege then blocked := true;
  end;
  report := report || E'\nthe customer cannot delete a proof: ' || case when blocked then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    perform public.decide_proof(pr2.id, cust, 'approved', null);
  exception when insufficient_privilege then blocked := true;
  end;
  report := report || E'\nthe customer cannot call the decision step directly (only the server can): ' || case when blocked then 'PASS' else 'FAIL' end;
  execute 'reset role';

  -- ---------- editing the row is refused even for the server's own key ----------
  -- From here the check acts as the server (no signed-in person), like the website's server key does.
  perform set_config('request.jwt.claims', '', true);
  blocked := false;
  begin
    update public.proofs set status = 'approved' where id = pr2.id;
  exception when check_violation then blocked := true;
  end;
  report := report || E'\na proof cannot be approved by editing it, even with the server key: ' || case when blocked then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    update public.proofs set file_path = n1 || '/proofs/swapped.png' where id = pr2.id;
  exception when check_violation then blocked := true;
  end;
  report := report || E'\nthe file of a proof cannot be swapped afterwards: ' || case when blocked then 'PASS' else 'FAIL' end;

  -- ---------- the customer's decision (the server calls decide_proof) ----------
  blocked := false;
  begin
    perform public.decide_proof(pr2.id, cust2, 'approved', null);
  exception when insufficient_privilege then blocked := true;
  end;
  report := report || E'\nsomeone who does not own the project cannot decide: ' || case when blocked then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    perform public.decide_proof(pr2.id, cust, 'changes_requested', '   ');
  exception when check_violation then blocked := true;
  end;
  report := report || E'\nasking for changes needs a comment: ' || case when blocked then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    perform public.decide_proof(pr2.id, cust, 'maybe', null);
  exception when check_violation then blocked := true;
  end;
  report := report || E'\na decision must be approved or changes requested: ' || case when blocked then 'PASS' else 'FAIL' end;

  res := public.decide_proof(pr2.id, cust, 'changes_requested', 'Please make the logo bigger.');
  select * into pr2 from public.proofs where id = pr2.id;
  select status into pst from public.projects where id = p1;
  report := report || E'\nasking for changes is saved with the comment and who decided: ' || case when res->>'result' = 'changes_requested' and pr2.status = 'changes_requested' and pr2.customer_comment = 'Please make the logo bigger.' and pr2.decided_by = cust and pr2.decided_at is not null then 'PASS' else 'FAIL' end;
  report := report || E'\nasking for changes keeps the project at Proof: ' || case when pst = 'proof' then 'PASS' else 'FAIL' end;

  res := public.decide_proof(pr2.id, cust, 'approved', null);
  report := report || E'\ndeciding again on a decided proof changes nothing: ' || case when res->>'result' = 'already_changes_requested' then 'PASS' else 'FAIL' end;

  res := public.decide_proof(pr1.id, cust, 'approved', null);
  report := report || E'\na replaced proof cannot be approved: ' || case when res->>'result' = 'already_replaced' then 'PASS' else 'FAIL' end;

  -- the factory sends a corrected proof, and the customer approves it
  perform set_config('request.jwt.claims', json_build_object('sub', fac_usr, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  insert into public.proofs (project_id, file_path, file_name, content_type, size_bytes, note)
  values (p1, n1 || '/proofs/box-v3.png', 'box-v3.png', 'image/png', 130000, 'Logo made bigger')
  returning * into pr3;
  execute 'reset role';
  perform set_config('request.jwt.claims', '', true);
  report := report || E'\nafter a request for changes, the factory can send version 3: ' || case when pr3.version = 3 and pr3.status = 'waiting' then 'PASS' else 'FAIL' end;
  select status into pst from public.proofs where id = pr2.id;
  report := report || E'\nthe proof that asked for changes stays on record as it was: ' || case when pst = 'changes_requested' then 'PASS' else 'FAIL' end;

  res := public.decide_proof(pr3.id, cust, 'approved', null);
  select status into pst from public.projects where id = p1;
  select * into pr3 from public.proofs where id = pr3.id;
  report := report || E'\nthe customer approves the proof: ' || case when res->>'result' = 'approved' and pr3.status = 'approved' and pr3.decided_by = cust then 'PASS' else 'FAIL' end;
  report := report || E'\nan approved proof moves the project from Proof to Production: ' || case when pst = 'production' and (res->>'moved')::boolean then 'PASS' else 'FAIL' end;

  res := public.decide_proof(pr3.id, cust, 'changes_requested', 'Changed my mind');
  select status into pst from public.proofs where id = pr3.id;
  report := report || E'\nan approved proof cannot be changed to asking for changes: ' || case when res->>'result' = 'already_approved' and pst = 'approved' then 'PASS' else 'FAIL' end;
  res := public.decide_proof(pr3.id, cust, 'approved', null);
  report := report || E'\nan approved proof cannot be taken back: ' || case when res->>'result' = 'already_approved' then 'PASS' else 'FAIL' end;

  blocked := false;
  begin
    insert into public.proofs (project_id, file_path, file_name, content_type, size_bytes)
    values (p1, n1 || '/proofs/late.png', 'late.png', 'image/png', 1000);
  exception when check_violation then blocked := true;
  end;
  report := report || E'\nonce in Production, no new proof can be sent: ' || case when blocked then 'PASS' else 'FAIL' end;

  -- a proof on the other customer's project, to test who sees what
  perform set_config('request.jwt.claims', '', true);
  insert into public.proofs (project_id, file_path, file_name, content_type, size_bytes)
  values (p4, n4 || '/proofs/other-customer.png', 'other-customer.png', 'image/png', 1000)
  returning * into pr4;

  -- ---------- who can see what ----------
  perform set_config('request.jwt.claims', json_build_object('sub', cust, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.proofs;
  report := report || E'\nthe customer reads the proofs of their own project only: ' || n || ' (want 3) ' || case when n = 3 then 'PASS' else 'FAIL' end;
  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub', cust2, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.proofs;
  report := report || E'\nanother customer reads only their own: ' || n || ' (want 1) ' || case when n = 1 then 'PASS' else 'FAIL' end;
  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub', fac_usr, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.proofs;
  report := report || E'\nthe factory reads every proof of its own projects: ' || n || ' (want 4) ' || case when n = 4 then 'PASS' else 'FAIL' end;
  execute 'reset role';

  perform set_config('request.jwt.claims', json_build_object('sub', staff, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  select count(*) into n from public.proofs;
  report := report || E'\nthe team reads every proof: ' || n || ' (want 4) ' || case when n = 4 then 'PASS' else 'FAIL' end;
  blocked := false;
  begin
    update public.proofs set status = 'approved' where id = pr4.id;
  exception when insufficient_privilege then blocked := true;
  end;
  report := report || E'\nthe team cannot edit a proof either: ' || case when blocked then 'PASS' else 'FAIL' end;
  execute 'reset role';

  execute 'set local role anon';
  blocked := false;
  begin
    perform count(*) from public.proofs;
  exception when insufficient_privilege then blocked := true;
  end;
  report := report || E'\na signed-out visitor cannot read proofs: ' || case when blocked then 'PASS' else 'FAIL' end;
  execute 'reset role';

  -- ---------- deleting a project removes its proofs ----------
  delete from public.projects where id = p1;
  select count(*) into n from public.proofs where project_id = p1;
  report := report || E'\ndeleting a project removes its proofs: ' || n || ' (want 0) ' || case when n = 0 then 'PASS' else 'FAIL' end;

  -- ---------- report + roll everything back ----------
  raise exception 'PROOFS REPORT (nothing was saved):%', report;
end
$$;
