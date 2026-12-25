import { cx } from '@/components/react/cx';

/** A node in a {@link MindMap}. Compose recursively via {@link children}. */
export interface MindNode {
  /** Short label for this node (a concept / chunk). */
  label: string;
  /** Optional sub-branches. */
  children?: MindNode[];
}

/** Props for the {@link MindMap} component. */
export interface MindMapProps {
  /** The central node and its branches. */
  root: MindNode;
  /** Optional heading shown above the map. */
  title?: string;
  /** Optional caption shown beneath the map. */
  caption?: string;
  /** Eyebrow label. Defaults to `'Big picture'`. */
  eyebrow?: string;
  /** Summary text for the collapsible text-outline fallback. Defaults to `'Text outline'`. */
  outlineLabel?: string;
  /** Extra classes merged onto the root element. */
  className?: string;
}

/** Positioned node produced by {@link layoutMindMap}. */
export interface LayoutNode {
  id: string;
  label: string;
  lines: string[];
  depth: number;
  branchIndex: number;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  lineHeight: number;
  fontWeight: number;
  rx: number;
  padX: number;
  padY: number;
}

/** Cubic Bézier connector between a parent node and a child node. */
export interface LayoutEdge {
  id: string;
  depth: number;
  branchIndex: number;
  d: string;
}

/** Complete deterministic SVG layout for a {@link MindNode} tree. */
export interface MindMapLayout {
  width: number;
  height: number;
  nodes: LayoutNode[];
  edges: LayoutEdge[];
}

interface DepthStyle {
  fontSize: number;
  lineHeight: number;
  fontWeight: number;
  maxTextWidth: number;
  minBoxWidth: number;
  padX: number;
  padY: number;
  rx: number;
}

const ROOT_STYLE: DepthStyle = {
  fontSize: 15,
  lineHeight: 20,
  fontWeight: 600,
  maxTextWidth: 168,
  minBoxWidth: 112,
  padX: 18,
  padY: 12,
  rx: 14,
};

const BRANCH_STYLE: DepthStyle = {
  fontSize: 13.5,
  lineHeight: 18.5,
  fontWeight: 600,
  maxTextWidth: 196,
  minBoxWidth: 96,
  padX: 14,
  padY: 9,
  rx: 10,
};

const LEAF_STYLE: DepthStyle = {
  fontSize: 12.5,
  lineHeight: 17.5,
  fontWeight: 400,
  maxTextWidth: 236,
  minBoxWidth: 88,
  padX: 12,
  padY: 8,
  rx: 8,
};

const PAD_OUTER_X = 16;
const PAD_OUTER_Y = 16;
const COL_GAP = 42;
const ROW_GAP = 10;
const TOP_BRANCH_GAP = 16;

// Subtle warm-amber stroke ramp aligned with src/styles/global.css @theme tokens.
const BRANCH_ACCENT_STROKES = [
  'var(--color-brand-600, #b96c2c)',
  'var(--color-brand-500, #cf8443)',
  'var(--color-accent-600, #c5852f)',
  'var(--color-brand-700, #985623)',
  'var(--color-brand-400, #dca06a)',
  'var(--color-brand-800, #79451f)',
] as const;

function styleForDepth(depth: number): DepthStyle {
  if (depth === 0) return ROOT_STYLE;
  if (depth === 1) return BRANCH_STYLE;
  return LEAF_STYLE;
}

/**
 * Pure, deterministic character-width heuristic in SVG user units.
 * Intentionally slightly conservative (safety multiplier included) so wrapped
 * text never clips against node borders without browser DOM measurement.
 */
function estimateCharWidth(ch: string, fontSize: number, bold: boolean): number {
  let factor = 0.56;
  if (ch === ' ') {
    factor = 0.28;
  } else if ("iIljtf1|.,:;!'\"()[]{}".includes(ch)) {
    factor = 0.36;
  } else if ('mwMW@%#&—'.includes(ch)) {
    factor = 0.86;
  } else if (ch >= 'A' && ch <= 'Z') {
    factor = 0.7;
  } else if (/[ÁÉÍÓÚÜÑÀÈÌÒÙÂÊÎÔÛ]/.test(ch)) {
    factor = 0.72;
  }
  const weightScale = bold ? 1.05 : 1.0;
  return ch.length ? fontSize * factor * weightScale * 1.06 : 0;
}

