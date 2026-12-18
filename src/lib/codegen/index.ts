import type { ApiRequest, Workspace } from '../../types';
import { prepareRequest } from '../request';

export interface CodegenContext {
  request: ApiRequest;
  workspace: Workspace;
  /** Resolve `{{variables}}` with the active environment before generating. */
  resolveVariables: boolean;
  /**
   * Replace literal auth credentials with bullets in the generated snippet.
   * `{{variable}}` placeholders are preserved so the reader still sees which
   * variable to configure. Used for Markdown docs which are meant to be shared.
   */
  maskSecrets?: boolean;
}

/**
 * A code generator turns an ApiRequest into an equivalent snippet.
 * Add new generators here (JavaScript fetch, Python requests, Go, …) and the
 * UI will pick them up automatically.
 */
export interface CodeGenerator {
  id: string;
  label: string;
  /** Human readable language name shown in the UI. */
  language: string;
  /** CodeMirror language id used for highlighting: 'shell' | 'javascript' | … */
  highlight: 'shell' | 'javascript' | 'plain';
  generate: (ctx: CodegenContext) => string;
}

/** POSIX single-quote escaping. Newlines are safe inside single quotes. */
export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

const SECRET_MASK = '••••••••';
const PLACEHOLDER_RE = /\{\{[^{}]+\}\}/;
/** Header names that commonly carry credentials and should be hidden in shared docs. */
const SENSITIVE_HEADER_RE = /^(authorization|proxy-authorization|cookie|set-cookie)$|(^|[-_])(api[-_]?key|access[-_]?token|auth[-_]?token|secret|token|password)($|[-_])/i;

/** True when a header name commonly carries credentials (Authorization, X-API-Key, Cookie, …). */
export function isSensitiveHeaderName(name: string): boolean {
  return SENSITIVE_HEADER_RE.test(name.trim());
}

function hasPlaceholder(value: string): boolean {
  return PLACEHOLDER_RE.test(value);
}

function maskUnlessPlaceholder(value: string): string {
  return hasPlaceholder(value) ? value : SECRET_MASK;
}

function maskAuthorizationValue(value: string): string {
  if (hasPlaceholder(value)) return value;
  const space = value.indexOf(' ');
  return space > 0 ? `${value.slice(0, space)} ${SECRET_MASK}` : SECRET_MASK;
}

function decodePart(part: string): string {
  try {
    return decodeURIComponent(part.replace(/\+/g, ' '));
  } catch {
    return part;
  }
}

function maskQueryParam(url: string, key: string, maskValue: (value: string) => string): string {
  const question = url.indexOf('?');
  if (question === -1) return url;
  const hash = url.indexOf('#', question);
  const query = hash === -1 ? url.slice(question + 1) : url.slice(question + 1, hash);
  const suffix = hash === -1 ? '' : url.slice(hash);
  const masked = query
    .split('&')
    .map((segment) => {
      const eq = segment.indexOf('=');
      const rawKey = eq === -1 ? segment : segment.slice(0, eq);
      if (decodePart(rawKey) !== key) return segment;
      const rawValue = eq === -1 ? '' : segment.slice(eq + 1);
      return `${rawKey}=${maskValue(decodePart(rawValue))}`;
    })
    .join('&');
  return `${url.slice(0, question + 1)}${masked}${suffix}`;
}

export const curlGenerator: CodeGenerator = {
  id: 'curl',
  label: 'cURL',
  language: 'Bash / cURL',
  highlight: 'shell',
  generate({ request, workspace, resolveVariables, maskSecrets = false }): string {
    const prepared = prepareRequest(request, workspace, { resolveVariables });
    const wire = prepared.request;
    const auth = request.auth;
    const apiKeyHeader =
      auth.type === 'apikey' && auth.apiKeyIn === 'header' ? auth.apiKeyKey.trim().toLowerCase() : '';

    let visibleUrl = wire.url;
    if (maskSecrets && auth.type === 'apikey' && auth.apiKeyIn === 'query') {
      const keyName = auth.apiKeyKey.trim();
      if (keyName !== '') visibleUrl = maskQueryParam(visibleUrl, keyName, maskUnlessPlaceholder);
    }

    const parts: string[] = [`--request ${wire.method}`, `--url ${shellQuote(visibleUrl)}`];

    if (prepared.curlBasicAuth) {
      const username = maskSecrets ? maskUnlessPlaceholder(prepared.curlBasicAuth.username) : prepared.curlBasicAuth.username;
      const password = maskSecrets ? maskUnlessPlaceholder(prepared.curlBasicAuth.password) : prepared.curlBasicAuth.password;
      parts.push(`--user ${shellQuote(`${username}:${password}`)}`);
    }

    for (const [key, value] of wire.headers) {
      let visibleValue = value;
      if (maskSecrets) {
        const lower = key.toLowerCase();
        if (lower === 'authorization' || lower === 'proxy-authorization') {
          visibleValue = maskAuthorizationValue(value);
        } else if ((apiKeyHeader !== '' && lower === apiKeyHeader) || isSensitiveHeaderName(key)) {
          visibleValue = maskUnlessPlaceholder(value);
        }
      }
      parts.push(`--header ${shellQuote(`${key}: ${visibleValue}`)}`);
    }

    const body = wire.body;
    if (body.kind === 'text') {
      parts.push(`--data-raw ${shellQuote(body.text)}`);
    } else if (body.kind === 'formdata') {
      for (const entry of body.entries) {
        if (entry.kind === 'text') {
          parts.push(`--form ${shellQuote(`${entry.key}=${entry.value}`)}`);
        } else {
          parts.push(`--form ${shellQuote(`${entry.key}=@${entry.fileName};type=${entry.mimeType}`)}`);
        }
      }
    } else if (body.kind === 'binary') {
      parts.push(`--data-binary ${shellQuote(`@${body.fileName || 'file'}`)}`);
    }

    return [
      'curl ' + parts[0] + (parts.length > 1 ? ' \\' : ''),
      ...parts.slice(1).map((part, index) => `  ${part}${index < parts.length - 2 ? ' \\' : ''}`),
    ].join('\n');
  },
};

export const codeGenerators: CodeGenerator[] = [curlGenerator];

export function getCodeGenerator(id: string): CodeGenerator {
  return codeGenerators.find((generator) => generator.id === id) ?? codeGenerators[0];
}
