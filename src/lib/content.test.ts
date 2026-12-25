/**
 * Unit and regression tests for memoized content collection indices in
 * `src/lib/content.ts`. Run with `bun test src/lib/content.test.ts`.
 */
import { afterEach, beforeEach, describe, expect, mock, test } from 'bun:test';

interface MockTopicEntry {
  id: string;
  collection: 'topics';
  data: {
    title: string;
    description: string;
    difficulty?: 'beginner' | 'intermediate' | 'advanced' | 'expert';
    order: number;
    draft?: boolean;
  };
}

interface MockLessonEntry {
  id: string;
  collection: 'lessons';
  data: {
    title: string;
    description: string;
    topic: { collection: 'topics'; id: string };
    order: number;
    draft?: boolean;
  };
}

const makeTopic = (
  id: string,
  overrides: Partial<MockTopicEntry['data']> = {},
): MockTopicEntry => ({
  id,
  collection: 'topics',
  data: {
    title: id,
    description: `Description for ${id}`,
    difficulty: 'beginner',
    order: 10,
    draft: false,
    ...overrides,
  },
});

const makeLesson = (
  id: string,
  overrides: Partial<MockLessonEntry['data']> = {},
): MockLessonEntry => {
  const [lang, topic] = id.split('/');
  return {
    id,
    collection: 'lessons',
    data: {
      title: id,
      description: `Description for ${id}`,
      topic: { collection: 'topics', id: `${lang}/${topic}` },
      order: 10,
      draft: false,
      ...overrides,
    },
  };
};

let topicsData: MockTopicEntry[] = [];
let lessonsData: MockLessonEntry[] = [];
let collectionCalls = { topics: 0, lessons: 0 };
let entryCalls = { topics: 0, lessons: 0 };
let collectionHook:
  | ((collection: 'topics' | 'lessons') => Promise<unknown[] | undefined>)
  | null = null;

mock.module('astro:content', () => ({
  getCollection: async (
    collection: 'topics' | 'lessons',
    filter?: (entry: MockTopicEntry | MockLessonEntry) => boolean,
  ) => {
    collectionCalls[collection] += 1;
    if (collectionHook) {
      const overridden = await collectionHook(collection);
      if (overridden !== undefined) {
        return filter
          ? (overridden as (MockTopicEntry | MockLessonEntry)[]).filter(filter)
          : overridden;
      }
    }
    const source = collection === 'topics' ? topicsData : lessonsData;
    return filter ? source.filter(filter) : source.slice();
  },
  getEntry: async (collection: 'topics' | 'lessons', id: string) => {
    entryCalls[collection] += 1;
    const source = collection === 'topics' ? topicsData : lessonsData;
    return source.find((e) => e.id === id);
  },
}));

const content = await import('@/lib/content');

const savedDev = process.env.DEV;

function setDevMode(enabled: boolean): void {
  if (enabled) {
    process.env.DEV = 'true';
  } else {
    delete process.env.DEV;
  }
}

beforeEach(() => {
  setDevMode(false);
  content.resetContentCache();
  collectionCalls = { topics: 0, lessons: 0 };
  entryCalls = { topics: 0, lessons: 0 };
  collectionHook = null;

  topicsData = [
    makeTopic('en/expert-topic', { title: 'Expert', difficulty: 'expert', order: 1 }),
    makeTopic('en/beta', { title: 'Beta', difficulty: 'beginner', order: 2 }),
    makeTopic('en/alpha-b', { title: 'Alpha B', difficulty: 'beginner', order: 1 }),
    makeTopic('en/alpha-a', { title: 'Alpha A', difficulty: 'beginner', order: 1 }),
    makeTopic('en/draft-topic', { title: 'Draft Topic', difficulty: 'beginner', order: 0, draft: true }),
    makeTopic('en/only-en', { title: 'Only EN', difficulty: 'intermediate', order: 1 }),
    makeTopic('es/beta', { title: 'Beta ES', difficulty: 'beginner', order: 2 }),
    makeTopic('es/alpha-a', { title: 'Alpha A ES', difficulty: 'beginner', order: 1 }),
    makeTopic('es/draft-topic', { title: 'Draft Topic ES', difficulty: 'beginner', order: 0, draft: true }),
  ];

  lessonsData = [
    makeLesson('en/beta/l3', { title: 'Third', order: 3 }),
    makeLesson('en/beta/l1', { title: 'First', order: 1 }),
    makeLesson('en/beta/l2', { title: 'Second', order: 2 }),
    makeLesson('en/beta/draft-l', { title: 'Draft Lesson', order: 0, draft: true }),
    makeLesson('en/only-en/intro', { title: 'Intro Only EN', order: 1 }),
    makeLesson('es/beta/l2', { title: 'Segunda', order: 2 }),
    makeLesson('es/beta/l1', { title: 'Primera', order: 1 }),
    makeLesson('es/beta/draft-l', { title: 'Borrador', order: 0, draft: true }),
  ];
});

