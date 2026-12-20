import { describe, expect, it } from 'vitest';
import { createRequest, createWorkspace } from '../defaults';
import {
  applyMerge,
  applySplit,
  closeTabInPane,
  focusedRequestId,
  normalizePaneState,
  resolveOpenTarget,
} from '../panes';
import {
  DEFAULT_CUSTOM_THEME,
  DEFAULT_THEME_SETTINGS,
  mixHex,
  normalizeCustomTheme,
  normalizeHexColor,
  normalizeThemeSettings,
  paletteToCssVariables,
  resolveThemePalette,
} from '../theme';
import type { Workspace } from '../../types';

function workspaceWithRequests(): { ws: Workspace; ids: string[] } {
  const ws = createWorkspace('拆分测试');
  const requests = ['一', '二', '三'].map((name) => createRequest({ name, url: `https://example.com/${name}` }));
  for (const request of requests) ws.requests[request.id] = request;
  ws.openTabs = [requests[0].id];
  ws.activeTabId = requests[0].id;
  ws.tree = requests.map((request, index) => ({ id: `node-${index}`, kind: 'request' as const, requestId: request.id }));
  return { ws, ids: requests.map((request) => request.id) };
}

describe('主题配置', () => {
  it('规范化十六进制颜色与持久化主题配置', () => {
    expect(normalizeHexColor('#ABC', '#000000')).toBe('#aabbcc');
    expect(normalizeHexColor('not-a-color', '#123456')).toBe('#123456');
    expect(normalizeCustomTheme({ background: '#123', surface: 'bad' })).toMatchObject({
      background: '#112233',
      surface: DEFAULT_CUSTOM_THEME.surface,
    });
    const defaults = normalizeThemeSettings(null);
    expect(defaults).toEqual(DEFAULT_THEME_SETTINGS);
    expect(normalizeThemeSettings({ mode: 'weird', custom: { accent: '#fab' } })).toMatchObject({
      mode: 'dark',
      custom: { accent: '#ffaabb' },
    });
    expect(normalizeThemeSettings({ mode: 'sepia' }).mode).toBe('sepia');
  });

  it('解析三种预设主题及自定义主题并映射为 CSS 变量', () => {
    const dark = resolveThemePalette({ mode: 'dark', custom: DEFAULT_CUSTOM_THEME });
    const light = resolveThemePalette({ mode: 'light', custom: DEFAULT_CUSTOM_THEME });
    const sepia = resolveThemePalette({ mode: 'sepia', custom: DEFAULT_CUSTOM_THEME });
    expect(dark.scheme).toBe('dark');
    expect(light.scheme).toBe('light');
    expect(sepia.scheme).toBe('light');
    expect(dark.bg1).not.toBe(light.bg1);
    expect(sepia.bg1).toBe('#f8f1df');

    const darkVars = paletteToCssVariables(dark);
    expect(darkVars['--bg-1']).toBe(dark.bg1);
    expect(darkVars['--overlay-rgb']).toBe('255, 255, 255');
    expect(darkVars['--accent-ink']).toBe(dark.accentInk);
    expect(darkVars['--method-get']).toBe(dark.methodGet);
    expect(darkVars['--syntax-keyword']).toBe(dark.syntaxKeyword);
    expect(darkVars['--scheme']).toBeUndefined();
  });

  it('自定义主题根据背景明暗自动切换深浅色并应用用户配色', () => {
    const darkCustom = resolveThemePalette({
      mode: 'custom',
      custom: { background: '#101820', surface: '#18232e', text: '#e6edf5', accent: '#3ddc97' },
    });
    expect(darkCustom.scheme).toBe('dark');
    expect(darkCustom.bg1).toBe('#101820');
    expect(darkCustom.bg2).toBe('#18232e');
    expect(darkCustom.accent).toBe('#3ddc97');

    const lightCustom = resolveThemePalette({
      mode: 'custom',
      custom: { background: '#fffaf0', surface: '#ffffff', text: '#222222', accent: '#cc3344' },
    });
    expect(lightCustom.scheme).toBe('light');
    expect(lightCustom.overlayRgb).toBe('34, 34, 34');
    expect(lightCustom.accent).toBe('#cc3344');
    expect(mixHex('#000000', '#ffffff', 0.5)).toBe('#808080');
  });
});

