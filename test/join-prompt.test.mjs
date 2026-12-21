// Visitors who tap something that needs an account get the Join sheet with a
// reason, and every way in brings them back to the same page and item.
// Run: npm run test:join
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { askToJoin, clearJoinPrompt, noteJoinPage, peekJoinPrompt, returnUrl } from '../src/auth/joinPrompt.js';
import { emailProblem, passwordProblem } from '../src/account/signInChecks.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const walk = (dir) => fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true }).flatMap((d) => {
  const rel = `${dir}/${d.name}`;
  if (d.isDirectory()) return rel === 'src/admin' ? [] : walk(rel);
  return /\.(jsx?|mjs)$/.test(d.name) ? [rel] : [];
});

test('the way back keeps the page, the open item and what they tapped', () => {
  const href = 'https://worldofideas.earth/?idea=abc&utm_source=x&page=forum&thread=t1';
  assert.equal(returnUrl({ mission: 'm1' }, { href, page: 'missions' }),
    'https://worldofideas.earth/?idea=abc&thread=t1&page=missions&mission=m1');
  noteJoinPage('groups');
  assert.equal(returnUrl({}, { href: 'https://worldofideas.earth/?club=c9' }), 'https://worldofideas.earth/?club=c9&page=groups');
});

test('home, staff and email-settings pages add no page, and odd keys are dropped', () => {
  for (const page of ['home', 'admin', 'unsubscribe', 'dashboard']) {
    assert.equal(returnUrl({}, { href: 'https://worldofideas.earth/', page }), 'https://worldofideas.earth/');
  }
  assert.equal(returnUrl({ 'bad key': 'x', empty: '', role: 'r1' }, { href: 'http://localhost:5173/x', page: 'home' }),
    'http://localhost:5173/?role=r1');
});

test('askToJoin opens the Join sheet with its reason', () => {
  const seen = [];
  globalThis.window = { dispatchEvent: (e) => seen.push(e.detail), location: { href: 'https://worldofideas.earth/' } };
  globalThis.CustomEvent ??= class { constructor(type, init) { this.type = type; this.detail = init?.detail; } };
  try {
    assert.equal(askToJoin('Join to vote.', { idea: 'i1' }), undefined);
    assert.deepEqual(seen, ['signup']);
    assert.deepEqual(peekJoinPrompt(), { reason: 'Join to vote.', extra: { idea: 'i1' } });
    clearJoinPrompt();
    assert.equal(peekJoinPrompt(), null);
  } finally {
    delete globalThis.window;
  }
});

test('no browser alert or grey "Log in to" line is left for visitors', () => {
  const bad = [];
  for (const f of walk('src')) {
    const lines = read(f).split('\n');
    lines.forEach((line, i) => {
      if (/alert\([^)]*(log ?in|logged in|sign up|login required)/i.test(line)) bad.push(`${f}:${i + 1}`);
      if (/setError\(['"`]Log in to /.test(line)) bad.push(`${f}:${i + 1}`);
    });
  }
  assert.deepEqual(bad, [], `use askToJoin() from src/auth/joinPrompt.js instead: ${bad.join(', ')}`);
});

test('email links and password resets wait for their switch', () => {
  assert.match(read('src/features.jsx'), /\bemail_links: \{ label:/);
  const sql = read('supabase/migrations/20270105600000_email_links_switch.sql');
  assert.match(sql, /'email_links'[\s\S]*'off'/);
  const modal = read('src/components/AuthModal.jsx');
  assert.match(modal, /useFeature\('email_links'\)/);
  assert.match(modal, /emailLinks \? \(methodChoice \|\| 'link'\) : 'password'/, 'password is the way in while the switch is off');
  assert.match(read('src/App.jsx'), /<PasswordRecovery \/>/);
});

test('Your data lets members set a password, and change email once emails work', () => {
  assert.equal(passwordProblem('abc', 'abc'), 'Use at least 6 characters.');
  assert.match(passwordProblem('abcdef', 'abcdeg'), /don.t match/);
  assert.equal(passwordProblem('abcdef', 'abcdef'), '');
  assert.match(emailProblem('not-an-email', 'a@b.co'), /Enter an email/);
  assert.match(emailProblem(' A@B.co ', 'a@b.co'), /already your email/);
  assert.equal(emailProblem('new@b.co', 'a@b.co'), '');
  const details = read('src/account/SignInDetails.jsx');
  assert.match(details, /updateUser\(\{ password \}\)/);
  assert.match(details, /\{emailLinks && \(/, 'Change email waits for the email_links switch');
  assert.match(read('src/account/AccountSheet.jsx'), /<SignInDetails \/>/);
});
