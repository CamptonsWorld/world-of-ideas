-- Search the Commons too: forum threads and published wiki pages join ideas,
-- people, clubs, work and the Library in search_site(). The Field Guide and
-- members' guides ship with the page (or are already loaded), so the browser
-- searches those itself (src/search/searchCore.js).
--
-- Same signature, grants and rules as 20261231700000_onboarding_and_search.sql;
-- only the two new blocks at the end and the default kinds list are new.

create or replace function public.search_site(p_query text, p_kinds text[] default null, p_limit integer default 6)
returns table (kind text, id text, title text, subtitle text, image text, meta jsonb, score real)
language plpgsql stable security invoker set search_path = public as $$
declare
  q      text := lower(btrim(regexp_replace(left(coalesce(p_query, ''), 100), '\s+', ' ', 'g')));
  words  text[];
  phrase text;
  lim    integer := least(greatest(coalesce(p_limit, 6), 1), 20);
  kinds  text[] := coalesce(p_kinds, array['idea', 'person', 'club', 'work', 'library', 'forum', 'wiki']);
begin
  if char_length(q) < 2 then
    return;
  end if;
  -- Up to 6 words, escaped so % and _ are matched as plain characters.
  select array_agg(replace(replace(replace(w, '\', '\\'), '%', '\%'), '_', '\_'))
    into words
    from (select w from unnest(string_to_array(q, ' ')) w where w <> '' limit 6) s;
  phrase := array_to_string(words, ' ');

  if 'idea' = any(kinds) then
    return query
      select 'idea'::text, i.id::text, i.title, left(coalesce(nullif(i.description, ''), i.markdown_body, ''), 160),
             coalesce(i.thumbnail_url, i.title_image),
             jsonb_build_object('category', i.category, 'stage', i.stage, 'votes', i.base_votes + i.votes, 'city', i.city),
             (public.woi_search_title_score(i.title, phrase, words) + least(20, ln(1 + greatest(i.base_votes + i.votes, 0)) * 3))::real
        from public.ideas i
       where public.woi_search_hit(
               i.title || ' ' || coalesce(i.description, '') || ' ' || array_to_string(i.tags, ' ') || ' ' ||
               i.category || ' ' || coalesce(i.city, '') || ' ' || coalesce(i.author_name, ''), words)
       order by 7 desc, i.created_at desc
       limit lim;
  end if;

  if 'person' = any(kinds) then
    return query
      select 'person'::text, p.id::text, coalesce(nullif(p.display_name, ''), p.username, p.handle, 'Member'),
             coalesce(nullif(p.job, ''), nullif(p.location, ''), left(coalesce(p.bio, ''), 120)),
             p.avatar_url,
             jsonb_build_object('handle', p.handle, 'verified', p.is_verified, 'location', p.location,
                                'followers', p.followers_count),
             (public.woi_search_title_score(coalesce(p.display_name, '') || ' ' || coalesce(p.username, ''), phrase, words)
               + case when p.handle ilike phrase || '%' then 30 else 0 end
               + least(15, ln(1 + greatest(p.followers_count, 0)) * 3))::real
        from public.profiles p
       where not p.is_banned
         and public.woi_search_hit(
               coalesce(p.display_name, '') || ' ' || coalesce(p.username, '') || ' ' || coalesce(p.handle, '') || ' ' ||
               coalesce(p.job, '') || ' ' || coalesce(p.location, '') || ' ' ||
               array_to_string(p.skills, ' ') || ' ' || array_to_string(p.expertise, ' '), words)
       order by 7 desc, p.created_at
       limit lim;
  end if;

  if 'club' = any(kinds) then
    return query
      select 'club'::text, g.id::text, g.name, left(coalesce(g.description, ''), 160), g.banner_url,
             jsonb_build_object('badge', g.badge, 'color', g.color, 'category', g.category,
                                'members', (select count(*) from public.group_members m where m.group_id = g.id),
                                'join_policy', g.join_policy),
             (public.woi_search_title_score(g.name, phrase, words)
               + least(15, ln(1 + (select count(*) from public.group_members m where m.group_id = g.id)) * 4))::real
        from public.groups g
       where public.woi_search_hit(g.name || ' ' || coalesce(g.description, '') || ' ' || coalesce(g.category, ''), words)
       order by 7 desc, g.created_at
       limit lim;
  end if;

  if 'work' = any(kinds) then
    return query
      select w.kind, w.id, w.title, w.subtitle, w.image, w.meta, w.score from (
        -- Open tasks in idea plans (the Needs you list).
        select 'work'::text as kind, t.id::text as id, t.title, coalesce(nullif(t.details, ''), 'For ' || i.title) as subtitle,
               null::text as image,
               jsonb_build_object('type', 'task', 'idea_id', i.id, 'idea_title', i.title, 'size', t.size,
                                  'remote', t.is_remote, 'city', t.city) as meta,
               (public.woi_search_title_score(t.title, phrase, words) + 5)::real as score
          from public.plan_tasks t
          join public.ideas i on i.id = t.idea_id
         where t.status = 'open' and i.stage <> 'paused'
           and public.woi_search_hit(t.title || ' ' || coalesce(t.details, '') || ' ' || array_to_string(t.skills, ' ') || ' ' ||
                                     i.title || ' ' || coalesce(t.city, ''), words)
        union all
        -- Volunteer and paid roles (Opportunities).
        select 'work', r.id::text, r.title, left(coalesce(r.description, ''), 160), null,
               jsonb_build_object('type', 'role', 'role_kind', r.kind, 'remote', r.is_remote, 'city', r.city),
               public.woi_search_title_score(r.title, phrase, words)::real
          from public.roles r
         where r.status = 'open' and r.expires_at > now()
           and public.woi_search_hit(r.title || ' ' || coalesce(r.description, '') || ' ' || array_to_string(r.skills, ' ') || ' ' ||
                                     coalesce(r.city, ''), words)
        union all
        -- Missions on the globe.
        select 'work', mi.id::text, mi.title, left(coalesce(mi.description, ''), 160), null,
               jsonb_build_object('type', 'mission', 'mission_kind', mi.kind, 'effort', mi.effort,
                                  'remote', mi.is_remote, 'city', mi.city),
               public.woi_search_title_score(mi.title, phrase, words)::real
          from public.missions mi
         where mi.status = 'open' and mi.deadline > now()
           and public.woi_search_hit(mi.title || ' ' || coalesce(mi.description, '') || ' ' || mi.category || ' ' ||
                                     coalesce(mi.city, '') || ' ' || coalesce(mi.place_name, ''), words)
        union all
        -- Volunteer days that haven't ended.
        select 'work', e.id::text, e.title, left(coalesce(e.description, ''), 160), null,
               jsonb_build_object('type', 'event', 'starts_at', e.starts_at, 'online', e.is_online, 'city', e.city),
               public.woi_search_title_score(e.title, phrase, words)::real
          from public.volunteer_events e
         where e.status = 'scheduled' and e.ends_at > now()
           and public.woi_search_hit(e.title || ' ' || coalesce(e.description, '') || ' ' || e.kind || ' ' ||
                                     coalesce(e.city, ''), words)
      ) w
      order by w.score desc
      limit lim;
  end if;

  if 'library' = any(kinds) then
    -- The curated Library ships with the app and is searched in the browser;
    -- this adds members' approved suggestions.
    return query
      select 'library'::text, 's:' || s.id::text, s.title, left(coalesce(s.summary, ''), 160), null::text,
             jsonb_build_object('library_kind', s.kind, 'themes', s.themes),
             public.woi_search_title_score(s.title, phrase, words)::real
        from public.library_suggestions s
       where s.status = 'approved'
         and public.woi_search_hit(s.title || ' ' || coalesce(s.summary, ''), words)
       order by 7 desc
       limit lim;
  end if;

  if 'forum' = any(kinds) then
    -- Forum threads. Runs as the caller, so the read rules still apply; held
    -- threads are left out even for their author and moderators, so search
    -- never surfaces something that is waiting on review.
    return query
      select 'forum'::text, d.id::text, d.title, left(coalesce(d.body, ''), 160), null::text,
             jsonb_build_object('board', d.board, 'board_name', b.name, 'emoji', b.emoji, 'replies', d.comments,
                                'answered', d.answered_comment_id is not null, 'pinned', d.pinned,
                                'last_activity_at', d.last_activity_at),
             (public.woi_search_title_score(d.title, phrase, words)
               + least(15, ln(1 + greatest(d.base_votes + d.votes + d.comments, 0)) * 3)
               + case when d.answered_comment_id is not null then 5 else 0 end)::real
        from public.discussions d
        left join public.forum_boards b on b.id = d.board
       where d.held_at is null
         and coalesce(b.is_archived, false) = false
         and public.woi_search_hit(d.title || ' ' || coalesce(d.body, '') || ' ' || coalesce(b.name, ''), words)
       order by 7 desc, d.last_activity_at desc
       limit lim;
  end if;

  if 'wiki' = any(kinds) then
    -- Published wiki pages only (drafts and pages waiting on review stay out,
    -- even for reviewers). The id is the slug, which is how pages open.
    return query
      select 'wiki'::text, w.slug, w.title, left(coalesce(nullif(w.summary, ''), w.body, ''), 160), null::text,
             jsonb_build_object('wiki_kind', w.kind, 'category', w.category, 'revisions', w.revisions,
                                'updated_at', w.updated_at),
             (public.woi_search_title_score(w.title, phrase, words) + least(10, ln(1 + greatest(w.revisions, 0)) * 3))::real
        from public.wiki_pages w
       where w.status = 'published'
         and public.woi_search_hit(w.title || ' ' || w.summary || ' ' || w.category || ' ' || replace(w.kind, '_', ' ') || ' ' ||
                                   left(w.body, 20000), words)
       order by 7 desc, w.updated_at desc
       limit lim;
  end if;
end $$;

revoke all on function public.search_site(text, text[], integer) from public;
grant execute on function public.search_site(text, text[], integer) to anon, authenticated;

notify pgrst, 'reload schema';
