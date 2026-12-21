-- Daily question: staff tools for the question bank (the staff console's
-- Content > Daily question tab). Builds on 20270105300000_launch_season.sql.
--
--   daily_add()         staff write a question straight into the bank
--                       (at the end of the line, or next).
--   daily_edit()        fix a question nobody has seen yet, keeping its place.
--   daily_unschedule()  take a question off its day; it goes next in line.
--   daily_bank_status() now also lists the last questions asked with their
--                       real answer counts, recent declines, and the switch.
--   daily_suggest()     the staff alert now opens the Daily question tab.
--
-- Staff = admins and moderators, the same as daily_review(). A question is
-- "unseen" while it waits for review, sits in the bank, or has a day at least
-- two days out with no answers: questions go out a day early in time zones
-- ahead of UTC, so tomorrow's is already public somewhere.

-- Tidies and checks a question the same way member suggestions are checked.
create function public.woi_daily_tidy(p_question text, p_choices text[], p_theme text, p_skip uuid default null,
  out question text, out choices text[], out theme text)
language plpgsql stable security definer set search_path = public as $$
begin
  question := trim(regexp_replace(coalesce(p_question, ''), '\s+', ' ', 'g'));
  select array_agg(trim(regexp_replace(c, '\s+', ' ', 'g')) order by i) into choices
  from unnest(coalesce(p_choices, '{}')) with ordinality t(c, i) where length(trim(c)) > 0;
  theme := coalesce(nullif(trim(p_theme), ''), 'fun');
  if length(question) not between 8 and 160 then raise exception 'write a question of 8 to 160 characters'; end if;
  if choices is null or not public.woi_daily_choices_ok(choices) then
    raise exception 'give 2 to 4 different answers of up to 60 characters each';
  end if;
  if theme not in ('neighbors', 'planet', 'city', 'ideas', 'fun', 'learning', 'work', 'civic') then
    raise exception 'pick a topic from the list';
  end if;
  if exists (select 1 from public.daily_questions q
             where lower(q.question) = lower(woi_daily_tidy.question) and q.status <> 'declined'
               and q.id is distinct from p_skip) then
    raise exception 'that question is already in the bank';
  end if;
end;
$$;

-- Staff: add a question to the bank. p_next puts it first in line.
create function public.daily_add(p_question text, p_choices text[], p_theme text default 'fun', p_next boolean default false)
returns uuid language plpgsql security definer set search_path = public as $$
declare v record; v_id uuid;
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'only staff can add questions'; end if;
  select * into v from public.woi_daily_tidy(p_question, p_choices, p_theme);
  insert into public.daily_questions (question, choices, theme, status, sort, reviewed_by)
  values (v.question, v.choices, v.theme, 'ready',
    case when coalesce(p_next, false)
      then coalesce((select min(sort) from public.daily_questions where status = 'ready'), 1) - 1
      else coalesce((select max(sort) from public.daily_questions where status = 'ready'), 0) + 1 end,
    auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

-- Staff: fix a question before anyone sees it. It keeps its place or its day.
create function public.daily_edit(p_id uuid, p_question text, p_choices text[], p_theme text default null)
returns void language plpgsql security definer set search_path = public as $$
declare q public.daily_questions; v record;
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'only staff can change questions'; end if;
  select * into q from public.daily_questions where id = p_id for update;
  if q.id is null then raise exception 'that question was not found'; end if;
  if q.status = 'used' and (q.ask_on <= public.woi_utc_today() + 1
      or exists (select 1 from public.daily_answers a where a.question_id = q.id)) then
    raise exception 'that question has already gone out, so it can''t be changed';
  end if;
  select * into v from public.woi_daily_tidy(p_question, p_choices, coalesce(p_theme, q.theme), q.id);
  update public.daily_questions set question = v.question, choices = v.choices, theme = v.theme, reviewed_by = auth.uid()
  where id = q.id;
end;
$$;

-- Staff: take a question off its day (two or more days out). It goes next in line.
create function public.daily_unschedule(p_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare q public.daily_questions;
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'only staff can schedule questions'; end if;
  select * into q from public.daily_questions where id = p_id for update;
  if q.id is null or q.status <> 'used' then raise exception 'that question isn''t on a day'; end if;
  if q.ask_on <= public.woi_utc_today() + 1 or exists (select 1 from public.daily_answers a where a.question_id = q.id) then
    raise exception 'that question has already gone out';
  end if;
  update public.daily_questions set status = 'ready', ask_on = null,
    sort = coalesce((select min(sort) from public.daily_questions where status = 'ready'), 1) - 1
  where id = q.id;
end;
$$;

-- Staff: how full the bank is, what is coming up, suggestions to review, the
-- last questions asked with real answer counts (demo answers never count),
-- recent declines (so a mistake can be undone) and the switch.
-- Volatile because the answer counts come from a volatile helper.
create or replace function public.daily_bank_status()
returns jsonb language plpgsql volatile security definer set search_path = public as $$
declare v_today date := public.woi_utc_today();
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'staff only'; end if;
  return jsonb_build_object(
    'today', v_today,
    'switch', coalesce((select state from public.feature_flags where key = 'daily_question'), 'on'),
    'ready', (select count(*) from public.daily_questions where status = 'ready'),
    'asked', (select count(*) from public.daily_questions where status = 'used' and ask_on <= v_today),
    'scheduled', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'ask_on', ask_on, 'question', question,
                    'choices', to_jsonb(choices), 'theme', theme, 'from_member', suggested_by is not null) order by ask_on)
                  from public.daily_questions where status = 'used' and ask_on > v_today), '[]'::jsonb),
    'next', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'question', question, 'choices', to_jsonb(choices),
               'theme', theme, 'from_member', suggested_by is not null) order by sort, created_at)
             from (select * from public.daily_questions where status = 'ready' order by sort, created_at limit 7) n), '[]'::jsonb),
    'suggested', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'question', question, 'choices', to_jsonb(choices),
               'theme', theme, 'created_at', created_at) order by created_at)
             from public.daily_questions where status = 'suggested'), '[]'::jsonb),
    'recent', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'ask_on', r.ask_on, 'question', r.question,
               'choices', to_jsonb(r.choices), 'theme', r.theme, 'from_member', r.suggested_by is not null,
               'answers', (c->>'total')::int, 'counts', c->'counts') order by r.ask_on desc)
             from (select q.*, public.woi_daily_counts(q.id, false) c from public.daily_questions q
                   where q.status = 'used' and q.ask_on <= v_today + 1 order by q.ask_on desc limit 8) r), '[]'::jsonb),
    'declined', coalesce((select jsonb_agg(jsonb_build_object('id', id, 'question', question, 'choices', to_jsonb(choices),
               'theme', theme, 'reason', decline_reason, 'created_at', created_at) order by created_at desc)
             from (select * from public.daily_questions where status = 'declined' and created_at > now() - interval '30 days'
                   order by created_at desc limit 10) d), '[]'::jsonb)
  );
