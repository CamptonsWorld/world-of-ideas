-- =============================================================================
-- Sign-ups and applications, legit checks on team offers, and the scale plan.
--
--   1. site_forms: forms the founder makes (work with us, waitlists, programs),
--      each with its own questions, opened and closed from Founder home
--   2. form_responses: one row per answer. Members see their own (never the
--      staff note); admins see all of them.
--   3. What members do: forms_open, form_submit, form_withdraw, my_form_responses
--   4. What admins do: forms_admin_overview, form_decide, save_form, delete_form,
--      form_notify (tell everyone on a list) and form_response_to_contact
--      (adds the person to the Business tab)
--   5. Team offers: legit checks (team_applications.vetting, team_vet,
--      team_offer_vetting) so the founder can tell a real offer from a fake one
--   6. founder_scale_plan(): members, staffing, response times, checks, waiting
--      work and what each wave unlocks, for the Scale tab. The launch gate
--      numbers themselves come from launch_gate_scorecard() (launch analytics).
--
-- Rules this file keeps:
--   * Sending a form needs a signed-in account: there is no anonymous write,
--     so no spam path until a captcha is set up. Read-only mode stops answers.
--   * Answers are checked here against the form's own questions; unknown
--     answers are dropped.
--   * Machines flag, people decide: the legit checks only show signals. An
--     admin decides every offer and every answer. Nothing is auto-declined.
--   * The new page sits behind the signup_forms switch, which starts at
--     "staff" so admins can try it before turning it on.
--   * Nothing here takes or promises money.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Forms
-- -----------------------------------------------------------------------------
create table public.site_forms (
  key              text primary key check (key ~ '^[a-z][a-z0-9_]{1,39}$'),
  title            text not null check (char_length(btrim(title)) between 2 and 100),
  summary          text not null default '' check (char_length(summary) <= 600),
  kind             text not null default 'application' check (kind in ('signup', 'application', 'interest', 'feedback')),
  status           text not null default 'draft' check (status in ('draft', 'open', 'closed')),
  fields           jsonb not null default '[]'::jsonb check (jsonb_typeof(fields) = 'array' and jsonb_array_length(fields) <= 25),
  thanks           text not null default '' check (char_length(thanks) <= 400),
  adults_only      boolean not null default false,
  min_account_days integer not null default 0 check (min_account_days between 0 and 365),
  one_per_person   boolean not null default true,
  closes_at        timestamptz,
  opens_with       text references public.launch_milestones(key) on delete set null,
  routes_to        text not null default 'none' check (routes_to in ('none', 'business', 'team')),
  sort             integer not null default 100,
  created_by       uuid default auth.uid() references public.profiles(id) on delete set null,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
alter table public.site_forms enable row level security;
-- Open forms are public, like the team list. Drafts and closed forms are for admins.
create policy site_forms_read on public.site_forms for select
  using (status = 'open' or public.woi_is_admin(auth.uid()));
revoke insert, update, delete on public.site_forms from anon, authenticated;
create trigger site_forms_touch before update on public.site_forms
for each row execute function public.woi_touch_updated_at();

create table public.form_responses (
  id          uuid primary key default gen_random_uuid(),
  form_key    text not null references public.site_forms(key) on delete cascade,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  answers     jsonb not null default '{}'::jsonb check (jsonb_typeof(answers) = 'object'),
  status      text not null default 'new' check (status in ('new', 'reviewing', 'accepted', 'declined', 'spam', 'withdrawn')),
  staff_note  text check (char_length(staff_note) <= 2000),
  reply       text check (char_length(reply) <= 1000),
  contact_id  uuid references public.biz_contacts(id) on delete set null,
  decided_by  uuid references public.profiles(id) on delete set null,
  decided_at  timestamptz,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create index form_responses_form on public.form_responses (form_key, created_at desc);
create index form_responses_user on public.form_responses (user_id, created_at desc);
create index form_responses_open on public.form_responses (created_at) where status in ('new', 'reviewing');
alter table public.form_responses enable row level security;
-- Admins read them here; people read their own through my_form_responses(),
-- which leaves out the staff note.
create policy form_responses_admin_read on public.form_responses for select to authenticated
  using (public.woi_is_admin(auth.uid()));
revoke insert, update, delete on public.form_responses from anon, authenticated;
create trigger form_responses_touch before update on public.form_responses
for each row execute function public.woi_touch_updated_at();
create trigger woi_site_write_guard_other before insert on public.form_responses
for each row execute function public.woi_site_write_guard('other');

-- The page switch. "staff" lets admins and moderators try it first.
insert into public.feature_flags (key, label, description, state, sort) values
  ('signup_forms', 'Sign-ups and applications', 'One page for every form: work with us, waitlists and programs.', 'staff', 15)
on conflict (key) do nothing;

-- Is this list of questions well formed? Returns what is wrong, or null.
create function public.woi_form_fields_problem(p_fields jsonb)
returns text language plpgsql immutable set search_path = public as $$
declare f jsonb; v_keys text[] := '{}'; v_key text; v_type text; o jsonb;
begin
  if p_fields is null or jsonb_typeof(p_fields) <> 'array' then return 'Questions must be a list.'; end if;
  if jsonb_array_length(p_fields) = 0 then return 'Add at least one question.'; end if;
  if jsonb_array_length(p_fields) > 25 then return 'A form can have up to 25 questions.'; end if;
  for f in select * from jsonb_array_elements(p_fields) loop
    if jsonb_typeof(f) <> 'object' then return 'Each question must be an object.'; end if;
    v_key := f->>'key'; v_type := f->>'type';
    if v_key is null or v_key !~ '^[a-z][a-z0-9_]{0,39}$' then return format('Question key "%s" must be short lowercase words joined by _.', coalesce(v_key, '')); end if;
    if v_key = any(v_keys) then return format('Two questions share the key "%s".', v_key); end if;
    v_keys := array_append(v_keys, v_key);
    if char_length(btrim(coalesce(f->>'label', ''))) not between 1 and 200 then return format('Question "%s" needs a label under 200 characters.', v_key); end if;
    if char_length(coalesce(f->>'help', '')) > 300 then return format('The help text on "%s" is too long.', v_key); end if;
    if v_type is null or v_type not in ('short', 'long', 'email', 'link', 'number', 'choice', 'choices', 'yes_no', 'date') then
      return format('Question "%s" has an unknown type.', v_key);
    end if;
    if f ? 'required' and jsonb_typeof(f->'required') <> 'boolean' then return format('"required" on "%s" must be true or false.', v_key); end if;
    if f ? 'max' and (jsonb_typeof(f->'max') <> 'number' or (f->>'max')::numeric not between 1 and 5000) then
      return format('"max" on "%s" must be a number from 1 to 5000.', v_key);
    end if;
    if v_type in ('choice', 'choices') then
      if jsonb_typeof(f->'options') is distinct from 'array' or jsonb_array_length(f->'options') not between 2 and 20 then
        return format('Question "%s" needs 2 to 20 options.', v_key);
      end if;
      for o in select * from jsonb_array_elements(f->'options') loop
        if jsonb_typeof(o) <> 'string' or char_length(btrim(o #>> '{}')) not between 1 and 100 then
          return format('Each option on "%s" must be text under 100 characters.', v_key);
        end if;
      end loop;
    end if;
  end loop;
  return null;
end $$;

alter table public.site_forms add constraint site_forms_fields_ok check (public.woi_form_fields_problem(fields) is null);

-- -----------------------------------------------------------------------------
-- 2. Starting forms (the founder edits, opens or closes them from Founder home)
-- -----------------------------------------------------------------------------
insert into public.site_forms (key, title, summary, kind, status, fields, thanks, adults_only, routes_to, opens_with, sort) values
  ('work_with_us', 'Work with World of Ideas',
   'For businesses, nonprofits, schools, cities and press. Sponsors are checked first: a good cause, and no political ads, crypto, gambling, MLM, payday loans or weight-loss claims. Nothing is paid through the site yet.',
   'interest', 'open',
   '[{"key":"your_name","label":"Your name","type":"short","required":true,"max":120},
     {"key":"organization","label":"Organization or group","type":"short","required":true,"max":120},
     {"key":"org_kind","label":"What kind of organization","type":"choice","required":true,
      "options":["A business that wants to sponsor","Nonprofit or charity","School or library","City or government","Press or media","Something else"]},
     {"key":"interest","label":"What you have in mind","type":"choices","required":true,
      "options":["Sponsor a cleanup, mission or event","Partner on a program","Work with builders from World of Ideas","Write or talk about World of Ideas","Something else"]},
     {"key":"website","label":"Website","type":"link","help":"Starts with https://"},
     {"key":"details","label":"Tell us more","type":"long","required":true,"max":2000},
     {"key":"email","label":"Best email to reach you","type":"email","required":true}]'::jsonb,
   'Thank you. The founder reads every one and answers within a week.', true, 'business', null, 10),
  ('wave_waitlist', 'Tell me when it opens',
   'World of Ideas opens in waves as the community grows. Pick what you are waiting for and we will tell you when it opens.',
   'signup', 'open',
   '[{"key":"features","label":"What are you waiting for?","type":"choices","required":true,
      "options":["Missions and the globe","Club chat, forum, files and votes","Volunteer roles","Paid roles","Sponsors and grants","The Idea Fund"]},
     {"key":"city","label":"Your city, for local launches","type":"short","max":80},
     {"key":"note","label":"Anything else?","type":"long","max":600}]'::jsonb,
   'You are on the list. You will get a notification here when it opens.', false, 'none', null, 20),
  ('local_hub_leader', 'Lead a Local Hub',
   'Host idea nights and volunteer days in your city, and help new members find their first project. About 2 to 4 hours a week.',
   'application', 'draft',
   '[{"key":"city","label":"Your city","type":"short","required":true,"max":80},
     {"key":"why","label":"Why do you want to lead a hub?","type":"long","required":true,"max":1500},
     {"key":"experience","label":"Have you organized people before? Tell us about it.","type":"long","max":1500},
     {"key":"hours","label":"Hours a week you can give","type":"choice","required":true,"options":["1 to 2","3 to 5","6 or more"]},
     {"key":"link","label":"A link that shows your work (optional)","type":"link"}]'::jsonb,
   'Thank you. We will message you here within a week.', true, 'team', 'm1', 30);
