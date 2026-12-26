/** Sitemap dates, taken from each lesson's `updated` frontmatter. */
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const LESSONS = fileURLToPath(new URL('../src/content/lessons', import.meta.url));

/** Page path -> ISO date. Courses, catalogs and homes use their newest lesson. */
export function readLastmod(root = LESSONS): Map<string, string> {
  const dates = new Map<string, string>();
  const newest = (path: string, date: string) => {
    if (date > (dates.get(path) ?? '')) dates.set(path, date);
  };
  for (const file of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
    const [lang, topic, lesson] = file.replace(/\.mdx?$/, '').split(/[\\/]/);
    if (!lesson) continue;
    const frontmatter = readFileSync(`${root}/${file}`, 'utf8').split(/^---$/m)[1] ?? '';
    const updated = frontmatter.match(/^updated:\s*["']?(\d{4}-\d{2}-\d{2})/m)?.[1];
    if (!updated) continue;
    const date = `${updated}T00:00:00.000Z`;
    const prefix = lang === 'en' ? '' : `/${lang}`;
    for (const path of [`/${topic}/${lesson}`, `/${topic}`, '/catalog', '']) {
      newest(prefix + path || '/', date);
    }
  }
  return dates;
}
