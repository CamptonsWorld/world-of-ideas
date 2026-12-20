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

## Photos in posts

Migration `20270101000000_photo_safety.sql`, the `photo_check` and `photo_review` jobs in the
`founder-ai` Edge Function, and Admin > Safety Queue > Photos. Tests: `npm run test:photos`.

1. **Upload rules.** Photos go to `idea-images/posts/<your id>/`. The database refuses another
   person's folder, file types other than JPG, PNG, WebP and GIF, banned or suspended accounts,
   and more than 30 photos an hour or 150 a day (staff are exempt). Each upload is listed in
   `post_photos` as pending.
2. **The check.** Right after upload the browser asks `founder-ai` to check the photo with
   Claude (Opus 5.5 by default, roughly 1 to 2 cents a photo). Most photos come back ok in a few seconds.
   If the check can't run (AI off, over the cap, slow), the photo posts normally and a sweep
   every 5 minutes checks it later, up to 5 tries.
3. **Holds.** A photo that may break a rule is moved to the private `held-photos` bucket, so its
   link stops working everywhere, and the author is told which rule. A photo held at upload is
   never added to the post. Child-safety holds alert every admin at once.
4. **Decisions** (Admin > Safety Queue, Photos at the top). Staff open a blurred, 2-minute link.
   Put it back moves it back. Remove deletes it, with no strike, a strike or Severe (ban now).
   Possible child-safety photos are never shown in the app, even to staff; only an admin can put
   one back, and removing keeps the file sealed for the NCMEC report.

Limits: only the first frame of a GIF is checked; photos uploaded but never posted are not
cleaned up; browsers may keep showing a held photo they already loaded for up to an hour.

## Things a person has to do

- **Child sexual abuse material.** US law (18 U.S.C. 2258A) requires reporting apparent CSAM to
  NCMEC's CyberTipline (report.cybertip.org) once you know of it. The app holds the post and
  alerts staff; an admin files the report, then removes the post with a Severe strike. Don't
  download or forward the material.
- **Credible threats against a person or place**: if it looks real and imminent, contact local
  police, then remove with a Severe strike.
- **Tuning checks** (Admin > Safety Checks). Admins add, edit and turn checks off; moderators can
  test text. Keep checks about the harmful act ("send me your seed phrase"), not the topic
  ("seed phrase"), so people can still warn each other. Add any new phrase that must or must not
  match to `supabase/tests/safety.test.mjs`.

## Not covered yet

- Ban evasion (a banned person making a new account).
- Message requests: anyone can DM anyone who hasn't blocked them.
- Photos in idea covers, avatars and club files are not checked; only photos in posts are.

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
