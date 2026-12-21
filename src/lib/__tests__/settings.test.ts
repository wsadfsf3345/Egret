import { describe, expect, it } from 'vitest';
import type { Workspace } from '../../types';
import { createRequest, createWorkspace, makeKeyValue } from '../defaults';
import { prepareRequest } from '../request';
import { buildWorkspaceExport, parseImportText } from '../importExport';
import {
  DEFAULT_APP_SETTINGS,
  DEFAULT_WORKSPACE_SETTINGS,
  MONO_FONT_OPTIONS,
  UI_FONT_OPTIONS,
  normalizeAppSettings,
  normalizeWorkspaceSettings,
  resolveEffectiveAppearance,
  resolveEffectiveNetwork,
  resolveEffectiveTheme,
  timeoutSecondsToMs,
} from '../settings';
import { DEFAULT_THEME_SETTINGS, type ThemeSettings } from '../theme';

function workspaceWithSettings(overrides: Partial<Workspace['settings']> = {}): Workspace {
  const ws = createWorkspace('设置测试');
  ws.settings = normalizeWorkspaceSettings({ ...DEFAULT_WORKSPACE_SETTINGS, ...overrides });
  return ws;
}

describe('应用设置规范化', () => {
  it('缺省与非法值回退到默认配置并限制范围', () => {
    expect(normalizeAppSettings(undefined)).toEqual(DEFAULT_APP_SETTINGS);
    expect(normalizeAppSettings({ appearance: { uiFontId: 'missing', monoFontId: 'missing' } })).toMatchObject({
      appearance: { uiFontId: DEFAULT_APP_SETTINGS.appearance.uiFontId, monoFontId: DEFAULT_APP_SETTINGS.appearance.monoFontId },
    });

    const clamped = normalizeAppSettings({
      appearance: { uiFontSize: 99, editorFontSize: 1, uiFontId: 'yahei', monoFontId: 'fira' },
      network: { timeoutMs: 10, followRedirects: false, maxResponseBytes: 999_999_999 },
    });
    expect(clamped.appearance.uiFontId).toBe('yahei');
    expect(clamped.appearance.monoFontId).toBe('fira');
    expect(clamped.appearance.uiFontSize).toBe(16);
    expect(clamped.appearance.editorFontSize).toBe(11);
    expect(clamped.network.timeoutMs).toBe(1000);
    expect(clamped.network.followRedirects).toBe(false);
    expect(clamped.network.maxResponseBytes).toBe(64 * 1024 * 1024);

    expect(normalizeAppSettings({ appearance: { uiFontSize: 13.52, editorFontSize: 14.5 } }).appearance).toMatchObject({
      uiFontSize: 13.5,
      editorFontSize: 14.5,
    });
  });

  it('秒与毫秒换算并保持权限范围', () => {
    expect(timeoutSecondsToMs(30)).toBe(30_000);
    expect(timeoutSecondsToMs(0)).toBe(1000);
    expect(timeoutSecondsToMs(9999)).toBe(600_000);
    expect(timeoutSecondsToMs(Number.NaN)).toBe(60_000);
  });
});

