// Checks the business suite in Founder home: only admins can see or change
// organizations, contacts, deals, outreach and templates; the sponsor fit
// gate; stage changes logged; do-not-contact; "last contacted"; business
// documents in the Library; and the overview and counts.
// In-process Postgres (PGlite).
//   npm run test:business
import { PGlite } from '@electric-sql/pglite';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

process.on('unhandledRejection', (e) => { console.log('ERROR:', e.message, e.where || '', e.detail || ''); process.exit(2); });
const dir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const db = new PGlite();
let failed = 0;
const ok = (name, cond, extra = '') => { console.log(`${cond ? 'PASS' : 'FAIL'}  ${name} ${cond ? '' : extra}`); if (!cond) failed++; };
const as = async (uid, fn) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false); select set_config('request.jwt.claim.role', 'authenticated', false);`);
  try { return await fn(); } finally { await db.exec(`reset role; select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claim.role', '', false);`); }
};
const asAnon = async (fn) => { await db.exec(`set role anon;`); try { return await fn(); } finally { await db.exec(`reset role;`); } };
const fails = async (fn) => { try { await fn(); return false; } catch (e) { return e.message; } };
const q = async (sql, params) => (await db.query(sql, params)).rows;
const one = async (sql, params) => (await q(sql, params))[0];

await db.exec(`
  create role anon nologin; create role authenticated nologin; create role service_role nologin;
  create schema auth;
  create table auth.users (
    instance_id uuid, id uuid primary key, aud text, role text, email text, encrypted_password text,
    email_confirmed_at timestamptz, raw_app_meta_data jsonb, raw_user_meta_data jsonb,
    created_at timestamptz, updated_at timestamptz,
    confirmation_token text, recovery_token text, email_change_token_new text, email_change text);
  create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create function auth.role() returns text language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claim.role', true), ''), 'anon') $$;
  grant usage on schema auth to anon, authenticated, service_role;
  alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
  alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
  alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
`);
const migrations = fs.readdirSync(`${dir}/migrations`).filter((f) => f.endsWith('.sql')).sort();
for (const f of migrations) {
  try { await db.exec(fs.readFileSync(`${dir}/migrations/${f}`, 'utf8')); }
  catch (e) { console.log(`ERROR in ${f}:`, e.message, e.where || '', e.detail || ''); process.exit(2); }
}
await db.exec(fs.readFileSync(`${dir}/seed.sql`, 'utf8'));
await db.exec(`update rate_limits set max_count = 100000`);
console.log(`applied ${migrations.length} migrations and the seed`);

