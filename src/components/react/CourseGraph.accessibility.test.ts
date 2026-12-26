import { describe, expect, test } from 'bun:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { CourseGraph, type CourseNode } from '@/components/react/CourseGraph';

const SAMPLE_NODES: CourseNode[] = [
  {
    slug: 'first-principles',
    title: 'First Principles',
    description: 'Break problems down to fundamentals.',
    icon: '🧱',
    href: '/first-principles',
    lessons: 4,
    lessonSlugs: ['a', 'b', 'c', 'd'],
    difficulty: 'beginner',
    tags: ['foundations'],
  },
  {
    slug: 'inversion',
    title: 'Inversion',
    description: 'Avoid stupidity instead of chasing brilliance.',
    icon: '🔄',
    href: '/inversion',
    lessons: 3,
    lessonSlugs: ['a', 'b', 'c'],
    difficulty: 'intermediate',
    dependencies: ['first-principles', 'unknown-slug', 'inversion', 'first-principles'],
    tags: ['foundations'],
  },
  {
    slug: 'second-order',
    title: 'Second-Order Thinking',
    description: 'Trace consequences of consequences.',
    icon: '🌊',
    href: '/second-order',
    lessons: 2,
    lessonSlugs: ['a', 'b'],
    difficulty: 'advanced',
    dependencies: ['first-principles', 'inversion'],
    tags: ['systems'],
  },
];

describe('CourseGraph accessibility', () => {
  test('exposes resolved prerequisite titles via aria-describedby', () => {
    const html = renderToStaticMarkup(createElement(CourseGraph, { nodes: SAMPLE_NODES }));

    // SVG overlay stays decorative
    expect(html).toContain('<svg aria-hidden="true"');

    // Root node without dependencies has no aria-describedby
    const rootLink = html.match(/<a[^>]*href="\/first-principles"[^>]*>/)?.[0] ?? '';
    expect(rootLink).not.toContain('aria-describedby=');

    // Dependent card wires aria-describedby to an sr-only span with deduped, valid titles only
    const depLink = html.match(/<a[^>]*href="\/inversion"[^>]*>/)?.[0] ?? '';
    const describedById = depLink.match(/aria-describedby="([^"]+)"/)?.[1];
    expect(describedById).toBeTruthy();
    expect(html).toContain(`<span id="${describedById}" class="sr-only">Requires: First Principles</span>`);
    expect(html).not.toContain('unknown-slug');

    // Multiple prerequisites are listed in dependency order
    expect(html).toContain('class="sr-only">Requires: First Principles, Inversion</span>');
  });

  test('renders a persistent polite status live region that is empty on initial render', () => {
    const html = renderToStaticMarkup(createElement(CourseGraph, { nodes: SAMPLE_NODES }));
    expect(html).toContain(
      '<div role="status" aria-live="polite" aria-atomic="true" class="sr-only"></div>',
    );
  });

  test('uses h2 card headings directly beneath the page h1 without skipping heading levels', () => {
    const html = renderToStaticMarkup(createElement(CourseGraph, { nodes: SAMPLE_NODES }));
    const h2Matches = html.match(/<h2[\s>]/g) ?? [];
    const h3Matches = html.match(/<h3[\s>]/g) ?? [];
    expect(h2Matches).toHaveLength(SAMPLE_NODES.length);
    expect(h3Matches).toHaveLength(0);
  });

  test('uses localized Spanish labels for prerequisites', () => {
    const esNodes: CourseNode[] = [
      { ...SAMPLE_NODES[0], title: 'Primeros principios', href: '/es/first-principles' },
      { ...SAMPLE_NODES[1], title: 'Inversión', href: '/es/inversion' },
      { ...SAMPLE_NODES[2], title: 'Pensamiento de segundo orden' },
    ];
    const html = renderToStaticMarkup(
      createElement(CourseGraph, {
        nodes: esNodes,
        requiresLabel: 'Requiere',
        filterStatusLabel: 'Mostrando {n} cursos',
      }),
    );

    expect(html).toContain('Requiere: Primeros principios</span>');
    expect(html).toContain('Requiere: Primeros principios, Inversión</span>');
    expect(html).not.toContain('Requires:');
  });
});