/** Estimate rendered pixel width of a single line of text. */
export function estimateTextWidth(text: string, fontSize: number, bold = false): number {
  let total = 0;
  for (const ch of text) {
    total += estimateCharWidth(ch, fontSize, bold);
  }
  return total;
}

/** Split an overlong unbreakable token so it never overflows `maxWidth`. */
function splitLongToken(token: string, maxWidth: number, fontSize: number, bold: boolean): string[] {
  const parts: string[] = [];
  let current = '';
  let currentW = 0;
  for (const ch of token) {
    const chW = estimateCharWidth(ch, fontSize, bold);
    if (current.length > 0 && currentW + chW > maxWidth) {
      parts.push(current);
      current = ch;
      currentW = chW;
    } else {
      current += ch;
      currentW += chW;
    }
  }
  if (current) parts.push(current);
  return parts;
}

/**
 * Wrap a node label into one or more lines that fit within `maxWidth`.
 * Pure and synchronous — safe for Astro SSR in Node and Bun.
 */
export function wrapLabel(
  label: string,
  maxWidth: number,
  fontSize: number,
  bold = false,
): string[] {
  const normalized = label.replace(/\s+/g, ' ').trim();
  if (!normalized) return [''];

  const words = normalized.split(' ');
  const spaceW = estimateCharWidth(' ', fontSize, bold);
  const lines: string[] = [];
  let current = '';
  let currentW = 0;

  for (const rawWord of words) {
    const wordW = estimateTextWidth(rawWord, fontSize, bold);

    if (wordW > maxWidth) {
      if (current) {
        lines.push(current);
        current = '';
        currentW = 0;
      }
      const chunks = splitLongToken(rawWord, maxWidth, fontSize, bold);
      for (let i = 0; i < chunks.length - 1; i++) {
        lines.push(chunks[i]);
      }
      const tail = chunks[chunks.length - 1] ?? '';
      current = tail;
      currentW = estimateTextWidth(tail, fontSize, bold);
      continue;
    }

    if (!current) {
      current = rawWord;
      currentW = wordW;
    } else if (currentW + spaceW + wordW <= maxWidth) {
      current = `${current} ${rawWord}`;
      currentW += spaceW + wordW;
    } else {
      lines.push(current);
      current = rawWord;
      currentW = wordW;
    }
  }

  if (current) lines.push(current);
  return lines.length ? lines : [''];
}

interface MeasuredTree {
  id: string;
  label: string;
  lines: string[];
  depth: number;
  branchIndex: number;
  style: DepthStyle;
  width: number;
  height: number;
  subtreeHeight: number;
  childrenTotalHeight: number;
  children: MeasuredTree[];
}

/**
 * Compute a deterministic left-to-right tidy tree layout for any {@link MindNode}
 * hierarchy. Every depth occupies a disjoint horizontal column and every subtree
 * owns a disjoint vertical band, guaranteeing zero node overlaps.
 */
