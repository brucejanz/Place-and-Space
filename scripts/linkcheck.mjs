// Checks every external host referenced by the extracted content and decides
// which links can be "updated" automatically. The site was last revised in
// 2006, so a large share of its links have rotted. The only reliable, non-
// guessing repair is to route a dead link to its Internet Archive snapshot.
//
// To stay safe we only auto-redirect hosts that are DEFINITIVELY gone (DNS does
// not resolve / connection refused). Hosts that merely return 404 on a path are
// reported for manual review but left pointing at the live host. Output:
//   * src/data/dead-hosts.json   — consumed by src/lib/links.js (-> Wayback)
//   * dead-links-report.md       — human-readable summary for the owner
//
// Usage: node scripts/linkcheck.mjs   (honours HTTPS_PROXY)

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CONTENT = path.join(ROOT, 'src', 'content', 'pages');

const CONCURRENCY = 24;
const TIMEOUT_MS = 9000;

// ---------------------------------------------------------------------------
// 1. Gather hosts -> {count, sampleUrl, pages:Set}
// ---------------------------------------------------------------------------
const hosts = new Map();
for (const file of fs.readdirSync(CONTENT)) {
  if (!file.endsWith('.html')) continue;
  const slug = file.replace(/\.html$/, '');
  const html = fs.readFileSync(path.join(CONTENT, file), 'utf8');
  for (const m of html.matchAll(/href="(https?:\/\/[^"]+)"/g)) {
    let host;
    try { host = new URL(m[1]).host.toLowerCase(); } catch { continue; }
    if (!hosts.has(host)) hosts.set(host, { count: 0, sample: m[1], pages: new Set() });
    const h = hosts.get(host);
    h.count++; h.pages.add(slug);
  }
}
const hostList = [...hosts.keys()];
console.log(`Checking ${hostList.length} unique hosts (${[...hosts.values()].reduce((a, h) => a + h.count, 0)} links)…`);

// ---------------------------------------------------------------------------
// 2. Probe each host's sample URL.
// ---------------------------------------------------------------------------
async function probe(url) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  try {
    let res;
    try {
      res = await fetch(url, { method: 'HEAD', redirect: 'follow', signal: ctrl.signal });
    } catch {
      res = await fetch(url, { method: 'GET', redirect: 'follow', signal: ctrl.signal });
    }
    clearTimeout(t);
    return { status: res.status };
  } catch (err) {
    clearTimeout(t);
    const msg = (err && err.cause && err.cause.code) || (err && err.code) || String(err && err.message || err);
    return { status: 0, error: String(msg) };
  }
}

// Error codes that mean the host is gone for good (safe to send to Wayback).
const DEAD_CODES = /ENOTFOUND|EAI_AGAIN|ECONNREFUSED|ENETUNREACH|EHOSTUNREACH|ECONNRESET|ERR_NAME_NOT_RESOLVED/i;

const results = [];
let i = 0;
async function worker() {
  while (i < hostList.length) {
    const idx = i++;
    const host = hostList[idx];
    const { sample } = hosts.get(host);
    const r = await probe(sample);
    let verdict;
    if (r.status >= 200 && r.status < 400) verdict = 'alive';
    else if (r.status === 401 || r.status === 403 || r.status === 405 || r.status === 429) verdict = 'alive'; // blocks HEAD but exists
    else if (r.status === 0 && DEAD_CODES.test(r.error || '')) verdict = 'dead';
    else if (r.status === 0) verdict = 'unknown'; // timeout / TLS / proxy hiccup — don't touch
    else if (r.status === 404 || r.status === 410) verdict = 'gone-path';
    else verdict = 'unknown';
    results.push({ host, verdict, ...r, count: hosts.get(host).count });
    if (results.length % 100 === 0) console.log(`  …${results.length}/${hostList.length}`);
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, worker));

// ---------------------------------------------------------------------------
// 3. Emit dead-hosts.json (definitively dead) + report.
// ---------------------------------------------------------------------------
const dead = results.filter((r) => r.verdict === 'dead').sort((a, b) => b.count - a.count);
const gonePath = results.filter((r) => r.verdict === 'gone-path').sort((a, b) => b.count - a.count);
const unknown = results.filter((r) => r.verdict === 'unknown');
const alive = results.filter((r) => r.verdict === 'alive');

fs.writeFileSync(
  path.join(ROOT, 'src', 'data', 'dead-hosts.json'),
  JSON.stringify(dead.map((d) => d.host), null, 2) + '\n',
);

const totalDeadLinks = dead.reduce((a, d) => a + d.count, 0);
let md = `# Dead-link report\n\n`;
md += `_Generated ${new Date().toISOString().slice(0, 10)} by \`npm run linkcheck\`._\n\n`;
md += `The site was last revised in 2006, so many external links have rotted. Hosts that no\n`;
md += `longer resolve are automatically redirected to their **Internet Archive (Wayback)**\n`;
md += `snapshot at build time (see \`src/data/dead-hosts.json\`, consumed by \`src/lib/links.js\`).\n`;
md += `The lists below are for the site owner to review.\n\n`;
md += `## Summary\n\n`;
md += `| Status | Hosts | Links |\n|---|---:|---:|\n`;
md += `| Alive | ${alive.length} | ${alive.reduce((a, d) => a + d.count, 0)} |\n`;
md += `| **Dead (→ auto-redirected to Wayback)** | ${dead.length} | ${totalDeadLinks} |\n`;
md += `| Live host but path 404/410 (review) | ${gonePath.length} | ${gonePath.reduce((a, d) => a + d.count, 0)} |\n`;
md += `| Unknown (timeout/TLS — left as-is) | ${unknown.length} | ${unknown.reduce((a, d) => a + d.count, 0)} |\n\n`;

md += `## Dead hosts auto-redirected to the Wayback Machine (${dead.length})\n\n`;
md += dead.length ? `| Host | Links | Probe |\n|---|---:|---|\n` +
  dead.map((d) => `| ${d.host} | ${d.count} | ${d.error || d.status} |`).join('\n') + '\n\n'
  : '_None._\n\n';

md += `## Live host, but the linked page is missing (404/410) — manual review (${gonePath.length})\n\n`;
md += gonePath.length ? `| Host | Links |\n|---|---:|\n` +
  gonePath.slice(0, 200).map((d) => `| ${d.host} | ${d.count} |`).join('\n') + '\n\n'
  : '_None._\n\n';

md += `## Unverified (timeout / TLS / proxy) — left pointing at the original URL (${unknown.length})\n\n`;
md += unknown.length ? unknown.slice(0, 100).map((d) => `- ${d.host} (${d.count})`).join('\n') + '\n'
  : '_None._\n';

fs.writeFileSync(path.join(ROOT, 'dead-links-report.md'), md);

console.log(`\nDone. alive=${alive.length} dead=${dead.length} gone-path=${gonePath.length} unknown=${unknown.length}`);
console.log(`Dead links auto-routed to Wayback: ${totalDeadLinks}`);
console.log(`Wrote src/data/dead-hosts.json and dead-links-report.md`);
