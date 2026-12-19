-- One-off, run once on the original project (ntugltfyugwnnelihsgo) before the
-- initial_schema migration. It does not delete anything.
--
-- The project's February 2026 schema was built by hand in the dashboard. This
-- moves every one of its tables, views, functions and types out of "public"
-- into the schema legacy_feb2026, with their data, so the rebuilt schema can
-- be created cleanly. The old signup triggers on auth.users and the old
-- storage policies are dropped, and their definitions are kept in
-- legacy_feb2026._retired_objects so they could be put back.
--
-- To undo before anything new is written: drop the new public objects and
-- move everything in legacy_feb2026 back with "alter ... set schema public".

create schema legacy_feb2026;

create table legacy_feb2026._retired_objects (
  kind       text not null,
  name       text not null,
  definition text,
  retired_at timestamptz not null default now()
);

insert into legacy_feb2026._retired_objects (kind, name, definition)
select 'auth.users trigger', t.tgname, pg_get_triggerdef(t.oid)
from pg_trigger t
where t.tgrelid = 'auth.users'::regclass and not t.tgisinternal;

insert into legacy_feb2026._retired_objects (kind, name, definition)
select 'storage.objects policy', p.policyname,
       format('create policy %I on storage.objects as %s for %s to %s%s%s',
              p.policyname, p.permissive, p.cmd, array_to_string(p.roles, ', '),
              case when p.qual is not null then ' using (' || p.qual || ')' else '' end,
              case when p.with_check is not null then ' with check (' || p.with_check || ')' else '' end)
from pg_policies p
where p.schemaname = 'storage' and p.tablename = 'objects';

do $$
declare
  r record;
begin
  for r in select t.tgname from pg_trigger t
           where t.tgrelid = 'auth.users'::regclass and not t.tgisinternal loop
    execute format('drop trigger %I on auth.users', r.tgname);
  end loop;

  for r in select p.policyname from pg_policies p
           where p.schemaname = 'storage' and p.tablename = 'objects' loop
    execute format('drop policy %I on storage.objects', r.policyname);
  end loop;

  -- Tables, views, materialized views (sequences owned by a table move with it).
  for r in select c.relname, c.relkind
           from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f')
             and not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype = 'e') loop
    execute format('alter %s public.%I set schema legacy_feb2026',
                   case r.relkind when 'v' then 'view' when 'm' then 'materialized view'
                                  when 'f' then 'foreign table' else 'table' end,
                   r.relname);
  end loop;

  -- Free-standing sequences.
  for r in select c.relname
           from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relkind = 'S'
             and not exists (select 1 from pg_depend d where d.objid = c.oid and d.deptype in ('a', 'i', 'e')) loop
    execute format('alter sequence public.%I set schema legacy_feb2026', r.relname);
  end loop;

  -- Functions and procedures (not ones that belong to an extension).
  for r in select p.oid, p.prokind
           from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public'
             and not exists (select 1 from pg_depend d where d.objid = p.oid and d.deptype = 'e') loop
    execute format('alter %s %s set schema legacy_feb2026',
                   case r.prokind when 'p' then 'procedure' when 'a' then 'aggregate' else 'function' end,
                   r.oid::regprocedure);
  end loop;

  -- Enums, domains and stand-alone composite types.
  for r in select t.typname, t.typtype
           from pg_type t join pg_namespace n on n.oid = t.typnamespace
           where n.nspname = 'public'
             and (t.typtype in ('e', 'd')
                  or (t.typtype = 'c' and (select c.relkind from pg_class c where c.oid = t.typrelid) = 'c'))
             and not exists (select 1 from pg_depend d where d.objid = t.oid and d.deptype = 'e') loop
    execute format('alter %s public.%I set schema legacy_feb2026',
                   case r.typtype when 'd' then 'domain' else 'type' end, r.typname);
  end loop;
end $$;

-- The API never exposes this schema; keep it closed to browser roles too.
revoke all on schema legacy_feb2026 from public;
do $$ begin
  execute 'revoke all on schema legacy_feb2026 from anon, authenticated';
exception when undefined_object then null;
end $$;
