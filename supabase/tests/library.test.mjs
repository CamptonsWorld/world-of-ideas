// Checks the Library: catalogue data, flagship money math, For You order, and the
// database rules for preferences, saves and member suggestions (PGlite).
//   npm run test:library
import { PGlite } from '@electric-sql/pglite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import { FLAGSHIPS, flagshipForIdea } from '../../src/data/library/flagships.js';
import { FLAGSHIP_INDEX, flagshipSlugForIdea } from '../../src/data/library/flagshipIndex.js';
import { LIBRARY, KIND_BY_ID } from '../../src/data/library/entries.js';
import { planSummary, budgetCsv, financialsCsv, outcomesAt } from '../../src/utils/planMath.js';
import { LENSES, rankForYou, inferFromProfile, activityThemes, matchesSearch } from '../../src/utils/libraryForYou.js';

process.on('uncaughtException', (e) => { console.log('ERROR:', e.message, e.where || '', e.detail || ''); process.exit(2); });
process.on('unhandledRejection', (e) => { console.log('ERROR:', e.message, e.where || '', e.detail || ''); process.exit(2); });

let failed = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} ${extra}`); if (!cond) failed++; };

// ---- catalogue data ------------------------------------------------------------------
const THEMES = ['planet', 'health', 'cities', 'civic', 'learning', 'economy', 'tech', 'culture', 'community'];
const LENS_IDS = LENSES.map((l) => l.id);
const slugs = new Set(FLAGSHIPS.map((f) => f.slug));
const ids = LIBRARY.map((e) => e.id);
ok('library ids are unique', new Set(ids).size === ids.length);
ok('flagship slugs are unique', slugs.size === FLAGSHIPS.length);
ok('ids fit the saved-item format', [...ids, ...[...slugs].map((s) => `plan:${s}`)].every((id) => /^[a-z0-9:_-]{2,80}$/.test(id)));
ok('every item has a known kind', LIBRARY.every((e) => KIND_BY_ID[e.kind]));
ok('every theme is a real theme', [...LIBRARY, ...FLAGSHIPS.map((f) => ({ themes: [f.theme] }))].every((e) => e.themes?.length && e.themes.every((t) => THEMES.includes(t))));
ok('every audience is a real lens', [...LIBRARY, ...FLAGSHIPS].every((e) => (e.audiences || []).every((a) => LENS_IDS.includes(a))));
ok('outside links are https', LIBRARY.every((e) => !e.url || /^https:\/\//.test(e.url)) && FLAGSHIPS.every((f) => f.sources.every((s) => /^https:\/\//.test(s.url))));
ok('related plans exist', LIBRARY.every((e) => (e.related || []).every((s) => slugs.has(s))));
ok('blueprint app briefs exist', FLAGSHIPS.every((f) => f.blueprint.components.every((c) => !c.build || LIBRARY.some((e) => e.id === c.build && e.kind === 'build'))));
ok('guides have a body, builds have a first version', LIBRARY.every((e) => (e.kind !== 'guide' || e.body?.length) && (e.kind !== 'build' || e.mvp?.length)));
ok('startup shares add up to 100% in every plan', FLAGSHIPS.every((f) => Math.abs(f.startup.reduce((s, x) => s + x.share, 0) - 1) < 1e-9));
ok('income lines have five years', FLAGSHIPS.every((f) => f.income.every((l) => l.perYear.length === 5)));
ok('pilot size sits inside the slider', FLAGSHIPS.every((f) => f.scale.base >= f.scale.min && f.scale.base <= f.scale.max));
console.log(`catalogue: ${FLAGSHIPS.length} flagship plans, ${LIBRARY.length} library items`);

// ---- money math -----------------------------------------------------------------------
const solar = FLAGSHIPS.find((f) => f.slug === 'solar-commons');
const base = planSummary(solar, solar.scale.base);
ok('start-up total is the sum of its lines', base.capexTotal === base.capex.reduce((s, l) => s + l.total, 0));
ok('solar pilot start-up is about $2.66M', Math.abs(base.capexTotal - 2660000) < 1000, `(${base.capexTotal})`);
const double = planSummary(solar, solar.scale.base * 2);
const fixedCapex = solar.budget.capex.filter((l) => l.scales === false).reduce((s, l) => s + l.qty * l.unitCost, 0);
ok('doubling size doubles only the scaling lines', double.capexTotal === 2 * base.capexTotal - fixedCapex);
ok('cost per home falls as it grows', double.costPerUnit < base.costPerUnit);
ok('running total adds up the nets', base.cumulative[4] === base.netByYear.reduce((s, n) => s + n, 0));
ok('raise covers start-up plus the worst running-total dip', base.raise === base.capexTotal + Math.max(0, -Math.min(0, ...base.cumulative)));
ok('startup amounts add up to the raise', Math.abs(base.startup.reduce((s, x) => s + x.amount, 0) - base.raise) <= base.startup.length);
const hunger = planSummary(FLAGSHIPS.find((f) => f.slug === 'zero-hunger-grid'));
ok('hunger grid needs a reserve and pays its way by year 4', hunger.reserve > 0 && hunger.breakEvenYear === 4, `(reserve ${hunger.reserve}, year ${hunger.breakEvenYear})`);
ok('every plan computes without gaps', FLAGSHIPS.every((f) => {
    const s = planSummary(f);
    return [s.capexTotal, s.raise, s.costPerUnit, ...s.netByYear].every(Number.isFinite) && s.capexTotal > 0;
}));
ok('outcomes scale with size', outcomesAt(solar, 600)[0].value === 2 * outcomesAt(solar, 300)[0].value);
const csv = budgetCsv(solar, 300);
ok('budget sheet has every start-up line and the total', solar.budget.capex.every((l) => csv.includes(l.item.includes(',') ? `"${l.item}"` : l.item)) && csv.includes(String(base.capexTotal)));
ok('five-year sheet has the raise', financialsCsv(solar, 300).includes(`Raise up front,${base.raise}`));
const evil = { ...solar, title: '=HYPERLINK("http://x")', budget: { ...solar.budget, capex: [{ item: '@SUM(A1)', qty: 1, unit: 'x', unitCost: 1 }] } };
ok('sheet cells cannot run as formulas', !/(^|,)[=@]/m.test(budgetCsv(evil, 300).replace(/"/g, '')));

// ---- linking ideas to plans ----------------------------------------------------------
ok('idea with idea_data.flagship links', flagshipForIdea({ title: 'x', idea_data: { flagship: 'clean-water-commons' } })?.slug === 'clean-water-commons');
ok('idea_data as a JSON string links', flagshipForIdea({ title: 'x', idea_data: '{"flagship":"cool-cities"}' })?.slug === 'cool-cities');
ok('starter idea links by title', flagshipForIdea({ title: 'Plastic to Bricks' })?.slug === 'plastic-to-bricks');
ok('other ideas do not link', flagshipForIdea({ title: 'My cat café' }) === null);
ok('the small idea-page index matches the plans', FLAGSHIP_INDEX.length === FLAGSHIPS.length && FLAGSHIPS.every((f) => FLAGSHIP_INDEX.some((x) => x.slug === f.slug && x.ideaTitle === f.ideaTitle)));
ok('idea pages find the plan from the index', flagshipSlugForIdea({ title: 'Heat Pumps for Every Home' }) === 'heat-pumps-every-home' && flagshipSlugForIdea({ title: 'x', idea_data: { flagship: 'nope' } }) === null);

// ---- For You --------------------------------------------------------------------------
const items = [
    ...FLAGSHIPS.map((p) => ({ id: `plan:${p.slug}`, kind: 'flagship', slug: p.slug, title: p.title, summary: p.tagline, themes: [p.theme], audiences: p.audiences, level: 'start', weight: 3, tags: p.tags })),
    ...LIBRARY,
];
const cold = rankForYou(items, {}, {});
ok('cold start leads with flagship plans', cold[0].item.kind === 'flagship');
ok('cold start mixes kinds in the top 10', new Set(cold.slice(0, 10).map((r) => r.item.kind)).size >= 4);
ok('every item is ranked once', cold.length === items.length && new Set(cold.map((r) => r.item.id)).size === items.length);

const dev = rankForYou(items, { lenses: ['developer'], themes: [] }, {});
const devTop = dev.slice(0, 12).map((r) => r.item);
ok('developers see app briefs high up', devTop.some((i) => i.kind === 'build'));
ok('developer picks say why', dev[0].reasons.length > 0, `(${dev[0].reasons.join('; ')})`);

const grower = rankForYou(items, { lenses: ['grower'], themes: ['health'] }, {});
const growerTop = grower.slice(0, 8).map((r) => r.item);
ok('growers see food and farming first', growerTop.filter((i) => (i.audiences || []).includes('grower')).length >= 5);
ok('growers do not get developer-only items at the top', !growerTop.some((i) => i.audiences?.length === 1 && i.audiences[0] === 'developer'));

const fromSkills = rankForYou(items, {}, { profile: { skills: ['React', 'Python'], expertise: [] } });
ok('profile skills hint at developer items when nothing is picked', fromSkills.slice(0, 12).some((r) => r.reasons.includes('Fits the skills on your profile')));
ok('skills map to lenses', inferFromProfile({ skills: ['Permaculture design'] }).lenses.includes('grower'));

const counts = activityThemes({ ideas: [{ id: 1, category: 'energy' }, { id: 2, category: 'urban' }], votedIds: [1], savedIds: [1], themeOf: (i) => ({ energy: 'planet', urban: 'cities' })[i.category] });
ok('backed ideas count toward themes', counts.planet === 3 && !counts.cities);
const backed = rankForYou(items, {}, { themeCounts: { cities: 5 } });
ok('backing city ideas lifts city items', backed.slice(0, 10).filter((r) => r.item.themes.includes('cities')).length >= 3);

const savedId = 'plan:solar-commons';
const withSave = rankForYou(items, { lenses: ['builder'] }, { savedIds: new Set([savedId]) });
const without = rankForYou(items, { lenses: ['builder'] }, {});
ok('saved items move down For You', withSave.findIndex((r) => r.item.id === savedId) > without.findIndex((r) => r.item.id === savedId));
ok('search needs every word', matchesSearch(LIBRARY.find((e) => e.id === 'wikihouse'), 'open building') && !matchesSearch(LIBRARY.find((e) => e.id === 'wikihouse'), 'open banana'));

// ---- database --------------------------------------------------------------------------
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
for (const f of fs.readdirSync(`${dir}/migrations`).filter((f) => f.endsWith('.sql')).sort()) {
    await db.exec(fs.readFileSync(`${dir}/migrations/${f}`, 'utf8'));
}
for (const f of ['seed.sql', 'seed_solarpunk.sql']) await db.exec(fs.readFileSync(`${dir}/${f}`, 'utf8'));
console.log('migrations and seeds applied');

const flagshipRows = await q(`select title, idea_data->>'flagship' slug from ideas where is_seed and idea_data ? 'flagship'`);
ok('seeded starter ideas carry their flagship slug', flagshipRows.length === FLAGSHIPS.length && flagshipRows.every((r) => slugs.has(r.slug)));

const A = 'a1b00000-0000-4000-8000-00000000000a';
const B = 'b1b00000-0000-4000-8000-00000000000b';
const MOD = 'c1b00000-0000-4000-8000-00000000000c';
for (const [id, name] of [[A, 'Ana'], [B, 'Ben'], [MOD, 'Mo']]) {
    await db.exec(`insert into auth.users (id, email) values ('${id}', '${name}@example.com')`);
    const has = await q('select 1 from profiles where id = $1', [id]);
    if (!has.length) await db.query('insert into profiles (id, display_name) values ($1, $2)', [id, name]);
}
await db.query(`update profiles set role = 'moderator' where id = $1`, [MOD]);

// prefs
await as(A, () => db.query(`insert into library_prefs (user_id, lenses, themes) values ($1, '{maker,grower}', '{planet}')`, [A]));
ok('a member saves their For You picks', (await as(A, () => q('select lenses from library_prefs where user_id = $1', [A])))[0]?.lenses.length === 2);
ok('nobody else can read them', (await as(B, () => q('select * from library_prefs where user_id = $1', [A]))).length === 0);
ok('cannot write someone else\'s picks', !!(await fails(() => as(B, () => db.query(`insert into library_prefs (user_id, lenses) values ($1, '{maker}')`, [B === A ? B : A])))));
ok('unknown lenses are refused', !!(await fails(() => as(B, () => db.query(`insert into library_prefs (user_id, lenses) values ($1, '{wizard}')`, [B])))));

// saves
await as(A, () => db.query(`insert into library_saves (user_id, item_id) values ($1, 'plan:solar-commons'), ($1, 'wikihouse')`, [A]));
ok('saves are private', (await as(B, () => q('select * from library_saves'))).length === 0 && (await as(A, () => q('select * from library_saves'))).length === 2);
ok('odd item ids are refused', !!(await fails(() => as(A, () => db.query(`insert into library_saves (user_id, item_id) values ($1, '<script>')`, [A])))));

// suggestions
const suggest = (uid, title, url = 'https://example.org/plan') => as(uid, () => db.query(
    `insert into library_suggestions (kind, title, url, summary, themes) values ('blueprint', $1, $2, 'A useful open design for towns.', '{planet}') returning id`, [title, url]));
const s1 = (await suggest(A, 'Open kiln design')).rows[0].id;
ok('a member suggests a resource', !!s1);
ok('only https links', !!(await fails(() => suggest(A, 'Bad link', 'javascript:alert(1)'))));
ok('cannot self-approve', !!(await fails(() => as(A, () => db.query(`insert into library_suggestions (kind, title, url, summary, themes, status) values ('tool', 'Sneaky', 'https://x.org', 'Trying to skip review here.', '{tech}', 'approved')`)))));
ok('pending suggestions are hidden from others', (await as(B, () => q('select id from library_suggestions'))).length === 0);
ok('signed-out visitors see nothing pending', (await asAnon(() => q('select id from library_suggestions'))).length === 0);
ok('members cannot edit a suggestion directly', (await as(A, () => q(`update library_suggestions set status = 'approved' where id = $1 returning id`, [s1]))).length === 0
    || !!(await fails(() => as(A, () => db.query(`update library_suggestions set status = 'approved' where id = $1`, [s1])))));
ok('members cannot approve', !!(await fails(() => as(B, () => db.query(`select library_review_suggestion($1, 'approved')`, [s1])))));
ok('moderators see the queue', (await as(MOD, () => q(`select id from library_suggestions where status = 'pending'`))).length === 1);
await as(MOD, () => db.query(`select library_review_suggestion($1, 'approved', 'Great find')`, [s1]));
ok('approved suggestions are public', (await asAnon(() => q(`select id from library_suggestions where status = 'approved'`))).length === 1);
ok('who reviewed it stays private', !!(await fails(() => asAnon(() => q('select reviewed_by from library_suggestions')))));
for (let i = 0; i < 4; i += 1) await suggest(B, `Idea ${i}`);
await suggest(B, 'Idea 4');
ok('six a day is too many', !!(await fails(() => suggest(B, 'Idea 5'))));
ok('a member can withdraw a pending one', (await as(B, () => q(`delete from library_suggestions where user_id = $1 and title = 'Idea 0' returning id`, [B]))).length === 1);
ok('but not an approved one', (await as(A, () => q('delete from library_suggestions where id = $1 returning id', [s1]))).length === 0);

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
