import type { ApiRequest, FolderNode, TreeNode } from '../types';
import { newId, now } from './id';

export interface NodeLocation {
  node: TreeNode;
  parentId: string | null;
  index: number;
  siblings: TreeNode[];
}

export function findNodeLocation(nodes: TreeNode[], id: string, parentId: string | null = null): NodeLocation | null {
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (node.id === id) return { node, parentId, index: i, siblings: nodes };
    if (node.kind === 'folder') {
      const found = findNodeLocation(node.children, id, node.id);
      if (found) return found;
    }
  }
  return null;
}

export function findNode(nodes: TreeNode[], id: string): TreeNode | null {
  return findNodeLocation(nodes, id)?.node ?? null;
}

export function updateNode(nodes: TreeNode[], id: string, updater: (node: TreeNode) => TreeNode): TreeNode[] {
  let changed = false;
  const next = nodes.map((node) => {
    if (node.id === id) {
      changed = true;
      return updater(node);
    }
    if (node.kind === 'folder') {
      const children = updateNode(node.children, id, updater);
      if (children !== node.children) {
        changed = true;
        return { ...node, children };
      }
    }
    return node;
  });
  return changed ? next : nodes;
}

export function insertNode(nodes: TreeNode[], parentId: string | null, node: TreeNode, index?: number): TreeNode[] {
  if (parentId === null) {
    const next = [...nodes];
    next.splice(index ?? next.length, 0, node);
    return next;
  }
  let changed = false;
  const next = nodes.map((current) => {
    if (current.kind !== 'folder') return current;
    if (current.id === parentId) {
      changed = true;
      const children = [...current.children];
      children.splice(index ?? children.length, 0, node);
      return { ...current, children, expanded: true };
    }
    const children = insertNode(current.children, parentId, node, index);
    if (children !== current.children) {
      changed = true;
      return { ...current, children };
    }
    return current;
  });
  return changed ? next : nodes;
}

export function removeNode(
  nodes: TreeNode[],
  id: string,
): { tree: TreeNode[]; removed: TreeNode | null; parentId: string | null; index: number } {
  for (let i = 0; i < nodes.length; i++) {
    const node = nodes[i];
    if (node.id === id) {
      return { tree: [...nodes.slice(0, i), ...nodes.slice(i + 1)], removed: node, parentId: null, index: i };
    }
    if (node.kind === 'folder') {
      const result = removeNode(node.children, id);
      if (result.removed) {
        const nextChildren = result.tree;
        const nextTree = [...nodes];
        nextTree[i] = { ...node, children: nextChildren };
        return {
          tree: nextTree,
          removed: result.removed,
          parentId: result.parentId ?? node.id,
          index: result.index,
        };
      }
    }
  }
  return { tree: nodes, removed: null, parentId: null, index: -1 };
}

/** Returns true when folder `ancestorId` is `targetId` itself or contains it. */
export function folderContains(nodes: TreeNode[], ancestorId: string, targetId: string): boolean {
  if (ancestorId === targetId) return true;
  const ancestor = findNode(nodes, ancestorId);
  if (!ancestor || ancestor.kind !== 'folder') return false;
  const walk = (list: TreeNode[]): boolean =>
    list.some((node) => node.id === targetId || (node.kind === 'folder' && walk(node.children)));
  return walk(ancestor.children);
}

export function canMoveNode(tree: TreeNode[], dragId: string, targetFolderId: string | null): boolean {
  if (dragId === targetFolderId) return false;
  const loc = findNodeLocation(tree, dragId);
  if (!loc) return false;
  if (targetFolderId !== null) {
    const target = findNode(tree, targetFolderId);
    if (!target || target.kind !== 'folder') return false;
    if (loc.node.kind === 'folder' && folderContains(tree, dragId, targetFolderId)) return false;
  }
  return true;
}

/** Moves a node into `targetFolderId` (null = workspace root), appended at the end. */
export function moveNode(tree: TreeNode[], dragId: string, targetFolderId: string | null): TreeNode[] {
  if (!canMoveNode(tree, dragId, targetFolderId)) return tree;
  const loc = findNodeLocation(tree, dragId);
  if (!loc) return tree;
  // Dropping at the end of the same parent is a no-op.
  if (loc.parentId === targetFolderId && loc.index === loc.siblings.length - 1) return tree;
  const { tree: removedTree, removed } = removeNode(tree, dragId);
  if (!removed) return tree;
  return insertNode(removedTree, targetFolderId, removed);
}

