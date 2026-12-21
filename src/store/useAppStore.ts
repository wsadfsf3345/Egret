import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { immer } from 'zustand/middleware/immer';
import {
  type ApiRequest,
  type AuthConfig,
  type BodyType,
  type DialogState,
  type EditorPaneId,
  type EnvVariable,
  type Environment,
  type KeyValueItem,
  type RequestBody,
  type RequestHistoryEntry,
  type ResponseRecord,
  type SidePanelState,
  type SplitOrientation,
  type Toast,
  type TreeNode,
  type Workspace,
} from '../types';
import {
  KNOWN_CONTENT_TYPES,
  contentTypeForBodyType,
  createEnvironment,
  createFolder,
  createInitialState,
  createRequest,
  createWorkspace as makeWorkspace,
  makeKeyValue,
} from '../lib/defaults';
import { newId, now } from '../lib/id';
import { type ImportedCollection, type ImportedWorkspace, type ParsedImport } from '../lib/importExport';
import { prepareRequest, syncParamsFromUrlInput } from '../lib/request';
import {
  replaceInWorkspace,
  type ReplaceOptions,
  type ReplaceSummary,
} from '../lib/search';
import { appStorage } from '../lib/storage';
import { sendWireRequest } from '../lib/transport';
import { replaceVariableReferencesInWorkspace } from '../lib/variableRename';
import { normalizeWorkspaceColor } from '../lib/workspaceColors';
import {
  applyMerge,
  applySplit,
  closeTabInPane,
  normalizePaneState,
  paneFor,
  removeTabsFromPane,
  resolveOpenTarget,
} from '../lib/panes';
import {
  DEFAULT_THEME_SETTINGS,
  normalizeHexColor,
  normalizeThemeSettings,
  type CustomThemeColorKey,
  type ThemeMode,
  type ThemeSettings,
} from '../lib/theme';
import {
  DEFAULT_APP_SETTINGS,
  createDefaultWorkspaceSettings,
  normalizeAppSettings,
  normalizeWorkspaceSettings,
  resolveEffectiveNetwork,
  type AppSettings,
  type AppearanceSettings,
  type NetworkSettings,
  type WorkspaceNetworkOverrides,
  type WorkspaceSettings,
  type WorkspaceThemeChoice,
} from '../lib/settings';
import {
  cloneRootNodes,
  cloneSubtree,
  collectRequestIds,
  collectTreeRequestIds,
  findNodeLocation,
  insertNode,
  moveNode as moveTreeNode,
  nextActiveTab,
  removeNode,
  updateNode,
} from '../lib/tree';

const sendTokens = new Map<string, number>();

function activeWorkspace(draft: { workspaces: Workspace[]; activeWorkspaceId: string }): Workspace | undefined {
  return draft.workspaces.find((ws) => ws.id === draft.activeWorkspaceId);
}

function openTab(ws: Workspace, requestId: string, paneId?: EditorPaneId): void {
  const target = resolveOpenTarget(ws, paneId);
  const pane = paneFor(ws, target);
  if (!pane.openTabs.includes(requestId)) pane.openTabs.push(requestId);
  pane.activeTabId = requestId;
  if (ws.splitPane) ws.focusedPane = target;
}

function countRequests(tree: TreeNode[], requests: Record<string, ApiRequest>): number {
  return collectTreeRequestIds(tree).filter((id) => Boolean(requests[id])).length;
}

function pushHistory(draft: { history: RequestHistoryEntry[] }, entry: RequestHistoryEntry): void {
  draft.history.unshift(entry);
  if (draft.history.length > 500) draft.history.length = 500;
}

function isRequestHistoryEntry(value: unknown): value is RequestHistoryEntry {
  if (!value || typeof value !== 'object') return false;
  const entry = value as Partial<RequestHistoryEntry>;
  return (
    typeof entry.id === 'string' &&
    typeof entry.workspaceId === 'string' &&
    typeof entry.requestId === 'string' &&
    typeof entry.requestName === 'string' &&
    typeof entry.method === 'string' &&
    typeof entry.url === 'string' &&
    (entry.status === null || typeof entry.status === 'number') &&
    typeof entry.statusText === 'string' &&
    (entry.durationMs === null || typeof entry.durationMs === 'number') &&
    (entry.size === null || typeof entry.size === 'number') &&
    typeof entry.mimeType === 'string' &&
    typeof entry.ok === 'boolean' &&
    (entry.error === null || typeof entry.error === 'string') &&
    typeof entry.createdAt === 'number'
  );
}

export interface AppState {
  workspaces: Workspace[];
  activeWorkspaceId: string;
  hydrated: boolean;
  responses: Record<string, ResponseRecord>;
  /** Persisted call history for every workspace, newest first. */
  history: RequestHistoryEntry[];
  toasts: Toast[];
  dialog: DialogState;
  sidePanel: SidePanelState;
  selectedNodeId: string | null;
  /** Automatically wrap long lines in code/data editors and large response text. */
  wordWrap: boolean;
  /** UI hints dismissed for the current session only. */
  sessionDismissedHints: string[];
  /** UI hints permanently dismissed across sessions. */
  dismissedHints: string[];
  /** Active theme (dark / light / sepia / custom). */
  theme: ThemeSettings;
  /** Global application preferences: typography, theme-related and network defaults. */
  appSettings: AppSettings;

