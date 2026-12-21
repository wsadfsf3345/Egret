import type {
  ApiRequest,
  Environment,
  HttpMethod,
  KeyValueItem,
  WireBody,
  WireFormEntry,
  WireRequest,
  Workspace,
} from '../types';
import { contentTypeForBodyType } from './defaults';
import { newId } from './id';
import {
  DEFAULT_APP_SETTINGS,
  resolveEffectiveNetwork,
  type NetworkSettings,
} from './settings';

export const DEFAULT_TIMEOUT_MS = DEFAULT_APP_SETTINGS.network.timeoutMs;
export const MAX_RESPONSE_BYTES = DEFAULT_APP_SETTINGS.network.maxResponseBytes;

export const DYNAMIC_VARIABLES: { name: string; description: string }[] = [
  { name: '$timestamp', description: '当前 Unix 时间戳（秒）' },
  { name: '$isoTimestamp', description: '当前 ISO 8601 时间' },
  { name: '$uuid', description: '随机 UUID v4' },
  { name: '$randomInt', description: '0 – 1000 的随机整数' },
  { name: '$randomBoolean', description: '随机 true / false' },
];

/* ------------------------------------------------------------------ */
/* URL <-> query params                                                */
/* ------------------------------------------------------------------ */

export function splitUrl(input: string): { base: string; rawQuery: string; hasQuery: boolean } {
  const index = input.indexOf('?');
  if (index === -1) return { base: input, rawQuery: '', hasQuery: false };
  return { base: input.slice(0, index), rawQuery: input.slice(index + 1), hasQuery: true };
}

function decodeQueryPart(part: string): string {
  try {
    return decodeURIComponent(part.replace(/\+/g, ' '));
  } catch {
    return part;
  }
}

/** Encodes a query key/value while leaving `{{variable}}` placeholders readable. */
export function encodeQueryPart(value: string): string {
  return value
    .split(/(\{\{[^{}]*\}\})/g)
    .map((part) => (part.startsWith('{{') && part.endsWith('}}') ? part : encodeURIComponent(part)))
    .join('');
}

export function parseQueryPairs(rawQuery: string): { key: string; value: string }[] {
  if (!rawQuery) return [];
  const pairs: { key: string; value: string }[] = [];
  for (const segment of rawQuery.split('&')) {
    if (segment === '') continue;
    const eq = segment.indexOf('=');
    if (eq === -1) {
      pairs.push({ key: decodeQueryPart(segment), value: '' });
    } else {
      pairs.push({
        key: decodeQueryPart(segment.slice(0, eq)),
        value: decodeQueryPart(segment.slice(eq + 1)),
      });
    }
  }
  return pairs;
}

export function buildQueryString(params: KeyValueItem[]): string {
  return params
    .filter((item) => item.enabled && item.key.trim() !== '')
    .map((item) => `${encodeQueryPart(item.key.trim())}=${encodeQueryPart(item.value)}`)
    .join('&');
}

/** Builds the display/send URL from the query-free base and the params table. */
export function buildRequestUrl(base: string, params: KeyValueItem[]): string {
  const trimmed = base.trim();
  const query = buildQueryString(params);
  if (!query) return trimmed;
  if (trimmed === '') return `?${query}`;
  const separator = !trimmed.includes('?') ? '?' : trimmed.endsWith('?') || trimmed.endsWith('&') ? '' : '&';
  return `${trimmed}${separator}${query}`;
}

/**
 * Parses a URL typed/pasted by the user into base + params. Previously disabled
 * rows are preserved so the params table never silently loses them.
 */
export function syncParamsFromUrlInput(
  input: string,
  previousParams: KeyValueItem[],
): { base: string; params: KeyValueItem[] } {
  const { base, rawQuery, hasQuery } = splitUrl(input);
  const pairs = hasQuery ? parseQueryPairs(rawQuery) : [];
  const previousEnabled = previousParams.filter((item) => item.enabled);
  const disabled = previousParams.filter((item) => !item.enabled);
  const enabled: KeyValueItem[] = pairs.map((pair, index) => ({
    id: previousEnabled[index]?.id ?? newId('kv'),
    key: pair.key,
    value: pair.value,
    enabled: true,
  }));
  return { base, params: [...enabled, ...disabled] };
}

/* ------------------------------------------------------------------ */
/* Variables                                                           */
/* ------------------------------------------------------------------ */

export interface VariableMap {
  values: Record<string, string>;
  /** Names whose values came from variables marked secret. */
  secretKeys: Set<string>;
  environmentName: string | null;
}

export function getActiveEnvironment(workspace: Workspace): Environment | null {
  if (!workspace.activeEnvironmentId) return null;
  return workspace.environments.find((env) => env.id === workspace.activeEnvironmentId) ?? null;
}

