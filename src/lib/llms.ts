/**
 * llms.ts — builds /llms.txt and /es/llms.txt: a plain-text index of every
 * course for AI assistants and agents. Generated from the content collections,
 * so new courses appear without edits here.
 */
import { getLessons, getTopics } from '@/lib/content';
import { getDifficultyLabels } from '@/lib/catalog';
import { localizePath, useTranslations, type Lang } from '@/i18n/utils';

const tiers = ['beginner', 'intermediate', 'advanced', 'expert'] as const;

export async function buildLlmsTxt(lang: Lang, origin: string | URL): Promise<string> {
  const t = useTranslations(lang);
  const url = (path: string, target: Lang = lang) => new URL(localizePath(path, target), origin).href;
  const [topics, lessons] = await Promise.all([getTopics(lang), getLessons(lang)]);
  const labels = getDifficultyLabels(lang);

  const lines = [
    `# ${t('brand.title')}`,
    '',
    `> ${t('home.description')}`,
    '',
    `- [${t('catalog.title')}](${url('/catalog')})`,
    lang === 'en'
      ? `- [Versión en español](${url('/llms.txt', 'es')})`
      : `- [English version](${url('/llms.txt', 'en')})`,
  ];

  for (const tier of tiers) {
    const courses = topics.filter((topic) => topic.entry.data.difficulty === tier);
    if (!courses.length) continue;
    lines.push('', `## ${labels[tier]}`, '');
    for (const { slug, entry } of courses) {
      const count = lessons.filter((lesson) => lesson.topicSlug === slug).length;
      lines.push(
        `- [${entry.data.title}](${url(`/${slug}`)}): ${entry.data.description} (${count} ${t('catalog.lessons')})`,
      );
    }
  }
  return `${lines.join('\n')}\n`;
}