afterEach(() => {
  if (savedDev === undefined) {
    delete process.env.DEV;
  } else {
    process.env.DEV = savedDev;
  }
  content.resetContentCache();
  collectionHook = null;
});

describe('indexed lookups in build mode', () => {
  test('getTopics filters drafts and sorts by difficulty, order, then title', async () => {
    const enTopics = await content.getTopics('en');
    expect(enTopics.map((t) => t.slug)).toEqual([
      'alpha-a',
      'alpha-b',
      'beta',
      'only-en',
      'expert-topic',
    ]);

    const esTopics = await content.getTopics('es');
    expect(esTopics.map((t) => t.slug)).toEqual(['alpha-a', 'beta']);
  });

  test('getLessons filters drafts, scopes by topicSlug, and sorts by order', async () => {
    const enAll = await content.getLessons('en');
    expect(enAll.map((l) => `${l.topicSlug}/${l.lessonSlug}`)).toEqual([
      'beta/l1',
      'only-en/intro',
      'beta/l2',
      'beta/l3',
    ]);

    const enBeta = await content.getLessons('en', 'beta');
    expect(enBeta.map((l) => l.lessonSlug)).toEqual(['l1', 'l2', 'l3']);

    const esBeta = await content.getLessons('es', 'beta');
    expect(esBeta.map((l) => l.lessonSlug)).toEqual(['l1', 'l2']);

    expect(await content.getLessons('en', 'nonexistent')).toEqual([]);
  });

  test('getLessonCount returns non-draft count per topic', async () => {
    expect(await content.getLessonCount('en', 'beta')).toBe(3);
    expect(await content.getLessonCount('es', 'beta')).toBe(2);
    expect(await content.getLessonCount('en', 'nonexistent')).toBe(0);
  });

  test('getTopicEntry and getLessonEntry look up entries by locale and slug', async () => {
    expect((await content.getTopicEntry('en', 'beta'))?.id).toBe('en/beta');
    expect((await content.getTopicEntry('en', 'draft-topic'))?.id).toBe('en/draft-topic');
    expect(await content.getTopicEntry('en', 'missing')).toBeNull();

    expect((await content.getLessonEntry('es', 'beta', 'l1'))?.id).toBe('es/beta/l1');
    expect(await content.getLessonEntry('es', 'beta', 'missing')).toBeNull();
  });

  test('getTopicAlternates and getAlternates preserve exact hreflang fallback behavior', async () => {
    expect(await content.getTopicAlternates('/beta')).toEqual([
      { lang: 'en', href: '/beta' },
      { lang: 'es', href: '/es/beta' },
    ]);
    expect(await content.getTopicAlternates('/only-en')).toEqual([
      { lang: 'en', href: '/only-en' },
      { lang: 'es', href: '/es' },
    ]);
    expect(await content.getTopicAlternates('/draft-topic')).toEqual([
      { lang: 'en', href: '/' },
      { lang: 'es', href: '/es' },
    ]);

    expect(await content.getAlternates('/beta/l1')).toEqual([
      { lang: 'en', href: '/beta/l1' },
      { lang: 'es', href: '/es/beta/l1' },
    ]);
    expect(await content.getAlternates('/beta/l3')).toEqual([
      { lang: 'en', href: '/beta/l3' },
      { lang: 'es', href: '/es' },
    ]);
    expect(await content.getAlternates('/beta/draft-l')).toEqual([
      { lang: 'en', href: '/' },
      { lang: 'es', href: '/es' },
    ]);
    expect(await content.getAlternates('/beta')).toEqual([
      { lang: 'en', href: '/' },
      { lang: 'es', href: '/es' },
    ]);
  });

  test('topicPaths and lessonPaths produce expected static path shapes', async () => {
    expect(await content.topicPaths('es')).toEqual([
      { params: { topic: 'alpha-a' }, props: { lang: 'es', topicSlug: 'alpha-a' } },
      { params: { topic: 'beta' }, props: { lang: 'es', topicSlug: 'beta' } },
    ]);
    expect(await content.lessonPaths('es')).toEqual([
      { params: { topic: 'beta', lesson: 'l1' }, props: { lang: 'es', topicSlug: 'beta', lessonSlug: 'l1' } },
      { params: { topic: 'beta', lesson: 'l2' }, props: { lang: 'es', topicSlug: 'beta', lessonSlug: 'l2' } },
    ]);
  });

  test('mutating returned arrays does not corrupt cached order', async () => {
    const topics = await content.getTopics('en');
    topics.reverse();
    topics.pop();
    expect((await content.getTopics('en')).map((t) => t.slug)).toEqual([
      'alpha-a',
      'alpha-b',
      'beta',
      'only-en',
      'expert-topic',
    ]);

    const lessons = await content.getLessons('en', 'beta');
    lessons.reverse();
    lessons.pop();
    expect((await content.getLessons('en', 'beta')).map((l) => l.lessonSlug)).toEqual([
      'l1',
      'l2',
      'l3',
    ]);
  });
});

