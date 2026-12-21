/** Local storage inspection and reset helpers for the advanced storage panel. */

export type StorageScope = 'extension' | 'page';

export interface StorageEntry {
  scope: StorageScope;
  key: string;
  label: string;
  bytes: number;
}

export interface StorageUsage {
  /** True when the extension `chrome.storage.local` area is available. */
  extensionAvailable: boolean;
  totalBytes: number;
  extensionBytes: number;
  pageBytes: number;
  /** Chrome's reference quota. The extension requests `unlimitedStorage`. */
  quotaBytes: number | null;
  entries: StorageEntry[];
  measuredAt: number;
}

interface ChromeLocalArea {
  get(keys: null): Promise<Record<string, unknown>>;
  clear(): Promise<void>;
  getBytesInUse?(keys: null): Promise<number>;
  QUOTA_BYTES?: number;
}

const KEY_LABELS: Record<string, string> = {
  'egret-api-studio-v1': '工作区、请求、环境、调用历史、主题与设置',
  'egret-layout-explorer': '资源管理器宽度布局',
  'egret-layout-editors-horizontal': '主区域左右拆分布局',
  'egret-layout-editors-vertical': '主区域上下拆分布局',
};

function getChromeLocalArea(): ChromeLocalArea | null {
  if (typeof chrome === 'undefined') return null;
  const local = chrome.storage?.local as unknown as ChromeLocalArea | undefined;
  if (!local || typeof local.get !== 'function') return null;
  return local;
}

function getLocalStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function getSessionStorage(): Storage | null {
  if (typeof window === 'undefined') return null;
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

function byteLength(value: unknown): number {
  try {
    const text = typeof value === 'string' ? value : JSON.stringify(value);
    return new TextEncoder().encode(text ?? '').byteLength;
  } catch {
    return 0;
  }
}

export function describeStorageKey(key: string, scope: StorageScope): string {
  const known = KEY_LABELS[key];
  if (known) return known;
  if (key.startsWith('react-resizable-panels:')) return '可拖拽面板布局';
  if (key.startsWith('egret-')) return 'Egret 本地数据';
  return scope === 'extension' ? '扩展存储项' : '页面存储项';
}

export function measureStorageEntries(
  record: Record<string, unknown>,
  scope: StorageScope,
): StorageEntry[] {
  return Object.entries(record)
    .map(([key, value]) => ({
      scope,
      key,
      label: describeStorageKey(key, scope),
      bytes: byteLength(value),
    }))
    .sort((a, b) => b.bytes - a.bytes || a.key.localeCompare(b.key));
}

/** Collects a byte-level overview of chrome.storage.local plus page localStorage. */
export async function getStorageUsage(): Promise<StorageUsage> {
  const entries: StorageEntry[] = [];
  let extensionBytes = 0;
  let extensionAvailable = false;
  let quotaBytes: number | null = null;

  const chromeLocal = getChromeLocalArea();
  if (chromeLocal) {
    extensionAvailable = true;
    try {
      const all = await chromeLocal.get(null);
      const measured = measureStorageEntries(all ?? {}, 'extension');
      entries.push(...measured);
      extensionBytes = measured.reduce((sum, entry) => sum + entry.bytes, 0);
      if (typeof chromeLocal.getBytesInUse === 'function') {
        try {
          const exact = await chromeLocal.getBytesInUse(null);
          if (typeof exact === 'number' && Number.isFinite(exact)) extensionBytes = exact;
        } catch {
          // Fall back to the per-entry estimate.
        }
      }
      if (typeof chromeLocal.QUOTA_BYTES === 'number') quotaBytes = chromeLocal.QUOTA_BYTES;
    } catch {
      extensionAvailable = false;
    }
  }

  let pageBytes = 0;
  const pageStorage = getLocalStorage();
  if (pageStorage) {
    const record: Record<string, unknown> = {};
    try {
      for (let index = 0; index < pageStorage.length; index += 1) {
        const key = pageStorage.key(index);
        if (key === null) continue;
        record[key] = pageStorage.getItem(key) ?? '';
      }
      const measured = measureStorageEntries(record, 'page');
      entries.push(...measured);
      pageBytes = measured.reduce((sum, entry) => sum + entry.bytes, 0);
    } catch {
      // localStorage can be unavailable in restricted contexts.
    }
  }

  entries.sort((a, b) => b.bytes - a.bytes || a.key.localeCompare(b.key));

  return {
    extensionAvailable,
    totalBytes: extensionBytes + pageBytes,
    extensionBytes,
    pageBytes,
    quotaBytes,
    entries,
    measuredAt: Date.now(),
  };
}

/** Deletes every value the extension keeps in chrome.storage.local and page storage. */
export async function clearAllExtensionStorage(): Promise<void> {
  const chromeLocal = getChromeLocalArea();
  if (chromeLocal) await chromeLocal.clear();
  const pageStorage = getLocalStorage();
  if (pageStorage) pageStorage.clear();
  const sessionStorage = getSessionStorage();
  if (sessionStorage) sessionStorage.clear();
}

/** Restarts the application page after storage has been deleted. */
export function restartApplication(): void {
  if (typeof window !== 'undefined') window.location.reload();
}
