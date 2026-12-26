/**
 * seo.ts — pure helpers behind the <head>: titles, meta descriptions and the
 * schema.org graph. No astro:content imports, so everything is unit-testable.
 */
import { SITE } from '@/lib/site';

type JsonLd = Record<string, unknown>;

const MAX_TITLE = 65;
/** Longer lesson titles already describe themselves. */
const MAX_CONTEXT_TITLE = 50;
const MAX_DESCRIPTION = 160;
const MIN_DESCRIPTION = 70;

/** "Bayesian Updating: Change Your Mind by Degrees" -> "Bayesian Updating". */
const shortName = (title: string): string => title.split(':')[0].trim();

/** Page title plus the site name, dropping the site name when it will not fit. */
export function pageTitle(title: string): string {
  const full = SITE.titleTemplate(title);
  return title.length > 40 && full.length > MAX_TITLE ? title : full;
}

/**
 * Lesson titles are often evocative ("The Real Cost"), so name the course they
 * belong to. A lesson that shares its course's name gets its number instead,
 * which keeps it distinct from the course landing page.
 */
export function lessonTitle(title: string, topicTitle: string, lessonLabel: string): string {
  if (title === topicTitle) return `${title} (${lessonLabel})`;
  const topic = shortName(topicTitle);
  if (title.length > MAX_CONTEXT_TITLE) return title;
  if (title.toLowerCase().includes(topic.toLowerCase())) return pageTitle(title);
  return `${title} — ${topic}`;
}

/**
 * Fit a description into a search snippet: whole sentences when they are long
 * enough, otherwise a cut at a word boundary.
 */
export function metaDescription(text: string): string {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (clean.length <= MAX_DESCRIPTION) return clean;

  const head = clean.slice(0, MAX_DESCRIPTION + 1);
  const sentenceEnd = Math.max(...['. ', '? ', '! '].map((mark) => head.lastIndexOf(mark)));
  if (sentenceEnd + 1 >= MIN_DESCRIPTION) return head.slice(0, sentenceEnd + 1);

  const cut = head.slice(0, MAX_DESCRIPTION);
  return `${cut.slice(0, cut.lastIndexOf(' ')).replace(/[\s,;:—–-]+$/, '')}…`;
}

const absolute = (path: string, origin: string | URL): string => new URL(path, origin).href;
const websiteId = (origin: string | URL): string => absolute('/#website', origin);

const author = {
  '@type': 'Person',
  name: SITE.author,
  url: SITE.authorUrl,
  sameAs: [SITE.authorGithub],
};

const provider = (origin: string | URL): JsonLd => ({
  '@type': 'Organization',
  '@id': absolute('/#organization', origin),
  name: SITE.name,
  url: absolute('/', origin),
  logo: absolute('/icon-512.png', origin),
});

export interface Crumb {
  label: string;
  href?: string;
}

export function breadcrumbJsonLd(crumbs: Crumb[], origin: string | URL): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((crumb, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: crumb.label,
      ...(crumb.href ? { item: absolute(crumb.href, origin) } : {}),
    })),
  };
}

export function websiteJsonLd(origin: string | URL): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    '@id': websiteId(origin),
    name: SITE.name,
    alternateName: 'Modelos Mentales',
    url: absolute('/', origin),
    description: SITE.description,
    inLanguage: ['en', 'es'],
    publisher: provider(origin),
    creator: author,
  };
}

/** Catalog summary list; each entry points at a page carrying Course markup. */
export function courseListJsonLd(name: string, hrefs: string[], origin: string | URL): JsonLd {
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name,
    numberOfItems: hrefs.length,
    itemListElement: hrefs.map((href, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      url: absolute(href, origin),
    })),
  };
}

export interface CourseInfo {
  title: string;
  description: string;
  href: string;
  image: string;
  lang: string;
  difficulty: string;
  tags: string[];
  updated?: Date;
  lessons: { title: string; href: string }[];
  prerequisites: { title: string; href: string }[];
}

export function courseJsonLd(course: CourseInfo, origin: string | URL): JsonLd {
  const url = absolute(course.href, origin);
  return {
    '@context': 'https://schema.org',
    '@type': 'Course',
    '@id': `${url}#course`,
    name: course.title,
    description: course.description,
    url,
    image: absolute(course.image, origin),
    inLanguage: course.lang,
    educationalLevel: course.difficulty,
    isAccessibleForFree: true,
    provider: provider(origin),
    author,
    ...(course.tags.length ? { keywords: course.tags.join(', ') } : {}),
    ...(course.updated ? { dateModified: course.updated.toISOString() } : {}),
    ...(course.prerequisites.length
      ? {
          coursePrerequisites: course.prerequisites.map((c) => ({
            '@type': 'Course',
            '@id': `${absolute(c.href, origin)}#course`,
            name: c.title,
            url: absolute(c.href, origin),
          })),
        }
      : {}),
    hasPart: course.lessons.map((lesson, index) => ({
      '@type': 'LearningResource',
      position: index + 1,
      name: lesson.title,
      url: absolute(lesson.href, origin),
    })),
  };
}

export interface LessonInfo {
  title: string;
  description: string;
  href: string;
  image: string;
  lang: string;
  topicTitle: string;
  topicHref: string;
  minutes?: number;
  updated?: Date;
}

export function lessonJsonLd(lesson: LessonInfo, origin: string | URL): JsonLd {
  const url = absolute(lesson.href, origin);
  const topicUrl = absolute(lesson.topicHref, origin);
  return {
    '@context': 'https://schema.org',
    '@type': ['Article', 'LearningResource'],
    '@id': `${url}#lesson`,
    headline: lesson.title,
    description: lesson.description,
    image: absolute(lesson.image, origin),
    inLanguage: lesson.lang,
    isAccessibleForFree: true,
    learningResourceType: 'Lesson',
    about: shortName(lesson.topicTitle),
    author,
    publisher: provider(origin),
    mainEntityOfPage: url,
    ...(lesson.minutes ? { timeRequired: `PT${Math.round(lesson.minutes)}M` } : {}),
    ...(lesson.updated ? { dateModified: lesson.updated.toISOString() } : {}),
    isPartOf: {
      '@type': 'Course',
      '@id': `${topicUrl}#course`,
      name: lesson.topicTitle,
      url: topicUrl,
    },
  };
}
