import type { ApiRequest, HttpMethod, TreeNode, WireRequest, WireResult, Workspace } from '../types';
import { prepareRequest } from './request';
import type { NetworkSettings } from './settings';

/* ------------------------------------------------------------------ */
/* JSON formatting                                                     */
/* ------------------------------------------------------------------ */

export type JsonIndent = 2 | 4 | 'tab';

export interface JsonFormatOptions {
  indent?: JsonIndent;
  /** Sort object keys recursively (arrays keep their order). */
  sortKeys?: boolean;
  /** Emit compact single-line JSON. */
  minify?: boolean;
}

export type JsonFormatResult =
  | { ok: true; text: string; lines: number; characters: number; keys: number }
  | { ok: false; error: string };

function sortJsonValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortJsonValue);
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
      a.localeCompare(b, 'en'),
    );
    const sorted: Record<string, unknown> = {};
    for (const [key, item] of entries) sorted[key] = sortJsonValue(item);
    return sorted;
  }
  return value;
}

function countJsonKeys(value: unknown): number {
  if (Array.isArray(value)) return value.reduce<number>((sum, item) => sum + countJsonKeys(item), 0);
  if (value !== null && typeof value === 'object') {
    const entries = Object.values(value as Record<string, unknown>);
    return entries.length + entries.reduce<number>((sum, item) => sum + countJsonKeys(item), 0);
  }
  return 0;
}

export function formatJson(input: string, options: JsonFormatOptions = {}): JsonFormatResult {
  const source = input.trim();
  if (!source) return { ok: false, error: '请输入要格式化的 JSON 内容' };

  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { ok: false, error: `JSON 解析失败：${message}` };
  }

  const normalized = options.sortKeys ? sortJsonValue(parsed) : parsed;
  let text: string;
  if (options.minify) {
    const serialized = JSON.stringify(normalized);
    if (serialized === undefined) return { ok: false, error: 'JSON 解析失败：无法序列化该值' };
    text = serialized;
  } else {
    const indent = options.indent ?? 2;
    const serialized = JSON.stringify(normalized, null, indent === 'tab' ? '\t' : indent);
    if (serialized === undefined) return { ok: false, error: 'JSON 解析失败：无法序列化该值' };
    text = serialized;
  }

  return {
    ok: true,
    text,
    lines: text.split('\n').length,
    characters: text.length,
    keys: countJsonKeys(normalized),
  };
}

/* ------------------------------------------------------------------ */
/* Regex tester                                                        */
/* ------------------------------------------------------------------ */

export const REGEX_FLAGS = ['g', 'i', 'm', 's'] as const;
export type RegexFlag = (typeof REGEX_FLAGS)[number];

export interface RegexMatch {
  index: number;
  end: number;
  text: string;
  groups: string[];
  namedGroups: Record<string, string>;
}

export interface RegexSegment {
  text: string;
  /** Index into `matches`, or `null` for plain text. */
  matchIndex: number | null;
}

export type RegexTestResult =
  | {
      ok: true;
      matches: RegexMatch[];
      segments: RegexSegment[];
      truncated: boolean;
      flagString: string;
    }
  | { ok: false; error: string };

export function testRegex(
  pattern: string,
  flags: readonly string[],
  text: string,
  maxMatches = 500,
): RegexTestResult {
  if (pattern === '') return { ok: false, error: '请输入正则表达式' };
  const flagString = REGEX_FLAGS.filter((flag) => flags.includes(flag)).join('');

  let regex: RegExp;
  try {
    regex = new RegExp(pattern, flagString);
  } catch (error) {
    return { ok: false, error: `正则表达式无效：${error instanceof Error ? error.message : String(error)}` };
  }

  const matches: RegexMatch[] = [];
  let truncated = false;
  const pushMatch = (match: RegExpExecArray): void => {
    const namedGroups: Record<string, string> = {};
    if (match.groups) {
      for (const [name, value] of Object.entries(match.groups)) {
        if (value !== undefined) namedGroups[name] = value;
      }
    }
    matches.push({
      index: match.index,
      end: match.index + match[0].length,
      text: match[0],
      groups: match.slice(1).map((value) => value ?? ''),
      namedGroups,
    });
  };

  if (flagString.includes('g')) {
    let match: RegExpExecArray | null;
    while ((match = regex.exec(text)) !== null) {
      if (matches.length >= maxMatches) {
        truncated = true;
        break;
      }
      pushMatch(match);
      if (match[0] === '') regex.lastIndex += 1;
    }
  } else {
    const match = regex.exec(text);
    if (match) pushMatch(match);
  }

  const segments: RegexSegment[] = [];
  let cursor = 0;
  matches.forEach((match, index) => {
    if (match.index > cursor) {
      segments.push({ text: text.slice(cursor, match.index), matchIndex: null });
    }
    segments.push({ text: text.slice(match.index, match.end), matchIndex: index });
    cursor = Math.max(cursor, match.end);
  });
  if (cursor < text.length) segments.push({ text: text.slice(cursor), matchIndex: null });
  if (text === '' && segments.length === 0) segments.push({ text: '', matchIndex: null });

  return { ok: true, matches, segments, truncated, flagString };
}

/* ------------------------------------------------------------------ */
/* Alarm helpers                                                       */
/* ------------------------------------------------------------------ */

function pad2(value: number): string {
  return String(value).padStart(2, '0');
}

