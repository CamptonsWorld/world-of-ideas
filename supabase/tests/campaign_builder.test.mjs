// Checks core campaigns and the campaign builder: the switch, who can start a
// campaign and with what, that staff check it first, that the guide and the names
// of people who are in stay private, that a town's numbers add to its core
// campaign, and that the app's ready-made words fit the database's rules.
//   npm run test:campaigns
import { bootDb } from './_harness.mjs';
import { CIRCLES, STARTERS, buildKit, guideSteps } from '../../src/causes/starters.js';
import { CORE_CAMPAIGNS } from '../../src/data/coreCampaigns.js';

const { db, ok, as, asAnon, asService, fails, q, one, addUsers, done } = await bootDb([]);
const id = (n) => `00000000-0000-4000-8000-0000000071${String(n).padStart(2, '0')}`;
const [ADMIN, ANA, BEN, TEEN, NOAGE, CAL] = [1, 2, 3, 4, 5, 6].map(id);
await addUsers([{ id: ADMIN, name: 'Ad Min' }, { id: ANA, name: 'Ana' }, { id: BEN, name: 'Ben' }, { id: TEEN, name: 'Tee', age: '13-17' }, { id: NOAGE, name: 'No Age' }, { id: CAL, name: 'Cal' }]);
await db.exec(`update public.profiles set role = 'admin' where id = '${ADMIN}';
  update public.profile_private set age_band = null where user_id = '${NOAGE}';`);
const flag = (k, s) => as(ADMIN, () => q('select set_feature($1, $2)', [k, s]));
const start = (who, a = {}, pid = null) => as(who, async () => {
  const answers = { starter: 'garden', thing: 'The empty lot by the library', place: 'Phoenix, Arizona', fixed: 'Six raised beds', circles: ['friends'], hours: 2, ...a };
  const kit = buildKit(answers) || {};
  return (await one('select start_cause_campaign($1,$2,$3,$4,$5,$6,$7,$8,$9) r', [answers.starter, answers.place, a.title ?? kit.title, a.goal ?? kit.goal, a.target ?? kit.target, answers.thing, answers.fixed, answers.hours, pid])).r;
});
const review = (cid, yes, note = null) => as(ADMIN, () => q('select review_cause_campaign($1,$2,$3)', [cid, yes, note]));
const guide = (who, cid) => as(who, async () => (await one('select my_cause_guide($1) g', [cid])).g);
const core = async (who) => (who ? as(who, () => one('select core_campaigns() c')) : asAnon(() => one('select core_campaigns() c'))).then((r) => r.c);

// --- the app and the database agree ---
const rows = await q('select key, unit, target, adults_only from cause_starters order by key');
ok('the same starters, units, goals and age rule on both sides', JSON.stringify(rows) === JSON.stringify([...STARTERS].sort((a, b) => a.key.localeCompare(b.key)).map((s) => ({ key: s.key, unit: s.unit, target: s.target, adults_only: !!s.adults }))), JSON.stringify(rows));
const cores = await q('select core_slug, title, starter, status, is_seed, owner_id from cause_campaigns where core_slug is not null order by created_at, core_slug');
ok('every core campaign exists, as drafts, and match their pages', cores.length === CORE_CAMPAIGNS.length && cores.every((c) => c.status === 'draft' && !c.is_seed && CORE_CAMPAIGNS.some((w) => w.slug === c.core_slug && w.title === c.title && w.starter === c.starter)), JSON.stringify(cores));