export function layoutMindMap(root: MindNode): MindMapLayout {
  const colMaxWidths: number[] = [];

  function measure(
    node: MindNode,
    depth: number,
    branchIndex: number,
    pathId: string,
  ): MeasuredTree {
    const style = styleForDepth(depth);
    const bold = style.fontWeight >= 600;
    const lines = wrapLabel(node.label ?? '', style.maxTextWidth, style.fontSize, bold);
    const longestLine = lines.reduce(
      (max, line) => Math.max(max, estimateTextWidth(line, style.fontSize, bold)),
      0,
    );
    const width = Math.max(style.minBoxWidth, Math.ceil(longestLine) + style.padX * 2);
    const height = Math.ceil(lines.length * style.lineHeight + style.padY * 2);

    colMaxWidths[depth] = Math.max(colMaxWidths[depth] ?? 0, width);

    const rawChildren = node.children ?? [];
    const children = rawChildren.map((child, idx) =>
      measure(child, depth + 1, depth === 0 ? idx : branchIndex, `${pathId}-${idx}`),
    );

    const gap = depth === 0 ? TOP_BRANCH_GAP : ROW_GAP;
    const childrenTotalHeight =
      children.length > 0
        ? children.reduce((sum, c) => sum + c.subtreeHeight, 0) + gap * (children.length - 1)
        : 0;

    return {
      id: pathId,
      label: node.label,
      lines,
      depth,
      branchIndex,
      style,
      width,
      height,
      subtreeHeight: Math.max(height, childrenTotalHeight),
      childrenTotalHeight,
      children,
    };
  }

  const measuredRoot = measure(root, 0, 0, 'n0');

  const colX: number[] = [];
  let cursorX = PAD_OUTER_X;
  for (let d = 0; d < colMaxWidths.length; d++) {
    colX[d] = cursorX;
    cursorX += colMaxWidths[d] + COL_GAP;
  }

  const nodes: LayoutNode[] = [];
  const edges: LayoutEdge[] = [];

  function place(tree: MeasuredTree, yStart: number): LayoutNode {
    const x = colX[tree.depth];
    const y = yStart + (tree.subtreeHeight - tree.height) / 2;
    const placed: LayoutNode = {
      id: tree.id,
      label: tree.label,
      lines: tree.lines,
      depth: tree.depth,
      branchIndex: tree.branchIndex,
      x,
      y,
      width: tree.width,
      height: tree.height,
      fontSize: tree.style.fontSize,
      lineHeight: tree.style.lineHeight,
      fontWeight: tree.style.fontWeight,
      rx: tree.style.rx,
      padX: tree.style.padX,
      padY: tree.style.padY,
    };
    nodes.push(placed);

    if (tree.children.length > 0) {
      const gap = tree.depth === 0 ? TOP_BRANCH_GAP : ROW_GAP;
      let childY = yStart + (tree.subtreeHeight - tree.childrenTotalHeight) / 2;
      const x1 = placed.x + placed.width;
      const y1 = placed.y + placed.height / 2;

      for (const child of tree.children) {
        const placedChild = place(child, childY);
        const x2 = placedChild.x;
        const y2 = placedChild.y + placedChild.height / 2;
        const midX = x1 + (x2 - x1) * 0.5;
        edges.push({
          id: `e-${placed.id}-${placedChild.id}`,
          depth: placed.depth,
          branchIndex: placedChild.branchIndex,
          d: `M ${x1.toFixed(1)} ${y1.toFixed(1)} C ${midX.toFixed(1)} ${y1.toFixed(1)}, ${midX.toFixed(1)} ${y2.toFixed(1)}, ${x2.toFixed(1)} ${y2.toFixed(1)}`,
        });
        childY += child.subtreeHeight + gap;
      }
    }

    return placed;
  }

  place(measuredRoot, PAD_OUTER_Y);

  const totalWidth =
    colX[colX.length - 1] + colMaxWidths[colMaxWidths.length - 1] + PAD_OUTER_X;
  const totalHeight = measuredRoot.subtreeHeight + PAD_OUTER_Y * 2;

  return {
    width: Math.ceil(totalWidth),
    height: Math.ceil(totalHeight),
    nodes,
    edges,
  };
}

function nodeColors(depth: number, branchIndex: number) {
  if (depth === 0) {
    return {
      fill: 'var(--color-brand-700, #985623)',
      stroke: 'var(--color-brand-800, #79451f)',
      text: '#ffffff',
      strokeWidth: 1.5,
      fontFamily: "var(--font-display, 'Fraunces Variable', 'Inter Variable', ui-serif, Georgia, serif)",
    };
  }
  if (depth === 1) {
    return {
      fill: 'var(--color-brand-100, #faf0e6)',
      stroke: BRANCH_ACCENT_STROKES[branchIndex % BRANCH_ACCENT_STROKES.length],
      text: 'var(--color-ink-900, #1a1714)',
      strokeWidth: 1.5,
      fontFamily: "var(--font-sans, 'Inter Variable', ui-sans-serif, system-ui, -apple-system, sans-serif)",
    };
  }
  return {
    fill: 'var(--color-surface, #ffffff)',
    stroke: 'var(--color-brand-300, #e9c19b)',
    text: 'var(--color-ink-800, #262220)',
    strokeWidth: 1.25,
    fontFamily: "var(--font-sans, 'Inter Variable', ui-sans-serif, system-ui, -apple-system, sans-serif)",
  };
}

