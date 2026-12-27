// One-off extractor: converts the legacy Visual Page 2.0 HTML (HTML 3.2,
// table-layout, <FONT> soup, Windows-1252) into clean semantic HTML fragments
// plus a structured pages.json that drives the new site's navigation.
//
// Strategy is SUBTRACTIVE: keep all real content, strip only known chrome
// (banner wordmark, the "Table of Contents" nav column, the embedded Atomz
// search form, decorative single-letter tables, and the trailing author /
// "Page Location" boilerplate). This is lossless for the scholarly content.

import * as cheerio from 'cheerio';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const LEGACY = path.join(ROOT, 'legacy');
const OUT_CONTENT = path.join(ROOT, 'src', 'content', 'pages');
const OUT_DATA = path.join(ROOT, 'src', 'data');

fs.mkdirSync(OUT_CONTENT, { recursive: true });
fs.mkdirSync(OUT_DATA, { recursive: true });

// ---------------------------------------------------------------------------
// Site map: the four colour-coded clusters from the original home grid, in the
// original order, plus the meta/about pages. Slugs are the legacy basenames so
// existing deep links (e.g. philosophy#Casey) keep working.
// ---------------------------------------------------------------------------
const CLUSTERS = [
  {
    id: 'disciplines',
    title: 'By Discipline',
    blurb: 'Place resources organised by their disciplinary home or origin.',
    pages: [
      'anthro', 'appliedsciences', 'architecture', 'art', 'biology',
      'cultstudies', 'education', 'gender', 'geography', 'history',
      'literature', 'maps', 'philosophy', 'physics', 'planning',
      'politics', 'psychology', 'religion', 'sociology', 'virtual',
    ],
  },
  {
    id: 'themes',
    title: 'Related Terms & Themes',
    blurb: 'Place as manifest through related concepts and the terms it contrasts with.',
    pages: [
      'places', 'geniusloci', 'placesense', 'home', 'embodiment',
      'landscape', 'gardens', 'travel', 'borders', 'chorography',
      'wilderness', 'nonplaces', 'lossplace', 'constructed', 'utopias',
      'anxieties', 'space', 'globalization',
    ],
  },
  {
    id: 'synoptic',
    title: 'All… (Collected Resources)',
    blurb: 'Synoptic lists gathering one kind of resource from across the whole site.',
    pages: [
      'conferences', 'journals', 'onlinedocsa-g', 'onlinedocsh-p',
      'onlinedocsq-z', 'centres', 'bibliographies', 'courses',
      'homepages', 'email',
    ],
  },
  {
    id: 'about',
    title: 'About This Project',
    blurb: 'Orientation, purpose, contributors and reviews.',
    pages: [
      'readfirst', 'websites', 'acknowledgements', 'professors',
      'reviews', 'myresearch', 'annotations',
    ],
  },
];

// Human-readable titles (cleaned) keyed by slug, used for nav labels. Falls
// back to the extracted <title>/heading when not listed here.
const NAV_LABELS = {
  anthro: 'Anthropology & Archaeology',
  appliedsciences: 'Applied Sciences & Technology',
  architecture: 'Architecture',
  art: 'Art, Art History & Design',
  biology: 'Biology & Animal Science',
  cultstudies: 'Cultural Studies, Media, Race & Postcolonial',
  education: 'Education',
  gender: 'Gender, Feminism & Queer Theory',
  geography: 'Geography, Environment & Ecology',
  history: 'History & Folklore',
  literature: 'Literature & Linguistics',
  maps: 'Maps & Cartography',
  philosophy: 'Philosophy',
  physics: 'Physics',
  planning: 'Planning, Development & Urban Theory',
  politics: 'Political & Area Studies',
  psychology: 'Psychology & Medicine',
  religion: 'Religious Studies, Theology & Spirituality',
  sociology: 'Sociology & Social Sciences',
  virtual: 'Virtual Places, Cyberspace & Presence',
  places: 'Place & Specific Places',
  geniusloci: 'Genius Loci, Spirit of Place',
  placesense: 'A Sense of Place & Related Terms',
  home: 'Home, House & Homelessness',
  embodiment: 'Embodiment',
  landscape: 'Landscape',
  gardens: 'Gardens & Parks',
  travel: 'Movement, Travel, Tourism, Migration & Pilgrimage',
  borders: 'Borders, Edges & Liminality',
  chorography: 'Chorography & Regions',
  wilderness: 'Wilderness',
  nonplaces: 'Non-Places & Placelessness',
  lossplace: 'Loss & Decay of Place',
  constructed: 'Constructed, Simulated & Imaginary Places',
  utopias: 'Utopias & Dystopias',
  anxieties: 'Platial Anxieties',
  space: 'Space',
  globalization: 'Globalization & Glocalization',
  conferences: 'Conferences & Calls for Papers',
  journals: 'Journals',
  'onlinedocsa-g': 'On-line Documents A–G',
  'onlinedocsh-p': 'On-line Documents H–P',
  'onlinedocsq-z': 'On-line Documents Q–Z',
  centres: 'Centres & Societies',
  bibliographies: 'Bibliographies & Search Engines',
  courses: 'Courses & Programs',
  homepages: 'Home Pages',
  email: 'Email Lists',
  readfirst: 'What Should I Read First?',
  websites: 'General Websites & Resources on Place',
  acknowledgements: 'Acknowledgements',
  professors: 'Contribute Entries & Annotations',
  reviews: 'Site Reviews',
  myresearch: 'Why I Did All This',
  annotations: 'Annotations',
};