  setHydrated: () => void;

  /* Workspaces */
  createWorkspace: (name: string, description?: string, color?: string) => string;
  updateWorkspace: (id: string, patch: { name?: string; description?: string; color?: string }) => void;
  deleteWorkspace: (id: string) => boolean;
  duplicateWorkspace: (id: string) => string | null;
  setActiveWorkspace: (id: string) => void;

  /* Tree */
  addRequest: (
    parentFolderId: string | null,
    options?: { name?: string; open?: boolean; pane?: EditorPaneId },
  ) => string;
  addFolder: (parentFolderId: string | null, name?: string) => string;
  toggleFolder: (folderId: string) => void;
  renameFolder: (folderId: string, name: string) => void;
  renameRequest: (requestId: string, name: string) => void;
  deleteNode: (nodeId: string) => void;
  duplicateNode: (nodeId: string) => string | null;
  moveNode: (dragId: string, targetFolderId: string | null) => void;

  /* Requests */
  updateRequest: (requestId: string, patch: Partial<Omit<ApiRequest, 'id' | 'createdAt'>>) => void;
  setRequestUrl: (requestId: string, rawInput: string) => void;
  setRequestParams: (requestId: string, params: KeyValueItem[]) => void;
  setRequestBody: (requestId: string, body: RequestBody) => void;
  setBodyType: (requestId: string, type: BodyType) => void;
  setRequestAuth: (requestId: string, auth: AuthConfig) => void;
  setRequestDescription: (requestId: string, description: string) => void;

  /* Tabs */
  openRequest: (requestId: string) => void;
  closeTab: (requestId: string, paneId?: EditorPaneId) => void;
  setActiveTab: (requestId: string, paneId?: EditorPaneId) => void;
  closeOtherTabs: (requestId: string, paneId?: EditorPaneId) => void;

  /* Split editor */
  splitEditor: (orientation: SplitOrientation) => void;
  mergeEditors: () => void;
  setFocusedPane: (paneId: EditorPaneId) => void;

  /* Environments */
  addEnvironment: (name?: string) => string;
  updateEnvironment: (envId: string, patch: { name?: string }) => void;
  deleteEnvironment: (envId: string) => void;
  duplicateEnvironment: (envId: string) => string | null;
  setActiveEnvironment: (envId: string | null) => void;
  setEnvVariables: (envId: string, variables: EnvVariable[]) => void;
  /** Replaces every `{{oldName}}` reference across the active workspace. Returns the replaced count. */
  replaceVariableReferences: (oldName: string, newName: string) => number;
  /** Runs a search & replace across the active workspace (requests and environment variables). */
  applySearchReplace: (options: ReplaceOptions) => ReplaceSummary;

  /* Import */
  applyImport: (parsed: ParsedImport) => string;

  /* Responses */
  sendRequest: (requestId: string) => Promise<void>;
  clearResponse: (requestId: string) => void;
  clearHistory: () => void;
  /** Appends batch-request history entries (newest first, capped at 500). */
  recordHistoryEntries: (entries: RequestHistoryEntry[]) => void;

  /* UI */
  openDialog: (dialog: NonNullable<DialogState>) => void;
  closeDialog: () => void;
  openSidePanel: (panel: NonNullable<SidePanelState>) => void;
  closeSidePanel: () => void;
  setSelectedNodeId: (id: string | null) => void;
  setWordWrap: (enabled: boolean) => void;
  toggleWordWrap: () => void;
  setThemeMode: (mode: ThemeMode) => void;
  setCustomThemeColor: (key: CustomThemeColorKey, value: string) => void;
  resetCustomTheme: () => void;
  /* Application settings */
  updateAppearanceSettings: (patch: Partial<AppearanceSettings>) => void;
  updateNetworkSettings: (patch: Partial<NetworkSettings>) => void;
  resetAppSettings: () => void;
  /* Workspace settings */
  updateWorkspaceSettings: (patch: {
    theme?: WorkspaceThemeChoice;
    uiFontId?: string | null;
    monoFontId?: string | null;
    network?: Partial<WorkspaceNetworkOverrides>;
    defaultHeaders?: ApiRequest['headers'];
  }) => void;
  resetWorkspaceSettings: () => void;
  dismissHint: (hintKey: string, permanent?: boolean) => void;
  toast: (message: string, kind?: Toast['kind']) => void;
  removeToast: (id: string) => void;
}

const initial = createInitialState();

