import type { Completion, CompletionContext, CompletionResult, CompletionSource } from '@codemirror/autocomplete';
import type { EditorView } from '@codemirror/view';
import type { WireResult } from '../types';

export type JsonHintSource = 'response' | 'document' | 'common';

export interface JsonKeyHint {
  name: string;
  type?: string;
  source: JsonHintSource;
}

export const COMMON_JSON_KEYS: JsonKeyHint[] = [
  { name: 'id', type: 'string | number', source: 'common' },
  { name: 'name', type: 'string', source: 'common' },
  { name: 'title', type: 'string', source: 'common' },
  { name: 'type', type: 'string', source: 'common' },
  { name: 'status', type: 'string', source: 'common' },
  { name: 'data', type: 'object | array', source: 'common' },
  { name: 'message', type: 'string', source: 'common' },
  { name: 'code', type: 'number', source: 'common' },
  { name: 'page', type: 'number', source: 'common' },
  { name: 'pageSize', type: 'number', source: 'common' },
  { name: 'total', type: 'number', source: 'common' },
  { name: 'items', type: 'array', source: 'common' },
  { name: 'createdAt', type: 'string', source: 'common' },
  { name: 'updatedAt', type: 'string', source: 'common' },
];

function jsonTypeOf(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  if (typeof value === 'object') return 'object';
  return typeof value;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/** Breadth-first key extraction: shallow keys appear first, nested keys are included. */
export function collectJsonKeyHints(
  value: unknown,
  source: JsonHintSource,
  options: { maxDepth?: number; maxKeys?: number } = {},
): JsonKeyHint[] {
  const maxDepth = options.maxDepth ?? 4;
  const maxKeys = options.maxKeys ?? 120;
  const hints = new Map<string, JsonKeyHint>();
  const queue: { value: unknown; depth: number }[] = [{ value, depth: 0 }];

  while (queue.length > 0 && hints.size < maxKeys) {
    const current = queue.shift()!;
    const node = current.value;
    if (Array.isArray(node)) {
      for (const entry of node) {
        if (entry !== null && typeof entry === 'object') {
          queue.push({ value: entry, depth: current.depth });
          break;
        }
      }
      continue;
    }
    if (!isRecord(node)) continue;
    for (const [key, child] of Object.entries(node)) {
      if (!hints.has(key) && hints.size < maxKeys) {
        hints.set(key, { name: key, type: jsonTypeOf(child), source });
      }
      if (current.depth < maxDepth && child !== null && typeof child === 'object') {
        if (Array.isArray(child)) {
          const first = child.find((entry) => entry !== null && typeof entry === 'object');
          if (first !== undefined) queue.push({ value: first, depth: current.depth + 1 });
        } else {
          queue.push({ value: child, depth: current.depth + 1 });
        }
      }
    }
  }
  return [...hints.values()];
}

/** Key hints inferred from the last JSON response, used as extra completions in the request body. */
export function extractResponseKeyHints(response: WireResult | null): JsonKeyHint[] {
  if (!response || !response.ok || !response.text) return [];
  const isJson = response.bodyKind === 'json' || /json/i.test(response.mimeType);
  if (!isJson) return [];
  try {
    return collectJsonKeyHints(JSON.parse(response.text), 'response');
  } catch {
    return [];
  }
}

/** Loose key extraction for incomplete JSON that does not parse yet (`"key":`). */
function looseDocumentKeyHints(doc: string): JsonKeyHint[] {
  const hints = new Map<string, JsonKeyHint>();
  const re = /"((?:[^"\\]|\\.)*)"\s*:/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(doc)) !== null && hints.size < 80) {
    let name = match[1];
    try {
      name = JSON.parse(`"${match[1]}"`) as string;
    } catch {
      // keep raw text when the escape sequence is malformed
    }
    if (name && !hints.has(name)) hints.set(name, { name, source: 'document' });
  }
  return [...hints.values()];
}

export function documentKeyHints(doc: string): JsonKeyHint[] {
  if (!doc.trim()) return [];
  try {
    return collectJsonKeyHints(JSON.parse(doc), 'document', { maxKeys: 80 });
  } catch {
    return looseDocumentKeyHints(doc);
  }
}

/* ------------------------------------------------------------------ */
/* Lightweight JSON context analysis                                   */
/* ------------------------------------------------------------------ */

