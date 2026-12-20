import type { EditorPaneId, SplitOrientation, Workspace } from '../types';
import { nextActiveTab } from './tree';

export interface PaneTabs {
  openTabs: string[];
  activeTabId: string | null;
}

/** Returns the primary pane fields directly on the workspace object. */
export function primaryPane(workspace: Workspace): PaneTabs {
  return workspace;
}

export function paneFor(workspace: Workspace, paneId: EditorPaneId): PaneTabs {
  if (paneId === 'split' && workspace.splitPane) return workspace.splitPane;
  return workspace;
}

export function resolveOpenTarget(workspace: Workspace, paneId?: EditorPaneId): EditorPaneId {
  if (paneId === 'split' && workspace.splitPane) return 'split';
  if (paneId === 'primary') return 'primary';
  if (workspace.splitPane && workspace.focusedPane === 'split') return 'split';
  return 'primary';
}

export function activeRequestIdForPane(workspace: Workspace, paneId: EditorPaneId): string | null {
  return paneFor(workspace, paneId).activeTabId;
}

export function focusedRequestId(workspace: Workspace | null | undefined): string | null {
  if (!workspace) return null;
  if (workspace.splitPane && workspace.focusedPane === 'split') return workspace.splitPane.activeTabId;
  return workspace.activeTabId;
}

export function closeTabInPane(pane: PaneTabs, requestId: string): boolean {
  if (!pane.openTabs.includes(requestId)) return false;
  const next = nextActiveTab(pane.openTabs, pane.activeTabId, requestId);
  pane.openTabs = pane.openTabs.filter((id) => id !== requestId);
  pane.activeTabId = next;
  return true;
}

/**
 * Removes tabs for deleted requests from a pane while keeping the active tab
 * as close as possible to the previously active position.
 */
export function removeTabsFromPane(pane: PaneTabs, closing: Set<string>): void {
  for (const id of Array.from(pane.openTabs)) {
    if (closing.has(id)) closeTabInPane(pane, id);
  }
}

/** Creates or re-orients the secondary pane. Returns the new orientation. */
export function applySplit(workspace: Workspace, orientation: SplitOrientation): void {
  if (workspace.splitPane) {
    workspace.splitPane.orientation = orientation;
    return;
  }
  const requestId = workspace.activeTabId;
  workspace.splitPane = {
    orientation,
    openTabs: requestId ? [requestId] : [],
    activeTabId: requestId ?? null,
  };
  workspace.focusedPane = 'split';
}

/** Merges the secondary pane's tabs back into the primary pane and closes the split. */
export function applyMerge(workspace: Workspace): boolean {
  const split = workspace.splitPane;
  if (!split) return false;
  const mergedTabs = [...workspace.openTabs];
  for (const id of split.openTabs) {
    if (!mergedTabs.includes(id)) mergedTabs.push(id);
  }
  const preferred =
    workspace.focusedPane === 'split'
      ? split.activeTabId ?? workspace.activeTabId
      : workspace.activeTabId ?? split.activeTabId;
  workspace.openTabs = mergedTabs;
  workspace.activeTabId =
    preferred && mergedTabs.includes(preferred) ? preferred : mergedTabs[0] ?? null;
  workspace.splitPane = null;
  workspace.focusedPane = 'primary';
  return true;
}

/** Normalizes persisted split state against requests that still exist. */
export function normalizePaneState(workspace: Workspace): void {
  const validIds = new Set(Object.keys(workspace.requests));
  const clean = (tabs: unknown, active: unknown): PaneTabs => {
    const list = Array.isArray(tabs)
      ? Array.from(new Set(tabs.filter((id): id is string => typeof id === 'string' && validIds.has(id))))
      : [];
    const activeId = typeof active === 'string' && list.includes(active) ? active : list[0] ?? null;
    return { openTabs: list, activeTabId: activeId };
  };
  const primary = clean(workspace.openTabs, workspace.activeTabId);
  workspace.openTabs = primary.openTabs;
  workspace.activeTabId = primary.activeTabId;

  const rawSplit = workspace.splitPane as Partial<Workspace['splitPane']> | null | undefined;
  if (rawSplit && typeof rawSplit === 'object') {
    const split = clean(rawSplit.openTabs, rawSplit.activeTabId);
    workspace.splitPane = {
      orientation: rawSplit.orientation === 'vertical' ? 'vertical' : 'horizontal',
      openTabs: split.openTabs,
      activeTabId: split.activeTabId,
    };
    workspace.focusedPane = workspace.focusedPane === 'split' ? 'split' : 'primary';
  } else {
    workspace.splitPane = null;
    workspace.focusedPane = 'primary';
  }
}
