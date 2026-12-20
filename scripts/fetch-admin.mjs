// Puts the staff tools (founder dashboard, admin screens) into src/admin/
// before a build.
//
// The staff tools live in a private GitHub repository so they are never in
// this public one. On Vercel, set ADMIN_REPO_TOKEN to a fine-grained GitHub
// token that can only read that repository; this downloads it at build time.
//
//   src/admin/ already there (a local clone, or not moved out yet) -> use it
//   ADMIN_REPO_TOKEN set      -> download, and fail the build if that fails,
//                                so the live site never loses its staff tools
//   no token                  -> build without staff tools (CI, forks, copies),
//                                except on Vercel Production, which fails
//
// Optional: ADMIN_REPO (default CamptonsWorld/world-of-ideas-admin) and
// ADMIN_REPO_REF (default main).
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ADMIN_DIR = path.join(ROOT, 'src', 'admin');
const MARKER = path.join(ADMIN_DIR, 'AdminScreen.jsx');

const log = (msg) => console.log(`[staff tools] ${msg}`);
const fail = (msg) => { console.error(`[staff tools] ${msg}`); process.exit(1); };

if (fs.existsSync(MARKER)) {
  log('using src/admin/ on disk');
  process.exit(0);
}

const token = process.env.ADMIN_REPO_TOKEN;
if (!token) {
  // The live site must never lose its staff tools quietly: fail, and Vercel
  // keeps serving the last good deployment until the token is back.
  if (process.env.VERCEL_ENV === 'production') {
    fail('ADMIN_REPO_TOKEN is not set for Production in Vercel, so this build would have no staff tools. Add it under Settings > Environment Variables, then redeploy.');
  }
  log('ADMIN_REPO_TOKEN is not set, so this build has no staff tools');
  process.exit(0);
}

const repo = process.env.ADMIN_REPO || 'CamptonsWorld/world-of-ideas-admin';
const ref = process.env.ADMIN_REPO_REF || 'main';
if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !/^[\w./-]+$/.test(ref)) fail('ADMIN_REPO or ADMIN_REPO_REF looks wrong');

const res = await fetch(`https://api.github.com/repos/${repo}/tarball/${encodeURIComponent(ref)}`, {
  headers: {
    Authorization: `Bearer ${token}`,
    Accept: 'application/vnd.github+json',
    'X-GitHub-Api-Version': '2022-11-28',
    'User-Agent': 'woi-build',
  },
  redirect: 'follow',
}).catch((err) => fail(`could not reach GitHub: ${err.message}`));

if (!res.ok) {
  fail(`could not download ${repo}@${ref} (HTTP ${res.status}). Check that ADMIN_REPO_TOKEN can read it and hasn't expired.`);
}

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'woi-admin-'));
const tarball = path.join(tmp, 'admin.tar.gz');
fs.writeFileSync(tarball, Buffer.from(await res.arrayBuffer()));
fs.mkdirSync(ADMIN_DIR, { recursive: true });
execFileSync('tar', ['-xzf', tarball, '-C', ADMIN_DIR, '--strip-components=1', '--no-same-owner'], { stdio: 'inherit' });
fs.rmSync(tmp, { recursive: true, force: true });

if (!fs.existsSync(MARKER)) fail(`${repo} has no AdminScreen.jsx at its top level`);
log(`added staff tools from ${repo}@${ref}`);
