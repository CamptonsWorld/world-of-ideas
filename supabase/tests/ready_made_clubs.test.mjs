// Checks ready-made club pages: a new leader's first in-person event waits for
// a person instead of being refused, the hosting rules still hold, nothing
// leaks while it waits, and every starter page passes the club rules.
//   npm run test:ready-made
import { bootDb } from './_harness.mjs';
import { STARTERS, starterPage } from '../../src/redesign/club/starters.js';

const { db, ok, as, asAnon, fails, q, one, addUsers, done } = await bootDb([]);
const id = (n) => `00000000-0000-4000-8000-0000000061${String(n).padStart(2, '0')}`;
const [NEW, TRUSTED, TEEN, OTHER, MOD, ...MAKERS] = Array.from({ length: 5 + STARTERS.length }, (_, i) => id(i + 1));
await addUsers([{ id: NEW, name: 'Nia New' }, { id: TRUSTED, name: 'Tru Sted' }, { id: TEEN, name: 'Tee Nager', age: '13-17' }, { id: OTHER, name: 'Oth Er' }, { id: MOD, name: 'Mo Derator' },
  ...MAKERS.map((m, i) => ({ id: m, name: `Maker ${i}` }))]);
await db.exec(`
  update public.profiles set role = 'moderator' where id = '${MOD}';
  insert into public.impact_events (user_id, kind, points, base_points, source_type, source_id, note) values ('${TRUSTED}', 'task_done', 60, 60, 'test', gen_random_uuid(), 'test');
`);
const club = async (who, name) => {
  const g = await as(who, () => one(`insert into groups (name, description, kind, place, leader_id, badge, color, category) values ($1, 'About us', 'local', 'Phoenix, Arizona', $2, 'x', '#15803d', 'Community') returning id`, [name, who]));
  await as(who, () => q(`insert into group_members (group_id, user_id, role) values ($1, $2, 'leader') on conflict do nothing`, [g.id, who]));
  return g.id;
};
const day = (n, h = 0) => new Date(Date.now() + n * 864e5 + h * 36e5).toISOString();
const host = (who, group, o = {}) => as(who, async () => (await one('select host_event($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16) r', [
  null, group, o.title ?? 'Saturday park cleanup', o.text ?? 'Two hours. Bring one friend.', 'cleanup', o.from ?? day(10), o.to ?? day(10, 2), o.online ?? false,
  o.city ?? 'Phoenix, Arizona', o.place ?? 'Encanto Park, north lot', 10, 'Water', 'Gloves on', o.address ?? 'By the flagpole', o.link ?? null, 'Green hat'])).r);
const checks = (who, scope = 'mine') => as(who, () => q('select * from list_event_checks($1)', [scope]));
const review = (who, c, yes, note = null) => as(who, async () => (await one('select review_event_check($1,$2,$3) r', [c, yes, note])).r);

// --- a new leader's first in-person event waits for a person ---
const A = await club(NEW, 'Encanto Morning Runners');
const sent = await host(NEW, A);
ok('a new leader\'s in-person event waits for a check', !!sent.check_id && !sent.event_id, JSON.stringify(sent));
ok('it is not an event yet', !(await q('select 1 from volunteer_events where group_id = $1', [A])).length);
ok('so the event list and the calendar don\'t show it', !(await asAnon(() => q(`select * from list_events('all', null, null, null, '${A}')`))).length
  && !(await asAnon(() => q(`select * from calendar_feed(now(), now() + interval '60 days', null, '${A}')`))).length);
ok('the sender sees it waiting', (await checks(NEW)).some((c) => c.id === sent.check_id && c.status === 'waiting'));
ok('other members see nothing', !(await checks(OTHER)).length && !(await checks(OTHER, 'staff')).length && !(await as(OTHER, () => q('select * from event_checks'))).length);
ok('visitors can\'t read or call any of it', !!(await fails(() => asAnon(() => q('select * from event_checks')))) && !!(await fails(() => asAnon(() => q('select * from list_event_checks()')))));
ok('nobody can write the table directly', !!(await fails(() => as(NEW, () => q(`update event_checks set status = 'approved' where id = $1`, [sent.check_id])))));
ok('staff get an alert and see the address to check it', (await q(`select 1 from notifications where user_id = $1 and type = 'event_check'`, [MOD])).length === 1
  && (await checks(MOD, 'staff'))[0]?.address === 'By the flagpole');
ok('only staff can say yes', /moderators/.test(await fails(() => review(NEW, sent.check_id, true))));
const yes = await review(MOD, sent.check_id, true);
const ev = await one('select * from volunteer_events where id = $1', [yes.event_id]);
ok('a yes opens it, hosted by the person who sent it', ev.organizer_id === NEW && ev.status === 'scheduled' && ev.group_id === A);
ok('people can sign up now', (await as(OTHER, () => one('select (sign_up_event($1)).status s', [ev.id]))).s === 'going');
ok('the address stays with people who have a spot', (await as(OTHER, () => one('select (get_event_private($1)).address a', [ev.id]))).a === 'By the flagpole'
  && !(await as(TRUSTED, () => one('select (get_event_private($1)).address a', [ev.id]))).a);
