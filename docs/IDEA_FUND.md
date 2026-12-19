# Idea Fund

A public page (menu > **Idea Fund**, or `/?page=fund`) that lists every dollar that comes into the fund and every dollar that goes out as a grant or fee. Anyone can read it without signing in, and download it as CSV.

Coins are not part of this. Coins stay site credit: never paid out, never turned into dollars, never given to the fund. Keeping the two apart is deliberate (see "Legal" below).

## Pieces

| Piece | File |
|---|---|
| Tables, rules, functions | `supabase/migrations/20261226000000_idea_fund.sql` |
| Demo figures (labelled "Demo") | `supabase/seed_fund.sql`, removed by `supabase/remove_seed.sql` |
| Tests (68 checks) | `supabase/tests/fund.test.mjs`, `npm run test:fund` |
| Page | `src/fund/IdeaFundPage.jsx`, `src/fund/idea-fund.css`, `src/fund/fundApi.js` |

## Rules the database enforces

- **Public and permanent.** Every table is readable by anyone and writable by no one directly. Ledger lines can never be edited or deleted; a mistake is fixed with a reversal that points at the line it cancels, and both stay listed. Only demo rows can be deleted.
- **Dollars only, in cents.** One currency (USD). Each line says where it came through (fiscal sponsor, bank, Stripe, by hand) and can carry the outside transaction id, which can only be recorded once, and a receipt link (https only).
- **Treasurer records money.** Only a treasurer (or the server key) can record money. Money out needs a note; an expense needs a receipt; nothing can go out that the fund does not hold.
- **Grants need several people.** Idea authors and stewards can ask for a grant with a budget that must add up. A grant is approved only when 2 different council members approve it (3 at $1,000 and up; both numbers are settings). The same number of declines declines it. A decline must say why. All decisions and notes are public.
- **Conflict of interest.** Nobody can decide on, or pay, a grant for an idea they author or steward.
- **Community votes are advice.** A council member can link a club vote (`group_proposals`, kind `fund_request`, from the groups thread) to a request. `fund_sync_vote` copies the tally onto the grant so everyone sees it next to the council's decision. A vote never moves money by itself.
- **Closed until set up.** `fund_settings.accepting_requests` starts off. The legal status line and the donate link (an https link to the fiscal sponsor's donation page) are settings too.
- **Public log.** Council changes, settings changes and every grant step are written to `fund_audit`, shown on the page.

## Turning it on

1. Run the migration (SQL editor), then `seed_fund.sql` if you want the demo figures on a test project.
2. Appoint people (as an admin, in the SQL editor or from an admin tool later):
   ```sql
   select fund_set_council('<profile id>', 'treasurer');
   select fund_set_council('<profile id>', 'council');   -- at least 2 besides anyone asking for grants
   ```
3. When the legal setup is done:
   ```sql
   select fund_update_settings('{"legal_status": "Held by ... (a 501(c)(3)). Gifts are tax-deductible.",
                                 "fiscal_sponsor": "...", "donate_url": "https://...", "accepting_requests": true}');
   ```
4. Record money as it lands at the fiscal sponsor (Ledger tab > Record money). The demo figures disappear as soon as the first real line exists. `select fund_update_settings('{"show_demo": false}')` hides them earlier.

## Not built yet

- Automatic import from the fiscal sponsor or Stripe. `fund_record_entry` already accepts calls from the server key with an `external_ref`, so an import job can be added without schema changes.
- Taking donations on this site. On purpose: donations should go to the fiscal sponsor's own page until a lawyer says otherwise.
- An admin screen for appointing the council (SQL for now).

## Legal

This is software, not legal advice. Before real money: pick the legal home for the money (a fiscal sponsor is the recommended start), have a lawyer read the grant rules and the donation wording, and keep coins out of it. The full recommendation and the list of questions for a lawyer is in the project's "Idea Fund: legal path" document.
