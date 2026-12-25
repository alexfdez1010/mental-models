/**
 * check-react-imports.ts — fail the build on React barrel imports.
 *
 * Importing React islands from `@/components/react` (or `@/components/react/index`)
 * forces Astro/Vite to bundle all React islands into one monolithic client chunk,
 * inflating every interactive page's JavaScript payload and slowing down builds.
 *
 * Every `.mdx`, `.astro`, and `.ts`/`.tsx` source file under `src/` must import
 * each React component directly from its own module path:
 *
 *   import { MCQ } from '@/components/react/MCQ';
 *   import { Quiz } from '@/components/react/Quiz';
 *
 * Run: `bun run check:react-imports`. Wired into `check` and `pre-commit`.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, relative, resolve } from 'node:path';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_TARGET = resolve(ROOT, 'src');
const SOURCE_EXTENSIONS = /\.(mdx|astro|ts|tsx|js|jsx|mjs|cjs)$/;

export interface BarrelImportViolation {
  file: string;
  line: number;
  statement: string;
  suggestions: string[];
}

/**
 * Replace comments and fenced code blocks (in MDX) with whitespace of the same
 * line structure so line numbers stay exact while ignoring non-executable text.
 */
function stripNonExecutable(source: string, filePath: string): string {
  const preserveNewlines = (match: string) => match.replace(/[^\n]/g, ' ');
  let masked = source;

  if (filePath.endsWith('.mdx')) {
    // Mask fenced code blocks (``` or ~~~) in MDX prose.
    masked = masked.replace(/^([ \t]*)(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1\2[ \t]*$/gm, preserveNewlines);
  }

  // Mask block comments /* ... */ and line comments // ... (outside string literals).
  masked = masked.replace(
    /\/\*[\s\S]*?\*\/|(^|[^:\\])\/\/[^\n]*/g,
    (match, prefix: string | undefined) => {
      if (match.startsWith('/*')) return preserveNewlines(match);
      const lead = prefix ?? '';
      return lead + preserveNewlines(match.slice(lead.length));
    },
  );

  return masked;
}

function lineNumberAt(source: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i++) {
    if (source.charCodeAt(i) === 10) line++;
  }
  return line;
}

function buildSuggestions(statement: string): string[] {
  const namedMatch = statement.match(
    /\b(?:import|export)\s+(type\s+)?\{([^}]+)\}\s+from\s+['"]@\/components\/react(?:\/index(?:\.[tj]sx?)?)?['"]/,
  );
  if (!namedMatch) {
    return ["import { ComponentName } from '@/components/react/ComponentName';"];
  }

  const isTopType = Boolean(namedMatch[1]);
  const isExport = statement.trimStart().startsWith('export');
  const keyword = isExport ? 'export' : 'import';
  const suggestions: string[] = [];

  for (const rawSpec of namedMatch[2].split(',')) {
    const spec = rawSpec.trim();
    if (!spec) continue;
    const isInlineType = spec.startsWith('type ');
    const clean = isInlineType ? spec.slice(5).trim() : spec;
    const baseName = clean.split(/\s+as\s+/)[0].trim();
    if (!baseName) continue;
    const moduleGuess = baseName.endsWith('Props') ? baseName.slice(0, -5) || baseName : baseName;
    const typePrefix = isTopType || isInlineType ? 'type ' : '';
    suggestions.push(
      `${keyword} ${typePrefix}{ ${clean} } from '@/components/react/${moduleGuess}';`,
    );
  }

  return suggestions.length > 0
    ? suggestions
    : ["import { ComponentName } from '@/components/react/ComponentName';"];
}

/**
 * Scan a single file's source text for forbidden imports/re-exports targeting
 * `@/components/react` or `@/components/react/index`.
 */
export function findReactBarrelImports(
  source: string,
  filePath: string,
): BarrelImportViolation[] {
  const masked = stripNonExecutable(source, filePath);
  const violations: BarrelImportViolation[] = [];

  const barrelSpec = String.raw`(['"])@\/components\/react(?:\/index(?:\.[tj]sx?)?)?\1`;
  const patterns = [
    // Static import or re-export: import ... from '@/components/react'
    new RegExp(
      String.raw`\b(?:import|export)\s+(?:type\s+)?(?:[\s\S]*?\s+from\s+)?${barrelSpec}\s*;?`,
      'g',
    ),
    // Dynamic import: import('@/components/react')
    new RegExp(String.raw`\bimport\s*\(\s*${barrelSpec}\s*\)`, 'g'),
  ];

  const seenIndices = new Set<number>();

  for (const re of patterns) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(masked)) !== null) {
      if (seenIndices.has(m.index)) continue;
      seenIndices.add(m.index);
      const rawStatement = source.slice(m.index, m.index + m[0].length).trim();
      violations.push({
        file: filePath,
        line: lineNumberAt(source, m.index),
        statement: rawStatement,
        suggestions: buildSuggestions(rawStatement),
      });
    }
  }

  return violations.sort((a, b) => a.line - b.line);
}

function walkSources(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = resolve(dir, entry.name);
    if (entry.isDirectory()) out.push(...walkSources(full));
    else if (SOURCE_EXTENSIONS.test(entry.name)) out.push(full);
  }
  return out;
}

export function scanReactImports(
  targetDir: string,
  rootDir: string = ROOT,
): { filesScanned: number; violations: BarrelImportViolation[] } {
  const files = walkSources(targetDir);
  const violations: BarrelImportViolation[] = [];
  for (const abs of files) {
    const source = readFileSync(abs, 'utf8');
    const rel = relative(rootDir, abs);
    violations.push(...findReactBarrelImports(source, rel));
  }
  return { filesScanned: files.length, violations };
}

function main() {
  const targetArg = process.argv[2];
  const targetDir = targetArg ? resolve(process.cwd(), targetArg) : DEFAULT_TARGET;
  const rootDir = targetArg ? targetDir : ROOT;
  const { filesScanned, violations } = scanReactImports(targetDir, rootDir);

  if (violations.length === 0) {
    console.log(
      `✓ React imports OK — 0 barrel imports across ${filesScanned} source files.`,
    );
    process.exit(0);
  }

  console.error(
    `✗ React barrel import(s) found — ${violations.length} violation(s):\n`,
  );
  for (const v of violations) {
    console.error(`  ${v.file}:${v.line}`);
    console.error(`    found: ${v.statement.replace(/\s+/g, ' ')}`);
    console.error('    use direct module path(s):');
    for (const s of v.suggestions) {
      console.error(`      ${s}`);
    }
    console.error('');
  }
  console.error(
    'Importing from `@/components/react` bundles all React islands into one shared chunk.\n' +
      'Import each component directly from `@/components/react/<ComponentName>` instead.',
  );
  process.exit(1);
}

const isDirectRun =
  process.argv[1] !== undefined &&
  resolve(process.argv[1]) === resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  main();
}
