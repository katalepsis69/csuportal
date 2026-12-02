/**
 * First-load payload audit: counts the JS/CSS a browser must download before
 * a route becomes interactive. Run against a built app on :3000.
 *
 * Usage: node scripts/bundle-report.mjs [--base=http://localhost:3000]
 */
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import zlib from 'node:zlib';

for (const line of existsSync('.env.local') ? readFileSync('.env.local', 'utf8').split('\n') : []) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
}

const SB = process.env.NEXT_PUBLIC_SUPABASE_URL;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const BASE = (process.argv.find((a) => a.startsWith('--base=')) ?? '--base=http://localhost:3000').split('=')[1];
const ref = new URL(SB).hostname.split('.')[0];

const ROUTES = ['/login', '/student', '/faculty', '/dean', '/reports', '/admin', '/settings'];

async function cookie() {
  const r = await fetch(`${SB}/auth/v1/token?grant_type=password`, {
    method: 'POST',
    headers: { apikey: ANON, 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'dean@cetc.test', password: 'eval1234' }),
  });
  const s = await r.json();
  const payload = Buffer.from(
    JSON.stringify({
      access_token: s.access_token,
      token_type: s.token_type,
      expires_in: s.expires_in,
      expires_at: s.expires_at,
      refresh_token: s.refresh_token,
      user: s.user,
    }),
  ).toString('base64url');
  return `sb-${ref}-auth-token=base64-${payload}`;
}

function sizeOf(urlPath) {
  const local = '.next/' + urlPath.replace(/^\/_next\//, '');
  try {
    const buf = readFileSync(local);
    return { raw: buf.length, gz: zlib.gzipSync(buf).length };
  } catch {
    return { raw: 0, gz: 0 };
  }
}

const ck = await cookie();
const rows = [];
// --chunks=PATH dumps the per-chunk breakdown so a size delta can be traced to
// the exact chunk that grew, instead of guessing which import caused it.
const chunkDump = process.argv.find((a) => a.startsWith('--chunks='))?.split('=')[1];
const dumps = [];
for (const path of ROUTES) {
  const res = await fetch(BASE + path, { headers: { cookie: ck } });
  const html = await res.text();
  const scripts = [...new Set([...html.matchAll(/src="(\/_next\/static\/chunks\/[^"]+\.js)"/g)].map((m) => m[1]))];
  const sheets = [...new Set([...html.matchAll(/rel="stylesheet"[^>]*href="(\/_next\/[^"]+\.css)"/g)].map((m) => m[1]))];
  const sum = (list) =>
    list.reduce((a, p) => {
      const s = sizeOf(p);
      return { raw: a.raw + s.raw, gz: a.gz + s.gz };
    }, { raw: 0, gz: 0 });
  const js = sum(scripts);
  const css = sum(sheets);
  const missing = scripts.filter((p) => sizeOf(p).raw === 0);
  rows.push({
    route: path,
    scripts: scripts.length,
    js_raw_KB: Math.round(js.raw / 1024),
    js_gz_KB: Math.round(js.gz / 1024),
    css_gz_KB: Math.round(css.gz / 1024),
    html_KB: Math.round(html.length / 1024),
    total_gz_KB: Math.round((js.gz + css.gz) / 1024),
    unread_chunks: missing.length,
  });
  if (chunkDump) {
    dumps.push({
      route: path,
      chunks: scripts.map((p) => ({ file: p.split('/').pop(), raw: sizeOf(p).raw, gz: sizeOf(p).gz })),
    });
  }
  void statSync;
}

console.table(rows);
const unread = rows.reduce((n, r) => n + r.unread_chunks, 0);
if (unread) console.warn(`WARNING ${unread} referenced chunk(s) were not found on disk - totals undercount. Is the running server the current build?`);
if (chunkDump) {
  writeFileSync(chunkDump, JSON.stringify(dumps, null, 1));
  console.log(`chunk breakdown written to ${chunkDump}`);
}

console.table(rows);
const worst = rows.reduce((a, b) => (b.total_gz_KB > a.total_gz_KB ? b : a));
console.log(`heaviest first load: ${worst.route} at ${worst.total_gz_KB}KB gz (${worst.scripts} scripts)`);
