// Checks "Spot something": what a spot needs, which ones become a mission, that
// in-person rules still hold (18+, a check below Helper Trust), one-tap marks,
// held and removed spots, blocks, and that the app's list matches the database.
//   npm run test:spots
import { bootDb } from './_harness.mjs';
import { SPOT_KINDS } from '../../src/spots/kinds.js';

const { db, ok, as, asAnon, fails, q, one, addUsers, done } = await bootDb([]);
const id = (n) => `00000000-0000-4000-8000-0000000051${String(n).padStart(2, '0')}`;
const [NEW, TRUSTED, TEEN, NOAGE, NEIGH, OTHER, MOD] = [1, 2, 3, 4, 5, 6, 7].map(id);
await addUsers([{ id: NEW, name: 'Nia New' }, { id: TRUSTED, name: 'Tru Sted' }, { id: TEEN, name: 'Tee Nager', age: '13-17' }, { id: NOAGE, name: 'No Age' },
  { id: NEIGH, name: 'Nei Bor' }, { id: OTHER, name: 'Oth Er' }, { id: MOD, name: 'Mo Derator' }]);
await db.exec(`
  update public.profiles set role = 'moderator' where id = '${MOD}';
  update public.profile_private set age_band = null where user_id = '${NOAGE}';
  insert into public.impact_events (user_id, kind, points, base_points, source_type, source_id, note) values ('${TRUSTED}', 'task_done', 60, 60, 'test', gen_random_uuid(), 'test');
`);
ok('test people have the trust we think', (await one(`select woi_trust_score('${TRUSTED}') t, woi_trust_score('${NEW}') n`)).t >= 50);

const spot = (who, o = {}) => as(who, async () => (await one(`select create_spot($1,$2,$3,$4,$5,$6,$7,$8,$9) r`, [
  o.kind ?? 'litter', o.line ?? 'Litter along the canal path', o.city ?? 'Phoenix, Arizona', o.place ?? 'Canal path by the 7th St bridge',
  o.lat ?? 33.448376, o.lng ?? -112.074036, o.photo ?? null, o.ask ?? 'Bring gloves and one friend.', o.until ?? new Date(Date.now() + 5 * 864e5).toISOString()])).r);
const list = (who, args = '') => (who ? as(who, () => q(`select * from list_spots(${args})`)) : asAnon(() => q(`select * from list_spots(${args})`)));
const mark = (who, s, m, on = true) => as(who, async () => (await one('select mark_spot($1,$2,$3) r', [s, m, on])).r);

// --- the app and the database agree on who fixes what ---
const lanes = await q(`select k, woi_spot_lane(k) lane from unnest($1::text[]) k`, [SPOT_KINDS.map((k) => k.id)]);
ok('every kind in the app has the same lane in the database', lanes.every((r) => r.lane === SPOT_KINDS.find((k) => k.id === r.k).lane));
const inDb = (await one(`select pg_get_functiondef('woi_spot_lane(text)'::regprocedure) d`)).d.match(/'[a-z]+'/g).map((s) => s.slice(1, -1)).filter((s) => !['city', 'neighbors'].includes(s));
ok('and the database has no kind the app lacks', inDb.every((k) => SPOT_KINDS.some((x) => x.id === k)) && inDb.length === SPOT_KINDS.length, inDb.join());
ok('the switch is on', (await one(`select state from feature_flags where key = 'spots'`)).state === 'on');

// --- what a spot needs ---
ok('visitors cannot post', !!(await fails(() => asAnon(() => q(`select create_spot('litter','x y z','P','P',1,1)`)))));
ok('nobody without an age', /age/.test(await fails(() => spot(NOAGE))));
ok('needs a kind it knows', /kind/.test(await fails(() => spot(NEW, { kind: 'aliens' }))));
ok('needs one line', /one line/.test(await fails(() => spot(NEW, { line: 'x' }))));
ok('no more than one line', /one line/.test(await fails(() => spot(NEW, { line: 'x'.repeat(101) }))));
ok('needs a town', /town/.test(await fails(() => spot(NEW, { city: '' }))));
ok('a photo from somewhere else is refused', /photo/.test(await fails(() => spot(NEW, { photo: 'https://evil.example/pixel.png' }))));
ok('and so is someone else\'s photo', /photo/.test(await fails(() => spot(NEW, { photo: `posts/${OTHER}/1-a.webp` }))));
ok('members cannot write the table directly', !!(await fails(() => as(NEW, () => q(`insert into spots (creator_id, kind, lane, line, city, lat, lng) values ('${NEW}','litter','neighbors','abc','Phoenix',1,1)`)))));

