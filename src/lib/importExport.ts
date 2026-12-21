import {
  AUTH_TYPES,
  BODY_TYPES,
  HTTP_METHODS,
  type ApiRequest,
  type AuthConfig,
  type BinaryBody,
  type BodyType,
  type Environment,
  type FolderNode,
  type HttpMethod,
  type KeyValueItem,
  type RequestBody,
  type TreeNode,
  type Workspace,
} from '../types';
import { createFolder, createRequest, emptyAuth, emptyBody, makeKeyValue } from './defaults';

import { newId, now } from './id';
import { splitUrl, syncParamsFromUrlInput } from './request';
import {
  normalizeWorkspaceSettings,
  type WorkspaceSettings,
} from './settings';
import { cloneRootNodes, collectTreeRequestIds } from './tree';
import { normalizeWorkspaceColor } from './workspaceColors';

export const FORMAT_WORKSPACE = 'egret-workspace';
export const FORMAT_COLLECTION = 'egret-collection';
export const FORMAT_REQUEST = 'egret-request';
export const EXPORT_VERSION = 1;

export interface WorkspaceExportData {
  format: typeof FORMAT_WORKSPACE;
  version: number;
  exportedAt: string;
  workspace: {
    name: string;
    description: string;
    color: string;
    tree: TreeNode[];
    requests: Record<string, ApiRequest>;
    environments: Environment[];
    activeEnvironmentId: string | null;
    settings: WorkspaceSettings;
  };
}

export interface CollectionExportData {
  format: typeof FORMAT_COLLECTION;
  version: number;
  exportedAt: string;
  name: string;
  tree: TreeNode[];
  requests: Record<string, ApiRequest>;
}

export interface RequestExportData {
  format: typeof FORMAT_REQUEST;
  version: number;
  exportedAt: string;
  request: ApiRequest;
}

function reachableRequests(nodes: TreeNode[], requests: Record<string, ApiRequest>): Record<string, ApiRequest> {
  const out: Record<string, ApiRequest> = {};
  for (const id of collectTreeRequestIds(nodes)) {
    if (requests[id]) out[id] = requests[id];
  }
  return out;
}

export function buildWorkspaceExport(workspace: Workspace): WorkspaceExportData {
  return {
    format: FORMAT_WORKSPACE,
    version: EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    workspace: {
      name: workspace.name,
      description: workspace.description,
      color: normalizeWorkspaceColor(workspace.color),
      tree: workspace.tree,
      requests: reachableRequests(workspace.tree, workspace.requests),
      environments: workspace.environments,
      activeEnvironmentId: workspace.activeEnvironmentId,
      settings: normalizeWorkspaceSettings(workspace.settings),
    },
  };
}

export function buildCollectionExport(name: string, nodes: TreeNode[], requests: Record<string, ApiRequest>): CollectionExportData {
  return {
    format: FORMAT_COLLECTION,
    version: EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    name,
    tree: nodes,
    requests: reachableRequests(nodes, requests),
  };
}

export function buildRequestExport(request: ApiRequest): RequestExportData {
  return {
    format: FORMAT_REQUEST,
    version: EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    request,
  };
}

/* ------------------------------------------------------------------ */
/* Import payload types + parsers                                      */
/* ------------------------------------------------------------------ */

export interface ImportedWorkspace {
  name: string;
  description: string;
  color: string;
  tree: TreeNode[];
  requests: Record<string, ApiRequest>;
  environments: Environment[];
  activeEnvironmentId: string | null;
  settings: WorkspaceSettings;
}

export interface ImportedCollection {
  name: string;
  tree: TreeNode[];
  requests: Record<string, ApiRequest>;
}

export type ParsedImport =
  | { kind: 'workspace'; workspace: ImportedWorkspace }
  | { kind: 'collection'; collection: ImportedCollection }
  | { kind: 'request'; request: ApiRequest }
  | { kind: 'environment'; environment: Environment };

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asString(value: unknown, fallback = ''): string {
  return typeof value === 'string' ? value : fallback;
}

