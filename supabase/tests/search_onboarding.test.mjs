// Checks site search and the 60-second welcome: the browser-side ranking and
// picks, and the database rules for search_site() and member_onboarding (PGlite).
//   npm run test:search
import { PGlite } from '@electric-sql/pglite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import { normalizeQuery, wordsOf, hitAll, titleScore, localRows, mergeResults, flatten, linkFor, addRecent, KIND_IDS } from '../../src/search/searchCore.js';
import { clubThemes, rankClubs, rankIdeas, rankTasks, pickFirstSteps, cleanPicks, THEME_IDS, WAY_IDS, WAYS } from '../../src/onboarding/picks.js';
import { LENSES } from '../../src/utils/libraryForYou.js';

process.on('uncaughtException', (e) => { console.log('ERROR:', e.message, e.where || '', e.detail || ''); process.exit(2); });
process.on('unhandledRejection', (e) => { console.log('ERROR:', e.message, e.where || '', e.detail || ''); process.exit(2); });

let failed = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} ${extra}`); if (!cond) failed++; };

// ---- search, in the browser -------------------------------------------------------------
ok('queries are trimmed, single-spaced and capped', normalizeQuery('  Solar   Grid ') === 'solar grid' && normalizeQuery('x'.repeat(300)).length === 100);
ok('at most six words', wordsOf('a b c d e f g h').length === 6);
ok('every word has to match', hitAll('Clean Water Commons', ['water', 'clean']) && !hitAll('Clean Water Commons', ['water', 'banana']));
ok('no words never matches', !hitAll('anything', []));
ok('exact title beats a prefix beats words beats elsewhere',
    titleScore('solar commons', 'solar commons', ['solar', 'commons']) > titleScore('solar commons grid', 'solar commons', ['solar', 'commons'])
    && titleScore('solar commons grid', 'solar commons', ['solar', 'commons']) > titleScore('the commons of solar', 'solar commons', ['solar', 'commons'])
    && titleScore('the commons of solar', 'solar commons', ['solar', 'commons']) > titleScore('rooftops', 'solar commons', ['solar', 'commons']));

const words = wordsOf('water');
const local = localRows({
    ideas: [
        { id: 'i1', title: 'Clean Water Commons', description: 'Wells and filters', category: 'ecology', votes: 900 },
        { id: 'i2', title: 'Rain gardens', description: 'Catch storm water on every block', category: 'urban', votes: 20 },
        { id: 'i3', title: 'Bike lanes', description: 'Safer streets', category: 'urban', votes: 5000 },
    ],
    people: [
        { id: 'p1', display_name: 'Wendy Water', job: 'Hydrologist', followers_count: 10 },
        { id: 'p2', display_name: 'Banned', job: 'water', is_banned: true },
    ],
    clubs: [{ id: 'c1', name: 'Water Keepers', description: 'River cleanups', members: ['a', 'b'] }],
    library: [{ id: 'clean-water-guide', kind: 'guide', title: 'Water filters you can build', summary: 'Slow sand', weight: 2 }],
}, words);
ok('local search finds every kind', ['idea', 'person', 'club', 'library'].every((k) => local.some((r) => r.kind === k)));
ok('a title match ranks above a match in the text', local.find((r) => r.id === 'i1').score > local.find((r) => r.id === 'i2').score);
ok('ideas that do not match are left out', !local.some((r) => r.id === 'i3'));
ok('banned people never show', !local.some((r) => r.id === 'p2'));

const server = [
    { kind: 'idea', id: 'i1', title: 'Clean Water Commons (fresh)', score: 120, meta: {} },
    { kind: 'work', id: 't1', title: 'Map wells', score: 50, meta: { type: 'task', idea_id: 'i1' } },
    { kind: 'work', id: 'm1', title: 'River cleanup', score: 60, meta: { type: 'mission' } },
    { kind: 'work', id: 'r1', title: 'Water engineer', score: 40, meta: { type: 'role' } },
    { kind: 'work', id: 'x1', title: 'Unknown', score: 99, meta: { type: 'nope' } },
];
const merged = mergeResults(server, local, { perKind: 6, isOn: (f) => f === 'roles_marketplace' });
ok('server copy wins over the local one', merged.idea.filter((r) => r.id === 'i1').length === 1 && merged.idea[0].title.includes('fresh'));
ok('work behind a closed feature is hidden', !merged.work.some((r) => r.id === 'm1') && merged.work.some((r) => r.id === 'r1'));
ok('plan tasks always show (core site)', merged.work.some((r) => r.id === 't1'));
ok('unknown kinds of work are dropped', !merged.work.some((r) => r.id === 'x1'));
ok('one kind can be searched on its own', Object.keys(mergeResults(server, local, { kinds: ['club'] })).join() === 'club');
ok('perKind caps each group', mergeResults([], Array.from({ length: 9 }, (_, n) => ({ kind: 'club', id: `c${n}`, title: `C${n}`, score: n })), { perKind: 4 }).club.length === 4);
const flat = flatten(merged);
ok('flat list leads with the strongest kind', flat[0].kind === 'idea' && flat.length === Object.values(merged).flat().length);
ok('links open the right page', linkFor({ kind: 'idea', id: 'a b' }) === '/?idea=a%20b'
    && linkFor({ kind: 'person', id: 'p' }) === '/?profile=p'
    && linkFor({ kind: 'club', id: 'c' }) === '/?club=c'
    && linkFor({ kind: 'library', id: 'plan:solar-commons', meta: { library_kind: 'flagship', slug: 'solar-commons' } }) === '/?page=library&plan=solar-commons'
    && linkFor({ kind: 'library', id: 's:42', meta: { library_kind: 'tool' } }) === '/?page=library&item=s%3A42'
    && linkFor({ kind: 'work', id: 't', meta: { type: 'task', idea_id: 'i' } }) === '/?idea=i&tab=plan'
    && linkFor({ kind: 'work', id: 'r', meta: { type: 'role' } }) === '/?role=r'
    && linkFor({ kind: 'work', id: 'm', meta: { type: 'mission' } }) === '/?mission=m'
    && linkFor({ kind: 'work', id: 'e', meta: { type: 'event' } }) === '/?event=e');
ok('recent searches: newest first, no repeats, max six', JSON.stringify(addRecent(['Solar', 'b', 'c', 'd', 'e', 'f'], 'solar')) === JSON.stringify(['solar', 'b', 'c', 'd', 'e', 'f'])
    && addRecent([], 'x').length === 0);

// ---- onboarding picks --------------------------------------------------------------------
ok('ways are Library lenses (so the Library follows them)', WAY_IDS.every((w) => LENSES.some((l) => l.id === w)) && WAYS.length === LENSES.length);
ok('"earth" is not "art", "aid" is not "ai"', !clubThemes({ name: 'Earth crew' }).includes('culture') && !clubThemes({ name: 'Mutual aid' }).includes('tech'));
ok('clubs match themes by their words', clubThemes({ name: 'Green Guardians', description: 'Permaculture and solarpunk' })[0] === 'planet'
    && clubThemes({ name: 'Technomancers', description: 'Builders of the digital frontier. AI and blockchain.' }).includes('tech'));
const me = 'me';
const clubs = [
    { id: 'g1', name: 'Green Guardians', description: 'Permaculture and solarpunk advocates', members: ['x', 'y'] },
    { id: 'g2', name: 'Technomancers', description: 'Digital builders', members: ['x', 'y', 'z', 'w'] },
    { id: 'g3', name: 'Solar club', description: 'Rooftop solar', members: [me] },
    { id: 'g4', name: 'Secret climate cabal', description: 'climate', members: [], join_policy: 'invite' },
];
const rc = rankClubs(clubs, { interests: ['planet'], userId: me });
ok('club matching their topic comes first', rc[0].item.id === 'g1' && /Climate/.test(rc[0].reason));
ok('clubs they are in and invite-only clubs are left out', !rc.some((r) => ['g3', 'g4'].includes(r.item.id)));
const ideas = [
    { id: 'a', title: 'Solar Commons', category: 'energy', votes: 50 },
    { id: 'b', title: 'Huge app', category: 'apps', votes: 90000 },
    { id: 'c', title: 'My own', category: 'energy', votes: 9, author_id: me },
    { id: 'd', title: 'Already saved', category: 'ecology', votes: 100 },
];
const ri = rankIdeas(ideas, { interests: ['planet'], userId: me, savedIds: ['d'] });
ok('an idea in their topic beats a bigger one outside it', ri[0].item.id === 'a');
ok('own and saved ideas are left out', !ri.some((r) => ['c', 'd'].includes(r.item.id)));
const tasks = [
    { task_id: 't1', idea_id: 'a', title: 'Write the welcome guide', idea_category: 'energy', size: 'week', is_remote: true, skills: ['writing'] },
    { task_id: 't2', idea_id: 'z', title: 'Map rooftops', idea_category: 'energy', size: 'hour', is_remote: true, skills: ['data'] },
    { task_id: 't3', idea_id: 'y', title: 'Paint a mural', idea_category: 'arts', size: 'hour', is_remote: false, city: 'Phoenix' },
];
const rt = rankTasks(tasks, { interests: ['planet'], ways: ['researcher'] });
ok('tasks that fit their topic and way of helping come first', rt[0].item.task_id === 't2' && rt[0].reason === 'Fits how you like to help');
const first = pickFirstSteps({ interests: ['planet'], ways: [], ideas, clubs, tasks, userId: me, savedIds: ['d'] });
ok('first steps give one of each with spares', first.clubs.length >= 1 && first.ideas.length >= 1 && first.tasks.length >= 1);
ok('the task is from another idea than the one suggested to follow', String(first.tasks[0].item.idea_id) !== String(first.ideas[0].item.id));
ok('nothing to suggest is fine', pickFirstSteps({}).clubs.length === 0);
ok('picks are cleaned', JSON.stringify(cleanPicks({ interests: ['planet', 'planet', 'wizard'], ways: ['maker', 'developer', 'grower'] })) === JSON.stringify({ interests: ['planet'], ways: ['maker', 'developer'] }));

// ---- database ---------------------------------------------------------------------------
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const db = new PGlite();
const as = async (uid, fn) => {
    await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false); select set_config('request.jwt.claim.role', 'authenticated', false);`);
    try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claim.role', '', false);`); }
};
const asAnon = async (fn) => { await db.exec('set role anon;'); try { return await fn(); } finally { await db.exec('reset role;'); } };
const fails = async (fn) => { try { await fn(); return false; } catch (e) { return e.message || true; } };
const q = async (sql, params) => (await db.query(sql, params)).rows;

