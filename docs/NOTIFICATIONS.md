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

* **Resend free plan: 100 emails a day, 3,000 a month**, and sign-in emails count too if Supabase
  Auth sends through Resend. So the digest sends **at most 50 a day** and spreads the rest over the
  next days (everyone still gets one a week until about 350 weekly readers). Change the cap:
  `select set_notify_settings(p_digest_daily_cap => 80);` (as an admin). Resend Pro ($20/month,
  50,000 emails) lifts it.
* **Push alerts are free** (browser push services). Supabase free plan covers the function calls.

## Turning it on

### 1. Phone alerts

1. Make the keys once: `npm run push:keys`. It prints three lines.
2. Supabase > Edge Functions > Secrets: add `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`,
   `VAPID_SUBJECT` (`mailto:` plus your email). The private key stays in Supabase only.
3. Add `NOTIFY_CRON_SECRET` (any long random string) to the same secrets.
4. Deploy: `supabase functions deploy notify --no-verify-jwt`
   (no JWT check: mail apps and pg_cron call it without a session; the cron secret protects the jobs).
5. Supabase > SQL editor, so pg_cron can call it:
   ```sql
   select vault.create_secret('https://ntugltfyugwnnelihsgo.supabase.co/functions/v1/notify', 'notify_url');
   select vault.create_secret('<the same NOTIFY_CRON_SECRET>', 'notify_cron_secret');
   ```
6. Founder home > Launch: `phone_app` to **staff**, open the site on your phone, Your space >
   Alerts and email > Install, then turn alerts on. On iPhone, add it to the home screen from
   Safari's Share menu first (Apple only allows alerts from home-screen apps, iOS 16.4+).

The browser fetches the public key from the function, so nothing is needed in Vercel. (Optional:
set `VITE_VAPID_PUBLIC_KEY` in Vercel to skip that request.)

### 2. Weekly email

1. Resend: verify the domain `worldofideas.earth` (Resend shows DNS records to add in Porkbun;
   the sign-in email setup uses the same domain, so do it once).
2. Supabase secrets: `RESEND_API_KEY`. Steps 3 to 5 above if not done yet.
3. Sender address: `digest@worldofideas.earth` by default. Change it with
   `select set_notify_settings(p_digest_from => 'World of Ideas <hello@worldofideas.earth>');`
4. Founder home > Launch: `email_digest` to **staff**. The next 8:00 AM run sends staff their
   digest (accounts at least 3 days old, with something to report). Preview the design any time:
   `npm run digest:preview` writes `docs/notifications/digest-preview.html`.

## Checking on it

```sql
select notify_stats();                                   -- devices, alerts, emails today and this week
select * from email_log order by id desc limit 20;       -- each email: sent, failed (with reason) or skipped
select * from push_queue where sent_at is null;          -- alerts waiting
```

Turning a switch off stops new alerts and emails at once. Anyone can stop the weekly email from
the link in it, or in Your space > Alerts and email.
