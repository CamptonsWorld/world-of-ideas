// Hours That Count: group setup, the door, confirming, records and privacy.
// Run: npm run test:hours
import { bootDb } from './_harness.mjs';

const { db, ok, as, asAnon, fails, q, one, addUsers, done } = await bootDb();
const U = (n) => `a7000000-0000-4000-8000-00000000000${n}`;
const [ANA, BEN, KID, EVE, ADMIN] = [1, 2, 3, 4, 5].map(U);
await addUsers([
  { id: ANA, name: 'Ana Ruiz' }, { id: BEN, name: 'Ben Holt' }, { id: KID, name: 'Kit', age: '16-17' },
  { id: EVE, name: 'Eve' }, { id: ADMIN, name: 'Staff' },
]);
await db.exec(`update public.profiles set role = 'admin' where id = '${ADMIN}'`);
const call = async (sql, p) => (await one(`select ${sql} r`, p)).r;
const group = { name: 'Southside Food Bank', kind: 'nonprofit', city: 'Phoenix', state: 'az', contact_name: 'Ana Ruiz', contact_role: 'Volunteer lead', contact_email: 'ana@example.org', listed: true };
const save = (p, id = null) => call('public.hours_group_save($1, $2::jsonb)', [id, JSON.stringify(p)]);

// --- Switch and setup ---
ok('the switch starts off', (await one(`select state from public.feature_flags where key = 'hours_that_count'`)).state === 'off');
ok('no new groups while it is off', /not open/.test(await fails(() => as(ANA, () => save(group)))));
await db.exec(`update public.feature_flags set state = 'on' where key = 'hours_that_count'`);
ok('visitors cannot add a group', /sign in/.test(await fails(() => asAnon(() => save(group)))));
ok('under 18s cannot add a group', /18 or older/.test(await fails(() => as(KID, () => save(group)))));
ok('a contact is required', /email or phone/.test(await fails(() => as(ANA, () => save({ ...group, contact_email: '' })))));
ok('a made-up time zone is refused', /time zone/.test(await fails(() => as(ANA, () => save({ ...group, timezone: 'Mars/Base' })))));
const G = await as(ANA, () => save(group));
const DOOR = (await one('select door_code from public.hours_groups where id = $1', [G])).door_code;
ok('a new group waits for staff', (await one('select status, state from public.hours_groups where id = $1', [G])).status === 'pending');
ok('staff are told', (await q(`select 1 from public.notifications where type = 'hours' and user_id = $1`, [ADMIN])).length === 1);
ok('codes avoid look-alikes', /^[2-9A-HJKMNP-Z]{10}$/.test(DOOR), DOOR);

// --- Tables are closed ---
for (const t of ['groups', 'coordinators', 'volunteers', 'entries', 'records', 'misses']) {
  ok(`hours_${t} cannot be read directly`, /permission denied/.test(await fails(() => as(ANA, () => q(`select * from public.hours_${t}`)))) && /permission denied/.test(await fails(() => asAnon(() => q(`select * from public.hours_${t}`)))));
}
ok('helpers cannot be called', /permission denied/.test(await fails(() => as(EVE, () => q(`select public.woi_hours_add_volunteer('${G}', 'X Y')`)))) && /permission denied/.test(await fails(() => asAnon(() => q(`select public.woi_hours_card('A')`)))));

// --- The door, with no account ---
const door = (fn, p) => asAnon(() => call(fn, p));
ok('a wrong door code is refused', (await door('public.hours_door($1)', ['NOPE'])).error === 'no_door');
const spaced = `${DOOR.slice(0, 5).toLowerCase()}-${DOOR.slice(5)}`;
const seen = await door('public.hours_door($1)', [spaced]);
ok('the door opens with dashes or small letters', seen.ok && seen.name === group.name);
const joined = await door('public.hours_door_join($1, $2)', [DOOR, '  Maria   Lopez ']);
ok('a volunteer joins with just a name', joined.ok && joined.name === 'Maria Lopez' && /^[2-9A-HJKMNP-Z]{8}$/.test(joined.card));
const M = joined.card;
const tap = (card, act = '') => door('public.hours_door_tap($1, $2, $3)', [DOOR, card, act]);
ok('first tap asks what they will do', (await tap(M)).error === 'need_activity');
ok('tap signs in', (await tap(M, 'Sorting food')).did === 'in');
ok('a double tap does not sign out', (await tap(M)).did === 'in');
await db.exec(`update public.hours_entries set started_at = now() - interval '3 hours 5 minutes', work_date = ((now() - interval '3 hours 5 minutes') at time zone 'America/Phoenix')::date where status = 'open'`);
const out = await tap(M);
ok('the next tap signs out with the time', out.did === 'out' && out.minutes === 185, JSON.stringify(out));
ok('another group\'s card does not work here', (await tap('ZZZZZZZZ', 'x')).error === 'no_card');