function asNumber(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function readEnabled(value: unknown, fallback = true): boolean {
  return typeof value === 'boolean' ? value : fallback;
}

function sanitizeMethod(value: unknown): HttpMethod {
  const method = asString(value, 'GET').toUpperCase();
  return (HTTP_METHODS as readonly string[]).includes(method) ? (method as HttpMethod) : 'GET';
}

function sanitizeKeyValues(raw: unknown): KeyValueItem[] {
  if (!Array.isArray(raw)) return [];
  const out: KeyValueItem[] = [];
  for (const entry of raw) {
    if (!isRecord(entry)) continue;
    const kind = entry.kind === 'file' ? 'file' : entry.kind === 'text' ? 'text' : undefined;
    out.push(
      makeKeyValue({
        key: asString(entry.key),
        value: asString(entry.value),
        enabled: readEnabled(entry.enabled),
        description: typeof entry.description === 'string' ? entry.description : undefined,
        kind,
        fileName: typeof entry.fileName === 'string' ? entry.fileName : undefined,
        mimeType: typeof entry.mimeType === 'string' ? entry.mimeType : undefined,
        fileBase64: typeof entry.fileBase64 === 'string' ? entry.fileBase64 : undefined,
        fileSize: typeof entry.fileSize === 'number' ? entry.fileSize : undefined,
      }),
    );
  }
  return out;
}

function sanitizeBody(raw: unknown): RequestBody {
  const base = emptyBody();
  if (!isRecord(raw)) return base;
  const type = typeof raw.type === 'string' && (BODY_TYPES as readonly string[]).includes(raw.type) ? (raw.type as BodyType) : 'none';
  let binary: BinaryBody | null = null;
  if (isRecord(raw.binary) && typeof raw.binary.base64 === 'string') {
    binary = {
      fileName: asString(raw.binary.fileName, 'file'),
      mimeType: asString(raw.binary.mimeType, 'application/octet-stream'),
      base64: raw.binary.base64,
      size: asNumber(raw.binary.size, 0),
    };
  }
  return {
    type,
    raw: asString(raw.raw),
    form: sanitizeKeyValues(raw.form),
    binary,
  };
}

function sanitizeAuth(raw: unknown): AuthConfig {
  const base = emptyAuth();
  if (!isRecord(raw)) return base;
  const type = typeof raw.type === 'string' && (AUTH_TYPES as readonly string[]).includes(raw.type) ? (raw.type as AuthConfig['type']) : 'none';
  return {
    type,
    bearerToken: asString(raw.bearerToken),
    basicUsername: asString(raw.basicUsername),
    basicPassword: asString(raw.basicPassword),
    apiKeyKey: asString(raw.apiKeyKey, 'X-API-Key'),
    apiKeyValue: asString(raw.apiKeyValue),
    apiKeyIn: raw.apiKeyIn === 'query' ? 'query' : 'header',
  };
}

function sanitizeRequest(raw: Record<string, unknown>): ApiRequest {
  const ts = now();
  return {
    id: newId('req'),
    name: asString(raw.name, '未命名请求'),
    method: sanitizeMethod(raw.method),
    url: asString(raw.url),
    params: sanitizeKeyValues(raw.params),
    headers: sanitizeKeyValues(raw.headers),
    body: sanitizeBody(raw.body),
    auth: sanitizeAuth(raw.auth),
    description: asString(raw.description),
    createdAt: asNumber(raw.createdAt, ts),
    updatedAt: asNumber(raw.updatedAt, ts),
  };
}

function sanitizeVariable(raw: unknown, id = newId('var')) {
  const entry = isRecord(raw) ? raw : {};
  return {
    id,
    key: asString(entry.key),
    value: asString(entry.value),
    enabled: readEnabled(entry.enabled),
    secret: entry.secret === true,
  };
}

function sanitizeEnvironment(raw: unknown): Environment | null {
  if (!isRecord(raw)) return null;
  return {
    id: newId('env'),
    name: asString(raw.name, '导入的环境'),
    variables: Array.isArray(raw.variables) ? raw.variables.map((entry) => sanitizeVariable(entry)) : [],
  };
}

/** Keeps raw request ids as references while regenerating folder ids. */
function sanitizeTreeReferences(raw: unknown, validRequestIds: Set<string>): TreeNode[] {
  if (!Array.isArray(raw)) return [];
  const out: TreeNode[] = [];
  for (const entry of raw) {
    if (!isRecord(entry)) continue;
    if (entry.kind === 'folder') {
      const folder: FolderNode = {
        id: newId('fld'),
        kind: 'folder',
        name: asString(entry.name, '未命名文件夹'),
        expanded: entry.expanded !== false,
        description: asString(entry.description) || undefined,
        children: sanitizeTreeReferences(entry.children, validRequestIds),
      };
      out.push(folder);
    } else if (entry.kind === 'request' && typeof entry.requestId === 'string' && validRequestIds.has(entry.requestId)) {
      out.push({ id: newId('node'), kind: 'request', requestId: entry.requestId });
    }
  }
  return out;
}

function importsRequests(raw: unknown): Record<string, ApiRequest> {
  if (!isRecord(raw)) return {};
  const out: Record<string, ApiRequest> = {};
  for (const [oldId, value] of Object.entries(raw)) {
    if (!isRecord(value)) continue;
    out[oldId] = { ...sanitizeRequest(value), id: oldId };
  }
  return out;
}

function importCollectionData(rawTree: unknown, rawRequests: unknown, rawName: unknown): ImportedCollection {
  const rawMap = importsRequests(rawRequests);
  const treeRefs = sanitizeTreeReferences(rawTree, new Set(Object.keys(rawMap)));
  const { tree, requests } = cloneRootNodes(treeRefs, rawMap);
  return { name: asString(rawName, '导入的集合'), tree, requests };
}

function importWorkspaceData(raw: Record<string, unknown>): ImportedWorkspace {
  const collection = importCollectionData(raw.tree, raw.requests, raw.name);
  const environments: Environment[] = [];
  const envIdMap = new Map<string, string>();
  if (Array.isArray(raw.environments)) {
    for (const entry of raw.environments) {
      if (!isRecord(entry)) continue;
      const env = sanitizeEnvironment(entry);
      if (!env) continue;
      if (typeof entry.id === 'string') envIdMap.set(entry.id, env.id);
      environments.push(env);
    }
  }
  const rawActive = asString(raw.activeEnvironmentId);
  return {
    name: asString(raw.name, '导入的工作区'),
    description: asString(raw.description),
    color: normalizeWorkspaceColor(raw.color),
    tree: collection.tree,
    requests: collection.requests,
    environments,
    activeEnvironmentId: envIdMap.get(rawActive) ?? environments[0]?.id ?? null,
    settings: normalizeWorkspaceSettings(raw.settings),
  };
}

/* ------------------------------------------------------------------ */
/* Postman v2.1 collection / environment import                        */
/* ------------------------------------------------------------------ */

function readPostmanDescription(value: unknown): string {
  if (typeof value === 'string') return value;
  if (isRecord(value) && typeof value.content === 'string') return value.content;
  return '';
}

function authParam(auth: Record<string, unknown>, type: string, key: string): string {
  const list = auth[type];
  if (!Array.isArray(list)) return '';
  const entry = list.find((item) => isRecord(item) && item.key === key);
  return isRecord(entry) ? asString(entry.value) : '';
}

function convertPostmanAuth(raw: unknown): AuthConfig {
  const base = emptyAuth();
  if (!isRecord(raw)) return base;
  const type = asString(raw.type);
  if (type === 'bearer') {
    return { ...base, type: 'bearer', bearerToken: authParam(raw, 'bearer', 'token') };
  }
  if (type === 'basic') {
    return {
      ...base,
      type: 'basic',
      basicUsername: authParam(raw, 'basic', 'username'),
      basicPassword: authParam(raw, 'basic', 'password'),
    };
  }
  if (type === 'apikey') {
    const location = authParam(raw, 'apikey', 'in');
    return {
      ...base,
      type: 'apikey',
      apiKeyKey: authParam(raw, 'apikey', 'key') || 'X-API-Key',
      apiKeyValue: authParam(raw, 'apikey', 'value'),
      apiKeyIn: location === 'query' ? 'query' : 'header',
    };
  }
  return base;
}

function convertPostmanHeaders(raw: unknown): KeyValueItem[] {
  if (Array.isArray(raw)) {
    const out: KeyValueItem[] = [];
    for (const entry of raw) {
      if (isRecord(entry)) {
        if (typeof entry.key !== 'string') continue;
        out.push(
          makeKeyValue({
            key: entry.key,
            value: asString(entry.value),
            enabled: !entry.disabled,
            description: readPostmanDescription(entry.description) || undefined,
          }),
        );
      } else if (typeof entry === 'string') {
        const colon = entry.indexOf(':');
        if (colon > 0) out.push(makeKeyValue({ key: entry.slice(0, colon).trim(), value: entry.slice(colon + 1).trim() }));
      }
    }
    return out;
  }
  if (typeof raw === 'string') {
    const out: KeyValueItem[] = [];
    for (const line of raw.split(/\r?\n/)) {
      const colon = line.indexOf(':');
      if (colon > 0) out.push(makeKeyValue({ key: line.slice(0, colon).trim(), value: line.slice(colon + 1).trim() }));
    }
    return out;
  }
  return [];
}

function convertPostmanUrl(raw: unknown): { base: string; params: KeyValueItem[] } {
  if (typeof raw === 'string') {
    const result = syncParamsFromUrlInput(raw, []);
    return { base: result.base, params: result.params };
  }
  if (!isRecord(raw)) return { base: '', params: [] };

  const rawString = asString(raw.raw);
  let constructed = '';
  if (!rawString) {
    const protocol = asString(raw.protocol);
    const host = Array.isArray(raw.host) ? raw.host.map((part) => asString(part)).join('.') : asString(raw.host);
    const port = raw.port !== undefined && raw.port !== null && String(raw.port) !== '' ? `:${String(raw.port)}` : '';
    const path = Array.isArray(raw.path) ? raw.path.map((part) => asString(part)).join('/') : asString(raw.path);
    if (host) constructed = `${protocol ? `${protocol}://` : ''}${host}${port}${path ? `/${path.replace(/^\/+/, '')}` : ''}`;
  }
  const base = (rawString ? splitUrl(rawString).base : '') || constructed;

  let params: KeyValueItem[] = [];
  if (Array.isArray(raw.query) && raw.query.length > 0) {
    for (const entry of raw.query) {
      if (!isRecord(entry)) continue;
      params.push(
        makeKeyValue({
          key: asString(entry.key),
          value: asString(entry.value),
          enabled: !entry.disabled,
          description: readPostmanDescription(entry.description) || undefined,
        }),
      );
    }
  } else if (rawString) {
    params = syncParamsFromUrlInput(rawString, []).params;
  }
  return { base, params };
}

function convertPostmanBody(raw: unknown): RequestBody {
  const body = emptyBody();
  if (!isRecord(raw)) return body;
  const mode = asString(raw.mode);

  if (mode === 'raw') {
    const rawText = asString(raw.raw);
    const options = isRecord(raw.options) && isRecord(raw.options.raw) ? raw.options.raw : null;
    const language = options ? asString(options.language).toLowerCase() : '';
    const type: BodyType = language === 'json' ? 'json' : language === 'xml' ? 'xml' : language === 'html' ? 'html' : 'text';
    return { ...body, type, raw: rawText };
  }
  if (mode === 'urlencoded' && Array.isArray(raw.urlencoded)) {
    const form: KeyValueItem[] = [];
    for (const entry of raw.urlencoded) {
      if (!isRecord(entry)) continue;
      form.push(makeKeyValue({ key: asString(entry.key), value: asString(entry.value), enabled: !entry.disabled, kind: 'text', description: readPostmanDescription(entry.description) || undefined }));
    }
    return { ...body, type: 'form-urlencoded', form };
  }
  if (mode === 'formdata' && Array.isArray(raw.formdata)) {
    const form: KeyValueItem[] = [];
    for (const entry of raw.formdata) {
      if (!isRecord(entry)) continue;
      const isFile = entry.type === 'file';
      const src = typeof entry.src === 'string' ? entry.src : '';
      form.push(
        makeKeyValue({
          key: asString(entry.key),
          value: isFile ? '' : asString(entry.value),
          enabled: !entry.disabled,
          kind: isFile ? 'file' : 'text',
          fileName: isFile ? (src ? src.split(/[\\/]/).pop() || 'file' : undefined) : undefined,
          mimeType: isFile ? asString(entry.contentType) || undefined : undefined,
          description: readPostmanDescription(entry.description) || undefined,
        }),
      );
    }
    return { ...body, type: 'form-data', form };
  }
  if (mode === 'graphql' && isRecord(raw.graphql)) {
    let variables: unknown = {};
    try {
      variables = JSON.parse(asString(raw.graphql.variables, '{}'));
    } catch {
      variables = {};
    }
    return {
      ...body,
      type: 'json',
      raw: JSON.stringify({ query: asString(raw.graphql.query), variables }, null, 2),
    };
  }
  if (mode === 'file') {
    return { ...body, type: 'binary', binary: null };
  }
  return body;
}

interface PostmanImportContext {
  requests: Record<string, ApiRequest>;
}

function convertPostmanItems(rawItems: unknown, ctx: PostmanImportContext): TreeNode[] {
  if (!Array.isArray(rawItems)) return [];
  const nodes: TreeNode[] = [];
  for (const item of rawItems) {
    if (!isRecord(item)) continue;
    const name = asString(item.name, '未命名');
    if (Array.isArray(item.item)) {
      const folder = createFolder(name, convertPostmanItems(item.item, ctx));
      folder.description = readPostmanDescription(item.description) || undefined;
      nodes.push(folder);
      continue;
    }
    if (!isRecord(item.request)) continue;
    const rawReq = item.request;
    const url = convertPostmanUrl(rawReq.url);
    const body = convertPostmanBody(rawReq.body);
    const description = readPostmanDescription(rawReq.description) || readPostmanDescription(item.description);
    const request = createRequest({
      name,
      method: sanitizeMethod(rawReq.method),
      url: url.base,
      params: url.params,
      headers: convertPostmanHeaders(rawReq.header),
      body,
      auth: convertPostmanAuth(rawReq.auth),
      description,
    });
    ctx.requests[request.id] = request;
    nodes.push({ id: newId('node'), kind: 'request', requestId: request.id });
  }
  return nodes;
}

function looksLikePostmanEnvironment(raw: Record<string, unknown>): boolean {
  return Array.isArray(raw.values) && (raw._postman_variable_scope === 'environment' || (!('info' in raw) && !('item' in raw)));
}

/* ------------------------------------------------------------------ */
/* Public parse entry                                                  */
/* ------------------------------------------------------------------ */

export function parseImportText(text: string): ParsedImport {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (error) {
    throw new Error(`文件不是有效的 JSON：${error instanceof Error ? error.message : String(error)}`);
  }
  if (!isRecord(json)) throw new Error('无法识别的文件：顶层必须是一个 JSON 对象。');

  const format = asString(json.format);
  if (format === FORMAT_WORKSPACE && isRecord(json.workspace)) {
    return { kind: 'workspace', workspace: importWorkspaceData(json.workspace) };
  }
  if (format === FORMAT_COLLECTION) {
    return { kind: 'collection', collection: importCollectionData(json.tree, json.requests, json.name) };
  }
  if (format === FORMAT_REQUEST && isRecord(json.request)) {
    const req = sanitizeRequest(json.request);
    return { kind: 'request', request: req };
  }

  if (isRecord(json.info) && Array.isArray(json.item)) {
    const ctx: PostmanImportContext = { requests: {} };
    const tree = convertPostmanItems(json.item, ctx);
    const name = asString(json.info.name, '导入的 Postman 集合');
    return { kind: 'collection', collection: { name, tree, requests: ctx.requests } };
  }

  if (looksLikePostmanEnvironment(json)) {
    const variables = (json.values as unknown[]).map((entry) => {
      const record = isRecord(entry) ? entry : {};
      return sanitizeVariable(
        {
          key: asString(record.key),
          value: asString(record.value),
          enabled: readEnabled(record.enabled),
          secret: record.type === 'secret',
        },
      );
    });
    const environment: Environment = {
      id: newId('env'),
      name: asString(json.name, '导入的环境'),
      variables,
    };
    return { kind: 'environment', environment };
  }

  throw new Error('无法识别的文件格式。支持 Egret 工作区 / 集合 / 请求、Postman Collection v2.1 与环境文件。');
}