/** Formats remaining milliseconds as `HH:MM:SS` (rounds partial seconds up). */
export function formatCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(Math.max(0, ms) / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`;
}

export function formatClockTime(ts: number): string {
  const date = new Date(ts);
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
}

/** Resolves the next occurrence of a `HH:mm` / `HH:mm:ss` wall-clock time. */
export function nextAlarmTimestamp(timeText: string, nowMs: number = Date.now()): number | null {
  const match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(timeText.trim());
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3] ?? 0);
  if (hours > 23 || minutes > 59 || seconds > 59) return null;
  const nowDate = new Date(nowMs);
  let target = new Date(
    nowDate.getFullYear(),
    nowDate.getMonth(),
    nowDate.getDate(),
    hours,
    minutes,
    seconds,
    0,
  ).getTime();
  if (target <= nowMs) {
    target = new Date(
      nowDate.getFullYear(),
      nowDate.getMonth(),
      nowDate.getDate() + 1,
      hours,
      minutes,
      seconds,
      0,
    ).getTime();
  }
  return target;
}

/** Converts minute/second form values into a positive duration, or `null`. */
export function parseCountdown(minutesValue: string | number, secondsValue: string | number): number | null {
  const minutes = Number(minutesValue);
  const seconds = Number(secondsValue);
  if (!Number.isFinite(minutes) || !Number.isFinite(seconds)) return null;
  if (minutes < 0 || seconds < 0) return null;
  const total = Math.floor(minutes) * 60_000 + Math.floor(seconds) * 1000;
  return total > 0 ? total : null;
}

/* ------------------------------------------------------------------ */
/* Batch requests                                                      */
/* ------------------------------------------------------------------ */

export function collectWorkspaceRequests(workspace: Workspace): ApiRequest[] {
  const ordered: ApiRequest[] = [];
  const seen = new Set<string>();
  const visit = (nodes: TreeNode[]): void => {
    for (const node of nodes) {
      if (node.kind === 'folder') {
        visit(node.children);
      } else {
        const request = workspace.requests[node.requestId];
        if (request && !seen.has(request.id)) {
          seen.add(request.id);
          ordered.push(request);
        }
      }
    }
  };
  visit(workspace.tree);
  for (const request of Object.values(workspace.requests)) {
    if (!seen.has(request.id)) {
      seen.add(request.id);
      ordered.push(request);
    }
  }
  return ordered;
}

export interface BatchRequestResult {
  requestId: string;
  name: string;
  method: HttpMethod;
  url: string;
  unresolved: string[];
  ok: boolean;
  status: number | null;
  statusText: string;
  durationMs: number | null;
  size: number | null;
  mimeType: string;
  error: string | null;
  startedAt: number;
  finishedAt: number;
}

export interface BatchRunOptions {
  concurrency?: number;
  resolveVariables?: boolean;
  onProgress?: (completed: number, total: number, result: BatchRequestResult) => void;
  now?: () => number;
  /** Effective network defaults applied to every batch request. */
  network?: Partial<NetworkSettings>;
}

export async function runBatchRequests(
  workspace: Workspace,
  requestIds: readonly string[],
  sender: (wire: WireRequest) => Promise<WireResult>,
  options: BatchRunOptions = {},
): Promise<BatchRequestResult[]> {
  const nowFn = options.now ?? (() => Date.now());
  const requested = Math.floor(options.concurrency ?? 3);
  const concurrency = Math.max(1, Math.min(8, Number.isFinite(requested) && requested > 0 ? requested : 1));
  const items = requestIds
    .map((id) => workspace.requests[id])
    .filter((request): request is ApiRequest => Boolean(request));
  const results = new Array<BatchRequestResult>(items.length);
  let nextIndex = 0;
  let completed = 0;

  const base = (
    request: ApiRequest,
    url: string,
    unresolved: string[],
    startedAt: number,
    finishedAt: number,
  ): Omit<BatchRequestResult, 'ok' | 'status' | 'statusText' | 'durationMs' | 'size' | 'mimeType' | 'error'> => ({
    requestId: request.id,
    name: request.name,
    method: request.method,
    url,
    unresolved,
    startedAt,
    finishedAt,
  });

  const runOne = async (request: ApiRequest): Promise<BatchRequestResult> => {
    const prepared = prepareRequest(request, workspace, {
      resolveVariables: options.resolveVariables ?? true,
      network: options.network,
    });
    if (prepared.sendError) {
      const ts = nowFn();
      return {
        ...base(request, prepared.request.url, prepared.unresolved, ts, ts),
        ok: false,
        status: null,
        statusText: '',
        durationMs: null,
        size: null,
        mimeType: '',
        error: prepared.sendError,
      };
    }
    const startedAt = nowFn();
    try {
      const result = await sender(prepared.request);
      const finishedAt = nowFn();
      if (result.ok) {
        return {
          ...base(request, prepared.request.url, prepared.unresolved, startedAt, finishedAt),
          ok: true,
          status: result.status,
          statusText: result.statusText,
          durationMs: result.durationMs,
          size: result.size,
          mimeType: result.mimeType,
          error: null,
        };
      }
      return {
        ...base(request, prepared.request.url, prepared.unresolved, startedAt, finishedAt),
        ok: false,
        status: null,
        statusText: '',
        durationMs: null,
        size: null,
        mimeType: '',
        error: result.error,
      };
    } catch (error) {
      const finishedAt = nowFn();
      return {
        ...base(request, prepared.request.url, prepared.unresolved, startedAt, finishedAt),
        ok: false,
        status: null,
        statusText: '',
        durationMs: null,
        size: null,
        mimeType: '',
        error: error instanceof Error ? error.message : String(error),
      };
    }
  };

  const worker = async (): Promise<void> => {
    while (nextIndex < items.length) {
      const index = nextIndex;
      nextIndex += 1;
      const result = await runOne(items[index]);
      results[index] = result;
      completed += 1;
      options.onProgress?.(completed, items.length, result);
    }
  };

  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, () => worker()));
  return results;
}