export function createDynamicValues(ts: number): Record<string, string> {
  const randomUUID =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
          const r = (Math.random() * 16) | 0;
          const v = c === 'x' ? r : (r & 0x3) | 0x8;
          return v.toString(16);
        });
  return {
    $timestamp: String(Math.floor(ts / 1000)),
    $isoTimestamp: new Date(ts).toISOString(),
    $uuid: randomUUID,
    $randomInt: String(Math.floor(Math.random() * 1001)),
    $randomBoolean: Math.random() < 0.5 ? 'true' : 'false',
  };
}

export function buildVariableMap(workspace: Workspace, ts: number = Date.now()): VariableMap {
  const values: Record<string, string> = {};
  const secretKeys = new Set<string>();
  const env = getActiveEnvironment(workspace);
  if (env) {
    for (const variable of env.variables) {
      const key = variable.key.trim();
      if (!variable.enabled || !key) continue;
      values[key] = variable.value;
      if (variable.secret) secretKeys.add(key);
    }
  }
  Object.assign(values, createDynamicValues(ts));
  return { values, secretKeys, environmentName: env?.name ?? null };
}

export interface SubstitutionResult {
  text: string;
  unresolved: string[];
}

export function substituteVariables(input: string, values: Record<string, string>): SubstitutionResult {
  const unresolved: string[] = [];
  if (!input.includes('{{')) return { text: input, unresolved };
  const text = input.replace(/\{\{\s*([^{}]+?)\s*\}\}/g, (match, rawName: string) => {
    const name = rawName.trim();
    if (Object.prototype.hasOwnProperty.call(values, name)) return values[name];
    if (!unresolved.includes(name)) unresolved.push(name);
    return match;
  });
  return { text, unresolved };
}

/* ------------------------------------------------------------------ */
/* Request preparation                                                 */
/* ------------------------------------------------------------------ */

export interface PreparedRequest {
  request: WireRequest;
  unresolved: string[];
  /** Blocks sending when set (still returned so code generators can render something useful). */
  sendError?: string;
  /** Set for unresolved Basic auth placeholders so curl can emit `--user` instead of a bogus header. */
  curlBasicAuth?: { username: string; password: string };
}

export interface PrepareOptions {
  resolveVariables?: boolean;
  now?: number;
  /** Effective network defaults (app settings merged with workspace overrides). */
  network?: Partial<NetworkSettings>;
}

function uniquePush(target: string[], items: string[]) {
  for (const item of items) if (!target.includes(item)) target.push(item);
}

function appendQuery(url: string, key: string, value: string, encode: (s: string) => string): string {
  const separator = !url.includes('?') ? '?' : url.endsWith('?') || url.endsWith('&') ? '' : '&';
  return `${url}${separator}${encode(key)}=${encode(value)}`;
}

export function base64EncodeUtf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/**
 * Resolves variables, applies auth helpers and turns an ApiRequest into a
 * fetch-ready WireRequest. Shared by the sender and the cURL generator so the
 * generated command always matches what is actually sent.
 */
