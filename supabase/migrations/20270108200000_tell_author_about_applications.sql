-- =============================================================================
-- An idea's author hears about it when someone applies to help.
--
-- "Ask to join the crew" on the Plan tab already told the author. The Apply
-- form on an idea's roles files the same request but told nobody, so it could
-- sit unseen. Now the author, and any other steward, gets the same kind of
-- notification for both.
--
--   * Only applications sent straight from the site count here. Crew requests
--     go through set_commitment(), which sends its own notification, so nobody
--     is told twice.
--   * One unread notification per person per idea: applying for three roles
--     doesn't send three.
--   * What the applicant wrote, and the role name (the browser sends it as free
--     text), stay on the Plan tab and out of the notification.
-- =============================================================================
create function public.woi_notify_application()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_title text;
begin
  -- Someone already on the crew has nothing waiting for an answer.
  if not exists (select 1 from public.commitments c where c.space_type = 'idea' and c.space_id = new.idea_id
                 and c.user_id = new.applicant_id and c.requested_level = 'crew') then
    return null;
  end if;
  if exists (select 1 from public.notifications n where n.type = 'crew_request' and n.actor_id = new.applicant_id
             and n.link = '/?idea=' || new.idea_id::text and not n.read) then
    return null;
  end if;
  select title into v_title from public.ideas where id = new.idea_id;
  perform public.woi_notify_stewards(new.idea_id, 'crew_request',
    format('%s applied to help with "%s". Answer on its Plan tab.', public.woi_name_of(new.applicant_id), v_title), new.applicant_id);
  return null;
end $$;
revoke execute on function public.woi_notify_application() from public, anon, authenticated;

-- Runs after trg_applications_commitments (triggers fire in name order), which
-- files the request. Inside set_commitment() current_user is the owner, not
-- "authenticated", so crew requests skip this.
create trigger trg_applications_notify after insert on public.applications
  for each row when (current_user = 'authenticated' and new.status = 'pending')
  execute function public.woi_notify_application();
