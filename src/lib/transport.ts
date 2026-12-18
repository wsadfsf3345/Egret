import type { WireRequest, WireResult } from '../types';
import { handleHttpRequest } from './httpCore';

/**
 * Sends a prepared request through the background service worker when running
 * as an extension. Outside an extension (Vite dev preview) it falls back to a
 * direct fetch — subject to the page's CORS rules.
 */
export async function sendWireRequest(wire: WireRequest): Promise<WireResult> {
  const runtime = typeof chrome !== 'undefined' ? chrome.runtime : undefined;
  if (runtime?.id && typeof runtime.sendMessage === 'function') {
    try {
      const response: unknown = await runtime.sendMessage({ type: 'EGRET_HTTP', payload: wire });
      if (!response || typeof response !== 'object') {
        return {
          ok: false,
          error: '扩展后台服务没有响应。请到浏览器扩展管理页重新加载 Egret API Studio。',
          errorKind: 'unknown',
        };
      }
      return response as WireResult;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { ok: false, error: `无法连接扩展后台服务：${message}`, errorKind: 'unknown' };
    }
  }
  return handleHttpRequest(wire);
}