type ObjectState = 'objectKeyOrEnd' | 'objectColon' | 'objectValue' | 'objectCommaOrEnd';
type ArrayState = 'arrayValueOrEnd' | 'arrayCommaOrEnd';
type Frame = { type: 'object'; state: ObjectState } | { type: 'array'; state: ArrayState };

export interface JsonContext {
  kind: 'key' | 'value' | 'unknown';
  inString: boolean;
  wordFrom: number;
  word: string;
  container: 'object' | 'array' | 'top';
}

/**
 * Scans JSON text up to `pos` and reports whether the cursor is at a property
 * key position or a value position. Tolerant of incomplete/invalid input.
 */
export function analyzeJsonContext(doc: string, pos: number): JsonContext {
  const limit = Math.min(pos, doc.length);
  const len = doc.length;
  const stack: Frame[] = [];
  let top: 'value' | 'done' = 'value';
  let i = 0;

  const container = (): 'object' | 'array' | 'top' => (stack.length === 0 ? 'top' : stack[stack.length - 1].type);

  const completeValue = () => {
    if (stack.length === 0) {
      top = 'done';
      return;
    }
    const frame = stack[stack.length - 1];
    if (frame.type === 'object') {
      frame.state = 'objectCommaOrEnd';
    } else {
      frame.state = 'arrayCommaOrEnd';
    }
  };

  const consumeString = () => {
    if (stack.length === 0) {
      top = 'done';
      return;
    }
    const frame = stack[stack.length - 1];
    if (frame.type === 'object') {
      if (frame.state === 'objectKeyOrEnd') frame.state = 'objectColon';
      else frame.state = 'objectCommaOrEnd';
    } else {
      frame.state = 'arrayCommaOrEnd';
    }
  };

  const consumePrimitive = () => {
    if (stack.length === 0) {
      top = 'done';
      return;
    }
    const frame = stack[stack.length - 1];
    if (frame.type === 'object') {
      if (frame.state === 'objectColon') frame.state = 'objectValue';
      else frame.state = 'objectCommaOrEnd';
    } else {
      frame.state = 'arrayCommaOrEnd';
    }
  };

  while (i < limit) {
    const ch = doc[i];

    if (ch === '"') {
      let j = i + 1;
      let closed = false;
      while (j < len) {
        if (doc[j] === '\\') {
          j += 2;
          continue;
        }
        if (doc[j] === '"') {
          closed = true;
          break;
        }
        j++;
      }
      // Cursor is inside this string (including right before its closing quote).
      if (!closed || limit <= j) {
        const frame = stack[stack.length - 1];
        let kind: JsonContext['kind'] = 'unknown';
        if (frame?.type === 'object') {
          if (frame.state === 'objectKeyOrEnd') kind = 'key';
          else if (frame.state === 'objectValue') kind = 'value';
        } else if (frame?.type === 'array') {
          if (frame.state === 'arrayValueOrEnd') kind = 'value';
        } else if (top === 'value') {
          kind = 'value';
        }
        return {
          kind,
          inString: true,
          wordFrom: i + 1,
          word: doc.slice(i + 1, limit),
          container: container(),
        };
      }
      consumeString();
      i = j + 1;
      continue;
    }

    if (ch === '{') {
      stack.push({ type: 'object', state: 'objectKeyOrEnd' });
      i++;
      continue;
    }
    if (ch === '[') {
      stack.push({ type: 'array', state: 'arrayValueOrEnd' });
      i++;
      continue;
    }
    if (ch === '}' || ch === ']') {
      const frame = stack.pop();
      if (frame) {
        if (frame.type === 'object' && top === 'value') top = 'done';
        completeValue();
      }
      i++;
      continue;
    }
    if (ch === ':') {
      const frame = stack[stack.length - 1];
      if (frame?.type === 'object') frame.state = 'objectValue';
      i++;
      continue;
    }
    if (ch === ',') {
      const frame = stack[stack.length - 1];
      if (frame?.type === 'object') frame.state = 'objectKeyOrEnd';
      else if (frame?.type === 'array') frame.state = 'arrayValueOrEnd';
      i++;
      continue;
    }
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if (ch === ']' || ch === '}') {
      i++;
      continue;
    }

    // Primitive token (number / true / false / null / invalid bare word).
    let j = i;
    while (j < limit) {
      const c = doc[j];
      if (/[\s,}\]:{["]/.test(c)) break;
      j++;
    }
    if (j === i) {
      i++;
      continue;
    }
    // A bare token that touches the cursor is a primitive being typed
    // (`true`, `null`, a number, or an unfinished word): report the expected
    // slot so value completions can open with the token as their prefix.
    if (j === limit) {
      const activeFrame = stack[stack.length - 1];
      let pendingKind: JsonContext['kind'] = 'unknown';
      if (!activeFrame) {
        if (top === 'value') pendingKind = 'value';
      } else if (activeFrame.type === 'object') {
        if (activeFrame.state === 'objectKeyOrEnd') pendingKind = 'key';
        else if (activeFrame.state === 'objectValue') pendingKind = 'value';
      } else if (activeFrame.state === 'arrayValueOrEnd') {
        pendingKind = 'value';
      }
      return {
        kind: pendingKind,
        inString: false,
        wordFrom: i,
        word: doc.slice(i, limit),
        container: container(),
      };
    }
    consumePrimitive();
    i = j;
  }

  // Cursor is outside any string.
  const frame = stack[stack.length - 1];
  let kind: JsonContext['kind'] = 'unknown';
  if (!frame) {
    if (top === 'value') kind = 'value';
  } else if (frame.type === 'object') {
    if (frame.state === 'objectKeyOrEnd') kind = 'key';
    else if (frame.state === 'objectValue') kind = 'value';
  } else if (frame.state === 'arrayValueOrEnd') {
    kind = 'value';
  }

  let wordFrom = limit;
  if (kind === 'key' || kind === 'value') {
    while (wordFrom > 0 && /[\w$\-.]/.test(doc[wordFrom - 1])) wordFrom--;
  }
  return {
    kind,
    inString: false,
    wordFrom,
    word: doc.slice(wordFrom, limit),
    container: container(),
  };
}

/* ------------------------------------------------------------------ */
/* CodeMirror completion source                                        */
/* ------------------------------------------------------------------ */

const SOURCE_LABEL: Record<JsonHintSource, string> = {
  response: '响应字段',
  document: '当前文档',
  common: '常用字段',
};

function keyApplyInsideString(view: EditorView, completion: Completion, from: number, to: number): void {
  const after = view.state.sliceDoc(to, Math.min(to + 1, view.state.doc.length));
  if (after === '"') {
    const insert = `${completion.label}": `;
    view.dispatch({
      changes: { from, to: to + 1, insert },
      selection: { anchor: from + insert.length },
    });
  } else {
    view.dispatch({
      changes: { from, to, insert: completion.label },
      selection: { anchor: from + completion.label.length },
    });
  }
}

function mergeKeyHints(primary: JsonKeyHint[], doc: string): JsonKeyHint[] {
  const merged = new Map<string, JsonKeyHint>();
  for (const hint of primary) if (!merged.has(hint.name)) merged.set(hint.name, hint);
  for (const hint of documentKeyHints(doc)) if (!merged.has(hint.name)) merged.set(hint.name, hint);
  for (const hint of COMMON_JSON_KEYS) if (!merged.has(hint.name)) merged.set(hint.name, hint);
  return [...merged.values()];
}

/**
 * JSON completion source:
 *  - property key positions: keys from the latest JSON response, the current
 *    document and a small set of common API field names
 *  - value positions: true / false / null
 * Accepting a key completion also inserts the colon and consumes the auto-closed quote.
 */
export function createJsonCompletionSource(getResponseHints: () => JsonKeyHint[]): CompletionSource {
  return (context: CompletionContext): CompletionResult | null => {
    const doc = context.state.doc.toString();
    const ctx = analyzeJsonContext(doc, context.pos);
    if (ctx.kind === 'unknown') return null;

    if (ctx.kind === 'key') {
      const hints = mergeKeyHints(getResponseHints(), doc);
      return {
        from: ctx.wordFrom,
        options: hints.map((hint) => ({
          label: hint.name,
          detail: `${SOURCE_LABEL[hint.source]}${hint.type ? ` · ${hint.type}` : ''}`,
          type: 'property',
          boost: hint.source === 'response' ? 10 : hint.source === 'document' ? 5 : 0,
          apply: ctx.inString ? keyApplyInsideString : `"${hint.name}": `,
        })),
        validFor: ctx.inString ? /^[^"]*$/ : /^[\w$\-]*$/,
      };
    }

    return {
      from: ctx.wordFrom,
      options: [
        { label: 'true', type: 'keyword', detail: '布尔值', boost: 3 },
        { label: 'false', type: 'keyword', detail: '布尔值', boost: 2 },
        { label: 'null', type: 'keyword', detail: '空值', boost: 1 },
      ],
      validFor: /^[\w$\-]*$/,
    };
  };
}
