/**
 * content.ts — shared, typed helpers over the `topics` and `lessons`
 * collections. Centralizes draft filtering, sorting, slug derivation and the
 * getStaticPaths path-builders so the en/es route files stay tiny.
 *
 * Conventions:
 * - Collection ids are "<lang>/<topic>" (topics) and "<lang>/<topic>/<lesson>"
 *   (lessons). We expose BARE slugs (no locale) for routing + localizePath().
 * - Drafts are hidden in production but visible in `astro dev`.
 */
import { getCollection, getEntry, type CollectionEntry } from 'astro:content';
import { parseId, localizePath, locales, type Lang } from '@/i18n/utils';

type TopicEntry = CollectionEntry<'topics'>;
type LessonEntry = CollectionEntry<'lessons'>;

/** True in `astro dev`; false in production static builds. */
const isDev = (): boolean => Boolean(import.meta.env.DEV);

/** A topic with its locale + bare slug resolved from the id. */
export interface TopicView {
  entry: TopicEntry;
  lang: Lang;
  /** Bare topic slug, no locale prefix (e.g. "photography"). */
  slug: string;
}

/** A lesson with its locale + bare topic/lesson slugs resolved from the id. */
export interface LessonView {
  entry: LessonEntry;
  lang: Lang;
  /** Bare owning-topic slug. */
  topicSlug: string;
  /** Bare lesson slug. */
  lessonSlug: string;
}

/** A localized hreflang/alternate target. */
export interface AlternateLink {
  lang: Lang;
  href: string;
}

/** A localized link to a neighboring lesson within a topic. */
export interface LessonNeighborLink {
  title: string;
  href: string;
}

/** Previous/next neighbor links for a lesson within its topic. */
export interface LessonNeighbors {
  prev: LessonNeighborLink | null;
  next: LessonNeighborLink | null;
}

const keep = (data: { draft?: boolean }, includeDrafts = isDev()): boolean =>
  includeDrafts || !data.draft;
const byOrder = (a: { data: { order: number } }, b: { data: { order: number } }): number =>
  a.data.order - b.data.order;

/** Zero-to-expert ladder rank — drives the catalog's primary sort. */
const DIFFICULTY_RANK: Record<string, number> = {
  beginner: 0,
  intermediate: 1,
  advanced: 2,
  expert: 3,
};

/**
 * Catalog sort: difficulty tier first (beginner → expert, the zero-to-expert
 * ladder), then the manual `order`, then title as a stable tiebreaker. This is
 * the order courses appear in the catalog graph (within each dependency layer)
 * so the path always reads easy → hard. Topics with no difficulty sort last.
 */
const byDifficultyThenOrder = (
  a: { data: { difficulty?: string; order: number; title: string } },
  b: { data: { difficulty?: string; order: number; title: string } },
): number => {
  const ra = DIFFICULTY_RANK[a.data.difficulty ?? ''] ?? Number.MAX_SAFE_INTEGER;
  const rb = DIFFICULTY_RANK[b.data.difficulty ?? ''] ?? Number.MAX_SAFE_INTEGER;
  if (ra !== rb) return ra - rb;
  if (a.data.order !== b.data.order) return a.data.order - b.data.order;
  return a.data.title.localeCompare(b.data.title);
};

interface TopicIndex {
  topicsByLang: Map<Lang, readonly TopicView[]>;
  topicByKey: Map<string, TopicEntry>;
}

interface LessonIndex {
  lessonsByLang: Map<Lang, readonly LessonView[]>;
  lessonsByTopic: Map<string, readonly LessonView[]>;
  lessonByKey: Map<string, LessonEntry>;
}

let topicIndexPromise: Promise<TopicIndex> | null = null;
let lessonIndexPromise: Promise<LessonIndex> | null = null;

/**
 * Reset build-only memoized index promises. Intended for unit tests.
 */
export function resetContentCache(): void {
  topicIndexPromise = null;
  lessonIndexPromise = null;
}

async function buildTopicIndex(): Promise<TopicIndex> {
  const includeDrafts = isDev();
  const all = await getCollection('topics');
  const topicsByLang = new Map<Lang, TopicView[]>();
  const topicByKey = new Map<string, TopicEntry>();

  for (const entry of all) {
    topicByKey.set(entry.id, entry);
    if (!keep(entry.data, includeDrafts)) continue;
    const { lang, topic: slug } = parseId(entry.id);
    let list = topicsByLang.get(lang);
    if (!list) {
      list = [];
      topicsByLang.set(lang, list);
    }
    list.push({ entry, lang, slug });
  }

  for (const list of topicsByLang.values()) {
    list.sort((a, b) => byDifficultyThenOrder(a.entry, b.entry));
    Object.freeze(list);
  }

  return { topicsByLang, topicByKey };
}

