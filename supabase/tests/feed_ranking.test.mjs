// Applies the migrations and seeds to an in-process Postgres (PGlite) and
// checks the feed ranking: scores, weights, staff overrides and the review queue.
//   npm run test:ranking
import { PGlite } from '@electric-sql/pglite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';
import { rankIdeas, DEFAULT_RANKING_WEIGHTS } from '../../src/utils/feedRanking.js';

process.on('unhandledRejection', (e) => { console.log('ERROR:', e.message, e.where || '', e.detail || '', e.position ? 'pos ' + e.position : ''); process.exit(2); });

const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const db = new PGlite();
let failed = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} ${extra}`); if (!cond) failed++; };
const as = async (uid, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false); select set_config('request.jwt.claim.role', 'authenticated', false);`);
  try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claim.role', '', false);`); }
};
const asAnon = async (fn) => { await db.exec(`set role anon;`); try { return await fn(); } finally { await db.exec(`reset role;`); } };
const fails = async (fn) => { try { await fn(); return false; } catch (e) { return e.message; } };
const q = async (sql, params) => (await db.query(sql, params)).rows;
const one = async (sql, params) => (await q(sql, params))[0];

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

// Every migration in order (other branches may add theirs before this one).
for (const f of fs.readdirSync(`${dir}/migrations`).filter((f) => f.endsWith('.sql')).sort()) {
  await db.exec(fs.readFileSync(`${dir}/migrations/${f}`, 'utf8'));
  console.log('applied', f);
}
await db.exec(fs.readFileSync(`${dir}/seed.sql`, 'utf8'));
await db.exec(fs.readFileSync(`${dir}/seed_solarpunk.sql`, 'utf8'));

const ADMIN = 'aaaaaaaa-0000-4000-8000-000000000001', USER = 'bbbbbbbb-0000-4000-8000-000000000002';
await db.exec(`insert into auth.users (id, email, raw_user_meta_data) values ('${ADMIN}', 'a@test.dev', '{"display_name":"Ada"}'), ('${USER}', 'b@test.dev', '{"display_name":"Bo"}');`);
await db.query(`update profiles set role = 'admin' where id = $1`, [ADMIN]);

const total = (await one(`select count(*)::int n from ideas`)).n;

// --- the feed ---
const feed = await asAnon(() => q(`select id, title from fetch_ranked_ideas(500)`));
ok('anon can read ranked feed', feed.length === total, `${feed.length}/${total}`);
const rank = await asAnon(() => q(`select * from fetch_feed_rank(500)`));
ok('rank list matches feed order', rank.length === feed.length && rank.every((r, i) => r.idea_id === feed[i].id && r.rank === i + 1));
ok('category filter', (await q(`select * from fetch_ranked_ideas(500, 'invention')`)).every(Boolean));
ok('anon cannot call raw scorer', !!(await fails(() => asAnon(() => q(`select * from woi_idea_rank_scores(null)`)))));
ok('anon cannot read overrides', !!(await fails(() => asAnon(() => q(`select * from idea_rank_overrides`)))) || (await asAnon(() => q(`select * from idea_rank_overrides`))).length === 0);
ok('anon can read weights', (await asAnon(() => q(`select * from feed_ranking_weights`))).length >= 17);

// --- a fresh idea with votes beats an old one with the same votes ---
const [fresh] = await q(`insert into ideas (title, category, votes, created_at) values ('Fresh test idea', 'invention', 5, now()) returning id`);
const [old] = await q(`insert into ideas (title, category, votes, created_at) values ('Old test idea', 'invention', 5, now() - interval '30 days') returning id`);
const pos = async (id) => (await q(`select idea_id from fetch_feed_rank(1000)`)).findIndex((r) => r.idea_id === id);
ok('recency beats age at equal votes', (await pos(fresh.id)) < (await pos(old.id)));

// --- staff only ---
ok('user cannot change weights', !!(await fails(() => as(USER, () => q(`select set_feed_ranking_weight('gravity', 0)`)))));
ok('user cannot pin', !!(await fails(() => as(USER, () => q(`select set_idea_rank_override($1, true)`, [old.id])))));
ok('user cannot preview', !!(await fails(() => as(USER, () => q(`select * from admin_feed_ranking_preview(10)`)))));
ok('user cannot write overrides directly', !!(await fails(() => as(USER, () => q(`insert into idea_rank_overrides (idea_id, pinned) values ($1, true)`, [old.id])))));

// --- weights ---
await as(ADMIN, () => q(`select set_feed_ranking_weight('gravity', 0)`));
ok('weight updated', Number((await one(`select value from feed_ranking_weights where key='gravity'`)).value) === 0);
await as(ADMIN, () => q(`select set_feed_ranking_weight('gravity', 99)`));
ok('weight clamped to max', Number((await one(`select value from feed_ranking_weights where key='gravity'`)).value) === 3);
ok('unknown weight rejected', !!(await fails(() => as(ADMIN, () => q(`select set_feed_ranking_weight('nope', 1)`)))));
await as(ADMIN, () => q(`select reset_feed_ranking_weights()`));
ok('weights reset', Number((await one(`select value from feed_ranking_weights where key='gravity'`)).value) === 1.5);