export function prepareRequest(request: ApiRequest, workspace: Workspace, options: PrepareOptions = {}): PreparedRequest {
  const resolveVars = options.resolveVariables ?? true;
  const variableMap = resolveVars ? buildVariableMap(workspace, options.now) : null;
  const unresolved: string[] = [];
  const resolve = (value: string): string => {
    if (!variableMap) return value;
    const result = substituteVariables(value, variableMap.values);
    uniquePush(unresolved, result.unresolved);
    return result.text;
  };
  const queryEncode = resolveVars ? encodeURIComponent : encodeQueryPart;

  const auth = request.auth;
  const resolvedAuthKey = resolve(auth.apiKeyKey.trim());
  const authApiKeyInQuery = auth.type === 'apikey' && auth.apiKeyIn === 'query' && resolvedAuthKey !== '';

  // Query string ------------------------------------------------------
  const paramsForUrl = authApiKeyInQuery
    ? request.params.filter((p) => !(p.enabled && p.key.trim().toLowerCase() === resolvedAuthKey.toLowerCase()))
    : request.params;
  let url = resolve(buildRequestUrl(request.url, paramsForUrl));

  // Auth helpers ------------------------------------------------------
  const headers: [string, string][] = [];
  const addHeaderIfAbsent = (name: string, value: string) => {
    const lower = name.toLowerCase();
    if (headers.some(([key]) => key.toLowerCase() === lower)) return;
    headers.push([name, value]);
  };

  for (const header of request.headers) {
    if (!header.enabled || header.key.trim() === '') continue;
    headers.push([resolve(header.key.trim()), resolve(header.value)]);
  }

  let curlBasicAuth: PreparedRequest['curlBasicAuth'];
  if (auth.type === 'bearer' && auth.bearerToken.trim() !== '') {
    addHeaderIfAbsent('Authorization', `Bearer ${resolve(auth.bearerToken.trim())}`);
  } else if (auth.type === 'basic') {
    if (!resolveVars) {
      // Keep credentials / placeholders readable: curl renders them with `--user`.
      if (auth.basicUsername !== '' || auth.basicPassword !== '') {
        curlBasicAuth = { username: auth.basicUsername, password: auth.basicPassword };
      }
    } else if (auth.basicUsername !== '' || auth.basicPassword !== '') {
      const username = resolve(auth.basicUsername);
      const password = resolve(auth.basicPassword);
      addHeaderIfAbsent('Authorization', `Basic ${base64EncodeUtf8(`${username}:${password}`)}`);
    }
  } else if (auth.type === 'apikey' && auth.apiKeyKey.trim() !== '') {
    const key = resolve(auth.apiKeyKey.trim());
    const value = resolve(auth.apiKeyValue);
    if (auth.apiKeyIn === 'header') {
      addHeaderIfAbsent(key, value);
    } else {
      url = appendQuery(url, key, value, queryEncode);
    }
  }

  // Body --------------------------------------------------------------
  const body = request.body;
  let wireBody: WireBody = { kind: 'none' };
  let sendError: string | undefined;
  const hasHeader = (name: string) => headers.some(([key]) => key.toLowerCase() === name.toLowerCase());

  if (body.type === 'form-urlencoded') {
    const entries: [string, string][] = [];
    for (const row of body.form) {
      if (!row.enabled || row.key.trim() === '') continue;
      entries.push([resolve(row.key), resolve(row.value)]);
    }
    const encoded = new URLSearchParams(entries).toString();
    wireBody = { kind: 'text', text: encoded };
    addHeaderIfAbsent('Content-Type', 'application/x-www-form-urlencoded;charset=UTF-8');
  } else if (body.type === 'form-data') {
    const entries: WireFormEntry[] = [];
    for (const row of body.form) {
      if (!row.enabled || row.key.trim() === '') continue;
      const key = resolve(row.key);
      if (row.kind === 'file') {
        if (!row.fileBase64) {
          sendError = `表单文件字段「${row.key}」尚未选择文件`;
        }
        entries.push({
          kind: 'file',
          key,
          fileName: row.fileName || 'file',
          mimeType: row.mimeType || 'application/octet-stream',
          base64: row.fileBase64,
        });
      } else {
        entries.push({ kind: 'text', key, value: resolve(row.value) });
      }
    }
    wireBody = { kind: 'formdata', entries };
  } else if (body.type === 'binary') {
    const binary = body.binary;
    if (!binary) {
      sendError = '尚未选择二进制文件';
      wireBody = { kind: 'binary', fileName: 'file', mimeType: 'application/octet-stream', base64: '' };
    } else {
      wireBody = { kind: 'binary', fileName: binary.fileName, mimeType: binary.mimeType, base64: binary.base64 };
    }
    addHeaderIfAbsent(
      'Content-Type',
      binary?.mimeType && binary.mimeType !== '' ? binary.mimeType : 'application/octet-stream',
    );
  } else if (body.type !== 'none') {
    const text = resolve(body.raw);
    wireBody = { kind: 'text', text };
    const defaultType = contentTypeForBodyType(body.type);
    if (defaultType) addHeaderIfAbsent('Content-Type', defaultType);
  }

  if ((request.method === 'GET' || request.method === 'HEAD') && wireBody.kind !== 'none' && !sendError) {
    sendError = `${request.method} 请求不能携带请求体（浏览器 fetch 限制），请将 Body 设为“无”或改用 POST。`;
  }

  // Workspace default headers have the lowest priority: explicit request
  // headers, auth helpers and body-derived headers always win.
  for (const header of workspace.settings?.defaultHeaders ?? []) {
    if (!header.enabled || header.key.trim() === '') continue;
    addHeaderIfAbsent(resolve(header.key.trim()), resolve(header.value));
  }

  const network: NetworkSettings = {
    ...resolveEffectiveNetwork(DEFAULT_APP_SETTINGS, workspace.settings),
    ...(options.network ?? {}),
  };

  return {
    request: {
      method: request.method as HttpMethod,
      url,
      headers,
      body: wireBody,
      timeoutMs: network.timeoutMs,
      followRedirects: network.followRedirects,
      maxResponseBytes: network.maxResponseBytes,
    },
    unresolved,
    sendError,
    curlBasicAuth,
  };
}

export function getUrlHostname(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return '';
  }
}