describe('deriveLessonNeighbors and getLessonNeighbors', () => {
  test('derives prev/next links from courseLessons for en and es', async () => {
    const enBeta = await content.getLessons('en', 'beta');
    expect(content.deriveLessonNeighbors(enBeta, 'l1', 'en')).toEqual({
      prev: null,
      next: { title: 'Second', href: '/beta/l2' },
    });
    expect(content.deriveLessonNeighbors(enBeta, 'l2', 'en')).toEqual({
      prev: { title: 'First', href: '/beta/l1' },
      next: { title: 'Third', href: '/beta/l3' },
    });
    expect(content.deriveLessonNeighbors(enBeta, 'l3', 'en')).toEqual({
      prev: { title: 'Second', href: '/beta/l2' },
      next: null,
    });
    expect(content.deriveLessonNeighbors(enBeta, 'missing', 'en')).toEqual({
      prev: null,
      next: null,
    });

    const esBeta = await content.getLessons('es', 'beta');
    expect(content.deriveLessonNeighbors(esBeta, 'l2', 'es')).toEqual({
      prev: { title: 'Primera', href: '/es/beta/l1' },
      next: null,
    });
  });

  test('getLessonNeighbors matches deriveLessonNeighbors', async () => {
    const enBeta = await content.getLessons('en', 'beta');
    for (const slug of ['l1', 'l2', 'l3', 'missing']) {
      expect(await content.getLessonNeighbors('en', 'beta', slug)).toEqual(
        content.deriveLessonNeighbors(enBeta, slug, 'en'),
      );
    }
  });
});