// --- people -----------------------------------------------------------------
const U = (n) => `00000000-0000-4000-8000-0000000004${String(n).padStart(2, '0')}`;
const ADMIN = U(1), MOD = U(2), MEMBER = U(3);
const names = { [ADMIN]: 'Maple Lead', [MOD]: 'Mo Derator', [MEMBER]: 'Plain Member' };
for (const id of Object.keys(names)) {
  await db.query(`insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values ($1, $2, now(), $3)`,
    [id, `${id.slice(-3)}@test.dev`, JSON.stringify({ display_name: names[id] })]);
}
await db.exec(`
  update profiles set role = 'admin' where id = '${ADMIN}';
  update profiles set role = 'moderator' where id = '${MOD}';
`);
const today = (await one(`select (now() at time zone 'America/Phoenix')::date::text d`)).d;
const addDays = (n) => { const d = new Date(`${today}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

// --- 1. Only admins ---------------------------------------------------------
{
  const vendors = await as(ADMIN, () => q(`select name from biz_orgs where kind = 'vendor' order by name`));
  ok('the services the site runs on start in the list', vendors.map((v) => v.name).join(',') === 'Anthropic,GitHub,Porkbun,Resend,Supabase,Vercel', JSON.stringify(vendors));
  ok('email templates are ready', Number((await as(ADMIN, () => one(`select count(*) n from biz_templates`))).n) >= 7);
  for (const [who, uid] of [['a moderator', MOD], ['a member', MEMBER]]) {
    for (const t of ['biz_orgs', 'biz_contacts', 'biz_deals', 'biz_activity', 'biz_templates']) {
      ok(`${who} sees nothing in ${t}`, (await as(uid, () => q(`select * from ${t}`))).length === 0);
    }
    ok(`${who} cannot add an organization`, !!(await fails(() => as(uid, () => q(`insert into biz_orgs (name) values ('Sneaky')`)))));
    ok(`${who} cannot read the overview`, /admins only/.test(await fails(() => as(uid, () => q(`select business_overview()`))) || ''));
    ok(`${who} cannot read the counts`, /admins only/.test(await fails(() => as(uid, () => q(`select business_counts()`))) || ''));
  }
  ok('signed-out visitors cannot read contacts', !!(await fails(() => asAnon(() => q(`select * from biz_contacts`)))));
  ok('signed-out visitors cannot call the overview', !!(await fails(() => asAnon(() => q(`select business_overview()`)))));
  ok('members cannot edit vendors', (await as(MEMBER, () => q(`update biz_orgs set notes = 'x' returning id`))).length === 0);
}

// --- 2. Organizations and contacts ------------------------------------------------
const org = (await as(ADMIN, () => one(`insert into biz_orgs (name, kind, website, cause, city) values ('Shade Trees Phoenix', 'sponsor', 'https://shadetrees.example.org', 'Urban trees', 'Phoenix') returning *`)));
const partner = (await as(ADMIN, () => one(`insert into biz_orgs (name, kind) values ('Desert Makers Club', 'partner') returning *`)));
ok('an admin adds an organization', org.kind === 'sponsor' && org.created_by === ADMIN);
ok('names are unique, whatever the case', !!(await fails(() => as(ADMIN, () => q(`insert into biz_orgs (name) values ('shade trees phoenix ')`)))));
ok('websites must be https', !!(await fails(() => as(ADMIN, () => q(`insert into biz_orgs (name, website) values ('Plain Http', 'http://x.org')`)))));
ok('javascript links are refused', !!(await fails(() => as(ADMIN, () => q(`insert into biz_contacts (name, link) values ('Bad', 'javascript:alert(1)')`)))));
ok('emails must look like emails', !!(await fails(() => as(ADMIN, () => q(`insert into biz_contacts (name, email) values ('Bad', 'not an email')`)))));
const ana = await as(ADMIN, () => one(`insert into biz_contacts (org_id, name, title, email, warmth, next_follow_up) values ($1, 'Ana Ruiz', 'Director', 'ana@shadetrees.example.org', 'warm', $2) returning *`, [org.id, addDays(-1)]));
const ben = await as(ADMIN, () => one(`insert into biz_contacts (org_id, name, email, do_not_contact) values ($1, 'Ben Stop', 'ben@makers.example.org', true) returning *`, [partner.id]));
ok('an admin adds contacts', !!ana.id && !!ben.id);

// --- 3. Deals and the sponsor fit gate ------------------------------------------------
const deal = await as(ADMIN, () => one(`insert into biz_deals (kind, title, org_id, contact_id, value_cents, cadence, next_step, next_step_due) values ('sponsor', 'Shade Trees sponsor spot', $1, $2, 50000, 'monthly', 'Send the one-pager', $3) returning *`, [org.id, ana.id, today]));
ok('a deal starts as a lead', deal.stage === 'lead' && !deal.closed_at);
ok('creating a deal is logged', !!(await as(ADMIN, () => one(`select 1 x from biz_activity where deal_id = $1 and kind = 'stage'`, [deal.id]))));
await as(ADMIN, () => q(`update biz_deals set stage = 'talking' where id = $1`, [deal.id]));
const moved = await as(ADMIN, () => one(`select subject from biz_activity where deal_id = $1 and kind = 'stage' order by created_at desc, subject limit 1`, [deal.id]));
ok('a stage change is logged on the timeline', /lead to talking/.test(moved.subject), moved.subject);
const gate = await fails(() => as(ADMIN, () => q(`update biz_deals set stage = 'agreed' where id = $1`, [deal.id])));
ok('a sponsor cannot be agreed before it is checked as a good-cause fit', /fits first/.test(gate || ''), gate);
ok('nor added as live straight away', !!(await fails(() => as(ADMIN, () => q(`insert into biz_deals (kind, title, stage) values ('sponsor', 'Rushed', 'live')`)))));
ok('a sponsor that does not fit cannot go live either', !!(await fails(() => as(ADMIN, () => q(`update biz_deals set fit = 'does_not_fit', stage = 'live' where id = $1`, [deal.id])))));
await as(ADMIN, () => q(`update biz_deals set fit = 'fits', fit_note = 'Plants shade trees. Nothing on the no list.', stage = 'agreed' where id = $1`, [deal.id]));
ok('once it fits, it can be agreed', (await as(ADMIN, () => one(`select stage from biz_deals where id = $1`, [deal.id]))).stage === 'agreed');
const pdeal = await as(ADMIN, () => one(`insert into biz_deals (kind, title, org_id, stage) values ('partner', 'Volunteer days with Desert Makers', $1, 'agreed') returning *`, [partner.id]));
ok('partners need no sponsor check', pdeal.stage === 'agreed');
await as(ADMIN, () => q(`update biz_deals set stage = 'lost', lost_reason = 'No budget this year' where id = $1`, [pdeal.id]));
ok('a lost deal gets a closed date', !!(await as(ADMIN, () => one(`select closed_at from biz_deals where id = $1`, [pdeal.id]))).closed_at);
await as(ADMIN, () => q(`update biz_deals set stage = 'talking' where id = $1`, [pdeal.id]));
ok('reopening it clears the closed date', !(await as(ADMIN, () => one(`select closed_at from biz_deals where id = $1`, [pdeal.id]))).closed_at);

// --- 4. Outreach ---------------------------------------------------------------------------
const sent = await as(ADMIN, () => one(`insert into biz_activity (kind, contact_id, deal_id, subject, body, template_key, follow_up_on) values ('email', $1, $2, 'A good-cause sponsor spot', 'Hi Ana', 'sponsor_intro', $3) returning *`, [ana.id, deal.id, addDays(-2)]));
ok('an email defaults to sent and outgoing', sent.status === 'sent' && sent.direction === 'out');
ok("it picks up the contact's organization", sent.org_id === org.id);
ok("the contact's last-contacted date moves", !!(await as(ADMIN, () => one(`select last_contacted_at from biz_contacts where id = $1`, [ana.id]))).last_contacted_at);
const stop = await fails(() => as(ADMIN, () => q(`insert into biz_activity (kind, contact_id, subject) values ('email', $1, 'Hello')`, [ben.id])));
ok('an email to someone who asked not to be contacted is refused', /asked not to be contacted/.test(stop || ''), stop);
const draft = await as(ADMIN, () => one(`insert into biz_activity (kind, contact_id, subject, status) values ('email', $1, 'Draft only', 'draft') returning *`, [ben.id]));
ok('a draft is allowed, so nothing is lost', draft.status === 'draft');
ok('but marking it sent is refused', /asked not to be contacted/.test(await fails(() => as(ADMIN, () => q(`update biz_activity set status = 'sent' where id = $1`, [draft.id]))) || ''));
ok('a reply from them can still be logged', !!(await as(ADMIN, () => one(`insert into biz_activity (kind, direction, contact_id, subject) values ('email', 'in', $1, 'Please stop') returning id`, [ben.id]))));
ok('an activity must belong to someone or something', !!(await fails(() => as(ADMIN, () => q(`insert into biz_activity (kind, subject) values ('note', 'Floating')`)))));
await as(ADMIN, () => q(`insert into biz_activity (kind, org_id, subject, body) values ('meeting', $1, 'Coffee with the board', 'They want a volunteer day in March.')`, [partner.id]));

// --- 5. Documents ---------------------------------------------------------------------------
const contract = await as(ADMIN, () => one(`insert into founder_library (section, title, status, org_id, signed_on, renews_on, summary) values ('contracts', 'Shade Trees sponsor agreement', 'signed', $1, $2, $3, 'One year, monthly.') returning *`, [org.id, today, addDays(20)]));
ok('the Library takes contracts with a counterparty and renewal date', contract.section === 'contracts' && contract.status === 'signed' && !!contract.renews_on);
ok('and oversight, finance and people documents', (await as(ADMIN, () => q(`insert into founder_library (section, title) values ('finance', 'Monthly costs'), ('people', 'Volunteer agreement') returning id`))).length === 2);
ok('the oversight documents start in the Library', (await as(ADMIN, () => q(`select title from founder_library where section = 'oversight'`))).length >= 2);
ok('unknown sections are still refused', !!(await fails(() => as(ADMIN, () => q(`insert into founder_library (section, title) values ('gossip', 'x')`)))));
await as(ADMIN, () => q(`update biz_orgs set monthly_cost_cents = 2000, renews_on = $1 where name = 'Vercel'`, [addDays(10)]));
await as(ADMIN, () => q(`update biz_orgs set monthly_cost_cents = 2500 where name = 'Supabase'`));

// --- 6. Overview and counts ----------------------------------------------------------------
{
  const o = (await as(ADMIN, () => one(`select business_overview() v`))).v;
  const titles = o.follow_ups.map((f) => f.title);
  ok('follow-ups include an overdue contact', o.follow_ups.some((f) => f.type === 'contact' && f.overdue && /Ana Ruiz/.test(f.title)), JSON.stringify(titles));
  ok("a deal's next step due today", o.follow_ups.some((f) => f.type === 'deal' && /Send the one-pager/.test(f.title)));
  ok('and an email still waiting for a reply', o.follow_ups.some((f) => f.type === 'email' && /No reply yet/.test(f.title)));
  ok('people who asked not to be contacted are left out', !o.follow_ups.some((f) => /Ben Stop/.test(f.title + f.detail)));
  ok('renewals list the vendor and the contract', o.renewals.some((r) => r.name === 'Vercel') && o.renewals.some((r) => r.name === 'Shade Trees sponsor agreement'));
  ok('monthly costs add up active vendors', Number(o.totals.monthly_costs_cents) === 4500, JSON.stringify(o.totals));
  ok('the pipeline counts deals by kind and stage', o.pipeline.some((p) => p.kind === 'sponsor' && p.stage === 'agreed' && Number(p.value_cents) === 50000));
  ok('agreed and live value is summed', Number(o.totals.live_value_cents) === 50000);
  ok('emails and replies in 30 days are counted', Number(o.totals.emails_30d) === 1 && Number(o.totals.replies_30d) === 1, JSON.stringify(o.totals));
  ok('recent activity names the contact', o.recent.some((r) => r.contact === 'Ana Ruiz'));
  ok('signed contracts are counted', Number(o.documents.contracts) === 1);
  const c = (await as(ADMIN, () => one(`select business_counts() v`))).v;
  ok('the tab count adds up what is due today or earlier', Number(c.due) === 3, JSON.stringify(c));
  ok('and renewals in the next 30 days', Number(c.renewals_soon) === 2, JSON.stringify(c));
}

// --- 7. Deleting -----------------------------------------------------------------------------
await as(ADMIN, () => q(`delete from biz_contacts where id = $1`, [ben.id]));
ok('deleting a contact deletes their emails and notes too', Number((await as(ADMIN, () => one(`select count(*) n from biz_activity where contact_id = $1`, [ben.id]))).n) === 0);
await as(ADMIN, () => q(`delete from biz_orgs where id = $1`, [org.id]));
ok('deleting an organization keeps its deals, unlinked', (await as(ADMIN, () => one(`select org_id from biz_deals where id = $1`, [deal.id]))).org_id === null);

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
