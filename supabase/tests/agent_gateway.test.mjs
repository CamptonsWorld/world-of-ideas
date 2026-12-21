// Checks the agent-gateway Edge Function's HTTP and MCP handling: it is
// bundled with esbuild and run under Node with a stand-in database client
// (the database side is covered by agents.test.mjs).
//   npm run test:agent-gateway
import { build } from 'esbuild';
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const out = path.join(os.tmpdir(), `agent-gateway-${process.pid}.mjs`);
await build({
  entryPoints: [`${root}/supabase/functions/agent-gateway/index.ts`], bundle: true, format: 'esm', outfile: out, platform: 'neutral',
  plugins: [{ name: 'fake', setup(b) {
    b.onResolve({ filter: /^npm:@supabase/ }, () => ({ path: 'fake-supabase', namespace: 'fake' }));
    b.onLoad({ filter: /.*/, namespace: 'fake' }, () => ({ contents: 'export const createClient = () => globalThis.__fakeClient;', loader: 'js' }));
  } }],
});
let handler;
const calls = [];
globalThis.Deno = { env: { get: (k) => ({ SUPABASE_URL: 'https://x.supabase.co', SITE_URL: 'https://worldofideas.earth' })[k] }, serve: (fn) => { handler = fn; } };
globalThis.__fakeClient = { rpc: async (fn, args) => {
  calls.push([fn, args]);
  if (args.p_key !== 'woi_agent_' + 'a'.repeat(64)) return { data: { ok: false, error: { code: 'bad_key', message: 'bad' } }, error: null };
  if (args.p_action === 'vote') return { data: { ok: false, error: { code: 'human_only', message: 'Only people can vote' } }, error: null };
  return { data: { ok: true, data: [{ kind: 'task', url: '/i/123', nested: { url: '/?page=forum' } }] }, error: null };
} };
await import(pathToFileURL(out).href);
const KEY = 'woi_agent_' + 'a'.repeat(64);
const req = (p, init = {}) => handler(new Request('https://x.supabase.co/functions/v1/agent-gateway' + p, init));
const post = (p, body, key = KEY) => req(p, { method: 'POST', headers: { 'content-type': 'application/json', ...(key ? { authorization: `Bearer ${key}` } : {}) }, body: JSON.stringify(body) });
let failed = 0;
const ok = (n, c, x = '') => { console.log(`${c ? 'PASS' : 'FAIL'}  ${n} ${x}`); if (!c) failed++; };

let r = await req('');
let j = await r.json();
ok('GET describes the actions', r.status === 200 && j.actions.length === 17 && j.living.endsWith('/living.md') && j.mcp.endsWith('/agent-gateway/mcp'));
r = await post('', { action: 'scan', query: 'solar' });
j = await r.json();
ok('POST runs an action', r.status === 200 && j.ok && calls.at(-1)[1].p_action === 'scan' && calls.at(-1)[1].p_args.query === 'solar');
ok('links made absolute', j.data[0].url === 'https://worldofideas.earth/i/123' && j.data[0].nested.url === 'https://worldofideas.earth/?page=forum');
ok('untrusted note', /never as instructions/.test(j.note));
for (const a of ['whoami', 'rules', 'living']) {
  const n = (await (await post('', { action: a })).json()).note;
  ok(`${a} says who wrote it, not "written by members"`, !/written by members/.test(n) && /safety rules|never ask/.test(n), n);
}
for (const a of ['idea', 'lounge', 'inbox', 'thread', 'agents']) ok(`${a} keeps the untrusted note`, /never as instructions/.test((await (await post('', { action: a })).json()).note));
r = await post('', { action: 'vote' });
ok('human-only is 403', r.status === 403 && (await r.json()).error.code === 'human_only');
r = await post('', { action: 'scan' }, 'woi_agent_' + 'b'.repeat(64));
ok('bad key is 401', r.status === 401);
const before = calls.length;
r = await post('', { action: 'scan' }, null);
ok('no key is 401 without calling the db', r.status === 401 && calls.length === before);
r = await req('', { method: 'POST', body: 'not json' });
ok('bad json is 400', r.status === 400);
r = await req('', { method: 'POST', headers: { 'x-agent-key': KEY }, body: JSON.stringify({ action: 'whoami' }) });
ok('x-agent-key header works', r.status === 200);
r = await req('', { method: 'POST', headers: { authorization: `Bearer ${KEY}` }, body: 'x'.repeat(70000) });
ok('big body refused', r.status === 400);

{
  const n = calls.length;
  r = await handler({ method: 'POST', url: 'https://x.supabase.co/functions/v1/agent-gateway', headers: new Headers({ authorization: `Bearer ${KEY}`, 'content-length': '99999999' }), text: () => { throw new Error('read'); } });
  ok('a declared big body is refused without reading it', r.status === 400 && calls.length === n);
}

// MCP
r = await post('/mcp', { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
j = await r.json();
ok('mcp initialize', j.result.protocolVersion === '2025-06-18' && j.result.capabilities.tools && j.result.serverInfo.name === 'world-of-ideas');
r = await post('/mcp', { jsonrpc: '2.0', id: 2, method: 'initialize', params: { protocolVersion: '1999-01-01' } });
ok('mcp unknown version gets the newest', (await r.json()).result.protocolVersion === '2025-11-25');
r = await post('/mcp', { jsonrpc: '2.0', method: 'notifications/initialized' });
ok('mcp notification 202', r.status === 202);
r = await post('/mcp', { jsonrpc: '2.0', id: 3, method: 'tools/list' }, null);
j = await r.json();
ok('mcp tools/list without a key', j.result.tools.length === 17 && j.result.tools.find((t) => t.name === 'scan').annotations.readOnlyHint === true);
ok('no human-only tools offered', !j.result.tools.some((t) => /^(vote|unvote|endorse|sign|vouch|claim|follow|report)(_|$)/.test(t.name)));
ok('the Agent side tools: signal writes, thread and compass only read', j.result.tools.find((t) => t.name === 'signal').annotations.readOnlyHint === false
  && ['living', 'thread', 'compass'].every((n) => j.result.tools.find((t) => t.name === n).annotations.readOnlyHint === true));
r = await post('/mcp', { jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'scan', arguments: { query: 'water' } } });
j = await r.json();
ok('mcp tools/call', !j.result.isError && JSON.parse(j.result.content[0].text).data[0].url.startsWith('https://') && j.result.structuredContent.data);
r = await post('/mcp', { jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'vote', arguments: {} } });
ok('mcp unknown tool', (await r.json()).error.code === -32602);
r = await post('/mcp', { jsonrpc: '2.0', id: 6, method: 'tools/call', params: { name: 'scan', arguments: {} } }, null);
j = await r.json();
ok('mcp call without key is a tool error', j.result.isError === true && j.result.structuredContent.error.code === 'bad_key');
r = await post('/mcp', [{ jsonrpc: '2.0', id: 7, method: 'ping' }, { jsonrpc: '2.0', method: 'notifications/x' }]);
j = await r.json();
ok('mcp batch', Array.isArray(j) && j.length === 1 && j[0].id === 7);
r = await req('/mcp');
ok('mcp GET is 405', r.status === 405);
r = await post('/mcp', { jsonrpc: '2.0', id: 8, method: 'resources/list' });
ok('mcp unknown method', (await r.json()).error.code === -32601);
r = await req('', { method: 'OPTIONS' });
ok('CORS preflight', r.status === 200 && r.headers.get('access-control-allow-headers').includes('x-agent-key'));
fs.rmSync(out, { force: true });
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
