import { RotateCcw, Settings2 } from 'lucide-react';
import { THEME_PRESETS, type ThemeMode } from '../lib/theme';
import {
  MONO_FONT_OPTIONS,
  RESPONSE_SIZE_OPTIONS,
  TIMEOUT_LIMITS,
  UI_FONT_OPTIONS,
  findFontOption,
  timeoutSecondsToMs,
  type WorkspaceThemeChoice,
} from '../lib/settings';
import { useAppStore } from '../store/useAppStore';
import { useActiveWorkspace } from '../store/selectors';
import { KeyValueEditor } from './KeyValueEditor';
import { Modal } from './Modal';
import { Select } from './Select';

const THEME_LABEL: Record<ThemeMode, string> = {
  dark: '深色',
  light: '白色',
  sepia: '淡黄色',
  custom: '自定义',
};

const DEFAULT_HEADER_SUGGESTIONS = [
  'Accept',
  'Accept-Language',
  'Authorization',
  'Cache-Control',
  'Content-Type',
  'Origin',
  'Referer',
  'User-Agent',
  'X-Request-Id',
];

export function WorkspaceSettingsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const workspace = useActiveWorkspace();
  const appSettings = useAppStore((state) => state.appSettings);
  const appTheme = useAppStore((state) => state.theme);
  const updateWorkspaceSettings = useAppStore((state) => state.updateWorkspaceSettings);
  const resetWorkspaceSettings = useAppStore((state) => state.resetWorkspaceSettings);
  const toast = useAppStore((state) => state.toast);

  const settings = workspace?.settings;
  const themeChoice: WorkspaceThemeChoice = settings?.theme ?? 'inherit';
  const appThemeLabel = themeChoice === 'inherit' ? THEME_LABEL[appTheme.mode] : '';
  const appUiFont = findFontOption(UI_FONT_OPTIONS, appSettings.appearance.uiFontId);
  const appMonoFont = findFontOption(MONO_FONT_OPTIONS, appSettings.appearance.monoFontId);
  const timeoutOverrideSeconds =
    settings?.network.timeoutMs != null ? Math.round(settings.network.timeoutMs / 1000) : null;
  const effectiveTimeoutSeconds = Math.round(
    (settings?.network.timeoutMs ?? appSettings.network.timeoutMs) / 1000,
  );
  const effectiveFollowRedirects = settings?.network.followRedirects ?? appSettings.network.followRedirects;
  const effectiveMaxResponse = settings?.network.maxResponseBytes ?? appSettings.network.maxResponseBytes;
  const headerCount = settings?.defaultHeaders.filter((header) => header.enabled && header.key.trim() !== '').length ?? 0;

  return (
    <Modal
      open={open && Boolean(workspace)}
      title="工作区设置"
      subtitle={workspace ? `当前工作区：${workspace.name} · 修改立即生效并自动保存` : undefined}
      icon={<Settings2 size={15} />}
      onClose={onClose}
      width={720}
      height="min(720px, calc(100vh - 64px))"
      className="workspace-settings-dialog"
      footer={
        <>
          <span className="modal-footer-hint">
            <Settings2 size={12} /> 工作区设置只作用于「{workspace?.name ?? ''}」，并随工作区导出 / 导入与复制一同保留。
          </span>
          <div className="toolbar-spacer" />
          <button
            type="button"
            className="btn"
            data-workspace-reset
            onClick={() => {
              resetWorkspaceSettings();
              toast('已恢复当前工作区的默认设置', 'success');
            }}
          >
            <RotateCcw size={13} />
            恢复默认
          </button>
          <button type="button" className="btn btn-primary" data-workspace-done onClick={onClose}>
            完成
          </button>
        </>
      }
    >
      {workspace && settings && (
        <div className="workspace-settings-body">
          <section className="settings-section" data-settings-section="workspace-appearance">
            <div className="settings-section-head">
              <span>外观覆盖</span>
              <span className="settings-section-meta">未覆盖项跟随应用设置</span>
            </div>
            <div className="settings-field-grid two">
              <label className="field">
                <span className="field-label">工作区主题</span>
                <Select
                  data-workspace-theme
                  value={themeChoice}
                  onChange={(event) =>
                    updateWorkspaceSettings({ theme: event.target.value as WorkspaceThemeChoice })
                  }
                  aria-label="工作区主题"
                >
                  <option value="inherit">跟随应用（当前：{appThemeLabel || THEME_LABEL[appTheme.mode]}）</option>
                  {THEME_PRESETS.map((preset) => (
                    <option key={preset.id} value={preset.id}>
                      {preset.label}
                    </option>
                  ))}
                  <option value="custom">自定义主题（使用应用自定义配色）</option>
                </Select>
                <span className="settings-field-hint">切换工作区时自动应用该主题，无需修改全局主题。</span>
              </label>
              <div className="field">
                <span className="field-label">主题预览</span>
                <div className="workspace-theme-preview" data-workspace-theme-preview data-theme-choice={themeChoice}>
                  <span className="workspace-theme-preview-label">当前主题</span>
                  <span className="workspace-theme-preview-value">
                    {themeChoice === 'inherit'
                      ? `跟随应用 · ${THEME_LABEL[appTheme.mode]}`
                      : THEME_LABEL[themeChoice]}
                  </span>
                </div>
              </div>
            </div>

            <div className="settings-field-grid two">
              <label className="field">
                <span className="field-label">界面字体</span>
                <Select
                  data-workspace-ui-font
                  value={settings.uiFontId ?? 'inherit'}
                  onChange={(event) =>
                    updateWorkspaceSettings({
                      uiFontId: event.target.value === 'inherit' ? null : event.target.value,
                    })
                  }
                  aria-label="工作区界面字体"
                >
                  <option value="inherit">跟随应用（{appUiFont?.label ?? '系统默认'}）</option>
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
                  data-workspace-mono-font
                  value={settings.monoFontId ?? 'inherit'}
                  onChange={(event) =>
                    updateWorkspaceSettings({
                      monoFontId: event.target.value === 'inherit' ? null : event.target.value,
                    })
                  }
                  aria-label="工作区代码字体"
                >
                  <option value="inherit">跟随应用（{appMonoFont?.label ?? 'Cascadia Code'}）</option>
                  {MONO_FONT_OPTIONS.map((option) => (
                    <option key={option.id} value={option.id}>
                      {option.label}
                    </option>
                  ))}
                </Select>
              </label>
            </div>
          </section>

          <section className="settings-section" data-settings-section="workspace-network">
            <div className="settings-section-head">
              <span>网络请求默认值</span>
              <span className="settings-section-meta">按工作区覆盖全局网络配置</span>
            </div>

            <div className="settings-field-grid two">
              <div className="field">
                <span className="field-label">超时时间</span>
                <label className="settings-check compact">
                  <input
                    type="checkbox"
                    className="checkbox"
                    data-workspace-timeout-inherit
                    checked={timeoutOverrideSeconds === null}
                    onChange={(event) => {
                      if (event.target.checked) {
                        updateWorkspaceSettings({ network: { timeoutMs: null } });
                      } else {
                        updateWorkspaceSettings({
                          network: { timeoutMs: timeoutSecondsToMs(Math.round(appSettings.network.timeoutMs / 1000)) },
                        });
                      }
                    }}
                  />
                  <span>跟随应用默认（{Math.round(appSettings.network.timeoutMs / 1000)} 秒）</span>
                </label>
                <div className="settings-input-unit">
                  <input
                    type="number"
                    className="text-input"
                    data-workspace-timeout
                    min={TIMEOUT_LIMITS.minMs / 1000}
                    max={TIMEOUT_LIMITS.maxMs / 1000}
                    step={1}
                    disabled={timeoutOverrideSeconds === null}
                    value={timeoutOverrideSeconds ?? Math.round(appSettings.network.timeoutMs / 1000)}
                    onChange={(event) => {
                      const value = event.target.valueAsNumber;
                      if (!Number.isFinite(value)) return;
                      updateWorkspaceSettings({ network: { timeoutMs: timeoutSecondsToMs(value) } });
                    }}
                  />
                  <span className="settings-unit">秒</span>
                </div>
              </div>

              <label className="field">
                <span className="field-label">重定向策略</span>
                <Select
                  data-workspace-redirect
                  value={
                    settings.network.followRedirects === null
                      ? 'inherit'
                      : settings.network.followRedirects
                        ? 'follow'
                        : 'manual'
                  }
                  onChange={(event) => {
                    const value = event.target.value;
                    updateWorkspaceSettings({
                      network: {
                        followRedirects: value === 'inherit' ? null : value === 'follow',
                      },
                    });
                  }}
                  aria-label="工作区重定向策略"
                >
                  <option value="inherit">
                    跟随应用（{appSettings.network.followRedirects ? '跟随' : '不跟随'}）
                  </option>
                  <option value="follow">自动跟随重定向</option>
                  <option value="manual">不跟随（返回 3xx 原始响应）</option>
                </Select>
                <span className="settings-field-hint">
                  当前有效：{effectiveFollowRedirects ? '自动跟随' : '不跟随重定向'}。
                </span>
              </label>
            </div>

            <div className="settings-field-grid two">
              <label className="field">
                <span className="field-label">最大响应大小</span>
                <Select
                  data-workspace-max-response
                  value={settings.network.maxResponseBytes === null ? 'inherit' : String(settings.network.maxResponseBytes)}
                  onChange={(event) =>
                    updateWorkspaceSettings({
                      network: {
                        maxResponseBytes: event.target.value === 'inherit' ? null : Number(event.target.value),
                      },
                    })
                  }
                  aria-label="工作区最大响应大小"
                >
                  <option value="inherit">
                    跟随应用（{(appSettings.network.maxResponseBytes / (1024 * 1024)).toFixed(0)} MB）
                  </option>
                  {RESPONSE_SIZE_OPTIONS.map((option) => (
                    <option key={option.value} value={option.value}>
                      {option.label}
                    </option>
                  ))}
                </Select>
                <span className="settings-field-hint">
                  当前有效：{(effectiveMaxResponse / (1024 * 1024)).toFixed(0)} MB，单次请求超时 {effectiveTimeoutSeconds} 秒。
                </span>
              </label>
              <div className="field">
                <span className="field-label">默认请求头</span>
                <div className="workspace-default-headers-summary" data-workspace-default-headers-count>
                  {headerCount > 0 ? `已启用 ${headerCount} 个默认请求头` : '未设置默认请求头'}
                </div>
                <span className="settings-field-hint">
                  仅当请求自身未设置同名请求头时附加；值支持 {'{{变量}}'}。
                </span>
              </div>
            </div>

            <div className="field" data-workspace-default-headers>
              <span className="field-label">工作区默认请求头</span>
              <div className="workspace-default-headers-editor">
                <KeyValueEditor
                  items={settings.defaultHeaders}
                  onChange={(items) => updateWorkspaceSettings({ defaultHeaders: items })}
                  keyLabel="请求头"
                  valueLabel="值"
                  keyPlaceholder="例如 X-Request-Id"
                  valuePlaceholder="例如 {{$uuid}}"
                  addLabel="添加默认请求头"
                  keySuggestions={DEFAULT_HEADER_SUGGESTIONS}
                  emptyHint="暂无默认请求头，点击下方按钮添加"
                />
              </div>
            </div>
          </section>
        </div>
      )}
    </Modal>
  );
}
