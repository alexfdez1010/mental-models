import { describe, expect, test } from 'bun:test';
import { courseJsonLd, lessonJsonLd, lessonTitle, metaDescription, pageTitle } from '@/lib/seo';

describe('titles', () => {
  test('adds the site name only when it fits', () => {
    expect(pageTitle('Opportunity Cost')).toBe('Opportunity Cost — Mental Models');
    const long = 'Deciding Under Deep Uncertainty: Choosing Well When You Cannot Know';
    expect(pageTitle(long)).toBe(long);
  });

  test('names the course a lesson belongs to', () => {
    expect(lessonTitle('The Real Cost', 'Bayesian Updating: By Degrees', 'Lesson 2')).toBe(
      'The Real Cost — Bayesian Updating',
    );
    expect(lessonTitle('Inside Compounding', 'Compounding', 'Lesson 2')).toBe(
      'Inside Compounding — Mental Models',
    );
  });

  test('keeps a lesson distinct from a course with the same name', () => {
    expect(lessonTitle('Inversion', 'Inversion', 'Lesson 1')).toBe('Inversion (Lesson 1)');
  });
});

describe('metaDescription', () => {
  test('keeps short text and normalizes whitespace', () => {
    expect(metaDescription(' One\n two. ')).toBe('One two.');
  });

  test('prefers whole sentences', () => {
    const first = `${'word '.repeat(20).trim()}.`;
    expect(metaDescription(`${first} ${'more '.repeat(40)}`)).toBe(first);
  });

  test('cuts at a word boundary when the first sentence is too short or too long', () => {
    for (const text of ['word '.repeat(60), `Short. ${'word '.repeat(60)}`]) {
      const result = metaDescription(text);
      expect(result.length).toBeLessThanOrEqual(160);
      expect(result.endsWith('word…')).toBe(true);
    }
  });
});

test('a lesson and its course share the same course @id', () => {
  const origin = 'https://example.com';
  const course = courseJsonLd(
    { title: 'C', description: 'D', href: '/c', image: '/i.png', lang: 'en', difficulty: 'beginner', tags: [], lessons: [], prerequisites: [] },
    origin,
  );
  const lesson = lessonJsonLd(
    { title: 'L', description: 'D', href: '/c/l', image: '/i.png', lang: 'en', topicTitle: 'C', topicHref: '/c', minutes: 9 },
    origin,
  );
  expect((lesson.isPartOf as Record<string, unknown>)['@id']).toBe(course['@id']);
  expect(lesson.timeRequired).toBe('PT9M');
});
