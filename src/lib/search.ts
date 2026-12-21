import { HTTP_METHODS, type ApiRequest, type HttpMethod, type KeyValueItem, type Workspace } from '../types';
import { replaceVariableReferencesInWorkspace } from './variableRename';

export type SearchField =
  | 'name'
  | 'url'
  | 'params'
  | 'headers'
  | 'body'
  | 'auth'
  | 'description'
  | 'environment';

export interface SearchFieldInfo {
  id: SearchField;
  label: string;
  shortLabel: string;
}

export const SEARCH_FIELDS: SearchFieldInfo[] = [
  { id: 'name', label: '请求标题', shortLabel: '标题' },
  { id: 'url', label: 'URL', shortLabel: 'URL' },
  { id: 'params', label: 'Query 参数', shortLabel: '参数' },
  { id: 'headers', label: '请求头', shortLabel: '请求头' },
  { id: 'body', label: '请求体', shortLabel: '请求体' },
  { id: 'auth', label: '认证', shortLabel: '认证' },
  { id: 'description', label: '请求描述', shortLabel: '描述' },
  { id: 'environment', label: '环境变量', shortLabel: '变量' },
];

export const ALL_SEARCH_FIELDS: SearchField[] = SEARCH_FIELDS.map((field) => field.id);

export type SearchTimeRange = 'all' | 'day' | 'week' | 'month';

export const SEARCH_TIME_RANGES: Array<{ id: SearchTimeRange; label: string }> = [
  { id: 'all', label: '全部时间' },
  { id: 'day', label: '最近 24 小时' },
  { id: 'week', label: '最近 7 天' },
  { id: 'month', label: '最近 30 天' },
];

const TIME_RANGE_MS: Record<Exclude<SearchTimeRange, 'all'>, number> = {
  day: 24 * 60 * 60 * 1000,
  week: 7 * 24 * 60 * 60 * 1000,
  month: 30 * 24 * 60 * 60 * 1000,
};

export interface SearchOptions {
  query: string;
  fields: SearchField[];
  method: HttpMethod | 'all';
  timeRange: SearchTimeRange;
  caseSensitive: boolean;
  regex: boolean;
}

export const DEFAULT_SEARCH_OPTIONS: SearchOptions = {
  query: '',
  fields: ALL_SEARCH_FIELDS,
  method: 'all',
  timeRange: 'all',
  caseSensitive: false,
  regex: false,
};

export interface SearchHit {
  id: string;
  kind: 'request' | 'environment';
  requestId?: string;
  environmentId?: string;
  title: string;
  method?: HttpMethod;
  field: SearchField;
  fieldLabel: string;
  before: string;
  match: string;
  after: string;
  matchCount: number;
  updatedAt: number;
}

export interface ReplaceOptions extends SearchOptions {
  replacement: string;
  targets: SearchField[];
}

export interface ReplaceSummary {
  occurrences: number;
  requests: number;
  environments: number;
}

export const EMPTY_REPLACE_SUMMARY: ReplaceSummary = { occurrences: 0, requests: 0, environments: 0 };

export function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export interface CompiledPattern {
  regex: RegExp | null;
  error: string | null;
}

/** Compiles the search query into a global RegExp or reports a user-facing error. */
export function compileSearchPattern(
  query: string,
  options: { caseSensitive: boolean; regex: boolean },
): CompiledPattern {
  if (!query) return { regex: null, error: null };
  const source = options.regex ? query : escapeRegExp(query);
  try {
    const regex = new RegExp(source, options.caseSensitive ? 'g' : 'gi');
    if (regex.test('')) {
      return { regex: null, error: '搜索模式不能匹配空字符串' };
    }
    regex.lastIndex = 0;
    return { regex, error: null };
  } catch {
    return { regex: null, error: '正则表达式无效' };
  }
}

export function isWithinTimeRange(timestamp: number, range: SearchTimeRange, now: number = Date.now()): boolean {
  if (range === 'all') return true;
  return timestamp >= now - TIME_RANGE_MS[range];
}

function countMatches(text: string, regex: RegExp): number {
  regex.lastIndex = 0;
  let count = 0;
  let match: RegExpExecArray | null;
  while ((match = regex.exec(text)) !== null) {
    count += 1;
    if (match[0].length === 0) regex.lastIndex += 1;
  }
  regex.lastIndex = 0;
  return count;
}

const SNIPPET_CONTEXT = 34;

function buildSnippet(text: string, index: number, length: number): { before: string; match: string; after: string } {
  const start = Math.max(0, index - SNIPPET_CONTEXT);
  const end = Math.min(text.length, index + length + SNIPPET_CONTEXT);
  let before = text.slice(start, index).replace(/\s+/g, ' ');
  let after = text.slice(index + length, end).replace(/\s+/g, ' ');
  if (start > 0) before = `…${before.trimStart()}`;
  else before = before.trimStart();
  if (end < text.length) after = `${after.trimEnd()}…`;
  else after = after.trimEnd();
  return { before, match: text.slice(index, index + length), after };
}

