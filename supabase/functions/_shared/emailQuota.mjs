// How many weekly emails may go out now without eating into sign-in emails.
//
// Sign-in links and password resets go through the same Resend account. Its
// free plan allows 100 emails a day (midnight to midnight UTC) and 3,000 a
// month, and reports what is used in two response headers:
//   x-resend-daily-quota    used today (sent on the free plan only)
//   x-resend-monthly-quota  used this month
// So the digest stops while half of the day and a third of the month are left.
// On a paid plan the daily header is gone and only digest_daily_cap applies.
export const FREE_DAY = 100;
export const FREE_MONTH = 3000;
export const KEEP_DAY = 50;
export const KEEP_MONTH = 1000;
// Sent before anything is known about today's use.
export const FIRST_CHUNK = 5;

const used = (headers, name) => {
  const raw = headers.get(name);
  const n = raw === null || raw.trim() === '' ? NaN : Number(raw);
  return Number.isFinite(n) ? n : null;
};

// Emails that may still go out today, from the last response's headers.
export const roomAfter = (headers) => {
  const day = used(headers, 'x-resend-daily-quota');
  if (day === null) return 100;
  const month = used(headers, 'x-resend-monthly-quota') ?? 0;
  return Math.max(0, Math.min(FREE_DAY - KEEP_DAY - day, FREE_MONTH - KEEP_MONTH - month));
};

// Resend refused because the day's or month's emails (or this second's
// requests) are used up. Those people wait for another day.
export const outOfQuota = (status, body) =>
  status === 429 || /quota_exceeded/.test(String(body?.name || body?.type || ''));
