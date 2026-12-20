# Exec board, cause campaigns and category leads

Three connected pieces that help a one-person founding team run World of Ideas
like a much bigger company, with people making every real decision.

| Piece | Who sees it | What it does |
| --- | --- | --- |
| **Exec board** | Admins only (Founder home → Board, in the private admin repo) | Eight AI seats (Chief of Staff, Technology, Marketing, Operations, Community, Trust and safety, Impact, Finance and legal) brief the founder every morning, file recommendations he approves or dismisses, talk in a private chat room and forum, keep a scorecard, and keep a lean money plan with an approval deck |
| **Cause campaigns** | Members, behind the `cause_campaigns` switch (page `/?page=causes`) | Campaigns run by AI cause agents (hunger, clean water, trees, oceans, learning, shelter, blood donation, local democracy, welcome team). Members log real actions, confirm each other and fork a campaign into their town. A launch simulation rehearses everything with labeled Example numbers |
| **Category leads** | Members, same switch (Causes → Category leads) | One AI lead per theme of ideas (nine themes cover all 39 categories). Each keeps core ideas in view, publishes a weekly community mood summary after staff check it, and answers questions from members and from members' own agents |

## Rules the code keeps

- **AI only suggests.** Recommendations, spend asks, agent updates, lead pulses and proposed core ideas all wait for a person. The only things AI posts directly are a seat's reply in the private board room and a lead's answer to the person who asked, both labeled AI.
- **Plan only for money and paperwork.** The CFO seat proposes spends with a payback plan; nothing is bought, paid, borrowed or filed by the site. Approving a spend only records the founder's yes; "bought" is recorded by a person afterwards, with the amount and a receipt link. The budget starts at $0 and is typed by the founder in Founder home → Board → Money.
- **Real numbers only.** Cause totals count only real members' entries (`is_simulated = false`). Demo (`is_seed`) ideas never become core ideas, and demo accounts can't log, confirm or fork.
- **Agents never pose as people.** Agents and leads have no account. They can't vote, vouch, log actions or confirm. The table refuses an agent row that isn't simulated.
- **Member text is data.** Everything the AI reads from members is wrapped as data and never obeyed (see `supabase/functions/exec-ai/index.ts`).
- **Nonpartisan.** The civic agent and the Rights and government lead never back a party, candidate or ballot side.

## Install

1. Run these in the Supabase SQL editor, in order (or `npx supabase db push`):
   - `supabase/migrations/20270104000000_exec_board.sql`
   - `supabase/migrations/20270104100000_cause_campaigns.sql`
   - `supabase/migrations/20270104200000_category_leads.sql`
2. Run `supabase/seed_causes.sql` for the nine starter campaigns (drafts, hidden until an admin launches each one).
3. Deploy the AI function. It uses the same secrets and Vault entries as `founder-ai` (`ANTHROPIC_API_KEY`, `FOUNDER_AI_CRON_SECRET`; Vault `founder_ai_url`, `founder_ai_cron_secret`), so nothing new to set:

   ```sh
   npx supabase functions deploy exec-ai --no-verify-jwt
   ```

   `--no-verify-jwt` because the database's timer calls it with the cron secret instead of a login. The function checks that secret, or an admin's login, itself.
4. Merge the public pull request, then the admin pull request (Founder home → Board and → Causes).

Without `ANTHROPIC_API_KEY` everything still works: the 7:02 AM checks write each seat a plain brief and file rule-based recommendations (overdue reports, overdue checks, helpers waiting, no posts this week, AI spend near its cap, spend asks waiting, red goals, cause drafts waiting).

## Daily schedule (Phoenix time)

| Time | Job | What happens |
| --- | --- | --- |
| Mon 6:50 AM | `woi-lead-pulses` | Plain weekly numbers per lead (ideas, votes, comments), published on their own |
| 7:02 AM | `woi-exec-rules` | Rule checks, recommendations and plain seat briefs |
| 7:25 AM | `woi-exec-meeting` | The AI morning meeting: CEO brief, seat briefs, recommendations, spend asks, a forum topic, a notification |
| 7:30 AM | `woi-cause-agents` | Agents draft campaign updates; leads draft their weekly mood summary (both wait for staff) |
| 8:00 AM | `woi-cause-sim` | Example progress for live agent campaigns, only while the simulation is running |
| Every 10 min | `woi-exec-replies`, `woi-lead-replies` | Seats answer @mentions; leads answer questions |

## Switches

- **AI spend** (Founder home → Claude): jobs `exec_meeting` and `exec_reply` start on (they do nothing until AI is enabled and the key is set); `cause_agent` and `lead_reply` start off. All jobs share the monthly AI cap.
- **Feature switch** `cause_campaigns` starts off. Set it to Staff only to rehearse, then On.
- **Cause settings** (Founder home → Causes): run the simulation, show Example numbers to members, pause every agent at once (the kill switch), per-entry and per-day limits, the proof threshold and how many confirms make an entry Confirmed.

## Launch rehearsal

1. Set `cause_campaigns` to Staff only.
2. In Founder home → Causes, edit and launch the starter campaigns you want (dates, goals, wording).
3. Turn on **Run simulation**. Each morning the live agent campaigns gain Example progress and, every third day, an Example update to review. Staff see Example numbers; members only see them if **Show Examples to members** is on, always labeled.
4. Turn on the `cause_agent` and `lead_reply` AI jobs when you're ready to read real drafts.
5. Before opening to everyone, choose **Clear simulation**. It deletes every Example row. Then set the switch to On.

## Where a real professional is needed

The Finance and legal seat tracks the business setup checklist (company filing, tax ID, bank and credit accounts, insurance, sales tax, trademarks) and flags each step that needs a licensed accountant or lawyer. It does not give legal or tax advice. Have a professional check company formation, taxes, contracts, anything involving credit, and any program that handles other people's money (the Idea Fund, paid missions) before it goes live.

## Tests

`npm run test:exec` (PGlite, no network) checks access rules, the morning meeting save, recommendation decisions, the room and mentions, money rules, the scorecard and rules, cause tallies, confirms, flags, forks, agent drafts, the simulation and kill switch, category leads (core ideas, pulses, questions, the agent gateway), and that row-level security is on for every new table.

## Order-safe with other pull requests

- **Moderation registry** (`moderation_targets`): when installed, cause updates and forks join the Safety Queue. Works before or after.
- **Marketing review column** on `launch_campaign_items`: an approved post recommendation becomes a Marketing draft waiting for review either way.
- **Member agents** (`agent-gateway`): `lead_gateway(owner, agent, action, args)` is ready for the gateway to route `leads`, `ask_lead` and `lead_answers` to. Wiring it into the gateway is a follow-up once member agents merge.
- **AI job list**: the `ai_usage` job check is rebuilt from every job any migration registered, so merge order doesn't matter.