ok('the host is told, with a link to share', (await one(`select link from notifications where user_id = $1 and type = 'event_approved'`, [NEW])).link === `/?event=${ev.id}`);
ok('a yes gives no trust or points', (await one('select woi_trust_score($1) t', [NEW])).t < 50 && !(await q('select 1 from impact_events where user_id = $1', [NEW])).length);
ok('it can\'t be answered twice', /already approved/.test(await fails(() => review(MOD, sent.check_id, false, 'x'))));

// --- a no says why ---
const second = await host(NEW, A, { title: 'Night cleanup by the tracks' });
ok('a no needs a reason', /say why/.test(await fails(() => review(MOD, second.check_id, false, ' '))));
await review(MOD, second.check_id, false, 'Please pick a daytime spot away from the tracks.');
ok('the sender sees the reason', (await checks(NEW)).find((c) => c.id === second.check_id)?.note.includes('daytime'));
ok('and can clear it', !(await fails(() => as(NEW, () => q('select withdraw_event_check($1)', [second.check_id])))) && !(await checks(NEW)).length);
ok('nobody else can', !!(await fails(async () => { const c = await host(NEW, A, { title: 'Third try' }); await as(OTHER, () => q('select withdraw_event_check($1)', [c.check_id])); })));

// --- who skips it, and the rules that still hold ---
const B = await club(TRUSTED, 'Roosevelt Row Cleanup Crew');
ok('someone with Helper Trust posts right away', !!(await host(TRUSTED, B)).event_id);
ok('and so does anyone hosting online', !!(await host(NEW, A, { online: true, link: 'https://meet.example.org/a' })).event_id);
ok('only the club\'s leaders can host for it', /leaders of a club/.test(await fails(() => host(OTHER, A))));
ok('a teenager can\'t host in person', /adults/.test(await fails(async () => host(TEEN, await club(TEEN, 'Teen Garden Helpers')))));
ok('it needs a public place, a city and a day ahead', /public meeting place/.test(await fails(() => host(NEW, A, { place: ' ' }))) && /city/.test(await fails(() => host(NEW, A, { city: '' })))
  && /future/.test(await fails(() => host(NEW, A, { from: day(-1), to: day(-1, 2) }))));
await host(NEW, A, { title: 'Fourth one' }); await host(NEW, A, { title: 'Fifth one' });
ok('three can wait at a time', /3 events waiting/.test(await fails(() => host(NEW, A, { title: 'One too many' }))));
const w = (await checks(NEW))[0];
await db.exec(`update event_checks set scan_flags = '{asks_for_money}' where id = '${w.id}'`);
ok('scan flags are for staff only', (await checks(MOD, 'staff')).find((c) => c.id === w.id).scan_flags.length === 1 && !(await checks(NEW))[0].scan_flags.length);
await db.exec(`delete from group_members where group_id = '${A}' and user_id = '${NEW}'; update groups set leader_id = '${OTHER}' where id = '${A}'`);
ok('a yes is refused if they no longer lead the club', /can't host this/.test(await fails(() => review(MOD, w.id, true))));

// --- every ready-made page passes the club rules and the event rules ---
for (const [i, s] of STARTERS.entries()) {
  const p = starterPage(s.id, { name: `Sunnyslope ${s.label} ${i}`, place: 'Phoenix, Arizona' });
  const who = MAKERS[i];
  const g = await fails(() => as(who, async () => {
    const c = await one(`insert into groups (name, description, kind, place, leader_id, badge, color, category) values ($1,$2,'local',$3,$4,$5,$6,$7) returning id`,
      [p.name, p.description, p.place, who, p.badge, p.color, p.category]);
    await q(`insert into group_members (group_id, user_id, role) values ($1, $2, 'leader') on conflict do nothing`, [c.id, who]);
    for (const [n, [title, body]] of p.rules.entries()) await q('insert into group_rules (group_id, title, body, position) values ($1,$2,$3,$4)', [c.id, title, body, n + 1]);
    const r = (await one('select host_event(null,$1,$2,$3,$4,$5,$6,false,$7,$8,$9,$10,$11) r', [c.id, p.event.title, p.event.description, p.event.kind, day(9), day(9, p.event.hours), p.place, 'Encanto Park', p.event.spots, p.event.bring, p.event.safety])).r;
    if (!r.check_id) throw new Error('no check');
    const flags = (await one('select scan_flags f from event_checks where id = $1', [r.check_id])).f;
    if (flags.length) throw new Error(`the starter text itself is flagged: ${flags}`);
  }));
  ok(`the ${s.id} page and first event save as written`, g === false, g || '');
}
ok('the switch is on', (await one(`select state from feature_flags where key = 'ready_made_clubs'`)).state === 'on');
done('ready-made club');