const FIELD_ORDER = new Map<SearchField, number>(SEARCH_FIELDS.map((field, index) => [field.id, index]));

export function searchWorkspace(
  workspace: Workspace,
  options: SearchOptions,
  now: number = Date.now(),
): SearchHit[] {
  if (!workspace || !options.query || !options.query.trim()) return [];
  const { regex, error } = compileSearchPattern(options.query, options);
  if (!regex || error) return [];

  const fields = new Set(options.fields);
  const hits: SearchHit[] = [];
  let seq = 0;

  type HitBase = Pick<SearchHit, 'kind' | 'requestId' | 'environmentId' | 'title' | 'method' | 'updatedAt'>;

  const pushHit = (text: string, field: SearchField, fieldLabel: string, base: HitBase) => {
    if (!fields.has(field) || !text) return;
    regex.lastIndex = 0;
    const first = regex.exec(text);
    if (!first) return;
    const index = first.index;
    const length = first[0].length;
    const count = countMatches(text, regex);
    const snippet = buildSnippet(text, index, length);
    hits.push({
      id: `${base.kind}:${base.requestId ?? base.environmentId ?? 'x'}:${field}:${seq++}`,
      ...base,
      field,
      fieldLabel,
      before: snippet.before,
      match: snippet.match,
      after: snippet.after,
      matchCount: count,
    });
  };

  const pushRows = (rows: KeyValueItem[], field: SearchField, prefix: string, base: HitBase) => {
    for (const row of rows) {
      const name = row.key.trim() || '(未命名)';
      pushHit(row.key, field, `${prefix} · ${name}`, base);
      pushHit(row.value, field, `${prefix}值 · ${name}`, base);
      if (row.description) pushHit(row.description, field, `${prefix}说明 · ${name}`, base);
    }
  };

  for (const request of Object.values(workspace.requests)) {
    if (options.method !== 'all' && request.method !== options.method) continue;
    if (!isWithinTimeRange(request.updatedAt, options.timeRange, now)) continue;
    const base: HitBase = {
      kind: 'request',
      requestId: request.id,
      title: request.name || '未命名请求',
      method: request.method,
      updatedAt: request.updatedAt,
    };
    pushHit(request.name, 'name', '请求标题', base);
    pushHit(request.url, 'url', 'URL', base);
    pushRows(request.params, 'params', 'Query 参数', base);
    pushRows(request.headers, 'headers', '请求头', base);
    pushHit(request.body.raw, 'body', '请求体', base);
    pushRows(request.body.form, 'body', '表单字段', base);
    if (request.body.binary) {
      pushHit(request.body.binary.fileName, 'body', '二进制文件', base);
    }
    pushHit(request.auth.bearerToken, 'auth', '认证 · Bearer Token', base);
    pushHit(request.auth.basicUsername, 'auth', '认证 · Basic 用户名', base);
    pushHit(request.auth.basicPassword, 'auth', '认证 · Basic 密码', base);
    pushHit(request.auth.apiKeyKey, 'auth', '认证 · API Key 名称', base);
    pushHit(request.auth.apiKeyValue, 'auth', '认证 · API Key 值', base);
    pushHit(request.description, 'description', '请求描述', base);
  }

  if (fields.has('environment')) {
    for (const environment of workspace.environments) {
      for (const variable of environment.variables) {
        const name = variable.key.trim() || '(未命名)';
        const base: HitBase = {
          kind: 'environment',
          environmentId: environment.id,
          title: environment.name || '未命名环境',
          updatedAt: workspace.updatedAt,
        };
        pushHit(variable.key, 'environment', `环境变量 · ${name}`, base);
        pushHit(variable.value, 'environment', `环境变量值 · ${name}`, base);
      }
    }
  }

  hits.sort((a, b) => {
    if (b.updatedAt !== a.updatedAt) return b.updatedAt - a.updatedAt;
    const titleDiff = a.title.localeCompare(b.title, 'zh-Hans-CN');
    if (titleDiff !== 0) return titleDiff;
    return (FIELD_ORDER.get(a.field) ?? 0) - (FIELD_ORDER.get(b.field) ?? 0);
  });
  return hits;
}

function cloneWorkspace(workspace: Workspace): Workspace {
  if (typeof structuredClone === 'function') return structuredClone(workspace);
  return JSON.parse(JSON.stringify(workspace)) as Workspace;
}

/** Counts what a replace would change without touching the real workspace. */
export function previewReplace(
  workspace: Workspace,
  options: ReplaceOptions,
  now: number = Date.now(),
): ReplaceSummary {
  if (!workspace || !options.query || !options.query.trim()) return { ...EMPTY_REPLACE_SUMMARY };
  return replaceInWorkspace(cloneWorkspace(workspace), options, now);
}

