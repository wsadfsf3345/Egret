import { handleHttpRequest } from './lib/httpCore';
import type { WireRequest, WireResult } from './types';

/** Clicking the toolbar icon opens the full-page studio in a new tab. */
chrome.action.onClicked.addListener(() => {
  void chrome.tabs.create({ url: chrome.runtime.getURL('index.html') });
});

chrome.runtime.onInstalled.addListener(() => {
  // Storage is created lazily by the UI; nothing to migrate yet.
});

chrome.runtime.onMessage.addListener((message: unknown, _sender, sendResponse) => {
  if (!message || typeof message !== 'object') return undefined;
  const payload = message as { type?: string; payload?: WireRequest };
  if (payload.type !== 'EGRET_HTTP') return undefined;
  if (!payload.payload) {
    sendResponse({ ok: false, error: '无效的请求负载', errorKind: 'unknown' } satisfies WireResult);
    return false;
  }
  handleHttpRequest(payload.payload)
    .then((result) => sendResponse(result))
    .catch((error: unknown) => {
      sendResponse({
        ok: false,
        error: error instanceof Error ? error.message : String(error),
        errorKind: 'unknown',
      } satisfies WireResult);
    });
  return true; // keep the message channel open for the async response
});
