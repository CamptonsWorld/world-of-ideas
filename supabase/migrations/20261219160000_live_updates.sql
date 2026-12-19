-- =============================================================================
-- World of Ideas: live votes and comments on the idea page
--
-- When an idea's votes, comment count, shares or forks change, the database
-- sends a tiny "this changed" message on the public Realtime topic idea:<id>
-- (Supabase "Broadcast from Database"). People viewing that idea then re-read
-- the numbers through the normal API, so a forged message can never show fake
-- counts: at most it causes one extra read.
--
-- Broadcast instead of postgres_changes because an idea row can carry large
-- image data; postgres_changes would push the whole row to every viewer.
-- View counts are left out on purpose so page views don't fan out messages.
-- =============================================================================

create or replace function public.woi_broadcast_idea_change()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if (new.votes, new.comment_count, new.shares, new.forks)
       is distinct from (old.votes, old.comment_count, old.shares, old.forks)
     and to_regnamespace('realtime') is not null
     and to_regprocedure('realtime.send(jsonb,text,text,boolean)') is not null then
    begin
      perform realtime.send(
        jsonb_build_object('comments', new.comment_count is distinct from old.comment_count),
        'changed',
        'idea:' || new.id::text,
        false
      );
    exception when others then
      null;  -- live updates are best effort: never block a vote or a comment
    end;
  end if;
  return null;
end $$;
revoke execute on function public.woi_broadcast_idea_change() from public, anon, authenticated;

drop trigger if exists trg_ideas_broadcast_change on public.ideas;
create trigger trg_ideas_broadcast_change
  after update of votes, comment_count, shares, forks on public.ideas
  for each row execute function public.woi_broadcast_idea_change();
