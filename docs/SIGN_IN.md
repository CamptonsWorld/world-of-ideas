# Sign-in providers

World of Ideas signs people in with Supabase Auth: Google, Apple, GitHub,
Discord, X, an email link (magic link), or email and password.

The sign-in sheet asks Supabase which providers are switched on
(`GET /auth/v1/settings`), so a button appears as soon as its provider is
enabled in the dashboard. No redeploy needed. `VITE_AUTH_PROVIDERS=google,github`
overrides the list (handy for local work).

## Supabase settings

Authentication > URL Configuration
- Site URL: `https://worldofideas.earth`
- Redirect URLs: `https://worldofideas.earth/**`, `https://world-of-ideas.vercel.app/**`,
  `http://localhost:5173/**`

Every provider uses the same callback:
`https://ntugltfyugwnnelihsgo.supabase.co/auth/v1/callback`

## Providers

| Provider | Where to make the app | Supabase provider | Notes |
| --- | --- | --- | --- |
| Google | Google Cloud console > APIs & Services > Credentials > OAuth client ID (Web) | Google | Consent screen: app name, support email, worldofideas.earth as authorised domain. Scopes: email, profile, openid. |
| GitHub | github.com > Settings > Developer settings > OAuth Apps | GitHub | Homepage `https://worldofideas.earth`. |
| Discord | discord.com/developers > Applications > OAuth2 | Discord | Add the callback under Redirects. |
| X | developer.x.com > Project > App > User authentication settings | X / Twitter (OAuth 2.0) | Web App, Read, "Request email from users" on; needs Terms and Privacy URLs. Uses the OAuth 2.0 Client ID and Secret, not the API key. |
| Apple | developer.apple.com (Apple Developer Program, $99/yr) | Apple | Services ID + Sign in with Apple key. The secret is a JWT that expires every 6 months. |

## What every way in still goes through

- **Bot check.** Turnstile must pass before a provider button or email link
  works. Supabase verifies the token for email links and passwords; providers
  run their own bot checks, and the database rate limits apply to everyone.
- **Age.** Sign-up asks the age range first, for every method. Provider
  sign-ups come back to a "Finish setting up" step (`src/auth/FinishSignup.jsx`)
  that saves the band with `set_my_age_band` (once only) and lets people fix
  their display name and @handle. Under 13 deletes the brand-new account
  (`decline_underage_signup`).
- **Paused sign-ups.** `woi_signup_guard` on `auth.users` blocks new provider
  accounts too.

Database: `supabase/migrations/20261229000000_social_sign_in.sql`, tests:
`npm run test:social`.

## Email links, password resets and the trip back

Email links and "Forgot password?" need Supabase Auth to send email to anyone.
The built-in sender only reaches the project's own team (two emails an hour),
so the project sends through Resend: Authentication > Emails > SMTP Settings,
host `smtp.resend.com`, port 465, user `resend`, password = a Resend API key
with sending access, sender `no-reply@worldofideas.earth`. The domain's DKIM,
SPF (`send`, `rsend`) and DMARC records are at Porkbun.

The `email_links` switch (migration `20270105600000_email_links_switch.sql`)
decides what the sign-in sheet offers. Off: email sign-in is email + password
only, no "Forgot password?". On: "Email me a link" is the default and
"Forgot password?" sends a reset link that opens "Set a new password"
(`src/auth/PasswordRecovery.jsx`). Turn it on with
`select set_feature('email_links', 'on');` once a test email arrives.

Visitors who tap something that needs an account get the Join sheet with a
reason (`askToJoin()` in `src/auth/joinPrompt.js`, or `<JoinLink>` for a line
of text). Every way in, including Google and email links, comes back to the
page they were on with the same idea, profile, thread or mission open
(`returnUrl()`, inside the `worldofideas.earth/**` redirect allow-list).
Tests: `npm run test:join`.

