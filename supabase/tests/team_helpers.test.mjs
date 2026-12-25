// Checks Team and helpers: the teams members can offer to join, who can offer,
// how admins decide (talk, 30-day trial, accept, decline), that staff tools are
// a separate step, committees, the log, and the Founder home team line.
// In-process Postgres (PGlite).
//   npm run test:helpers
import { PGlite } from '@electric-sql/pglite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

process.on('unhandledRejection', (e) => { console.log('ERROR:', e.message, e.where || '', e.detail || ''); process.exit(2); });
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const db = new PGlite();
let failed = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} ${cond ? '' : extra}`); if (!cond) failed++; };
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
const migrations = fs.readdirSync(`${dir}/migrations`).filter((f) => f.endsWith('.sql')).sort();
for (const f of migrations) {
  try { await db.exec(fs.readFileSync(`${dir}/migrations/${f}`, 'utf8')); }
  catch (e) { console.log(`ERROR in ${f}:`, e.message, e.where || '', e.detail || ''); process.exit(2); }
}
await db.exec(fs.readFileSync(`${dir}/seed.sql`, 'utf8'));
await db.exec(`update rate_limits set max_count = 100000`);
console.log(`applied ${migrations.length} migrations and the seed`);

// --- people -----------------------------------------------------------------
const U = (n) => `00000000-0000-4000-8000-0000000003${String(n).padStart(2, '0')}`;
const ADMIN = U(1), ADMIN2 = U(2), HELPER = U(3), TEEN = U(4), NEWBIE = U(5), STRUCK = U(6), FRIEND = U(7);
const names = { [ADMIN]: 'Maple Lead', [ADMIN2]: 'Second Admin', [HELPER]: 'Rosa Helper', [TEEN]: 'Teen Builder', [NEWBIE]: 'New Person', [STRUCK]: 'Struck Out', [FRIEND]: 'Old Friend' };
for (const id of Object.keys(names)) {
  await db.query(`insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values ($1, $2, now(), $3)`,
    [id, `${id.slice(-3)}@test.dev`, JSON.stringify({ display_name: names[id] })]);
}
await db.exec(`
  update profiles set role = 'admin', created_at = now() - interval '200 days' where id = '${ADMIN}';
  update profiles set role = 'admin', created_at = now() - interval '150 days' where id = '${ADMIN2}';
  update profiles set created_at = now() - interval '60 days' where id in ('${HELPER}', '${TEEN}', '${STRUCK}', '${FRIEND}');
  update profiles set created_at = now() - interval '3 days' where id = '${NEWBIE}';
  select woi_set_age_band(id, '18+') from profiles where id in ('${ADMIN}', '${ADMIN2}', '${HELPER}', '${NEWBIE}', '${STRUCK}', '${FRIEND}');
  select woi_set_age_band('${TEEN}', '13-17');
  insert into user_strikes (user_id, category, outcome, issued_by) values ('${STRUCK}', 'spam', 'warning', '${ADMIN}');