// --- pin / boost / demote / hide ---
await as(ADMIN, () => q(`select set_idea_rank_override($1, true, now() + interval '1 day')`, [old.id]));
ok('pinned idea is first', (await pos(old.id)) === 0);
await as(ADMIN, () => q(`select set_idea_rank_override($1, false)`, [old.id]));
ok('unpinned idea drops', (await pos(old.id)) > 0);
await as(ADMIN, () => q(`select set_idea_rank_override($1, true, now() - interval '1 hour')`, [old.id]));
ok('expired pin ignored', (await pos(old.id)) > 0);
const before = await pos(fresh.id);
await as(ADMIN, () => q(`select set_idea_rank_override($1, null, null, 0.05)`, [fresh.id]));
ok('demote moves idea down', (await pos(fresh.id)) > before, `${before} -> ${await pos(fresh.id)}`);
await as(ADMIN, () => q(`select set_idea_rank_override($1, null, null, null, true)`, [fresh.id]));
ok('hidden idea left out of feed', (await pos(fresh.id)) === -1);
ok('hidden idea still in plain feed', (await q(`select id from fetch_ideas_feed(500)`)).some((r) => r.id === fresh.id));
await as(ADMIN, () => q(`select clear_idea_rank_override($1)`, [fresh.id]));
ok('cleared override restores idea', (await pos(fresh.id)) >= 0);

// --- AI signals and the review queue ---
await q(`insert into idea_ai_signals (idea_id, quality, spam_risk) values ($1, 0.1, 1)`, [fresh.id]);
const spamPos = await pos(fresh.id);
ok('spam risk pushes idea down', spamPos > before, `${before} -> ${spamPos}`);
await db.exec(`select set_config('request.jwt.claim.role', 'service_role', false)`);
const [{ suggest_ranking_action: qid }] = await q(`select suggest_ranking_action($1, 'hide', '{}'::jsonb, 'Looks like spam')`, [fresh.id]);
const [{ suggest_ranking_action: qid2 }] = await q(`select suggest_ranking_action($1, 'hide', '{}'::jsonb, 'Still spam')`, [fresh.id]);
await db.exec(`select set_config('request.jwt.claim.role', '', false)`);
ok('one pending item per idea and action', qid === qid2 && (await one(`select count(*)::int n from ranking_review_queue`)).n === 1);
ok('AI-sourced item', (await one(`select source from ranking_review_queue where id=$1`, [qid])).source === 'ai');
await as(ADMIN, () => q(`select decide_ranking_review($1, true, 'agreed')`, [qid]));
ok('approved hide applied', (await pos(fresh.id)) === -1);
ok('cannot decide twice', !!(await fails(() => as(ADMIN, () => q(`select decide_ranking_review($1, false)`, [qid])))));

const tagId = (await as(ADMIN, () => q(`select suggest_ranking_action($1, 'add_tags', '{"tags":["Solar"," water "]}'::jsonb, 'topic')`, [old.id])))[0].suggest_ranking_action;
ok('staff-sourced item', (await one(`select source from ranking_review_queue where id=$1`, [tagId])).source === 'staff');
await as(ADMIN, () => q(`select decide_ranking_review($1, true)`, [tagId]));
const tags = (await one(`select tags from ideas where id=$1`, [old.id])).tags;
ok('approved tags added', tags.includes('solar') && tags.includes('water'), JSON.stringify(tags));

const pinId = (await as(ADMIN, () => q(`select suggest_ranking_action($1, 'pin', '{"days":2}'::jsonb, 'great plan')`, [old.id])))[0].suggest_ranking_action;
await as(ADMIN, () => q(`select decide_ranking_review($1, false, 'not now')`, [pinId]));
ok('rejected pin not applied', (await pos(old.id)) > 0);

const preview = await as(ADMIN, () => q(`select * from admin_feed_ranking_preview(500)`));
ok('preview has breakdown', preview.length === total + 2 && preview[0].rank === 1 && preview.some((r) => r.hidden));
ok('preview shows AI signals', preview.find((r) => r.idea_id === fresh.id)?.ai_spam_risk != null);

// --- the browser fallback ranks like the database ---
await db.exec(`delete from idea_rank_overrides; delete from idea_ai_signals;`);
const rows = await q(`
  select i.*, p.influence author_influence, p.submissions author_submissions,
         (select count(*)::int from saved_ideas s where s.idea_id = i.id) saves,
         g.people progress_people, g.last_work_at
  from ideas i left join profiles p on p.id = i.author_id
  left join woi_idea_progress() g on g.idea_id = i.id`);
const maxInfluence = Math.max(1, ...((await q(`select influence from profiles`)).map((r) => Number(r.influence))));
const js = rankIdeas(rows.map((r) => ({ ...r, created_at: new Date(r.created_at).toISOString(), last_work_at: r.last_work_at && new Date(r.last_work_at).toISOString() })), DEFAULT_RANKING_WEIGHTS, { maxInfluence }).map((r) => r.id);
const sql = (await q(`select idea_id from fetch_feed_rank(1000)`)).map((r) => r.idea_id);
const agree = js.slice(0, 20).filter((id, i) => sql[i] === id).length;
ok('JS fallback matches DB top 20', agree === 20, `${agree}/20`);

console.log(failed ? `\n${failed} FAILED` : '\nall passed');
process.exit(failed ? 1 : 0);
