-- =============================================================================
-- Open Work review fixes (from the project audit).
--
-- Builds on 20270102000000_open_work.sql.
--
--   1. Blocks: someone you blocked, or who blocked you, can't vouch for you
--      (skill or character) or review you. Checked on every new vouch or
--      review, whichever function writes it.
--   2. Safety check on words: character vouch notes and review notes go
--      through the same text check as other posts (woi_safety_scan). A note
--      that may break a rule is held: it stays off the Work Record until a
--      moderator looks (decide_held_work_note). The vouch or review itself
--      (counts, would-work-again, strengths) still stands. Nothing is deleted
--      by a machine.
--   3. When the moderation registry exists (moderation_targets), vouches and
--      reviews are registered there so the Safety Queue can show and decide
--      them. Safe to run before or after it.
--
-- Dated after the registry migration on purpose, so a fresh database runs
-- the registration after the registry table exists.
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1. Blocks
-- -----------------------------------------------------------------------------
-- Trigger arguments: the column of the person writing, the column of the
-- person it is about.
create function public.woi_work_block_check()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_row jsonb := to_jsonb(new);
  v_by  uuid := nullif(v_row->>tg_argv[0], '')::uuid;
  v_who uuid := nullif(v_row->>tg_argv[1], '')::uuid;
begin
  if v_by is not null and v_who is not null
     and (public.woi_is_blocked(v_by, v_who) or public.woi_is_blocked(v_who, v_by)) then
    -- Same words either way, so nobody learns who blocked whom.
    raise exception 'you can''t vouch for or review this person';
  end if;
  return new;
end $$;

create trigger trg_skill_vouches_blocks before insert on public.skill_vouches
  for each row execute function public.woi_work_block_check('voucher_id', 'user_id');
create trigger trg_character_vouches_blocks before insert on public.character_vouches
  for each row execute function public.woi_work_block_check('voucher_id', 'user_id');
create trigger trg_work_reviews_blocks before insert on public.work_reviews
  for each row execute function public.woi_work_block_check('reviewer_id', 'subject_id');

-- -----------------------------------------------------------------------------
-- 2. Safety check on vouch and review notes
-- -----------------------------------------------------------------------------
alter table public.character_vouches add column held_at timestamptz, add column held_reason text;
alter table public.work_reviews add column held_at timestamptz, add column held_reason text;

create trigger trg_character_vouches_safety_scan before insert or update of note on public.character_vouches
  for each row execute function public.woi_safety_scan('character_vouch', 'voucher_id', 'true', 'note');
create trigger trg_work_reviews_safety_scan before insert or update of note on public.work_reviews
  for each row execute function public.woi_safety_scan('work_review', 'reviewer_id', 'true', 'note');

