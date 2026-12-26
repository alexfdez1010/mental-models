/** Audits the built site in dist/: run after `bun run build`. */
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const DIST = fileURLToPath(new URL('../dist', import.meta.url));
const problems: string[] = [];
const pages = new Map<string, string>();

for (const file of readdirSync(DIST, { recursive: true, encoding: 'utf8' })) {
  if (!file.endsWith('.html')) continue;
  const path = `/${file.replaceAll('\\', '/').slice(0, -5)}`;
  pages.set(path === '/index' ? '/' : path, readFileSync(join(DIST, file), 'utf8'));
}
if (!pages.size) problems.push('dist/ has no pages; run the build first');

const seen = { title: new Map<string, string>(), description: new Map<string, string>() };
const unique = (kind: keyof typeof seen, path: string, value?: string) => {
  if (!value) return problems.push(`${path}: missing ${kind}`);
  const other = seen[kind].get(value);
  if (other) problems.push(`${path}: same ${kind} as ${other}: ${value}`);
  seen[kind].set(value, path);
};

for (const [path, html] of pages) {
  const noindex = html.includes('name="robots" content="noindex');
  if (!noindex) {
    unique('title', path, html.match(/<title>(.*?)<\/title>/s)?.[1]);
    unique('description', path, html.match(/<meta name="description" content="(.*?)"/s)?.[1]);
    if (!html.includes('rel="canonical"')) problems.push(`${path}: missing canonical`);
    for (const lang of ['en', 'es', 'x-default']) {
      if (!html.includes(`hreflang="${lang}" href="http`)) problems.push(`${path}: missing hreflang ${lang}`);
    }
    if (!html.includes('application/ld+json')) problems.push(`${path}: missing JSON-LD`);
  }
  const headings = html.match(/<h1[\s>]/g)?.length ?? 0;
  if (headings !== 1) problems.push(`${path}: ${headings} h1 elements`);
  if (/class="katex[" ]/.test(html) && !/<link rel="stylesheet" href="[^"]*katex/.test(html)) {
    problems.push(`${path}: math without the KaTeX stylesheet`);
  }
  for (const [, json] of html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/gs)) {
    try {
      JSON.parse(json);
    } catch {
      problems.push(`${path}: invalid JSON-LD`);
    }
  }
  for (const [, href] of html.matchAll(/<a\s[^>]*?href="(\/[^"#?]*)/g)) {
    if (!pages.has(href) && !existsSync(join(DIST, href))) problems.push(`${path}: broken link ${href}`);
  }
}

if (problems.length) {
  console.error(problems.slice(0, 50).join('\n'));
  console.error(`✗ ${problems.length} SEO problem(s).`);
  process.exit(1);
}
console.log(`✓ SEO audit passed for ${pages.size} pages.`);
