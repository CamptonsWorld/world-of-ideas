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
- Images are not checked; only text.