// --- neighbors: a small mission, checked first for someone new ---
const s1 = await spot(NEW, { photo: `posts/${NEW}/1-a.webp` });
ok('a new member\'s spot makes a mission that waits for a check', s1.lane === 'neighbors' && s1.mission_status === 'review', JSON.stringify(s1));
const m1 = await one('select * from missions where id = $1', [s1.mission_id]);
ok('it carries the usual new-poster flag', m1.scan_flags.includes('first_in_person'));
ok('it is small: an hour, five people, in person, with an end', m1.effort === 'hour' && m1.slots === 5 && !m1.is_remote && m1.deadline < new Date(Date.now() + 6 * 864e5));
ok('pins are rounded to about 1 km', m1.lat === 33.45 && m1.lng === -112.07);
ok('it is not on the map or the list yet', !(await asAnon(() => q(`select * from globe_pins(array['mission'])`))).length && !(await asAnon(() => q('select * from list_missions()'))).length);
ok('nobody can take it yet', /isn't taking people/.test(await fails(() => as(NEIGH, () => q('select claim_mission($1)', [m1.id])))));
ok('staff see it in their review list', (await as(MOD, () => q(`select * from list_missions('review')`))).some((r) => r.id === m1.id));
await as(MOD, () => q('select review_mission($1, true)', [m1.id]));
ok('after a yes it opens and neighbors can take it', !!(await as(NEIGH, () => one('select claim_mission($1) c', [m1.id]))).c);

const s2 = await spot(TRUSTED, { line: 'Leaves block the drain on Oak' , kind: 'drain' });
ok('someone with Helper Trust skips the check', s2.mission_status === 'open', JSON.stringify(s2));
const s3 = await spot(TEEN, { line: 'Weeds in the school garden', kind: 'garden' });
ok('a teenager can spot, but no meet-up is posted', s3.lane === 'neighbors' && !s3.mission_id);
ok('a teenager cannot start the mission either', /18\+/.test(await fails(() => as(TEEN, () => q('select start_spot_mission($1)', [s3.id])))));
const started = await as(NEIGH, async () => (await one('select start_spot_mission($1) r', [s3.id])).r);
ok('an adult neighbor can, with the same check', started.mission_status === 'review');
ok('the teenager hears about it', (await one(`select count(*)::int n from notifications where user_id = $1 and type = 'spot_mission'`, [TEEN])).n === 1);
ok('only one mission at a time', /already a mission/.test(await fails(() => as(OTHER, () => q('select start_spot_mission($1)', [s3.id])))));
await db.exec(`update missions set status = 'expired' where id = '${started.mission_id}'`);
ok('once the day has passed, someone can start again', !!(await as(OTHER, async () => (await one('select start_spot_mission($1) r', [s3.id])).r)).mission_id);
ok('a day in the past is refused', /passed/.test(await fails(() => spot(TRUSTED, { line: 'Trash by the bus stop', until: new Date(Date.now() - 864e5).toISOString() }))));
ok('and nothing is left behind when it is', !(await q(`select 1 from spots where line = 'Trash by the bus stop'`)).length);

// --- the city: no mission, just a place to say so ---
const c1 = await spot(NEW, { kind: 'pothole', line: 'Deep pothole in the bike lane' });
ok('a pothole makes no mission', c1.lane === 'city' && !c1.mission_id);
ok('and nobody can make it one', /city/.test(await fails(() => as(TRUSTED, () => q('select start_spot_mission($1)', [c1.id])))));
await mark(NEIGH, c1.id, 'seen'); await mark(NEIGH, c1.id, 'seen'); await mark(OTHER, c1.id, 'seen'); await mark(NEW, c1.id, 'told');
let row = (await list(NEIGH, `p_spot => '${c1.id}'`))[0];
ok('marks count people once each', row.seen === 2 && row.told === 1 && row.my_marks.join() === 'seen', JSON.stringify([row.seen, row.told, row.my_marks]));
ok('you cannot second your own', /you spotted/.test(await fails(() => mark(NEW, c1.id, 'seen'))));
await mark(OTHER, c1.id, 'seen', false);
ok('a mark can be taken back', (await list(OTHER, `p_spot => '${c1.id}'`))[0].seen === 1);
ok('telling the city is only for city things', /neighbors/.test(await fails(() => mark(NEIGH, s2.id, 'told'))));

// --- fixed ---
ok('one stranger saying fixed isn\'t enough', (await mark(NEIGH, c1.id, 'fixed')).status === 'open');
ok('two are', (await mark(OTHER, c1.id, 'fixed')).status === 'fixed');
ok('and the person who spotted it is thanked', (await one(`select count(*)::int n from notifications where user_id = $1 and type = 'spot_fixed'`, [NEW])).n === 1);
const c2 = await spot(NEW, { kind: 'streetlight', line: 'Streetlight out by the park gate' });
ok('the person who spotted it can close it alone', (await mark(NEW, c2.id, 'fixed')).status === 'fixed');
ok('and open it again', (await mark(NEW, c2.id, 'fixed', false)).status === 'open');
await db.exec(`update missions set status = 'done' where id = '${m1.id}'`);
ok('a finished mission marks its spot fixed', (await one('select status from spots where id = $1', [s1.id])).status === 'fixed');

// --- who sees what ---
ok('visitors can look', (await list(null)).length >= 3);
ok('near means near', (await list(null, '33.5, -112.0')).length >= 3 && (await list(null, '40.7, -74.0')).length === 0);
ok('your own', (await list(TEEN, 'p_mine => true')).every((r) => r.mine) && (await list(TEEN, 'p_mine => true')).length === 1);
await db.exec(`insert into user_blocks (blocker_id, blocked_id) values ('${NEIGH}', '${NEW}')`);
ok('blocked people don\'t see each other\'s spots', !(await list(NEIGH)).some((r) => r.creator_id === NEW) && !(await list(NEW)).some((r) => r.creator_id === NEIGH));
await db.exec('delete from user_blocks');
const h = await spot(OTHER, { line: 'Buy now discount code whatsapp me' });
ok('spam is held and makes no mission', h.held && !h.mission_id);
ok('only its author and moderators see a held one', !(await list(NEW)).some((r) => r.id === h.id) && (await list(OTHER)).some((r) => r.id === h.id && r.held) && (await list(MOD)).some((r) => r.id === h.id));
ok('the table agrees', !(await as(NEW, () => q('select 1 from spots where id = $1', [h.id]))).length && (await as(MOD, () => q('select 1 from spots where id = $1', [h.id]))).length === 1);
ok('it shows in the Safety Queue', (await as(MOD, () => q('select * from safety_queue(200)'))).some((r) => r.target_type === 'spot' && r.target_id === h.id));

// --- taking down ---
await as(MOD, () => q(`select moderate_content('spot', $1, 'remove', null, 'none', 'Not a real place')`, [s2.id]));
ok('Remove takes the spot and its mission down', (await one('select status from spots where id = $1', [s2.id])).status === 'removed' && (await one('select status from missions where id = $1', [s2.mission_id])).status === 'removed');
ok('and it leaves the list', !(await list(TRUSTED)).some((r) => r.id === s2.id));
const d = await spot(TRUSTED, { line: 'Bottles under the picnic tables' });
ok('others cannot delete it', !!(await fails(() => as(NEW, () => q('select delete_spot($1)', [d.id])))));
await as(TRUSTED, () => q('select delete_spot($1)', [d.id]));
ok('deleting yours cancels its mission', !(await q('select 1 from spots where id = $1', [d.id])).length && (await one('select status from missions where id = $1', [d.mission_id])).status === 'cancelled');

// --- limits ---
ok('the same line twice in a week is refused', /already posted/.test(await fails(() => spot(NEW, { kind: 'streetlight', line: 'streetlight OUT by the park gate' }))));
let last = '';
for (let i = 0; i < 11 && !last; i += 1) last = (await fails(() => spot(TEEN, { kind: 'pothole', line: `Pothole number ${i} on Elm` }))) || '';
ok('ten a day at most', /10 spots/.test(last), last);
await db.exec(`update feature_flags set state = 'off' where key = 'spots'`);
ok('with the switch off, posting and reading stop', !!(await fails(() => spot(OTHER, { line: 'Litter by the pond' }))) && (await list(null)).length === 0);
done('spot');