-- Moderators decide a held note: keep it (it shows again) or remove the
-- words (the vouch or review stays, without its note).
create function public.decide_held_work_note(p_type text, p_id uuid, p_keep boolean, p_note text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_author uuid; v_n integer;
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'staff only'; end if;
  if p_type = 'character_vouch' then
    if p_keep then
      update public.character_vouches set held_at = null, held_reason = null where id = p_id and held_at is not null returning voucher_id into v_author;
    else
      -- A character vouch needs its note, so removing the words removes the vouch.
      delete from public.character_vouches where id = p_id returning voucher_id into v_author;
    end if;
  elsif p_type = 'work_review' then
    update public.work_reviews set held_at = null, held_reason = null, note = case when p_keep then note else null end
    where id = p_id returning reviewer_id into v_author;
  else
    raise exception 'unknown kind';
  end if;
  get diagnostics v_n = row_count;
  if v_n = 0 then raise exception 'not found'; end if;
  update public.content_flags set status = case when p_keep then 'cleared' else 'actioned' end, reviewed_by = auth.uid(), reviewed_at = now()
  where target_type = p_type and target_id = p_id::text and status = 'open';
  -- Authors are always told.
  if v_author is not null then
    insert into public.notifications (user_id, actor_id, type, message)
    values (v_author, null, 'safety', case when p_keep
      then 'A moderator checked your note and it is visible again.'
      else 'A moderator removed your ' || case when p_type = 'work_review' then 'review note' else 'character vouch' end
           || ' because it broke a rule.' || coalesce(' ' || nullif(trim(p_note), ''), '') end);
  end if;
end $$;
revoke execute on function public.decide_held_work_note(text, uuid, boolean, text) from public, anon;
grant execute on function public.decide_held_work_note(text, uuid, boolean, text) to authenticated;

-- The Work Record leaves out held notes.
create or replace function public.get_work_record(p_user_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_p public.profiles;
  v_minor boolean;
  v_self boolean := coalesce(auth.uid() = p_user_id, false);
begin
  select * into v_p from public.profiles where id = p_user_id;
  if v_p.id is null or v_p.is_banned then return null; end if;
  v_minor := coalesce(public.woi_age_band(p_user_id), '18+') = '13-17';
  return jsonb_build_object(
    'user_id', v_p.id,
    'name', v_p.display_name,
    'is_seed', v_p.is_seed,
    'is_minor', v_minor and (v_self or public.woi_is_admin_or_moderator(auth.uid())),
    'trust_score', public.woi_trust_score(v_p.id),
    'trust_level', public.woi_trust_level(public.woi_trust_score(v_p.id)),
    'stats', (select jsonb_build_object(
        'jobs', count(*),
        'tasks', count(*) filter (where kind = 'task'),
        'missions', count(*) filter (where kind = 'mission'),
        'gigs', count(*) filter (where kind = 'gig'),
        'roles', count(*) filter (where kind = 'role'),
        'shifts', count(*) filter (where kind = 'shift'),
        'hours', coalesce(sum(hours), 0),
        'places', case when v_minor then null else count(distinct city) filter (where city is not null) end,
        'themes', count(distinct theme),
        'posted', (select count(*) from public.work_completions x where x.poster_id = v_p.id and x.status = 'confirmed'),
        'since', min(done_at))
      from public.work_completions where worker_id = v_p.id and status = 'confirmed'),
    'show_up', (select jsonb_build_object('attended', count(*) filter (where s.status = 'attended'),
                                          'no_show', count(*) filter (where s.status = 'no_show'))
                from public.event_signups s where s.user_id = v_p.id),
    'would_again', (select jsonb_build_object('yes', count(*) filter (where r.would_again), 'total', count(*))
                    from public.work_reviews r where r.subject_id = v_p.id and public.woi_review_visible(r)),
    'strengths', (select coalesce(jsonb_object_agg(t, n), '{}'::jsonb) from (
                    select t, count(*) n from public.work_reviews r, unnest(r.tags) t
                    where r.subject_id = v_p.id and public.woi_review_visible(r) group by t) s),
    'themes', (select coalesce(jsonb_object_agg(theme, n), '{}'::jsonb) from (
                 select theme, count(*) n from public.work_completions
                 where worker_id = v_p.id and status = 'confirmed' and theme is not null group by theme) t),
    'jobs', (select coalesce(jsonb_agg(j order by j.done_at desc), '[]'::jsonb) from (
               select w.id, w.kind, w.title, w.theme, w.done_at, w.hours, w.is_remote, w.auto_confirmed,
                      case when v_minor then null else w.city end as city,
                      case when v_minor then null else w.lat end as lat,
                      case when v_minor then null else w.lng end as lng,
                      pp.display_name as poster_name, w.idea_id
               from public.work_completions w left join public.profiles pp on pp.id = w.poster_id
               where w.worker_id = v_p.id and w.status = 'confirmed'
               order by w.done_at desc limit 30) j),
    'reviews', (select coalesce(jsonb_agg(r order by r.created_at desc), '[]'::jsonb) from (
                  select r.id, r.would_again, r.tags, case when v_minor or r.held_at is not null then null else r.note end as note, r.created_at,
                         w.kind, w.title, rp.display_name as reviewer_name,
                         case when r.reviewer_id = w.poster_id then 'poster' else 'worker' end as reviewer_role
                  from public.work_reviews r
                  join public.work_completions w on w.id = r.completion_id
                  left join public.profiles rp on rp.id = r.reviewer_id
                  where r.subject_id = v_p.id and public.woi_review_visible(r)
                    and not coalesce(rp.is_banned, false)
                  order by r.created_at desc limit 20) r),
    'skills', (select coalesce(jsonb_agg(s order by s.weight desc, s.skill), '[]'::jsonb) from (
                 select v.skill, count(*) as vouches, round(least(sum(public.woi_vouch_weight(v.voucher_id, v.created_at)), 10), 1) as weight,
                        count(*) filter (where v.completion_id is not null) as from_jobs
                 from public.skill_vouches v
                 where v.user_id = v_p.id and v.created_at > now() - interval '2 years'
                 group by v.skill having sum(public.woi_vouch_weight(v.voucher_id, v.created_at)) > 0) s),
    'character', jsonb_build_object(
       'total', (select count(*) from public.character_vouches c join public.profiles cp on cp.id = c.voucher_id and not cp.is_banned
                 where c.user_id = v_p.id),
       'recent', case when v_minor then '[]'::jsonb else (select coalesce(jsonb_agg(c order by c.created_at desc), '[]'::jsonb) from (
                   select c.note, c.created_at, cp.display_name as voucher_name, c.voucher_id
                   from public.character_vouches c join public.profiles cp on cp.id = c.voucher_id and not cp.is_banned
                   where c.user_id = v_p.id and c.held_at is null order by c.created_at desc limit 10) c) end,
       'mine', case when auth.uid() is null then null
                    else (select c.note from public.character_vouches c where c.user_id = v_p.id and c.voucher_id = auth.uid()) end),
    'can_vouch', auth.uid() is not null and not v_self
                 and (public.woi_worked_together(auth.uid(), v_p.id) is not null or public.woi_worked_on_job(auth.uid(), v_p.id) is not null));
end $$;

-- -----------------------------------------------------------------------------
-- 3. Moderation registry (when it exists)
-- -----------------------------------------------------------------------------
do $$ begin
  if to_regclass('public.moderation_targets') is not null then
    insert into public.moderation_targets (target_type, tbl, author_col, holdable, noun, title_col, body_col, remove_fn)
    values ('character_vouch', 'character_vouches', 'voucher_id', true, 'character vouch', null, 'note', null),
           ('work_review', 'work_reviews', 'reviewer_id', true, 'work review', null, 'note', null)
    on conflict (target_type) do nothing;
  end if;
end $$;
