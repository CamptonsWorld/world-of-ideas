# The idea bar, mini ideas, polls, and laws and bills

Migration: `supabase/migrations/20270104900000_idea_bar_polls_and_bills.sql`
(run it in the Supabase SQL editor). Demo rows: `supabase/seed_civic.sql`
(removed by `supabase/remove_seed.sql`). Tests: `npm run test:idea-bar`.
Staff screens: Admin > Idea Bar, Polls & Bills (private admin repo, `civic/`).
Ranking for these places: section 6 (migration `20270104950000_civic_ranking.sql`).

All four parts sit behind switches that start **off** (Admin > Founder home > Launch):

| Switch | Wave plan | What it turns on |
| --- | --- | --- |
| `idea_quality` | on at m0 (Founding builders) | The idea bar: posting a full idea needs a score of 50 |
| `mini_ideas` | on at m0 | The Mini ideas page |
| `polls` | staff at m0, everyone at m1 | The Polls page |
| `bills` | on at m1 | The Laws and bills page. Have 5 or more curated bills ready first |

The database checks the switches too, so a closed feature can't be used through the API.

## 1. The idea bar

Goal: keep the feed worth reading without turning anyone away. Machines score and
hold; people decide. Nothing is deleted by a machine.

**The score (0 to 100)** comes from the words of the idea, the same in the browser
(`src/quality/ideaQuality.js`) and the database (`woi_idea_quality_text`):

| Check | Points | What earns it |
| --- | --- | --- |
| A clear title | 10 | 3+ words, 12 to 140 characters, not all capitals |
| A one-line pitch | 10 | 6+ words (5 points for 3 to 5) |
| Enough detail | 25 | 120+ words (18 for 60+, 10 for 25+, 4 for 10+) |
| The problem and who it helps | 15 | Words about a problem today or the people it helps |
| How it would work | 15 | Words about how it works, in 2+ sentences (8 for one) |
| A first step or an ask | 10 | A first step, pilot or ask, or any role or resource needed |
| Specifics | 10 | A category or tag (4), a number (3), a photo or place (3) |
| Your own words | 5 | Not the same few words repeated |

**Three lanes** when someone posts:

- **Passes** (score at or above the bar, 50 by default): posted as normal.
- **Under the bar**: the form shows what to add, and offers to post it as a mini
  idea instead. The database refuses it with error `P0422`, so a script can't skip
  the form. Older ideas from before the bar can still be edited freely; an idea
  that passed can't be edited down under the bar.
- **Spam signs** (lots of links, ad wording, "contact me on WhatsApp", capitals,
  repeats, gibberish, the same idea twice, someone else's text, several ideas in an
  hour from a new account, links from a day-old account): posted, but kept out of
  the feeds and lists until a moderator clears it. The author is told why right away.
  Members with Trust 300+ (and staff) skip this lane.

Seeds and staff edits are scored but never stopped. The browser can't set the result.

**Staff**: Admin > Idea Bar, Polls & Bills > Idea bar shows how many ideas passed,
the scores (green above the bar, amber under), how often people added more versus
posted a mini idea, and the held ideas (Clear: show it, or Keep it out with a note).
Admins change the bar and the other numbers there (`set_idea_bar_settings`). If
most real ideas land just under the bar, lower it a little.

## 2. Mini ideas

One or two lines (10 to 280 characters). People **Spark** ones they like and press
**I'd help grow it** on ones they'd work on (accounts a day old or more). At 5 such
people (setting `mini_grow_goal`) the mini idea is **ready**: its author gets a
notification to grow it into a full idea. Growing opens the post form with the
words filled in; posting links the two (`mini_idea_promote`) and tells every backer.
After 14 days ready (`mini_adopt_days`), anyone who pressed "I'd help" can adopt it;
the author stays credited on the full idea.

