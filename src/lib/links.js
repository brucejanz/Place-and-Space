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
// What the December 2026 link check found for each outside link:
//   now   = the page's new address
//   copy  = the page is gone; this is a copy saved by the Internet Archive
//   gone  = the page is gone and no copy exists
//   check = the site blocked the checker or came up blank; link kept, copy offered beside it
// Links not listed were working and are left alone.
import linkResults from '../data/links.json';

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

const unescapeAttr = (s) => s.replace(/&#38;|&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const escapeAttr = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;');

// Applies the link check to the outside links in an HTML fragment.
function applyLinkResults(html) {
  return html.replace(/<a\b([^>]*?)href="([^"]*)"([^>]*)>([\s\S]*?)<\/a>/g, (whole, before, h, after, inner) => {
    let href = unescapeAttr(h);
    if (!isHttp(href)) return whole;
    if (href.startsWith(WAYBACK)) href = href.slice(WAYBACK.length);
    const [page, spot] = linkResults[href] ? [href] : href.split('#');
    const at = spot ? '#' + spot : '';
    const found = linkResults[page];
    if (!found) return whole;
    const icon = /<img/i.test(inner);
    const link = (to, extra = '') => `<a${before}href="${escapeAttr(to + at)}"${after}${extra}>${inner}</a>`;
    if (found.now) return link(found.now);
    if (found.copy) {
      const title = `Copy saved by the Internet Archive in ${found.copy.slice(28, 32)}. Original address: ${page}`;
      return link(found.copy, ` title="${escapeAttr(title)}"${icon ? '' : ' class="saved"'}`);
    }
    if (found.gone) {
      if (icon) return '<span class="gone">(abstract no longer available)</span>';
      const id = /\sid="([^"]*)"/.exec(before + after);
      return `<span${id ? ` id="${id[1]}"` : ''}>${inner}</span> <span class="gone">(no longer available)</span>${/\s$/.test(inner) ? ' ' : ''}`;
    }
    const label = inner.replace(/<[^>]+>/g, '').replace(/"/g, '&quot;').trim() || 'abstract';
    return `${link(page)}<a class="arch" href="${escapeAttr(found.check + at)}" title="Copy saved by the Internet Archive" aria-label="Archived copy of ${label}"></a>`;
  });
}

// Apply both rewrites across an HTML fragment string. Lightweight regex pass is
// sufficient here because the extracted markup is clean and well-formed.
export function rewriteHtml(html, { base, slugs }) {
  const rewritten = html
    .replace(/href="([^"]*)"/g, (_, h) => `href="${rewriteHref(h, { base, slugs })}"`)
    .replace(/href='([^']*)'/g, (_, h) => `href="${rewriteHref(h, { base, slugs })}"`)
    .replace(/src="([^"]*)"/g, (_, s) => `src="${rewriteSrc(s, { base })}"`);
  return applyLinkResults(rewritten);
}