update public.site_forms set min_account_days = 14 where key = 'local_hub_leader';

-- -----------------------------------------------------------------------------
-- 3. What members do
-- -----------------------------------------------------------------------------
-- Why someone can't send this form right now, or null if they can. Internal:
-- it reads the private age band, so the browser never calls it directly.
create function public.woi_form_block_reason(p_user uuid, p_key text)
returns text language plpgsql stable security definer set search_path = public as $$
declare f public.site_forms; p public.profiles; v_days integer;
begin
  select * into f from public.site_forms where key = p_key;
  if not found then return 'That form does not exist.'; end if;
  if f.status <> 'open' or (f.closes_at is not null and f.closes_at <= now()) then return 'This form is closed.'; end if;
  if not public.woi_feature_on('signup_forms', p_user) then return 'Sign-ups are not open yet.'; end if;
  if p_user is null then return 'Sign in to send this form.'; end if;
  select * into p from public.profiles where id = p_user;
  if not found or p.is_banned then return 'This account can''t send forms.'; end if;
  if p.is_seed then return 'Example accounts can''t send forms.'; end if;
  if f.one_per_person and exists (select 1 from public.form_responses r where r.form_key = p_key and r.user_id = p_user
                                  and r.status in ('new', 'reviewing', 'accepted', 'spam')) then
    return 'You already sent this one.';
  end if;
  if f.adults_only and public.woi_age_band(p_user) is distinct from '18+' then return 'This form is for members 18 and older.'; end if;
  v_days := floor(extract(epoch from (now() - p.created_at)) / 86400);
  if v_days < f.min_account_days then
    return format('Open after %s days on World of Ideas. You can send it from %s.', f.min_account_days,
                  to_char((p.created_at + make_interval(days => f.min_account_days)) at time zone 'America/Phoenix', 'Mon FMDD'));
  end if;
  if p.posting_suspended_until > now() then return 'You can send this once your posting break ends.'; end if;
  return null;