// --- the switch ---
await flag('cause_campaigns', 'on');
ok('it starts for staff only', (await one(`select state from feature_flags where key = 'campaign_builder'`)).state === 'staff');
ok('members and visitors see nothing yet', (await core(ANA)).length === 0 && (await core(null)).length === 0);
ok('staff see the drafts, to look first', (await core(ADMIN)).length === CORE_CAMPAIGNS.length);
ok('members cannot start one yet', /isn't open yet/.test(await fails(() => start(ANA))));
await flag('campaign_builder', 'on');
ok('a draft core campaign stays hidden after it opens', (await core(ANA)).length === 0);

// --- who can start, and with what ---
ok('visitors cannot start one', !!(await fails(() => asAnon(() => q(`select start_cause_campaign('garden','Phoenix','Title here','A goal that is long enough',5,'lot','shade')`)))));
ok('nobody without an age', /age group/.test(await fails(() => start(NOAGE))));
ok('needs a starter it knows', /what you want to start/.test(await fails(() => start(ANA, { starter: 'nope', title: 'Some title', goal: 'A goal that is long enough', target: 5 }))));
ok('no street addresses', /letters only/.test(await fails(() => start(ANA, { place: '12 Main St' }))));
ok('needs the place and what done looks like', /Name the place/.test(await fails(() => start(ANA, { thing: '' }))) && /looks like/.test(await fails(() => start(ANA, { fixed: '' }))));
ok('a sane goal', /goal between/.test(await fails(() => start(ANA, { target: 0 }))));
ok('building homes is led by adults', /18 and over/.test(await fails(() => start(TEEN, { starter: 'homes' }))) && /18 and over/.test(await fails(() => start(TEEN, { starter: 'earth' }))));
ok('nobody writes the tables directly', !!(await fails(() => as(ANA, () => q(`insert into cause_joins values ('${id(9)}','${ANA}')`)))) && !!(await fails(() => as(ANA, () => q(`insert into cause_guides (campaign_id, thing, fixed) values ('${id(9)}','abc','abc')`)))));

// --- every starter's ready words fit ---
let bad = [];
for (const s of STARTERS) {
  for (const hours of [1, 2, 5]) {
    const a = { starter: s.key, thing: s.thing, fixed: s.fixed, place: 'San Luis Obispo, California', hours, circles: [CIRCLES[0].id] };
    try { const r = await start(ANA, a); await db.exec(`delete from cause_campaigns where id = '${r.id}'`); } catch (e) { bad.push(`${s.key}: ${e.message}`); }
    const kit = buildKit({ ...a, day: '2027-01-09' });
    const words = JSON.stringify([kit, guideSteps(kit, { names: ['Sam'] })]);
    if (/undefined|null null|—|\bNaN\b/.test(words)) bad.push(`${s.key}: odd words`);
    if (new Set(guideSteps(kit).map((x) => x.id)).size !== 13) bad.push(`${s.key}: steps`);
  }
}
ok('every ready-made campaign saves as it is, with clean words', !bad.length, bad.join('; '));
const long = await start(CAL, { thing: 'x'.repeat(90), place: 'Llanfairpwllgwyngyllgogerychwyrndrobwll, Wales', fixed: 'y'.repeat(120) });
ok('long answers still fit', !!long.id);

// --- starting one ---
const c1 = await start(ANA);
const row1 = await one('select * from cause_campaigns where id = $1', [c1.id]);
ok('it waits for staff, owned by the member', c1.status === 'review' && row1.owner_id === ANA && row1.unit === 'pounds' && row1.starter === 'garden');
ok('the name reads well', /Phoenix/.test(row1.title), row1.title);
ok('the safety words come from us, not the browser', /written permission/.test(row1.safety_note));
ok('admins are told', (await one(`select count(*)::int n from notifications where user_id = $1 and message like 'New campaign to check%'`, [ADMIN])).n >= 1);
ok('others cannot see it yet', !!(await fails(() => as(BEN, () => q('select cause_campaign($1)', [c1.id])))) && !(await as(BEN, () => q('select 1 from cause_campaigns where id = $1', [c1.id]))).length);
ok('the same one twice is refused', /already have this/.test(await fails(() => start(ANA))));
ok('nobody can join before it is live', /isn't open/.test(await fails(() => as(BEN, () => q('select join_cause_campaign($1)', [c1.id])))));
await start(ANA, { starter: 'fridge', thing: 'the library wall', fixed: 'a full shelf' });
await start(ANA, { starter: 'store', thing: 'the empty shop', fixed: 'open twice a week' });
ok('three at a time', /3 campaigns/.test(await fails(() => start(ANA, { starter: 'rescue', thing: 'the bakery', fixed: 'no waste' }))));

// --- the guide is private ---
ok('the owner opens the guide', (await guide(ANA, c1.id)).thing === 'The empty lot by the library');
ok('nobody else does, staff included', !!(await fails(() => guide(BEN, c1.id))) && !!(await fails(() => guide(ADMIN, c1.id))));
ok('nor by reading the table', !(await as(BEN, () => q('select * from cause_guides'))).length && (await as(ANA, () => q('select * from cause_guides'))).length === 3);
const mark = (who, s, on = true) => as(who, async () => (await one('select mark_cause_step($1,$2,$3) d', [c1.id, s, on])).d);
await mark(ANA, 'friends'); await mark(ANA, 'friends');
ok('steps tick once and untick', (await mark(ANA, 'look')).join() === 'friends,look' && (await mark(ANA, 'look', false)).join() === 'friends');
ok('only by the owner', /Only the person/.test(await fails(() => mark(BEN, 'look'))));
ok('and only real step names', /unknown/.test(await fails(() => mark(ANA, 'DROP it'))));

// --- sent back, fixed, approved ---
await review(c1.id, false, 'Name the lot more clearly');
ok('they hear why, with a link to the guide', (await one(`select message m, link l from notifications where user_id = $1 order by created_at desc limit 1`, [ANA])).l === `/?page=causes&run=${c1.id}`);
await start(ANA, { thing: 'the old Kmart lot', title: 'Bring back the Kmart lot' }, c1.id);
const again = await one('select title, status from cause_campaigns where id = $1', [c1.id]);
ok('fixing it sends it again', again.status === 'review' && again.title === 'Bring back the Kmart lot');
ok('someone else cannot change it', /your own/.test(await fails(() => start(BEN, {}, c1.id))));
await as(ADMIN, () => q(`select set_cause_campaign(id, '{"status":"live"}') from cause_campaigns where core_slug = 'food-gardens'`));
await review(c1.id, true);
ok('once live it cannot be rewritten', /already live/.test(await fails(() => start(ANA, {}, c1.id))));

// --- who's in ---
const join = (who, cid, j = null) => as(who, async () => (await one('select join_cause_campaign($1,$2) r', [cid, j])).r);
const j1 = await join(BEN, c1.id, 2);
ok('someone is in, with a job', j1.joined === 1 && j1.mine.job === 2);
await join(BEN, c1.id, 3); await as(BEN, () => q('select leave_cause_campaign($1)', [c1.id])); await join(BEN, c1.id, 1); await join(TEEN, c1.id);
ok('the owner hears once per person', (await one(`select count(*)::int n from notifications where user_id = $1 and actor_id = $2`, [ANA, BEN])).n === 1);
ok('the owner cannot join their own', /yours/.test(await fails(() => join(ANA, c1.id))));
ok('only real jobs', /three jobs/.test(await fails(() => join(BEN, c1.id, 4))));
ok('the owner sees names', (await guide(ANA, c1.id)).helpers.map((h) => h.name).join() === 'Ben,Tee');
ok('everyone else sees a number', JSON.stringify((await asAnon(() => one('select cause_campaign_joined($1) r', [c1.id]))).r) === '{"mine": null, "joined": 2}'.replace(/: /g, ':').replace(', ', ',') && !(await as(CAL, () => q('select * from cause_joins'))).length);
await db.exec(`insert into public.user_blocks (blocker_id, blocked_id) values ('${ANA}', '${CAL}')`);
ok('someone the owner blocked cannot join', /can't join/.test(await fails(() => join(CAL, c1.id))));

// --- the day, and the core page ---
const setDay = (who, d) => as(who, () => q('select set_cause_day($1, $2::date)', [c1.id, d]));
const inDays = (n) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
ok('no day in the past, or next year', !!(await fails(() => setDay(ANA, inDays(-3)))) && !!(await fails(() => setDay(ANA, inDays(200)))));
ok('only the owner sets it', !!(await fails(() => setDay(BEN, inDays(5)))));
await setDay(ANA, inDays(5));
await as(BEN, () => q('select log_cause_action($1, 4, null, $2)', [c1.id, 'Phoenix']).catch((e) => { throw e; })).catch(() => {});
await db.exec(`insert into cause_actions (campaign_id, user_id, amount, did_on) values ('${c1.id}', '${BEN}', 4, current_date)`);
const page = (await core(null))[0];
ok('the core page shows the town, its day and its numbers', (await core(null)).length === 1 && page.towns.length === 1 && page.towns[0].place === 'Phoenix, Arizona' && page.towns[0].event_on === inDays(5) && page.totals.real === 4 && page.joined === 2, JSON.stringify(page));
ok('no names on it', !JSON.stringify(page).includes('Ben') && !JSON.stringify(page).includes('review_note'));
await as(ADMIN, () => q(`select set_cause_campaign(id, '{"status":"live"}') from cause_campaigns where core_slug = 'micro-homes'`));
const homesCore = (await one(`select id from cause_campaigns where core_slug = 'micro-homes'`)).id;
// Micro homes and earth homes count the same thing for the same agent, so each town must find its own core campaign.
const parentOf = async (k) => (await one('select woi_starter_parent($1) id', [k])).id;
const earthCore = (await one(`select id from cause_campaigns where core_slug = 'earth-homes'`)).id;
ok('earth homes wait for their own core campaign', (await parentOf('homes')) === homesCore && (await parentOf('earth')) !== homesCore);
await as(ADMIN, () => q(`select set_cause_campaign($1, '{"status":"live"}')`, [earthCore]));
ok('and join it once it is live, while micro homes stay put', (await parentOf('earth')) === earthCore && (await parentOf('homes')) === homesCore);
await as(ADMIN, () => q(`select set_cause_campaign($1, '{"status":"paused","paused_reason":"Checking the plan"}')`, [earthCore]));
ok('food rescue still adds to the free groceries campaign or its agent', (await parentOf('rescue')) === (await parentOf('store')));
await db.exec(`update profiles set created_at = now() - interval '9 days' where id = '${TEEN}'`);
ok('a plain fork cannot get around the builder\'s checks', /own page/.test(await fails(() => as(TEEN, () => q(`select fork_cause_campaign($1, 'Mesa')`, [homesCore])))));

// --- a group's project ---
const newClub = async (who, name) => {
  const g = await as(who, () => one(`insert into groups (name, description, kind, place, leader_id, badge, color, category) values ($1, 'About us', 'local', 'Phoenix, Arizona', $2, 'x', '#15803d', 'Community') returning id`, [name, who]));
  await as(who, () => q(`insert into group_members (group_id, user_id, role) values ($1, $2, 'leader') on conflict do nothing`, [g.id, who]));
  return g.id;
};
const G = await newClub(ANA, 'Sunnyslope Garden Crew'); const TG = await newClub(TEEN, 'Teen Food Crew'); const CG = await newClub(CAL, 'Other Crew');
const pick = (who, g, p) => as(who, async () => (await one('select set_group_project($1,$2) r', [g, p])).r);
const stage = (who, g, s, on = true) => as(who, async () => (await one('select mark_group_stage($1,$2,$3) r', [g, s, on])).r);
const link = (who, g, c) => as(who, async () => (await one('select link_group_campaign($1,$2) r', [g, c])).r);
const project = async (who, g) => (who ? as(who, () => one('select group_project($1) r', [g])) : asAnon(() => one('select group_project($1) r', [g]))).then((r) => r.r);
ok('a club has no project until a lead picks one', (await project(BEN, G)) === null);
ok('only leads pick it', !!(await fails(() => pick(BEN, G, 'garden'))) && !!(await fails(() => asAnon(() => q(`select set_group_project('${G}','garden')`)))));
ok('only real projects, and homes are led by adults', /projects on the list/.test(await fails(() => pick(ANA, G, 'castle'))) && /18 and over/.test(await fails(() => pick(TEEN, TG, 'homes'))) && /18 and over/.test(await fails(() => pick(TEEN, TG, 'earth'))) && (await pick(TEEN, TG, 'garden')).project === 'garden');
await pick(ANA, G, 'garden'); await stage(ANA, G, 'land'); await stage(ANA, G, 'land');
ok('leads tick steps, everyone sees them', (await stage(ANA, G, 'agree')).join() === 'land,agree' && (await project(null, G)).done.length === 2 && !!(await fails(() => stage(BEN, G, 'soil'))));
ok('nobody writes the table directly', !!(await fails(() => as(ANA, () => q(`insert into group_projects (group_id, project) values ('${CG}','store')`)))));
ok('you can only connect your own campaign', /you started/.test(await fails(() => link(CAL, CG, c1.id))));
await link(ANA, G, c1.id);
ok('the club and the campaign point to each other', (await project(BEN, G)).campaign.id === c1.id && (await asAnon(() => one('select cause_campaign($1) c', [c1.id]))).c.group.name === 'Sunnyslope Garden Crew');
ok('the core page lists the club', (await core(null)).find((c) => c.core_slug === 'food-gardens').groups.some((g) => g.id === G && g.done === 2));
const waits = (await as(ANA, () => q(`select id from cause_campaigns where owner_id = $1 and starter = 'fridge'`, [ANA])))[0].id;
const G2 = await newClub(BEN, 'Second Crew'); await db.exec(`update cause_campaigns set owner_id = '${BEN}' where id = '${waits}'`);
await pick(BEN, G2, 'store');
const w2 = await link(BEN, G2, waits);
ok('a campaign staff have not checked is not shown', w2.waiting === true && w2.campaign === null && !JSON.stringify(await project(null, G2)).includes(waits));
await pick(ANA, G, 'store');
ok('another project starts its steps again', (await project(ANA, G)).done.length === 0 && (await project(ANA, G)).campaign === null);

// --- badges for confirmed work only ---
const badges = async (who) => (await q(`select badge_key, tier from badge_awards where user_id = $1 and badge_key in ('food_and_homes','campaign_lead')`, [who]));
ok('nothing for work nobody confirmed', !(await badges(BEN)).length);
await db.exec(`update cause_actions set status = 'confirmed' where user_id = '${BEN}'`);
ok('a confirmed day earns one', (await badges(BEN)).some((b) => b.badge_key === 'food_and_homes' && b.tier === 1), JSON.stringify(await badges(BEN)));
for (const n of [31, 32, 33, 34]) { await addUsers([{ id: id(n), name: `Helper ${n}` }]); await db.exec(`insert into cause_actions (campaign_id, user_id, amount, did_on, status) values ('${c1.id}', '${id(n)}', 2, current_date, 'confirmed')`); }
ok('five people moving earns the starter theirs', (await badges(ANA)).some((b) => b.badge_key === 'campaign_lead'), JSON.stringify(await badges(ANA)));
await db.exec(`delete from cause_actions where user_id = '${BEN}'`);
ok('and it goes when the work is taken back', !(await badges(BEN)).length && !(await badges(ANA)).some((b) => b.badge_key === 'campaign_lead'));
await asService(() => q('select woi_prepare_account_deletion($1, false)', [id(31)]));
const gone = await fails(() => db.exec(`delete from auth.users where id = '${id(31)}'`));
ok('closing an account still works', !gone, gone);

await flag('campaign_builder', 'off');
ok('switched off, clubs show no project', (await project(ANA, G)) === null);
ok('switched off, it is gone', (await core(ANA)).length === 0 && !!(await fails(() => join(CAL, c1.id))) && !!(await fails(() => guide(ANA, c1.id))));

done('campaign builder');