await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin;
  create schema auth;
  create table auth.users (
    instance_id uuid, id uuid primary key, aud text, role text, email text, encrypted_password text,
    email_confirmed_at timestamptz, raw_app_meta_data jsonb, raw_user_meta_data jsonb,
    created_at timestamptz, updated_at timestamptz,
    confirmation_token text, recovery_token text, email_change_token_new text, email_change text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'anon') $$;
  grant usage on schema auth to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`);
const migration = '20261231700000_onboarding_and_search.sql';
for (const f of fs.readdirSync(`${dir}/migrations`).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(fs.readFileSync(`${dir}/migrations/${f}`, 'utf8'));
}
await db.exec(fs.readFileSync(`${dir}/migrations/${migration}`, 'utf8'));
ok('migration runs twice without errors', true);
for (const f of ['seed.sql', 'seed_solarpunk.sql', 'seed_plans.sql', 'seed_roles.sql']) await db.exec(fs.readFileSync(`${dir}/${f}`, 'utf8'));
console.log('migrations and seeds applied');

const search = (query, kinds = null, limit = 6) => q('select * from search_site($1, $2, $3)', [query, kinds, limit]);

const A = 'a1c00000-0000-4000-8000-00000000000a';
const B = 'b1c00000-0000-4000-8000-00000000000b';
const MOD = 'c1c00000-0000-4000-8000-00000000000c';
for (const [id, name] of [[A, 'Ana'], [B, 'Ben'], [MOD, 'Mo']]) {
    await db.exec(`insert into auth.users (id, email) values ('${id}', '${name}@example.com')`);
    const has = await q('select 1 from profiles where id = $1', [id]);
    if (!has.length) await db.query('insert into profiles (id, display_name) values ($1, $2)', [id, name]);
}
await db.query(`update profiles set role = 'moderator' where id = $1`, [MOD]);
await db.query(`update profiles set display_name = 'Zelda Hydrant', job = 'Water engineer', skills = '{plumbing}' where id = $1`, [B]);

// ideas
const solar = await asAnon(() => search('solar', ['idea']));
ok('signed-out visitors can search', solar.length > 0);
ok('ideas come back with their category and votes', solar.every((r) => r.kind === 'idea' && r.meta?.category && Number.isFinite(Number(r.meta?.votes))));
const exact = await asAnon(() => search('Clean Water Commons', ['idea']));
ok('an exact title comes first', exact[0]?.title === 'Clean Water Commons', `(${exact[0]?.title})`);
ok('the limit is respected', (await asAnon(() => search('a', null, 3))).length === 0 && (await asAnon(() => search('the', ['idea'], 3))).length <= 3);
ok('one-letter searches return nothing', (await asAnon(() => search('s'))).length === 0);
ok('% and _ are matched as plain text', (await asAnon(() => search('%%', ['idea']))).length === 0 && (await asAnon(() => search('__', ['idea']))).length === 0);
ok('limit is capped at 20', (await asAnon(() => search('e', null, 500))).length === 0 && (await asAnon(() => search('the', ['idea'], 500))).length <= 20);

// people
const people = await as(A, () => search('hydrant', ['person']));
ok('people are found by name', people[0]?.id === B && people[0]?.subtitle === 'Water engineer');
ok('and by skill', (await as(A, () => search('plumbing', ['person']))).some((r) => r.id === B));
await q('update profiles set is_banned = true where id = $1', [B]);
ok('banned members are not found', (await as(A, () => search('hydrant', ['person']))).length === 0);
await q('update profiles set is_banned = false where id = $1', [B]);

// clubs, public and private
const [club] = await q(`select id, name from groups where is_seed limit 1`);
const clubHits = await asAnon(() => search(club.name, ['club']));
ok('clubs are found with a member count', clubHits[0]?.id === club.id && Number(clubHits[0]?.meta?.members) >= 0);
await as(A, () => q(`insert into groups (name, description, is_public, leader_id) values ('Quiet Quokkas', 'private test club', false, $1)`, [A]));
const [priv] = await q(`select id from groups where name = 'Quiet Quokkas'`);
await q('insert into group_members (group_id, user_id, role) values ($1, $2, $3) on conflict do nothing', [priv.id, A, 'leader']);
// Every club is public now (club types and protections), so a club made private shows anyway.
ok('a club made private comes out public and shows in search', (await as(B, () => search('quokkas', ['club']))).length === 1);
ok('members of a private club still find it', (await as(A, () => search('quokkas', ['club']))).some((r) => r.id === priv.id));

// work
const [task] = await q(`select t.id, t.title from plan_tasks t join ideas i on i.id = t.idea_id where t.status = 'open' and i.stage <> 'paused' limit 1`);
if (task) {
    const word = task.title.split(/\s+/).find((w) => w.length > 4) || task.title;
    const work = await asAnon(() => search(word, ['work'], 20));
    ok('open plan tasks are found as work', work.some((r) => r.id === task.id && r.meta?.type === 'task' && r.meta?.idea_id));
} else ok('seeded plan tasks exist', false);
const [role] = await q(`select id, title from roles where status = 'open' and expires_at > now() limit 1`);
if (role) {
    ok('open roles are found as work', (await asAnon(() => search(role.title, ['work'], 20))).some((r) => r.id === role.id && r.meta?.type === 'role'));
    await q(`update roles set status = 'review' where id = $1`, [role.id]);
    ok('roles under review are not', !(await as(B, () => search(role.title, ['work'], 20))).some((r) => r.id === role.id));
    await q(`update roles set status = 'open' where id = $1`, [role.id]);
} else ok('seeded roles exist', false);
ok('kinds filter works', (await asAnon(() => search('solar', ['club']))).every((r) => r.kind === 'club'));

// onboarding
await as(A, () => q(`insert into member_onboarding (user_id, interests, ways) values ($1, '{planet,tech}', '{maker}')`, [A]));
ok('a member saves their welcome picks', (await as(A, () => q('select interests from member_onboarding where user_id = $1', [A])))[0]?.interests.length === 2);
ok('nobody else can read them', (await as(B, () => q('select * from member_onboarding where user_id = $1', [A]))).length === 0);
ok('signed-out visitors cannot read them', !!(await fails(() => asAnon(() => q('select * from member_onboarding')))));
ok('cannot write someone else\'s', !!(await fails(() => as(B, () => q(`insert into member_onboarding (user_id) values ($1)`, [A])))));
ok('cannot change someone else\'s', (await as(B, () => q(`update member_onboarding set interests = '{}' where user_id = $1 returning 1`, [A]))).length === 0);
ok('unknown topics are refused', !!(await fails(() => as(B, () => q(`insert into member_onboarding (user_id, interests) values ($1, '{wizardry}')`, [B])))));
ok('more than four ways are refused', !!(await fails(() => as(B, () => q(`insert into member_onboarding (user_id, ways) values ($1, '{maker,builder,grower,developer,city}')`, [B])))));
const before = (await q('select updated_at from member_onboarding where user_id = $1', [A]))[0].updated_at;
await new Promise((r) => setTimeout(r, 5));
await as(A, () => q(`update member_onboarding set completed_at = now(), seconds_taken = 48, took = '{"club":"joined"}' where user_id = $1`, [A]));
ok('finishing is recorded and the row is touched', (await q('select completed_at, updated_at from member_onboarding where user_id = $1', [A]))[0].updated_at > before);
await as(B, () => q(`insert into member_onboarding (user_id, skipped_at) values ($1, now())`, [B]));
ok('members cannot see the totals', !!(await fails(() => as(A, () => q('select * from onboarding_stats(30)')))));
const [stats] = await as(MOD, () => q('select * from onboarding_stats(30)'));
ok('staff see started, finished, skipped and median time', Number(stats.started) === 2 && Number(stats.completed) === 1 && Number(stats.skipped) === 1 && stats.median_seconds === 48);
const [someIdea] = await q('select id from ideas limit 1');
await as(A, () => q('update member_onboarding set first_idea_id = $2 where user_id = $1', [A, someIdea.id]));
await q('delete from ideas where id = $1', [someIdea.id]);
ok('deleting a suggested idea keeps the welcome row', (await q('select first_idea_id from member_onboarding where user_id = $1', [A]))[0].first_idea_id === null);

ok('every search kind is known to the app', ['idea', 'person', 'club', 'work', 'library'].every((k) => KIND_IDS.includes(k)));
ok('onboarding topics match the database rule', THEME_IDS.join() === 'planet,health,cities,civic,learning,economy,tech,culture,community');

console.log(failed ? `\n${failed} check(s) failed` : '\nAll search and onboarding checks passed');
process.exit(failed ? 1 : 0);