end $$;

create function public.forms_open()
returns table (key text, title text, summary text, kind text, fields jsonb, thanks text, adults_only boolean,
               closes_at timestamptz, my_status text, can_send boolean, why_not text)
language sql stable security definer set search_path = public as $$
  select f.key, f.title, f.summary, f.kind, f.fields, f.thanks, f.adults_only, f.closes_at,
         (select r.status from public.form_responses r where r.form_key = f.key and r.user_id = auth.uid()
           order by r.created_at desc limit 1),
         r.reason is null, r.reason
  from public.site_forms f
  cross join lateral (select public.woi_form_block_reason(auth.uid(), f.key) as reason) r
  where f.status = 'open' and (f.closes_at is null or f.closes_at > now())
    and public.woi_feature_on('signup_forms', auth.uid())
  order by f.sort, f.title;
$$;

-- Checks one answer against its question. Returns the cleaned value, or
-- raises a plain-language error.
create function public.woi_form_clean_answer(p_field jsonb, p_value jsonb)
returns jsonb language plpgsql immutable set search_path = public as $$
declare
  v_type text := p_field->>'type';
  v_label text := p_field->>'label';
  v_req boolean := coalesce((p_field->>'required')::boolean, false);
  v_max integer := (p_field->>'max')::integer;
  v_text text;
  v_num numeric;
  v_out jsonb := '[]'::jsonb;
  o jsonb;