function getTopicIndex(): Promise<TopicIndex> {
  if (isDev()) return buildTopicIndex();
  if (!topicIndexPromise) {
    topicIndexPromise = buildTopicIndex().catch((err) => {
      topicIndexPromise = null;
      throw err;
    });
  }
  return topicIndexPromise;
}

async function buildLessonIndex(): Promise<LessonIndex> {
  const includeDrafts = isDev();
  const all = await getCollection('lessons');
  const lessonsByLang = new Map<Lang, LessonView[]>();
  const lessonsByTopic = new Map<string, LessonView[]>();
  const lessonByKey = new Map<string, LessonEntry>();

  for (const entry of all) {
    lessonByKey.set(entry.id, entry);
    if (!keep(entry.data, includeDrafts)) continue;
    const { lang, topic: topicSlug, lesson } = parseId(entry.id);
    const lessonSlug = lesson ?? '';
    const view: LessonView = { entry, lang, topicSlug, lessonSlug };

    let byLang = lessonsByLang.get(lang);
    if (!byLang) {
      byLang = [];
      lessonsByLang.set(lang, byLang);
    }
    byLang.push(view);

    const topicKey = `${lang}/${topicSlug}`;
    let byTopic = lessonsByTopic.get(topicKey);
    if (!byTopic) {
      byTopic = [];
      lessonsByTopic.set(topicKey, byTopic);
    }
    byTopic.push(view);
  }

  for (const list of lessonsByLang.values()) {
    list.sort((a, b) => byOrder(a.entry, b.entry));
    Object.freeze(list);
  }
  for (const list of lessonsByTopic.values()) {
    list.sort((a, b) => byOrder(a.entry, b.entry));
    Object.freeze(list);
  }

  return { lessonsByLang, lessonsByTopic, lessonByKey };
}

function getLessonIndex(): Promise<LessonIndex> {
  if (isDev()) return buildLessonIndex();
  if (!lessonIndexPromise) {
    lessonIndexPromise = buildLessonIndex().catch((err) => {
      lessonIndexPromise = null;
      throw err;
    });
  }
  return lessonIndexPromise;
}

/** Map a topic entry to its bare slug (drops the locale prefix). */
export function topicSlugOf(entry: TopicEntry): string {
  return parseId(entry.id).topic;
}

/** Map a lesson entry to its bare { topicSlug, lessonSlug }. */
export function lessonSlugsOf(entry: LessonEntry): { topicSlug: string; lessonSlug: string } {
  const { topic, lesson } = parseId(entry.id);
  return { topicSlug: topic, lessonSlug: lesson ?? '' };
}

/**
 * Non-draft topics for a locale, sorted by `order`, each with its bare slug.
 */
export async function getTopics(lang: Lang): Promise<TopicView[]> {
  const { topicsByLang } = await getTopicIndex();
  return (topicsByLang.get(lang) ?? []).slice();
}

/**
 * Non-draft lessons for a locale (optionally a single topic), sorted by
 * `order`, each with bare topic/lesson slugs.
 */
export async function getLessons(lang: Lang, topicSlug?: string): Promise<LessonView[]> {
  const { lessonsByLang, lessonsByTopic } = await getLessonIndex();
  const list = topicSlug
    ? lessonsByTopic.get(`${lang}/${topicSlug}`)
    : lessonsByLang.get(lang);
  return (list ?? []).slice();
}

/** Count of non-draft lessons within a topic (for catalog cards). */
export async function getLessonCount(lang: Lang, topicSlug: string): Promise<number> {
  const { lessonsByTopic } = await getLessonIndex();
  return lessonsByTopic.get(`${lang}/${topicSlug}`)?.length ?? 0;
}

/**
 * Derive previous/next lesson links from an already-fetched, ordered
 * `LessonView[]` array for a topic, avoiding a second collection lookup.
 */
export function deriveLessonNeighbors(
  lessons: readonly LessonView[],
  lessonSlug: string,
  lang: Lang,
): LessonNeighbors {
  const idx = lessons.findIndex((l) => l.lessonSlug === lessonSlug);
  if (idx === -1) return { prev: null, next: null };

  const toLink = (l: LessonView | undefined): LessonNeighborLink | null =>
    l
      ? { title: l.entry.data.title, href: localizePath(`/${l.topicSlug}/${l.lessonSlug}`, lang) }
      : null;

  return {
    prev: toLink(lessons[idx - 1]),
    next: toLink(lessons[idx + 1]),
  };
}