// --- Forgot to sign out ---
await tap(M, 'Sorting food');
await db.exec(`update public.hours_entries set started_at = now() - interval '20 hours', work_date = ((now() - interval '20 hours') at time zone 'America/Phoenix')::date where status = 'open'`);
ok('a forgotten sign-out is left to the coordinator', (await tap(M)).error === 'forgot');
const open = await one(`select id, work_date from public.hours_entries where status = 'open'`);
ok('only coordinators can fix it', /coordinators/.test(await fails(() => as(BEN, () => call('public.hours_set_minutes($1, 120)', [open.id])))));
ok('the fix cannot end in the future', !!(await fails(() => as(ANA, () => call('public.hours_set_minutes($1, 1300)', [open.id])))));
await as(ANA, () => call('public.hours_set_minutes($1, 60)', [open.id]));
ok('the fixed visit is waiting', (await one('select status, minutes from public.hours_entries where id = $1', [open.id])).status === 'waiting');

// --- Confirming ---
const board = (m = null) => as(ANA, () => call('public.hours_group_board($1, $2)', [G, m]));
const mv = (await one('select id from public.hours_volunteers where card = $1', [M])).id;
const b = await board();
ok('the board shows what is waiting', b.waiting.length === 2 && b.volunteers.length === 1);
ok('the board never shows cards or records', !JSON.stringify(b).includes(M) && !('records' in b));
ok('strangers cannot see the board', /coordinators/.test(await fails(() => as(EVE, () => call('public.hours_group_board($1)', [G])))));
const ids = b.waiting.map((w) => w.id);
ok('confirming needs the promise ticked', /tick/.test(await fails(() => as(ANA, () => call('public.hours_confirm($1, false)', [ids])))));
ok('strangers cannot confirm', /coordinators/.test(await fails(() => as(EVE, () => call('public.hours_confirm($1, true)', [ids])))));
ok('coordinators confirm', (await as(ANA, () => call('public.hours_confirm($1, true)', [ids]))) === 2);
ok('confirmed time is locked', /can't be changed/.test(await fails(() => as(ANA, () => call('public.hours_set_minutes($1, 90)', [ids[0]])))));

// --- Paper hours ---
const last = (await one(`select (date_trunc('month', (now() at time zone 'America/Phoenix')) - interval '1 month')::date::text d`)).d;
const day = (n) => `${last.slice(0, 8)}${String(n).padStart(2, '0')}`;
const paper = (v, d, m, a = 'Driving deliveries') => as(ANA, () => call('public.hours_add_entry($1, $2, $3, $4)', [v, d, m, a]));
const p1 = await paper(mv, day(3), 600);
ok('16 hours a day is the most', /16 hours/.test(await fails(() => paper(mv, day(3), 361))));
const p2 = await paper(mv, day(4), 300);
ok('future dates are refused', /future/.test(await fails(() => paper(mv, '2099-01-01', 60))));
ok('very old dates are refused', /3 months/.test(await fails(() => paper(mv, '2020-01-01', 60))));
await as(ANA, () => call('public.hours_confirm($1, true)', [[p1, p2]]));

// --- A coordinator's own hours ---
const own = await as(ANA, () => call('public.hours_add_volunteer($1, $2)', [G, 'ana ruiz']));
const o1 = await paper(own.id, day(5), 60);
ok('nobody confirms their own hours', /another coordinator/.test(await fails(() => as(ANA, () => call('public.hours_confirm($1, true)', [[o1]])))));
const benName = (await one('select handle from public.profiles where id = $1', [BEN])).handle;
await as(ANA, () => call('public.hours_add_coordinator($1, $2)', [G, `@${benName}`]));
ok('a second coordinator can', (await as(BEN, () => call('public.hours_confirm($1, true)', [[o1]]))) === 1);

// --- Records ---
const rec = (card, m = last) => door('public.hours_make_record($1, $2)', [card, m]);
ok('no records before staff check the group', (await rec(M)).error === 'not_checked');
ok('only staff decide', /staff only/.test(await fails(() => as(ANA, () => call(`public.hours_staff_decide($1, 'active')`, [G])))));
ok('unchecked groups are not listed', (await door('public.hours_places()', [])).length === 0);
await as(ADMIN, () => call(`public.hours_staff_decide($1, 'active')`, [G]));
const r = await rec(M);
ok('a record adds the month up', r.ok && r.minutes === 900 && r.lines.length === 2 && r.contact_email === 'ana@example.org', JSON.stringify(r).slice(0, 200));
ok('each line has kind, date, time and who confirmed', r.lines.every((l) => l.activity && l.date && l.minutes && l.by === 'Ana Ruiz'));
ok('the same hours give the same code', (await rec(M)).code === r.code);
ok('a month with no hours has no record', (await rec(M, '2026-01-01')).error === 'no_hours');
const check = (c) => door('public.hours_check_record($1)', [c]);
ok('anyone can check the code', (await check(r.code.toLowerCase())).minutes === 900 && !(await check(r.code)).reduced);
ok('the check never gives the card away', !JSON.stringify(await check(r.code)).includes(M));
ok('a removed visit needs a reason', /say why/.test(await fails(() => as(ANA, () => call('public.hours_void($1, $2)', [p2, ''])))));
await as(ANA, () => call('public.hours_void($1, $2)', [p2, 'Wrong person']));
ok('the check says hours were removed', (await check(r.code)).reduced === true);
ok('a new record shows the lower total', (await rec(M)).minutes === 600);
const card = await door('public.hours_card($1)', [M]);
ok('the volunteer sees the reason', card.entries.some((e) => e.void_reason === 'Wrong person'));
ok('coordinators are not told about records', !(await q(`select message from public.notifications where user_id = $1`, [ANA])).some((n) => /made a record|record for/i.test(n.message)));

// --- Changes and pauses ---
const G2 = await as(ANA, () => save({ ...group, name: 'Southside Food Bank Inc' }, G));
ok('a new name goes back to staff', G2 === G && (await one('select status from public.hours_groups where id = $1', [G])).status === 'pending');
ok('pausing needs a reason', /say why/.test(await fails(() => as(ADMIN, () => call(`public.hours_staff_decide($1, 'paused')`, [G])))));
await as(ADMIN, () => call(`public.hours_staff_decide($1, 'paused', 'Could not reach the contact')`, [G]));
ok('a paused door is closed', (await door('public.hours_door($1)', [DOOR])).error === 'paused');
ok('the check shows the pause', (await check(r.code)).group_paused === true);
await as(ADMIN, () => call(`public.hours_staff_decide($1, 'active')`, [G]));
ok('checked groups that asked are listed', (await door('public.hours_places($1)', ['AZ'])).length === 1 && (await door('public.hours_places($1)', ['CA'])).length === 0);

// --- Codes that change, and coordinators ---
const fresh = await as(ANA, () => call('public.hours_new_card($1)', [mv]));
ok('a new card stops the old one', (await door('public.hours_card($1)', [M])).error === 'no_card' && (await door('public.hours_card($1)', [fresh.card])).ok);
const newDoor = await as(ANA, () => call('public.hours_new_door_code($1)', [G]));
ok('a new door code stops the old one', (await door('public.hours_door($1)', [DOOR])).error === 'no_door' && (await door('public.hours_door($1)', [newDoor])).ok);
await as(ANA, () => call('public.hours_remove_coordinator($1, $2)', [G, BEN]));
ok('a removed coordinator is out', /coordinators/.test(await fails(() => as(BEN, () => call('public.hours_group_board($1)', [G])))));
ok('the last coordinator stays', /at least one/.test(await fails(() => as(ANA, () => call('public.hours_remove_coordinator($1, $2)', [G, ANA])))));
ok('staff see totals, not door codes', await as(ADMIN, async () => { const s = await call('public.hours_staff_groups()'); return s.length === 1 && Number(s[0].minutes) > 0 && !('door_code' in s[0]); }));
ok('members cannot see the staff list', /staff only/.test(await fails(() => as(ANA, () => call('public.hours_staff_groups()')))));

// --- Forget me ---
ok('erasing asks first', (await door('public.hours_forget_me($1, false)', [fresh.card])).error === 'not_sure');
await door('public.hours_forget_me($1, true)', [fresh.card]);
ok('erasing removes the name, hours and records', (await check(r.code)).error === 'no_record' && (await q('select 1 from public.hours_entries where volunteer_id = $1', [mv])).length === 0);

// --- Guessing ---
await db.exec('delete from public.hours_misses');
for (let i = 0; i < 40; i++) await door('public.hours_card($1)', [`BAD${i}`]);
ok('40 wrong codes blocks an hour of guessing', (await door('public.hours_card($1)', [own.card])).error === 'too_many' && (await check(r.code)).error === 'too_many');
await db.exec(`update public.hours_misses set at = now() - interval '2 hours'`);
ok('the block ends', (await door('public.hours_card($1)', [own.card])).ok);

done('hours');