// Calls for papers hosted on the original site itself. They are linked from the
// Conferences page rather than the navigation, so they get a page but no menu entry.
const HOSTED = [
  { slug: 'otbconf', file: 'Otbconf.htm', heading: 'Doing, Thinking, Feeling Home: The Mental Geography of Residential Environments' },
  { slug: 'cosmoplace', file: 'cosmoplace.htm', heading: 'Cosmopolitanism and Place: The Designs of Resistance' },
  { slug: 'embodenvcfp', file: 'embodenvcfp.htm', heading: 'Embodiment and Environment' },
  { slug: 'symbolicmeanings', file: 'symbolicmeanings.htm', heading: 'Symbolic Meanings of Spaces/Places' },
];

// Slugs that exist on the original home grid but have no content yet.
const OMIT = new Set(['music']);

// ---------------------------------------------------------------------------
// Cleaning helpers
// ---------------------------------------------------------------------------

// Mojibake repair: the files are Windows-1252 but were partly mangled. We read
// them as latin1/cp1252 via Buffer so smart punctuation survives; this map
// fixes the stray replacement characters that already exist in the source.
function fixText(s) {
  return s
    .replace(/|’|�(?=[a-z])/gi, '’') // right single quote / apostrophe
    .replace(//g, '‘')
    .replace(//g, '“')
    .replace(//g, '”')
    .replace(//g, '–')
    .replace(//g, '—')
    .replace(//g, '…')
    .replace(/ /g, ' ');
}

function readLegacy(file) {
  // Decode as windows-1252 so original curly quotes / dashes are preserved.
  const buf = fs.readFileSync(path.join(LEGACY, file));
  return new TextDecoder('windows-1252').decode(buf);
}

const KEEP_TAGS = new Set([
  'p', 'br', 'hr', 'a', 'b', 'strong', 'i', 'em', 'u', 'sup', 'sub',
  'ol', 'ul', 'li', 'blockquote', 'h2', 'h3', 'h4', 'h5',
  'img', 'div', 'span',
]);

function isChromeTitle(t) {
  const x = t.toLowerCase();
  return x.includes('table of contents') || x === 'site author' ||
    x.includes('page location') || x.includes('search the');
}

function cleanPage(slug, html, { keepHeading = false } = {}) {
  const doc = cheerio.load(html, { decodeEntities: false });

  const $ = doc;

  // 0. Drop document head / scripting / styling and the search widgets, plus the
  //    now-orphaned "Search the … Website" prompt label that wrapped them.
  $('head, script, style, meta, title, link').remove();
  $('input, select, button').remove();
  $('b, p, font, td, div').each((_, el) => {
    const t = $(el).text().replace(/\s+/g, ' ').trim();
    if (/^Search the .*Website$/i.test(t)) $(el).remove();
  });

  // 1. Remove the navigation menu STRUCTURALLY (width/nesting independent). The
  //    nav is the one <table> that links to a quorum of the category pages.
  //    Removing it also removes the nested decorative single-letter tables and
  //    the "Table of Contents" header, on every page, whether the nav sits in a
  //    sibling cell or is nested inside the content cell's wrapper.
  const NAV_SIGNATURE = ['anthro', 'philosophy', 'geography', 'sociology',
    'conferences', 'journals', 'email', 'centres', 'wilderness', 'globalization'];
  const navHits = ($el) => {
    const hrefs = $el.find('a[href]').map((_, a) => ($(a).attr('href') || '')).get().join(' ');
    let hits = 0;
    for (const s of NAV_SIGNATURE) if (new RegExp(`\\b${s}(\\.htm)?\\b`).test(hrefs)) hits++;
    return hits;
  };
  // Collect tables matching the nav signature, then remove only the INNERMOST
  // ones (no matching descendant table) so the outer page-layout wrapper — which
  // also contains the nav's links — is never removed along with the content.
  const navMatches = $('table').toArray().filter((el) => navHits($(el)) >= 6);
  for (const el of navMatches) {
    const hasMatchingDescendant = $(el).find('table').toArray().some((t) => navHits($(t)) >= 6);
    if (!hasMatchingDescendant) $(el).remove();
  }

  // 2. Remove the banner wordmark table (the spaced-out "R e s e a r c h …").
  $('table').each((_, el) => {
    const txt = $(el).text().replace(/\s+/g, ' ');
    if (/R\s*e\s*s\s*e\s*a\s*r\s*c\s*h .*P\s*l\s*a\s*c\s*e/i.test(txt) && txt.length < 120) $(el).remove();
  });

  // 3. Remove the trailing "Site Author" contact box wherever it sits.
  $('table, td, p, div').each((_, el) => {
    const t = $(el).text().replace(/\s+/g, ' ').trim();
    if (/^site author\b/i.test(t) && $(el).find('a').length <= 6 && t.length < 200) $(el).remove();
  });

  // 4. Remove decorative single-letter / empty cells left behind (vertical
  //    "P L A C E" spellouts) and any now-empty layout tables.
  $('td').each((_, el) => {
    const t = $(el).text().replace(/ |\s/g, '');
    if (t.length <= 1) $(el).find('table').remove();
  });

  // 5. Drop "Page Location:" paragraphs and "Last revised / Site Launched" cruft.
  $('p, h2, h3, h4, b, font, td').each((_, el) => {
    const t = $(el).text().replace(/\s+/g, ' ').trim();
    if (/^Page Location:/i.test(t) || /^Updated\b/i.test(t) && t.length < 30) {
      // handled below for dates; just remove page-location lines here
    }
    if (/^Page Location:/i.test(t)) $(el).remove();
  });

  // 6. Unwrap all <font> tags (keep their text/children).
  $('font').each((_, el) => $(el).replaceWith($(el).contents()));

  // 7. Capture the page's own title heading (the first heading in the content,
  //    h2 or h3) so the layout can render it as the single <h1>. Remove it from
  //    the body to avoid duplicating the title. Short first headings (e.g. a
  //    "Websites" section) are treated as real content, not a title.
  let heading = '';
  const firstHeading = $('h2, h3, h4').first();
  if (!keepHeading && firstHeading.length && firstHeading.text().replace(/\s+/g, ' ').trim().length >= 12) {
    heading = firstHeading.text();
    firstHeading.remove();
  }

  // 8. Convert the main layout: pull the content out of its table cell. After
  //    removing nav + banner, the remaining meaningful content sits in one or
  //    more <td>s. Unwrap every remaining table/tr/td/center into block flow.
  // Preserve right-floated quote tables as blockquotes first.
  $('table').each((_, el) => {
    const $el = $(el);
    const txt = $el.text().replace(/\s+/g, ' ').trim();
    if (!txt) { $el.remove(); return; }
    // A small single-column table with prose = a pull-quote box.
    if ($el.find('td').length <= 3 && txt.length < 600 && $el.find('a').length <= 2) {
      const bq = $('<blockquote class="pullquote"></blockquote>');
      bq.append($el.find('p').length ? $el.find('p').clone() : $('<p></p>').text(txt));
      $el.replaceWith(bq);
    } else {
      // layout table: unwrap to its cell contents in document order
      const frag = $('<div></div>');
      $el.find('td').each((_, td) => frag.append($(td).contents().clone()));
      $el.replaceWith(frag.contents());
    }
  });
  $('center').each((_, el) => $(el).replaceWith($(el).contents()));

  // 9. Strip all presentational attributes everywhere.
  $('*').each((_, el) => {
    if (el.type !== 'tag') return;
    for (const attr of Object.keys(el.attribs || {})) {
      const keep = (el.name === 'a' && (attr === 'href' || attr === 'name' || attr === 'id')) ||
        (el.name === 'img' && (attr === 'src' || attr === 'alt'));
      if (!keep) $(el).removeAttr(attr);
    }
    // Named anchors -> id (keep deep-link targets working).
    if (el.name === 'a' && el.attribs && el.attribs.name && !el.attribs.id) {
      $(el).attr('id', el.attribs.name);
    }
  });

  // 10. Drop tags we don't keep (unwrap), and remove the captured heading node
  //     (the layout renders the title from JSON instead, avoiding duplication).
  $('h2').each((_, el) => { // demote any remaining H2 -> H3; the layout owns the H1
    el.tagName = 'h3';
  });
  const STRUCTURAL = new Set(['html', 'body', 'head']);
  $('*').each((_, el) => {
    if (el.type === 'tag' && !KEEP_TAGS.has(el.name) && !STRUCTURAL.has(el.name)) {
      $(el).replaceWith($(el).contents());
    }
  });

  // 10b. Give the legacy indicator icons meaningful alt text (they flagged that
  //      an abstract / annotation was available); mark any other icon decorative.
  $('img').each((_, el) => {
    const src = ($(el).attr('src') || '').toLowerCase();
    if (!$(el).attr('alt')) {
      if (src.includes('book01')) $(el).attr('alt', 'Abstract available');
      else if (src.includes('annbutton')) $(el).attr('alt', 'Annotations available');
      else $(el).attr('alt', '');
    }
  });

  // 11a. The source's HTML 3.2 never closed <p> tags, so the parser nested them
  //      (<p><p><p><b>…). Flatten any <p>/<div> that directly contains a block
  //      element by unwrapping it, repeatedly, until the structure is valid.
  const BLOCK = 'p, div, ol, ul, blockquote, h2, h3, h4, h5, hr';
  for (let pass = 0; pass < 6; pass++) {
    let changed = false;
    $('p, div').each((_, el) => {
      if ($(el).children(BLOCK).length > 0) { $(el).replaceWith($(el).contents()); changed = true; }
    });
    if (!changed) break;
  }

  // 11b. Collapse empty paragraphs / stray nbsp, tidy whitespace.
  $('p, div, b, i, blockquote').each((_, el) => {
    const t = $(el).text().replace(/ |\s/g, '');
    if (t === '' && $(el).find('img, hr, br').length === 0) $(el).remove();
  });

  let out = $('body').html() || $.root().html() || '';
  out = fixText(out)
    .replace(/\s+\n/g, '\n')
    .replace(/(<br\s*\/?>(\s| )*){3,}/gi, '<br><br>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  // Extract an "updated" date if present in the source for metadata.
  const dateMatch = fixText(html).match(/Updated\s*:?\s*([A-Za-z]+\.?\s*\d{1,2},?\s*\d{4}|\d{1,2}\s*[A-Za-z]+\s*\d{4})/i);

  return { html: out, heading: fixText(heading).replace(/\s+/g, ' ').trim(), updated: dateMatch ? dateMatch[1] : null };
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------
const manifest = { clusters: [], pages: {} };
let count = 0;

for (const cluster of CLUSTERS) {
  const clusterOut = { id: cluster.id, title: cluster.title, blurb: cluster.blurb, pages: [] };
  for (const slug of cluster.pages) {
    if (OMIT.has(slug)) continue;
    const file = `${slug}.htm`;
    if (!fs.existsSync(path.join(LEGACY, file))) {
      console.warn(`! missing legacy file: ${file}`);
      continue;
    }
    const raw = readLegacy(file);
    const { html, heading, updated } = cleanPage(slug, raw);
    fs.writeFileSync(path.join(OUT_CONTENT, `${slug}.html`), html + '\n', 'utf8');
    const label = NAV_LABELS[slug] || heading || slug;
    manifest.pages[slug] = { slug, label, heading: heading || label, updated, cluster: cluster.id };
    clusterOut.pages.push(slug);
    count++;
    console.log(`  ${slug.padEnd(18)} ${String(html.length).padStart(7)} bytes  "${(heading || label).slice(0, 40)}"`);
  }
  manifest.clusters.push(clusterOut);
}

for (const { slug, file, heading } of HOSTED) {
  // These pages use <h1> freely; demote it so the layout keeps the only <h1>.
  const raw = readLegacy(file).replace(/<(\/?)h1\b/gi, '<$1h2');
  const { html } = cleanPage(slug, raw, { keepHeading: true });
  fs.writeFileSync(path.join(OUT_CONTENT, `${slug}.html`), html + '\n', 'utf8');
  manifest.pages[slug] = { slug, label: heading, heading, updated: null, cluster: 'synoptic', hosted: true };
  count++;
}

fs.writeFileSync(path.join(OUT_DATA, 'pages.json'), JSON.stringify(manifest, null, 2), 'utf8');
console.log(`\nExtracted ${count} pages -> src/content/pages/, manifest -> src/data/pages.json`);
