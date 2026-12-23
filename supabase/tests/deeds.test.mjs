// Checks Good deeds: who can log and check, photos, daily limits, two new
// friends or one member, holds, points and taking them back, that deed points
// never unlock hosting, and that the app's list matches the database.
//   npm run test:deeds
import { bootDb } from './_harness.mjs';
import { DEED_KINDS, PLACES } from '../../src/deeds/kinds.js';

const { db, ok, as, asAnon, fails, q, one, addUsers, done } = await bootDb([]);
const id = (n) => `00000000-0000-4000-8000-0000000061${String(n).padStart(2, '0')}`;
const [ANA, BO, NEW1, NEW2, TEEN, NOAGE, MOD, CY, DEE, EVE] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(id);
await addUsers([{ id: ANA, name: 'Ana' }, { id: BO, name: 'Bo' }, { id: NEW1, name: 'New One' }, { id: NEW2, name: 'New Two' }, { id: TEEN, name: 'Teen', age: '13-17' },
  { id: NOAGE, name: 'No Age' }, { id: MOD, name: 'Mod' }, { id: CY, name: 'Cy' }, { id: DEE, name: 'Dee' }, { id: EVE, name: 'Eve' }]);
await db.exec(`
  update public.profiles set role = 'moderator' where id = '${MOD}';
  update public.profiles set created_at = now() - interval '10 days' where id not in ('${NEW1}', '${NEW2}');
  update public.profile_private set age_band = null where user_id = '${NOAGE}';
`);
let n = 0;
const log = (who, o = {}) => as(who, async () => (await one('select log_deed($1,$2,$3,$4,$5,$6) r', [
  o.kind ?? 'litter', o.city ?? 'Phoenix, Arizona', o.lat ?? 33.448376, o.lng ?? -112.074036,
  o.photo === undefined ? `posts/${who}/${n += 1}-a.webp` : o.photo, o.note ?? null])).r);
const check = (who, deed, answer = 'yes') => as(who, async () => (await one('select check_deed($1,$2) r', [deed, answer])).r);
const list = (who, args) => (who ? as(who, () => q(`select * from list_deeds(${args})`)) : asAnon(() => q(`select * from list_deeds(${args})`)));
const points = async (who) => (await one('select impact_points p from profiles where id = $1', [who])).p;
const trust = async (who) => (await one('select woi_trust_score($1) t', [who])).t;
const town = async (city = 'Phoenix, Arizona') => (await asAnon(() => one('select deed_town($1) t', [city]))).t;
const nextDay = () => db.exec(`update deeds set created_at = created_at - interval '1 day', confirmed_at = confirmed_at - interval '1 day';
  update impact_events set created_at = created_at - interval '1 day'; update notifications set created_at = created_at - interval '1 day'; update deed_checks set created_at = created_at - interval '1 day'`);

// --- the app and the database agree ---
for (const k of DEED_KINDS) {
  const r = await one('select woi_deed_place($1) place, woi_deed_photo_optional($1) opt', [k.id]);
  if (r.place !== k.place || r.opt !== !!k.noPhoto) ok(`${k.id} is the same in the app and the database`, false, JSON.stringify(r));
}
const inDb = (await one(`select pg_get_functiondef('woi_deed_place(text)'::regprocedure) d`)).d.match(/'[a-z]+'/g).map((s) => s.slice(1, -1));
ok('the lists of deeds and places are the same', [...new Set(inDb)].sort().join() === [...new Set([...DEED_KINDS, ...PLACES].map((x) => x.id))].sort().join());

// --- logging ---
ok('visitors cannot log', !!(await fails(() => asAnon(() => q(`select log_deed('litter','Phoenix',1,1)`)))));
ok('nobody without an age', /age/.test(await fails(() => log(NOAGE))));
ok('adults only', /18\+/.test(await fails(() => log(TEEN))));
ok('needs a kind it knows', /what you did/.test(await fails(() => log(ANA, { kind: 'aliens' }))));
ok('needs a town', /town/.test(await fails(() => log(ANA, { city: ' ' }))));
ok('needs a photo', /photo/.test(await fails(() => log(ANA, { photo: null, note: 'I did it' }))));
ok('someone else\'s photo is refused', /uploaded/.test(await fails(() => log(ANA, { photo: `posts/${BO}/1.webp` }))));
ok('so is one from another site', /uploaded/.test(await fails(() => log(ANA, { photo: 'https://evil.example/x.png' }))));
ok('members cannot write the tables', !!(await fails(() => as(ANA, () => q(`insert into deeds (creator_id, kind, place, city, lat, lng) values ('${ANA}','litter','water','Phoenix',1,1)`))))
  && !!(await fails(() => as(ANA, () => q(`insert into deed_checks values (gen_random_uuid(), '${ANA}', 'yes', 2)`)))));
