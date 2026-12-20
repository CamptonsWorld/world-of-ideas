// Makes a VAPID key pair for phone alerts (Web Push).
//   npm run push:keys
// Paste both into Supabase (Edge Functions > Secrets, or `supabase secrets set`):
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT=mailto:you@worldofideas.earth
// The private key stays in Supabase only: never in Vercel, a VITE_ variable or the repo.
// Make the keys once. New keys mean every device has to turn alerts on again.
import { generateVapidKeys } from '../supabase/functions/_shared/webpush.mjs';

const { publicKey, privateKey } = await generateVapidKeys();
console.log(`VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey}`);
console.log('VAPID_SUBJECT=mailto:hello@worldofideas.earth');
