// Checks sign-ups and applications (forms the founder makes, answers checked
// against their questions, one per person, 18+ and account-age rules,
// read-only mode, the member's own list without staff notes), the admin side
// (decide, reply, spam, edit forms, tell a list, add a person to Business),
// the legit checks on team offers, and the scale plan.
// In-process Postgres (PGlite).
//   npm run test:signups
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

// --- people -----------------------------------------------------------------
const U = (n) => `00000000-0000-4000-8000-0000000005${String(n).padStart(2, '0')}`;
const ADMIN = U(1), MOD = U(2), ANN = U(3), TEEN = U(4), NEWBIE = U(5), BEN = U(6), CAL = U(7);
const names = { [ADMIN]: 'Maple Lead', [MOD]: 'Mo Derator', [ANN]: 'Ann Adult', [TEEN]: 'Tia Teen', [NEWBIE]: 'Nell New', [BEN]: 'Ben Builder', [CAL]: 'Cal Copy' };
for (const id of Object.keys(names)) {
  await db.query(`insert into auth.users (id, email, email_confirmed_at, raw_user_meta_data) values ($1, $2, $3, $4)`,
    [id, `${id.slice(-3)}@test.dev`, id === CAL ? null : new Date().toISOString(), JSON.stringify({ display_name: names[id] })]);
}
await db.exec(`
  update profiles set role = 'admin', created_at = now() - interval '200 days' where id = '${ADMIN}';
  update profiles set role = 'moderator', created_at = now() - interval '100 days' where id = '${MOD}';
  update profiles set created_at = now() - interval '60 days' where id in ('${ANN}', '${TEEN}', '${BEN}', '${CAL}');
  update profiles set created_at = now() - interval '2 days' where id = '${NEWBIE}';
  select woi_set_age_band(id, '18+') from profiles where id in ('${ADMIN}', '${MOD}', '${ANN}', '${NEWBIE}', '${BEN}', '${CAL}');
  select woi_set_age_band('${TEEN}', '13-17');
`);

const WORK = {
  your_name: '  Ann   Adult ', organization: 'Green Grocer Co', org_kind: 'A business that wants to sponsor',
  interest: ['Sponsor a cleanup, mission or event', 'Sponsor a cleanup, mission or event'], website: 'https://greengrocer.example',
  details: 'We would like to sponsor the spring river cleanup in Phoenix.', email: 'Ann@GreenGrocer.example', sneaky: 'dropped',
};

// --- 1. The switch and who can see forms -------------------------------------
{
  ok('the page switch starts at staff', (await one(`select state from feature_flags where key = 'signup_forms'`)).state === 'staff');
  ok('members see no forms while the switch is at staff', (await as(ANN, () => q(`select * from forms_open()`))).length === 0);
  ok('signed-out visitors see none either', (await asAnon(() => q(`select * from forms_open()`))).length === 0);
  const adminView = await as(ADMIN, () => q(`select key from forms_open()`));
  ok('admins can try the open forms first', adminView.map((f) => f.key).join(',') === 'work_with_us,wave_waitlist', JSON.stringify(adminView));
  ok('members cannot send while it is at staff', /not open yet/.test((await as(ANN, () => fails(() => q(`select form_submit('wave_waitlist', '{"features":["The Idea Fund"]}')`)))) || ''));
  await as(ADMIN, () => q(`select set_feature('signup_forms', 'on')`));
  const memberView = await as(ANN, () => q(`select * from forms_open()`));
  ok('once on, members see the two open forms and not the draft', memberView.map((f) => f.key).join(',') === 'work_with_us,wave_waitlist');
  ok('each form carries its questions', memberView[0].fields.length === 7 && memberView[0].can_send === true);
  const anon = await asAnon(() => q(`select key, can_send, why_not from forms_open()`));
  ok('signed-out visitors see open forms and are asked to sign in', anon.length === 2 && anon.every((f) => !f.can_send && /Sign in/.test(f.why_not)), JSON.stringify(anon));
  ok('signed-out visitors cannot send', !!(await asAnon(() => fails(() => q(`select form_submit('wave_waitlist', '{"features":["The Idea Fund"]}')`)))));
  ok('drafts are hidden from members in the table too', (await as(ANN, () => q(`select key from site_forms`))).every((f) => f.key !== 'local_hub_leader'));
  ok('members cannot change forms', !!(await as(ANN, () => fails(() => q(`update site_forms set title = 'x' returning key`)))));
  ok('members cannot add answers directly', !!(await as(ANN, () => fails(() => q(`insert into form_responses (form_key, user_id, answers) values ('wave_waitlist', $1, '{}')`, [ANN])))));
}

