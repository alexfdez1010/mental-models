/**
 * Runs after rehype-katex and records whether a document rendered any math, so
 * LessonLayout and topic pages can load the KaTeX stylesheet only when needed.
 */
import type { RehypePlugin } from '@astrojs/markdown-remark';

interface HastNode {
  children?: unknown[];
  properties?: { className?: unknown };
}

const hasKatex = (value: unknown): boolean => {
  const node = value as HastNode;
  const classes = node.properties?.className;
  return (Array.isArray(classes) && classes.includes('katex')) || (node.children ?? []).some(hasKatex);
};

export const rehypeHasMath: RehypePlugin = () => (tree, file) => {
  const frontmatter = file.data.astro?.frontmatter;
  if (frontmatter && hasKatex(tree)) frontmatter.hasMath = true;
};
