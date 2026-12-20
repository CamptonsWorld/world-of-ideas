-- =============================================================================
-- Business suite for Founder home (admins only)
-- =============================================================================
-- The founder's business tools in one place:
--   * organizations: sponsors, partners, clients, press, investors, nonprofits,
--     schools, government, communities and vendors (with costs and renewals);
--   * contacts: the people at them, how warm, when to follow up, and a
--     do-not-contact switch that blocks logging an outreach email as sent;
--   * deals: one pipeline for sponsors, partners, clients, grants, press and
--     investors, from lead to live. A sponsor can't be agreed or live until it
--     is checked as a good-cause fit;
--   * activity: emails, messages, calls, meetings, notes and stage changes,
--     which together are each contact's timeline and the outreach log;
--   * email templates with {{first_name}}, {{org}} and {{my_name}} gaps.
--     Nothing here sends email: the screen opens the founder's own mail app;
--   * the Library gains contracts, oversight, finance and people documents,
--     with a counterparty, a signed date and a renewal date.
-- Everything is readable and writable by admins only. Moderators and members
-- see none of it.

-- --- 1. Organizations -----------------------------------------------------------
create table public.biz_orgs (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null check (char_length(btrim(name)) between 1 and 120),
  kind               text not null default 'partner' check (kind in (
                       'sponsor', 'partner', 'client', 'press', 'investor', 'nonprofit',
                       'school', 'government', 'community', 'vendor', 'other')),
  status             text not null default 'prospect' check (status in ('prospect', 'active', 'paused', 'past')),
  website            text check (website is null or website ~* '^https://[^\s]+$'),
  cause              text not null default '' check (char_length(cause) <= 200),
  city               text not null default '' check (char_length(city) <= 120),
  monthly_cost_cents integer check (monthly_cost_cents is null or monthly_cost_cents between 0 and 100000000),
  renews_on          date,
  tags               text[] not null default '{}' check (cardinality(tags) <= 12),
  notes              text not null default '' check (char_length(notes) <= 4000),
  created_by         uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index biz_orgs_kind on public.biz_orgs (kind, status);
create unique index biz_orgs_name_unique on public.biz_orgs (lower(btrim(name)));

-- --- 2. Contacts ---------------------------------------------------------------------
create table public.biz_contacts (
  id                uuid primary key default gen_random_uuid(),
  org_id            uuid references public.biz_orgs(id) on delete set null,
  name              text not null check (char_length(btrim(name)) between 1 and 120),
  title             text not null default '' check (char_length(title) <= 120),
  email             text check (email is null or email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  phone             text check (phone is null or char_length(phone) <= 40),
  link              text check (link is null or link ~* '^https://[^\s]+$'),
  how_met           text not null default '' check (char_length(how_met) <= 300),
  warmth            text not null default 'cold' check (warmth in ('cold', 'warm', 'close')),
  do_not_contact    boolean not null default false,
  next_follow_up    date,
  last_contacted_at timestamptz,
  tags              text[] not null default '{}' check (cardinality(tags) <= 12),
  notes             text not null default '' check (char_length(notes) <= 4000),
  created_by        uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index biz_contacts_org on public.biz_contacts (org_id);
create index biz_contacts_follow_up on public.biz_contacts (next_follow_up) where next_follow_up is not null;

-- --- 3. Deals (one pipeline) -----------------------------------------------------------
create table public.biz_deals (
  id               uuid primary key default gen_random_uuid(),
  kind             text not null check (kind in ('sponsor', 'partner', 'client', 'grant', 'press', 'investor', 'other')),
  title            text not null check (char_length(btrim(title)) between 1 and 140),
  org_id           uuid references public.biz_orgs(id) on delete set null,
  contact_id       uuid references public.biz_contacts(id) on delete set null,
  stage            text not null default 'lead' check (stage in ('lead', 'contacted', 'talking', 'proposal', 'agreed', 'live', 'done', 'lost')),
  value_cents      bigint check (value_cents is null or value_cents between 0 and 100000000000),
  cadence          text not null default 'one_time' check (cadence in ('one_time', 'monthly', 'yearly')),
  next_step        text not null default '' check (char_length(next_step) <= 300),
  next_step_due    date,
  fit              text not null default 'unchecked' check (fit in ('unchecked', 'fits', 'does_not_fit')),
  fit_note         text not null default '' check (char_length(fit_note) <= 500),
  lost_reason      text not null default '' check (char_length(lost_reason) <= 300),
  notes            text not null default '' check (char_length(notes) <= 4000),
  stage_changed_at timestamptz not null default now(),
  closed_at        timestamptz,
  created_by       uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create index biz_deals_stage on public.biz_deals (kind, stage);
create index biz_deals_org on public.biz_deals (org_id);
create index biz_deals_due on public.biz_deals (next_step_due) where next_step_due is not null;

-- --- 4. Activity: outreach log and timelines --------------------------------------------
create table public.biz_activity (
  id           uuid primary key default gen_random_uuid(),
  kind         text not null check (kind in ('email', 'message', 'call', 'meeting', 'note', 'stage')),
  direction    text check (direction is null or direction in ('out', 'in')),
  status       text check (status is null or status in ('draft', 'sent', 'replied', 'no_reply', 'done')),
  org_id       uuid references public.biz_orgs(id) on delete set null,
  contact_id   uuid references public.biz_contacts(id) on delete cascade,
  deal_id      uuid references public.biz_deals(id) on delete set null,
  subject      text not null default '' check (char_length(subject) <= 200),
  body         text not null default '' check (char_length(body) <= 10000),
  template_key text,
  happened_at  timestamptz not null default now(),
  follow_up_on date,
  created_by   uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  constraint biz_activity_has_subject check (kind = 'stage' or org_id is not null or contact_id is not null or deal_id is not null)
);
create index biz_activity_contact on public.biz_activity (contact_id, happened_at desc);
create index biz_activity_org on public.biz_activity (org_id, happened_at desc);
create index biz_activity_deal on public.biz_activity (deal_id, happened_at desc);
create index biz_activity_recent on public.biz_activity (happened_at desc);

-- --- 5. Email templates ----------------------------------------------------------------
create table public.biz_templates (
  key        text primary key check (key ~ '^[a-z][a-z0-9_]{1,39}$'),
  name       text not null check (char_length(btrim(name)) between 1 and 80),
  purpose    text not null default 'other' check (purpose in ('sponsor', 'partner', 'client', 'press', 'investor', 'follow_up', 'thanks', 'other')),
  subject    text not null default '' check (char_length(subject) <= 200),
  body       text not null default '' check (char_length(body) <= 6000),
  sort       integer not null default 100,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

-- --- 6. Admins only --------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['biz_orgs', 'biz_contacts', 'biz_deals', 'biz_activity', 'biz_templates'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.woi_is_admin(auth.uid()))', t || '_admin_read', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.woi_is_admin(auth.uid()))', t || '_admin_insert', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.woi_is_admin(auth.uid())) with check (public.woi_is_admin(auth.uid()))', t || '_admin_update', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.woi_is_admin(auth.uid()))', t || '_admin_delete', t);
    execute format('revoke all on public.%I from anon', t);
    execute format('create trigger %I before update on public.%I for each row execute function public.woi_touch_updated_at()', t || '_touch', t);
  end loop;
end $$;

-- --- 7. Rules ----------------------------------------------------------------------------
-- Stages: the date a deal moved, when it closed, and the sponsor fit gate.
create function public.woi_biz_deal_rules()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.kind = 'sponsor' and new.stage in ('agreed', 'live') and new.fit <> 'fits' then
    raise exception 'Check that this sponsor fits first: a good cause, and nothing political, crypto, gambling, MLM, payday loans or weight-loss claims.';
  end if;
  if tg_op = 'INSERT' or new.stage is distinct from old.stage then
    new.stage_changed_at := now();
    if new.stage in ('done', 'lost') then
      new.closed_at := coalesce(new.closed_at, now());
    else
      new.closed_at := null;
    end if;
  end if;
  return new;
end $$;
create trigger biz_deals_rules before insert or update on public.biz_deals
  for each row execute function public.woi_biz_deal_rules();

create function public.woi_biz_deal_log()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' or new.stage is distinct from old.stage then
    insert into public.biz_activity (kind, org_id, contact_id, deal_id, subject, created_by)
    values ('stage', new.org_id, new.contact_id, new.id,
            case when tg_op = 'INSERT' then 'New deal: ' || new.title || ' (' || new.stage || ')'
                 else new.title || ': ' || old.stage || ' to ' || new.stage end,
            auth.uid());
  end if;
  return new;
end $$;
create trigger biz_deals_log after insert or update on public.biz_deals
  for each row execute function public.woi_biz_deal_log();

-- Outreach: never log a message as sent to someone who asked not to be
-- contacted, and keep each contact's "last contacted" date current.
create function public.woi_biz_activity_rules()
returns trigger language plpgsql set search_path = public as $$
declare v_name text; v_stop boolean;
begin
  if new.kind in ('email', 'message') and new.direction is null then new.direction := 'out'; end if;
  if new.kind in ('email', 'message') and new.status is null then new.status := 'sent'; end if;
  if new.contact_id is not null and new.org_id is null then
    select org_id into new.org_id from public.biz_contacts where id = new.contact_id;
  end if;
  if new.kind in ('email', 'message', 'call', 'meeting') and new.direction is distinct from 'in'
     and new.status is distinct from 'draft' and new.contact_id is not null then
    select name, do_not_contact into v_name, v_stop from public.biz_contacts where id = new.contact_id;
    if v_stop and (tg_op = 'INSERT' or old.status is not distinct from 'draft' or old.contact_id is distinct from new.contact_id) then
      raise exception '% asked not to be contacted. Turn that off on their card only if they asked you to.', v_name;
    end if;
  end if;
  return new;
end $$;
create trigger biz_activity_rules before insert or update on public.biz_activity
  for each row execute function public.woi_biz_activity_rules();

create function public.woi_biz_activity_touch()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.contact_id is not null and new.kind in ('email', 'message', 'call', 'meeting')
     and new.status is distinct from 'draft' then
    update public.biz_contacts
       set last_contacted_at = greatest(coalesce(last_contacted_at, new.happened_at), new.happened_at)
     where id = new.contact_id;
  end if;
  return new;
end $$;
create trigger biz_activity_last_contacted after insert or update on public.biz_activity
  for each row execute function public.woi_biz_activity_touch();

revoke execute on function public.woi_biz_deal_rules() from public, anon, authenticated;
revoke execute on function public.woi_biz_deal_log() from public, anon, authenticated;
revoke execute on function public.woi_biz_activity_rules() from public, anon, authenticated;
revoke execute on function public.woi_biz_activity_touch() from public, anon, authenticated;

-- --- 8. Library: business documents ---------------------------------------------------------
alter table public.founder_library drop constraint if exists founder_library_section_check;
alter table public.founder_library add constraint founder_library_section_check
  check (section in ('legal', 'contracts', 'oversight', 'finance', 'people', 'safety', 'fund', 'brand', 'product', 'launch'));
alter table public.founder_library drop constraint if exists founder_library_status_check;
alter table public.founder_library add constraint founder_library_status_check
  check (status in ('draft', 'lawyer_review', 'signed', 'live', 'reference', 'expired'));
alter table public.founder_library
  add column org_id    uuid references public.biz_orgs(id) on delete set null,
  add column signed_on date,
  add column renews_on date;

-- The founder runbooks moved to the private staff-tools repository.
update public.founder_library set location = 'Staff tools repo: docs/FOUNDER.md' where location = 'docs/FOUNDER.md';

insert into public.founder_library (section, title, status, location, summary, sort) values
  ('oversight', 'Contingency checklist', 'live', 'Founder home, Oversight tab',
   'Access reviews, two-step sign-in, key rotation, backup restores, DNS, drills. Each check comes due again on its own.', 5),
  ('oversight', 'Founder home runbook', 'reference', 'Staff tools repo: docs/FOUNDER_HOME.md',
   'Every Founder home tab, the release waves, emergency switches, Team and Oversight.', 6);

-- --- 9. Starting data ------------------------------------------------------------------------
-- The services World of Ideas runs on. Costs and renewal dates are left for
-- the founder to fill in.
insert into public.biz_orgs (name, kind, status, website, cause, notes, created_by) values
  ('Vercel', 'vendor', 'active', 'https://vercel.com', 'Hosting', 'Hosts worldofideas.earth. Hobby plan today; a paid plan is needed before selling anything.', null),
  ('Supabase', 'vendor', 'active', 'https://supabase.com', 'Database and sign-in', 'Postgres, sign-in, storage and scheduled jobs.', null),
  ('Porkbun', 'vendor', 'active', 'https://porkbun.com', 'Domain', 'Registrar for worldofideas.earth. Keep auto-renew on.', null),
  ('GitHub', 'vendor', 'active', 'https://github.com', 'Code', 'The public app repository and the private staff-tools repository.', null),
  ('Anthropic', 'vendor', 'prospect', 'https://www.anthropic.com', 'Claude API', 'Off until the API key is added to Supabase secrets. Monthly cap set in AI spend.', null),
  ('Resend', 'vendor', 'prospect', 'https://resend.com', 'Email delivery', 'Sends the weekly digest email once it is switched on.', null);

insert into public.biz_templates (key, name, purpose, subject, body, sort) values
  ('sponsor_intro', 'Sponsor: first note', 'sponsor',
   'A good-cause sponsor spot on World of Ideas',
   'Hi {{first_name}},

I run World of Ideas, where people post ideas to fix real problems and team up to make them happen. {{org}} does the kind of good our members care about.

We are opening a small number of sponsor spots for good causes: a clearly labeled card with your link or product, shown beside related ideas and missions. No ads for anything political, crypto or gambling, and we review every sponsor first.

Would you be open to a 15-minute call next week?

{{my_name}}
World of Ideas, https://worldofideas.earth', 10),
  ('partner_intro', 'Partner: first note', 'partner',
   'Working together on {{org}}''s mission',
   'Hi {{first_name}},

I''m {{my_name}}, founder of World of Ideas (https://worldofideas.earth). Members post ideas for their towns and the planet, then form clubs and missions to do them.

{{org}} already does this work on the ground. I''d love to see if our members could help: volunteers for your events, ideas from your community, or a club page for your team.

Could we talk for 20 minutes?

{{my_name}}', 20),
  ('client_intro', 'Client: project note', 'client',
   'Your project with World of Ideas',
   'Hi {{first_name}},

Thanks for talking with me about {{org}}''s project. Here is what I heard, what we would do, and the next step.

What you need:
What we would do:
Timing:
Next step:

{{my_name}}', 30),
  ('press_pitch', 'Press: story pitch', 'press',
   'A story: neighbors turning ideas into finished projects',
   'Hi {{first_name}},

World of Ideas is a free place where people post ideas to fix real problems and team up to make them happen, with every finished project shown on a public map.

I think your readers would like one of these stories. I can share numbers, photos and the people behind them.

{{my_name}}
https://worldofideas.earth', 40),
  ('investor_intro', 'Backer: first note', 'investor',
   'World of Ideas: early backers',
   'Hi {{first_name}},

I''m building World of Ideas, a place where people turn ideas for their town and the planet into finished projects. I''m keeping a short list of people who may want to back it early with money, services or introductions.

Nothing is being offered yet. If you''d like to hear more when the time comes, reply and I''ll keep you posted.

{{my_name}}', 50),
  ('follow_up', 'Follow-up', 'follow_up',
   'Following up',
   'Hi {{first_name}},

Just bringing this back to the top of your inbox. Happy to answer any questions, or to send a short write-up instead of a call.

{{my_name}}', 60),
  ('thanks', 'Thank you', 'thanks',
   'Thank you',
   'Hi {{first_name}},

Thank you for your time and for what {{org}} is doing. I''ll send the next step by the end of the week.

{{my_name}}', 70);

-- --- 10. Overview -----------------------------------------------------------------------------
create function public.woi_require_admin_biz()
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not public.woi_is_admin(auth.uid()) then raise exception 'forbidden: admins only'; end if;
end $$;
revoke execute on function public.woi_require_admin_biz() from public, anon, authenticated;

create function public.business_counts()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_today date := (now() at time zone 'America/Phoenix')::date;
begin
  perform public.woi_require_admin_biz();
  return jsonb_build_object(
    'due', (select count(*) from public.biz_contacts where next_follow_up <= v_today and not do_not_contact)
         + (select count(*) from public.biz_deals where next_step_due <= v_today and stage not in ('done', 'lost'))
         + (select count(*) from public.biz_activity where follow_up_on <= v_today and status in ('sent', 'no_reply')),
    'renewals_soon', (select count(*) from public.biz_orgs where renews_on between v_today and v_today + 30 and status <> 'past')
                   + (select count(*) from public.founder_library where renews_on between v_today and v_today + 30 and status <> 'expired')
  );
end $$;

create function public.business_overview()
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_today date := (now() at time zone 'America/Phoenix')::date;
begin
  perform public.woi_require_admin_biz();
  return jsonb_build_object(
    'today', v_today,
    'totals', jsonb_build_object(
      'orgs', (select count(*) from public.biz_orgs where kind <> 'vendor'),
      'contacts', (select count(*) from public.biz_contacts),
      'open_deals', (select count(*) from public.biz_deals where stage not in ('done', 'lost')),
      'open_value_cents', (select coalesce(sum(value_cents), 0) from public.biz_deals where stage not in ('done', 'lost')),
      'live_value_cents', (select coalesce(sum(value_cents), 0) from public.biz_deals where stage in ('agreed', 'live')),
      'monthly_costs_cents', (select coalesce(sum(monthly_cost_cents), 0) from public.biz_orgs where kind = 'vendor' and status = 'active'),
      'emails_30d', (select count(*) from public.biz_activity where kind in ('email', 'message') and direction = 'out' and status <> 'draft' and happened_at > now() - interval '30 days'),
      'replies_30d', (select count(*) from public.biz_activity where kind in ('email', 'message') and (direction = 'in' or status = 'replied') and happened_at > now() - interval '30 days')
    ),
    'pipeline', coalesce((
      select jsonb_agg(jsonb_build_object('kind', kind, 'stage', stage, 'n', n, 'value_cents', v) order by kind, stage)
        from (select kind, stage, count(*) n, coalesce(sum(value_cents), 0) v from public.biz_deals group by kind, stage) s
    ), '[]'::jsonb),
    'follow_ups', coalesce((
      select jsonb_agg(f order by f->>'due', f->>'title') from (
        select jsonb_build_object('type', 'contact', 'id', c.id, 'contact_id', c.id, 'title', 'Follow up with ' || c.name,
                                  'detail', coalesce(o.name, ''), 'due', c.next_follow_up, 'overdue', c.next_follow_up < v_today) f
          from public.biz_contacts c left join public.biz_orgs o on o.id = c.org_id
         where c.next_follow_up <= v_today + 7 and not c.do_not_contact
        union all
        select jsonb_build_object('type', 'deal', 'id', d.id, 'deal_id', d.id, 'contact_id', d.contact_id,
                                  'title', coalesce(nullif(d.next_step, ''), 'Next step') || ': ' || d.title,
                                  'detail', coalesce(o.name, ''), 'due', d.next_step_due, 'overdue', d.next_step_due < v_today)
          from public.biz_deals d left join public.biz_orgs o on o.id = d.org_id
         where d.next_step_due <= v_today + 7 and d.stage not in ('done', 'lost')
        union all
        select jsonb_build_object('type', 'email', 'id', a.id, 'contact_id', a.contact_id,
                                  'title', 'No reply yet: ' || coalesce(nullif(a.subject, ''), 'your message'),
                                  'detail', coalesce(c.name, o.name, ''), 'due', a.follow_up_on, 'overdue', a.follow_up_on < v_today)
          from public.biz_activity a
          left join public.biz_contacts c on c.id = a.contact_id
          left join public.biz_orgs o on o.id = a.org_id
         where a.follow_up_on <= v_today + 7 and a.status in ('sent', 'no_reply')
      ) x
    ), '[]'::jsonb),
    'renewals', coalesce((
      select jsonb_agg(r order by r->>'renews_on') from (
        select jsonb_build_object('type', 'vendor', 'id', id, 'name', name, 'renews_on', renews_on, 'monthly_cost_cents', monthly_cost_cents) r
          from public.biz_orgs where renews_on <= v_today + 60 and status <> 'past'
        union all
        select jsonb_build_object('type', 'document', 'id', id, 'name', title, 'renews_on', renews_on, 'monthly_cost_cents', null)
          from public.founder_library where renews_on <= v_today + 60 and status <> 'expired'
      ) y
    ), '[]'::jsonb),
    'documents', jsonb_build_object(
      'lawyer_review', (select count(*) from public.founder_library where status = 'lawyer_review'),
      'legal_drafts', (select count(*) from public.founder_library where section = 'legal' and status = 'draft'),
      'contracts', (select count(*) from public.founder_library where section = 'contracts' and status in ('signed', 'live'))
    ),
    'recent', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.kind, 'direction', a.direction, 'status', a.status,
                                          'subject', a.subject, 'at', a.happened_at, 'contact', c.name, 'org', o.name,
                                          'contact_id', a.contact_id, 'deal_id', a.deal_id) order by a.happened_at desc)
        from (select * from public.biz_activity order by happened_at desc limit 15) a
        left join public.biz_contacts c on c.id = a.contact_id
        left join public.biz_orgs o on o.id = a.org_id
    ), '[]'::jsonb)
  );
end $$;

revoke execute on function public.business_counts() from public, anon;
revoke execute on function public.business_overview() from public, anon;
grant execute on function public.business_counts() to authenticated, service_role;
grant execute on function public.business_overview() to authenticated, service_role;
