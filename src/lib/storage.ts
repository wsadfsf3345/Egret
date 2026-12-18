import type { StateStorage } from 'zustand/middleware';

function hasChromeStorage(): boolean {
  return typeof chrome !== 'undefined' && Boolean(chrome.storage?.local);
}

/**
 * Zustand persistence adapter: chrome.storage.local inside the extension and
 * localStorage in a plain browser / test environment.
 */
export const appStorage: StateStorage = {
  async getItem(name: string): Promise<string | null> {
    if (hasChromeStorage()) {
      const result = await chrome.storage.local.get(name);
      const value = result[name];
      return typeof value === 'string' ? value : null;
    }
    try {
      return window.localStorage.getItem(name);
    } catch {
      return null;
    }
  },
  async setItem(name: string, value: string): Promise<void> {
    if (hasChromeStorage()) {
      await chrome.storage.local.set({ [name]: value });
      return;
    }
    window.localStorage.setItem(name, value);
  },
  async removeItem(name: string): Promise<void> {
    if (hasChromeStorage()) {
      await chrome.storage.local.remove(name);
      return;
    }
    window.localStorage.removeItem(name);
  },
};
