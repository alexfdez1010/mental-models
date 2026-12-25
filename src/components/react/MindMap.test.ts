import { describe, expect, test } from 'bun:test';
import fs from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  MindMap,
  estimateTextWidth,
  layoutMindMap,
  wrapLabel,
  type LayoutNode,
  type MindNode,
} from '@/components/react/MindMap';

function rectsOverlap(a: LayoutNode, b: LayoutNode): boolean {
  return (
    a.x < b.x + b.width &&
    a.x + a.width > b.x &&
    a.y < b.y + b.height &&
    a.y + a.height > b.y
  );
}

function assertValidLayout(root: MindNode) {
  const layout = layoutMindMap(root);
  expect(layout.width).toBeGreaterThan(0);
  expect(layout.height).toBeGreaterThan(0);
  expect(layout.nodes.length).toBeGreaterThan(1);
  expect(layout.edges.length).toBe(layout.nodes.length - 1);

  for (const node of layout.nodes) {
    expect(node.x).toBeGreaterThanOrEqual(0);
    expect(node.y).toBeGreaterThanOrEqual(0);
    expect(node.x + node.width).toBeLessThanOrEqual(layout.width);
    expect(node.y + node.height).toBeLessThanOrEqual(layout.height);
    expect(node.lines.length).toBeGreaterThanOrEqual(1);
  }

  for (let i = 0; i < layout.nodes.length; i++) {
    for (let j = i + 1; j < layout.nodes.length; j++) {
      expect(rectsOverlap(layout.nodes[i], layout.nodes[j])).toBe(false);
    }
  }

  return layout;
}

describe('MindMap build-time validation', () => {
  test('throws when root is missing or label is empty', () => {
    expect(() =>
      renderToStaticMarkup(createElement(MindMap, { root: null as unknown as MindNode })),
    ).toThrow('MindMap: `root` must be an object with a non-empty `label`.');

    expect(() =>
      renderToStaticMarkup(
        createElement(MindMap, {
          root: { label: '   ', children: [{ label: 'Branch' }] },
        }),
      ),
    ).toThrow('MindMap: `root` must be an object with a non-empty `label`.');
  });

  test('throws when root.children is missing or empty', () => {
    expect(() =>
      renderToStaticMarkup(createElement(MindMap, { root: { label: 'Lonely root' } })),
    ).toThrow('MindMap "Lonely root": `root.children` is empty');

    expect(() =>
      renderToStaticMarkup(
        createElement(MindMap, { root: { label: 'Empty branches', children: [] } }),
      ),
    ).toThrow('MindMap "Empty branches": `root.children` is empty');
  });
});

describe('MindMap synchronous SSR output', () => {
  const sampleTree: MindNode = {
    label: 'Evolution of cooperation',
    children: [
      {
        label: 'Direct reciprocity',
        children: [{ label: 'Shadow of the future' }, { label: 'Tit-for-tat' }],
      },
      {
        label: 'Indirect reciprocity',
        children: [{ label: 'Reputation systems' }],
      },
      {
        label: 'Kin selection',
      },
    ],
  };

  test('renders inline SVG, accessible figure/img, collapsible details outline, and caption synchronously', () => {
    const html = renderToStaticMarkup(
      createElement(MindMap, {
        root: sampleTree,
        title: 'Cooperation in one picture',
        eyebrow: 'Summary',
        outlineLabel: 'Accessible outline',
        caption: 'Five mechanisms sustain cooperation.',
        className: 'custom-map',
      }),
    );

    expect(html).toContain('<figure');
    expect(html).toContain('custom-map');
    expect(html).toContain('Summary');
    expect(html).toContain('Cooperation in one picture');
    expect(html).toContain('role="img"');
    expect(html).toContain('aria-label="Cooperation in one picture"');
    expect(html).toContain('<svg');
    expect(html).toContain('viewBox="0 0 ');
    expect(html).toContain('data-layer="edges"');
    expect(html).toContain('data-layer="nodes"');
    expect(html).toContain('<details');
    expect(html).toContain('Accessible outline');
    expect(html).toContain('<figcaption');
    expect(html).toContain('Five mechanisms sustain cooperation.');

    // Every label appears in both the SVG and the accessible text outline
    for (const label of [
      'Evolution of cooperation',
      'Direct reciprocity',
      'Shadow of the future',
      'Tit-for-tat',
      'Indirect reciprocity',
      'Reputation systems',
      'Kin selection',
    ]) {
      expect(html).toContain(label);
    }
  });

  test('falls back to root.label for aria-label when title is omitted', () => {
    const html = renderToStaticMarkup(createElement(MindMap, { root: sampleTree }));
    expect(html).toContain('aria-label="Evolution of cooperation"');
    expect(html).toContain('Big picture');
    expect(html).toContain('Text outline');
    expect(html).not.toContain('<figcaption');
  });

  test('preserves punctuation and XML-escapes special characters safely', () => {
    const tree: MindNode = {
      label: 'Supply & Demand (Q < P)',
      children: [{ label: 'Equilibrium: "clearing" price — A & B' }],
    };
    const html = renderToStaticMarkup(createElement(MindMap, { root: tree }));
    expect(html).toContain('Supply &amp; Demand (Q &lt; P)');
    expect(html).toContain('Equilibrium: &quot;clearing&quot; price — A &amp; B');
  });
});

