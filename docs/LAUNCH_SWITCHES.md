# Launch switches (2026-12-21)

Campton dropped the member-milestone wave plan (m0 to m4) on 2026-12-21 and asked
for a public, feature-complete launch without him flipping switches. Claude set
the live switches with `set_feature` (admin), so every change is logged with
`feature_flags.updated_by` / `updated_at`. The milestone tables are left in place
but no longer drive anything that matters: every non-money feature is already on,
and the money features are not marked ready, so no milestone can open them.

## On for everyone

tribecode_builds (was already on), volunteer_days, signup_forms (was staff only),
spread_score, missions_globe, flagship_missions, open_work, daily_question,
challenges, get_going, impact_dashboard, events_calendar, swipe_feed, club_spaces,
roles_marketplace (volunteer roles), wiki, forum, vote_board, top_ideas, agents,
idea_quality, mini_ideas, polls, bills, cause_campaigns, agent_side (opened later
the same day; docs/AGENT_SIDE.md).

Later the same day: email_links (sign-in links and password resets, sent through
Resend), phone_app (alerts) and email_digest (weekly email). The last two need the
`notify` function and one Resend key: docs/NOTIFICATIONS.md.

spots ("Spot something", src/spots): `20270107000000_spots.sql` turns it on when it
runs, so nothing shows until then.

good_deeds ("Good deeds", src/deeds): `20270108000000_good_deeds.sql` turns it on when it
runs. To try it with staff first, set the switch to `staff`.

ready_made_clubs (/?start=church and friends, src/redesign/club/ReadyMade.jsx):
`20270107100000_ready_made_clubs.sql` turns it on the same way.

campaign_builder (core campaigns, "Start a campaign", the 14-day guide,
project guides, the Project tab in clubs, src/causes):
`20270107200000_campaign_builder.sql` sets it to Staff only, with the three core
campaigns (micro homes, food gardens, free grocery stores) as drafts. To open it: set all three campaigns live in Founder home > Causes,
then set the switch to On. Every campaign a member starts waits in the same Causes
review list as forks.

## Still off, and why

| Switch | Why it stays off | What opens it |
|---|---|---|
| roles_paid, sponsors_grants, coin_store, money_page, idea_fund | Money and legal work is paused until its own wave | Campton's money wave + legal review |
| volunteer_program (Earth Corps) | Name clashes with the EarthCorps nonprofit; the trademark check is legal work. Also brings 13+ members to hosted days | Name check, or a different public name in src/program/name.js |
| hours_that_count | New (2026-12-21). Waits for a first partner group and a look at which proof of volunteer hours Arizona accepts (docs/HOURS_THAT_COUNT.md) | Campton turns it on; staff only is a good first step |
| who_stands | New (2026-12-21), starts at staff only. Officials' votes next to a person's own picks, Arizona pilot (docs/WHO_STANDS.md) | A lawyer looks at the comparing step first, then Campton decides |
| idea_helpers, idea_summaries | Need ANTHROPIC_API_KEY in Supabase secrets and AI turned on (ai_settings.enabled is false); idea-helpers function not deployed | Add the key, deploy, turn AI on |
| open_work_outside | `open-work-import` Edge Function not deployed; each outside source needs its terms checked | Deploy + source terms review |

Cause campaigns run without AI: members log and confirm real actions; the AI cause
agents and category-lead replies stay idle until AI is turned on.

## Money guards

While their switches are off, the database refuses paid missions, paid roles,
sponsor asks and sponsor pledges from members (migration
20270105500000_money_guards.sql); staff, the SQL editor and seeds are not blocked.
The mission form also hides the Paid kind and the sponsor ask.

## Undo

Admin > Founder home > Launch, or in the SQL editor as an admin:
`select set_feature('<key>', 'off');` Before this change every switch was off
except tribecode_builds (on) and signup_forms (staff). Emergency switches
(pause sign-ups, pause posting, read-only, banner) are in site_controls.