Limits: 10 a day (3 on an account's first day), the same text once a week, 30
replies a day. Spam signs hold a post for a moderator.

## 3. Polls

Kinds: one choice, several choices, yes/no/not sure, and agree/disagree (5 steps).
Scope: the community, or the whole world (results by country). Results show after
you vote, or live if the asker picks that.

Fairness built in:

- **Secret ballot**: per-choice counts and who voted are not readable from the
  tables, only through `poll_results`.
- **Two views**: everyone, and accounts at least 7 days old. When they differ by
  10+ points the poll says so.
- **By country**: voters can say where they vote from (remembered on their device).
  A country shows once 10 people from it have voted (`country_min`), so no one can
  be singled out.
- Asking needs a day-old account; one poll a day in the first week, then 3 a day.
- Reports from accounts over 3 days old hold a poll at 3 reports (`report_hold_at`).

Share links: `/p/<id>` unfurls as a card. The card shows results only once they are
public (closed or live polls), so a link can't leak a hidden result.

## 4. Laws and bills

Staff pick real bills people are talking about and explain them in plain words:
summary, key points, the case for and the case against (each with a source), the
official link, and where to contact a representative. **No side is taken.**

To add one: Admin > Idea Bar, Polls & Bills > Laws and bills > New bill. Save as
a draft, then Publish (needs a summary of 40+ characters, a point for and against,
and the official link). Change the stage as it moves (introduced, committee, up for
a vote, passed, signed, in force, or vetoed, failed, withdrawn, on the ballot); each
change is added to the timeline and followers get a notification. Add curated
polls on a bill from the same screen.

Members say Support, Oppose or Not sure, with an optional reason (shown without
their name), whether they live where it would apply, and their country. Where
people stand shows after you answer, split by everyone, accounts 7+ days old, and
people who live there. The page says plainly that this is not an official vote,
and points people to their representative, a letter to fill in, and the forum.

Share links: `/b/<id>` unfurls as a card with the stage tracker.

## 5. Moderation

Admin > Idea Bar, Polls & Bills > Queue lists mini ideas, replies, polls and bill
reasons that were held by the checks or by reports. Release or remove (with a
reason the author sees). Moderators can also feature, unfeature, take down and
reopen polls on the Polls page itself.

## 6. Ranking: low effort gets less room

Migration: `supabase/migrations/20270104950000_civic_ranking.sql` (run it after
the one above). Tests: `npm run test:civic-ranking`.

Polls, mini ideas and policy drafts get a quality score out of 100, like the idea
bar, and bills get a write-up completeness score. Every list then ranks with the
same kind of formula as the idea feed, and every number is a row in
`feed_ranking_weights`, so Admin > Feed Ranking tunes them (groups **Polls**,
**Mini ideas**, **Laws and policy**).

| What | Quality check | What a low score does |
| --- | --- | --- |
| Polls | A clear question (5 to 30 words, a question mark), context, fair choices (3+, with "Not sure" or "Other"; "A" and "B" don't count), a topic, neutral wording, no shouting or spam | Ranks lower. Under 40 it stays out of Trending, World, Closing soon and Featured, but keeps New and its link |
| Mini ideas | 8+ words, who it helps or why, a topic, own words, no spam | Ranks lower. Under 35 it stays out of Hot, but keeps New |
| Policy drafts | Summary, detail, sections, a place, the problem, cost or enforcement, own words | Ranks lower on the policy desk |
| Bills (staff) | Long summary, key points, 2+ points each way, 2+ sources, contact link, next step | A thin write-up ranks lower; a vote in the next 14 days ranks higher |

No shadow bans: the asker sees "Only in New for now", their score and what to add.
The poll form shows a live question check, and the mini idea box gives a tip.

**Votes from accounts 7+ days old count most** (new accounts count a quarter),
so a wave of new accounts can't lift a poll or a bill.

**Top picks.** Featured shows staff picks first, then up to 6 polls the ranking
picks: question score 70+, 20+ voters with accounts 7+ days old, and no answer
where everyone and 7+ day accounts differ by more than 15 points.

**Staff controls:** Admin > Idea Bar, Polls & Bills > Ranking shows every item's
score and its parts, best first, with boost, demote, pin (not polls; use
Feature), keep out of Trending/Hot, and reset.

## 7. Code

| Part | Code |
| --- | --- |
| Score, lanes and tips | `src/quality/ideaQuality.js`, `src/quality/IdeaBar.jsx`, `src/components/SubmissionForm.jsx` |
| Poll, mini idea and policy checks | `src/quality/civicQuality.js`, `src/quality/QualityMeter.jsx` |
| Pages | `src/civic/MiniIdeasScreen.jsx`, `PollsScreen.jsx`, `BillsScreen.jsx` |
| API and example data | `src/civic/civicApi.js`, `src/civic/demoData.js` |
| Share cards | `src/share/cardTemplate.js` (poll, bill), `api/_lib/share.js` (kinds `p`, `b`) |
