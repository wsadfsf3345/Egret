import type { ApiRequest, WireRequest } from '../../types';
import { prepareRequest, type PreparedRequest } from '../request';
import { DEFAULT_APP_SETTINGS } from '../settings';
import type { CodegenContext } from './types';

const SECRET_MASK = '••••••••';
const PLACEHOLDER_RE = /\{\{[^{}]+\}\}/;
/** Header names that commonly carry credentials and should be hidden in shared docs. */
const SENSITIVE_HEADER_RE =
  /^(authorization|proxy-authorization|cookie|set-cookie)$|(^|[-_])(api[-_]?key|access[-_]?token|auth[-_]?token|secret|token|password)($|[-_])/i;

/** True when a header name commonly carries credentials (Authorization, X-API-Key, Cookie, …). */
export function isSensitiveHeaderName(name: string): boolean {
  return SENSITIVE_HEADER_RE.test(name.trim());
}

export function hasPlaceholder(value: string): boolean {
  return PLACEHOLDER_RE.test(value);
}

export function maskUnlessPlaceholder(value: string): string {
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

export interface VisibleRequest {
  prepared: PreparedRequest;
  wire: WireRequest;
  /** Only present when Basic auth could not be resolved into a header (unresolved variables). */
  basicAuth: { username: string; password: string } | null;
}

/**
 * Runs the shared request preparation and applies optional secret masking so
 * every generator renders the same URL, headers, auth and body as the sender.
 */
export function resolveVisibleRequest(ctx: CodegenContext): VisibleRequest {
  const prepared = prepareRequest(ctx.request, ctx.workspace, {
    resolveVariables: ctx.resolveVariables,
    network: ctx.network,
  });
  const wire = prepared.request;
  const mask = ctx.maskSecrets === true;
  let basicAuth: VisibleRequest['basicAuth'] = null;
  if (prepared.curlBasicAuth) {
    basicAuth = mask
      ? {
          username: maskUnlessPlaceholder(prepared.curlBasicAuth.username),
          password: maskUnlessPlaceholder(prepared.curlBasicAuth.password),
        }
      : prepared.curlBasicAuth;
  }
  if (!mask) return { prepared, wire, basicAuth };

  const auth = ctx.request.auth;
  const apiKeyHeader = auth.type === 'apikey' && auth.apiKeyIn === 'header' ? auth.apiKeyKey.trim().toLowerCase() : '';
  let visibleUrl = wire.url;
  if (auth.type === 'apikey' && auth.apiKeyIn === 'query') {
    const keyName = auth.apiKeyKey.trim();
    if (keyName !== '') visibleUrl = maskQueryParam(visibleUrl, keyName, maskUnlessPlaceholder);
  }
  const headers = wire.headers.map(([key, value]): [string, string] => {
    const lower = key.toLowerCase();
    if (lower === 'authorization' || lower === 'proxy-authorization') {
      return [key, maskAuthorizationValue(value)];
    }
    if ((apiKeyHeader !== '' && lower === apiKeyHeader) || isSensitiveHeaderName(key)) {
      return [key, maskUnlessPlaceholder(value)];
    }
    return [key, value];
  });
  return { prepared, wire: { ...wire, url: visibleUrl, headers }, basicAuth };
}

export function headerValue(wire: WireRequest, name: string): string | undefined {
  const lower = name.toLowerCase();
  return wire.headers.find(([key]) => key.toLowerCase() === lower)?.[1];
}

export function timeoutMsOf(wire: WireRequest): number {
  return wire.timeoutMs && Number.isFinite(wire.timeoutMs) && wire.timeoutMs > 0 ? wire.timeoutMs : 60_000;
}

export function timeoutSecondsOf(wire: WireRequest): number {
  const seconds = timeoutMsOf(wire) / 1000;
  return Math.round(seconds * 1000) / 1000;
}

export function followsRedirects(wire: WireRequest): boolean {
  return wire.followRedirects !== false;
}

/** True when the effective timeout matches the application default. */
export function hasCustomTimeout(wire: WireRequest): boolean {
  return timeoutMsOf(wire) !== DEFAULT_APP_SETTINGS.network.timeoutMs;
}

/** True when the effective redirect policy differs from the application default. */
export function hasCustomRedirectPolicy(wire: WireRequest): boolean {
  return followsRedirects(wire) !== DEFAULT_APP_SETTINGS.network.followRedirects;
}

/** JSON/JS string literal (also valid as a Python string literal for common input). */
export function jsString(value: string): string {
  return JSON.stringify(value);
}

export function pythonString(value: string): string {
  return JSON.stringify(value);
}

/** Java string literal with control characters escaped. */
export function javaString(value: string): string {
  return JSON.stringify(value);
}

/** C string literal; leaves UTF-8 text readable and escapes ASCII control chars as octal. */
export function cString(value: string): string {
  let out = '"';
  for (const ch of value) {
    const code = ch.codePointAt(0) ?? 0;
    if (ch === '"') out += '\\"';
    else if (ch === '\\') out += '\\\\';
    else if (ch === '\n') out += '\\n';
    else if (ch === '\r') out += '\\r';
    else if (ch === '\t') out += '\\t';
    else if (code < 0x20 || code === 0x7f) out += `\\${code.toString(8).padStart(3, '0')}`;
    else out += ch;
  }
  return `${out}"`;
}

/** Escapes text embedded inside a quoted multipart header value (filename/name). */
export function quoteForHeader(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\r/g, '').replace(/\n/g, ' ');
}

export function uniqueFileName(request: ApiRequest): string {
  const fromBody = request.body.binary?.fileName;
  return fromBody && fromBody.trim() !== '' ? fromBody.trim() : 'file';
}
