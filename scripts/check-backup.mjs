// Checks a database dump holds every table the migrations create.
// Reads `pg_restore --list <dump>` output on stdin.
//   pg_restore --list woi.dump | node scripts/check-backup.mjs
// Exit 1 when a table is missing or the dump has no data at all.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const migrations = path.join(root, 'supabase', 'migrations');

export const expectedTables = () => {
    const names = new Set();
    const dropped = new Set();
    for (const f of fs.readdirSync(migrations).filter((x) => x.endsWith('.sql')).sort()) {
        const sql = fs.readFileSync(path.join(migrations, f), 'utf8');
        for (const m of sql.matchAll(/create table (?:if not exists )?public\.([a-z0-9_]+)/gi)) { names.add(m[1].toLowerCase()); dropped.delete(m[1].toLowerCase()); }
        for (const m of sql.matchAll(/drop table (?:if exists )?public\.([a-z0-9_]+)/gi)) dropped.add(m[1].toLowerCase());
    }
    for (const d of dropped) names.delete(d);
    return [...names].sort();
};

// Lines look like: "1234; 0 16500 TABLE DATA public ideas postgres"
export const tablesInList = (listing) => {
    const withData = new Set();
    const defined = new Set();
    for (const line of listing.split('\n')) {
        const data = line.match(/\bTABLE DATA (\S+) (\S+)/);
        if (data && data[1] === 'public') withData.add(data[2]);
        const def = line.match(/\bTABLE (\S+) (\S+)/);
        if (def && !/TABLE DATA/.test(line) && def[1] === 'public') defined.add(def[2]);
    }
    return { withData, defined };
};

if (import.meta.url === `file://${process.argv[1]}`) {
    const listing = fs.readFileSync(0, 'utf8');
    const { withData, defined } = tablesInList(listing);
    const expected = expectedTables();
    const missing = expected.filter((t) => !defined.has(t));
    const hasAuth = /\bTABLE DATA auth users\b/.test(listing);
    console.log(`expected ${expected.length} public tables; dump defines ${defined.size}, with data sections for ${withData.size}; auth.users ${hasAuth ? 'included' : 'MISSING'}`);
    if (missing.length) console.log(`missing: ${missing.join(', ')}`);
    process.exit(missing.length || !hasAuth || withData.size === 0 ? 1 : 0);
}