/** Accessible, no-JS-friendly nested list mirroring the same tree. */
function Outline({ node, root = false }: { node: MindNode; root?: boolean }) {
  return (
    <li className={cx(!root && 'mt-1')}>
      <span className={cx(root ? 'font-display font-semibold text-ink-900' : 'text-ink-700')}>
        {node.label}
      </span>
      {node.children?.length ? (
        <ul className="mt-1 list-disc space-y-1 pl-5 marker:text-brand-400">
          {node.children.map((c, i) => (
            <Outline key={i} node={c} />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

/**
 * Server-rendered mind map for the **chunking close** of a lesson — a "big
 * picture" recap rendered directly as a deterministic SVG tree during Astro
 * SSR with zero client-side JavaScript. Author the tree as structured
 * {@link MindNode} data; the component emits both the inline SVG diagram and
 * an equivalent accessible `<details>` text outline from the same source.
 */
export function MindMap({
  root,
  title,
  caption,
  eyebrow = 'Big picture',
  outlineLabel = 'Text outline',
  className,
}: MindMapProps) {
  // Fail the build on a mis-authored map rather than rendering an empty figure.
  // Runs during SSR/prerender → red build.
  if (!root || !root.label?.trim()) {
    throw new Error('MindMap: `root` must be an object with a non-empty `label`.');
  }
  if (!root.children?.length) {
    throw new Error(
      `MindMap "${root.label}": \`root.children\` is empty — a map with no ` +
        'branches has nothing to show.',
    );
  }

  const layout = layoutMindMap(root);
  const minReadableWidth = Math.min(layout.width, 560);

  return (
    <figure className={cx('brutal my-6 bg-surface p-5', className)}>
      <p className="font-display text-xs font-semibold uppercase tracking-wide text-brand-600">
        {eyebrow}
      </p>
      {title ? (
        <p className="mt-1 font-display text-lg font-semibold text-ink-900">{title}</p>
      ) : null}

      <div
        role="img"
        aria-label={title?.trim() || root.label}
        className="mt-4 overflow-x-auto"
      >
        <svg
          xmlns="http://www.w3.org/2000/svg"
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          width={layout.width}
          height={layout.height}
          aria-hidden="true"
          focusable="false"
          className="mx-auto block h-auto max-w-full"
          style={{ minWidth: `${minReadableWidth}px` }}
        >
          <g data-layer="edges" fill="none" strokeLinecap="round">
            {layout.edges.map((edge) => (
              <path
                key={edge.id}
                d={edge.d}
                stroke={
                  edge.depth === 0
                    ? 'var(--color-brand-400, #dca06a)'
                    : 'var(--color-brand-300, #e9c19b)'
                }
                strokeWidth={edge.depth === 0 ? 2 : 1.5}
              />
            ))}
          </g>

          <g data-layer="nodes">
            {layout.nodes.map((node) => {
              const colors = nodeColors(node.depth, node.branchIndex);
              const textBlockHeight = node.lines.length * node.lineHeight;
              const firstBaselineY =
                node.y + (node.height - textBlockHeight) / 2 + node.fontSize * 0.85;
              const textX = node.depth === 0 ? node.x + node.width / 2 : node.x + node.padX;
              const textAnchor = node.depth === 0 ? 'middle' : 'start';

              return (
                <g key={node.id} data-depth={node.depth}>
                  <rect
                    x={node.x}
                    y={node.y}
                    width={node.width}
                    height={node.height}
                    rx={node.rx}
                    ry={node.rx}
                    fill={colors.fill}
                    stroke={colors.stroke}
                    strokeWidth={colors.strokeWidth}
                  />
                  <text
                    x={textX}
                    y={firstBaselineY}
                    textAnchor={textAnchor}
                    fill={colors.text}
                    fontSize={node.fontSize}
                    fontWeight={node.fontWeight}
                    fontFamily={colors.fontFamily}
                  >
                    {node.lines.map((line, i) => (
                      <tspan
                        key={i}
                        x={textX}
                        dy={i === 0 ? 0 : node.lineHeight}
                      >
                        {line}
                      </tspan>
                    ))}
                  </text>
                </g>
              );
            })}
          </g>
        </svg>
      </div>

      <details className="mt-3 text-sm">
        <summary className="cursor-pointer font-medium text-brand-600 hover:text-brand-700">
          {outlineLabel}
        </summary>
        <ul className="mt-2 space-y-1">
          <Outline node={root} root />
        </ul>
      </details>

      {caption ? (
        <figcaption className="mt-3 text-sm text-ink-500">{caption}</figcaption>
      ) : null}
    </figure>
  );
}

export default MindMap;
