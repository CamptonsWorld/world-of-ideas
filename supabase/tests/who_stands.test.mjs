// Who stands for this: staff only, no party anywhere, every claim sourced, two
// sets of eyes, fixes logged, the election pause, and the import.
//   npm run test:who-stands
import { bootDb } from './_harness.mjs';

const { ok, as, asAnon, fails, q, one, addUsers, done } = await bootDb(['seed.sql']);
const [ADMIN, MOD, ANA] = ['a1', 'a2', 'a3'].map((x) => `00000000-0000-4000-8000-0000000fb0${x}`);
await addUsers([{ id: ADMIN, name: 'Admin' }, { id: MOD, name: 'Mod' }, { id: ANA, name: 'Ana' }]);
await q(`update profiles set role = 'admin' where id = $1`, [ADMIN]);
await q(`update profiles set role = 'moderator' where id = $1`, [MOD]);

const rpc = (sql, args = []) => one(`select ${sql} r`, args).then((x) => x.r);
const board = (uid) => as(uid, () => rpc('stand_board()'));
const src = 'https://example.gov/vote/1';
const file = {
  officials: [
    { id: 'ex-a', name: 'Imani Thistlewood', office: 'State representative', body: 'state_house', jurisdiction: 'Example State', district: '12', since: '2023-01-09', source_url: 'https://example.gov/a' },
    { id: 'ex-b', name: 'Dov Castellmoor', office: 'State senator', body: 'state_senate', jurisdiction: 'Example State', district: '12', since: '2021-01-09', source_url: 'https://example.gov/b' },
    { id: 'ex-old', name: 'Left Office', office: 'State senator', body: 'state_senate', jurisdiction: 'Example State', district: '13', since: '2019-01-09', until: '2021-01-01', source_url: 'https://example.gov/c' },
  ],
  items: [{ id: 'ex-1', tag: 'EX 1', title: 'Right to repair', summary: 'Makers must sell parts and manuals.', basis: 'Final votes on EX 1.', bodies: ['state_house', 'state_senate'], source_url: 'https://example.gov/ex1' }],
  records: [
    { item_id: 'ex-1', official_id: 'ex-a', kind: 'vote', side: 'against', happened_on: '2026-04-16', what: 'Voted no on final passage.', source_title: 'House vote', source_url: src },
    { item_id: 'ex-1', official_id: 'ex-b', kind: 'vote', side: 'for', happened_on: '2026-04-28', what: 'Voted yes on final passage.', source_title: 'Senate vote', source_url: 'https://example.gov/vote/2' },
  ],
};

ok('the switch starts at staff only', (await one(`select state from feature_flags where key = 'who_stands'`)).state === 'staff');
const cols = (await q(`select column_name c from information_schema.columns where table_schema = 'public' and table_name like 'stand_%'`)).map((r) => r.c);
ok('no column holds a party, a score or a candidacy', cols.length > 20 && !cols.some((c) => /party|score|rank|candidate|running/.test(c)));

const made = await rpc('stand_import($1::jsonb)', [JSON.stringify(file)]);
ok('the import loads the file', made.officials === 3 && made.items === 1 && made.new_records === 2, JSON.stringify(made));
ok('loading it again adds nothing twice', (await rpc('stand_import($1::jsonb)', [JSON.stringify(file)])).new_records === 0);
ok('staff cannot run the import from the site', !!(await fails(() => as(ADMIN, () => rpc('stand_import($1::jsonb)', ['{}'])))));