describe('工作区设置规范化与继承', () => {
  it('旧版本缺失设置时回退默认值并清理非法字段', () => {
    expect(normalizeWorkspaceSettings(undefined)).toEqual(DEFAULT_WORKSPACE_SETTINGS);

    const normalized = normalizeWorkspaceSettings({
      theme: 'sepia',
      uiFontId: 'yahei',
      monoFontId: 'nope',
      network: { timeoutMs: 123, followRedirects: false, maxResponseBytes: 2 * 1024 * 1024 },
      defaultHeaders: [
        { id: 'h1', key: 'X-Trace', value: '{{$uuid}}', enabled: true },
        { key: 'X-Off', value: '1', enabled: false },
        { key: '  ', value: '  ', enabled: true },
        'bad-entry',
      ],
    });
    expect(normalized.theme).toBe('sepia');
    expect(normalized.uiFontId).toBe('yahei');
    expect(normalized.monoFontId).toBeNull();
    expect(normalized.network).toEqual({
      timeoutMs: 1000,
      followRedirects: false,
      maxResponseBytes: 2 * 1024 * 1024,
    });
    expect(normalized.defaultHeaders.map((header) => [header.key, header.value, header.enabled])).toEqual([
      ['X-Trace', '{{$uuid}}', true],
      ['X-Off', '1', false],
      ['  ', '  ', true],
    ]);
    expect(normalizeWorkspaceSettings({ theme: 'neon' }).theme).toBe('inherit');
  });

  it('工作区主题可继承应用主题或单独覆盖', () => {
    const appTheme: ThemeSettings = {
      mode: 'dark',
      custom: { background: '#101820', surface: '#18232e', text: '#e6edf5', accent: '#3ddc97' },
    };
    expect(resolveEffectiveTheme(appTheme, normalizeWorkspaceSettings(undefined))).toBe(appTheme);

    const light = resolveEffectiveTheme(appTheme, normalizeWorkspaceSettings({ theme: 'light' }));
    expect(light.mode).toBe('light');
    expect(light.custom).toBe(appTheme.custom);

    const custom = resolveEffectiveTheme(appTheme, normalizeWorkspaceSettings({ theme: 'custom' }));
    expect(custom.mode).toBe('custom');
    expect(custom.custom).toEqual(appTheme.custom);
    expect(resolveEffectiveTheme(appTheme, undefined).mode).toBe('dark');
  });

  it('字体与字号合并应用设置和工作区覆盖', () => {
    const appSettings = normalizeAppSettings({
      appearance: { uiFontId: 'yahei', monoFontId: 'jetbrains', uiFontSize: 14, editorFontSize: 16 },
    });
    const inherited = resolveEffectiveAppearance(appSettings, normalizeWorkspaceSettings(undefined));
    expect(inherited.uiFontStack).toBe(UI_FONT_OPTIONS.find((o) => o.id === 'yahei')?.stack);
    expect(inherited.monoFontStack).toBe(MONO_FONT_OPTIONS.find((o) => o.id === 'jetbrains')?.stack);
    expect(inherited.uiFontSize).toBe(14);
    expect(inherited.editorFontSize).toBe(16);
    expect(inherited.uiFontScale).toBeCloseTo(14 / 12);

    const overridden = resolveEffectiveAppearance(
      appSettings,
      normalizeWorkspaceSettings({ uiFontId: 'pingfang', monoFontId: 'fira' }),
    );
    expect(overridden.uiFontStack).toBe(UI_FONT_OPTIONS.find((o) => o.id === 'pingfang')?.stack);
    expect(overridden.monoFontStack).toBe(MONO_FONT_OPTIONS.find((o) => o.id === 'fira')?.stack);
    // 字号始终由应用设置控制
    expect(overridden.uiFontSize).toBe(14);
  });

  it('网络默认值按字段合并应用设置与工作区覆盖', () => {
    const appSettings = normalizeAppSettings({
      network: { timeoutMs: 10_000, followRedirects: true, maxResponseBytes: 4 * 1024 * 1024 },
    });
    const inherited = resolveEffectiveNetwork(appSettings, normalizeWorkspaceSettings(undefined));
    expect(inherited).toEqual({ timeoutMs: 10_000, followRedirects: true, maxResponseBytes: 4 * 1024 * 1024 });

    const overridden = resolveEffectiveNetwork(
      appSettings,
      normalizeWorkspaceSettings({ network: { timeoutMs: 25_000, followRedirects: false } }),
    );
    expect(overridden).toEqual({
      timeoutMs: 25_000,
      followRedirects: false,
      maxResponseBytes: 4 * 1024 * 1024,
    });
  });
});

describe('工作区设置导入导出', () => {
  it('工作区设置随导出 → 导入往返保留，旧导出缺少设置时回填默认值', () => {
    const ws = workspaceWithSettings({
      theme: 'sepia',
      uiFontId: 'yahei',
      monoFontId: 'fira',
      network: { timeoutMs: 15_000, followRedirects: false, maxResponseBytes: 4 * 1024 * 1024 },
      defaultHeaders: [{ id: 'h1', key: 'X-Trace', value: '{{trace}}', enabled: true }],
    });
    const exported = buildWorkspaceExport(ws);
    expect(exported.workspace.settings.theme).toBe('sepia');
    expect(exported.workspace.settings.defaultHeaders).toHaveLength(1);

    const parsed = parseImportText(JSON.stringify(exported));
    expect(parsed.kind).toBe('workspace');
    if (parsed.kind !== 'workspace') return;
    expect(parsed.workspace.settings).toEqual(ws.settings);

    // Older exports have no `settings` field: import backfills defaults.
    const legacy = JSON.parse(JSON.stringify(exported));
    delete legacy.workspace.settings;
    const parsedLegacy = parseImportText(JSON.stringify(legacy));
    expect(parsedLegacy.kind).toBe('workspace');
    if (parsedLegacy.kind !== 'workspace') return;
    expect(parsedLegacy.workspace.settings).toEqual(DEFAULT_WORKSPACE_SETTINGS);
  });
});

