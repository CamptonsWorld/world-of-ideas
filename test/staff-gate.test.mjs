// Checks that the staff screens stay off the public site:
//  - middleware.js serves /admin-assets only to signed-in staff
//  - the build keeps staff code in /admin-assets and out of every public file
// Run: npm run test:staff-gate
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
process.env.VITE_SUPABASE_URL = 'https://example.supabase.co';
process.env.VITE_SUPABASE_ANON_KEY = 'anon-key';
const { default: middleware, readCookie } = await import('../middleware.js');

const TOKEN = (who) => `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ sub: who })).toString('base64url')}.sig`;
const request = (cookie) => new Request('https://worldofideas.earth/admin-assets/AdminScreen-abc.js', {
  headers: cookie ? { cookie } : {},
});

// A fake Supabase: tokens map to users, and some users are staff.
function fakeSupabase({ users = {}, staff = [], authStatus, roleStatus } = {}) {
  const calls = [];
  globalThis.fetch = async (url, init = {}) => {
    calls.push(String(url));
    const token = String(init.headers?.Authorization || '').replace('Bearer ', '');
    assert.equal(init.headers?.apikey, 'anon-key');
    if (String(url).endsWith('/auth/v1/user')) {
      if (authStatus) return new Response('{}', { status: authStatus });
      const id = users[token];
      return id ? Response.json({ id }) : new Response('{"msg":"invalid JWT"}', { status: 401 });
    }
    if (String(url).endsWith('/rest/v1/rpc/woi_is_admin_or_moderator')) {
      if (roleStatus) return new Response('{}', { status: roleStatus });
      const { p_user_id } = JSON.parse(init.body);
      return Response.json(staff.includes(p_user_id));
    }
    throw new Error(`unexpected fetch ${url}`);
  };
  return calls;
}

test('reads the staff cookie among others', () => {
  assert.equal(readCookie('a=1; woi_staff=abc.def.ghi; b=2', 'woi_staff'), 'abc.def.ghi');
  assert.equal(readCookie('woi_staffx=1', 'woi_staff'), null);
  assert.equal(readCookie('', 'woi_staff'), null);
});

test('no cookie or a malformed one gets a 404 without asking Supabase', async () => {
  const calls = fakeSupabase();
  assert.equal((await middleware(request())).status, 404);
  assert.equal((await middleware(request('woi_staff=not-a-token'))).status, 404);
  assert.equal((await middleware(request('woi_staff=a.b.c<script>'))).status, 404);
  assert.equal(calls.length, 0);
});

test('a signed-in admin or moderator gets the file', async () => {
  const t = TOKEN('staff-1');
  fakeSupabase({ users: { [t]: 'u-staff' }, staff: ['u-staff'] });
  assert.equal(await middleware(request(`woi_staff=${t}`)), undefined);
});

test('a signed-in member who is not staff gets a 404', async () => {
  const t = TOKEN('member-1');
  fakeSupabase({ users: { [t]: 'u-member' }, staff: [] });
  const res = await middleware(request(`woi_staff=${t}`));
  assert.equal(res.status, 404);
  assert.equal(res.headers.get('cache-control'), 'no-store');
});

test('an expired or forged token gets a 404', async () => {
  fakeSupabase({ users: {} });
  assert.equal((await middleware(request(`woi_staff=${TOKEN('forged')}`))).status, 404);
});

test('if Supabase is down, staff files are unavailable, never open', async () => {
  fakeSupabase({ authStatus: 500 });
  assert.equal((await middleware(request(`woi_staff=${TOKEN('down-1')}`))).status, 503);
  const t = TOKEN('down-2');
  fakeSupabase({ users: { [t]: 'u-staff' }, staff: ['u-staff'], roleStatus: 500 });
  assert.equal((await middleware(request(`woi_staff=${t}`))).status, 503);
  globalThis.fetch = async () => { throw new Error('network down'); };
  assert.equal((await middleware(request(`woi_staff=${TOKEN('down-3')}`))).status, 503);
});

test('one check covers the several files a staff page loads', async () => {
  const t = TOKEN('staff-2');
  const calls = fakeSupabase({ users: { [t]: 'u-staff2' }, staff: ['u-staff2'] });
  assert.equal(await middleware(request(`woi_staff=${t}`)), undefined);
  assert.equal(await middleware(request(`woi_staff=${t}`)), undefined);
  assert.equal(calls.length, 2);
});

test('only /admin-assets goes through the check', async () => {
  const { config } = await import('../middleware.js');
  assert.deepEqual(config.matcher, ['/admin-assets/:path*']);
});

// With src/admin/ (cloned from the private repo, or downloaded on Vercel) the
// staff screens must land in admin-assets; without it (CI, public copies) the
// build must use the stand-in and have no admin-assets at all.
const HAS_STAFF_CODE = fs.existsSync(path.join(ROOT, 'src', 'admin', 'AdminScreen.jsx'));

test('the build keeps staff code out of every public file', () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'woi-build-'));
  try {
    execFileSync(process.execPath, [path.join(ROOT, 'node_modules/vite/bin/vite.js'), 'build', '--outDir', out, '--emptyOutDir', '--logLevel', 'error'], {
      cwd: ROOT, stdio: 'pipe', env: { ...process.env },
    });
    if (HAS_STAFF_CODE) {
      const adminFiles = fs.readdirSync(path.join(out, 'admin-assets'));
      assert.ok(adminFiles.some((f) => f.startsWith('AdminScreen-') && f.endsWith('.js')), 'AdminScreen is in admin-assets');
      assert.ok(adminFiles.some((f) => f.endsWith('.css')), 'staff styles are in admin-assets');
    } else {
      assert.ok(!fs.existsSync(path.join(out, 'admin-assets')), 'no admin-assets without staff code');
      const assets = fs.readdirSync(path.join(out, 'assets'));
      assert.ok(assets.some((f) => f.startsWith('AdminUnavailable-')), '/admin uses the stand-in');
    }
    const html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
    assert.ok(!html.includes('admin-assets'), 'index.html never loads staff files');
    // Text that only the staff screens contain must not be in any public file.
    const staffOnly = ['Waiting for staff', 'founder_home_snapshot', 'Founder Inbox', 'founder_oversight', 'team_admin_overview'];
    for (const file of fs.readdirSync(path.join(out, 'assets')).filter((f) => f.endsWith('.js'))) {
      const code = fs.readFileSync(path.join(out, 'assets', file), 'utf8');
      for (const marker of staffOnly) assert.ok(!code.includes(marker), `${file} contains "${marker}"`);
    }
  } finally {
    fs.rmSync(out, { recursive: true, force: true });
  }
});