const d1 = await log(ANA, { note: 'Two bags from the canal path' });
ok('a logged deed names the part it wakes', d1.place === 'water' && !d1.held);
ok('its point is rounded to about 1 km', (await one('select lat, lng from deeds where id = $1', [d1.id])).lat === 33.45);
ok('the same photo cannot be used twice', /already used/.test(await fails(() => log(ANA, { photo: `posts/${ANA}/${n}-a.webp` }))));
ok('food bank help can be words alone, but not nothing', /few words/.test(await fails(() => log(BO, { kind: 'kitchen', photo: null }))));
const bank = await log(BO, { kind: 'kitchen', photo: null, note: 'Packed boxes for two hours' });
ok('and with words it works', !!bank.id);
ok('a scam note waits for a moderator', (await log(EVE, { note: 'Message me on Telegram for free crypto giveaway t.me/freemoney' })).held);
ok('nothing wakes before a check', (await town()).deeds === 0 && (await points(ANA)) === 0);

// --- checking ---
ok('visitors cannot check', !!(await fails(() => asAnon(() => q('select check_deed($1, $2)', [d1.id, 'yes'])))));
ok('nobody checks their own', /someone else/.test(await fails(() => check(ANA, d1.id))));
ok('it is in the list of things to check', (await list(BO, `'check', null, null, 33.4, -112.0`))[0].id === d1.id);
ok('but not for its author', !(await list(ANA, `'check'`)).some((r) => r.id === d1.id));
const first = await check(NEW1, d1.id);
ok('one brand new account isn\'t enough', first.status === 'open' && first.needs === 1, JSON.stringify(first));
ok('and can\'t answer twice', /already answered/.test(await fails(() => check(NEW1, d1.id))));
const second = await check(NEW2, d1.id);
ok('two are, and it pays 10 points', second.status === 'confirmed' && second.points === 10 && (await points(ANA)) === 10, JSON.stringify(second));
ok('one member of 3 days is enough alone', (await check(ANA, bank.id)).status === 'confirmed');
ok('its author hears about it', (await one(`select count(*)::int c from notifications where user_id = $1 and type = 'deed_confirmed'`, [ANA])).c === 1);
ok('a checked one can\'t be checked again', /already checked/.test(await fails(() => check(CY, d1.id))));
let t = await town('phoenix, arizona');
ok('the right parts of the town wake', t.places.water === 1 && t.places.store === 1 && t.people === 2, JSON.stringify(t));
ok('visitors see checked deeds in a town', (await list(null, `'town', 'Phoenix, Arizona'`)).length === 2);
ok('and nothing about who checked', !Object.keys((await list(null, `'one', null, '${d1.id}'`))[0]).some((k) => /checked_by|checker/.test(k)) && !(await as(ANA, () => q('select * from deed_checks where user_id <> $1', [ANA]))).length);

// --- it shows on the leaderboard but never unlocks hosting ---
ok('deeds are on the site\'s leaderboard', (await asAnon(() => q(`select * from get_scoreboard('week')`))).some((r) => r.id === ANA && r.points === 10));
ok('the town is on it too', (await asAnon(() => q(`select * from get_scoreboard('week', 'cities')`))).some((r) => r.id === 'phoenix, arizona'));
await db.exec(`insert into impact_events (user_id, kind, points, base_points, source_type, source_id) values ('${ANA}', 'deed_done', 500, 500, 'deed', gen_random_uuid()), ('${ANA}', 'task_done', 30, 30, 'test', gen_random_uuid())`);
ok('Trust counts the task and not the deeds', (await trust(ANA)) === 30, String(await trust(ANA)));
await db.exec(`delete from impact_events where user_id = '${ANA}' and (points = 500 or kind = 'task_done')`);

// --- limits ---
await nextDay();
const cy = []; for (let i = 0; i < 5; i += 1) cy.push(await log(CY, { kind: 'tree' }));
ok('five a day', /up to 5/.test(await fails(() => log(CY))));
for (const d of cy) await check(DEE, d.id);
ok('three a day earn points, and one friend\'s yes counts for less', (await points(CY)) === 30, String(await points(CY)));
ok('all five still wake the street', (await town()).places.street === 5);
await nextDay();
const cy6 = await log(CY);
ok('a friend can\'t check more than 5 for the same person in a month', /someone else/.test(await fails(() => check(DEE, cy6.id))));
ok('someone else can', (await check(BO, cy6.id)).points === 10);
for (let i = 0; i < 20; i += 1) { const x = (await one(`insert into deeds (creator_id, kind, place, note, city, lat, lng) values ('${NEW1}','teach','library','bulk','Mesa, Arizona',1,1) returning id`)).id; await db.exec(`insert into deed_checks values ('${x}', '${EVE}', 'unsure', 2)`); }
const extra = await log(ANA);
ok('twenty checks a day', /lot for one day/.test(await fails(() => check(EVE, extra.id))));
ok('three in the same town are asked, once a day', (await one(`select count(*)::int c from notifications where type = 'deed_check' and created_at > now() - interval '1 hour'`)).c <= 3
  && (await one(`select coalesce(max(c), 0)::int m from (select count(*) c from notifications where type = 'deed_check' and created_at > now() - interval '1 hour' group by user_id) x`)).m <= 1);