end;
$$;

-- Members suggest questions; staff decide. Three a day. (Same as before; the
-- staff alert now links to the Daily question tab.)
create or replace function public.daily_suggest(p_question text, p_choices text[], p_theme text default 'fun')
returns uuid language plpgsql security definer set search_path = public as $$
declare v_q text := trim(regexp_replace(coalesce(p_question, ''), '\s+', ' ', 'g')); v_choices text[]; v_id uuid; n integer;
begin
  perform public.woi_require_feature('daily_question');
  if not public.woi_can_post() then raise exception 'sign in to suggest a question'; end if;
  if exists (select 1 from public.profiles where id = auth.uid() and is_seed) then raise exception 'example accounts can''t suggest questions'; end if;
  select count(*) into n from public.daily_questions where suggested_by = auth.uid() and created_at > now() - interval '24 hours';
  if n >= 3 then raise exception 'you can suggest up to 3 questions a day'; end if;
  select array_agg(trim(c) order by i) into v_choices
  from unnest(coalesce(p_choices, '{}')) with ordinality t(c, i) where length(trim(c)) > 0;
  if length(v_q) not between 8 and 160 then raise exception 'write a question of 8 to 160 characters'; end if;
  if v_choices is null or not public.woi_daily_choices_ok(v_choices) then
    raise exception 'give 2 to 4 different answers of up to 60 characters each';
  end if;
  if coalesce(p_theme, 'fun') not in ('neighbors', 'planet', 'city', 'ideas', 'fun', 'learning', 'work', 'civic') then
    raise exception 'pick a topic from the list';
  end if;
  insert into public.daily_questions (question, choices, theme, status, suggested_by)
  values (v_q, v_choices, coalesce(p_theme, 'fun'), 'suggested', auth.uid())
  returning id into v_id;
  perform public.woi_notify_admins('daily_question', format('New daily question idea: "%s"', left(v_q, 120)), '/?founder=questions');
  return v_id;
end;
$$;

revoke execute on function public.woi_daily_tidy(text, text[], text, uuid) from public, anon, authenticated;
revoke execute on function public.daily_add(text, text[], text, boolean) from public, anon;
revoke execute on function public.daily_edit(uuid, text, text[], text) from public, anon;
revoke execute on function public.daily_unschedule(uuid) from public, anon;
revoke execute on function public.daily_bank_status() from public, anon;
revoke execute on function public.daily_suggest(text, text[], text) from public, anon;
grant execute on function public.daily_add(text, text[], text, boolean), public.daily_edit(uuid, text, text[], text),
  public.daily_unschedule(uuid), public.daily_bank_status(), public.daily_suggest(text, text[], text) to authenticated;
grant execute on function public.woi_daily_tidy(text, text[], text, uuid), public.daily_add(text, text[], text, boolean),
  public.daily_edit(uuid, text, text[], text), public.daily_unschedule(uuid) to service_role;