function replaceText(
  text: string,
  regex: RegExp,
  replacement: string,
  literal: boolean,
): { text: string; count: number } {
  if (!text) return { text, count: 0 };
  const count = countMatches(text, regex);
  if (count === 0) return { text, count: 0 };
  regex.lastIndex = 0;
  const next = literal ? text.replace(regex, () => replacement) : text.replace(regex, replacement);
  regex.lastIndex = 0;
  return { text: next, count };
}

/**
 * Replaces matches across the selected targets in a workspace.
 *
 * Request fields are filtered by the same method / time filters as search;
 * environment variables are workspace-level and ignore both. When a variable
 * name changes, every `{{oldName}}` reference in the workspace is updated to
 * keep requests working.
 */
export function replaceInWorkspace(
  workspace: Workspace,
  options: ReplaceOptions,
  timestamp: number = Date.now(),
): ReplaceSummary {
  const summary: ReplaceSummary = { ...EMPTY_REPLACE_SUMMARY };
  if (!workspace || !options.query || !options.query.trim()) return summary;
  const { regex, error } = compileSearchPattern(options.query, options);
  if (!regex || error) return summary;

  const targets = new Set(options.targets);
  const literal = !options.regex;
  const nowMs = Date.now();

  const replaceString = (value: string) => replaceText(value, regex, options.replacement, literal);

  const replaceRows = (rows: KeyValueItem[], field: SearchField): number => {
    if (!targets.has(field)) return 0;
    let count = 0;
    for (const row of rows) {
      const key = replaceString(row.key);
      if (key.count > 0) {
        row.key = key.text;
        count += key.count;
      }
      const value = replaceString(row.value);
      if (value.count > 0) {
        row.value = value.text;
        count += value.count;
      }
      if (row.description !== undefined) {
        const description = replaceString(row.description);
        if (description.count > 0) {
          row.description = description.text;
          count += description.count;
        }
      }
    }
    return count;
  };

  for (const request of Object.values(workspace.requests)) {
    if (options.method !== 'all' && request.method !== options.method) continue;
    if (!isWithinTimeRange(request.updatedAt, options.timeRange, nowMs)) continue;
    let count = 0;

    if (targets.has('name')) {
      const result = replaceString(request.name);
      if (result.count > 0 && result.text.trim()) {
        request.name = result.text;
        count += result.count;
      }
    }
    if (targets.has('url')) {
      const result = replaceString(request.url);
      if (result.count > 0) {
        request.url = result.text;
        count += result.count;
      }
    }
    count += replaceRows(request.params, 'params');
    count += replaceRows(request.headers, 'headers');
    if (targets.has('body')) {
      const raw = replaceString(request.body.raw);
      if (raw.count > 0) {
        request.body.raw = raw.text;
        count += raw.count;
      }
      count += replaceRows(request.body.form, 'body');
      if (request.body.binary) {
        const fileName = replaceString(request.body.binary.fileName);
        if (fileName.count > 0) {
          request.body.binary.fileName = fileName.text;
          count += fileName.count;
        }
      }
    }
    if (targets.has('auth')) {
      const fields: Array<keyof ApiRequest['auth']> = [
        'bearerToken',
        'basicUsername',
        'basicPassword',
        'apiKeyKey',
        'apiKeyValue',
      ];
      for (const key of fields) {
        if (typeof request.auth[key] !== 'string') continue;
        const result = replaceString(request.auth[key]);
        if (result.count > 0) {
          (request.auth[key] as string) = result.text;
          count += result.count;
        }
      }
    }
    if (targets.has('description')) {
      const result = replaceString(request.description);
      if (result.count > 0) {
        request.description = result.text;
        count += result.count;
      }
    }

    if (count > 0) {
      request.updatedAt = timestamp;
      summary.requests += 1;
      summary.occurrences += count;
    }
  }

  if (targets.has('environment')) {
    const renames: Array<[string, string]> = [];
    for (const environment of workspace.environments) {
      let envCount = 0;
      for (const variable of environment.variables) {
        const oldKey = variable.key;
        const keyResult = replaceString(variable.key);
        if (keyResult.count > 0 && keyResult.text.trim()) {
          variable.key = keyResult.text;
          envCount += keyResult.count;
          if (variable.key.trim() !== oldKey.trim()) renames.push([oldKey.trim(), variable.key.trim()]);
        }
        const valueResult = replaceString(variable.value);
        if (valueResult.count > 0) {
          variable.value = valueResult.text;
          envCount += valueResult.count;
        }
      }
      if (envCount > 0) {
        summary.environments += 1;
        summary.occurrences += envCount;
      }
    }
    for (const [oldKey, newKey] of renames) {
      if (!oldKey || !newKey || oldKey === newKey) continue;
      summary.occurrences += replaceVariableReferencesInWorkspace(workspace, oldKey, newKey, timestamp);
    }
  }

  if (summary.occurrences > 0) workspace.updatedAt = timestamp;
  return summary;
}

export const SEARCH_METHODS: Array<HttpMethod | 'all'> = ['all', ...HTTP_METHODS];
