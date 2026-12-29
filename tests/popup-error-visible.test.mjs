import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const block = html.slice(html.indexOf('/* EMAIL POPUP:'), html.indexOf('</script>', html.indexOf('/* EMAIL POPUP:')));

test('popup: thank-you only after HTTP ok and ok:true; failure keeps the form and shows an error', () => {
  assert.match(block, /if\(!x\.ok \|\| !x\.d \|\| x\.d\.ok!==true\)\{ klpopFail\(\); return; \}/);
  assert.match(block, /\.catch\(klpopFail\)/);
  assert.match(block, /btn\.disabled=false;/);
  // the thank-you reveal sits after the failure guard, never inside klpopFail
  const fail = block.slice(block.indexOf('function klpopFail'), block.indexOf('var er0='));
  assert.doesNotMatch(fail, /klpopThanks/);
});
test('popup: error element exists, hidden by default, announced as alert', () => {
  assert.match(html, /<div class="klpop-err" id="klpopErr" role="alert" style="display:none;/);
});

// api/subscribe.js: error statuses the popup now reacts to
const { default: handler } = await import('../api/subscribe.js');
function run(body, fetchImpl, env = { OPS_SUPABASE_URL: 'http://x.test', OPS_SUPABASE_SERVICE_KEY: 'k' }) {
  const saved = { f: globalThis.fetch, u: process.env.OPS_SUPABASE_URL, k: process.env.OPS_SUPABASE_SERVICE_KEY };
  globalThis.fetch = fetchImpl;
  if (env.OPS_SUPABASE_URL) process.env.OPS_SUPABASE_URL = env.OPS_SUPABASE_URL; else delete process.env.OPS_SUPABASE_URL;
  if (env.OPS_SUPABASE_SERVICE_KEY) process.env.OPS_SUPABASE_SERVICE_KEY = env.OPS_SUPABASE_SERVICE_KEY; else delete process.env.OPS_SUPABASE_SERVICE_KEY;
  const res = { h: {}, code: 0, out: null, setHeader(k, v) { this.h[k] = v; }, status(c) { this.code = c; return this; }, json(o) { this.out = o; return this; }, end() { return this; } };
  const req = { method: 'POST', headers: { 'x-forwarded-for': 't' + Math.random() }, body };
  return handler(req, res).then(() => { globalThis.fetch = saved.f; process.env.OPS_SUPABASE_URL = saved.u; process.env.OPS_SUPABASE_SERVICE_KEY = saved.k; return res; });
}
test('subscribe: db error -> 500 ok:false; success -> 200 ok:true; missing env -> 500', async () => {
  const bad = await run({ email: 'a@b.test' }, async () => ({ ok: false, status: 500, text: async () => 'boom' }));
  assert.equal(bad.code, 500); assert.equal(bad.out.ok, false);
  const good = await run({ email: 'a@b.test' }, async () => ({ ok: true, status: 201 }));
  assert.equal(good.code, 200); assert.equal(good.out.ok, true);
  const noenv = await run({ email: 'a@b.test' }, async () => ({ ok: true }), {});
  assert.equal(noenv.code, 500);
});
