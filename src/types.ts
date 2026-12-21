import type { WorkspaceSettings } from './lib/settings';

export const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS'] as const;
export type HttpMethod = (typeof HTTP_METHODS)[number];

export const BODY_TYPES = [
  'none',
  'json',
  'xml',
  'html',
  'text',
  'form-urlencoded',
  'form-data',
  'binary',
] as const;
export type BodyType = (typeof BODY_TYPES)[number];

export const AUTH_TYPES = ['none', 'bearer', 'basic', 'apikey'] as const;
export type AuthType = (typeof AUTH_TYPES)[number];

export interface KeyValueItem {
  id: string;
  key: string;
  value: string;
  enabled: boolean;
  description?: string;
  /** Only used by form-data rows. */
  kind?: 'text' | 'file';
  fileName?: string;
  mimeType?: string;
  /** Raw base64 without a data-url prefix. */
  fileBase64?: string;
  fileSize?: number;
}

export interface BinaryBody {
  fileName: string;
  mimeType: string;
  base64: string;
  size: number;
}

export interface RequestBody {
  type: BodyType;
  /** Raw text shared by the raw body types (json / xml / html / text). */
  raw: string;
  /** Rows for form-urlencoded and form-data bodies. */
  form: KeyValueItem[];
  binary: BinaryBody | null;
}

export interface AuthConfig {
  type: AuthType;
  bearerToken: string;
  basicUsername: string;
  basicPassword: string;
  apiKeyKey: string;
  apiKeyValue: string;
  apiKeyIn: 'header' | 'query';
}

export interface ApiRequest {
  id: string;
  name: string;
  method: HttpMethod;
  /** Base URL without the query string. Query parameters live in `params`. */
  url: string;
  params: KeyValueItem[];
  headers: KeyValueItem[];
  body: RequestBody;
  auth: AuthConfig;
  /** Markdown description, also used by the auto-generated API docs. */
  description: string;
  createdAt: number;
  updatedAt: number;
}

export interface FolderNode {
  id: string;
  kind: 'folder';
  name: string;
  expanded?: boolean;
  description?: string;
  children: TreeNode[];
}

export interface RequestNode {
  id: string;
  kind: 'request';
  requestId: string;
}

export type TreeNode = FolderNode | RequestNode;

export interface EnvVariable {
  id: string;
  key: string;
  value: string;
  enabled: boolean;
  secret?: boolean;
}

export interface Environment {
  id: string;
  name: string;
  variables: EnvVariable[];
}

export type EditorPaneId = 'primary' | 'split';

/** `horizontal` places panes left/right; `vertical` stacks them top/bottom. */
export type SplitOrientation = 'horizontal' | 'vertical';

export interface SplitPaneState {
  orientation: SplitOrientation;
  openTabs: string[];
  activeTabId: string | null;
}

export interface Workspace {
  id: string;
  name: string;
  description: string;
  /** Theme color (hex `#rrggbb`) used as the status bar workspace tag background. */
  color: string;
  tree: TreeNode[];
  requests: Record<string, ApiRequest>;
  environments: Environment[];
  activeEnvironmentId: string | null;
  openTabs: string[];
  activeTabId: string | null;
  /** Optional secondary editor pane (split view) with its own tab bar. */
  splitPane: SplitPaneState | null;
  /** Pane receiving tabs opened from the explorer / keyboard shortcuts. */
  focusedPane: EditorPaneId;
  /** Per-workspace appearance and network overrides. */
  settings: WorkspaceSettings;
  createdAt: number;
  updatedAt: number;
}

/* ------------------------------------------------------------------ */
/* Transport / background messages                                     */
/* ------------------------------------------------------------------ */

export interface WireFormTextEntry {
  kind: 'text';
  key: string;
  value: string;
}

export interface WireFormFileEntry {
  kind: 'file';
  key: string;
  fileName: string;
  mimeType: string;
  base64?: string;
}

export type WireFormEntry = WireFormTextEntry | WireFormFileEntry;

export type WireBody =
  | { kind: 'none' }
  | { kind: 'text'; text: string }
  | { kind: 'formdata'; entries: WireFormEntry[] }
  | { kind: 'binary'; fileName: string; mimeType: string; base64: string };

export interface WireRequest {
  method: HttpMethod;
  url: string;
  headers: [string, string][];
  body: WireBody;
  timeoutMs?: number;
  /** Defaults to `true` (fetch `redirect: 'follow'`). */
  followRedirects?: boolean;
  /** Maximum response body bytes captured before truncating. */
  maxResponseBytes?: number;
}

export type ResponseBodyKind = 'empty' | 'text' | 'json' | 'image' | 'binary';

export interface WireSuccess {
  ok: true;
  status: number;
  statusText: string;
  headers: [string, string][];
  durationMs: number;
  /** Captured byte count (equals the real size unless `truncated`). */
  size: number;
  truncated: boolean;
  bodyKind: ResponseBodyKind;
  mimeType: string;
  text?: string;
  base64?: string;
  finalUrl: string;
}

export interface WireFailure {
  ok: false;
  error: string;
  errorKind: 'timeout' | 'network' | 'invalid-url' | 'unknown';
}

export type WireResult = WireSuccess | WireFailure;

export interface ResponseRecord {
  loading: boolean;
  startedAt: number | null;
  data: WireSuccess | null;
  error: string | null;
}

export interface RequestHistoryEntry {
  id: string;
  workspaceId: string;
  requestId: string;
  requestName: string;
  method: HttpMethod;
  url: string;
  status: number | null;
  statusText: string;
  durationMs: number | null;
  size: number | null;
  mimeType: string;
  ok: boolean;
  error: string | null;
  createdAt: number;
}

export interface DocsScope {
  type: 'workspace' | 'folder' | 'request';
  id?: string;
}

export type DialogState =
  | { type: 'environments'; envId?: string }
  | { type: 'docs'; scope: DocsScope }
  | null;

export type SidePanelState = 'about' | 'settings' | null;

export interface Toast {
  id: string;
  kind: 'info' | 'success' | 'warning' | 'error';
  message: string;
}