export const useAppStore = create<AppState>()(
  persist(
    immer((set, get) => ({
      workspaces: initial.workspaces,
      activeWorkspaceId: initial.activeWorkspaceId,
      hydrated: false,
      responses: {},
      history: [],
      toasts: [],
      dialog: null,
      sidePanel: null,
      selectedNodeId: initial.workspaces[0]?.openTabs[0] ?? null,
      wordWrap: true,
      sessionDismissedHints: [],
      dismissedHints: [],
      theme: DEFAULT_THEME_SETTINGS,
      appSettings: DEFAULT_APP_SETTINGS,

      setHydrated: () =>
        set((draft) => {
          draft.hydrated = true;
        }),

      /* ------------------------- Workspaces ------------------------- */
      createWorkspace: (name, description = '', color) => {
        const workspace = makeWorkspace(name.trim() || '新工作区', description.trim(), normalizeWorkspaceColor(color));
        set((draft) => {
          draft.workspaces.push(workspace);
          draft.activeWorkspaceId = workspace.id;
          draft.selectedNodeId = null;
        });
        return workspace.id;
      },

      updateWorkspace: (id, patch) => {
        set((draft) => {
          const ws = draft.workspaces.find((item) => item.id === id);
          if (!ws) return;
          if (patch.name !== undefined) {
            const trimmed = patch.name.trim();
            if (trimmed) ws.name = trimmed;
          }
          if (patch.description !== undefined) ws.description = patch.description;
          if (patch.color !== undefined) ws.color = normalizeWorkspaceColor(patch.color);
          ws.updatedAt = now();
        });
      },

      deleteWorkspace: (id) => {
        if (get().workspaces.length <= 1) return false;
        set((draft) => {
          const index = draft.workspaces.findIndex((item) => item.id === id);
          if (index === -1) return;
          const [removed] = draft.workspaces.splice(index, 1);
          for (const reqId of Object.keys(removed.requests)) delete draft.responses[reqId];
          draft.history = draft.history.filter((entry) => entry.workspaceId !== id);
          if (draft.activeWorkspaceId === id) {
            draft.activeWorkspaceId = draft.workspaces[Math.min(index, draft.workspaces.length - 1)].id;
            draft.selectedNodeId = null;
          }
        });
        return true;
      },

      duplicateWorkspace: (id) => {
        const source = get().workspaces.find((item) => item.id === id);
        if (!source) return null;
        const { tree, requests } = cloneRootNodes(source.tree, source.requests);
        const environments: Environment[] = source.environments.map((env) => ({
          id: newId('env'),
          name: env.name,
          variables: env.variables.map((variable) => ({ ...variable, id: newId('var') })),
        }));
        const activeIndex = source.environments.findIndex((env) => env.id === source.activeEnvironmentId);
        const ts = now();
        const copy: Workspace = {
          id: newId('ws'),
          name: `${source.name} 副本`,
          description: source.description,
          color: normalizeWorkspaceColor(source.color),
          tree,
          requests,
          environments,
          activeEnvironmentId: activeIndex >= 0 ? environments[activeIndex]?.id ?? null : null,
          openTabs: [],
          activeTabId: null,
          splitPane: null,
          focusedPane: 'primary',
          settings: normalizeWorkspaceSettings(source.settings),
          createdAt: ts,
          updatedAt: ts,
        };
        set((draft) => {
          draft.workspaces.push(copy);
          draft.activeWorkspaceId = copy.id;
          draft.selectedNodeId = null;
        });
        return copy.id;
      },

      setActiveWorkspace: (id) => {
        if (!get().workspaces.some((item) => item.id === id)) return;
        set((draft) => {
          draft.activeWorkspaceId = id;
          draft.selectedNodeId = null;
        });
      },

      /* ---------------------------- Tree ---------------------------- */
      addRequest: (parentFolderId, options = {}) => {
        const request = createRequest({ name: options.name ?? '新建请求' });
        const node: TreeNode = { id: newId('node'), kind: 'request', requestId: request.id };
        set((draft) => {
          const ws = activeWorkspace(draft);
          if (!ws) return;
          ws.requests[request.id] = request;
          ws.tree = insertNode(ws.tree, parentFolderId, node);
          ws.updatedAt = now();
          if (options.open !== false) {
            openTab(ws, request.id, options.pane);
            draft.selectedNodeId = request.id;
          }
        });
        return request.id;
      },

      addFolder: (parentFolderId, name = '新建文件夹') => {
        const folder = createFolder(name);
        const node: TreeNode = folder;
        set((draft) => {
          const ws = activeWorkspace(draft);
          if (!ws) return;
          ws.tree = insertNode(ws.tree, parentFolderId, node);
          ws.updatedAt = now();
          draft.selectedNodeId = folder.id;
        });
        return folder.id;
      },

      toggleFolder: (folderId) => {
        set((draft) => {
          const ws = activeWorkspace(draft);
          if (!ws) return;
          ws.tree = updateNode(ws.tree, folderId, (node) =>
            node.kind === 'folder' ? { ...node, expanded: !(node.expanded ?? true) } : node,
          );
        });
      },

      renameFolder: (folderId, name) => {
        const trimmed = name.trim();
        if (!trimmed) return;
        set((draft) => {
          const ws = activeWorkspace(draft);
          if (!ws) return;
          ws.tree = updateNode(ws.tree, folderId, (node) =>
            node.kind === 'folder' ? { ...node, name: trimmed } : node,
          );
          ws.updatedAt = now();
        });
      },

      renameRequest: (requestId, name) => {
        set((draft) => {
          const ws = activeWorkspace(draft);
          const req = ws?.requests[requestId];
          if (!req) return;
          // Empty names are allowed transiently while typing; the editor falls back to a default on blur.
          req.name = name;
          req.updatedAt = now();
        });
      },

      deleteNode: (nodeId) => {
        set((draft) => {
          const ws = activeWorkspace(draft);
          if (!ws) return;
          const loc = findNodeLocation(ws.tree, nodeId);
          if (!loc) return;
          const closing = new Set(collectRequestIds(loc.node));
          const selectedWasRemoved = draft.selectedNodeId === nodeId || (draft.selectedNodeId !== null && closing.has(draft.selectedNodeId));

          ws.tree = removeNode(ws.tree, nodeId).tree;
          for (const reqId of closing) {
            delete ws.requests[reqId];
            delete draft.responses[reqId];
            sendTokens.set(reqId, (sendTokens.get(reqId) ?? 0) + 1);
          }

          removeTabsFromPane(ws, closing);
          if (ws.splitPane) removeTabsFromPane(ws.splitPane, closing);
          ws.updatedAt = now();
          if (selectedWasRemoved) {
            draft.selectedNodeId =
              ws.splitPane && ws.focusedPane === 'split' ? ws.splitPane.activeTabId : ws.activeTabId;
          }
        });
      },

      duplicateNode: (nodeId) => {
        let createdNodeId: string | null = null;
        set((draft) => {
          const ws = activeWorkspace(draft);
          if (!ws) return;
          const loc = findNodeLocation(ws.tree, nodeId);
          if (!loc) return;
          const cloned = cloneSubtree(loc.node, ws.requests, ' 副本');
          if (!cloned) return;
          ws.tree = insertNode(ws.tree, loc.parentId, cloned.node, loc.index + 1);
          Object.assign(ws.requests, cloned.requests);
          createdNodeId = cloned.node.id;
          ws.updatedAt = now();
          if (cloned.node.kind === 'request') {
            openTab(ws, cloned.node.requestId);
            draft.selectedNodeId = cloned.node.requestId;
          } else {
            draft.selectedNodeId = cloned.node.id;
          }
        });
        return createdNodeId;
      },

      moveNode: (dragId, targetFolderId) => {
        set((draft) => {
          const ws = activeWorkspace(draft);
          if (!ws) return;
          const before = ws.tree;
          ws.tree = moveTreeNode(ws.tree, dragId, targetFolderId);
          if (ws.tree !== before) ws.updatedAt = now();
        });
      },

      /* --------------------------- Requests ------------------------- */
      updateRequest: (requestId, patch) => {
        set((draft) => {
          const ws = activeWorkspace(draft);
          const req = ws?.requests[requestId];
          if (!req) return;
          Object.assign(req, patch, { id: req.id, createdAt: req.createdAt, updatedAt: now() });
          if (ws) ws.updatedAt = now();
        });
      },

      setRequestUrl: (requestId, rawInput) => {
        set((draft) => {
          const ws = activeWorkspace(draft);
          const req = ws?.requests[requestId];
          if (!req) return;
          const { base, params } = syncParamsFromUrlInput(rawInput, req.params);
          req.url = base;
          req.params = params;
          req.updatedAt = now();
        });
      },

      setRequestParams: (requestId, params) => {
        set((draft) => {
          const req = activeWorkspace(draft)?.requests[requestId];
          if (!req) return;
          req.params = params;
          req.updatedAt = now();
        });
      },

      setRequestBody: (requestId, body) => {
        set((draft) => {
          const req = activeWorkspace(draft)?.requests[requestId];
          if (!req) return;
          req.body = body;
          req.updatedAt = now();
        });
      },

      setBodyType: (requestId, type) => {
        set((draft) => {
          const req = activeWorkspace(draft)?.requests[requestId];
          if (!req) return;
          req.body.type = type;
          const target = contentTypeForBodyType(type);
          const index = req.headers.findIndex((header) => header.key.trim().toLowerCase() === 'content-type');
          if (target) {
            if (index === -1) {
              req.headers.push(makeKeyValue({ key: 'Content-Type', value: target, enabled: true }));
            } else {
              const current = req.headers[index];
              const normalized = current.value.trim().toLowerCase();
              if (!current.enabled || normalized === '' || KNOWN_CONTENT_TYPES.has(normalized)) {
                req.headers[index] = { ...current, value: target, enabled: true };
              }
            }
          } else if (type === 'form-urlencoded' || type === 'form-data') {
            if (index !== -1) {
              const current = req.headers[index];
              const normalized = current.value.trim().toLowerCase();
              if (normalized === '' || KNOWN_CONTENT_TYPES.has(normalized) || normalized.startsWith('multipart/form-data')) {
                req.headers.splice(index, 1);
              }
            }
          }
          req.updatedAt = now();
        });
      },

      setRequestAuth: (requestId, auth) => {
        set((draft) => {
          const req = activeWorkspace(draft)?.requests[requestId];
          if (!req) return;
          req.auth = auth;
          req.updatedAt = now();
        });
      },

      setRequestDescription: (requestId, description) => {
        set((draft) => {
          const req = activeWorkspace(draft)?.requests[requestId];
          if (!req) return;
          req.description = description;
          req.updatedAt = now();
        });
      },

      /* ----------------------------- Tabs --------------------------- */
      openRequest: (requestId) => {
        set((draft) => {
          const ws = activeWorkspace(draft);
          if (!ws || !ws.requests[requestId]) return;
          openTab(ws, requestId);
          draft.selectedNodeId = requestId;
        });
      },

      closeTab: (requestId, paneId) => {
        set((draft) => {
          const ws = activeWorkspace(draft);
          if (!ws) return;
          let target: EditorPaneId;
          if (paneId === 'split' && ws.splitPane) {
            target = 'split';
          } else if (paneId === 'primary') {
            target = 'primary';
          } else if (ws.splitPane && ws.focusedPane === 'split' && ws.splitPane.openTabs.includes(requestId)) {
            target = 'split';
          } else if (ws.openTabs.includes(requestId)) {
            target = 'primary';
          } else if (ws.splitPane?.openTabs.includes(requestId)) {
            target = 'split';
          } else {
            return;
          }
          const pane = paneFor(ws, target);
          if (!closeTabInPane(pane, requestId)) return;
          if (draft.selectedNodeId === requestId) {
            const focused = ws.splitPane && ws.focusedPane === 'split' ? ws.splitPane : ws;
            draft.selectedNodeId = focused.activeTabId;
          }
        });
      },

      setActiveTab: (requestId, paneId) => {
        set((draft) => {
          const ws = activeWorkspace(draft);
          if (!ws) return;
          let target: EditorPaneId | null = null;
          if (paneId === 'split' && ws.splitPane?.openTabs.includes(requestId)) {
            target = 'split';
          } else if (paneId === 'primary' && ws.openTabs.includes(requestId)) {
            target = 'primary';
          } else if (!paneId) {
            if (ws.splitPane && ws.focusedPane === 'split' && ws.splitPane.openTabs.includes(requestId)) {
              target = 'split';
            } else if (ws.openTabs.includes(requestId)) {
              target = 'primary';
            } else if (ws.splitPane?.openTabs.includes(requestId)) {
              target = 'split';
            }
          }
          if (!target) return;
          paneFor(ws, target).activeTabId = requestId;
          if (ws.splitPane) ws.focusedPane = target;
          draft.selectedNodeId = requestId;
        });
      },

      closeOtherTabs: (requestId, paneId) => {
        set((draft) => {
          const ws = activeWorkspace(draft);
          if (!ws) return;
          const target: EditorPaneId =
            paneId === 'split' && ws.splitPane
              ? 'split'
              : paneId === 'primary'
                ? 'primary'
                : ws.openTabs.includes(requestId)
                  ? 'primary'
                  : 'split';
          const pane = paneFor(ws, target);
          if (target === 'split' && !ws.splitPane) return;
          if (!pane.openTabs.includes(requestId)) return;
          pane.openTabs = [requestId];
          pane.activeTabId = requestId;
          if (ws.splitPane) ws.focusedPane = target;
          draft.selectedNodeId = requestId;
        });
      },

      /* -------------------------- Split editor ---------------------- */
      splitEditor: (orientation) => {
        set((draft) => {
          const ws = activeWorkspace(draft);
          if (!ws) return;
          const hadSplit = Boolean(ws.splitPane);
          applySplit(ws, orientation);
          if (!hadSplit) ws.focusedPane = 'split';
          ws.updatedAt = now();
        });
      },

      mergeEditors: () => {
        set((draft) => {
          const ws = activeWorkspace(draft);
          if (!ws || !applyMerge(ws)) return;
          draft.selectedNodeId = ws.activeTabId;
          ws.updatedAt = now();
        });
      },

      setFocusedPane: (paneId) => {
        set((draft) => {
          const ws = activeWorkspace(draft);
          if (!ws) return;
          if (paneId === 'split' && !ws.splitPane) return;
          if (ws.focusedPane === paneId) return;
          ws.focusedPane = paneId;
        });
      },

      /* -------------------------- Environments ---------------------- */
      addEnvironment: (name = '新环境') => {
        const environment = createEnvironment(name);
        set((draft) => {
          const ws = activeWorkspace(draft);
          if (!ws) return;
          ws.environments.push(environment);
          ws.updatedAt = now();
        });
        return environment.id;
      },

      updateEnvironment: (envId, patch) => {
        set((draft) => {
          const ws = activeWorkspace(draft);
          const env = ws?.environments.find((item) => item.id === envId);
          if (!env) return;
          // Allow transient empty names while typing; the UI restores a fallback on blur.
          if (patch.name !== undefined) env.name = patch.name;
          if (ws) ws.updatedAt = now();
        });
      },

      deleteEnvironment: (envId) => {
        set((draft) => {
          const ws = activeWorkspace(draft);
          if (!ws) return;
          ws.environments = ws.environments.filter((env) => env.id !== envId);
          if (ws.activeEnvironmentId === envId) ws.activeEnvironmentId = ws.environments[0]?.id ?? null;
          ws.updatedAt = now();
        });
      },

      duplicateEnvironment: (envId) => {
        const ws = get().workspaces.find((item) => item.id === get().activeWorkspaceId);
        const source = ws?.environments.find((env) => env.id === envId);
        if (!source) return null;
        const copy = createEnvironment(`${source.name} 副本`, source.variables.map((v) => ({ ...v, id: undefined })));
        set((draft) => {
          const current = activeWorkspace(draft);
          if (!current) return;
          const index = current.environments.findIndex((env) => env.id === envId);
          current.environments.splice(index + 1, 0, copy);
          current.updatedAt = now();
        });
        return copy.id;
      },

      setActiveEnvironment: (envId) => {
        set((draft) => {
          const ws = activeWorkspace(draft);
          if (!ws) return;
          if (envId === null || ws.environments.some((env) => env.id === envId)) {
            ws.activeEnvironmentId = envId;
            ws.updatedAt = now();
          }
        });
      },

      setEnvVariables: (envId, variables) => {
        set((draft) => {
          const ws = activeWorkspace(draft);
          const env = ws?.environments.find((item) => item.id === envId);
          if (!env) return;
          env.variables = variables;
          if (ws) ws.updatedAt = now();
        });
      },

      replaceVariableReferences: (oldName, newName) => {
        let count = 0;
        set((draft) => {
          const ws = activeWorkspace(draft);
          if (!ws) return;
          count = replaceVariableReferencesInWorkspace(ws, oldName, newName, now());
        });
        return count;
      },

      applySearchReplace: (options) => {
        let summary: ReplaceSummary = { occurrences: 0, requests: 0, environments: 0 };
        set((draft) => {
          const ws = activeWorkspace(draft);
          if (!ws) return;
          summary = replaceInWorkspace(ws, options, now());
        });
        return summary;
      },

      /* ---------------------------- Import -------------------------- */
      applyImport: (parsed) => {
        let message = '';
        set((draft) => {
          const ws = activeWorkspace(draft);
          if (!ws) return;
          const ts = now();
          if (parsed.kind === 'workspace') {
            const data: ImportedWorkspace = parsed.workspace;
            let name = data.name.trim() || '导入的工作区';
            if (draft.workspaces.some((item) => item.name === name)) name = `${name} 副本`;
            const firstRequest = collectTreeRequestIds(data.tree).find((id) => data.requests[id]);
            const imported: Workspace = {
              id: newId('ws'),
              name,
              description: data.description,
              color: normalizeWorkspaceColor(data.color),
              tree: data.tree,
              requests: data.requests,
              environments: data.environments,
              activeEnvironmentId: data.activeEnvironmentId,
              openTabs: firstRequest ? [firstRequest] : [],
              activeTabId: firstRequest ?? null,
              splitPane: null,
              focusedPane: 'primary',
              settings: normalizeWorkspaceSettings(data.settings),
              createdAt: ts,
              updatedAt: ts,
            };
            draft.workspaces.push(imported);
            draft.activeWorkspaceId = imported.id;
            draft.selectedNodeId = firstRequest ?? null;
            message = `已导入工作区「${name}」（${countRequests(data.tree, data.requests)} 个请求）`;
          } else if (parsed.kind === 'collection') {
            const data: ImportedCollection = parsed.collection;
            ws.tree = [...ws.tree, ...data.tree];
            Object.assign(ws.requests, data.requests);
            ws.updatedAt = ts;
            const firstRequest = collectTreeRequestIds(data.tree).find((id) => data.requests[id]);
            if (firstRequest) {
              openTab(ws, firstRequest);
              draft.selectedNodeId = firstRequest;
            }
            message = `已将集合「${data.name}」导入当前工作区（${countRequests(data.tree, data.requests)} 个请求）`;
          } else if (parsed.kind === 'request') {
            const request = parsed.request;
            ws.requests[request.id] = request;
            ws.tree = [...ws.tree, { id: newId('node'), kind: 'request', requestId: request.id }];
            ws.updatedAt = ts;
            openTab(ws, request.id);
            draft.selectedNodeId = request.id;
            message = `已导入请求「${request.name}」`;
          } else {
            ws.environments.push(parsed.environment);
            if (!ws.activeEnvironmentId) ws.activeEnvironmentId = parsed.environment.id;
            ws.updatedAt = ts;
            message = `已导入环境「${parsed.environment.name}」`;
          }
        });
        return message;
      },

      /* --------------------------- Responses ------------------------ */
      sendRequest: async (requestId) => {
        const state = get();
        const ws = state.workspaces.find((item) => item.id === state.activeWorkspaceId) ??
          state.workspaces.find((item) => item.requests[requestId]);
        const request = ws?.requests[requestId];
        if (!ws || !request) return;

        const token = (sendTokens.get(requestId) ?? 0) + 1;
        sendTokens.set(requestId, token);

        const prepared = prepareRequest(request, ws, {
          resolveVariables: true,
          network: resolveEffectiveNetwork(state.appSettings, ws.settings),
        });
        if (prepared.unresolved.length > 0) {
          state.toast(`未定义变量：${prepared.unresolved.map((name) => `{{${name}}}`).join('、')}（将按原样发送）`, 'warning');
        }
        const attemptedAt = Date.now();
        const historyBase = {
          workspaceId: ws.id,
          requestId,
          requestName: request.name,
          method: request.method,
          url: prepared.request.url,
          createdAt: attemptedAt,
        };
        if (prepared.sendError) {
          set((draft) => {
            draft.responses[requestId] = { loading: false, startedAt: null, data: null, error: prepared.sendError ?? null };
            pushHistory(draft, {
              ...historyBase,
              id: newId('hist'),
              status: null,
              statusText: '',
              durationMs: null,
              size: null,
              mimeType: '',
              ok: false,
              error: prepared.sendError ?? '请求准备失败',
            });
          });
          return;
        }

        const startedAt = Date.now();
        set((draft) => {
          draft.responses[requestId] = { loading: true, startedAt, data: null, error: null };
        });

        try {
          const result = await sendWireRequest(prepared.request);
          if (sendTokens.get(requestId) !== token) return;
          const stillExists = get().workspaces.some((item) => Boolean(item.requests[requestId]));
          if (!stillExists) return;
          const historyEntry: RequestHistoryEntry = result.ok
            ? {
                ...historyBase,
                id: newId('hist'),
                status: result.status,
                statusText: result.statusText,
                durationMs: result.durationMs,
                size: result.size,
                mimeType: result.mimeType,
                ok: true,
                error: null,
              }
            : {
                ...historyBase,
                id: newId('hist'),
                status: null,
                statusText: '',
                durationMs: null,
                size: null,
                mimeType: '',
                ok: false,
                error: result.error,
              };
          set((draft) => {
            draft.responses[requestId] = result.ok
              ? { loading: false, startedAt, data: result, error: null }
              : { loading: false, startedAt, data: null, error: result.error };
            pushHistory(draft, historyEntry);
          });
        } catch (error) {
          if (sendTokens.get(requestId) !== token) return;
          const message = error instanceof Error ? error.message : String(error);
          set((draft) => {
            if (draft.responses[requestId]) {
              draft.responses[requestId] = { loading: false, startedAt, data: null, error: message };
            }
            pushHistory(draft, {
              ...historyBase,
              id: newId('hist'),
              status: null,
              statusText: '',
              durationMs: null,
              size: null,
              mimeType: '',
              ok: false,
              error: message,
            });
          });
        }
      },

      clearResponse: (requestId) => {
        sendTokens.set(requestId, (sendTokens.get(requestId) ?? 0) + 1);
        set((draft) => {
          delete draft.responses[requestId];
        });
      },

      clearHistory: () => {
        set((draft) => {
          draft.history = draft.history.filter((entry) => entry.workspaceId !== draft.activeWorkspaceId);
        });
      },

      recordHistoryEntries: (entries) => {
        if (entries.length === 0) return;
        set((draft) => {
          const ordered = [...entries].sort((a, b) => a.createdAt - b.createdAt);
          for (const entry of ordered) pushHistory(draft, entry);
        });
      },

      /* ------------------------------ UI ---------------------------- */
      openDialog: (dialog) => {
        set((draft) => {
          draft.dialog = dialog;
        });
      },

      closeDialog: () => {
        set((draft) => {
          draft.dialog = null;
        });
      },

      openSidePanel: (panel) => {
        set((draft) => {
          draft.sidePanel = panel;
        });
      },

      closeSidePanel: () => {
        set((draft) => {
          draft.sidePanel = null;
        });
      },

      setSelectedNodeId: (id) => {
        set((draft) => {
          draft.selectedNodeId = id;
        });
      },

      setWordWrap: (enabled) => {
        set((draft) => {
          draft.wordWrap = enabled;
        });
      },

      toggleWordWrap: () => {
        set((draft) => {
          draft.wordWrap = !draft.wordWrap;
        });
      },

      setThemeMode: (mode) => {
        set((draft) => {
          draft.theme.mode = mode;
          // Choosing a theme applies to the app and returns the current workspace to inheriting it.
          const ws = activeWorkspace(draft);
          if (ws) ws.settings.theme = 'inherit';
        });
      },

      setCustomThemeColor: (key, value) => {
        set((draft) => {
          const fallback = DEFAULT_THEME_SETTINGS.custom[key];
          draft.theme.custom[key] = normalizeHexColor(value, fallback);
          draft.theme.mode = 'custom';
          const ws = activeWorkspace(draft);
          if (ws) ws.settings.theme = 'inherit';
        });
      },

      resetCustomTheme: () => {
        set((draft) => {
          draft.theme.custom = { ...DEFAULT_THEME_SETTINGS.custom };
          draft.theme.mode = 'custom';
        });
      },

      updateAppearanceSettings: (patch) => {
        set((draft) => {
          draft.appSettings = normalizeAppSettings({
            appearance: { ...draft.appSettings.appearance, ...patch },
            network: draft.appSettings.network,
          });
        });
      },

      updateNetworkSettings: (patch) => {
        set((draft) => {
          draft.appSettings = normalizeAppSettings({
            appearance: draft.appSettings.appearance,
            network: { ...draft.appSettings.network, ...patch },
          });
        });
      },

      resetAppSettings: () => {
        set((draft) => {
          draft.appSettings = normalizeAppSettings(undefined);
          draft.theme = normalizeThemeSettings(undefined);
        });
      },

      updateWorkspaceSettings: (patch) => {
        set((draft) => {
          const ws = activeWorkspace(draft);
          if (!ws) return;
          const current = normalizeWorkspaceSettings(ws.settings);
          const next: WorkspaceSettings = normalizeWorkspaceSettings({
            ...current,
            ...patch,
            network: { ...current.network, ...(patch.network ?? {}) },
          });
          ws.settings = next;
          ws.updatedAt = now();
        });
      },

      resetWorkspaceSettings: () => {
        set((draft) => {
          const ws = activeWorkspace(draft);
          if (!ws) return;
          ws.settings = createDefaultWorkspaceSettings();
          ws.updatedAt = now();
        });
      },

      dismissHint: (hintKey, permanent = false) => {
        set((draft) => {
          const dismissed = permanent ? draft.dismissedHints : draft.sessionDismissedHints;
          if (!dismissed.includes(hintKey)) dismissed.push(hintKey);
        });
      },

      toast: (message, kind = 'info') => {
        const id = newId('toast');
        set((draft) => {
          draft.toasts.push({ id, kind, message });
          if (draft.toasts.length > 4) draft.toasts.splice(0, draft.toasts.length - 4);
        });
        globalThis.setTimeout(() => {
          get().removeToast(id);
        }, 4200);
      },

      removeToast: (id) => {
        set((draft) => {
          draft.toasts = draft.toasts.filter((toast) => toast.id !== id);
        });
      },
    })),
    {
      name: 'egret-api-studio-v1',
      version: 1,
      storage: createJSONStorage(() => appStorage),
      partialize: (state) => ({
        workspaces: state.workspaces,
        activeWorkspaceId: state.activeWorkspaceId,
        wordWrap: state.wordWrap,
        dismissedHints: state.dismissedHints,
        history: state.history,
        theme: state.theme,
        appSettings: state.appSettings,
      }),
      merge: (persistedState, currentState) => {
        const persisted = persistedState as
          | Partial<
              Pick<
                AppState,
                'workspaces' | 'activeWorkspaceId' | 'wordWrap' | 'dismissedHints' | 'history' | 'theme' | 'appSettings'
              >
            >
          | undefined;
        const wordWrap = typeof persisted?.wordWrap === 'boolean' ? persisted.wordWrap : currentState.wordWrap;
        const dismissedHints = Array.isArray(persisted?.dismissedHints)
          ? persisted.dismissedHints.filter((key): key is string => typeof key === 'string')
          : currentState.dismissedHints;
        const history = Array.isArray(persisted?.history)
          ? persisted.history.filter(isRequestHistoryEntry)
          : currentState.history;
        const theme = normalizeThemeSettings(persisted?.theme);
        const appSettings = normalizeAppSettings(persisted?.appSettings);
        if (!Array.isArray(persisted?.workspaces) || persisted.workspaces.length === 0) {
          return { ...currentState, wordWrap, dismissedHints, history, theme, appSettings };
        }
        // Backfill theme colors / split panes / settings for data persisted by older versions and malformed imports.
        const workspaces = persisted.workspaces.map((ws) => {
          const next: Workspace = {
            ...ws,
            color: normalizeWorkspaceColor(ws.color),
            splitPane: ws.splitPane ?? null,
            focusedPane: ws.focusedPane === 'split' ? 'split' : 'primary',
            settings: normalizeWorkspaceSettings(ws.settings),
          };
          normalizePaneState(next);
          return next;
        });
        const activeWorkspaceId =
          typeof persisted.activeWorkspaceId === 'string' && workspaces.some((ws) => ws.id === persisted.activeWorkspaceId)
            ? persisted.activeWorkspaceId
            : workspaces[0].id;
        return { ...currentState, workspaces, activeWorkspaceId, wordWrap, dismissedHints, history, theme, appSettings };
      },
      onRehydrateStorage: () => (state, error) => {
        if (error) {
          console.error('[Egret] Failed to restore workspace data', error);
          // Even if stored data is corrupt, release the boot screen with the initial workspace.
          useAppStore.setState({ hydrated: true });
          return;
        }
        state?.setHydrated();
      },
    },
  ),
);

