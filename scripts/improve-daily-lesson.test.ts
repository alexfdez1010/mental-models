// Contract tests for the continuous-improvement cron wrapper.
//
// These are intentionally hermetic and fast: they syntax-check the script and
// assert the safety invariants are present in source. They do NOT execute a
// real run (which would invoke Claude / touch git) -- that surface is exercised
// by `scripts/improve-daily-lesson.sh --dry-run`, kept side-effect free for the
// same reason. Run with `bun test`.
import { describe, expect, test } from 'bun:test';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(here, 'improve-daily-lesson.sh');
const src = readFileSync(SCRIPT, 'utf8');
const INSTALLER = join(here, 'install-cron.sh');
const installSrc = readFileSync(INSTALLER, 'utf8');

describe('improve-daily-lesson.sh', () => {
  test('passes `bash -n` syntax check', () => {
    const r = spawnSync('bash', ['-n', SCRIPT], { encoding: 'utf8' });
    expect(r.stderr || '').toBe('');
    expect(r.status).toBe(0);
  });

  test('--help prints usage and exits 0 without side effects', () => {
    const r = spawnSync('bash', [SCRIPT, '--help'], { encoding: 'utf8' });
    expect(r.status).toBe(0);
    expect(r.stdout).toContain('improve-daily-lesson.sh');
    expect(r.stdout).toContain('--dry-run');
  });

  test('install-cron.sh wraps BOTH jobs in the SAME flock lock (no overlap)', () => {
    // The lock path is derived once per repo and shared by the builder and the
    // improver crontab lines, so a non-blocking `flock -n` makes them mutually
    // exclusive. The path is no longer hard-coded in this script.
    expect(installSrc).toMatch(/LOCK="\/tmp\/\$\{NAME\}-daily-lesson\.lock"/);
    expect(installSrc).toMatch(/builder_line\(\)[\s\S]*\$\{FLOCK\} -n \$\{LOCK\}/);
    expect(installSrc).toMatch(/improver_line\(\)[\s\S]*\$\{FLOCK\} -n \$\{LOCK\}/);
  });

  test('is strict bash', () => {
    expect(src).toMatch(/set -euo pipefail/);
  });

  test('constrains changes to the scripts/ + docs/ allowlist', () => {
    expect(src).toMatch(/ALLOW_RE='\^\(scripts\/\|docs\/\)'/);
    // Out-of-scope changes must abort without committing.
    expect(src).toContain('refusing to commit out-of-scope changes');
  });

  test('never commits red code (validation gates the commit)', () => {
    expect(src).toContain('refusing to publish');
    // The commit must come after a passing validation loop, not before.
    const commitIdx = src.indexOf('git commit -q');
    const validateIdx = src.indexOf('run_scoped_validation');
    expect(validateIdx).toBeGreaterThan(-1);
    expect(commitIdx).toBeGreaterThan(validateIdx);
  });

  test('runs every Claude/validation step under timeout + its own process group', () => {
    expect(src).toContain('setsid --wait timeout');
    expect(src).toMatch(/CLAUDE_TIMEOUT/);
    expect(src).toMatch(/CHECK_TIMEOUT/);
  });

  test('invokes Claude Code headlessly', () => {
    expect(src).toMatch(/claude -p .*--dangerously-skip-permissions/);
  });

  test('allows making no change when evidence is insufficient', () => {
    expect(src).toContain('no-op success');
    expect(src).toContain('made no changes');
  });

  test('only triggers `bun run check` for TS/Astro/MDX, never a full OG/content rebuild', () => {
    // The actual validation INVOCATION is the lightweight `bun run check`.
    expect(src).toContain('"check" bun run check');
    // The heavy content/OG pipeline is never INVOKED here (mentions in the
    // prompt prose telling Claude NOT to run them are fine).
    expect(src).not.toMatch(/run_in_group[^\n]*pre-commit/);
    expect(src).not.toMatch(/run_in_group[^\n]*og:/);
  });

  test('supports a dry-run / analyze-only mode', () => {
    expect(src).toMatch(/--dry-run\|--analyze-only\|-n/);
    expect(src).toContain('No Claude invoked');
  });
});

function git(args: string[], cwd: string): string {
  const r = spawnSync('git', args, { cwd, encoding: 'utf8' });
  if (r.status !== 0) {
    throw new Error(`git ${args.join(' ')} failed (${r.status}): ${r.stderr}`);
  }
  return (r.stdout || '').trim();
}

