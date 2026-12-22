-- =============================================================================
-- Members who did anything in a club can delete their account
--
-- Bug: every join, role change and setting is written to group_audit_log with
-- who did it. That log can never be edited, but deleting an account tried to
-- blank actor_id in it, so the whole deletion was refused. It hit everyone who
-- ever joined or started a club while signed in.
--
-- Fix: the log keeps its entry as written and no longer points at the profile.
-- What stays is an id that leads to nobody once the account is gone (the same
-- as target_id today). Blanking it instead would break the log's fingerprints:
-- actor_id is part of the text that is hashed, and club_log_verify() would say
-- someone tampered with the log.
--
-- Safe to run twice. Merge the app change first: the older app reads names
-- through the link this removes.
-- =============================================================================
alter table public.group_audit_log drop constraint if exists group_audit_log_actor_id_fkey;
comment on column public.group_audit_log.actor_id is
  'Who did it. Deliberately no foreign key: entries are never edited, so after an account is deleted this id points at nobody.';

-- "Download my data" finds rows through foreign keys, so name this one by hand.
create or replace function public.woi_owner_links()
returns table (tbl text, col text, on_delete text)
language sql stable security definer set search_path = public, pg_catalog as $$
  select cl.relname::text, a.attname::text,
         case c.confdeltype when 'c' then 'delete' when 'n' then 'unlink' else 'block' end
  from pg_constraint c
  join pg_class cl on cl.oid = c.conrelid
  join pg_namespace ns on ns.oid = cl.relnamespace and ns.nspname = 'public'
  join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
  where c.contype = 'f'
    and c.confrelid in ('public.profiles'::regclass, to_regclass('auth.users'))
    and (a.attname = any (public.woi_owner_columns()) or (cl.relname = 'profiles' and a.attname = 'id'))
    and not (cl.relname = any (public.woi_export_skip_tables()))
    and not (cl.relname = 'notifications' and a.attname = 'actor_id')
    and cl.relname <> 'group_audit_log'
  union all
  select 'group_audit_log', 'actor_id', 'keep'
  order by 1, 2;
$$;
revoke all on function public.woi_owner_links() from public, anon, authenticated;