`);
const notes = async (uid, like) => Number((await one(`select count(*) n from notifications where user_id = $1 and message like $2`, [uid, like])).n);
const groupsFor = async (uid) => {
  const rows = uid ? await as(uid, () => q(`select * from team_open_groups()`)) : await asAnon(() => q(`select * from team_open_groups()`));
  return Object.fromEntries(rows.map((r) => [r.key, r]));
};
const WHY = 'I have moderated two forums for years and want to keep this place kind.';

// --- 1. The teams -----------------------------------------------------------
{
  const g = await groupsFor(null);
  ok('ten teams to start: four roles and six committees', Object.keys(g).length === 10
    && Object.values(g).filter((x) => x.kind === 'role').length === 4, Object.keys(g).join(','));
  ok('roles come before committees', (await asAnon(() => q(`select kind from team_open_groups()`)))[0].kind === 'role');
  ok('visitors see the teams but are asked to log in', g.moderators.can_apply === false && /Log in/.test(g.moderators.why_not));
  ok('admins are by invitation only', g.admins.invite_only && /invitation/.test((await groupsFor(HELPER)).admins.why_not));
  ok('seed backers start closed while money work is paused', g.seed_backers.recruiting === false && /funding wave/.test(g.seed_backers.paused_note));
  ok('the fund committee waits for its wave', g.fund_committee.recruiting === false && g.fund_committee.opens_with === 'm4');
  ok('the listings committee opens with the second wave', g.listings_committee.opens_with === 'm1' && g.listings_committee.opens_with_name);
  ok('only moderators and admins come with staff tools',
    (await q(`select string_agg(key, ',' order by key) k from team_groups where grants_role is not null`))[0].k === 'admins,moderators');
  ok('a team cannot hand staff tools to under-18s', !!(await fails(() => q(`update team_groups set adults_only = false where key = 'moderators'`))));
}

// --- 2. Who can offer -------------------------------------------------------------
{
  const h = await groupsFor(HELPER);
  ok('a 60-day adult member can offer to moderate', h.moderators.can_apply === true);
  const t = await groupsFor(TEEN);
  ok('under-18s are told teams are 18+', t.moderators.can_apply === false && /18 and older/.test(t.moderators.why_not));
  const n = await groupsFor(NEWBIE);
  ok('new accounts are told when they can offer', /Open after 30 days/.test(n.moderators.why_not) && /Open after 30 days/.test(n.safety_committee.why_not), n.moderators.why_not);
  const dayOne = ['social_team', 'build_committee', 'growth_committee', 'welcome_committee'];
  await q(`update profiles set created_at = now() where id = $1`, [NEWBIE]);
  const d = await groupsFor(NEWBIE);
  ok('someone who joined today can offer to help with Social, Build, Growth and Welcome', dayOne.every((k) => d[k].can_apply === true),
    JSON.stringify(dayOne.map((k) => d[k].why_not)));
  ok('and those cards no longer ask for days as a member', dayOne.every((k) => !d[k].needs.some((x) => /A member for/.test(x)) && d[k].needs.includes('18 or older')));
  ok('their offer is saved on day one', !!(await as(NEWBIE, () => one(`select team_apply('welcome_committee', $1) id`, [WHY]))).id);
  await q(`delete from team_applications where user_id = $1`, [NEWBIE]);
  const s = await groupsFor(STRUCK);
  ok('a recent strike keeps someone off clean-record teams', /90 days without a strike/.test(s.moderators.why_not));
  ok('but not off the others', s.social_team.can_apply === true);
  const err = await as(TEEN, () => fails(() => q(`select team_apply('moderators', $1)`, [WHY])));
  ok('the database refuses an offer the page would not allow', /18 and older/.test(err || ''), err);
  ok('the browser cannot write offers directly', !!(await as(HELPER, () => fails(() => q(`insert into team_applications (user_id, group_key, why) values ($1, 'moderators', $2)`, [HELPER, WHY])))));
  ok('the eligibility check cannot be called for someone else', !!(await as(HELPER, () => fails(() => q(`select woi_team_block_reason($1, 'moderators')`, [TEEN])))));
  ok('a short reason is refused', /20 characters/.test((await as(HELPER, () => fails(() => q(`select team_apply('moderators', 'I want to')`)))) || ''));
  ok('links must be https', /https/.test((await as(HELPER, () => fails(() => q(`select team_apply('moderators', $1, '', 3, 'Phoenix', 'javascript:alert(1)')`, [WHY])))) || ''));
}

// --- 3. Offering and deciding ---------------------------------------------------------
let modApp;
{
  modApp = (await as(HELPER, () => one(`select team_apply('moderators', $1, 'Patient, fair, fast', 3, 'America/Phoenix', 'https://example.org/me') id`, [WHY]))).id;
  ok('an offer is saved', !!modApp);
  ok('admins hear about it with a link to the Team tab', (await notes(ADMIN, '%Rosa Helper offered to help with Moderators%')) === 1
    && (await one(`select link from notifications where user_id = $1 and type = 'team_application'`, [ADMIN])).link === '/?founder=team');
  ok('the same offer cannot be sent twice', /already offered/.test((await as(HELPER, () => fails(() => q(`select team_apply('moderators', $1)`, [WHY])))) || ''));
  const mine = await as(HELPER, () => q(`select * from my_team_applications()`));
  ok('the applicant sees their offer, without staff notes', mine.length === 1 && mine[0].status === 'new' && !('staff_note' in mine[0]));
  ok('members cannot read other people\'s offers', (await as(FRIEND, () => q(`select * from team_applications`))).length === 0);
  ok('members cannot open the admin overview', !!(await as(HELPER, () => fails(() => q(`select team_admin_overview()`)))));
  ok('members cannot decide offers', !!(await as(FRIEND, () => fails(() => q(`select team_decide($1, 'accepted')`, [modApp])))));

  const ov = (await as(ADMIN, () => one(`select team_admin_overview() v`))).v;
  const a = ov.applications.find((x) => x.id === modApp);
  ok('the admin overview shows the facts that help decide', a && a.account_days >= 59 && a.adult === true && a.strikes_90d === 0
    && a.trust_level === 'newcomer' && a.group_name === 'Moderators' && a.link === 'https://example.org/me', JSON.stringify(a));

  await as(ADMIN, () => q(`select team_decide($1, 'talking', 'Call on Tuesday')`, [modApp]));
  ok('"talk first" tells them someone will message', (await notes(HELPER, '%will message you soon%')) === 1);
  ok('marking it twice is refused', /already marked/.test((await as(ADMIN, () => fails(() => q(`select team_decide($1, 'talking')`, [modApp])))) || ''));
  await as(ADMIN, () => q(`select team_decide($1, 'trial')`, [modApp]));
  const m = await one(`select * from team_members where group_key = 'moderators' and user_id = $1`, [HELPER]);
  ok('a trial adds them for 30 days', m?.role === 'trial' && new Date(m.trial_ends_at) > new Date(Date.now() + 29 * 86400e3));
  ok('a trial does not hand out moderator tools', (await one(`select role from profiles where id = $1`, [HELPER])).role === 'user');
  ok('they can see their own team place', (await as(HELPER, () => q(`select * from team_members`))).length === 1);
  ok('the page shows them as on trial', (await groupsFor(HELPER)).moderators.my_status === 'trial');

  const tools = (await as(ADMIN, () => one(`select team_give_tools('moderators', $1, true) r`, [HELPER]))).r;
  ok('moderator tools are a separate step', tools === 'moderator');
  ok('and they are told where to find them', (await notes(HELPER, '%moderator tools%')) === 1);
  ok('staff tools need team membership', /team first/.test((await as(ADMIN, () => fails(() => q(`select team_give_tools('moderators', $1, true)`, [FRIEND])))) || ''));
  ok('a team without tools cannot give them', /does not come with/.test((await as(ADMIN, () => fails(() => q(`select team_give_tools('social_team', $1, true)`, [HELPER])))) || ''));

  await as(ADMIN, () => q(`select team_decide($1, 'accepted', 'Great first month')`, [modApp]));
  ok('accepting after the trial makes them a member', (await one(`select role from team_members where group_key = 'moderators' and user_id = $1`, [HELPER])).role === 'member');
  ok('the staff note stays private to admins', (await one(`select staff_note from team_applications where id = $1`, [modApp])).staff_note === 'Great first month');
  ok('a decided offer cannot be decided again', /already decided/.test((await as(ADMIN, () => fails(() => q(`select team_decide($1, 'declined')`, [modApp])))) || ''));
}

// --- 4. Declining, withdrawing, the daily limit -------------------------------------------
{
  const social = (await as(STRUCK, () => one(`select team_apply('social_team', $1) id`, ['I make short videos about local volunteering every week.']))).id;
  await as(ADMIN, () => q(`select team_decide($1, 'declined', 'Not yet')`, [social]));
  ok('a decline is kind and says why it matters', (await notes(STRUCK, '%keep building with us%')) === 1);
  ok('they can offer again later', (await groupsFor(STRUCK)).social_team.can_apply === true);

  const welcome = (await as(FRIEND, () => one(`select team_apply('welcome_committee', $1) id`, ['I love helping new people find their footing online.']))).id;
  await as(ADMIN, () => q(`select team_decide($1, 'trial')`, [welcome]));
  await as(FRIEND, () => q(`select team_withdraw($1)`, [welcome]));
  ok('withdrawing during a trial leaves the team', !(await one(`select 1 x from team_members where group_key = 'welcome_committee' and user_id = $1`, [FRIEND])));
  ok('nobody else can withdraw an offer', !!(await as(HELPER, () => fails(() => q(`select team_withdraw($1)`, [welcome])))));

  await as(FRIEND, () => q(`select team_apply('growth_committee', $1)`, ['I ran outreach for a food bank and can plan invite waves.']));
  await as(FRIEND, () => q(`select team_apply('build_committee', $1)`, ['I write React and Postgres and can review pull requests.']));
  ok('three offers a day is the limit', /3 teams a day/.test((await as(FRIEND, () => fails(() => q(`select team_apply('safety_committee', $1)`, [WHY])))) || ''));
}

// --- 5. Admin tools: invite, lead, remove, settings, committees -------------------------------
{
  await as(ADMIN, () => q(`select team_invite('admins', 'Rosa Helper', 'trial')`));
  ok('the founder can invite someone to an invite-only team', (await one(`select role from team_members where group_key = 'admins' and user_id = $1`, [HELPER])).role === 'trial');
  ok('an under-18 member cannot be invited to an 18+ team', /18 and older/.test((await as(ADMIN, () => fails(() => q(`select team_invite('growth_committee', 'Teen Builder')`)))) || ''));
  ok('an unknown name is reported', /No member is called/.test((await as(ADMIN, () => fails(() => q(`select team_invite('growth_committee', 'Nobody Here')`)))) || ''));
  await as(ADMIN, () => q(`select team_give_tools('admins', $1, true)`, [HELPER]));
  ok('admin tools come from the admins team', (await one(`select role from profiles where id = $1`, [HELPER])).role === 'admin');
  await as(ADMIN, () => q(`select team_set_member('admins', $1, null)`, [HELPER]));
  ok('leaving the admins team drops back to moderator tools, not lower', (await one(`select role from profiles where id = $1`, [HELPER])).role === 'moderator');
  ok('and they are thanked', (await notes(HELPER, 'You are no longer on Admins%')) === 1);
  const selfErr = await as(ADMIN, () => fails(async () => {
    await q(`select team_invite('admins', 'Maple Lead')`);
    return q(`select team_give_tools('admins', $1, false)`, [ADMIN]);
  }));
  ok('an admin cannot remove their own admin tools', /own admin tools/.test(selfErr || ''), selfErr);

  await as(ADMIN, () => q(`select team_set_member('moderators', $1, 'lead')`, [HELPER]));
  ok('a member can be made lead', (await one(`select role from team_members where group_key = 'moderators' and user_id = $1`, [HELPER])).role === 'lead');
  await as(ADMIN, () => q(`select team_set_member('moderators', $1, null)`, [HELPER]));
  ok('removing the last team that gave moderator tools takes them back', (await one(`select role from profiles where id = $1`, [HELPER])).role === 'user');

  await as(ADMIN, () => q(`select set_team_group('listings_committee', '{"recruiting":true,"seats":7}')`));
  const g = (await groupsFor(HELPER)).listings_committee;
  ok('the founder opens a team early and changes its seats', g.recruiting === true && g.seats === 7 && g.can_apply === true);
  ok('members cannot change team settings', !!(await as(HELPER, () => fails(() => q(`select set_team_group('seed_backers', '{"recruiting":true}')`)))));
  const key = (await as(ADMIN, () => one(`select add_team_committee('Schools & Youth Partners', 'Brings classrooms in, safely.', 4) k`))).k;
  ok('the founder adds a committee', key === 'schools_youth_partners' && (await groupsFor(HELPER))[key]?.recruiting === false);
  const key2 = (await as(ADMIN, () => one(`select add_team_committee('Schools & Youth Partners') k`))).k;
  ok('a second committee with the same name gets its own key', key2 === 'schools_youth_partners_2');
  ok('roles cannot be removed', /Only committees/.test((await as(ADMIN, () => fails(() => q(`select remove_team_committee('moderators')`)))) || ''));
  ok('a committee with open offers cannot be removed', /open offers/.test((await as(ADMIN, () => fails(() => q(`select remove_team_committee('growth_committee')`)))) || ''));
  await as(ADMIN, () => q(`select remove_team_committee($1)`, [key2]));
  ok('an empty committee can be removed', !(await one(`select 1 x from team_groups where key = $1`, [key2])));
}

// --- 6. The log, the Founder home line, read-only mode -------------------------------------------
{
  const ov = (await as(ADMIN, () => one(`select team_admin_overview() v`))).v;
  ok('every decision is in the log', ov.log.length >= 10 && ov.log.some((l) => l.action === 'tools_on' && l.person === 'Rosa Helper'));
  ok('the overview lists each team with its people', ov.groups.length === 11 && Array.isArray(ov.groups[0].members));
  const snap = (await as(ADMIN, () => one(`select founder_home_snapshot() v`))).v;
  ok('Founder home counts new offers and helpers', snap.team && Number(snap.team.new) === 2 && Number(snap.team.open) === 2 && snap.team.open_seats > 0, JSON.stringify(snap.team));
  ok('and still carries everything it did before', 'members' in snap && 'ai' in snap && 'controls' in snap);
  await as(ADMIN, () => q(`select set_site_controls('{"read_only":true}')`));
  const err = await as(STRUCK, () => fails(() => q(`select team_apply('growth_committee', $1)`, ['I organize neighborhood cleanups every month.'])));
  ok('read-only mode pauses new offers too', /read-only/.test(err || ''), err);
  await as(ADMIN, () => q(`select set_site_controls('{"read_only":false}')`));
}

// --- 7. Oversight: checklist, staff list, staff actions, funnel ---------------------------------
{
  ok('members cannot open oversight', !!(await as(HELPER, () => fails(() => q(`select founder_oversight()`)))));
  ok('members cannot read the checklist', (await as(HELPER, () => q(`select * from oversight_checks`))).length === 0);
  ok('moderators cannot open oversight either', !!(await as(HELPER, async () => {
    await db.exec(`reset role; update profiles set role = 'moderator' where id = '${HELPER}'; set role authenticated;`);
    const e = await fails(() => q(`select founder_oversight()`));
    await db.exec(`reset role; update profiles set role = 'user' where id = '${HELPER}'; set role authenticated;`);
    return e;
  })));

  // A member who joined 20 days ago, posted in week one and came back in week two.
  const JOINER = U(20);
  await db.query(`insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values ($1, 'j@test.dev', now(), '{"display_name":"Week Two"}')`, [JOINER]);
  await db.query(`update profiles set created_at = now() - interval '20 days' where id = $1`, [JOINER]);
  await db.query(`insert into ideas (title, author_id, created_at) values ('Seed library at the school', $1, now() - interval '18 days')`, [JOINER]);
  await db.query(`insert into user_action_events (user_id, action_type, created_at) values ($1, 'view', now() - interval '10 days')`, [JOINER]);
  await db.query(`insert into reports (reporter_id, target_type, target_id, reason, status, reviewed_by, reviewed_at)
                  values ($1, 'idea', gen_random_uuid()::text, 'spam', 'resolved', $2, now() - interval '1 day')`, [FRIEND, ADMIN2]);

  const o = (await as(ADMIN, () => one(`select founder_oversight() v`))).v;
  ok('the funnel follows people through their first two weeks', o.funnel.joined >= 1 && o.funnel.posted >= 1 && o.funnel.back_week2 >= 1, JSON.stringify(o.funnel));
  const s2 = o.staff.find((x) => x.name === 'Second Admin');
  ok('the staff list shows every admin and moderator with their last action', o.staff.length >= 2 && s2 && s2.actions_30d >= 1 && s2.last_action_at, JSON.stringify(s2));
  ok('it flags staff who hold tools without a team', s2.tool_team === false);
  ok('staff actions are listed newest first', o.actions.length >= 3 && o.actions.some((a) => a.who === 'Second Admin' && a.what === 'decided a report'));
  ok('team actions read as sentences', o.actions.some((a) => /^(accepted|declined|started|added|gave|took|made|removed) .+/.test(a.what))
    && !o.actions.some((a) => /^team:|tools_on|role_/.test(a.what)), JSON.stringify(o.actions.map((a) => a.what)));
  ok('the checklist starts with every check never done', o.checks.filter((c) => !c.paused).every((c) => c.state === 'never') && o.checks.length === 11);
  ok('money and legal checks wait for their wave', o.checks.filter((c) => c.paused).map((c) => c.area).sort().join(',') === 'legal,money');
  const before = Number((await as(ADMIN, () => one(`select founder_home_snapshot() v`))).v.checks_due);
  await as(ADMIN, () => q(`select mark_oversight_check('staff_access', 'Removed tools from nobody; all active')`));
  const after = (await as(ADMIN, () => one(`select founder_oversight() v`))).v.checks.find((c) => c.key === 'staff_access');
  ok('ticking a check records who and when, and moves its due date', after.state === 'ok' && after.by === 'Maple Lead' && after.last_note.startsWith('Removed'));
  ok('Founder home counts checks that are due', before === 9 && Number((await as(ADMIN, () => one(`select founder_home_snapshot() v`))).v.checks_due) === 8, String(before));
  ok('members cannot tick checks', !!(await as(HELPER, () => fails(() => q(`select mark_oversight_check('staff_access')`)))));
  const k = (await as(ADMIN, () => one(`select add_oversight_check('Renew the trademark filing', 'legal', 365) k`))).k;
  ok('the founder adds a check of their own', k === 'renew_the_trademark_filing');
  await as(ADMIN, () => q(`select set_oversight_check($1, '{"every_days":180}')`, [k]));
  await as(ADMIN, () => q(`select remove_oversight_check($1)`, [k]));
  ok('and removes it', !(await one(`select 1 x from oversight_checks where key = $1`, [k])));
}

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