describe('MindMap layout engine and wrapping', () => {
  test('wraps 125+ character labels and long unbreakable tokens within maxWidth', () => {
    const longLabel =
      'A sufficiently long mental-model summary label that exceeds one hundred and twenty-five characters so multi-line SVG wrapping must split it cleanly.';
    expect(longLabel.length).toBeGreaterThan(125);

    const lines = wrapLabel(longLabel, 220, 12.5, false);
    expect(lines.length).toBeGreaterThanOrEqual(4);
    for (const line of lines) {
      expect(estimateTextWidth(line, 12.5, false)).toBeLessThanOrEqual(220);
    }

    const unbreakable = 'supercalifragilisticexpialidocious_antidisestablishmentarianism_1234567890';
    const broken = wrapLabel(unbreakable, 180, 12.5, false);
    expect(broken.length).toBeGreaterThan(1);
    for (const line of broken) {
      expect(estimateTextWidth(line, 12.5, false)).toBeLessThanOrEqual(180);
    }

    const html = renderToStaticMarkup(
      createElement(MindMap, {
        root: {
          label: 'Long label test',
          children: [{ label: longLabel }],
        },
      }),
    );
    const tspanCount = html.match(/<tspan\b/g)?.length ?? 0;
    expect(tspanCount).toBeGreaterThanOrEqual(lines.length + 1);
  });

  test('produces non-overlapping, in-bounds layouts for depth-2, depth-3 (22 nodes, branching 7), and depth-4 trees', () => {
    const depth2: MindNode = {
      label: 'Red Queen Effect',
      children: [
        { label: 'Relative fitness' },
        { label: 'Arms races' },
        { label: 'Standing still requires running' },
        { label: 'Competitive moats erode' },
        { label: 'Change the game, not just speed' },
      ],
    };
    assertValidLayout(depth2);

    const depth3Wide: MindNode = {
      label: 'Mental Models Latticework',
      children: Array.from({ length: 7 }, (_, i) => ({
        label: `Primary Branch ${i + 1} with descriptive heading`,
        children: [
          { label: `Sub-idea ${i + 1}.a — concise concept` },
          {
            label: `Sub-idea ${i + 1}.b — a longer explanatory leaf node that wraps onto multiple lines cleanly`,
          },
        ],
      })),
    };
    const wideLayout = assertValidLayout(depth3Wide);
    expect(wideLayout.nodes.length).toBe(22);

    const depth4: MindNode = {
      label: 'Systems Thinking',
      children: [
        {
          label: 'Feedback loops',
          children: [
            {
              label: 'Reinforcing',
              children: [{ label: 'Compounding growth' }, { label: 'Runaway collapse' }],
            },
            {
              label: 'Balancing',
              children: [{ label: 'Thermostat regulation' }],
            },
          ],
        },
        {
          label: 'Delays',
          children: [{ label: 'Oscillation risk' }],
        },
      ],
    };
    assertValidLayout(depth4);
  });
});

describe('MindMap Mermaid removal regression checks', () => {
  const repoRoot = path.resolve(import.meta.dir, '../../..');

  test('MindMap.tsx does not import mermaid or use client-only hooks', () => {
    const source = fs.readFileSync(
      path.join(repoRoot, 'src/components/react/MindMap.tsx'),
      'utf8',
    );
    expect(source).not.toMatch(/\bmermaid\b/i);
    expect(source).not.toMatch(/\buseEffect\b/);
    expect(source).not.toMatch(/\buseState\b/);
    expect(source).not.toMatch(/\bwindow\b/);
    expect(source).not.toMatch(/\bdocument\b/);
    expect(source).not.toMatch(/\bgetBBox\b/);
  });

  test('package.json does not depend on mermaid', () => {
    const pkg = JSON.parse(
      fs.readFileSync(path.join(repoRoot, 'package.json'), 'utf8'),
    ) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };
    expect(pkg.dependencies?.mermaid).toBeUndefined();
    expect(pkg.devDependencies?.mermaid).toBeUndefined();
  });
});
