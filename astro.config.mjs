import { defineConfig } from 'astro/config';

// The site is designed to deploy to GitHub Pages at
// https://<user>.github.io/Place-and-Space/. Override `site`/`base` via env if
// you later move it to a custom domain (set BASE_PATH="/").
const base = process.env.BASE_PATH ?? '/Place-and-Space';

export default defineConfig({
  site: process.env.SITE_URL ?? 'https://brucejanz.github.io',
  base,
  trailingSlash: 'always',
  build: { format: 'directory' },
});
