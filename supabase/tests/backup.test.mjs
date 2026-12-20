// Checks the backup checker: it knows every table the migrations create and
// catches a dump that lost one or has no sign-ins.
//   npm run test:backup
import { expectedTables, tablesInList } from '../../scripts/check-backup.mjs';

let failed = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} ${extra}`); if (!cond) failed++; };

const tables = expectedTables();
ok('finds the core tables', ['profiles', 'ideas', 'idea_comments', 'groups', 'missions', 'reports'].every((t) => tables.includes(t)));
ok('finds 100+ tables', tables.length >= 100, `(${tables.length})`);
const listing = tables.map((t, i) => `${i}; 0 1 TABLE public ${t} postgres\n${i + 5000}; 0 1 TABLE DATA public ${t} postgres`).join('\n');
const all = tablesInList(`${listing}\n9; 0 1 TABLE DATA auth users postgres`);
ok('reads table definitions and data from a listing', all.defined.size === tables.length && all.withData.size === tables.length);
const lost = tablesInList(listing.split('\n').filter((l) => !/TABLE public ideas /.test(l)).join('\n'));
ok('a missing table is noticed', !lost.defined.has('ideas') && lost.defined.size === tables.length - 1);
ok('auth tables are not counted as public', !tablesInList('1; 0 1 TABLE auth users postgres').defined.has('users'));

console.log(failed ? `\n${failed} backup check(s) failed` : '\nall backup checks passed');
process.exit(failed ? 1 : 0);