describe('请求准备应用网络设置与默认请求头', () => {
  const request = () =>
    createRequest({
      name: '请求',
      method: 'POST',
      url: 'https://api.example.com/items',
      headers: [makeKeyValue({ key: 'Accept', value: 'application/json' })],
      body: { type: 'json', raw: '{"ok":true}' },
    });

  it('写入超时、重定向与最大响应大小，并允许调用方覆盖', () => {
    const ws = workspaceWithSettings({
      network: { timeoutMs: 15_000, followRedirects: false, maxResponseBytes: 2 * 1024 * 1024 },
    });
    const prepared = prepareRequest(request(), ws);
    expect(prepared.request.timeoutMs).toBe(15_000);
    expect(prepared.request.followRedirects).toBe(false);
    expect(prepared.request.maxResponseBytes).toBe(2 * 1024 * 1024);

    const appNetwork = resolveEffectiveNetwork(
      normalizeAppSettings({ network: { timeoutMs: 30_000, followRedirects: true, maxResponseBytes: 8 * 1024 * 1024 } }),
      ws.settings,
    );
    const withApp = prepareRequest(request(), ws, { network: appNetwork });
    expect(withApp.request).toMatchObject({
      timeoutMs: 15_000,
      followRedirects: false,
      maxResponseBytes: 2 * 1024 * 1024,
    });

    const noOverride = prepareRequest(request(), createWorkspace('默认'));
    expect(noOverride.request).toMatchObject({
      timeoutMs: DEFAULT_APP_SETTINGS.network.timeoutMs,
      followRedirects: DEFAULT_APP_SETTINGS.network.followRedirects,
      maxResponseBytes: DEFAULT_APP_SETTINGS.network.maxResponseBytes,
    });
  });

  it('附加工作区默认请求头但优先级低于请求自身、认证与自动 Content-Type', () => {
    const ws = createWorkspace('默认头');
    ws.environments = [
      {
        id: 'env-1',
        name: '测试',
        variables: [
          { id: 'v1', key: 'base', value: 'https://api.example.com', enabled: true },
          { id: 'v2', key: 'trace', value: 'trace-123', enabled: true },
        ],
      },
    ];
    ws.activeEnvironmentId = 'env-1';
    ws.settings = normalizeWorkspaceSettings({
      defaultHeaders: [
        { id: 'h1', key: 'X-Trace', value: '{{trace}}', enabled: true },
        { id: 'h2', key: 'Accept', value: 'text/plain', enabled: true },
        { id: 'h3', key: 'Content-Type', value: 'text/plain', enabled: true },
        { id: 'h4', key: 'Authorization', value: 'Bearer default', enabled: true },
        { id: 'h5', key: 'X-Disabled', value: '1', enabled: false },
        { id: 'h6', key: '  ', value: 'ignored', enabled: true },
      ],
    });

    const req = request();
    req.url = '{{base}}/items';
    req.auth = { ...req.auth, type: 'bearer', bearerToken: 'explicit-token' };
    const prepared = prepareRequest(req, ws);
    expect(prepared.unresolved).toEqual([]);
    expect(prepared.request.headers).toEqual([
      ['Accept', 'application/json'],
      ['Authorization', 'Bearer explicit-token'],
      ['Content-Type', 'application/json'],
      ['X-Trace', 'trace-123'],
    ]);

    // 显式请求头（大小写不敏感）优先于默认请求头
    req.headers.push(makeKeyValue({ key: 'x-trace', value: 'custom' }));
    const custom = prepareRequest(req, ws);
    expect(custom.request.headers.find(([key]) => key.toLowerCase() === 'x-trace')).toEqual(['x-trace', 'custom']);
  });
});