export function collectRequestIds(node: TreeNode | null, into: string[] = []): string[] {
  if (!node) return into;
  if (node.kind === 'request') {
    into.push(node.requestId);
  } else {
    for (const child of node.children) collectRequestIds(child, into);
  }
  return into;
}

export function collectTreeRequestIds(nodes: TreeNode[]): string[] {
  const ids: string[] = [];
  for (const node of nodes) collectRequestIds(node, ids);
  return ids;
}

/** Requests in tree order, skipping dangling references. */
export function orderedRequests(nodes: TreeNode[], requests: Record<string, ApiRequest>): ApiRequest[] {
  return collectTreeRequestIds(nodes)
    .map((id) => requests[id])
    .filter((req): req is ApiRequest => Boolean(req));
}

export interface FolderInfo {
  id: string;
  name: string;
  depth: number;
  path: string[];
  requestCount: number;
}

export function flattenFolders(nodes: TreeNode[], requests: Record<string, ApiRequest>): FolderInfo[] {
  const out: FolderInfo[] = [];
  const countRequests = (node: TreeNode): number =>
    node.kind === 'request' ? (requests[node.requestId] ? 1 : 0) : node.children.reduce((sum, child) => sum + countRequests(child), 0);
  const walk = (list: TreeNode[], depth: number, path: string[]) => {
    for (const node of list) {
      if (node.kind !== 'folder') continue;
      const nextPath = [...path, node.name];
      out.push({
        id: node.id,
        name: node.name,
        depth,
        path: nextPath,
        requestCount: countRequests(node),
      });
      walk(node.children, depth + 1, nextPath);
    }
  };
  walk(nodes, 0, []);
  return out;
}

/** Deep-clones a request, regenerating all ids. */
export function cloneRequest(req: ApiRequest, options: { suffix?: string } = {}): ApiRequest {
  const ts = now();
  return {
    ...req,
    id: newId('req'),
    name: options.suffix ? `${req.name}${options.suffix}` : req.name,
    params: req.params.map((item) => ({ ...item, id: newId('kv') })),
    headers: req.headers.map((item) => ({ ...item, id: newId('kv') })),
    body: {
      ...req.body,
      form: req.body.form.map((item) => ({ ...item, id: newId('kv') })),
      binary: req.body.binary ? { ...req.body.binary } : null,
    },
    auth: { ...req.auth },
    createdAt: ts,
    updatedAt: ts,
  };
}

/**
 * Clones a subtree with fresh ids. Returns the cloned node and a map containing
 * only the newly created requests. Returns null when a request reference is dangling.
 */
export function cloneSubtree(
  node: TreeNode,
  requests: Record<string, ApiRequest>,
  suffix = '',
): { node: TreeNode; requests: Record<string, ApiRequest> } | null {
  if (node.kind === 'request') {
    const original = requests[node.requestId];
    if (!original) return null;
    const cloned = cloneRequest(original, { suffix });
    return {
      node: { id: newId('node'), kind: 'request', requestId: cloned.id },
      requests: { [cloned.id]: cloned },
    };
  }
  const clonedRequests: Record<string, ApiRequest> = {};
  const children: TreeNode[] = [];
  for (const child of node.children) {
    const result = cloneSubtree(child, requests, suffix);
    if (!result) continue;
    children.push(result.node);
    Object.assign(clonedRequests, result.requests);
  }
  return {
    node: {
      ...node,
      id: newId('fld'),
      name: suffix ? `${node.name}${suffix}` : node.name,
      expanded: true,
      children,
    },
    requests: clonedRequests,
  };
}

/** Regenerates ids for a list of imported root nodes. */
export function cloneRootNodes(
  nodes: TreeNode[],
  requests: Record<string, ApiRequest>,
  suffix = '',
): { tree: TreeNode[]; requests: Record<string, ApiRequest> } {
  const tree: TreeNode[] = [];
  const clonedRequests: Record<string, ApiRequest> = {};
  for (const node of nodes) {
    const result = cloneSubtree(node, requests, suffix);
    if (!result) continue;
    tree.push(result.node);
    Object.assign(clonedRequests, result.requests);
  }
  return { tree, requests: clonedRequests };
}

/** Finds the next active tab id after closing `closingId`. */
export function nextActiveTab(openTabs: string[], activeTabId: string | null, closingId: string): string | null {
  if (activeTabId !== closingId) return activeTabId;
  const index = openTabs.indexOf(closingId);
  if (index === -1) return openTabs[0] ?? null;
  return openTabs[index + 1] ?? openTabs[index - 1] ?? null;
}
