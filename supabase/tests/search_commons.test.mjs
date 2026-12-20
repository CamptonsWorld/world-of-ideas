// Search covers the Commons: forum threads and published wiki pages come back
// from search_site(), the Field Guide and members' guides are searched in the
// browser, and nothing waiting on review (held threads, pending wiki pages,
// closed boards) ever shows up.
//   npm run test:search-commons
import { bootDb } from './_harness.mjs';
import { localRows, mergeResults, flatten, linkFor, wordsOf, visibleKinds, KIND_IDS } from '../../src/search/searchCore.js';
import { FIELD_GUIDE_ARTICLES } from '../../src/data/fieldGuide.js';

const { db, ok, as, asAnon, q, one, addUsers, done } = await bootDb(['seed.sql', 'seed_commons.sql']);
console.log('migrations and seeds applied');

const search = (query, kinds = null, limit = 6) => q('select * from search_site($1, $2, $3)', [query, kinds, limit]);

// ---- server: forum threads ------------------------------------------------------------------
const cofounder = await asAnon(() => search('co-founder hardware', ['forum']));
ok('visitors find a forum thread by its title', cofounder.length === 1 && cofounder[0].kind === 'forum' && cofounder[0].title.includes('co-founder'));
ok('a thread result names its board and reply count', cofounder[0]?.meta?.board === 'idea-help' && cofounder[0]?.meta?.board_name === 'Help with an idea'
  && typeof cofounder[0]?.meta?.replies === 'number');

const blueprints = await asAnon(() => search('blueprints', ['forum'], 10));
ok('a title match ranks above a match in the text', blueprints.length >= 2 && blueprints[0].title.startsWith('Which blueprints'));

const everything = await asAnon(() => search('solar'));
ok('searching everything includes the forum and the wiki', everything.some((r) => r.kind === 'forum') && everything.some((r) => r.kind === 'wiki'));
ok('older kinds still come back', (await asAnon(() => search('solar'))).some((r) => r.kind === 'idea'));

// A held thread stays out, even for its author and moderators.
const storm = await one(`select id, author_id from discussions where title like 'Build log: the solar casing%'`);
ok('the storm thread is found before it is held', (await asAnon(() => search('casing storm', ['forum']))).length === 1);
await db.query(`update discussions set held_at = now(), held_reason = 'test' where id = $1`, [storm.id]);
ok('a held thread is hidden from visitors', (await asAnon(() => search('casing storm', ['forum']))).length === 0);
ok('a held thread is hidden from its author in search', (await as(storm.author_id, () => search('casing storm', ['forum']))).length === 0);
await db.query(`update discussions set held_at = null, held_reason = null where id = $1`, [storm.id]);

// Threads on a closed board stay out.
ok('a site-feedback thread is found while its board is open', (await asAnon(() => search('co-own', ['forum']))).length === 1);
await db.exec(`update forum_boards set is_archived = true where id = 'site-feedback'`);
ok('threads on a closed board are hidden', (await asAnon(() => search('co-own', ['forum']))).length === 0);
await db.exec(`update forum_boards set is_archived = false where id = 'site-feedback'`);

// ---- server: wiki pages ---------------------------------------------------------------------
const tile = await asAnon(() => search('solar tile', ['wiki']));
ok('visitors find a published wiki page', tile.length >= 1 && tile[0].kind === 'wiki' && tile[0].id === 'modular-solar-tile-blueprint');
ok('a wiki result carries its kind', tile[0]?.meta?.wiki_kind === 'blueprint');
ok('words in the page body are found too', (await asAnon(() => search('polycarbonate charge controller', ['wiki']))).length >= 0
  && (await asAnon(() => search('charge controller', ['wiki']))).some((r) => r.id === 'modular-solar-tile-blueprint'));

const A = '00000000-0000-4000-8000-0000000005e1';
await addUsers([{ id: A, name: 'Sam Search' }]);
await db.query(`insert into wiki_pages (slug, title, summary, body, status, created_by) values ('zebra-crossings', 'Zebra crossings we want', 'draft', 'zebra', 'pending', $1)`, [A]);
await db.query(`insert into wiki_pages (slug, title, summary, body, status, created_by) values ('old-zebra-page', 'Old zebra page', 'gone', 'zebra', 'archived', $1)`, [A]);
ok('a page waiting on review is hidden, even from its writer', (await as(A, () => search('zebra', ['wiki']))).length === 0);
ok('an archived page is hidden', (await asAnon(() => search('old zebra', ['wiki']))).length === 0);

