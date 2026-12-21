# Weekly email and phone alerts

Two switches in **Founder home > Launch**, both **off** until you turn them on:

| Switch | What it does |
| --- | --- |
| `email_digest` | A weekly email: sparks, comments and new followers on your ideas, unread updates, club news, rising ideas and a few open tasks. Quiet weeks are skipped. |
| `phone_app` | The site installs like an app (home screen, no app store) and sends alerts for notifications and direct messages. |

Set either one to **staff** first: only moderators and admins get it, so you can try it on your own phone and inbox.

## How it works

* **Database** (`supabase/migrations/20261231830000_digest_and_push.sql`): member choices
  (`notification_prefs`), devices (`push_subscriptions`), the alert queue (`push_queue`, filled by
  triggers on `notifications` and `messages`), the email log (`email_log`) and the sender settings
  (`notify_settings`). Tests: `npm run test:notify`.
* **Sender**: the `notify` Edge Function (`supabase/functions/notify/`). pg_cron calls it every
  minute for alerts (only when some are waiting) and daily at 15:00 UTC (8:00 AM Phoenix) for the
  digest. Push encryption and signing use plain WebCrypto (`_shared/webpush.mjs`), no extra service.
* **App**: `src/notify/` (Alerts and email sheet, install help, unsubscribe page),
  `public/manifest.webmanifest`, `public/sw.js`, `public/icons/` (made by `node scripts/make-app-icons.mjs`).

### Rules it keeps

* Nothing goes out while a switch is off.
* The weekly email is **on by default for adults, off for 13-17s** (they can turn it on). Every
  email has a one-click unsubscribe (mail-app button) and a "Stop these emails" link.
* Direct message alerts say who wrote, never what they wrote.
* A notification a browser wrote straight into the table becomes a fixed sentence ("Ada followed
  you"), so nobody can push made-up text to someone's lock screen.
* At most 8 alerts an hour per person (3 from any one person), quiet hours respected; urgent
  child-safety alerts to staff skip both.
* Device addresses must belong to a real push service (Google, Mozilla, Apple, Microsoft).
* Demo (Example) ideas, banned accounts and unconfirmed emails never appear in or receive digests.

## Free tier limits

* **Resend free plan: 100 emails a day (UTC), 3,000 a month**, and sign-in emails count too because
  Supabase Auth sends through Resend. **Sign-in comes first:** the digest sends 5, reads how much of
  today's allowance Resend says is used, and stops while 50 of the day and 1,000 of the month are
  still free (`_shared/emailQuota.mjs`). It also never sends more than `digest_daily_cap` (50) a day.
  People it has no room for get theirs on a later day; nobody loses their week.
* Change the cap: `select set_notify_settings(p_digest_daily_cap => 80);` (as an admin). On a paid
  Resend plan ($20/month, 50,000 emails) the daily check switches itself off and only the cap counts.
* **Push alerts are free** (browser push services). They use Supabase function calls, nothing else.

## Turning it on

The server makes its own secrets: the timers' secret (`notify_cron_secret`) when the migration runs,
and the push key pair (`notify_vapid`) the first time the function needs it. Both stay in Supabase
Vault. The only key to paste is Resend's.

1. Run the migrations (the last one is `20270106400000_alerts_setup.sql`).
2. Deploy the function: `supabase functions deploy notify --no-verify-jwt`. No JWT check: mail apps
   and pg_cron call it without a session, and `notify_cron_ok()` checks the timers' secret.
   In the dashboard instead: Edge Functions > Deploy a new function > Via Editor, add `index.ts` and
   the three `_shared` files it imports, then turn **Verify JWT** off in its settings.
3. Tell the timers where it is (this address differs per project):
   ```sql
   select vault.create_secret('https://ntugltfyugwnnelihsgo.supabase.co/functions/v1/notify', 'notify_url');
   ```
4. Weekly email only: Resend > API keys, make one with **Sending access**, and paste it in Supabase >
   Edge Functions > Secrets as `RESEND_API_KEY`. The domain `worldofideas.earth` is already verified.
5. Test: `select woi_notify_kick('digest_test');` emails this week's digest to admins, marked [Test],
   whatever the switch says. For alerts, set `phone_app` to **staff**, open the site on your phone,
   Your space > Alerts & email, and turn alerts on. On iPhone, add the site to the home screen from
   Safari's Share menu first (Apple only allows alerts from home-screen apps, iOS 16.4+).
6. Founder home > Launch: turn `phone_app` and `email_digest` **on**.

The weekly email goes out at 8:00 AM Phoenix, to accounts at least 3 days old with something to
report. Preview the design: `npm run digest:preview` writes `docs/notifications/digest-preview.html`.
Change the sender with `select set_notify_settings(p_digest_from => 'World of Ideas <hello@worldofideas.earth>');`

Never replace the push keys (`notify_vapid`): every device would have to turn alerts on again.

## Checking on it

```sql
select notify_stats();                                   -- devices, alerts, emails today and this week
select * from email_log order by id desc limit 20;       -- each email: sent, failed (with reason) or skipped
select * from push_queue where sent_at is null;          -- alerts waiting
```

Turning a switch off stops new alerts and emails at once. Anyone can stop the weekly email from
the link in it, or in Your space > Alerts and email.
