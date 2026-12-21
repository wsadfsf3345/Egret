import { useState } from 'react';
import { Check, Monitor, Moon, Palette, RotateCcw, Sun, Type, Wifi } from 'lucide-react';
import { THEME_PRESETS, type ThemeMode } from '../lib/theme';
import {
  FONT_SIZE_LIMITS,
  MONO_FONT_OPTIONS,
  RESPONSE_SIZE_OPTIONS,
  TIMEOUT_LIMITS,
  UI_FONT_OPTIONS,
  formatFontSize,
  resolveEffectiveNetwork,
  timeoutSecondsToMs,
} from '../lib/settings';
import { useAppStore } from '../store/useAppStore';
import { useActiveWorkspace } from '../store/selectors';
import { Select } from './Select';
import { ThemeDialog } from './ThemeDialog';

const THEME_ICONS: Record<Exclude<ThemeMode, 'custom'>, typeof Moon> = {
  dark: Moon,
  light: Sun,
  sepia: Monitor,
};

export function AppSettingsPanel() {
  const appSettings = useAppStore((state) => state.appSettings);
  const theme = useAppStore((state) => state.theme);
  const setThemeMode = useAppStore((state) => state.setThemeMode);
  const updateAppearanceSettings = useAppStore((state) => state.updateAppearanceSettings);
  const updateNetworkSettings = useAppStore((state) => state.updateNetworkSettings);
  const resetAppSettings = useAppStore((state) => state.resetAppSettings);
  const updateWorkspaceSettings = useAppStore((state) => state.updateWorkspaceSettings);
  const toast = useAppStore((state) => state.toast);
  const workspace = useActiveWorkspace();
  const [customThemeOpen, setCustomThemeOpen] = useState(false);

  const workspaceThemeOverride = workspace?.settings?.theme && workspace.settings.theme !== 'inherit'
    ? workspace.settings.theme
    : null;
  const effectiveNetwork = resolveEffectiveNetwork(appSettings, workspace?.settings);
  const networkOverridden =
    workspace?.settings != null &&
    (workspace.settings.network.timeoutMs !== null ||
      workspace.settings.network.followRedirects !== null ||
      workspace.settings.network.maxResponseBytes !== null);
  const timeoutSeconds = Math.round(appSettings.network.timeoutMs / 1000);

  return (
    <div className="settings-panel" data-settings-panel>
      <div className="settings-intro">
        <SettingsBadge />
        <div>
          <div className="settings-intro-title">应用设置</div>
          <div className="settings-intro-desc">界面字体、字号、主题与网络请求默认值，修改后立即生效并自动保存。</div>
        </div>
      </div>

      <section className="settings-section" data-settings-section="appearance">
        <div className="settings-section-head">
          <Palette size={13} />
          <span>外观与主题</span>
        </div>
        <div className="settings-theme-grid" role="radiogroup" aria-label="颜色主题">
          {THEME_PRESETS.map((preset) => {
            const Icon = THEME_ICONS[preset.id];
            const selected = theme.mode === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                role="radio"
                aria-checked={selected}
                className={`settings-theme-btn ${selected ? 'selected' : ''}`}
                data-app-theme-option={preset.id}
                title={preset.hint}
                onClick={() => setThemeMode(preset.id)}
              >
                <span className="settings-theme-swatches" aria-hidden="true">
                  {preset.swatches.map((color) => (
                    <span key={color} style={{ background: color }} />
                  ))}
                </span>
                <span className="settings-theme-label">
                  <Icon size={12} />
                  {preset.label}
                </span>
                {selected && <Check size={11} className="settings-theme-check" />}
              </button>
            );
          })}
          <button
            type="button"
            role="radio"
            aria-checked={theme.mode === 'custom'}
            className={`settings-theme-btn ${theme.mode === 'custom' ? 'selected' : ''}`}
            data-app-theme-option="custom"
            title="打开四色调色板自定义主题"
            onClick={() => {
              setThemeMode('custom');
              setCustomThemeOpen(true);
            }}
          >
            <span className="settings-theme-swatches" aria-hidden="true">
              <span style={{ background: theme.custom.background }} />
              <span style={{ background: theme.custom.surface }} />
              <span style={{ background: theme.custom.text }} />
              <span style={{ background: theme.custom.accent }} />
            </span>
            <span className="settings-theme-label">
              <Palette size={12} />
              自定义
            </span>
            {theme.mode === 'custom' && <Check size={11} className="settings-theme-check" />}
          </button>
        </div>
        {workspaceThemeOverride && (
          <div className="settings-inline-note" data-workspace-theme-override-note>
            <span>
              当前工作区「{workspace?.name}」已单独覆盖主题（{workspaceThemeOverride}）；选择上方主题或点击「跟随应用」即可恢复跟随应用主题。
            </span>
            <button
              type="button"
              className="btn btn-sm"
              data-app-clear-workspace-theme
              onClick={() => {
                updateWorkspaceSettings({ theme: 'inherit' });
                toast('当前工作区已改为跟随应用主题', 'success');
              }}
            >
              跟随应用
            </button>
          </div>
        )}

        <div className="settings-field-grid">
          <label className="field">
            <span className="field-label">界面字体</span>
            <Select
              data-app-ui-font
              value={appSettings.appearance.uiFontId}
              onChange={(event) => updateAppearanceSettings({ uiFontId: event.target.value })}
              aria-label="界面字体"
            >
              {UI_FONT_OPTIONS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </Select>
          </label>
          <label className="field">
            <span className="field-label">代码字体</span>
            <Select
              data-app-mono-font
              value={appSettings.appearance.monoFontId}
              onChange={(event) => updateAppearanceSettings({ monoFontId: event.target.value })}
              aria-label="代码字体"
            >
              {MONO_FONT_OPTIONS.map((option) => (
                <option key={option.id} value={option.id}>
                  {option.label}
                </option>
              ))}
            </Select>
          </label>
        </div>

        <div className="settings-slider-row">
          <div className="settings-slider-meta">
            <span className="field-label">界面字号</span>
            <span className="settings-slider-value" data-app-ui-font-size-value>
              {formatFontSize(appSettings.appearance.uiFontSize)}
            </span>
          </div>
          <input
            type="range"
            className="settings-range"
            data-app-ui-font-size
            min={FONT_SIZE_LIMITS.ui.min}
            max={FONT_SIZE_LIMITS.ui.max}
            step={FONT_SIZE_LIMITS.ui.step}
            value={appSettings.appearance.uiFontSize}
            aria-label="界面字号"
            onChange={(event) => updateAppearanceSettings({ uiFontSize: Number(event.target.value) })}
          />
          <div className="settings-range-scale">
            <span>{FONT_SIZE_LIMITS.ui.min}px</span>
            <span>{FONT_SIZE_LIMITS.ui.max}px</span>
          </div>
        </div>

        <div className="settings-slider-row">
          <div className="settings-slider-meta">
            <span className="field-label">编辑器字号</span>
            <span className="settings-slider-value" data-app-editor-font-size-value>
              {formatFontSize(appSettings.appearance.editorFontSize)}
            </span>
          </div>
          <input
            type="range"
            className="settings-range"
            data-app-editor-font-size
            min={FONT_SIZE_LIMITS.editor.min}
            max={FONT_SIZE_LIMITS.editor.max}
            step={FONT_SIZE_LIMITS.editor.step}
            value={appSettings.appearance.editorFontSize}
            aria-label="编辑器字号"
            onChange={(event) => updateAppearanceSettings({ editorFontSize: Number(event.target.value) })}
          />
          <div className="settings-range-scale">
            <span>{FONT_SIZE_LIMITS.editor.min}px</span>
            <span>{FONT_SIZE_LIMITS.editor.max}px</span>
          </div>
        </div>
        <div className="settings-font-sample" style={{ fontFamily: 'var(--font-mono)' }}>
          GET https://api.example.com/todos/1 · {'{ "ok": true }'}
        </div>
      </section>

      <section className="settings-section" data-settings-section="network">
        <div className="settings-section-head">
          <Wifi size={13} />
          <span>网络请求</span>
        </div>
        <label className="field">
          <span className="field-label">默认超时时间（秒）</span>
          <div className="settings-input-unit">
            <input
              type="number"
              className="text-input"
              data-app-timeout
              min={TIMEOUT_LIMITS.minMs / 1000}
              max={TIMEOUT_LIMITS.maxMs / 1000}
              step={1}
              value={timeoutSeconds}
              onChange={(event) => {
                const value = event.target.valueAsNumber;
                if (!Number.isFinite(value)) return;
                updateNetworkSettings({ timeoutMs: timeoutSecondsToMs(value) });
              }}
            />
            <span className="settings-unit">秒</span>
          </div>
          <span className="settings-field-hint">
            允许范围 {TIMEOUT_LIMITS.minMs / 1000}–{TIMEOUT_LIMITS.maxMs / 1000} 秒，默认 {TIMEOUT_LIMITS.defaultMs / 1000} 秒。
          </span>
        </label>

        <label className="settings-check">
          <input
            type="checkbox"
            className="checkbox"
            data-app-follow-redirects
            checked={appSettings.network.followRedirects}
            onChange={(event) => updateNetworkSettings({ followRedirects: event.target.checked })}
          />
          <span>
            <span className="settings-check-title">自动跟随重定向</span>
            <span className="settings-check-desc">
              关闭后遇到 3xx 响应会直接返回原始状态码与响应头，不继续请求 Location。
            </span>
          </span>
        </label>

        <label className="field">
          <span className="field-label">最大响应大小</span>
          <Select
            data-app-max-response
            value={String(appSettings.network.maxResponseBytes)}
            onChange={(event) => updateNetworkSettings({ maxResponseBytes: Number(event.target.value) })}
            aria-label="最大响应大小"
          >
            {!RESPONSE_SIZE_OPTIONS.some((option) => option.value === appSettings.network.maxResponseBytes) && (
              <option value={String(appSettings.network.maxResponseBytes)}>
                {(appSettings.network.maxResponseBytes / (1024 * 1024)).toFixed(1)} MB（当前）
              </option>
            )}
            {RESPONSE_SIZE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </Select>
          <span className="settings-field-hint">超过上限的响应体会被截断并标记，避免占用过多内存。</span>
        </label>

        <div className="settings-effective" data-app-effective-network>
          <div className="settings-effective-title">当前有效网络配置</div>
          <div className="settings-effective-rows">
            <span>超时 {effectiveNetwork.timeoutMs / 1000} 秒</span>
            <span>重定向 {effectiveNetwork.followRedirects ? '跟随' : '不跟随'}</span>
            <span>最大响应 {(effectiveNetwork.maxResponseBytes / (1024 * 1024)).toFixed(0)} MB</span>
          </div>
          {networkOverridden && (
            <div className="settings-effective-note">
              当前工作区覆盖了部分网络设置，详情见「工作区 → 工作区设置…」。
            </div>
          )}
        </div>
      </section>

      <div className="settings-footer">
        <button
          type="button"
          className="btn btn-sm"
          data-app-reset
          onClick={() => {
            resetAppSettings();
            toast('已恢复默认应用设置', 'success');
          }}
        >
          <RotateCcw size={12} />
          恢复默认设置
        </button>
      </div>

      <ThemeDialog open={customThemeOpen} onClose={() => setCustomThemeOpen(false)} />
    </div>
  );
}

function SettingsBadge() {
  return (
    <span className="settings-intro-icon" aria-hidden="true">
      <Type size={16} />
    </span>
  );
}