function runIsolatedImprove(claudeBody: string): {
  status: number | null;
  stdout: string;
  stderr: string;
  originHeadBefore: string;
  originHeadAfter: string;
  originFiles: string[];
  workTreeStatus: string;
  docExists: boolean;
} {
  const root = mkdtempSync(join(tmpdir(), 'improve-daily-lesson-test-'));
  const originDir = join(root, 'origin.git');
  const workDir = join(root, 'work');
  const fakeHome = join(root, 'home');

  try {
    mkdirSync(join(workDir, 'scripts'), { recursive: true });
    mkdirSync(join(workDir, 'docs'), { recursive: true });
    mkdirSync(join(workDir, 'src', 'pages'), { recursive: true });
    mkdirSync(join(fakeHome, '.local', 'bin'), { recursive: true });
    mkdirSync(join(fakeHome, '.bun', 'bin'), { recursive: true });

    copyFileSync(SCRIPT, join(workDir, 'scripts', 'improve-daily-lesson.sh'));
    chmodSync(join(workDir, 'scripts', 'improve-daily-lesson.sh'), 0o755);
    writeFileSync(join(workDir, 'scripts', 'helper.sh'), '#!/usr/bin/env bash\necho ok\n');
    chmodSync(join(workDir, 'scripts', 'helper.sh'), 0o755);
    writeFileSync(join(workDir, 'docs', 'daily-lesson-automation.md'), '# Automation\n');
    writeFileSync(join(workDir, 'src', 'pages', 'index.astro'), '---\n---\n<h1>Home</h1>\n');
    writeFileSync(join(workDir, '.gitignore'), '.daily-lesson-logs/\n');

    git(['init', '-b', 'main'], workDir);
    git(['config', 'user.name', 'Test User'], workDir);
    git(['config', 'user.email', 'test@example.com'], workDir);
    git(['add', '.'], workDir);
    git(['commit', '-q', '-m', 'initial commit'], workDir);

    git(['clone', '--bare', workDir, originDir], root);
    git(['remote', 'add', 'origin', originDir], workDir);
    git(['fetch', '--quiet', 'origin', 'main'], workDir);
    git(['branch', '--set-upstream-to=origin/main', 'main'], workDir);

    const originHeadBefore = git(['--git-dir', originDir, 'rev-parse', 'main'], root);

    const claudeBin = join(fakeHome, '.local', 'bin', 'claude');
    writeFileSync(claudeBin, `#!/usr/bin/env bash\nset -euo pipefail\n${claudeBody}\n`);
    chmodSync(claudeBin, 0o755);

    const bunBin = join(fakeHome, '.bun', 'bin', 'bun');
    writeFileSync(bunBin, '#!/usr/bin/env bash\nexit 0\n');
    chmodSync(bunBin, 0o755);

    const res = spawnSync('bash', [join(workDir, 'scripts', 'improve-daily-lesson.sh')], {
      cwd: workDir,
      env: { ...process.env, HOME: fakeHome, REPO: workDir },
      encoding: 'utf8',
    });

    const originHeadAfter = git(['--git-dir', originDir, 'rev-parse', 'main'], root);
    const originFiles = git(['--git-dir', originDir, 'ls-tree', '-r', '--name-only', 'main'], root)
      .split('\n')
      .filter(Boolean);
    const workTreeStatus = git(['status', '--porcelain'], workDir);
    const docExists = existsSync(join(workDir, 'docs', 'daily-lesson-automation.md'));

    return {
      status: res.status,
      stdout: res.stdout || '',
      stderr: res.stderr || '',
      originHeadBefore,
      originHeadAfter,
      originFiles,
      workTreeStatus,
      docExists,
    };
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

describe('improve-daily-lesson.sh behavioral allowlist enforcement', () => {
  test('rejects an out-of-scope staged rename and leaves origin/main unchanged', () => {
    const res = runIsolatedImprove(
      'git mv docs/daily-lesson-automation.md src/pages/canary-out-of-scope.astro',
    );

    expect(res.status).not.toBe(0);
    expect(res.originHeadAfter).toBe(res.originHeadBefore);
    expect(res.originFiles).not.toContain('src/pages/canary-out-of-scope.astro');
    expect(res.workTreeStatus).toBe('');
    expect(res.docExists).toBe(true);
  });

  test('rejects rename-plus-modify (RM) and untracked out-of-scope files with spaces and restores a clean tree', () => {
    const res = runIsolatedImprove(
      [
        'git mv docs/daily-lesson-automation.md "src/pages/canary with spaces.astro"',
        'echo "modified" >> "src/pages/canary with spaces.astro"',
        'echo "untracked" > "src/pages/untracked with spaces.astro"',
      ].join('\n'),
    );

    expect(res.status).not.toBe(0);
    expect(res.originHeadAfter).toBe(res.originHeadBefore);
    expect(res.originFiles).not.toContain('src/pages/canary with spaces.astro');
    expect(res.originFiles).not.toContain('src/pages/untracked with spaces.astro');
    expect(res.workTreeStatus).toBe('');
    expect(res.docExists).toBe(true);
  });

  test('commits and pushes valid in-scope edits and .sh renames with spaces cleanly', () => {
    const res = runIsolatedImprove(
      [
        'echo "doc update" >> docs/daily-lesson-automation.md',
        'git mv scripts/helper.sh "scripts/helper renamed.sh"',
      ].join('\n'),
    );

    expect(res.status).toBe(0);
    expect(res.originHeadAfter).not.toBe(res.originHeadBefore);
    expect(res.originFiles).toContain('scripts/helper renamed.sh');
    expect(res.originFiles).not.toContain('scripts/helper.sh');
    expect(res.workTreeStatus).toBe('');
  });
});
