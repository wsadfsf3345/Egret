import type { KeyValueItem } from '../types';
import { newId } from './id';
import type { ThemeMode, ThemeSettings } from './theme';

/* ------------------------------------------------------------------ */
/* Fonts                                                               */
/* ------------------------------------------------------------------ */

export interface FontOption {
  id: string;
  label: string;
  hint: string;
  stack: string;
}

export const UI_FONT_OPTIONS: FontOption[] = [
  {
    id: 'system',
    label: '系统默认',
    hint: '跟随操作系统界面字体',
    stack:
      "-apple-system, BlinkMacSystemFont, 'Segoe UI', 'Microsoft YaHei UI', 'Microsoft YaHei', 'PingFang SC', 'Noto Sans SC', sans-serif",
  },
  {
    id: 'yahei',
    label: '微软雅黑',
    hint: 'Windows 中文界面常用字体',
    stack: "'Microsoft YaHei UI', 'Microsoft YaHei', 'PingFang SC', 'Noto Sans SC', sans-serif",
  },
  {
    id: 'pingfang',
    label: '苹方',
    hint: 'macOS / iOS 中文界面字体',
    stack: "'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei UI', 'Noto Sans SC', sans-serif",
  },
  {
    id: 'segoe',
    label: 'Segoe UI',
    hint: 'Windows 西文界面字体',
    stack: "'Segoe UI', 'Microsoft YaHei UI', 'PingFang SC', sans-serif",
  },
  {
    id: 'noto',
    label: '思源黑体',
    hint: 'Noto Sans SC / Source Han Sans',
    stack: "'Noto Sans SC', 'Source Han Sans SC', 'Microsoft YaHei UI', 'PingFang SC', sans-serif",
  },
];

export const MONO_FONT_OPTIONS: FontOption[] = [
  {
    id: 'cascadia',
    label: 'Cascadia Code',
    hint: '默认代码字体（含 JetBrains Mono 回退）',
    stack: "'Cascadia Code', 'JetBrains Mono', 'Fira Code', Consolas, 'Courier New', monospace",
  },
  {
    id: 'jetbrains',
    label: 'JetBrains Mono',
    hint: 'JetBrains IDE 风格等宽字体',
    stack: "'JetBrains Mono', 'Cascadia Code', 'Fira Code', Consolas, 'Courier New', monospace",
  },
  {
    id: 'fira',
    label: 'Fira Code',
    hint: '开源等宽编程字体',
    stack: "'Fira Code', 'JetBrains Mono', 'Cascadia Code', Consolas, 'Courier New', monospace",
  },
  {
    id: 'consolas',
    label: 'Consolas',
    hint: 'Windows 经典等宽字体',
    stack: "Consolas, 'Cascadia Code', 'Courier New', monospace",
  },
  {
    id: 'system-mono',
    label: '系统等宽',
    hint: '跟随操作系统等宽字体',
    stack: "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, 'Courier New', monospace",
  },
];

/* ------------------------------------------------------------------ */
/* App settings                                                        */
/* ------------------------------------------------------------------ */

export const FONT_SIZE_LIMITS = {
  ui: { min: 11, max: 16, step: 0.5 },
  editor: { min: 11, max: 20, step: 0.5 },
} as const;

export const TIMEOUT_LIMITS = {
  minMs: 1_000,
  maxMs: 600_000,
  defaultMs: 60_000,
} as const;

export const MAX_RESPONSE_BYTES = 8 * 1024 * 1024;
export const RESPONSE_SIZE_LIMITS = {
  minBytes: 256 * 1024,
  maxBytes: 64 * 1024 * 1024,
} as const;

export const RESPONSE_SIZE_OPTIONS = [
  { value: 1 * 1024 * 1024, label: '1 MB' },
  { value: 2 * 1024 * 1024, label: '2 MB' },
  { value: 4 * 1024 * 1024, label: '4 MB' },
  { value: 8 * 1024 * 1024, label: '8 MB（默认）' },
  { value: 16 * 1024 * 1024, label: '16 MB' },
  { value: 32 * 1024 * 1024, label: '32 MB' },
];

export interface AppearanceSettings {
  uiFontId: string;
  monoFontId: string;
  /** UI base font size in px (12px is the design baseline). */
  uiFontSize: number;
  /** CodeMirror editor font size in px. */
  editorFontSize: number;
}

export interface NetworkSettings {
  /** Request timeout in milliseconds. */
  timeoutMs: number;
  followRedirects: boolean;
  /** Maximum response body bytes kept in memory. */
  maxResponseBytes: number;
}

export interface AppSettings {
  appearance: AppearanceSettings;
  network: NetworkSettings;
}

export const DEFAULT_APP_SETTINGS: AppSettings = {
  appearance: {
    uiFontId: 'system',
    monoFontId: 'cascadia',
    uiFontSize: 12,
    editorFontSize: 12.5,
  },
  network: {
    timeoutMs: TIMEOUT_LIMITS.defaultMs,
    followRedirects: true,
    maxResponseBytes: MAX_RESPONSE_BYTES,
  },
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function clampNumber(value: unknown, min: number, max: number, fallback: number, step = 1): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  const clamped = Math.min(max, Math.max(min, value));
  return Math.round(clamped / step) * step;
}

