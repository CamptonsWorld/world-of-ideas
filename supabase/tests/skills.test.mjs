// Checks the shared skills list: the SQL and JS lists match, typed skills map to
// one name, saves are rewritten everywhere, and the demand counts.
//   npm run test:skills
import fs from 'node:fs';
import { bootDb, supabaseDir } from './_harness.mjs';
import { SKILLS, SKILL_FAMILIES, skillSlug, skillName, canonicalSkills, searchSkills, skillKey } from '../../src/data/skills.js';
import { skillsInsertSql } from '../../scripts/build-skills-sql.mjs';

const { db, ok, as, asAnon, fails, q, one, addUsers, done } = await bootDb(['seed.sql', 'seed_plans.sql', 'seed_roles.sql']);
console.log('migrations and seeds applied');

// --- the list --------------------------------------------------------------------------
const migration = fs.readFileSync(`${supabaseDir}/migrations/20261231905000_skills_vocabulary.sql`, 'utf8');
ok('migration holds exactly the JS list', migration.includes(skillsInsertSql()));
ok('slugs are unique', new Set(SKILLS.map((k) => k.slug)).size === SKILLS.length);
ok('names are unique', new Set(SKILLS.map((k) => k.name.toLowerCase())).size === SKILLS.length);
ok('every family is known', SKILLS.every((k) => SKILL_FAMILIES.some((f) => f.id === k.family)));
ok('every family has skills', SKILL_FAMILIES.every((f) => SKILLS.some((k) => k.family === f.id)));
ok('aliases are lowercase and never clash', (() => {
  const seen = new Map();
  for (const k of SKILLS) for (const a of [k.slug.replace(/-/g, ' '), skillKey(k.name), ...k.aliases]) {
    if (a !== a.toLowerCase() || a.length < 2) return false;
    if (seen.has(a) && seen.get(a) !== k.slug) return false;
    seen.set(a, k.slug);
  }
  return true;
})());
ok('at least 100 skills', SKILLS.length >= 100, `(${SKILLS.length})`);
ok('database has the same count', (await one('select count(*)::int n from skills')).n === SKILLS.length);

// --- mapping, JS and SQL agree ------------------------------------------------------------
const samples = ['web dev', 'React', '  Web   Development ', 'grant-writing', 'Grant Writing', 'UI/UX', 'figma', 'Solar Panels',
  'CPR', 'bookkeeper', 'Underwater basket weaving', 'R&D', 'community organizing', 'GIS', 'tree planting', 'x', ''];
let agree = true;
for (const t of samples) {
  const sql = (await one('select woi_skill_slug($1) s', [t])).s;
  if (sql !== skillSlug(t)) { agree = false; console.log('  differs:', JSON.stringify(t), sql, skillSlug(t)); }
}
ok('JS and SQL map typed text the same way', agree);
ok('aliases map to the skill', skillSlug('React') === 'web-development' && skillSlug('figma') === 'ux-design');
ok('unknown text has no slug', skillSlug('Underwater basket weaving') === null);
ok('names come back by slug', skillName('grant-writing') === 'Grant writing');
const list = ['web dev', 'React', 'Grant writing', 'basket weaving', 'b', 'GRANTS'];
const sqlList = (await one('select woi_canonical_skills($1) s', [list])).s;
ok('canonical list: names, unknown kept, duplicates gone', JSON.stringify(sqlList) === JSON.stringify(['Web development', 'Grant writing', 'basket weaving']), JSON.stringify(sqlList));
ok('JS canonical list matches SQL', JSON.stringify(canonicalSkills(list)) === JSON.stringify(sqlList));
ok('max caps the list', (await one('select cardinality(woi_canonical_skills($1, 2)) n', [list])).n === 2);
ok('search suggests by name and alias', searchSkills('grant')[0]?.slug === 'grant-writing' && searchSkills('figma')[0]?.slug === 'ux-design');

// --- saves are rewritten ------------------------------------------------------------------
const A = '00000000-0000-4000-8000-00000000a001';
await addUsers([{ id: A, name: 'Ari' }]);
await as(A, () => db.query(`update profiles set skills = $1, expertise = $2 where id = $3`, [['frontend', 'Composting', 'knitting'], ['web dev', 'Python'], A]));
const prof = await one('select skills, expertise from profiles where id = $1', [A]);
ok('profile skills saved as names', JSON.stringify(prof.skills) === JSON.stringify(['Web development', 'Composting', 'knitting']), JSON.stringify(prof.skills));
ok('profile expertise saved as names', JSON.stringify(prof.expertise) === JSON.stringify(['Web development', 'Backend development']), JSON.stringify(prof.expertise));
ok('seed roles were rewritten too', (await one(`select count(*)::int n from roles r, unnest(r.skills) s where s in (select name from skills)`)).n > 0);
ok('no role keeps a lowercase alias of a listed skill', (await one(
  `select count(*)::int n from roles r, unnest(r.skills) s where woi_skill_slug(s) is not null and s not in (select name from skills)`)).n === 0);

// --- demand ----------------------------------------------------------------------------
const demand = await asAnon(() => q('select * from skill_demand(null, 200)'));
ok('anyone can read demand', demand.length === SKILLS.length);
ok('demand counts open work', demand.some((d) => d.open_roles + d.open_tasks > 0));
ok('demand counts real members only', demand.find((d) => d.slug === 'composting').members === 1);
ok('demand by family', (await q(`select * from skill_demand('code', 200)`)).every((d) => d.family === 'code'));

// --- the list is read-only for members -----------------------------------------------------
ok('members cannot add skills', !!(await fails(() => as(A, () => db.query(`insert into skills (slug, name, family) values ('spam', 'Spam', 'code')`)))));
ok('members cannot rename skills', await as(A, async () => {
  try { await db.query(`update skills set name = 'Hacked' where slug = 'writing'`); } catch { /* refused */ }
  return (await one(`select name from skills where slug = 'writing'`)).name === 'Writing';
}));

done('skills');
