import { describe, expect, test } from 'bun:test';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { spawnSync } from 'node:child_process';
import { findReactBarrelImports, scanReactImports } from './check-react-imports';

const SCRIPT_PATH = resolve(import.meta.dir, 'check-react-imports.ts');

describe('check-react-imports', () => {
  test('passes when files use direct per-module React imports', () => {
    const mdx = `---
title: Direct Imports
---

import { MCQ } from '@/components/react/MCQ';
import { Callout } from '@/components/react/Callout';
import { CompoundingCurve } from '@/components/react/CompoundingCurve';

<Callout variant="tip">Direct imports keep bundles small.</Callout>
`;
    expect(findReactBarrelImports(mdx, 'src/content/lessons/en/test/01.mdx')).toEqual([]);

    const ts = `import type { CourseNode, TagOption } from '@/components/react/CourseGraph';
import { ProgressTransfer } from '@/components/react/ProgressTransfer';
`;
    expect(findReactBarrelImports(ts, 'src/lib/catalog.ts')).toEqual([]);
  });

  test('fails on single-line and multi-line barrel imports with clear line numbers and suggestions', () => {
    const mdx = `---
title: Bad Lesson
---

import { MCQ, Quiz } from '@/components/react';
`;
    const violations = findReactBarrelImports(mdx, 'src/content/lessons/en/test/bad.mdx');
    expect(violations).toHaveLength(1);
    expect(violations[0].line).toBe(5);
    expect(violations[0].suggestions).toEqual([
      "import { MCQ } from '@/components/react/MCQ';",
      "import { Quiz } from '@/components/react/Quiz';",
    ]);

    const multiline = `import {
  CourseGraph,
  ProgressTransfer,
} from "@/components/react";
`;
    const multiViolations = findReactBarrelImports(multiline, 'src/pages/catalog.astro');
    expect(multiViolations).toHaveLength(1);
    expect(multiViolations[0].line).toBe(1);
    expect(multiViolations[0].suggestions).toEqual([
      "import { CourseGraph } from '@/components/react/CourseGraph';",
      "import { ProgressTransfer } from '@/components/react/ProgressTransfer';",
    ]);
  });

  test('fails on type imports, /index barrel paths, re-exports, and dynamic imports', () => {
    const ts = [
      "import type { CourseNode } from '@/components/react';",
      "import { LessonComplete } from '@/components/react/index';",
      "export { Callout } from '@/components/react/index.ts';",
      "const mod = await import('@/components/react');",
    ].join('\n');

    const violations = findReactBarrelImports(ts, 'src/lib/bad.ts');
    expect(violations.map((v) => v.line)).toEqual([1, 2, 3, 4]);
    expect(violations[0].suggestions).toEqual([
      "import type { CourseNode } from '@/components/react/CourseNode';",
    ]);
  });

  test('ignores comments and MDX fenced code blocks', () => {
    const mdx = `---
title: Docs Example
---

import { MCQ } from '@/components/react/MCQ';

\`\`\`ts
// Example of old barrel import:
import { MCQ } from '@/components/react';
\`\`\`
`;
    expect(findReactBarrelImports(mdx, 'src/content/lessons/en/test/docs.mdx')).toEqual([]);

    const ts = `// Never do: import { MCQ } from '@/components/react';
/* Or: import { Quiz } from '@/components/react'; */
import { MCQ } from '@/components/react/MCQ';
`;
    expect(findReactBarrelImports(ts, 'src/lib/commented.ts')).toEqual([]);
  });

  test('CLI exits non-zero on barrel fixture directory and 0 on direct-import fixture directory', () => {
    const dir = mkdtempSync(join(tmpdir(), 'check-react-imports-'));
    try {
      const badDir = join(dir, 'bad');
      const goodDir = join(dir, 'good');
      mkdirSync(badDir, { recursive: true });
      mkdirSync(goodDir, { recursive: true });

      writeFileSync(
        join(badDir, 'lesson.mdx'),
        `---\ntitle: Bad\n---\nimport { MCQ } from '@/components/react';\n`,
      );
      writeFileSync(
        join(goodDir, 'lesson.mdx'),
        `---\ntitle: Good\n---\nimport { MCQ } from '@/components/react/MCQ';\n`,
      );

      expect(scanReactImports(badDir, badDir).violations).toHaveLength(1);
      expect(scanReactImports(goodDir, goodDir).violations).toHaveLength(0);

      const badRun = spawnSync('bun', ['run', SCRIPT_PATH, badDir], { encoding: 'utf8' });
      expect(badRun.status).toBe(1);
      expect(badRun.stderr).toContain('lesson.mdx:4');
      expect(badRun.stderr).toContain("@/components/react/MCQ");

      const goodRun = spawnSync('bun', ['run', SCRIPT_PATH, goodDir], { encoding: 'utf8' });
      expect(goodRun.status).toBe(0);
      expect(goodRun.stdout).toContain('React imports OK');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