export function findFontOption(options: readonly FontOption[], id: string | null | undefined): FontOption | undefined {
  if (!id) return undefined;
  return options.find((option) => option.id === id);
}

export function normalizeAppSettings(raw: unknown): AppSettings {
  const root = isRecord(raw) ? raw : {};
  const appearance = isRecord(root.appearance) ? root.appearance : {};
  const network = isRecord(root.network) ? root.network : {};
  const uiFontId = findFontOption(UI_FONT_OPTIONS, typeof appearance.uiFontId === 'string' ? appearance.uiFontId : undefined)
    ? (appearance.uiFontId as string)
    : DEFAULT_APP_SETTINGS.appearance.uiFontId;
  const monoFontId = findFontOption(
    MONO_FONT_OPTIONS,
    typeof appearance.monoFontId === 'string' ? appearance.monoFontId : undefined,
  )
    ? (appearance.monoFontId as string)
    : DEFAULT_APP_SETTINGS.appearance.monoFontId;
  const uiFontSize = clampNumber(
    appearance.uiFontSize,
    FONT_SIZE_LIMITS.ui.min,
    FONT_SIZE_LIMITS.ui.max,
    DEFAULT_APP_SETTINGS.appearance.uiFontSize,
    FONT_SIZE_LIMITS.ui.step,
  );
  const editorFontSize = clampNumber(
    appearance.editorFontSize,
    FONT_SIZE_LIMITS.editor.min,
    FONT_SIZE_LIMITS.editor.max,
    DEFAULT_APP_SETTINGS.appearance.editorFontSize,
    FONT_SIZE_LIMITS.editor.step,
  );
  const timeoutMs = Math.round(
    clampNumber(
      network.timeoutMs,
      TIMEOUT_LIMITS.minMs,
      TIMEOUT_LIMITS.maxMs,
      DEFAULT_APP_SETTINGS.network.timeoutMs,
      100,
    ),
  );
  const followRedirects =
    typeof network.followRedirects === 'boolean'
      ? network.followRedirects
      : DEFAULT_APP_SETTINGS.network.followRedirects;
  const maxResponseBytes = Math.round(
    clampNumber(
      network.maxResponseBytes,
      RESPONSE_SIZE_LIMITS.minBytes,
      RESPONSE_SIZE_LIMITS.maxBytes,
      DEFAULT_APP_SETTINGS.network.maxResponseBytes,
      1024,
    ),
  );
  return {
    appearance: { uiFontId, monoFontId, uiFontSize, editorFontSize },
    network: { timeoutMs, followRedirects, maxResponseBytes },
  };
}

/* ------------------------------------------------------------------ */
/* Workspace settings                                                  */
/* ------------------------------------------------------------------ */

export type WorkspaceThemeChoice = 'inherit' | ThemeMode;

export interface WorkspaceNetworkOverrides {
  timeoutMs: number | null;
  followRedirects: boolean | null;
  maxResponseBytes: number | null;
}

export interface WorkspaceSettings {
  /** `inherit` follows the application theme; other values override it for this workspace. */
  theme: WorkspaceThemeChoice;
  /** `null` inherits the application font selection. */
  uiFontId: string | null;
  monoFontId: string | null;
  network: WorkspaceNetworkOverrides;
  /** Workspace-level default headers applied when a request does not set the same header. */
  defaultHeaders: KeyValueItem[];
}

export const DEFAULT_WORKSPACE_SETTINGS: WorkspaceSettings = {
  theme: 'inherit',
  uiFontId: null,
  monoFontId: null,
  network: { timeoutMs: null, followRedirects: null, maxResponseBytes: null },
  defaultHeaders: [],
};

/** Returns a fresh, mutable copy of the default workspace settings. */
export function createDefaultWorkspaceSettings(): WorkspaceSettings {
  return {
    theme: 'inherit',
    uiFontId: null,
    monoFontId: null,
    network: { timeoutMs: null, followRedirects: null, maxResponseBytes: null },
    defaultHeaders: [],
  };
}

function normalizeNullableNumber(
  value: unknown,
  min: number,
  max: number,
  step: number,
): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const clamped = Math.min(max, Math.max(min, value));
  return Math.round(clamped / step) * step;
}

function normalizeDefaultHeaders(raw: unknown): KeyValueItem[] {
  if (!Array.isArray(raw)) return [];
  const list: KeyValueItem[] = [];
  for (const entry of raw) {
    if (!isRecord(entry)) continue;
    const key = typeof entry.key === 'string' ? entry.key : '';
    const value = typeof entry.value === 'string' ? entry.value : '';
    // Keep empty rows while editing; prepareRequest and UI summaries ignore blank keys.
    list.push({
      id: typeof entry.id === 'string' && entry.id !== '' ? entry.id : newId('kv'),
      key,
      value,
      enabled: typeof entry.enabled === 'boolean' ? entry.enabled : true,
    });
  }
  return list;
}

