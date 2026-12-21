-- Email sign-in links and "Forgot password?" (src/components/AuthModal.jsx).
--
-- Both need Supabase Auth to send email to anyone. Without custom SMTP the
-- built-in sender only reaches the project's own team, two emails an hour, so
-- the sign-in sheet uses a password until this switch is on. Turn it on once
-- Authentication > Emails > SMTP Settings sends through Resend:
--   select set_feature('email_links', 'on');
-- While it is off, Google, GitHub, Discord and email + password all still work.

insert into public.feature_flags (key, label, description, state, sort) values
  ('email_links', 'Email sign-in links and password resets',
   'Sign-in sheet offers "Email me a link" and "Forgot password?". Needs custom SMTP (Resend) in Supabase Auth.',
   'off', 60)
on conflict (key) do nothing;
