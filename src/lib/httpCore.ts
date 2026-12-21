import type { ResponseBodyKind, WireFailure, WireRequest, WireResult, WireSuccess } from '../types';
import { DEFAULT_TIMEOUT_MS, MAX_RESPONSE_BYTES } from './request';

export function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const clean = base64.includes(',') ? base64.slice(base64.indexOf(',') + 1) : base64;
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function failure(error: string, errorKind: WireFailure['errorKind']): WireFailure {
  return { ok: false, error, errorKind };
}

function isTextualMime(mime: string): boolean {
  if (mime === '') return true;
  if (mime.startsWith('text/')) return true;
  return (
    mime.includes('json') ||
    mime.includes('xml') ||
    mime.includes('javascript') ||
    mime.includes('ecmascript') ||
    mime.includes('x-www-form-urlencoded') ||
    mime.includes('graphql') ||
    mime.includes('yaml') ||
    mime.includes('csv') ||
    mime === 'application/xhtml+xml'
  );
}

function sniffLooksTextual(bytes: Uint8Array): boolean {
  const limit = Math.min(bytes.length, 1024);
  for (let i = 0; i < limit; i++) {
    if (bytes[i] === 0) return false;
  }
  return true;
}

function decodeText(bytes: Uint8Array, charset: string | null): string {
  const candidates = [charset, 'utf-8'].filter((item): item is string => Boolean(item));
  for (const encoding of candidates) {
    try {
      return new TextDecoder(encoding).decode(bytes);
    } catch {
      // try next candidate
    }
  }
  return new TextDecoder('utf-8').decode(bytes);
}

/**
 * Executes an HTTP request with fetch and returns a structured result that can
 * cross the extension message boundary. Used by the background service worker
 * and as a direct fallback when the UI runs outside an extension context.
 */
export async function handleHttpRequest(wire: WireRequest): Promise<WireResult> {
  const started = typeof performance !== 'undefined' ? performance.now() : Date.now();

  try {
    const parsed = new URL(wire.url);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return failure(`不支持的协议 "${parsed.protocol}"，仅支持 http 与 https。`, 'invalid-url');
    }
  } catch {
    return failure(`无效的请求 URL：${wire.url || '（空）'}`, 'invalid-url');
  }

  const controller = new AbortController();
  let timedOut = false;
  const timeoutMs = wire.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const maxResponseBytes = Math.max(
    1024,
    Math.min(wire.maxResponseBytes ?? MAX_RESPONSE_BYTES, 64 * 1024 * 1024),
  );
  const timeoutId = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);

  try {
    const headers = new Headers();
    for (const [key, value] of wire.headers) {
      try {
        headers.append(key, value);
      } catch {
        // Ignore header names/values that the browser considers invalid.
      }
    }

    let body: BodyInit | undefined;
    if (wire.body.kind === 'text') {
      body = wire.body.text;
    } else if (wire.body.kind === 'binary') {
      const bytes = base64ToBytes(wire.body.base64);
      body = new Blob([bytes], { type: wire.body.mimeType || 'application/octet-stream' });
    } else if (wire.body.kind === 'formdata') {
      // fetch must generate the multipart boundary itself.
      for (const name of [...headers.keys()]) {
        if (name.toLowerCase() === 'content-type') headers.delete(name);
      }
      const form = new FormData();
      for (const entry of wire.body.entries) {
        if (entry.kind === 'text') {
          form.append(entry.key, entry.value);
        } else if (entry.base64 !== undefined) {
          const bytes = base64ToBytes(entry.base64);
          form.append(entry.key, new Blob([bytes], { type: entry.mimeType }), entry.fileName || 'file');
        }
      }
      body = form;
    }

    const response = await fetch(wire.url, {
      method: wire.method,
      headers,
      body,
      redirect: wire.followRedirects === false ? 'manual' : 'follow',
      signal: controller.signal,
      credentials: 'omit',
      cache: 'no-store',
      referrerPolicy: 'no-referrer',
    });

    const opaqueRedirect = response.type === 'opaqueredirect';
    const rawContentType = opaqueRedirect ? '' : response.headers.get('content-type') ?? '';
    const mimeType = rawContentType.split(';')[0].trim().toLowerCase() || 'application/octet-stream';
    const charsetMatch = /charset\s*=\s*"?([^";\s]+)"?/i.exec(rawContentType);

    let bytes = new Uint8Array(0);
    let truncated = false;

    if (response.body) {
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let captured = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value || value.byteLength === 0) continue;
        if (captured + value.byteLength > maxResponseBytes) {
          const remaining = maxResponseBytes - captured;
          if (remaining > 0) chunks.push(value.slice(0, remaining));
          captured += Math.max(remaining, 0);
          truncated = true;
          await reader.cancel().catch(() => undefined);
          break;
        }
        chunks.push(value);
        captured += value.byteLength;
      }
      bytes = new Uint8Array(captured);
      let offset = 0;
      for (const chunk of chunks) {
        bytes.set(chunk, offset);
        offset += chunk.byteLength;
      }
    }

    const headersList: [string, string][] = [];
    if (!opaqueRedirect) response.headers.forEach((value, key) => headersList.push([key, value]));

    let bodyKind: ResponseBodyKind = 'empty';
    let text: string | undefined;
    let base64: string | undefined;

    if (bytes.byteLength > 0) {
      if (mimeType.startsWith('image/')) {
        bodyKind = 'image';
        base64 = bytesToBase64(bytes);
      } else if (mimeType.includes('json') || mimeType.endsWith('+json')) {
        bodyKind = 'json';
        text = decodeText(bytes, charsetMatch?.[1] ?? null);
      } else if (isTextualMime(mimeType) || sniffLooksTextual(bytes)) {
        bodyKind = 'text';
        text = decodeText(bytes, charsetMatch?.[1] ?? null);
      } else {
        bodyKind = 'binary';
        base64 = bytesToBase64(bytes);
      }
    }

    const durationMs = Math.max(0, Math.round((typeof performance !== 'undefined' ? performance.now() : Date.now()) - started));

    const success: WireSuccess = {
      ok: true,
      status: opaqueRedirect ? 302 : response.status,
      statusText: opaqueRedirect ? 'Redirect (not followed)' : response.statusText,
      headers: headersList,
      durationMs,
      size: bytes.byteLength,
      truncated,
      bodyKind,
      mimeType,
      text,
      base64,
      finalUrl: response.url || wire.url,
    };
    return success;
  } catch (error) {
    if (timedOut) {
      return failure(`请求超时（${Math.round(timeoutMs / 1000)} 秒）`, 'timeout');
    }
    const message = error instanceof Error ? error.message : String(error);
    if (error instanceof TypeError) {
      return failure(
        `网络请求失败：${message || 'Failed to fetch'}。请检查 URL、网络连通性、目标服务器状态或 TLS 证书。`,
        'network',
      );
    }
    return failure(message || '未知错误', 'unknown');
  } finally {
    clearTimeout(timeoutId);
  }
}
