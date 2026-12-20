# Trust and safety

The rules members see are the Community Rules page (`src/safety/CommunityRules.jsx`, at `/rules`).
The database enforces them: `supabase/migrations/20261221000000_trust_and_safety.sql`.
Tests: `npm run test:safety`.

Principle: protect people, not opinions. Machines never delete a post or give a strike. They
flag a post for a person, or, in a few clear-cut cases, hold it out of view until a person decides.

## Setup

Run the migration in the Supabase SQL editor, after the earlier ones. Nothing else is needed:
the starter checks are inserted by the migration.

## How a post moves through the system

1. **Checks** (`safety_rules`). Each new or edited comment, discussion, club post, chat message,
   DM, idea, guide and profile bio is matched against the enabled checks. Seeds, staff edits and
   server jobs are skipped.
   - `flag`: shows up in the Safety Queue; nothing changes for anyone else.
   - `hold`: also hidden from everyone but the author and staff. Only conversation surfaces
     (comments, discussions, club posts, chats, DMs) can be held. Ideas, guides and clubs are
     only flagged.
     Open Work character vouch notes and review notes are held too: the vouch or review still
     counts, the words stay off the Work Record until a moderator runs `decide_held_work_note`
     (see docs/OPEN_WORK.md).
   - `support`: the author gets a private message with 988 and findahelpline.com, at most
     once a day. Self-harm is never a strike.
2. **Reports** (`reports`). One child-safety report holds the post at once and alerts every
   admin and moderator. Two threat or doxxing reports, or five reports of any kind, from accounts
   older than three days, hold it. Brand-new accounts can't report a post into hiding.
   Only the recipient can report a DM.
3. **Safety Queue** (Admin > Safety Queue). Most serious first. Keep it up (unhides it, clears
   reports and flags) or Remove it, with no strike, a strike, or Severe (ban now). Reporters are
   told the outcome; the author is told which rule and why.
4. **Strikes** (`user_strikes`): warning, then 24 hours without posting, then 7 days, then ban.
   Strikes expire after 90 days. Moderators can't strike staff; admins can.
5. **Appeals** (Admin > Appeals). Members appeal from Account Standing (`/safety`) within 30 days;
   banned members get the appeal form when they sign in. The moderator who gave the strike can't
   decide its appeal. Granting removes the strike and lifts any suspension or ban. Removed posts
   are not restored; the member is told they can post again.
6. **Transparency** (bottom of `/rules`): monthly counts by rule, public, no names or text.

## Things a person has to do

- **Child sexual abuse material.** US law (18 U.S.C. 2258A) requires reporting apparent CSAM to
  NCMEC's CyberTipline (report.cybertip.org) once you know of it. The app holds the post and
  alerts staff; an admin files the report, then removes the post with a Severe strike. Don't
  download or forward the material.
- **Credible threats against a person or place**: if it looks real and imminent, contact local
  police, then remove with a Severe strike.
- **Outside fundraising** (category `fundraising`, migration
  `20270103000000_outside_fundraising.sql`). Two checks flag crowdfunding, donation and
  payment-app links and "send money to my Venmo" asks; they never hold. First time: remove the
  link and send the rule, no strike. Again within 90 days: a strike under Outside fundraising.
  A fake cause or a fake charity is a scam strike (Severe if people lost money). Personal
  hardship posts: remove the link kindly and point to 211 (US) or local help.
- **Tuning checks** (Admin > Safety Checks). Admins add, edit and turn checks off; moderators can
  test text. Keep checks about the harmful act ("send me your seed phrase"), not the topic
  ("seed phrase"), so people can still warn each other. Add any new phrase that must or must not
  match to `supabase/tests/safety.test.mjs`.

## Direct messages

Migration `supabase/migrations/20261231900000_dm_message_requests.sql`, tests `npm run test:dms`,
screen `src/messages/Inbox.jsx`.

- **Message requests.** A first message from someone you don't know goes to Requests: one
  message, words only, no links, under 1,000 characters. They can't write again until you accept
  or reply. Declining is silent (the sender still sees "waiting"); Block is one tap.
- **Limits.** 10 new people a day (3 for accounts under a day old) and 30 unanswered requests a
  month.
- **Hidden requests.** Requests from accounts under 3 days old, accounts with an active strike,
  a first message a safety check held, or someone writing to 5 or more new people that day go to
  Hidden requests. Members can turn this filter off.
- **Who can message you** (Messages > gear): anyone (strangers go to Requests), people I know
  (follows, connections, fellow club members, people you wrote to), or only my connections.
- **Under 18.** Teens only hear from adults they're connected with, whatever the setting. The
  note an adult sees is the same "only takes messages from people they know", so it never
  reveals anyone's age.
- **Phone alerts.** A request alert says "<name> wants to send you a message", never the words;
  hidden requests send no alert.
- Staff can always write; the server's own messages skip requests.

## Not covered yet

- Ban evasion (a banned person making a new account).
## Ban evasion