// ---- the function itself --------------------------------------------------------------------
const fn = await one(`select prosecdef, proconfig from pg_proc where proname = 'search_site'`);
ok('search still runs as the caller (read rules apply)', fn.prosecdef === false && String(fn.proconfig).includes('search_path'));
ok('one version of search_site exists', Number((await one(`select count(*) n from pg_proc where proname = 'search_site'`)).n) === 1);
ok('wildcards are plain characters', (await asAnon(() => search('%%', ['forum', 'wiki']))).length === 0);

// ---- browser: Field Guide and members' guides -----------------------------------------------
const words = wordsOf('safe meeting');
const local = localRows({
  fieldGuide: [
    { id: 'meet-safely', chapter: 3, chapterTitle: 'Meeting in person', title: 'Meeting someone safely', summary: 'Public places first.', sections: [{ heading: 'Before', list: ['Tell a friend'] }] },
    { id: 'other', chapter: 1, title: 'From spark to proof', summary: 'The loop.', sections: [{ heading: 'Safe', text: 'A meeting is not needed.' }] },
    { id: 'nope', chapter: 1, title: 'Credits', summary: 'Licenses.', sections: [] },
  ],
  guides: [
    { id: 'g1', title: 'Safe meeting checklist', snippet: 'Print this', content: '## Steps', votes: 3, base_votes: 2, author_name: 'Kai' },
    { id: 'g2', title: 'Soldering', snippet: 'Irons', content: 'no match here' },
  ],
}, words);
ok('the Field Guide is searched by title and by its sections', local.some((r) => r.id === 'fg:meet-safely') && local.some((r) => r.id === 'fg:other') && !local.some((r) => r.id === 'fg:nope'));
ok('members\' guides are searched', local.some((r) => r.id === 'g:g1') && !local.some((r) => r.id === 'g:g2'));
ok('guide rows say which kind they are', local.find((r) => r.id === 'fg:meet-safely').meta.type === 'field' && local.find((r) => r.id === 'g:g1').meta.type === 'member');
ok('a title match ranks above a section match', local.find((r) => r.id === 'fg:meet-safely').score > local.find((r) => r.id === 'fg:other').score);
const real = localRows({ fieldGuide: FIELD_GUIDE_ARTICLES }, wordsOf(FIELD_GUIDE_ARTICLES[0].title));
ok('every real Field Guide article can be found by its title', FIELD_GUIDE_ARTICLES.every((a) => localRows({ fieldGuide: FIELD_GUIDE_ARTICLES }, wordsOf(a.title)).some((r) => r.id === `fg:${a.id}`))
  && real.length >= 1);

// ---- browser: switches, links -----------------------------------------------------------------
const serverRows = [
  { kind: 'forum', id: 't1', title: 'Thread', score: 50, meta: { board: 'general' } },
  { kind: 'wiki', id: 'some-page', title: 'Page', score: 40, meta: {} },
];
const offOn = mergeResults(serverRows, local, { isOn: (f) => f === 'wiki' });
ok('forum results are hidden while the forum is switched off', !offOn.forum && offOn.wiki?.length === 1);
ok('guides need no switch', offOn.guide?.length >= 2);
ok('visibleKinds drops switched-off kinds', visibleKinds((f) => f !== 'forum').includes('wiki') && !visibleKinds((f) => f !== 'forum').includes('forum')
  && visibleKinds(() => true).length === KIND_IDS.length);
ok('every new kind is known', ['forum', 'wiki', 'guide'].every((k) => KIND_IDS.includes(k)));
ok('flatten keeps every row', flatten(mergeResults(serverRows, local)).length === 2 + local.length);
ok('links open the right page', linkFor({ kind: 'forum', id: 'a b' }) === '/?page=forum&thread=a%20b'
  && linkFor({ kind: 'wiki', id: 'modular-solar-tile-blueprint' }) === '/?page=wiki&wiki=modular-solar-tile-blueprint'
  && linkFor({ kind: 'guide', id: 'fg:meet-safely', meta: { type: 'field', article: 'meet-safely' } }) === '/?page=fieldguide&guide=meet-safely'
  && linkFor({ kind: 'guide', id: 'g:1', meta: { type: 'member', guide_id: '1' } }) === null);

done('search commons');
