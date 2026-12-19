import fs from 'node:fs';
import path from 'node:path';
import react from '@vitejs/plugin-react';
import { createServer } from 'vite';

const esc = (s) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * After the normal build, writes a ready-made HTML file for every public page (src/prerender.jsx),
 * a sitemap, and app.html: the empty shell served for every other address, so a shop opening
 * /dashboard never sees the home page flash by. app.html asks search engines to leave those
 * screens out. The host decides which file answers an address: public/.htaccess on Hostinger,
 * vercel.json on Vercel. A new public page must be added to vercel.json too.
 */
export default function prerender() {
  let config;
  return {
    name: 'osatech-prerender',
    apply: 'build',
    configResolved(c) { config = c; },
    async closeBundle() {
      const out = path.resolve(config.root, config.build.outDir);
      const shell = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
      const HEAD = /<!--seo-->[\s\S]*?<!--\/seo-->/;
      const ROOT = '<div id="root"></div>';
      if (!HEAD.test(shell) || !shell.includes(ROOT)) throw new Error('index.html lost its <!--seo--> block or #root');

      const server = await createServer({
        configFile: false, root: config.root, plugins: [react()], logLevel: 'error', appType: 'custom',
        server: { middlewareMode: true, hmr: false, ws: false }, optimizeDeps: { noDiscovery: true },
        resolve: { alias: { '@': path.resolve(config.root, 'src') } },
      });
      let pages;
      let site;
      try {
        pages = (await server.ssrLoadModule('/src/prerender.jsx')).pages();
        site = (await server.ssrLoadModule('/src/content/site.js')).SITE;
      } finally { await server.close(); }

      fs.writeFileSync(path.join(out, 'app.html'), shell.replace(HEAD, '<title>OsaTech POS</title>\n    <meta name="robots" content="noindex" />\n    <meta name="theme-color" content="#0b63b5" />'));

      for (const p of pages) {
        const url = site + p.path;
        const head = [
          `<title>${esc(p.title)}</title>`,
          `<meta name="description" content="${esc(p.description)}" />`,
          `<link rel="canonical" href="${url}" />`,
          '<meta name="robots" content="index, follow, max-image-preview:large" />',
          `<meta name="theme-color" content="${p.bg}" />`,
          '<meta property="og:type" content="website" />',
          '<meta property="og:site_name" content="OsaTech" />',
          '<meta property="og:locale" content="en_PK" />',
          `<meta property="og:title" content="${esc(p.title)}" />`,
          `<meta property="og:description" content="${esc(p.description)}" />`,
          `<meta property="og:url" content="${url}" />`,
          `<meta property="og:image" content="${site}${p.image}" />`,
          '<meta property="og:image:width" content="1200" />',
          '<meta property="og:image:height" content="630" />',
          '<meta name="twitter:card" content="summary_large_image" />',
          p.data && `<script type="application/ld+json">${JSON.stringify(p.data).replace(/</g, '\\u003c')}</script>`,
        ].filter(Boolean).join('\n    ');
        // a shop that is already signed in is about to be sent to its dashboard: show nothing first
        const signedIn = p.path === '/' ? '<script>try{if(localStorage.getItem("shop_session"))document.getElementById("root").textContent=""}catch(e){}</script>' : '';
        const page = shell.replace(HEAD, () => head).replace(ROOT, () => `<div id="root">${p.body}</div>${signedIn}`);
        fs.writeFileSync(path.join(out, p.path === '/' ? 'index.html' : `${p.path.slice(1)}.html`), page);
      }

      const today = new Date().toISOString().slice(0, 10);
      fs.writeFileSync(path.join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${pages.map(p => `  <url><loc>${site}${p.path}</loc><lastmod>${today}</lastmod></url>`).join('\n')}\n</urlset>\n`);
      config.logger.info(`prerendered ${pages.length} pages`);
    },
  };
}
