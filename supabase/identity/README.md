# Identity safety: handles, protected names, verification

The rules live in `supabase/migrations/20261219140000_identity_safety.sql`. The list of protected names is built from the text files in `lists/` into `supabase/migrations/20261219140100_protected_names_list.sql`.

## How names work

- **Display name**: free-form, and two people can share one ("Sam"). A display name can't be a well-known person, brand, government body or staff word unless the account is verified as that name.
- **@handle**: unique, 3 to 30 characters of `a-z`, `0-9` and `_`. Everyone gets one automatically at sign-up, based on their display name. No two handles may look alike: `nova_scout`, `novascout` and `n0va.scout` count as the same handle.
- A handle can change once every 14 days. The old one is held for 30 days so only its old owner can take it back.

## The protected list

| List | Count | What happens |
|---|---|---|
| `staff.txt` | ~60 | Words that would pass as the site or its team (admin, support, moderator, World of Ideas). Blocked, lookalikes too. Staff can use them in display names. |
| `first_names_ssa.txt`, `first_names_extra.txt` | ~2,000 | Single first names (john, maria, liam). Reserved as handles only: `john_rivera` is fine, `john` alone is not. Admins can hand one to a real person with `admin_set_handle`. |
| `public_figures.txt`, `us_presidents_vps.txt` | ~700 | Well-known people. Their names, decorated versions (`therealelonmusk`, `elonmusk_official`, `elonmusk2024`) and handles that start or end with the full name (`elonmusk_ideas`) are blocked until the real person is verified. |
| `us_congress.txt` | ~740 | Current members of Congress. Handles protected; display names are not, because many share common names. |
| `government.txt`, `countries.txt` | ~500 | Offices, agencies, countries, US states, big cities. Claimable by the real office. |
| `brands_global.txt`, `sp500.txt` | ~870 | Big brands, platforms, media, universities, sports leagues and the S&P 500. Claimable by the real organization. |
| `system_generic.txt` | ~790 | Site and email words (login, settings, api, postmaster). Blocked as handles. |
| `offensive_*.txt` | ~380 | Slurs and sexual terms. Blocked as whole names or words; the worst ones (`offensive_contains.txt`) are blocked anywhere inside a name. |

When two lists share a name, the earlier one in `scripts/build-protected-names.mjs` wins.

Lookalike checks fold accents and full-width letters, Greek and Cyrillic look-alikes (`а` for `a`), leetspeak (`3l0n`), `rn` for `m` and `vv` for `w`, and strip decorations (`the`, `real`, `official`, `iam`, `_hq`, `_team`, trailing numbers).

**Changing the list.** Edit a file in `lists/` (one name per line, `#` for comments), run `npm run build:protected-names`, and run the new migration file again in the Supabase SQL editor. It only adds names, so it's safe to re-run. Admins can also add or remove single names from the app (Admin > Identity & Verification > Protected names).

## Verification

People ask from their own profile (Get verified). They choose person, creator, organization or government, give the name and the handle they want, and paste proof links. The best proof is a link to their World of Ideas profile placed on their official site or a social account that is already known to be theirs.

Moderators can reject; only admins can approve. Approving:
- sets the verified badge, its type, and the display name to the verified name;
- gives them the handle they asked for, moving anyone who held it to a fresh `user_xxxx` handle (that person is notified);
- marks the name as claimed, so nobody else can use it or a lookalike.

Verified accounts can't rename themselves; staff do it. `revoke_verification` removes a badge.

The `method` and `provider_ref` columns are there so a paid ID check (for example Stripe Identity, about $1.50 a check) can later record its result in the same table without changing the badge logic.

## Impersonation reports

Anyone can report a profile for impersonation (Report impersonation on their profile). The account is put **under review** when 3 different people report it, or straight away when a verified account says "this is pretending to be me". Under review, the profile shows a warning and can't change its name or handle. Moderators then dismiss, reset the name to `user_xxxx`, or ban.

## Existing accounts

The migration gives every existing account a handle (oldest account first). It does not rename anyone. To see existing display names that the new rules would refuse, run:

```sql
select id, display_name, handle, public.woi_identity_problem(display_name, id, 'display_name') as problem
from public.profiles
where public.woi_identity_problem(display_name, id, 'display_name') is not null;
```

## Sources and licenses

- First names: US Social Security Administration baby names (public domain), via [hadley/data-baby-names](https://github.com/hadley/data-baby-names); top 1,000 boys and girls 1950 to 2008, plus a hand-made list of newer and international names.
- Members of Congress, presidents and vice presidents: [unitedstates/congress-legislators](https://github.com/unitedstates/congress-legislators) (CC0). Refresh after each election.
- S&P 500: [datasets/s-and-p-500-companies](https://github.com/datasets/s-and-p-500-companies) (ODC-PDDL).
- Countries: [datasets/country-list](https://github.com/datasets/country-list) (ODC-PDDL).
- System words: [shouldbee/reserved-usernames](https://github.com/shouldbee/reserved-usernames) and [marteinn/The-Big-Username-Blocklist](https://github.com/marteinn/The-Big-Username-Blocklist) (MIT).
- Profanity: [LDNOOBW](https://github.com/LDNOOBW/List-of-Dirty-Naughty-Obscene-and-Otherwise-Bad-Words) (CC BY 4.0), with words that are also common surnames or places removed.
- Public figures, brands, government and staff words: written for this project.
