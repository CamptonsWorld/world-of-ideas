// Prints the SQL insert for the shared skills list in src/data/skills.js.
// Paste it into a NEW migration when the list changes (see that file's header).
//   node scripts/build-skills-sql.mjs
import { SKILLS } from '../src/data/skills.js';

const lit = (v) => `'${String(v).replace(/'/g, "''")}'`;
const arr = (a) => (a.length ? `array[${a.map(lit).join(', ')}]` : `'{}'::text[]`);

export const skillsInsertSql = () => {
    const rows = SKILLS.map((k, i) => `  (${lit(k.slug)}, ${lit(k.name)}, ${lit(k.family)}, ${arr(k.aliases)}, ${(i + 1) * 10})`);
    return `insert into public.skills (slug, name, family, aliases, sort) values\n${rows.join(',\n')}\non conflict (slug) do update set name = excluded.name, family = excluded.family,\n  aliases = excluded.aliases, sort = excluded.sort, is_active = true;`;
};

if (import.meta.url === `file://${process.argv[1]}`) console.log(skillsInsertSql());
