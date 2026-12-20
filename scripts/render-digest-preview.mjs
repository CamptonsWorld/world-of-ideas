// Writes docs/notifications/digest-preview.html: the weekly email with sample
// numbers, to check the design in a browser.
//   npm run digest:preview
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { renderDigest } from '../supabase/functions/_shared/digestEmail.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const sample = {
  name: 'Campton', sparks: 14, comments: 5, new_followers: 3, unread: 7,
  my_ideas: [
    { id: 'demo-1', title: 'Shade trees for every Phoenix bus stop', sparks: 9 },
    { id: 'demo-2', title: 'A tool library in every public library', sparks: 5 },
  ],
  updates: [
    { text: 'Maya asked to join your crew on "Shade trees for every Phoenix bus stop".', link: '/?idea=demo-1' },
    { text: 'Your task "Map the 20 hottest stops" was marked done. Nice work!', link: '/?idea=demo-1' },
  ],
  clubs: [{ id: 'club-1', name: 'Phoenix Makers', joined: 4 }],
  trending: [
    { id: 'demo-3', title: 'Free solar repair cafés on Saturdays', sparks: 31 },
    { id: 'demo-4', title: 'Rainwater barrels for 1,000 homes', sparks: 22 },
    { id: 'demo-5', title: 'Open map of safe bike routes to school', sparks: 18 },
  ],
  tasks: [
    { idea_id: 'demo-6', title: 'Design a one-page flyer', idea: 'Neighborhood fridge network', size: 'hour' },
    { idea_id: 'demo-7', title: 'Call three local nurseries about tree donations', idea: 'Shade trees for every bus stop', size: 'day' },
  ],
};
const mail = renderDigest(sample, { siteUrl: 'https://worldofideas.earth', unsubscribeUrl: 'https://worldofideas.earth/?unsubscribe=00000000-0000-4000-8000-000000000000' });
const out = path.join(root, 'docs/notifications');
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'digest-preview.html'), mail.html);
fs.writeFileSync(path.join(out, 'digest-preview.txt'), `Subject: ${mail.subject}\n\n${mail.text}\n`);
console.log(`Subject: ${mail.subject}`);
console.log(`Wrote ${path.relative(root, out)}/digest-preview.html and .txt`);
