# Club team spaces

Every club is a small team space: a home page, chat channels, a forum, shared files and links, written rules, member roles, votes and a governance area. It lives in `supabase/migrations/20261226100000_team_spaces.sql` (checked by `npm run test:teams`) and `20261231600000_club_types_and_protections.sql` (checked by `npm run test:clubs`).

Every club is public: anyone, signed in or not, can read its chat, forum, files, links, rules, votes and log. Join requests, removed posts and direct messages stay private.

## Club types

`groups.kind`, shown on the club and filterable in the Clubs list:

| Type | For | Rule |
|---|---|---|
| `idea_team` | Running one idea from plan to done | Only the idea's author starts it (`groups.idea_id`); one team per idea. Its home shows the idea's plan progress. |
| `cause` (default) | People working on the same cause | |
| `local` | Neighbours in one place | Needs `groups.place` (town, city or area). |
| `org` | A school, nonprofit, company or group | Needs a verified account, so nobody poses as an organization. |
| `official` | World of Ideas announcements | Site admins only; starts leads-only. |

## Who can post (read-only mode)

`groups.posting`:

- `members` (default): members chat, post, reply, add files and links, and propose.
- `leads`: only leads and moderators post; members read, upvote and vote. For announcement boards and finished projects that still report news.
- `closed`: read-only. Nobody posts, joins or asks to join; everything stays readable. The only proposal allowed is a `settings` vote on `posting`, so members can vote to reopen.

Leads change it in Governance; in member-run clubs it changes by vote (`settings` proposal with `posting`). The database enforces it on every table (`woi_group_posting_guard`), so the app's buttons are only a convenience.

## Starting and renaming clubs

Checked by the database on every browser insert or rename (`woi_club_create_problem`), and in the create form as you type (`club_creation_check`, which also lists clubs with similar names to join instead):

- Names are 3 to 60 characters, have a letter or number, and no web addresses.
- No offensive words, staff words ("admin", "World of Ideas"), protected names of people, brands and organizations, or lookalikes of verified accounts (the same check as usernames).
- One club per name. Names are compared like usernames: case, spaces and lookalike letters (rn/m, 0/o) are ignored.
- The name and description go through the safety check; anything it would hold is refused.
- Accounts under 3 days old can start one club; anyone can start 2 a day and lead up to 10. Staff are exempt.
- The type rules above.

## Links

Links live in `group_files` (`kind = 'link'`) with a `link_kind` (website, code, docs, chat, meeting, map, social, other). Leads pin up to 12 to the club home. Links must be full `https://` addresses; links with a username or password, bare IP addresses, lookalike letters (`xn--`) and URL shorteners are refused (`woi_link_problem`). In the app every link, in chat too, opens through a "You're leaving World of Ideas" step that shows the real address and warns about anything odd.

## Live updates

Club chat, forum, files, votes and members update live. The database sends a tiny "changed" hint (no content) on a private Realtime Broadcast topic: `club:<id>` for clubs (anyone may listen, since clubs are public) and `user:<id>` for direct messages (only that person). The app then re-reads through the normal API. No browser can send on these topics (there is no insert policy on `realtime.messages`). A slow poll covers the case where Realtime is down.

## Roles

| Role | Can do |
|---|---|
| Leader (one per club) | Everything: settings, governance mode, co-leads, hand over, delete the club |
| Co-lead | Approve joins, edit rules and charter, make channels, appoint moderators, set titles |
| Moderator | Remove posts, replies, chat and files citing a club rule; pin and lock threads; mute members up to 7 days |
| Member | Chat, post, reply, upload, upvote; propose and vote once eligible |

Any member can also carry a free-text title such as "Treasurer". Club leads can't strike or ban anyone site-wide; that stays with site moderators.

## Join policy

`groups.join_policy` is `open` (join with one tap), `request` (leads approve; `request_to_join_club`, `decide_club_join_request`) or `invite` (invited people only). The rule is enforced on `group_members` itself, so the old Join button and the plans "Join the crew" path both respect it.

## Governance modes

| Mode | Votes |
|---|---|
| `led` (default) | Advisory polls. Leads decide. |
| `council` | Rule, charter, role, settings, mode and member-removal votes apply themselves. |
| `member_run` | Same, and leads can no longer change rules, roles or settings directly: only votes can. The leader is elected (`role` proposal with `"role":"leader"`). |

A leader can move a club toward member control at any time. Moving back needs a passed `governance` vote.

## Proposals and voting