/**
 * Previous/next lesson within the same topic, by `order`. Each neighbor is a
 * { title, href } using a localized path, or null at the ends.
 */
export async function getLessonNeighbors(
  lang: Lang,
  topicSlug: string,
  lessonSlug: string,
): Promise<LessonNeighbors> {
  const { lessonsByTopic } = await getLessonIndex();
  const lessons = lessonsByTopic.get(`${lang}/${topicSlug}`) ?? [];
  return deriveLessonNeighbors(lessons, lessonSlug, lang);
}

/**
 * hreflang alternates for a bare topic path (e.g. "/photography").
 * Includes only locales where the topic entry EXISTS; missing locales fall
 * back to that locale's home. The current locale is always represented.
 */
export async function getTopicAlternates(
  bareTopicPath: string,
): Promise<AlternateLink[]> {
  const slug = bareTopicPath.replace(/^\/+/, '').split('/')[0];
  const includeDrafts = isDev();
  const topicByKey = includeDrafts ? null : (await getTopicIndex()).topicByKey;
  const out: AlternateLink[] = [];
  for (const lang of locales) {
    const key = `${lang}/${slug}`;
    const entry = topicByKey ? topicByKey.get(key) : await getEntry('topics', key);
    const exists = Boolean(entry && keep(entry.data, includeDrafts));
    out.push({
      lang,
      href: exists ? localizePath(`/${slug}`, lang) : localizePath('/', lang),
    });
  }
  return out;
}

/**
 * hreflang alternates for a bare lesson path (e.g. "/photography/exposure").
 * Includes only locales where the lesson entry EXISTS; missing locales fall
 * back to that locale's home. The current locale is always represented.
 */
export async function getAlternates(
  bareLessonPath: string,
): Promise<AlternateLink[]> {
  const parts = bareLessonPath.replace(/^\/+/, '').split('/');
  const [topicSlug, lessonSlug] = parts;
  const includeDrafts = isDev();
  const lessonByKey = includeDrafts || !lessonSlug ? null : (await getLessonIndex()).lessonByKey;
  const out: AlternateLink[] = [];
  for (const lang of locales) {
    const key = `${lang}/${topicSlug}/${lessonSlug}`;
    const entry = !lessonSlug
      ? undefined
      : lessonByKey
        ? lessonByKey.get(key)
        : await getEntry('lessons', key);
    const exists = Boolean(entry && keep(entry.data, includeDrafts));
    out.push({
      lang,
      href: exists
        ? localizePath(`/${topicSlug}/${lessonSlug}`, lang)
        : localizePath('/', lang),
    });
  }
  return out;
}

/**
 * getStaticPaths builder for topic landing pages. Returns one path per
 * non-draft topic in the locale, params: { topic: bareSlug }.
 */
export async function topicPaths(lang: Lang): Promise<
  { params: { topic: string }; props: { lang: Lang; topicSlug: string } }[]
> {
  const topics = await getTopics(lang);
  return topics.map((t) => ({
    params: { topic: t.slug },
    props: { lang, topicSlug: t.slug },
  }));
}

/**
 * getStaticPaths builder for lesson pages. Returns one path per non-draft
 * lesson in the locale, params: { topic, lesson } (bare slugs).
 */
export async function lessonPaths(lang: Lang): Promise<
  {
    params: { topic: string; lesson: string };
    props: { lang: Lang; topicSlug: string; lessonSlug: string };
  }[]
> {
  const lessons = await getLessons(lang);
  return lessons.map((l) => ({
    params: { topic: l.topicSlug, lesson: l.lessonSlug },
    props: { lang, topicSlug: l.topicSlug, lessonSlug: l.lessonSlug },
  }));
}

/** Look up a topic entry by locale + bare slug (or null). */
export async function getTopicEntry(
  lang: Lang,
  topicSlug: string,
): Promise<TopicEntry | null> {
  const key = `${lang}/${topicSlug}`;
  if (isDev()) {
    const entry = await getEntry('topics', key);
    return entry ?? null;
  }
  const { topicByKey } = await getTopicIndex();
  return topicByKey.get(key) ?? null;
}

/** Look up a lesson entry by locale + bare slugs (or null). */
export async function getLessonEntry(
  lang: Lang,
  topicSlug: string,
  lessonSlug: string,
): Promise<LessonEntry | null> {
  const key = `${lang}/${topicSlug}/${lessonSlug}`;
  if (isDev()) {
    const entry = await getEntry('lessons', key);
    return entry ?? null;
  }
  const { lessonByKey } = await getLessonIndex();
  return lessonByKey.get(key) ?? null;
}
