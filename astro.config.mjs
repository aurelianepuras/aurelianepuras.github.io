// @ts-check
import { defineConfig } from 'astro/config';
import tailwind from '@astrojs/tailwind';
import react from '@astrojs/react';
import markdoc from '@astrojs/markdoc';
import keystatic from '@keystatic/astro';
import sitemap from '@astrojs/sitemap';
import { readFileSync, writeFileSync, existsSync, readdirSync } from 'fs';
import { join } from 'path';


// Data fiecărui articol (din câmpul „date”), ca harta site-ului să-i spună lui Google ce e nou
/** @returns {Record<string, Date>} */
function blogDates() {
  const dir = join(process.cwd(), 'src', 'content', 'blog');
  /** @type {Record<string, Date>} */
  const dates = {};
  if (!existsSync(dir)) return dates;
  for (const slug of readdirSync(dir)) {
    const file = join(dir, slug, 'index.mdoc');
    if (!existsSync(file)) continue;
    const m = readFileSync(file, 'utf8').match(/^date:\s*['"]?([^'"\n]+)/m);
    const d = m ? new Date(m[1]) : null;
    if (d && !isNaN(d.getTime())) dates[slug] = d;
  }
  return dates;
}
const BLOG_DATES = blogDates();
const NEWEST_POST = Object.values(BLOG_DATES).sort((a, b) => b.getTime() - a.getTime())[0];

// Detectăm mediul pentru a NU încărca Keystatic în producție
const isProduction = process.env.NODE_ENV === 'production';

export default defineConfig({
  // URL-ul canonic principal al site-ului
  // Rămâne GitHub Pages ca fallback stabil
  site: 'https://aurelianepuras.github.io/',

  integrations: [
    tailwind(),
    react(),
   // ⚠️ Atenție: allowHTML: true permite HTML arbitrar în conținut Markdoc.
   // Folosește-l doar dacă sursele de conținut sunt de încredere, altfel există risc de XSS.
   markdoc({ allowHTML: true }),

    // Keystatic este activ DOAR în development
    // În producție este exclus complet
    ...(!isProduction ? [keystatic()] : []),

    // Paginile legale nu au ce căuta în harta site-ului trimisă la Google
    sitemap({
      filter: (page) => !/\/(confidentialitate|cookies)\/$/.test(page),
      serialize(item) {
        const m = item.url.match(/\/blog\/([^/]+)\/$/);
        if (m && BLOG_DATES[m[1]]) item.lastmod = BLOG_DATES[m[1]].toISOString();
        else if (/^\/(blog\/(\d+\/)?)?$/.test(new URL(item.url).pathname) && NEWEST_POST) item.lastmod = NEWEST_POST.toISOString();
        return item;
      }
    })
  ],

  output: 'static',

  /**
   * VITE – Stabilizare dependency optimizer
   *
   * Motiv:
   * Vite încearcă să pre-compileze unele pachete care NU sunt
   * gândite pentru browser runtime (Markdoc, tooling intern).
   * Acest lucru produce warning-uri de tip:
   * "optimize deps" / "missing chunk" / "missing sourcemap".
   *
   * Soluție:
   * Excludem explicit doar pachetele care NU trebuie optimizate.
   *
   * Important:
   * - Se aplică DOAR în development
   * - Nu afectează build-ul final
   * - Nu afectează SEO
   * - Nu afectează GitHub Pages
   */
  vite: {
    // O singură copie de React pe serverul de test (altfel playerele de pe Muzică/Video nu pornesc)
    resolve: {
      dedupe: ['react', 'react-dom']
    },
    optimizeDeps: {
      exclude: [
        '@markdoc/markdoc'
      ]
    },
    plugins: [
      {
        name: 'patch-content-modules',
        buildStart() {
          const contentModulesPath = join(process.cwd(), '.astro', 'content-modules.mjs');
          if (!existsSync(contentModulesPath)) return;
          let content = readFileSync(contentModulesPath, 'utf8');
          const oldFlatPath = /(fileName=)(src%2Fcontent%2Fblog%2F)([^%&]+)(\.mdoc)/g;
          const patched = content.replace(oldFlatPath, (full) => {
            if (full.includes('%2Findex.mdoc')) return full;
            const m = full.match(/(fileName=)(src%2Fcontent%2Fblog%2F)([^%&]+)(\.mdoc)/);
            return m ? `${m[1]}${m[2]}${m[3]}%2Findex${m[4]}` : full;
          });
          if (patched !== content) writeFileSync(contentModulesPath, patched);
        }
      }
    ]
  }
});
