# The separate test database

Goal: try anything (a full order, a wrong click, a bad upload) without touching real customers, real money or real messages.

The test site is the same code, started with different settings: `npm run dev:test` (port 3001).
It reads **only** `.env.test.local`. It refuses to start if a setting could reach something real.

## One time setup (about 20 minutes, only you can do it)

1. **Make a second Supabase project** (supabase.com, New project, name it `dyecutlab-test`). The free plan is fine.
2. **Export the six starting tables from the live database** (read only, it changes nothing):
   open the LIVE project's SQL editor, paste `export-legacy-baseline.sql`, run it, copy the one cell it prints,
   save it as `supabase/test-database/baseline.sql`. It holds table shapes only, no customer rows.
3. **Build one file of SQL**: `npm run db:build` writes `supabase/test-database/all-in-one.generated.sql`
   (baseline, every migration in order, the storage area). It is not committed.
4. **Run it on the TEST project**: open the TEST project's SQL editor, paste that file, run it. Check you are in the test project first.
5. **Settings**: copy `.env.test.example` to `.env.test.local`, then fill in the test project's URL, publishable (anon) key and
   service role key (Supabase, Project Settings, API) and a `TEST_SEED_PASSWORD` of your own. Never paste these in chat.
6. **Accounts**: `npm run seed:test` creates `admin@`, `staff@`, `factory@` and `customer@example.test`, a test factory and a test margin.
7. **Start it**: `npm run dev:test`, then open http://localhost:3001 (an orange TEST SITE bar shows at the top).

Add `http://localhost:3001/**` to the test project's Authentication, URL Configuration, Redirect URLs so sign in works.

## What the safety check refuses

- the same Supabase project, keys, Square token or Brevo/Sendblue key as the live file
- payments on without Square sandbox
- any Brevo or Sendblue key (the test site sends no email and no texts)
- a site address that is dyecutlab.com
- seed accounts that do not end in `@example.test`, or a short password

Settings that exist only in `.env.local` are blanked for the test site, so nothing real leaks in.
Error alert emails are off on the test site.

## Not proven yet

The build and replay (steps 3 and 4) could not be run here: there is no Postgres on this computer and the live database is off limits.
The first run on a real test project is the proof. If a migration stops on a missing column, add that column to `baseline.sql` and run again on a fresh project.