// --- doubt, holds, blocks ---
await check(BO, extra.id, 'unsure'); await check(NEW1, extra.id, 'unsure');
ok('two people unsure change nothing', !(await one('select held_at from deeds where id = $1', [extra.id])).held_at);
ok('three hold it', (await check(DEE, extra.id, 'unsure')).held && !!(await one('select held_at from deeds where id = $1', [extra.id])).held_at);
ok('a held one is hidden from others', !(await list(BO, `'one', null, '${extra.id}'`)).length && (await list(ANA, `'one', null, '${extra.id}'`))[0].held && (await list(MOD, `'one', null, '${extra.id}'`)).length === 1);
ok('and nobody can check it', /isn't here/.test(await fails(() => check(CY, extra.id))));
await db.exec(`update deeds set held_at = null, held_reason = null where id = '${extra.id}'`);
await check(NEW2, extra.id, 'unsure');
ok('once a moderator puts it back, one more doubt doesn\'t hold it', !(await one('select held_at from deeds where id = $1', [extra.id])).held_at);
ok('a moderator can check it alone', (await check(MOD, extra.id)).status === 'confirmed');
await nextDay();
const bl = await log(BO);
await db.exec(`insert into user_blocks (blocker_id, blocked_id) values ('${BO}', '${ANA}')`);
ok('blocked people don\'t see or check each other\'s', !(await list(ANA, `'one', null, '${bl.id}'`)).length && /can't check/.test(await fails(() => check(ANA, bl.id))));

// --- closing, taking down ---
await db.exec(`update deeds set created_at = now() - interval '31 days' where id = '${bl.id}'`);
ok('after 30 days it closes', /30 days/.test(await fails(() => check(CY, bl.id))) && (await list(BO, `'one', null, '${bl.id}'`))[0].status === 'closed');
const before = await points(ANA);
ok('only its author can take it down', /only the person/.test(await fails(() => as(BO, () => q('select delete_deed($1)', [d1.id])))));
await as(ANA, () => q('select delete_deed($1)', [d1.id]));
ok('taking it down takes the points back', (await points(ANA)) === before - 10);
ok('and it is gone for everyone', !(await list(ANA, `'one', null, '${d1.id}'`)).length);
ok('and can\'t be taken down twice', /only the person/.test(await fails(() => as(ANA, () => q('select delete_deed($1)', [d1.id])))) && (await points(ANA)) === before - 10);
const cyBefore = await points(CY);
await db.exec(`select woi_mod_remove_deed('${cy[0].id}', 'fake')`);
ok('a moderator removing one takes the points back', (await points(CY)) < cyBefore);
ok('members can\'t call the staff parts', !!(await fails(() => as(ANA, () => q(`select woi_mod_remove_deed('${bank.id}', 'x')`)))) && !!(await fails(() => as(ANA, () => q(`select woi_deed_take_back('${bank.id}', 'x')`)))));

// --- the board ---
const board = await as(CY, () => q(`select * from deed_board('all', 'people')`));
ok('the board is in order and marks you', board.every((r, i) => !i || r.points <= board[i - 1].points) && board.find((r) => r.id === CY).me, JSON.stringify(board.map((r) => [r.name, r.points])));
ok('a town needs three people', (await asAnon(() => q(`select * from deed_board('all', 'towns')`))).length === ((await one(`select count(distinct creator_id)::int c from deeds where status = 'confirmed' and city_key = 'phoenix, arizona'`)).c >= 3 ? 1 : 0));
await db.exec(`update deeds set confirmed_at = now() - interval '91 days' where status = 'confirmed'`);
ok('a town dozes off after 90 quiet days', (await town()).deeds === 0);

// --- account deletion and the switch ---
await db.exec(`delete from auth.users where id = '${DEE}'`);
ok('deleting an account that checked deeds works', !(await q('select 1 from deed_checks where user_id = $1', [DEE])).length);
await db.exec(`update feature_flags set state = 'off' where key = 'good_deeds'`);
ok('with the switch off nothing answers', !!(await fails(() => log(BO))) && !(await list(BO, `'mine'`)).length && !(await q(`select * from deed_board('all')`)).length);
done('good deeds');