describe('build-mode memoization and concurrency', () => {
  test('regression: repeated lesson and topic lookups scan each collection only once', async () => {
    await content.getTopics('en');
    await content.getTopics('es');
    await content.getTopicEntry('en', 'beta');
    await content.getTopicAlternates('/beta');
    await content.topicPaths('en');
    await content.topicPaths('es');

    await content.getLessons('en');
    await content.getLessons('es');
    await content.getLessons('en', 'beta');
    await content.getLessons('en', 'only-en');
    await content.getLessonCount('en', 'beta');
    await content.getLessonNeighbors('en', 'beta', 'l2');
    await content.getLessonEntry('en', 'beta', 'l1');
    await content.getAlternates('/beta/l1');
    await content.lessonPaths('en');
    await content.lessonPaths('es');

    expect(collectionCalls.topics).toBe(1);
    expect(collectionCalls.lessons).toBe(1);
    expect(entryCalls.topics).toBe(0);
    expect(entryCalls.lessons).toBe(0);
  });

  test('concurrent Promise.all calls share a single in-flight getCollection promise', async () => {
    let releaseTopics!: () => void;
    let releaseLessons!: () => void;
    const topicsGate = new Promise<void>((r) => {
      releaseTopics = r;
    });
    const lessonsGate = new Promise<void>((r) => {
      releaseLessons = r;
    });

    collectionHook = async (col) => {
      if (col === 'topics') await topicsGate;
      else await lessonsGate;
      return undefined;
    };

    const pending = Promise.all([
      content.getTopics('en'),
      content.getTopics('es'),
      content.getTopicEntry('en', 'beta'),
      content.getTopicAlternates('/beta'),
      content.getLessons('en'),
      content.getLessons('en', 'beta'),
      content.getLessons('es', 'beta'),
      content.getLessonCount('en', 'beta'),
      content.getAlternates('/beta/l1'),
    ]);

    releaseTopics();
    releaseLessons();
    const [enTopics, esTopics, betaEntry, betaAlts, enLessons, enBeta, esBeta, betaCount, l1Alts] =
      await pending;

    expect(collectionCalls.topics).toBe(1);
    expect(collectionCalls.lessons).toBe(1);
    expect(enTopics.length).toBe(5);
    expect(esTopics.length).toBe(2);
    expect(betaEntry?.id).toBe('en/beta');
    expect(betaAlts).toEqual([
      { lang: 'en', href: '/beta' },
      { lang: 'es', href: '/es/beta' },
    ]);
    expect(enLessons.length).toBe(4);
    expect(enBeta.length).toBe(3);
    expect(esBeta.length).toBe(2);
    expect(betaCount).toBe(3);
    expect(l1Alts).toEqual([
      { lang: 'en', href: '/beta/l1' },
      { lang: 'es', href: '/es/beta/l1' },
    ]);
  });

  test('clears cached promise if getCollection rejects so subsequent calls recover', async () => {
    let failOnce = true;
    collectionHook = async () => {
      if (failOnce) {
        failOnce = false;
        throw new Error('transient read error');
      }
      return undefined;
    };

    await expect(content.getLessons('en', 'beta')).rejects.toThrow('transient read error');
    const recovered = await content.getLessons('en', 'beta');
    expect(recovered.map((l) => l.lessonSlug)).toEqual(['l1', 'l2', 'l3']);
    expect(collectionCalls.lessons).toBe(2);
  });
});

describe('dev-mode cache bypass', () => {
  test('bypasses memoization, includes drafts, and reflects live content edits when DEV is true', async () => {
    setDevMode(true);

    const firstTopics = await content.getTopics('en');
    expect(firstTopics.map((t) => t.slug)).toContain('draft-topic');
    expect(collectionCalls.topics).toBe(1);

    const firstLessons = await content.getLessons('en', 'beta');
    expect(firstLessons.map((l) => l.lessonSlug)).toEqual(['draft-l', 'l1', 'l2', 'l3']);
    expect(collectionCalls.lessons).toBe(1);

    // Simulate live edit in dev mode without restarting server
    topicsData.push(makeTopic('en/live-added', { title: 'Live Added', difficulty: 'beginner', order: 99 }));
    lessonsData.push(makeLesson('en/beta/l4', { title: 'Fourth Live', order: 4 }));

    const secondTopics = await content.getTopics('en');
    expect(secondTopics.map((t) => t.slug)).toContain('live-added');
    expect(collectionCalls.topics).toBe(2);

    const secondLessons = await content.getLessons('en', 'beta');
    expect(secondLessons.map((l) => l.lessonSlug)).toEqual(['draft-l', 'l1', 'l2', 'l3', 'l4']);
    expect(collectionCalls.lessons).toBe(2);

    // Draft alternates resolve in dev mode
    expect(await content.getTopicAlternates('/draft-topic')).toEqual([
      { lang: 'en', href: '/draft-topic' },
      { lang: 'es', href: '/es/draft-topic' },
    ]);
    expect(await content.getAlternates('/beta/draft-l')).toEqual([
      { lang: 'en', href: '/beta/draft-l' },
      { lang: 'es', href: '/es/beta/draft-l' },
    ]);
  });
});
