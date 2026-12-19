-- =============================================================================
-- World of Ideas: a license on every idea, and copyright / IP complaints
-- =============================================================================
-- * ideas.license says what others may do with the idea's write-up outside the
--   site's own fork and remix features (which the Terms cover). Only the author
--   can change it. A fork of a ShareAlike idea stays ShareAlike, and a new fork
--   of a closed idea starts closed. No license means all rights reserved. The
--   submit form offers CC BY 4.0 first; older ideas keep no license until their
--   author picks one.
-- * ip_claims is the notice-and-counter-notice process from the IP policy:
--   someone who believes an idea copies their work files a claim, moderators
--   review it, and the author can answer with a counter-notice. Moderators
--   take content down with the usual moderation tools; the claim records why.
-- =============================================================================

alter table public.ideas add column license text
  check (license is null or license in ('cc-by-4.0', 'cc-by-sa-4.0', 'cc0-1.0', 'all-rights-reserved'));

create function public.woi_guard_idea_license()
returns trigger language plpgsql set search_path = public as $$
declare v_parent text;
begin
  -- Only the author picks the license (moderators can edit ideas, but don't own them).
  if tg_op = 'UPDATE' and current_user in ('authenticated', 'anon')
     and new.license is distinct from old.license and auth.uid() is distinct from old.author_id then
    new.license := old.license;
  end if;
  if new.forked_from is not null then
    select license into v_parent from public.ideas where id = new.forked_from;
    -- ShareAlike follows the idea into its forks.
    if v_parent = 'cc-by-sa-4.0' then new.license := 'cc-by-sa-4.0';
    -- A new fork of a closed idea copies its text, so it can't start out open.
    elsif tg_op = 'INSERT' and (v_parent is null or v_parent = 'all-rights-reserved') then new.license := v_parent;
    end if;
  end if;
  return new;
end $$;

create trigger trg_ideas_license
before insert or update of license, forked_from on public.ideas
for each row execute function public.woi_guard_idea_license();

create table public.ip_claims (
  id                  uuid primary key default gen_random_uuid(),
  idea_id             uuid references public.ideas(id) on delete set null,
  content_url         text check (content_url is null or length(content_url) <= 500),
  claimant_id         uuid not null references public.profiles(id) on delete cascade,
  claimant_name       text not null check (length(claimant_name) between 2 and 120),
  claimant_contact    text not null check (length(claimant_contact) between 3 and 200),
  kind                text not null default 'copyright' check (kind in ('copyright', 'trademark', 'other')),
  original_work       text not null check (length(original_work) between 10 and 2000),
  original_url        text check (original_url is null or length(original_url) <= 500),
  details             text not null check (length(details) between 10 and 4000),
  good_faith          boolean not null check (good_faith),
  accurate            boolean not null check (accurate),
  signature           text not null check (length(signature) between 2 and 120),
  status              text not null default 'open' check (status in ('open', 'upheld', 'rejected', 'countered', 'withdrawn')),
  decision_note       text check (decision_note is null or length(decision_note) <= 2000),
  decided_by          uuid references public.profiles(id) on delete set null,
  decided_at          timestamptz,
  counter_statement   text check (counter_statement is null or length(counter_statement) <= 4000),
  counter_signature   text check (counter_signature is null or length(counter_signature) <= 120),
  countered_at        timestamptz,
  created_at          timestamptz not null default now(),
  check (idea_id is not null or content_url is not null)
);
create index idx_ip_claims_status on public.ip_claims (status, created_at desc);
create index idx_ip_claims_idea on public.ip_claims (idea_id);

create function public.submit_ip_claim(
  p_idea_id uuid, p_content_url text, p_claimant_name text, p_claimant_contact text, p_kind text,
  p_original_work text, p_original_url text, p_details text, p_good_faith boolean, p_accurate boolean, p_signature text
) returns public.ip_claims language plpgsql security definer set search_path = public as $$
declare v_claim public.ip_claims; v_author uuid; v_title text;
begin
  if auth.uid() is null or not public.woi_can_post() then raise exception 'sign in to send a claim'; end if;
  if not coalesce(p_good_faith, false) or not coalesce(p_accurate, false) then
    raise exception 'tick both statements to send a claim';
  end if;
  if p_idea_id is null and nullif(trim(coalesce(p_content_url, '')), '') is null then
    raise exception 'say which idea or page copies your work';
  end if;
  if (select count(*) from public.ip_claims where claimant_id = auth.uid() and created_at > now() - interval '1 day') >= 5 then
    raise exception 'you can send up to 5 claims a day';
  end if;
  select author_id, title into v_author, v_title from public.ideas where id = p_idea_id;
  if p_idea_id is not null and v_author is null and v_title is null then raise exception 'idea not found'; end if;
  if v_author = auth.uid() then raise exception 'that is your own idea'; end if;

  insert into public.ip_claims (idea_id, content_url, claimant_id, claimant_name, claimant_contact, kind, original_work,
    original_url, details, good_faith, accurate, signature)
  values (p_idea_id, nullif(trim(coalesce(p_content_url, '')), ''), auth.uid(), trim(p_claimant_name), trim(p_claimant_contact),
    coalesce(p_kind, 'copyright'), trim(p_original_work), nullif(trim(coalesce(p_original_url, '')), ''), trim(p_details),
    true, true, trim(p_signature))
  returning * into v_claim;

  if v_author is not null then
    insert into public.notifications (user_id, actor_id, type, message, link)
    values (v_author, null, 'ip_claim',
      'Someone says your idea "' || v_title || '" copies their work. A moderator will review it, and you can respond.',
      '/?legal=ip');
  end if;
  return v_claim;
end $$;

create function public.decide_ip_claim(p_claim_id uuid, p_status text, p_note text)
returns public.ip_claims language plpgsql security definer set search_path = public as $$
declare v_claim public.ip_claims; v_author uuid; v_title text;
begin
  if not public.woi_is_admin_or_moderator(auth.uid()) then raise exception 'only moderators decide claims'; end if;
  if p_status not in ('upheld', 'rejected') then raise exception 'unknown decision'; end if;
  if nullif(trim(coalesce(p_note, '')), '') is null then raise exception 'write a short reason; both sides see it'; end if;
  update public.ip_claims set status = p_status, decision_note = trim(p_note), decided_by = auth.uid(), decided_at = now()
  where id = p_claim_id and status in ('open', 'countered') returning * into v_claim;
  if v_claim.id is null then raise exception 'this claim is already closed'; end if;
  select author_id, title into v_author, v_title from public.ideas where id = v_claim.idea_id;
  insert into public.notifications (user_id, actor_id, type, message, link)
  select u, auth.uid(), 'ip_claim_decided',
         'Copyright claim' || coalesce(' about "' || v_title || '"', '') || ' was ' || p_status || ': ' || trim(p_note), '/?legal=ip'
  from unnest(array[v_claim.claimant_id, v_author]) u where u is not null;
  return v_claim;
end $$;

-- The author's answer: they own the work, have permission, or it is fair use.
create function public.counter_ip_claim(p_claim_id uuid, p_statement text, p_signature text)
returns public.ip_claims language plpgsql security definer set search_path = public as $$
declare v_claim public.ip_claims;
begin
  select c.* into v_claim from public.ip_claims c join public.ideas i on i.id = c.idea_id
  where c.id = p_claim_id and i.author_id = auth.uid() for update of c;
  if v_claim.id is null then raise exception 'only the idea''s author can respond'; end if;
  if v_claim.status not in ('open', 'upheld') then raise exception 'this claim is %', v_claim.status; end if;
  if length(trim(coalesce(p_statement, ''))) < 10 or length(trim(coalesce(p_signature, ''))) < 2 then
    raise exception 'explain why and sign with your full name';
  end if;
  update public.ip_claims set status = 'countered', counter_statement = trim(p_statement), counter_signature = trim(p_signature),
    countered_at = now()
  where id = p_claim_id returning * into v_claim;
  insert into public.notifications (user_id, actor_id, type, message, link)
  values (v_claim.claimant_id, auth.uid(), 'ip_claim_countered', 'The author responded to your copyright claim.', '/?legal=ip');
  return v_claim;
end $$;

create function public.withdraw_ip_claim(p_claim_id uuid)
returns public.ip_claims language plpgsql security definer set search_path = public as $$
declare v_claim public.ip_claims;
begin
  update public.ip_claims set status = 'withdrawn' where id = p_claim_id and claimant_id = auth.uid()
    and status in ('open', 'countered') returning * into v_claim;
  if v_claim.id is null then raise exception 'nothing to withdraw'; end if;
  return v_claim;
end $$;

-- Claims I sent, claims about my ideas, and (for moderators) everything open.
create function public.list_ip_claims(p_scope text default 'mine')
returns table (id uuid, idea_id uuid, idea_title text, content_url text, kind text, claimant_name text,
               original_work text, original_url text, details text, status text, decision_note text,
               counter_statement text, created_at timestamptz, role text)
language sql stable security definer set search_path = public as $$
  select c.id, c.idea_id, i.title, c.content_url, c.kind, c.claimant_name, c.original_work, c.original_url, c.details,
         c.status, c.decision_note, c.counter_statement, c.created_at,
         case when c.claimant_id = auth.uid() then 'claimant'
              when i.author_id = auth.uid() then 'author' else 'moderator' end
  from public.ip_claims c left join public.ideas i on i.id = c.idea_id
  where case p_scope
          when 'review' then public.woi_is_admin_or_moderator(auth.uid()) and c.status in ('open', 'countered')
          else c.claimant_id = auth.uid() or i.author_id = auth.uid() end
  order by c.created_at desc
  limit 100;
$$;

alter table public.ip_claims enable row level security;
-- The claimant and moderators read the whole row. The idea's author reads the
-- claim through list_ip_claims, which leaves out the claimant's contact details.
create policy ip_claims_select on public.ip_claims for select
  using (claimant_id = auth.uid() or public.woi_is_admin_or_moderator(auth.uid()));
revoke all on public.ip_claims from anon, authenticated;
grant select on public.ip_claims to authenticated;
grant all on public.ip_claims to service_role;

revoke execute on function
  public.submit_ip_claim(uuid, text, text, text, text, text, text, text, boolean, boolean, text),
  public.decide_ip_claim(uuid, text, text), public.counter_ip_claim(uuid, text, text),
  public.withdraw_ip_claim(uuid), public.list_ip_claims(text)
  from public, anon, authenticated;
grant execute on function
  public.submit_ip_claim(uuid, text, text, text, text, text, text, text, boolean, boolean, text),
  public.decide_ip_claim(uuid, text, text), public.counter_ip_claim(uuid, text, text),
  public.withdraw_ip_claim(uuid), public.list_ip_claims(text)
  to authenticated;