export function normalizeWorkspaceSettings(raw: unknown): WorkspaceSettings {
  const root = isRecord(raw) ? raw : {};
  const network = isRecord(root.network) ? root.network : {};
  const themeValue = root.theme;
  const theme: WorkspaceThemeChoice =
    themeValue === 'dark' || themeValue === 'light' || themeValue === 'sepia' || themeValue === 'custom'
      ? themeValue
      : 'inherit';
  const uiFont = findFontOption(UI_FONT_OPTIONS, typeof root.uiFontId === 'string' ? root.uiFontId : undefined);
  const monoFont = findFontOption(MONO_FONT_OPTIONS, typeof root.monoFontId === 'string' ? root.monoFontId : undefined);
  return {
    theme,
    uiFontId: uiFont ? uiFont.id : null,
    monoFontId: monoFont ? monoFont.id : null,
    network: {
      timeoutMs: normalizeNullableNumber(network.timeoutMs, TIMEOUT_LIMITS.minMs, TIMEOUT_LIMITS.maxMs, 100),
      followRedirects: typeof network.followRedirects === 'boolean' ? network.followRedirects : null,
      maxResponseBytes: normalizeNullableNumber(
        network.maxResponseBytes,
        RESPONSE_SIZE_LIMITS.minBytes,
        RESPONSE_SIZE_LIMITS.maxBytes,
        1024,
      ),
    },
    defaultHeaders: normalizeDefaultHeaders(root.defaultHeaders),
  };
}

/* ------------------------------------------------------------------ */
/* Effective settings (app defaults + workspace overrides)            */
/* ------------------------------------------------------------------ */

export function resolveEffectiveTheme(
  appTheme: ThemeSettings,
  workspaceSettings: WorkspaceSettings | null | undefined,
): ThemeSettings {
  const choice = workspaceSettings?.theme ?? 'inherit';
  if (choice === 'inherit') return appTheme;
  return { mode: choice, custom: appTheme.custom };
}

export interface EffectiveAppearance {
  uiFontStack: string;
  monoFontStack: string;
  uiFontSize: number;
  editorFontSize: number;
  /** Multiplier applied to CSS px font sizes (baseline is 12px). */
  uiFontScale: number;
}

export function resolveEffectiveAppearance(
  appSettings: AppSettings,
  workspaceSettings: WorkspaceSettings | null | undefined,
): EffectiveAppearance {
  const uiFont =
    findFontOption(UI_FONT_OPTIONS, workspaceSettings?.uiFontId) ??
    findFontOption(UI_FONT_OPTIONS, appSettings.appearance.uiFontId) ??
    findFontOption(UI_FONT_OPTIONS, DEFAULT_APP_SETTINGS.appearance.uiFontId)!;
  const monoFont =
    findFontOption(MONO_FONT_OPTIONS, workspaceSettings?.monoFontId) ??
    findFontOption(MONO_FONT_OPTIONS, appSettings.appearance.monoFontId) ??
    findFontOption(MONO_FONT_OPTIONS, DEFAULT_APP_SETTINGS.appearance.monoFontId)!;
  return {
    uiFontStack: uiFont.stack,
    monoFontStack: monoFont.stack,
    uiFontSize: appSettings.appearance.uiFontSize,
    editorFontSize: appSettings.appearance.editorFontSize,
    uiFontScale: appSettings.appearance.uiFontSize / 12,
  };
}

export function resolveEffectiveNetwork(
  appSettings: AppSettings,
  workspaceSettings: WorkspaceSettings | null | undefined,
): NetworkSettings {
  const overrides = workspaceSettings?.network;
  return {
    timeoutMs: overrides?.timeoutMs ?? appSettings.network.timeoutMs,
    followRedirects: overrides?.followRedirects ?? appSettings.network.followRedirects,
    maxResponseBytes: overrides?.maxResponseBytes ?? appSettings.network.maxResponseBytes,
  };
}

/** Applies font families and the UI font-size scale as CSS custom properties on `<html>`. */
export function applyAppearanceToDocument(
  appSettings: AppSettings,
  workspaceSettings?: WorkspaceSettings | null,
): EffectiveAppearance {
  const effective = resolveEffectiveAppearance(appSettings, workspaceSettings);
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    root.style.setProperty('--font-ui', effective.uiFontStack);
    root.style.setProperty('--font-mono', effective.monoFontStack);
    root.style.setProperty('--ui-font-scale', String(effective.uiFontScale));
    root.dataset.uiFontSize = String(effective.uiFontSize);
    root.dataset.editorFontSize = String(effective.editorFontSize);
  }
  return effective;
}

export function timeoutSecondsToMs(seconds: number, fallback = TIMEOUT_LIMITS.defaultMs): number {
  if (!Number.isFinite(seconds)) return fallback;
  return Math.round(Math.min(TIMEOUT_LIMITS.maxMs, Math.max(TIMEOUT_LIMITS.minMs, seconds * 1000)));
}

export function formatFontSize(size: number): string {
  return Number.isInteger(size) ? `${size}px` : `${size.toFixed(1)}px`;
}