Migration `supabase/migrations/20261231950000_ban_evasion.sql`, tests `npm run test:evasion`,
staff screen Admin > Returning accounts (`safety/ReturningAccounts.jsx` in the private staff tools,
see `docs/STAFF_TOOLS.md`).

- **Signals.** Once a session the app calls `note_sign_in` with a random mark the browser keeps
  in local storage (`src/safety/deviceMark.js`). The database also notes the network address
  (`cf-connecting-ip`, else the last `x-forwarded-for` entry) and the sign-in email with dots and
  +tags removed. All three are stored only as salted SHA-256 hashes (`account_signals`). Network
  hashes go after 30 days, the rest a year after the last sign-in; for a banned account, 90 days
  and a year after the ban (daily clean-up job).
- **Strong match**: a non-staff account shares the browser mark or email of a banned account and
  was made no more than 7 days before that ban. Its new comments, discussions, club posts, chats
  and messages are held for a moderator (ideas, guides and clubs are flagged), and the person is
  told on their account standing page, where they can send one note. Moderators are notified.
- **Weak match**: an account older than the ban, or a network-only match for an account under
  30 days old on a network five or fewer accounts share. Listed for moderators; nothing changes.
- **Deciding.** Same person: a severe strike (ban) the person can appeal. Not the same person:
  held posts come back, the person is told, and that pair is never matched again. Nobody is ever
  told which banned account matched.
- Members can report "Banned person back with a new account".
- Limits: clearing browser storage, a new email and a VPN get past it. It catches casual
  returns; reports and the hold on new accounts' DM requests cover more.

## Not covered yet

- Message requests: anyone can DM anyone who hasn't blocked them.
- Images are not checked; only text.

## Raid Shield (Calm mode)

Database: `supabase/migrations/20261230100000_raid_shield_and_follow_through.sql`. Tests: `npm run test:raids`.

- **Automatic.** `woi_detect_raids()` runs every 5 minutes (pg_cron). When 10+ accounts younger than 7 days act on one
  idea, discussion, guide or club within 15 minutes, at 5 times its usual rate, Calm mode turns on there for 24 hours.
  Staff and the page owner get a notification. It ends by itself.
- **While it's on:** posts from new accounts are held with `held_reason = 'raid_shield'` (the author sees theirs);
  everyone except the page's leaders can post once every 5 minutes there. Holds from the safety checks keep their own
  reason and stay with moderators.
- **Releasing:** page leaders, members with Helper Trust (50) whose accounts are 30+ days old, and moderators see the
  waiting posts in the banner and release them one at a time. Posts still waiting when the shield ends stay waiting.
- **By hand:** page leaders turn Calm mode on for 24 hours, up to 3 times in 30 days. Staff can turn it on (1 hour to
  7 days) or end any shield, from the page or from the list at the top of the Safety Queue.
- **Votes:** idea votes cast while the voter's account was under 7 days old count 0 in the For You score, always.
- **Sign-up surges:** admins get a warning (at most hourly) when sign-ups run 3x the usual rate. Nothing is paused
  automatically; use Founder home's switches.
- **Tuning:** every number above is a column in `raid_shield_settings` (one row, admins can update it). Set
  `auto_enabled = false` to stop automatic shields.

## Adding a new kind of post to moderation

Migration `supabase/migrations/20270103100000_moderation_targets.sql`, tests `npm run test:moderation`.

Every kind of post moderators can act on has a row in `moderation_targets`: its table, author column,
whether it can be held (`held_at`/`held_reason`), the word members see ("poll"), and the title and body
columns the Safety Queue previews. A feature that runs `woi_safety_scan('<type>', ...)` or files reports
adds its row in its own migration (the `do` block keeps it safe to run before or after the registry
exists, which matters when PRs merge in a different order than their migration dates):

```sql
do $$ begin
  if to_regclass('public.moderation_targets') is not null then
    insert into public.moderation_targets (target_type, tbl, author_col, holdable, noun, title_col, body_col, remove_fn)
    values ('agent_post', 'agent_posts', 'author_id', false, 'agent post', null, 'body', null)
    on conflict (target_type) do nothing;
  end if;
end $$;
```

- `remove_fn` null means Remove deletes the row. If that would break something (history, escrowed coins,
  votes), write `public.woi_mod_remove_<type>(p_id uuid, p_note text)` and name it there. Wiki edits put
  back the last good version, polls are declined, Agenda nominations closed, policy drafts and wiki pages
  archived, missions and roles go through their own review (which refunds bounties).
- `in_safety_queue = false` keeps member reports out of the Safety Queue for kinds with their own review
  screen (missions, roles); previews and Remove still work.
- `npm run test:moderation` fails if a type is scanned but not registered, if a registered column is
  missing, or if any table in `public` has row-level security off.
- Members report with `<ReportButton targetType="poll" targetId={id} authorId={authorId} />`; add the
  word for the new type to `NOUNS` in `src/moderation/ReportButton.jsx`.
