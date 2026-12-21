// Checks the cover photos for example and starter ideas (src/data/ideaCovers.js).
// Run: npm run test:covers
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { IDEA_COVERS, ideaCover, ideaCoverSrc } from '../../src/data/ideaCovers.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const uuid = (s) => { const h = createHash('md5').update(s).digest('hex'); return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`; };
let failed = 0;
const check = (name, ok, extra = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${ok || !extra ? '' : `: ${extra}`}`); if (!ok) failed += 1; };

// Every seeded idea id, read from the SQL files.
const sql = (f) => readFileSync(join(root, 'supabase', f), 'utf8');
const seedKeys = Array.from({ length: 26 }, (_, i) => `woi-seed-idea-${i + 1}`);
const solarKeys = [...new Set([...sql('seed_solarpunk.sql').matchAll(/md5\('(woi-solarpunk-\d+)'\)::uuid, \$woi\$/g)].map((m) => m[1]))];
const starterSql = sql('seed_starter.sql');
const ideasBlock = starterSql.slice(starterSql.indexOf('insert into public.ideas'), starterSql.indexOf('insert into', starterSql.indexOf('insert into public.ideas') + 10));
const starterKeys = [...new Set([...ideasBlock.matchAll(/md5\('(woi-starter-idea-[a-z0-9-]+)'\)::uuid, \$woi\$/g)].map((m) => m[1]))];
check('seed.sql still makes 26 demo ideas', /\(26, \d,/.test(sql('seed.sql')));
check('36 solarpunk ideas found', solarKeys.length === 36, String(solarKeys.length));
check('28 starter ideas found', starterKeys.length === 28, String(starterKeys.length));

const all = [...seedKeys, ...solarKeys, ...starterKeys];
const missing = all.filter((k) => !ideaCover(uuid(k)));
check('every example and starter idea has its own cover', missing.length === 0, missing.join(', '));

const entries = Object.entries(IDEA_COVERS);
check('no cover is used twice', new Set(entries.map(([, c]) => c.src)).size === entries.length);
check('keys are the idea ids', entries.every(([id, c]) => id === uuid(c.key)));
const badFiles = entries.filter(([, c]) => !existsSync(join(root, 'public', c.src)) || statSync(join(root, 'public', c.src)).size < 20000);
check('every cover file is in public/covers', badFiles.length === 0, badFiles.map(([, c]) => c.src).join(', '));
const OK = /^(Public domain|CC0|CC BY(-SA)? \d\.\d)$/;
check('every licence allows commercial use', entries.every(([, c]) => OK.test(c.license) && c.licenseUrl.startsWith('https://')));
check('every cover credits an author and its source page', entries.every(([, c]) => c.author && c.source.startsWith('https://commons.wikimedia.org/wiki/File:')));
check('no cover is hotlinked', entries.every(([, c]) => c.src.startsWith('/covers/')));
const credits = readFileSync(join(root, 'public', 'covers', 'CREDITS.md'), 'utf8');
check('CREDITS.md lists every cover', entries.every(([, c]) => credits.includes(c.src.replace('/covers/', ''))));
check('ideaCoverSrc: own picture lookups', ideaCoverSrc({ id: uuid('woi-seed-idea-1') }) === '/covers/seed-idea-1.jpg' && ideaCoverSrc({ id: 'nope' }) === null && ideaCoverSrc(null) === null);
check('category fallbacks are self-hosted', ['ecology', 'spiritual'].every((c) => existsSync(join(root, 'public', 'covers', `category-${c}.jpg`))));

console.log(failed ? `\n${failed} cover check(s) failed` : '\nAll cover checks passed');
process.exit(failed ? 1 : 0);
