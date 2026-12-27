// Rewrites links inside the extracted legacy content at render time:
//   * internal page links  (foo.htm, foo.htm#x, foo, foo#x)  -> clean routes
//   * local asset links    (book01.gif, claimingspace.pdf)    -> /legacy-assets/
//   * dead legacy host      (pegasus.cc.ucf.edu/~janzb/…)     -> Wayback snapshot
//   * <img src> for the abstract / annotation icons           -> /legacy-assets/
//
// The set of valid internal slugs is passed in so we only treat a bare
// "borders" as an internal link when it really is one (fixing the original
// extension-less broken links), and leave genuine external links alone.

import deadHosts from '../data/dead-hosts.json';

const ASSET_RE = /\.(gif|jpe?g|png|pdf|ico)$/i;

// Hosts known to be gone for good: Bruce Janz's retired UCF "pegasus" faculty
// host plus any host flagged dead by `npm run linkcheck` (dead-hosts.json).
// Links to these are routed through the Internet Archive so they still resolve.
const DEAD_HOST_SET = new Set(['pegasus.cc.ucf.edu', ...deadHosts]);

const WAYBACK = 'https://web.archive.org/web/2006/';
// Original location of the site, used to revive links to pages that lived there
// but were never included in this repository (e.g. the abstract files).
const LEGACY_BASE = 'http://pegasus.cc.ucf.edu/~janzb/place/';

function isHttp(href) {
  return /^https?:\/\//i.test(href);
}

export function rewriteHref(href, { base, slugs }) {
  if (!href) return href;
  const raw = href.trim();

  // Anchors, mailto, tel: leave untouched.
  if (raw.startsWith('#') || /^(mailto:|tel:|javascript:)/i.test(raw)) return raw;

  if (isHttp(raw)) {
    // Dead host -> Wayback Machine snapshot.
    let host = '';
    try { host = new URL(raw).host.toLowerCase(); } catch { /* malformed */ }
    if (host && DEAD_HOST_SET.has(host)) return WAYBACK + raw;
    return raw; // other external links preserved as-is
  }

  // Local asset (image, pdf, icon).
  if (ASSET_RE.test(raw)) {
    const clean = raw.replace(/^\.?\//, '');
    return `${base}/legacy-assets/${clean}`;
  }

  // Internal page link: split off any #anchor, strip .htm, validate slug.
  const [path, ...hashParts] = raw.split('#');
  const hash = hashParts.length ? '#' + hashParts.join('#') : '';
  let slug = path.replace(/\.html?$/i, '').replace(/^\.?\//, '').replace(/\/$/, '');

  if (slug === '' && hash) return hash; // same-page anchor written as "#x" lost its #
  if (slug === 'index' || slug === 'home') {
    // home.html was the old main page; index/home -> site root.
    return `${base}/${hash}`;
  }
  if (slugs.has(slug)) return `${base}/${slug}/${hash}`;
  // The original server ignored case (e.g. OTBconf.htm).
  if (slugs.has(slug.toLowerCase())) return `${base}/${slug.toLowerCase()}/${hash}`;

  // Unknown internal target: these are pages that lived on the original server
  // but were never part of this repository — chiefly the individual abstract /
  // annotation files (e.g. ab017622.html, d140463.html) referenced by the
  // "abstract available" icons. Revive them via the Internet Archive snapshot of
  // the original site location rather than 404-ing in-site.
  const original = path.replace(/^\.?\//, '');
  return WAYBACK + LEGACY_BASE + original + hash;
}

export function rewriteSrc(src, { base }) {
  if (!src) return src;
  const raw = src.trim();
  if (isHttp(raw) || raw.startsWith('data:')) return raw;
  const clean = raw.replace(/^\.\.?\//, '').replace(/^\//, '');
  return `${base}/legacy-assets/${clean.split('/').pop()}`;
}

// Apply both rewrites across an HTML fragment string. Lightweight regex pass is
// sufficient here because the extracted markup is clean and well-formed.
export function rewriteHtml(html, { base, slugs }) {
  return html
    .replace(/href="([^"]*)"/g, (_, h) => `href="${rewriteHref(h, { base, slugs })}"`)
    .replace(/href='([^']*)'/g, (_, h) => `href="${rewriteHref(h, { base, slugs })}"`)
    .replace(/src="([^"]*)"/g, (_, s) => `src="${rewriteSrc(s, { base })}"`);
}