begin
  -- Empty answers.
  if p_value is null or jsonb_typeof(p_value) = 'null'
     or (jsonb_typeof(p_value) = 'string' and btrim(p_value #>> '{}') = '')
     or (jsonb_typeof(p_value) = 'array' and jsonb_array_length(p_value) = 0) then
    if v_req then raise exception 'Please answer: %', v_label; end if;
    return null;
  end if;
  if v_type in ('short', 'long', 'email', 'link', 'choice', 'date') and jsonb_typeof(p_value) <> 'string' then
    raise exception 'Please check your answer to: %', v_label;
  end if;
  v_text := btrim(p_value #>> '{}');
  case v_type
    when 'short' then
      if char_length(v_text) > coalesce(v_max, 200) then raise exception 'Please keep "%" under % characters.', v_label, coalesce(v_max, 200); end if;
      return to_jsonb(regexp_replace(v_text, '\s+', ' ', 'g'));
    when 'long' then
      if char_length(v_text) > coalesce(v_max, 3000) then raise exception 'Please keep "%" under % characters.', v_label, coalesce(v_max, 3000); end if;
      return to_jsonb(v_text);
    when 'email' then
      if char_length(v_text) > 200 or v_text !~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' then raise exception 'Please check the email address in: %', v_label; end if;
      return to_jsonb(lower(v_text));
    when 'link' then
      if char_length(v_text) > 300 or v_text !~* '^https://[^\s]+$' then raise exception 'Links must start with https:// (%)', v_label; end if;
      return to_jsonb(v_text);
    when 'number' then
      begin v_num := (p_value #>> '{}')::numeric; exception when others then raise exception 'Please enter a number for: %', v_label; end;
      if v_num < 0 or v_num > 1000000000 then raise exception 'Please enter a number from 0 up for: %', v_label; end if;
      return to_jsonb(v_num);
    when 'yes_no' then
      if jsonb_typeof(p_value) <> 'boolean' then raise exception 'Please answer yes or no: %', v_label; end if;
      return p_value;
    when 'date' then
      begin return to_jsonb(v_text::date::text); exception when others then raise exception 'Please enter a date for: %', v_label; end;
    when 'choice' then
      if not (p_field->'options') ? v_text then raise exception 'Please pick one of the options for: %', v_label; end if;
      return to_jsonb(v_text);
    when 'choices' then
      if jsonb_typeof(p_value) <> 'array' then raise exception 'Please pick from the options for: %', v_label; end if;
      for o in select distinct * from jsonb_array_elements(p_value) loop
        if jsonb_typeof(o) <> 'string' or not (p_field->'options') ? (o #>> '{}') then
          raise exception 'Please pick from the options for: %', v_label;
        end if;
        v_out := v_out || jsonb_build_array(o);
      end loop;
      return v_out;
    else raise exception 'Unknown question type.';
  end case;
end $$;

create function public.form_submit(p_key text, p_answers jsonb)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_uid uuid := auth.uid();
  v_reason text;
  f public.site_forms;
  q jsonb;
  v_clean jsonb := '{}'::jsonb;
  v_val jsonb;
  v_id uuid;
  v_who text;
begin
  if v_uid is null then raise exception 'Sign in to send this form.'; end if;
  v_reason := public.woi_form_block_reason(v_uid, p_key);
  if v_reason is not null then raise exception '%', v_reason; end if;
  if (select count(*) from public.form_responses where user_id = v_uid and created_at > now() - interval '1 day') >= 5 then
    raise exception 'You can send 5 forms a day. Please try again tomorrow.';
  end if;
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' then raise exception 'Please fill in the form.'; end if;
  if char_length(p_answers::text) > 30000 then raise exception 'That is too much text for one form.'; end if;
  select * into f from public.site_forms where key = p_key;
  for q in select * from jsonb_array_elements(f.fields) loop
    v_val := public.woi_form_clean_answer(q, p_answers -> (q->>'key'));
    if v_val is not null then v_clean := v_clean || jsonb_build_object(q->>'key', v_val); end if;
  end loop;
  if v_clean = '{}'::jsonb then raise exception 'Please answer at least one question.'; end if;
  insert into public.form_responses (form_key, user_id, answers) values (p_key, v_uid, v_clean) returning id into v_id;
  select display_name into v_who from public.profiles where id = v_uid;
  perform public.woi_notify_admins('form', format('%s sent "%s".', coalesce(v_who, 'A member'), f.title), '/?founder=signups');
  return v_id;
end $$;

create function public.form_withdraw(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.form_responses set status = 'withdrawn'
   where id = p_id and user_id = auth.uid() and status in ('new', 'reviewing');
  if not found then raise exception 'There is nothing open to take back.'; end if;
end $$;

-- A member's own answers. Spam shows as closed, and the staff note never shows.
create function public.my_form_responses()
returns table (id uuid, form_key text, form_title text, status text, reply text, created_at timestamptz, updated_at timestamptz)
language sql stable security definer set search_path = public as $$
  select r.id, r.form_key, f.title, case when r.status = 'spam' then 'closed' else r.status end, r.reply, r.created_at, r.updated_at
  from public.form_responses r join public.site_forms f on f.key = r.form_key
  where r.user_id = auth.uid()
  order by r.created_at desc
  limit 50;
$$;

-- -----------------------------------------------------------------------------
-- 4. What admins do
-- -----------------------------------------------------------------------------
create function public.woi_forms_require_admin()
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if auth.role() <> 'service_role' and not public.woi_is_admin(auth.uid()) then
    raise exception 'forbidden: admins only';
  end if;
end $$;

create function public.forms_admin_overview()
returns jsonb language plpgsql stable security definer set search_path = public, auth as $$
declare v_forms jsonb; v_responses jsonb;
begin
  perform public.woi_forms_require_admin();
  select coalesce(jsonb_agg(to_jsonb(f) || jsonb_build_object(
           'opens_with_name', ms.name,
           'counts', (select jsonb_build_object(
                         'total', count(*) filter (where r.status <> 'withdrawn'),
                         'new', count(*) filter (where r.status = 'new'),
                         'reviewing', count(*) filter (where r.status = 'reviewing'),
                         'accepted', count(*) filter (where r.status = 'accepted'),
                         'last_7d', count(*) filter (where r.status <> 'withdrawn' and r.created_at > now() - interval '7 days'))
                      from public.form_responses r where r.form_key = f.key))
         order by f.sort, f.title), '[]'::jsonb)
    into v_forms
  from public.site_forms f left join public.launch_milestones ms on ms.key = f.opens_with;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', r.id, 'form_key', r.form_key, 'form_title', f.title, 'user_id', r.user_id, 'name', p.display_name,
           'avatar_url', p.avatar_url, 'answers', r.answers, 'status', r.status, 'staff_note', r.staff_note, 'reply', r.reply,
           'contact_id', r.contact_id, 'created_at', r.created_at, 'decided_at', r.decided_at,
           'account_days', floor(extract(epoch from (now() - p.created_at)) / 86400)::integer,
           'email_confirmed', u.email_confirmed_at is not null,
           'strikes_90d', (select count(*) from public.user_strikes s where s.user_id = r.user_id and s.revoked_at is null
                            and s.created_at > now() - interval '90 days'))
         order by case r.status when 'new' then 0 when 'reviewing' then 1 else 2 end, r.created_at desc), '[]'::jsonb)
    into v_responses
  from (select * from public.form_responses
         where status in ('new', 'reviewing') or created_at > now() - interval '90 days'
         order by created_at desc limit 500) r
  join public.site_forms f on f.key = r.form_key
  join public.profiles p on p.id = r.user_id
  left join auth.users u on u.id = r.user_id;

  return jsonb_build_object('forms', v_forms, 'responses', v_responses);
end $$;

create function public.form_decide(p_id uuid, p_status text, p_note text default null, p_reply text default null)
returns void language plpgsql security definer set search_path = public as $$
declare r public.form_responses; v_title text; v_msg text;
begin
  perform public.woi_forms_require_admin();
  if p_status not in ('reviewing', 'accepted', 'declined', 'spam') then raise exception 'unknown status %', p_status; end if;
  select * into r from public.form_responses where id = p_id for update;
  if not found then raise exception 'That answer does not exist.'; end if;
  if r.status = 'withdrawn' then raise exception 'They took this back.'; end if;
  p_reply := nullif(left(btrim(coalesce(p_reply, '')), 1000), '');
  update public.form_responses
     set status = p_status,
         staff_note = coalesce(nullif(left(btrim(coalesce(p_note, '')), 2000), ''), staff_note),
         reply = coalesce(p_reply, reply),
         decided_by = case when p_status in ('accepted', 'declined', 'spam') then auth.uid() else decided_by end,
         decided_at = case when p_status in ('accepted', 'declined', 'spam') then now() else decided_at end
   where id = p_id;
  -- Tell the person when there is an answer. Spam is closed quietly on the
  -- form itself: their list shows it as closed.
  if p_status in ('accepted', 'declined') and r.status is distinct from p_status then
    select title into v_title from public.site_forms where key = r.form_key;
    v_msg := case p_status
      when 'accepted' then format('Good news about "%s".', v_title)
      else format('An answer about "%s".', v_title) end;
    if p_reply is not null then v_msg := v_msg || ' ' || p_reply; end if;
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (r.user_id, null, 'form', left(v_msg, 1100), '/apply');
  end if;
end $$;

-- Create or change a form. p_patch keys: title, summary, kind, status, fields,
-- thanks, adults_only, min_account_days, one_per_person, closes_at,
-- opens_with, routes_to, sort.
create function public.save_form(p_key text, p_patch jsonb)
returns public.site_forms language plpgsql security definer set search_path = public as $$
declare f public.site_forms; v_problem text;
begin
  perform public.woi_forms_require_admin();
  if p_key is null or p_key !~ '^[a-z][a-z0-9_]{1,39}$' then raise exception 'A form key is short lowercase words joined by _.'; end if;
  if p_patch ? 'fields' then
    v_problem := public.woi_form_fields_problem(p_patch->'fields');
    if v_problem is not null then raise exception '%', v_problem; end if;
  end if;
  if not exists (select 1 from public.site_forms where key = p_key) then
    insert into public.site_forms (key, title, fields) values
      (p_key, coalesce(nullif(btrim(p_patch->>'title'), ''), 'New form'),
       coalesce(p_patch->'fields', '[{"key":"details","label":"Tell us more","type":"long","required":true}]'::jsonb));
  end if;
  update public.site_forms set
    title            = coalesce(nullif(btrim(p_patch->>'title'), ''), title),
    summary          = coalesce(p_patch->>'summary', summary),
    kind             = coalesce(p_patch->>'kind', kind),
    status           = coalesce(p_patch->>'status', status),
    fields           = coalesce(p_patch->'fields', fields),
    thanks           = coalesce(p_patch->>'thanks', thanks),
    adults_only      = coalesce((p_patch->>'adults_only')::boolean, adults_only),
    min_account_days = coalesce((p_patch->>'min_account_days')::integer, min_account_days),
    one_per_person   = coalesce((p_patch->>'one_per_person')::boolean, one_per_person),
    closes_at        = case when p_patch ? 'closes_at' then nullif(p_patch->>'closes_at', '')::timestamptz else closes_at end,
    opens_with       = case when p_patch ? 'opens_with' then nullif(p_patch->>'opens_with', '') else opens_with end,
    routes_to        = coalesce(p_patch->>'routes_to', routes_to),
    sort             = coalesce((p_patch->>'sort')::integer, sort)
  where key = p_key returning * into f;
  return f;
end $$;

-- Only forms nobody has answered can be deleted; close the others instead.
create function public.delete_form(p_key text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.woi_forms_require_admin();
  if exists (select 1 from public.form_responses where form_key = p_key) then
    raise exception 'People have answered this form. Close it instead, so their answers stay.';
  end if;
  delete from public.site_forms where key = p_key;
end $$;

-- Tell everyone on a list (for example the waitlist when a wave opens).
-- p_choice limits it to people who picked that option in any question.
create function public.form_notify(p_key text, p_message text, p_choice text default null)
returns integer language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  perform public.woi_forms_require_admin();
  p_message := btrim(coalesce(p_message, ''));
  if char_length(p_message) not between 5 and 400 then raise exception 'Write a message of 5 to 400 characters.'; end if;
  insert into public.notifications (user_id, actor_id, type, message, link)
  select distinct r.user_id, null::uuid, 'form', p_message, '/apply'
  from public.form_responses r join public.profiles p on p.id = r.user_id
  where r.form_key = p_key and r.status not in ('withdrawn', 'spam', 'declined') and not p.is_banned
    and (p_choice is null or exists (
          select 1 from jsonb_each(r.answers) a
          where a.value = to_jsonb(p_choice) or (jsonb_typeof(a.value) = 'array' and a.value ? p_choice)));
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Adds the person behind an answer to the Business tab (People), with their
-- organization when the form asked for one. Returns the contact's id.
create function public.form_response_to_contact(p_id uuid)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  r public.form_responses; f public.site_forms; v_name text; v_email text; v_org text; v_org_id uuid;
  v_kind text; v_contact uuid; v_link text; v_notes text;
begin
  perform public.woi_forms_require_admin();
  select * into r from public.form_responses where id = p_id for update;
  if not found then raise exception 'That answer does not exist.'; end if;
  if r.contact_id is not null and exists (select 1 from public.biz_contacts where id = r.contact_id) then return r.contact_id; end if;
  select * into f from public.site_forms where key = r.form_key;
  v_name := coalesce(nullif(btrim(r.answers->>'your_name'), ''), nullif(btrim(r.answers->>'name'), ''),
                     (select display_name from public.profiles where id = r.user_id), 'Someone');
  select a.value #>> '{}' into v_email from jsonb_array_elements(f.fields) q
    join jsonb_each(r.answers) a on a.key = q->>'key' where q->>'type' = 'email' limit 1;
  select a.value #>> '{}' into v_link from jsonb_array_elements(f.fields) q
    join jsonb_each(r.answers) a on a.key = q->>'key' where q->>'type' = 'link' limit 1;
  v_org := nullif(btrim(left(r.answers->>'organization', 120)), '');
  if v_org is not null then
    select id into v_org_id from public.biz_orgs where lower(btrim(name)) = lower(v_org);
    if v_org_id is null then
      v_kind := case
        when r.answers->>'org_kind' ilike '%sponsor%' then 'sponsor'
        when r.answers->>'org_kind' ilike '%nonprofit%' then 'nonprofit'
        when r.answers->>'org_kind' ilike '%school%' then 'school'
        when r.answers->>'org_kind' ilike '%government%' then 'government'
        when r.answers->>'org_kind' ilike '%press%' then 'press'
        else 'other' end;
      insert into public.biz_orgs (name, kind, status, website, notes)
      values (v_org, v_kind, 'prospect', case when v_link ~* '^https://[^\s]+$' then v_link end, format('Came in through the "%s" form.', f.title))
      returning id into v_org_id;
    end if;
  end if;
  select string_agg(format('%s: %s', q->>'label',
           case when jsonb_typeof(a.value) = 'array' then (select string_agg(x, ', ') from jsonb_array_elements_text(a.value) x)
                else a.value #>> '{}' end), E'\n' order by ord)
    into v_notes
  from jsonb_array_elements(f.fields) with ordinality as t(q, ord) join jsonb_each(r.answers) a on a.key = q->>'key'
  where q->>'type' not in ('email');
  insert into public.biz_contacts (name, org_id, email, how_met, warmth, notes)
  values (left(v_name, 120), v_org_id, v_email, left(format('Sent the "%s" form on World of Ideas', f.title), 300), 'warm', left(coalesce(v_notes, ''), 4000))
  returning id into v_contact;
  update public.form_responses set contact_id = v_contact, status = case when status = 'new' then 'reviewing' else status end where id = p_id;
  return v_contact;
end $$;

-- -----------------------------------------------------------------------------
-- 5. Legit checks on team offers
-- -----------------------------------------------------------------------------
-- What the founder checked by hand, e.g. {"talked": {"at": ..., "by": ..., "note": ...}}.
alter table public.team_applications
  add column vetting jsonb not null default '{}'::jsonb check (jsonb_typeof(vetting) = 'object');

-- Is this account under a ban-evasion check? Only once that feature's table
-- exists (ban evasion ships separately); false until then.
create function public.woi_returning_flag(p_user uuid)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v boolean := false;
begin
  if to_regclass('public.ban_evasion_cases') is null then return false; end if;
  execute 'select exists (select 1 from public.ban_evasion_cases where user_id = $1 and status in (''open'', ''same_person''))'
    into v using p_user;
  return coalesce(v, false);
end $$;

create function public.team_vet(p_id uuid, p_check text, p_on boolean, p_note text default null)
returns jsonb language plpgsql security definer set search_path = public as $$
declare a public.team_applications; v jsonb;
begin
  perform public.woi_team_require_admin();
  if p_check not in ('talked', 'link_checked', 'references', 'rules_read', 'identity') then raise exception 'unknown check %', p_check; end if;
  select * into a from public.team_applications where id = p_id for update;
  if not found then raise exception 'That offer does not exist.'; end if;
  v := case when p_on
         then a.vetting || jsonb_build_object(p_check, jsonb_build_object('at', now(), 'by', auth.uid(),
                                                                         'note', nullif(left(btrim(coalesce(p_note, '')), 300), '')))
         else a.vetting - p_check end;
  update public.team_applications set vetting = v where id = p_id;
  perform public.woi_team_log(case when p_on then 'checked' else 'unchecked' end, a.group_key, a.user_id,
    case p_check when 'talked' then 'talked with them' when 'link_checked' then 'checked their link'
                 when 'references' then 'heard from people who know them' when 'rules_read' then 'they read the helper rules'
                 else 'confirmed who they are' end);
  return v;
end $$;

-- Signals that help tell a real offer from a fake one. Signals only: an
-- admin decides. verdict: looks_real, check_more or careful.
create function public.team_offer_vetting()
returns jsonb language plpgsql stable security definer set search_path = public, auth as $$
declare v jsonb;
begin
  perform public.woi_team_require_admin();
  with offers as (
    select a.* from public.team_applications a
    where a.status in ('new', 'talking', 'trial')
       or (a.status in ('accepted', 'declined') and a.decided_at > now() - interval '30 days')
  ), sig as (
    select o.id, o.vetting,
      u.email_confirmed_at is not null as email_confirmed,
      coalesce(u.raw_app_meta_data->>'provider', 'email') as provider,
      p.is_verified as verified,
      floor(extract(epoch from (now() - p.created_at)) / 86400)::integer as account_days,
      (select count(*) from public.profile_links l where l.user_id = o.user_id and l.proof_status = 'proven')::integer as proven_links,
      (select count(distinct v.voucher_id) from public.skill_vouches v where v.user_id = o.user_id)::integer as vouchers,
      (select count(*) from public.event_signups s where s.user_id = o.user_id and s.status = 'attended')::integer as days_attended,
      (select count(*) from public.mission_claims c where c.user_id = o.user_id and c.status = 'approved')::integer as missions_done,
      (select count(*) from public.ideas i where i.author_id = o.user_id and not i.is_seed)::integer as ideas,
      (select count(*) from public.idea_comments c where c.user_id = o.user_id)::integer as comments,
      (select count(*) from public.user_strikes s where s.user_id = o.user_id and s.revoked_at is null
         and s.created_at > now() - interval '90 days')::integer as strikes_90d,
      (select count(*) from public.team_applications x where x.id <> o.id and x.user_id <> o.user_id
         and lower(btrim(x.why)) = lower(btrim(o.why)))::integer as same_words,
      (select count(*) from public.team_applications x where x.id <> o.id and x.user_id <> o.user_id
         and o.link is not null and lower(x.link) = lower(o.link))::integer as same_link,
      public.woi_returning_flag(o.user_id) as returning_flag
    from offers o
    join public.profiles p on p.id = o.user_id
    left join auth.users u on u.id = o.user_id
  )
  select coalesce(jsonb_agg(to_jsonb(s) || jsonb_build_object(
           'verdict', case
             when s.strikes_90d > 0 or s.same_words > 0 or s.same_link > 0 or s.returning_flag or not s.email_confirmed then 'careful'
             when s.account_days >= 14 and s.vetting ? 'talked'
                  and (s.verified or s.proven_links > 0 or s.vouchers > 0 or s.days_attended > 0 or s.missions_done > 0
                       or s.vetting ? 'link_checked' or s.vetting ? 'references' or s.vetting ? 'identity') then 'looks_real'
             else 'check_more' end)), '[]'::jsonb)
    into v from sig s;
  return v;
end $$;

-- -----------------------------------------------------------------------------
-- 6. The scale plan
-- -----------------------------------------------------------------------------
create function public.founder_scale_plan()
returns jsonb language plpgsql stable security definer set search_path = public, auth as $$
declare
  v_members integer := public.woi_real_member_count();
  v_wau integer := public.woi_weekly_actives();
  v_milestones jsonb; v_staff jsonb; v_teams jsonb; v_safety jsonb; v_checks jsonb; v_forms jsonb; v_content jsonb;
  v_business jsonb := null;
begin
  perform public.woi_forms_require_admin();

  select coalesce(jsonb_agg(jsonb_build_object(
           'key', m.key, 'name', m.name, 'member_target', m.member_target, 'target_date', m.target_date, 'is_gate', m.is_gate,
           'gate_checks', m.gate_checks, 'gate_met', m.gate_met, 'reached_at', m.reached_at, 'unlocked_at', m.unlocked_at,
           'unlocks', (select coalesce(jsonb_agg(jsonb_build_object('feature', fu.feature_key, 'label', ff.label, 'state', fu.state,
                                                  'note', fu.note, 'ready', ff.ready, 'now', ff.state, 'applied', fu.applied_at is not null)
                                                  order by ff.sort), '[]'::jsonb)
                       from public.feature_unlocks fu join public.feature_flags ff on ff.key = fu.feature_key where fu.milestone_key = m.key),
           'forms', (select coalesce(jsonb_agg(jsonb_build_object('key', f.key, 'title', f.title, 'status', f.status)), '[]'::jsonb)
                     from public.site_forms f where f.opens_with = m.key),
           'teams', (select coalesce(jsonb_agg(jsonb_build_object('key', g.key, 'name', g.name, 'recruiting', g.recruiting)), '[]'::jsonb)
                     from public.team_groups g where g.opens_with = m.key))
         order by m.sort), '[]'::jsonb)
    into v_milestones from public.launch_milestones m;

  with acts as (select * from public.woi_staff_actions(now() - interval '14 days'))
  select jsonb_build_object(
    'admins', count(*) filter (where p.role = 'admin'),
    'moderators', count(*) filter (where p.role = 'moderator'),
    'active_14d', count(*) filter (where exists (select 1 from acts a where a.actor_id = p.id)))
    into v_staff
  from public.profiles p where p.role in ('admin', 'moderator') and not p.is_banned;

  select jsonb_build_object(
    'seats_open', coalesce(sum(greatest(0, g.seats - (select count(*) from public.team_members m where m.group_key = g.key)))
                    filter (where g.recruiting), 0),
    'recruiting', count(*) filter (where g.recruiting),
    'helpers', (select count(distinct user_id) from public.team_members),
    'offers_new', (select count(*) from public.team_applications where status = 'new'),
    'offers_waiting_3d', (select count(*) from public.team_applications where status = 'new' and created_at < now() - interval '3 days'),
    'trials_ending_7d', (select count(*) from public.team_members where role = 'trial' and trial_ends_at < now() + interval '7 days'),
    'moderator_seats', (select coalesce(sum(seats), 0) from public.team_groups where grants_role = 'moderator'),
    'moderator_team', (select count(*) from public.team_members m join public.team_groups g on g.key = m.group_key where g.grants_role = 'moderator'))
    into v_teams
  from public.team_groups g;

  v_safety := jsonb_build_object(
    'open_reports', (select count(*) from public.reports where status = 'open'),
    'oldest_open_report_hours', coalesce((select round(extract(epoch from now() - min(created_at)) / 3600) from public.reports where status = 'open'), 0),
    'reviewed_30d', (select count(*) from public.reports where reviewed_at > now() - interval '30 days'),
    'within_24h_30d', (select count(*) from public.reports where reviewed_at > now() - interval '30 days' and reviewed_at - created_at <= interval '24 hours'),
    'median_hours_30d', (select round((percentile_cont(0.5) within group (order by extract(epoch from reviewed_at - created_at) / 3600))::numeric, 1)
                         from public.reports where reviewed_at > now() - interval '30 days'),
    'appeals_pending', (select count(*) from public.appeals where status = 'pending'),
    'reports_7d', (select count(*) from public.reports where created_at > now() - interval '7 days'));

  select jsonb_build_object(
    'overdue', count(*) filter (where not c.paused and c.last_done_at is not null and c.last_done_at + make_interval(days => c.every_days) < now()),
    'never', count(*) filter (where not c.paused and c.last_done_at is null),
    'by_area', (select coalesce(jsonb_object_agg(area, n), '{}'::jsonb) from (
                  select c2.area, count(*) n from public.oversight_checks c2
                  where not c2.paused and (c2.last_done_at is null or c2.last_done_at + make_interval(days => c2.every_days) < now())
                  group by c2.area) x))
    into v_checks
  from public.oversight_checks c;

  v_forms := jsonb_build_object(
    'open', (select count(*) from public.site_forms where status = 'open'),
    'new', (select count(*) from public.form_responses where status = 'new'),
    'oldest_new_at', (select min(created_at) from public.form_responses where status = 'new'),
    'waitlist', (select count(distinct user_id) from public.form_responses where form_key = 'wave_waitlist' and status not in ('withdrawn', 'spam')),
    'switch', (select state from public.feature_flags where key = 'signup_forms'));

  v_content := jsonb_build_object(
    'ideas_7d', (select count(*) from public.ideas where not is_seed and created_at > now() - interval '7 days'),
    'new_members_7d', (select count(*) from public.profiles where not is_seed and created_at > now() - interval '7 days'),
    'new_members_prev_7d', (select count(*) from public.profiles where not is_seed
                            and created_at between now() - interval '14 days' and now() - interval '7 days'));

  if to_regprocedure('public.business_counts()') is not null then
    v_business := public.business_counts();
  end if;

  return jsonb_build_object(
    'members', v_members, 'weekly_actives', v_wau, 'milestones', v_milestones, 'staff', v_staff, 'teams', v_teams,
    'safety', v_safety, 'checks', v_checks, 'forms', v_forms, 'content', v_content, 'business', v_business,
    'controls', (select to_jsonb(c) - 'updated_by' from public.site_controls c where id = 1),
    'features', (select coalesce(jsonb_agg(jsonb_build_object('key', key, 'label', label, 'state', state, 'ready', ready) order by sort), '[]'::jsonb)
                 from public.feature_flags));
end $$;

-- -----------------------------------------------------------------------------
-- Grants
-- -----------------------------------------------------------------------------
revoke execute on function
  public.woi_form_block_reason(uuid, text), public.woi_forms_require_admin(), public.woi_returning_flag(uuid)
from public, anon, authenticated;

revoke execute on function
  public.form_submit(text, jsonb), public.form_withdraw(uuid), public.my_form_responses(),
  public.forms_admin_overview(), public.form_decide(uuid, text, text, text), public.save_form(text, jsonb),
  public.delete_form(text), public.form_notify(text, text, text), public.form_response_to_contact(uuid),
  public.team_vet(uuid, text, boolean, text), public.team_offer_vetting(), public.founder_scale_plan()
from public, anon;
grant execute on function
  public.form_submit(text, jsonb), public.form_withdraw(uuid), public.my_form_responses(),
  public.forms_admin_overview(), public.form_decide(uuid, text, text, text), public.save_form(text, jsonb),
  public.delete_form(text), public.form_notify(text, text, text), public.form_response_to_contact(uuid),
  public.team_vet(uuid, text, boolean, text), public.team_offer_vetting(), public.founder_scale_plan()
to authenticated, service_role;
grant execute on function public.forms_open() to anon, authenticated, service_role;