// --- 2. Sending a form ---------------------------------------------------------
let annWork, benWait;
{
  const miss = await as(ANN, () => fails(() => q(`select form_submit('work_with_us', $1)`, [JSON.stringify({ ...WORK, details: '' })])));
  ok('a required answer is required', /Please answer: Tell us more/.test(miss || ''), miss);
  ok('a bad email is refused', /email address/.test((await as(ANN, () => fails(() => q(`select form_submit('work_with_us', $1)`, [JSON.stringify({ ...WORK, email: 'nope' })])))) || ''));
  ok('links must be https', /https/.test((await as(ANN, () => fails(() => q(`select form_submit('work_with_us', $1)`, [JSON.stringify({ ...WORK, website: 'javascript:alert(1)' })])))) || ''));
  ok('a choice must be one of the options', /options/.test((await as(ANN, () => fails(() => q(`select form_submit('work_with_us', $1)`, [JSON.stringify({ ...WORK, org_kind: 'Crypto exchange' })])))) || ''));
  ok('long answers have a limit', /under 2000/.test((await as(ANN, () => fails(() => q(`select form_submit('work_with_us', $1)`, [JSON.stringify({ ...WORK, details: 'x'.repeat(2001) })])))) || ''));
  ok('someone under 18 cannot send an 18+ form', /18 and older/.test((await as(TEEN, () => fails(() => q(`select form_submit('work_with_us', $1)`, [JSON.stringify(WORK)])))) || ''));
  annWork = (await as(ANN, () => one(`select form_submit('work_with_us', $1) id`, [JSON.stringify(WORK)]))).id;
  const saved = (await one(`select answers from form_responses where id = $1`, [annWork])).answers;
  ok('answers are cleaned: spaces tidied, email lowercased, repeats and unknown answers dropped',
    saved.your_name === 'Ann Adult' && saved.email === 'ann@greengrocer.example' && saved.interest.length === 1 && !('sneaky' in saved), JSON.stringify(saved));
  ok('the same form cannot be sent twice', /already sent/.test((await as(ANN, () => fails(() => q(`select form_submit('work_with_us', $1)`, [JSON.stringify(WORK)])))) || ''));
  ok('admins hear about it', Number((await one(`select count(*) n from notifications where user_id = $1 and type = 'form'`, [ADMIN])).n) === 1);
  ok('the teen can still join the waitlist (not 18+)', !!(await as(TEEN, () => one(`select form_submit('wave_waitlist', '{"features":["The Idea Fund"],"city":"Tempe"}') id`))).id);
  benWait = (await as(BEN, () => one(`select form_submit('wave_waitlist', '{"features":["Missions and the globe","Paid roles"]}') id`))).id;
  await as(ADMIN, () => q(`select set_site_controls('{"read_only":true}')`));
  const ro = await as(ANN, () => fails(() => q(`select form_submit('wave_waitlist', '{"features":["Paid roles"]}')`)));
  ok('read-only mode pauses forms too', /read-only/.test(ro || ''), ro);
  await as(ADMIN, () => q(`select set_site_controls('{"read_only":false}')`));
  await db.query(`update profiles set is_banned = true where id = $1`, [CAL]);
  ok('banned accounts cannot send forms', /can't send/.test((await as(CAL, () => fails(() => q(`select form_submit('wave_waitlist', '{"features":["Paid roles"]}')`)))) || ''));
  await db.query(`update profiles set is_banned = false where id = $1`, [CAL]);
  // A new account and a form that asks for 14 days.
  await as(ADMIN, () => q(`select save_form('local_hub_leader', '{"status":"open"}')`));
  const young = await as(NEWBIE, () => fails(() => q(`select form_submit('local_hub_leader', '{"city":"Mesa","why":"x","hours":"1 to 2"}')`)));
  ok('a form can ask for an older account', /Open after 14 days/.test(young || ''), young);
  await as(ADMIN, () => q(`select save_form('local_hub_leader', '{"status":"draft"}')`));
}

// --- 3. The member's own list ------------------------------------------------
{
  await db.query(`update form_responses set staff_note = 'internal only' where id = $1`, [annWork]);
  const mine = await as(ANN, () => q(`select * from my_form_responses()`));
  ok('members see their own answers and status', mine.length === 1 && mine[0].form_title === 'Work with World of Ideas' && mine[0].status === 'new');
  ok('the staff note never shows to them', !JSON.stringify(mine).includes('internal only'));
  ok('members cannot read answers from the table', (await as(ANN, () => q(`select * from form_responses`))).length === 0);
  ok('moderators cannot either', (await as(MOD, () => q(`select * from form_responses`))).length === 0);
  ok('someone else cannot take back an answer', !!(await as(TEEN, () => fails(() => q(`select form_withdraw($1)`, [annWork])))));
  const tmp = (await as(NEWBIE, () => one(`select form_submit('wave_waitlist', '{"features":["Paid roles"]}') id`))).id;
  await as(NEWBIE, () => q(`select form_withdraw($1)`, [tmp]));
  ok('members can take their own answer back', (await one(`select status from form_responses where id = $1`, [tmp])).status === 'withdrawn');
  ok('and send it again later', !!(await as(NEWBIE, () => one(`select form_submit('wave_waitlist', '{"features":["Paid roles"]}') id`))).id);
}

// --- 4. The admin side -------------------------------------------------------
{
  ok('moderators cannot open the admin view', /admins only/.test((await as(MOD, () => fails(() => q(`select forms_admin_overview()`)))) || ''));
  ok('moderators cannot decide', /admins only/.test((await as(MOD, () => fails(() => q(`select form_decide($1, 'accepted')`, [annWork])))) || ''));
  const ov = (await as(ADMIN, () => one(`select forms_admin_overview() v`))).v;
  const wait = ov.forms.find((f) => f.key === 'wave_waitlist');
  ok('the admin view counts answers per form, without taken-back ones', wait.counts.total === 3 && wait.counts.new === 3, JSON.stringify(wait.counts));
  const r = ov.responses.find((x) => x.id === annWork);
  ok('each answer comes with who sent it and how established they are', r.name === 'Ann Adult' && r.email_confirmed === true && r.account_days >= 59 && r.strikes_90d === 0, JSON.stringify(r));
  await as(ADMIN, () => q(`select form_decide($1, 'accepted', 'Strong local fit', 'Thanks Ann, I will email you this week.')`, [annWork]));
  const n = await one(`select message, link from notifications where user_id = $1 and type = 'form' order by created_at desc limit 1`, [ANN]);
  ok('an answer tells the person, with the reply', /Good news/.test(n?.message || '') && /email you this week/.test(n.message) && n.link === '/apply', JSON.stringify(n));
  ok('the private note is kept', (await one(`select staff_note from form_responses where id = $1`, [annWork])).staff_note === 'Strong local fit');
  const teenWait = (await one(`select id from form_responses where user_id = $1`, [TEEN])).id;
  await as(ADMIN, () => q(`select form_decide($1, 'spam')`, [teenWait]));
  ok('spam shows to the sender as closed', (await as(TEEN, () => one(`select status from my_form_responses()`))).status === 'closed');
  ok('and is not notified as a decision', Number((await one(`select count(*) n from notifications where user_id = $1 and type = 'form'`, [TEEN])).n) === 0);

  ok('questions are checked when a form is saved', /unknown type/.test((await as(ADMIN, () => fails(() => q(`select save_form('bad_form', $1)`, [JSON.stringify({ title: 'Bad', fields: [{ key: 'a', label: 'A', type: 'html' }] })])))) || ''));
  ok('two questions cannot share a key', /share the key/.test((await as(ADMIN, () => fails(() => q(`select save_form('bad_form', $1)`, [JSON.stringify({ title: 'Bad', fields: [{ key: 'a', label: 'A', type: 'short' }, { key: 'a', label: 'B', type: 'long' }] })])))) || ''));
  ok('a choice needs options', /2 to 20 options/.test((await as(ADMIN, () => fails(() => q(`select save_form('bad_form', $1)`, [JSON.stringify({ title: 'Bad', fields: [{ key: 'a', label: 'A', type: 'choice', options: ['only'] }] })])))) || ''));
  const made = (await as(ADMIN, () => one(`select (save_form('ambassadors', $1)).*`, [JSON.stringify({ title: 'Campus ambassadors', kind: 'application', summary: 'Start a chapter at your school.', fields: [{ key: 'school', label: 'Your school', type: 'short', required: true }, { key: 'year', label: 'Year', type: 'number' }] })])));
  ok('admins can make a new form, which starts as a draft', made.key === 'ambassadors' && made.status === 'draft' && made.fields.length === 2);
  await as(ADMIN, () => q(`select save_form('ambassadors', '{"status":"open","adults_only":true}')`));
  ok('and open it', (await as(BEN, () => q(`select key from forms_open()`))).some((f) => f.key === 'ambassadors'));
  ok('numbers are checked', /number/.test((await as(BEN, () => fails(() => q(`select form_submit('ambassadors', '{"school":"ASU","year":"soon"}')`)))) || ''));
  await as(BEN, () => q(`select form_submit('ambassadors', '{"school":"ASU","year":"2"}')`));
  ok('a form people answered cannot be deleted', /Close it instead/.test((await as(ADMIN, () => fails(() => q(`select delete_form('ambassadors')`)))) || ''));
  await as(ADMIN, () => q(`select save_form('empty_form', '{"title":"Nobody answers this"}')`));
  await as(ADMIN, () => q(`select delete_form('empty_form')`));
  ok('an unanswered form can be deleted', !(await one(`select 1 x from site_forms where key = 'empty_form'`)));

  const sentAll = (await as(ADMIN, () => one(`select form_notify('wave_waitlist', 'Paid roles are open now.', 'Paid roles') n`))).n;
  ok('a list can be told when something opens, only those who picked it', sentAll === 2, String(sentAll));
  ok('spam is left out of list messages', Number((await one(`select count(*) n from notifications where user_id = $1 and type = 'form'`, [TEEN])).n) === 0);
  ok('members cannot message a list', /admins only/.test((await as(BEN, () => fails(() => q(`select form_notify('wave_waitlist', 'hello everyone')`)))) || ''));
}

// --- 5. From a form to the Business tab ---------------------------------------
{
  const cid = (await as(ADMIN, () => one(`select form_response_to_contact($1) id`, [annWork]))).id;
  const c = await as(ADMIN, () => one(`select c.*, o.name org, o.kind org_kind, o.website from biz_contacts c left join biz_orgs o on o.id = c.org_id where c.id = $1`, [cid]));
  ok('the person lands in People with their email and organization', c.name === 'Ann Adult' && c.email === 'ann@greengrocer.example' && c.org === 'Green Grocer Co' && c.org_kind === 'sponsor' && c.website === 'https://greengrocer.example', JSON.stringify(c));
  ok('with their answers in the notes, and how you met', /Tell us more: We would like/.test(c.notes) && /Work with World of Ideas/.test(c.how_met));
  ok('doing it twice does not make a second card', (await as(ADMIN, () => one(`select form_response_to_contact($1) id`, [annWork]))).id === cid);
  ok('members cannot do it', /admins only/.test((await as(BEN, () => fails(() => q(`select form_response_to_contact($1)`, [annWork])))) || ''));
}

// --- 6. Legit checks on team offers ---------------------------------------------
{
  const WHY = 'I moderate two large forums and want to help keep this place kind.';
  const real = (await as(BEN, () => one(`select team_apply('moderators', $1, 'Patient', 3, 'America/Phoenix', 'https://ben.example') id`, [WHY]))).id;
  await db.query(`insert into team_applications (user_id, group_key, why, link) values ($1, 'welcome_committee', $2, 'https://ben.example')`, [CAL, WHY]);
  ok('members cannot read the checks', /admins only/.test((await as(BEN, () => fails(() => q(`select team_offer_vetting()`)))) || ''));
  let v = (await as(ADMIN, () => one(`select team_offer_vetting() v`))).v;
  let ben = v.find((x) => x.id === real);
  const cal = v.find((x) => x.id !== real);
  ok('copied words, a shared link or an unconfirmed email mean "be careful"', cal.verdict === 'careful' && cal.same_words === 1 && cal.same_link === 1 && cal.email_confirmed === false, JSON.stringify(cal));
  ok('the original also shows the copy, so the founder looks closer', ben.same_words === 1 && ben.verdict === 'careful');
  await db.query(`delete from team_applications where user_id = $1`, [CAL]);
  v = (await as(ADMIN, () => one(`select team_offer_vetting() v`))).v;
  ben = v.find((x) => x.id === real);
  ok('without checks, an offer needs a closer look', ben.verdict === 'check_more' && ben.email_confirmed === true && ben.account_days >= 59, JSON.stringify(ben));
  ok('moderators cannot tick checks', /admins only/.test((await as(MOD, () => fails(() => q(`select team_vet($1, 'talked', true)`, [real])))) || ''));
  await as(ADMIN, () => q(`select team_vet($1, 'talked', true, 'Video call, 20 minutes')`, [real]));
  await db.query(`insert into profile_links (user_id, url, proof_status, proof_method) values ($1, 'https://github.com/ben', 'proven', 'staff')`, [BEN]);
  v = (await as(ADMIN, () => one(`select team_offer_vetting() v`))).v;
  ben = v.find((x) => x.id === real);
  ok('a call plus a proven link reads as real', ben.verdict === 'looks_real' && ben.proven_links === 1 && ben.vetting.talked.note === 'Video call, 20 minutes', JSON.stringify(ben));
  await as(ADMIN, () => q(`select team_vet($1, 'talked', false)`, [real]));
  ok('a check can be taken back', (await as(ADMIN, () => one(`select team_offer_vetting() v`))).v.find((x) => x.id === real).verdict === 'check_more');
  ok('checks go in the team log', Number((await one(`select count(*) n from team_log where action in ('checked', 'unchecked') and user_id = $1`, [BEN])).n) === 2);
  await db.query(`delete from profile_links where user_id = $1`, [BEN]);
  await as(ADMIN, () => q(`select team_vet($1, 'talked', true)`, [real]));
  await as(ADMIN, () => q(`select team_vet($1, 'link_checked', true, 'Read their portfolio')`, [real]));
  ok('a call plus checking their link or work by hand also reads as real', (await as(ADMIN, () => one(`select team_offer_vetting() v`))).v.find((x) => x.id === real).verdict === 'looks_real');
  await as(ADMIN, () => q(`select team_vet($1, 'talked', false)`, [real]));
  await as(ADMIN, () => q(`select team_vet($1, 'link_checked', false)`, [real]));
  ok('an unknown check is refused', /unknown check/.test((await as(ADMIN, () => fails(() => q(`select team_vet($1, 'vibes', true)`, [real])))) || ''));
  ok('the member still cannot see the checks on their offer', !JSON.stringify(await as(BEN, () => q(`select * from my_team_applications()`))).includes('Video call'));
}

// --- 7. The scale plan ---------------------------------------------------------
{
  ok('members cannot open the scale plan', /admins only/.test((await as(BEN, () => fails(() => q(`select founder_scale_plan()`)))) || ''));
  ok('moderators cannot either', /admins only/.test((await as(MOD, () => fails(() => q(`select founder_scale_plan()`)))) || ''));
  const p = (await as(ADMIN, () => one(`select founder_scale_plan() v`))).v;
  ok('it has members, weekly actives and every milestone', Number(p.members) >= 6 && 'weekly_actives' in p && p.milestones.map((m) => m.key).join(',') === 'm0,m1,m2,m3,m4', JSON.stringify(p.milestones.map((m) => m.key)));
  const m1 = p.milestones.find((m) => m.key === 'm1');
  ok('each wave lists what it unlocks and whether it is ready', m1.unlocks.some((u) => u.feature === 'volunteer_days' && 'ready' in u) && m1.forms.some((f) => f.key === 'local_hub_leader'), JSON.stringify(m1));
  ok('teams that open with a wave are listed with it', p.milestones.find((m) => m.key === 'm4').teams.some((t) => t.key === 'fund_committee'));
  ok('staff, teams and safety numbers are there', p.staff.admins >= 1 && p.staff.moderators >= 1 && Number(p.teams.offers_new) >= 1 && 'median_hours_30d' in p.safety);
  ok('the waitlist size comes from the form, without spam', Number(p.forms.waitlist) === 2 && p.forms.switch === 'on', JSON.stringify(p.forms));
  ok('business follow-ups ride along', p.business && 'due' in p.business);
  ok('and the emergency switches and feature list', p.controls && p.controls.read_only === false && p.features.some((f) => f.key === 'signup_forms'));
}

console.log(failed ? `\n${failed} failed` : '\nall passed');
process.exit(failed ? 1 : 0);