1. `propose_in_club(group, kind, title, body, payload)`: members of `min_member_days` (default 7) whose accounts are 7+ days old. Up to 3 open per person per club, 5 a day. A failed proposal with the same title can't be re-filed for 14 days.
2. `sponsor_club_proposal(id)`: 1 other eligible member seconds it (2 in clubs of 10+).
3. Voting opens for `vote_days` (default 3). The list of who may vote is frozen at that moment (`group_proposal_voters`), so joining mid-vote does nothing.
4. `vote_on_club_proposal(id, 'yes'|'no'|'abstain', reason)`. People can change their vote until it closes. One member, one vote: never weighted by coins, money, followers or Trust.
5. `close_club_proposal(id)` or `close_due_club_proposals(group)` tallies it once time is up. Quorum: `quorum_pct` (default 20%) of eligible voters, at least 3 (or everyone, in clubs under 3). Two thirds of yes+no for rules, charter, mode changes and removing a member; more than half for the rest. An hourly pg_cron job closes due votes when pg_cron is enabled; the app also closes them when someone opens the Votes tab.

Kinds and payloads: `general` {}, `rule_add` {title, body}, `rule_change` {rule_id, title, body}, `rule_remove` {rule_id}, `charter` {charter}, `governance` {mode}, `settings` {join_policy?, vote_days?, quorum_pct?, min_member_days?, posting?}, `role` {user_id, role}, `remove_member` {user_id}, `fund_request` {amount_usd, purpose, idea_id?}.

Fund requests are always advisory. The Idea Fund council decides and releases money; it links a grant to the vote with `community_vote_ref = 'proposal:<uuid>'` and reads `woi_group_proposal_result(uuid)`.

## Governance log

`group_audit_log` records the club's creation, joins, leaves, removals, role and title changes, leader changes, settings changes (name, type, mode, joining, posting, vote rules, charter edits), rule changes, thread pins and locks, mutes, content removals, and every proposal step. It can't be edited or deleted (only removed with its club). It is public.

It is also a hash chain: each entry has a number (`seq`) and stores the SHA-256 fingerprint of its own text (`woi_audit_entry_text`) together with the previous entry's fingerprint. Changing or removing an old entry breaks every fingerprint after it. `club_log_verify(group)` checks a club's chain in the database, and the Governance tab's "Check the log" button recomputes every fingerprint in the browser (`src/team/logCheck.js`), so members don't have to trust the server. The latest fingerprint is shown so members can note it and compare later.

## Notifications

Members get a notification for every post in a leads-only channel (`#announcements`), and when someone mentions their handle (`@ada_r`) in chat, a thread or a reply: up to 5 mentions a message, members only, never from someone they blocked.

## Removing content

`remove_club_content(type, id, rule_id, note)` needs a club rule (site moderators may leave it out). The removed text is kept in `group_removals`, readable by its author, club leads and site moderators, for appeals. The author is notified with the rule's name. Moderators can't remove a lead's posts.

## Files

`group_files` holds links (see Links) and uploads in the `club-files` bucket at `<group id>/<uuid>-<name>`. Allowed: PDF, images, Office and OpenDocument files, CSV, text and Markdown, 10 MB each, 500 MB per club, 20 uploads a day per person. Everyone can see every file and link. The app shows uploads through short-lived signed links. The uploader and club leads can rename, move between folders and share a file; its link, storage path, size, club and uploader are fixed once added.

## Connecting people

- `profiles.open_to`: `team`, `cofounder`, `volunteers`, `mentoring`, `mentee`, `hiring`, `paid_work`.
- `request_connection(user, note)` / `respond_connection(id, accept)`: two-way connections, 20 requests a day, 50 waiting at once. Declines are silent. Accepted connections are public.
- `suggest_people(limit)` and `suggest_clubs(limit)` return ids, a score and the reasons to show ("Both in Creek Crew", "Both know GIS").
- Message requests: a first DM from someone who isn't a connection, a fellow club member, someone you follow, or someone you wrote to arrives with `messages.is_request = true`. Replying or `answer_message_request(from, true)` accepts; declining marks later messages read and the sender isn't told. Strangers can start up to 10 new conversations a day.

## Why no blockchain or tokens (yet)

Votes, roles and the log live in Postgres. Courts have treated DAOs whose members vote on shared money as general partnerships (Samuels v. Lido DAO, N.D. Cal. 2024) or unincorporated associations (CFTC v. Ooki DAO, 2023), which can make active voters personally liable, and tradable governance tokens raise securities questions. Clubs here vote on how they run themselves, and money stays with the Idea Fund council. The log is already a hash chain anyone can check (see Governance log); a later step can publish each club's latest fingerprint daily to a public repository, so even a rewrite of the whole chain would show. A shared club treasury waits for the money wave. Revisit on-chain governance, with a legal wrapper and a lawyer, once a club holds real shared money and has 100+ active voters.
