#!/usr/bin/env node
// Genera la preview de un solo archivo HTML inlinando JS/CSS del build.
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const dist = new URL('../dist/', import.meta.url).pathname;
const out = process.argv[2] ?? new URL('../../../your_files/dotascope-coach-fase0-preview.html', import.meta.url).pathname;
let html = readFileSync(join(dist, 'index.html'), 'utf8');
for (const file of readdirSync(join(dist, 'assets'))) {
  const content = readFileSync(join(dist, 'assets', file), 'utf8');
  if (file.endsWith('.js')) {
    html = html.replace(/<script[^>]*src="[^"]*"[^>]*><\/script>/,
      () => `<script type="module">${content.replaceAll('</script', '<\\/script')}</script>`);
  }
  if (file.endsWith('.css')) {
    html = html.replace(/<link[^>]*rel="stylesheet"[^>]*>/, () => `<style>${content}</style>`);
  }
}
writeFileSync(out, html);
console.log(`Preview: ${out} (${(html.length / 1024).toFixed(0)} KB)`);
