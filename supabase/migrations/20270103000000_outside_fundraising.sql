-- =============================================================================
-- Outside fundraising rule
--
-- Posts can't ask for money outside the site: no GoFundMe-style campaigns,
-- payment-app requests or "DM me to donate". Money for an idea goes through the
-- Idea Fund, sponsor pledges, coin backing or paid roles. See the "Money and
-- fundraising" section of src/safety/CommunityRules.jsx and docs/SAFETY.md.
--
-- This adds:
--   1. a 'fundraising' category (label, and a report reason that maps to it)
--   2. two starter checks that FLAG for a moderator (never hold, never remove)
-- =============================================================================

-- 1. Category ------------------------------------------------------------------
-- Both functions keep every category added before this one, including
-- 'ban_evasion' from 20261231950000_ban_evasion.sql.
create or replace function public.woi_safety_label(p_category text)
returns text language sql immutable as $$
  select case p_category
    when 'child_safety' then 'child safety'
    when 'violence' then 'threats and violence'
    when 'doxxing' then 'sharing private information'
    when 'self_harm' then 'self-harm'
    when 'harassment' then 'harassment'
    when 'hate' then 'hate'
    when 'scam' then 'scams and fraud'
    when 'dangerous' then 'dangerous instructions'
    when 'sexual' then 'sexual content'
    when 'impersonation' then 'impersonation'
    when 'spam' then 'spam'
    when 'graphic' then 'graphic content'
    when 'civic' then 'voting information'
    when 'misinformation' then 'misinformation'
    when 'copyright' then 'copyright'
    when 'ban_evasion' then 'coming back after a ban'
    when 'fundraising' then 'outside fundraising'
    else 'our community rules'
  end;
$$;

create or replace function public.woi_report_category(p_reason text)
returns text language sql immutable as $$
  select case
    when r like '%child%' then 'child_safety'
    when r like '%threat%' or r like '%violen%' then 'violence'
    when r like '%doxx%' or r like '%private info%' then 'doxxing'
    when r like '%self-harm%' or r like '%self harm%' or r like '%suicid%' then 'self_harm'
    when r like '%harass%' or r like '%bully%' then 'harassment'
    when r like '%hate%' then 'hate'
    when r like '%scam%' or r like '%fraud%' then 'scam'
    when r like '%fundrais%' or r like '%money ask%' then 'fundraising'
    when r like '%dangerous%' then 'dangerous'
    when r like '%sexual%' then 'sexual'
    when r like '%impersonat%' then 'impersonation'
    when r like '%banned%' or r like '%ban evasion%' then 'ban_evasion'
    when r like '%spam%' then 'spam'
    when r like '%graphic%' or r like '%gore%' then 'graphic'
    when r like '%voting%' then 'civic'
    when r like '%misinfo%' then 'misinformation'
    when r like '%copyright%' or r like '%stolen%' then 'copyright'
    else 'other'
  end
  from (select lower(coalesce(p_reason, '')) r) x;
$$;

-- 2. Starter checks ---------------------------------------------------------------
-- Flag only: talking ABOUT crowdfunding stays fine ("we chose the Idea Fund over
-- a GoFundMe"). A moderator removes the link the first time, with no strike.
-- supabase/tests/safety.test.mjs lists phrases each one must and must not catch.
insert into public.safety_rules (category, label, pattern, action, applies_to, new_accounts_only)
select v.category, v.label, v.pattern, 'flag', null, false
from (values
  ('fundraising', 'Link to a crowdfunding, donation or payment page',
   '\m(gofundme\.com|gofund\.me|kickstarter\.com|kck\.st|indiegogo\.com|givesendgo\.com|patreon\.com|ko-fi\.com|buymeacoffee\.com|donorbox\.org|givebutter\.com|venmo\.com|cash\.app|paypal\.me|paypal\.com/(donate|pools|paypalme))\M'),
  ('fundraising', 'Asking to be sent money outside the site',
   '\m(venmo|cash\s*app|cashapp|paypal|zelle)\s+(me|us)\M|\m(send|donate|give|chip\s+in|contribute|tip)(\s+\$?[0-9]+)?\s+(to|via|on|through|at)\s+(my|our)\s+(venmo|cash\s*app|cashapp|paypal|zelle|go\s*fund\s*me|patreon|ko-?fi|kickstarter|indiegogo|fundraiser)\M|\m(my|our)\s+(go\s*fund\s*me|kickstarter|indiegogo|patreon)\M|\m(my|our)\s+(venmo|cash\s*app|cashapp|zelle)(\s+is|\s*:)|\m(dm|message|text)\s+me\s+(to|if\s+you\s+(want|can|would\s+like)\s+to)\s+(donate|give|chip\s+in|help\s+fund|contribute)\M')
) as v(category, label, pattern)
where not exists (select 1 from public.safety_rules s where s.label = v.label);
