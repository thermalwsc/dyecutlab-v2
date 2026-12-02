-- =========================================================
-- export-legacy-baseline.sql
-- DYE CUT LAB — READ ONLY. Run it on the LIVE database (SQL editor) to get the starting tables.
-- =========================================================
-- Why: six tables were made by hand before the migration files started, so no file creates them:
--   clients, projects, project_files, project_messages, project_file_analyses, project_file_preflights
-- (plus the project number counter). A brand new test database needs them first.
--
-- This script only READS (it is one SELECT). It changes nothing.
-- It prints ONE cell of SQL. Copy that whole cell and save it as
--   supabase/test-database/baseline.sql
-- Nothing in it is customer data: it is table shapes only, no rows.
--
-- What it covers: columns, defaults, not null, primary keys, unique, check, and links between these
-- tables or to auth.users, the number counter, and any custom types the columns use.
-- What it does not: indexes, row security and triggers. The migration files add those (and they are
-- written to run on top of these tables). If a migration then fails on a missing column, add the
-- column to baseline.sql and run again.

with legacy(name) as (
  values ('clients'), ('projects'), ('project_files'), ('project_messages'),
         ('project_file_analyses'), ('project_file_preflights')
),
present as (
  select l.name, c.oid
  from legacy l
  join pg_class c on c.relname = l.name and c.relkind = 'r'
  join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
),
enums as (
  select distinct t.oid, t.typname
  from present p
  join pg_attribute a on a.attrelid = p.oid and a.attnum > 0 and not a.attisdropped
  join pg_type t on t.oid = a.atttypid
  join pg_namespace tn on tn.oid = t.typnamespace and tn.nspname = 'public'
  where t.typtype = 'e'
),
enum_sql as (
  select 10 as part, e.typname as sort_key,
         format('do $$ begin create type public.%I as enum (%s); exception when duplicate_object then null; end $$;',
                e.typname,
                (select string_agg(quote_literal(v.enumlabel), ', ' order by v.enumsortorder)
                   from pg_enum v where v.enumtypid = e.oid)) as ddl
  from enums e
),
seq_sql as (
  select 20 as part, s.relname as sort_key,
         format('create sequence if not exists public.%I;', s.relname) as ddl
  from pg_class s
  join pg_namespace n on n.oid = s.relnamespace and n.nspname = 'public'
  where s.relkind = 'S' and s.relname = 'project_number_seq'
),
table_sql as (
  select 30 as part, p.name as sort_key,
         format(E'create table if not exists public.%I (\n%s\n);', p.name,
           (select string_agg(
              format('  %I %s%s%s', a.attname, format_type(a.atttypid, a.atttypmod),
                     case when a.attnotnull then ' not null' else '' end,
                     case when d.adbin is not null then ' default ' || pg_get_expr(d.adbin, d.adrelid) else '' end),
              E',\n' order by a.attnum)
            from pg_attribute a
            left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
            where a.attrelid = p.oid and a.attnum > 0 and not a.attisdropped)) as ddl
  from present p
),
constraint_sql as (
  -- Primary keys, unique and check constraints first, then links, so the order of the tables never matters.
  select case k.contype when 'p' then 40 when 'u' then 41 else 42 end as part,
         p.name || '.' || k.conname as sort_key,
         format('do $$ begin alter table public.%I add constraint %I %s; exception when duplicate_object or duplicate_table then null; end $$;',
                p.name, k.conname, pg_get_constraintdef(k.oid)) as ddl
  from present p
  join pg_constraint k on k.conrelid = p.oid and k.contype in ('p', 'u', 'c')
),
link_sql as (
  select 50 as part, p.name || '.' || k.conname as sort_key,
         format('do $$ begin alter table public.%I add constraint %I %s; exception when duplicate_object then null; end $$;',
                p.name, k.conname, pg_get_constraintdef(k.oid)) as ddl
  from present p
  join pg_constraint k on k.conrelid = p.oid and k.contype = 'f'
  where k.confrelid in (select oid from present)
     or k.confrelid = 'auth.users'::regclass
),
skipped_links as (
  -- Links to anything else are listed as a comment so nothing is lost silently.
  select 60 as part, p.name || '.' || k.conname as sort_key,
         format('-- NOT COPIED (links to a table outside this set): %s.%s %s', p.name, k.conname, pg_get_constraintdef(k.oid)) as ddl
  from present p
  join pg_constraint k on k.conrelid = p.oid and k.contype = 'f'
  where k.confrelid not in (select oid from present)
    and k.confrelid <> 'auth.users'::regclass
),
missing as (
  select 0 as part, l.name as sort_key,
         format('-- WARNING: public.%s was not found on this database', l.name) as ddl
  from legacy l where l.name not in (select name from present)
),
everything as (
  select * from missing
  union all select * from enum_sql
  union all select * from seq_sql
  union all select * from table_sql
  union all select * from constraint_sql
  union all select * from link_sql
  union all select * from skipped_links
)
select E'-- baseline.sql: the six starting tables, exported from the live database (shapes only, no rows)\n'
       || E'create extension if not exists pgcrypto;\n\n'
       || string_agg(ddl, E'\n\n' order by part, sort_key) as baseline_sql
from everything;
