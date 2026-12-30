# Research on Place &amp; Space

A modern, accessible, responsive rebuild of **Research on Place &amp; Space** — a
cross-disciplinary bibliography portal on the concept of *place* (and *space*),
originally compiled by **Bruce B. Janz**, Professor of Humanities in the
Department of Philosophy at the University of Central Florida.

The original site was hand-built in Visual Page 2.0 (HTML 3.2, table layout,
`<font>` tags, Windows-1252). Most pages were last updated 2005–2007. This
rebuild preserves the original scholarly content and intent while replacing the
presentation with a semantic, mobile-friendly, WCAG&nbsp;2.1&nbsp;AA-minded
static site built with [Astro](https://astro.build).

## What was preserved

- **All bibliography content**, entry wording, citations, and author attribution.
- **Deep links**: every author anchor (e.g. `…/philosophy/#Casey`) still works.
- The site's identity — the wordmark, warm parchment palette, deep "Pegasus" blue
  and maroon accents — refreshed for legibility.
- The original concept/purpose prose and the Albert Einstein epigraph.
- The site owner's contribution invitation and usage/credit notice.

## What changed

- Table layout → responsive semantic HTML with landmarks, skip link, focus states,
  and colour that is never the only signal.
- Encoding repaired (Windows-1252 → UTF-8; smart quotes/dashes restored).
- The defunct Atomz search box → static client-side search ([Pagefind](https://pagefind.app)).
  Browsing stays primary, in keeping with the original author's stated preference.
- Internal links rewritten to clean routes; broken extension-less links fixed.
- **Dead links updated**: links to hosts that no longer resolve (including the
  retired `pegasus.cc.ucf.edu` faculty host) are routed to their
  [Internet Archive](https://web.archive.org) snapshot. See
  [`dead-links-report.md`](./dead-links-report.md).
- The empty `music.htm` page is omitted from navigation.

## December 2026 link check

Every outside link was tested in December 2026. `src/data/links.json` records the
result for each one that needed a change: its new address (`now`), a saved Internet
Archive copy (`copy`), neither (`gone`), or a link left alone because the site blocked
the checker (`check`, with a saved copy to offer beside it). `src/lib/links.js` applies
it at build time, and it takes priority over the older `dead-hosts.json`.

## Project structure

```
legacy/                 Untouched original .htm/.html, images and PDF (source of truth)
scripts/extract.mjs     One-off: legacy HTML → clean fragments + pages.json
scripts/linkcheck.mjs   Probes external hosts; writes dead-hosts.json + dead-links-report.md
src/
  content/pages/*.html  Cleaned, semantic content fragment per page (generated)
  data/pages.json       Site map (4 clusters) + per-page metadata (generated)
  data/dead-hosts.json  Hosts auto-redirected to the Wayback Machine (generated)
  lib/links.js          Link/asset rewriting (internal routes, assets, Wayback)
  layouts/ components/   Astro shell, header, footer
  pages/index.astro     Landing page (replaces the original table grid)
  pages/[slug].astro    Content page template (sidebar nav, jump list, content)
  styles/global.css     Design system (responsive, light/dark, AA contrast)
public/legacy-assets/   Images + claimingspace.pdf referenced by the content
```

## Develop

```bash
npm install
npm run extract     # regenerate content fragments + pages.json from legacy/
npm run dev         # local dev server
npm run build       # static build to dist/ + Pagefind search index
npm run preview     # preview the production build
npm run linkcheck   # re-probe external hosts; refresh the dead-link report
```

> Search is generated at build time, so it is active in `npm run preview`/production
> but not in `npm run dev`.

## Updating content

Edit the legacy source under `legacy/` (or the generated fragment in
`src/content/pages/`) and re-run `npm run extract` followed by `npm run build`.
To add a page to the navigation, add its slug to the appropriate cluster in
`scripts/extract.mjs` (`CLUSTERS`) and give it a label in `NAV_LABELS`.

## Deploy

Pushing to `main` builds and deploys to GitHub Pages via
`.github/workflows/deploy.yml`. The site base path defaults to `/Place-and-Space`;
for a custom domain, set `BASE_PATH=/` (and `SITE_URL`) when building.
