import type { PathItemView } from "./types";

export interface PathTreeNode {
  key: string;
  fullPath: string;
  label: string;
  item: PathItemView | null;
  itemIndex: number | null;
  children: PathTreeNode[];
}

export interface FlatTreeRow {
  node: PathTreeNode;
  depth: number;
}

interface ParsedPath {
  root: string;
  segments: string[];
}

interface TrieNode {
  segment: string;
  item: PathItemView | null;
  itemIndex: number | null;
  children: Map<string, TrieNode>;
}

// Pin "en" locale instead of `undefined`: system locales like `zh-CN` sort CJK
// characters before Latin letters, whereas VS Code Explorer and `cap-core` sort
// ASCII/Latin before CJK.
const naturalCollator = new Intl.Collator("en", {
  numeric: true,
  sensitivity: "base",
});

/**
 * Case-insensitive natural comparison (`a2` < `a10`) with exact tie-breaking
 * so sibling ordering is always deterministic.
 */
export function naturalCompareIgnoreCase(a: string, b: string): number {
  const order = naturalCollator.compare(a, b);
  if (order !== 0) {
    return order;
  }
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/**
 * Normalize a path for tree building using universal `/` separators.
 *
 * Why `/` instead of Windows `\`: matches `cap-core` canonical storage, avoids
 * escaping noise, and keeps path parsing uniform across drive, UNC, and POSIX paths.
 */
function canonicalizeForTree(raw: string): string {
  let normalized = raw.trim().replace(/\\/g, "/");
  if (/^[a-z]:($|\/)/.test(normalized)) {
    normalized = normalized[0].toUpperCase() + normalized.slice(1);
  }
  if (/^[A-Z]:$/.test(normalized)) {
    return `${normalized}/`;
  }
  if (normalized !== "/" && !/^[A-Z]:\/$/.test(normalized)) {
    normalized = normalized.replace(/\/+$/, "");
  }
  return normalized;
}

function parsePath(raw: string): ParsedPath {
  const normalized = canonicalizeForTree(raw);

  // Windows drive path: E:/ or E:/a/b
  if (/^[A-Z]:\//.test(normalized)) {
    const root = normalized.slice(0, 2);
    const rest = normalized.slice(3);
    return {
      root,
      segments: rest ? rest.split("/").filter(Boolean) : [],
    };
  }

  // UNC path: //server/share or //server/share/a/b
  if (normalized.startsWith("//")) {
    const parts = normalized.slice(2).split("/").filter(Boolean);
    if (parts.length >= 2) {
      return {
        root: `//${parts[0]}/${parts[1]}`,
        segments: parts.slice(2),
      };
    }
    return {
      root: normalized,
      segments: [],
    };
  }

  // POSIX absolute path: / or /a/b
  if (normalized.startsWith("/")) {
    return {
      root: "/",
      segments: normalized.slice(1).split("/").filter(Boolean),
    };
  }

  return {
    root: "",
    segments: normalized.split("/").filter(Boolean),
  };
}

function joinFullPath(root: string, segments: string[]): string {
  if (/^[A-Z]:$/.test(root)) {
    return segments.length === 0 ? `${root}/` : `${root}/${segments.join("/")}`;
  }
  if (root === "/") {
    return segments.length === 0 ? "/" : `/${segments.join("/")}`;
  }
  if (root.startsWith("//")) {
    return segments.length === 0 ? root : `${root}/${segments.join("/")}`;
  }
  return segments.join("/");
}

function sortTreeNodes(nodes: PathTreeNode[]): PathTreeNode[] {
  return nodes.sort((a, b) => {
    const aHasChildren = a.children.length > 0;
    const bHasChildren = b.children.length > 0;
    if (aHasChildren !== bHasChildren) {
      return aHasChildren ? -1 : 1;
    }
    return naturalCompareIgnoreCase(a.label, b.label);
  });
}

function compressNode(
  startNode: TrieNode,
  root: string,
  ancestorSegments: string[],
  isRootNode: boolean
): PathTreeNode {
  let current = startNode;
  const absorbed: string[] = isRootNode ? [] : [startNode.segment];

  while (current.item === null && current.children.size === 1) {
    const onlyChild = current.children.values().next().value as TrieNode;
    absorbed.push(onlyChild.segment);
    current = onlyChild;
  }

  const allSegments = [...ancestorSegments, ...absorbed];
  const fullPath = joinFullPath(root, allSegments);
  const label = isRootNode ? fullPath : absorbed.join("/");

  const children = sortTreeNodes(
    Array.from(current.children.values()).map((child) =>
      compressNode(child, root, allSegments, false)
    )
  );

  return {
    key: fullPath.toLowerCase(),
    fullPath,
    label,
    item: current.item,
    itemIndex: current.itemIndex,
    children,
  };
}

/**
 * Build a compressed directory tree from flat saved path items.
 *
 * Shared ancestor directories are automatically extracted up to each drive/UNC/POSIX
 * root. Root nodes display their full path; non-root nodes display their compressed
 * path relative to their direct parent.
 */
export function buildPathTree(items: PathItemView[]): PathTreeNode[] {
  const roots = new Map<string, TrieNode>();

  items.forEach((item, itemIndex) => {
    const { root, segments } = parsePath(item.path);
    const rootKey = root.toLowerCase();

    let rootNode = roots.get(rootKey);
    if (!rootNode) {
      rootNode = {
        segment: root,
        item: null,
        itemIndex: null,
        children: new Map(),
      };
      roots.set(rootKey, rootNode);
    }

    let current = rootNode;
    for (const seg of segments) {
      const segKey = seg.toLowerCase();
      let next = current.children.get(segKey);
      if (!next) {
        next = {
          segment: seg,
          item: null,
          itemIndex: null,
          children: new Map(),
        };
        current.children.set(segKey, next);
      }
      current = next;
    }

    current.item = item;
    current.itemIndex = itemIndex;
  });

  const treeRoots = Array.from(roots.values()).map((rootTrie) =>
    compressNode(rootTrie, rootTrie.segment, [], true)
  );

  return sortTreeNodes(treeRoots);
}

/** Flatten the always-expanded tree in pre-order for full-width row rendering. */
export function flattenPathTree(nodes: PathTreeNode[], depth = 0): FlatTreeRow[] {
  const rows: FlatTreeRow[] = [];
  for (const node of nodes) {
    rows.push({ node, depth });
    if (node.children.length > 0) {
      rows.push(...flattenPathTree(node.children, depth + 1));
    }
  }
  return rows;
}
