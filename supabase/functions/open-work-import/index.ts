// open-work-import: brings in volunteer work and missions from other sites
// for Open Work (switch: open_work_outside).
//
//   POST {}   from pg_cron every 6 hours (header x-import-cron), or an
//             admin's "Run now" (run_outside_import, which goes through pg_net)
//
// Only sources an admin turned on after checking their terms are fetched
// (outside_sources_due). Each listing keeps its credit and a link back; the
// database strips tags, runs the scam scan and holds anything that looks
// wrong. A source that fails keeps its listings and records the error.
//
// Deploy without JWT checks (pg_cron has no Supabase session):
//   supabase functions deploy open-work-import --no-verify-jwt
//
// Secrets (supabase secrets set NAME=value):
//   IMPORT_CRON_SECRET   shared with the Vault secret outside_import_secret
//   RELIEFWEB_APPNAME    only for the ReliefWeb source (an appname ReliefWeb approved)
//   GITHUB_TOKEN         optional, for the good-first-issues source (higher rate limit)
// Setup steps: docs/OPEN_WORK.md ("Work from other sites").
import { createClient } from 'npm:@supabase/supabase-js@2';
import { ADAPTERS } from '../_shared/outsideAdapters.mjs';

const env = (name: string) => Deno.env.get(name) || '';
const service = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
});

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

// Constant-time compare for the cron secret.
const sameSecret = (a: string, b: string) => {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
};

type Source = { key: string; adapter: string; config: Record<string, unknown>; max_items: number };

async function runSource(source: Source) {
  const adapter = (ADAPTERS as Record<string, (s: Source, o: unknown, e: (n: string) => string) => Promise<unknown[]>>)[source.adapter];
  if (!adapter) return { key: source.key, skipped: 'no importer for this kind of source' };
  try {
    const items = (await adapter(source, {}, env)).slice(0, source.max_items || 200);
    const { data, error } = await service.rpc('outside_upsert', { p_source: source.key, p_items: items, p_complete: true });
    if (error) throw new Error(error.message);
    return { key: source.key, ...(data as Record<string, unknown>) };
  } catch (e) {
    const message = String((e as Error)?.message || e).slice(0, 500);
    console.error('[open-work-import]', source.key, message);
    await service.rpc('outside_upsert', { p_source: source.key, p_items: [], p_complete: false, p_error: message });
    return { key: source.key, error: message };
  }
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Not found' }, 404);
  if (!sameSecret(req.headers.get('x-import-cron') || '', env('IMPORT_CRON_SECRET'))) {
    return json({ error: 'Not allowed' }, 401);
  }
  const { data: sources, error } = await service.rpc('outside_sources_due');
  if (error) return json({ error: error.message }, 500);
  const results = [];
  // One at a time: polite to the other sites, and well inside the time limit.
  for (const s of (sources || []) as Source[]) results.push(await runSource(s));
  return json({ ran: results.length, results });
});