ok('members cannot open the board', /hasn't opened/.test(await fails(() => board(ANA))));
ok('visitors cannot either', /hasn't opened/.test(await fails(() => asAnon(() => rpc('stand_board()')))));
ok('nobody reads the tables directly', !!(await fails(() => as(ADMIN, () => q('select * from stand_records')))));
ok('members cannot see the queue', /Only staff/.test(await fails(() => as(ANA, () => rpc('stand_staff_queue()')))));

let b = await board(MOD);
ok('nothing shows before a check', b.items.length === 0 && b.records.length === 0);
ok('people who left office are not listed', b.officials.length === 2 && b.officials[0].id === 'ex-a');
ok('an item cannot open with no checked record', /Check at least one/.test(await fails(() => as(MOD, () => rpc(`stand_item_status('ex-1', 'open')`)))));

const queue = await as(MOD, () => rpc('stand_staff_queue()'));
ok('the queue groups records by source', queue.waiting === 2 && queue.groups.length === 2 && queue.groups[0].records.length === 1);
const ids = queue.groups.flatMap((g) => g.records.map((r) => r.id));
ok('members cannot check records', /Only staff/.test(await fails(() => as(ANA, () => rpc('stand_records_check($1::uuid[], true)', [ids])))));
ok('one staff check covers imported records', (await as(MOD, () => rpc('stand_records_check($1::uuid[], true)', [ids]))) === 2);
await as(MOD, () => rpc(`stand_item_status('ex-1', 'open')`));
b = await board(ADMIN);
ok('checked records show, with their source', b.items.length === 1 && b.records.length === 2 && b.records.every((r) => /^https:/.test(r.source_url)));
ok('the board never says who checked', !JSON.stringify(b).includes(MOD));

const mine = await as(MOD, () => rpc('stand_record_add($1::jsonb)', [JSON.stringify({ item_id: 'ex-1', official_id: 'ex-a', kind: 'said', side: 'for', happened_on: '2026-05-01', what: 'Said it should pass next year.', source_title: 'Newsletter', source_url: 'https://example.gov/n' })]));
ok('you cannot check your own record', /Someone else/.test(await fails(() => as(MOD, () => rpc('stand_records_check($1::uuid[], true)', [[mine]])))));
ok('someone else can', (await as(ADMIN, () => rpc('stand_records_check($1::uuid[], true)', [[mine]]))) === 1);
const add = (x) => fails(() => as(MOD, () => rpc('stand_record_add($1::jsonb)', [JSON.stringify({ item_id: 'ex-1', official_id: 'ex-a', kind: 'said', side: 'for', happened_on: '2026-05-02', what: 'Said something.', source_title: 'Page', source_url: 'https://example.gov/x', ...x })])));
ok('a claim with no source is refused', !!(await add({ source_url: '' })));
ok('a future date is refused', /future/.test(await add({ happened_on: '2999-01-01' })));
ok('only a vote can be an absence', !!(await add({ side: 'absent' })));

ok('pulling needs a reason', /Say what was wrong/.test(await fails(() => as(MOD, () => rpc('stand_record_pull($1, $2)', [mine, ''])))));
await as(MOD, () => rpc('stand_record_pull($1, $2)', [mine, 'The quote was about a different bill.']));
b = await board(ADMIN);
ok('a pulled record is gone and the fix is listed', b.records.length === 2 && b.fixes.length === 1 && /different bill/.test(b.fixes[0].note));
await rpc('stand_import($1::jsonb)', [JSON.stringify({ records: file.records })]);
ok('the import never undoes a check', (await one(`select count(*)::int n from stand_records where status = 'checked'`)).n === 2);

ok('no pause without an election', b.pause === null);
await q(`insert into stand_pauses values (current_date + 60, 'Example primary')`);
ok('comparing pauses 60 days before', (await board(ADMIN)).pause?.label === 'Example primary');
await q(`update stand_pauses set election_on = current_date - 1`);
ok('still paused the day after', (await board(ADMIN)).pause !== null);
await q(`update stand_pauses set election_on = current_date - 2`);
ok('and over after that', (await board(ADMIN)).pause === null);
await as(ADMIN, () => rpc(`stand_reply_add('ex-b', 'ex-1', 'Our reply, word for word.')`));
ok('an office reply is printed as sent', (await board(ADMIN)).replies[0].body === 'Our reply, word for word.');
const today = (await one('select current_date::text d')).d;
await rpc('stand_import($1::jsonb)', [JSON.stringify({ officials: file.officials.filter((o) => o.id !== 'ex-b'), officials_as_of: today })]);
ok('a new full list closes the seat of anyone not on it', !(await board(ADMIN)).officials.some((o) => o.id === 'ex-b'));
ok('and keeps their records', (await one(`select count(*)::int n from stand_records where official_id = 'ex-b'`)).n > 0);
done('who stands');
