// Checks the private outreach records: only their owner reads them, the later
// change wins, deleting empties the row, and a computer's key opens only this.
//   npm run test:outreach
import { bootDb } from './_harness.mjs';

const { db, ok, as, asAnon, fails, q, one, addUsers, done } = await bootDb([]);
const id = (n) => `00000000-0000-4000-8000-0000000061${String(n).padStart(2, '0')}`;
const [BOSS, BOSS2, MOD, MEMBER] = [1, 2, 3, 4].map(id);
await addUsers([{ id: BOSS, name: 'Bo Ss' }, { id: BOSS2, name: 'Sec Ond' }, { id: MOD, name: 'Mo Derator' }, { id: MEMBER, name: 'Mem Ber' }]);
await db.exec(`update public.profiles set role = 'admin' where id in ('${BOSS}','${BOSS2}'); update public.profiles set role = 'moderator' where id = '${MOD}';`);

const sync = (who, since = 0, ch = []) => as(who, async () => (await one('select outreach_sync($1,$2::jsonb) r', [since, JSON.stringify(ch)])).r);
const dev = (tok, since = 0, ch = []) => asAnon(async () => (await one('select outreach_device_sync($1,$2,$3::jsonb) r', [tok, since, JSON.stringify(ch)])).r);
const T = Date.now() - 1e6;
const person = (name, t, x = {}) => ({ col: 'people', id: 'p1', data: { name }, t, ...x });

ok('members cannot use it', /admins only/.test(await fails(() => sync(MEMBER))));
ok('moderators cannot either', /admins only/.test(await fails(() => sync(MOD))));
ok('visitors cannot call it', !!(await fails(() => asAnon(() => q('select outreach_sync(0)')))));
ok('nobody can call the inner function', !!(await fails(() => as(BOSS, () => q(`select woi_outreach_sync('${BOSS2}', 0, '[]')`)))));

const r1 = await sync(BOSS, 0, [person('Ada', T)]);
ok('an admin saves a person', r1.rows.length === 1 && r1.rows[0].data.name === 'Ada', JSON.stringify(r1));
ok('the table shows it to its owner only', (await as(BOSS, () => q('select * from outreach_docs'))).length === 1 && (await as(BOSS2, () => q('select * from outreach_docs'))).length === 0);
ok('another admin gets nothing', (await sync(BOSS2)).rows.length === 0);
ok('the table cannot be written directly', !!(await fails(() => as(BOSS, () => q(`insert into outreach_docs (owner_id,col,id,changed_ms,rev) values ('${BOSS}','people','x',1,1)`)))));
ok('an older change loses', (await sync(BOSS, 0, [person('Old', T - 5)])).rows[0].data.name === 'Ada');
ok('a later change wins', (await sync(BOSS, r1.rev, [person('Ada L', T + 5)])).rows[0].data.name === 'Ada L');
await sync(BOSS, 0, [person('Future', Date.now() + 9e9)]);
ok('a clock that runs ahead does not win forever', (await one(`select changed_ms from outreach_docs where id = 'p1'`)).changed_ms <= Date.now() + 5000);
ok('programs are kept', (await sync(BOSS2, 0, [{ col: 'programs', id: 'g1', data: { name: 'Homes', steps: [] }, t: T }])).rows.length === 1);
ok('unknown kinds are refused', !!(await fails(() => sync(BOSS, 0, [{ col: 'secrets', id: 'a', data: {}, t: T }]))));
ok('too many at once are refused', /500/.test(await fails(() => sync(BOSS, 0, Array.from({ length: 501 }, (_, i) => ({ col: 'people', id: 'x' + i, data: {}, t: T }))))));

const tok = await as(BOSS, async () => (await one(`select outreach_add_device('Laptop') t`)).t);
ok('members cannot make a key', /admins only/.test(await fails(() => as(MEMBER, () => q(`select outreach_add_device('x')`)))));
ok('the key itself is not kept', tok.length === 64 && (await one('select token_hash h from outreach_devices')).h !== tok);
ok('and its hash cannot be read', !!(await fails(() => as(BOSS, () => q('select token_hash from outreach_devices')))));
ok('the owner sees the computer', (await as(BOSS, () => q('select id, name from outreach_devices'))).length === 1);
ok('a wrong key opens nothing', /not connected/.test(await fails(() => dev('nope'))) && /not connected/.test(await fails(() => dev(null))));
const now = Date.now();
const d1 = await dev(tok, 0, [{ col: 'messages', id: 'm1', data: { body: 'Hi' }, t: now }]);
ok('the computer reads and writes its owner\'s rows', d1.rows.length === 2);
ok('the console sees what the computer saved', (await sync(BOSS)).rows.some((r) => r.id === 'm1'));
const del = await sync(BOSS, d1.rev, [{ col: 'messages', id: 'm1', deleted: true, data: { body: 'Hi' }, t: Date.now() }]);
ok('deleting empties the row and tells the other device', del.rows[0].deleted && !del.rows[0].data.body && (await dev(tok, d1.rev)).rows[0].deleted);
ok('asking again from there brings nothing', (await dev(tok, del.rev)).rows.length === 0);

await db.exec(`update public.profiles set role = 'user' where id = '${BOSS}'`);
ok('a former admin\'s key stops working', /not connected/.test(await fails(() => dev(tok))));
await db.exec(`update public.profiles set role = 'admin' where id = '${BOSS}'`);
const devId = (await one('select id from outreach_devices')).id;
await as(BOSS2, () => q('select outreach_remove_device($1)', [devId]));
ok('another admin cannot remove it', (await dev(tok)).rows.length === 2);
await as(BOSS, () => q('select outreach_remove_device($1)', [devId]));
ok('a removed key stops working', /not connected/.test(await fails(() => dev(tok))));
done('outreach');