describe('编辑器拆分窗格', () => {
  it('左右 / 上下拆分创建独立标签栏并复用当前请求', () => {
    const { ws, ids } = workspaceWithRequests();
    applySplit(ws, 'horizontal');
    expect(ws.splitPane?.orientation).toBe('horizontal');
    expect(ws.splitPane?.openTabs).toEqual([ids[0]]);
    expect(ws.splitPane?.activeTabId).toBe(ids[0]);
    expect(ws.focusedPane).toBe('split');
    expect(resolveOpenTarget(ws)).toBe('split');
    expect(focusedRequestId(ws)).toBe(ids[0]);

    // Opening in split does not mutate primary tabs.
    ws.splitPane!.openTabs.push(ids[1]);
    ws.splitPane!.activeTabId = ids[1];
    expect(ws.openTabs).toEqual([ids[0]]);
    expect(focusedRequestId(ws)).toBe(ids[1]);

    // Re-orienting keeps existing split tabs.
    applySplit(ws, 'vertical');
    expect(ws.splitPane?.orientation).toBe('vertical');
    expect(ws.splitPane?.openTabs).toEqual([ids[0], ids[1]]);
  });

  it('关闭标签与合并拆分保留独立窗格状态并去重合并', () => {
    const { ws, ids } = workspaceWithRequests();
    ws.openTabs = [ids[0], ids[1]];
    ws.activeTabId = ids[0];
    applySplit(ws, 'horizontal');
    ws.openTabs.push(ids[2]);
    ws.splitPane!.openTabs = [ids[1], ids[2]];
    ws.splitPane!.activeTabId = ids[2];

    expect(closeTabInPane(ws.splitPane!, ids[2])).toBe(true);
    expect(ws.splitPane!.activeTabId).toBe(ids[1]);
    expect(ws.splitPane!.openTabs).toEqual([ids[1]]);

    ws.focusedPane = 'split';
    expect(applyMerge(ws)).toBe(true);
    expect(ws.splitPane).toBeNull();
    expect(ws.focusedPane).toBe('primary');
    expect(ws.openTabs).toEqual([ids[0], ids[1], ids[2]]);
    expect(ws.activeTabId).toBe(ids[1]);
    expect(applyMerge(ws)).toBe(false);
  });

  it('恢复持久化数据时清理失效标签并回退拆分字段', () => {
    const { ws, ids } = workspaceWithRequests();
    const raw = ws as unknown as {
      openTabs: string[];
      activeTabId: string | null;
      splitPane?: unknown;
      focusedPane?: unknown;
    };
    raw.openTabs = [ids[0], 'missing', ids[0]];
    raw.activeTabId = 'missing';
    raw.splitPane = { orientation: 'weird', openTabs: [ids[1], 'gone'], activeTabId: 'gone' };
    raw.focusedPane = 'split';
    normalizePaneState(ws);
    expect(ws.openTabs).toEqual([ids[0]]);
    expect(ws.activeTabId).toBe(ids[0]);
    expect(ws.splitPane).toEqual({ orientation: 'horizontal', openTabs: [ids[1]], activeTabId: ids[1] });
    expect(ws.focusedPane).toBe('split');

    raw.openTabs = [ids[0]];
    raw.activeTabId = ids[0];
    raw.splitPane = undefined;
    raw.focusedPane = 'split';
    normalizePaneState(ws);
    expect(ws.splitPane).toBeNull();
    expect(ws.focusedPane).toBe('primary');
  });
});
