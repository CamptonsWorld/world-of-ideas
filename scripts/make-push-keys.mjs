// Makes a VAPID key pair for phone alerts (Web Push), for local tries only.
//   npm run push:keys
// The live site doesn't need it: the notify function makes its own pair on
// first use and keeps it in Supabase Vault (docs/NOTIFICATIONS.md).
import { generateVapidKeys } from '../supabase/functions/_shared/webpush.mjs';

const { publicKey, privateKey } = await generateVapidKeys();
console.log(`VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey}`);
console.log('VAPID_SUBJECT=mailto:hello@worldofideas.earth');
