import { useEffect, useRef, useState, type ChangeEvent, type MouseEvent } from 'react';
import {
  AlarmClock,
  BookOpen,
  Braces,
  Check,
  ChevronDown,
  ClipboardPaste,
  Columns2,
  Combine,
  Copy,
  Download,
  Feather,
  FileJson,
  FilePlus,
  FileText,
  FileX,
  Folder,
  FolderPlus,
  GitBranch,
  Globe,
  HardDrive,
  Info,
  ListChecks,
  Moon,
  Palette,
  Pencil,
  Plus,
  Redo2,
  Regex,
  Replace,
  Rows2,
  Search,
  Settings2,
  SquarePlus,
  Sun,
  Trash2,
  Undo2,
  Upload,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { useActiveWorkspace, useEffectiveTheme } from '../store/selectors';
import { downloadJson, safeFilename } from '../lib/download';
import { buildRequestExport, buildWorkspaceExport, parseImportText } from '../lib/importExport';
import {
  editCopy,
  editPaste,
  editRedo,
  editUndo,
  type EditActionResult,
} from '../lib/textEditing';
import { focusedRequestId } from '../lib/panes';
import { THEME_PRESETS, type ThemeMode } from '../lib/theme';
import { requestInlineRename } from '../lib/uiEvents';
import {
  DEFAULT_WORKSPACE_COLOR,
  WORKSPACE_COLOR_PRESETS,
  contrastTextColor,
  normalizeWorkspaceColor,
} from '../lib/workspaceColors';
import { Modal } from './Modal';
import { ConfirmDialog } from './ConfirmDialog';
import { ThemeDialog } from './ThemeDialog';
import { SearchDialog, type SearchDialogMode } from './SearchDialog';
import { JsonToolDialog } from './JsonToolDialog';
import { RegexToolDialog } from './RegexToolDialog';
import { AlarmDialog } from './AlarmDialog';
import { BatchRequestDialog } from './BatchRequestDialog';
import { ExtensionsDialog } from './ExtensionsDialog';
import { StorageSettingsDialog } from './StorageSettingsDialog';
import { WorkspaceSettingsDialog } from './WorkspaceSettingsDialog';

type MenuName =
  | 'app'
  | 'edit'
  | 'view'
  | 'search'
  | 'tools'
  | 'help'
  | 'workspace'
  | 'workspaceSettings'
  | 'advanced'
  | 'environment'
  | 'export'
  | null;
type ToolDialogId = 'json' | 'regex' | 'alarm' | 'batch';

const THEME_ICONS: Record<Exclude<ThemeMode, 'custom'>, typeof Moon> = {
  dark: Moon,
  light: Sun,
  sepia: FileText,
};

interface WorkspaceFormState {
  mode: 'create' | 'rename';
  name: string;
  description: string;
  color: string;
}

export function TitleBar() {
  const workspace = useActiveWorkspace();
  const workspaces = useAppStore((state) => state.workspaces);
  const activeWorkspaceId = useAppStore((state) => state.activeWorkspaceId);
  const openDialog = useAppStore((state) => state.openDialog);
  const openSidePanel = useAppStore((state) => state.openSidePanel);
  const addRequest = useAppStore((state) => state.addRequest);
  const addFolder = useAppStore((state) => state.addFolder);
  const closeTab = useAppStore((state) => state.closeTab);
  const createWorkspace = useAppStore((state) => state.createWorkspace);
  const updateWorkspace = useAppStore((state) => state.updateWorkspace);
  const deleteWorkspace = useAppStore((state) => state.deleteWorkspace);
  const duplicateWorkspace = useAppStore((state) => state.duplicateWorkspace);
  const setActiveWorkspace = useAppStore((state) => state.setActiveWorkspace);
  const setActiveEnvironment = useAppStore((state) => state.setActiveEnvironment);
  const applyImport = useAppStore((state) => state.applyImport);
  const toast = useAppStore((state) => state.toast);
  const theme = useEffectiveTheme();
  const setThemeMode = useAppStore((state) => state.setThemeMode);
  const splitEditor = useAppStore((state) => state.splitEditor);
  const mergeEditors = useAppStore((state) => state.mergeEditors);
  const resetWorkspaceSettings = useAppStore((state) => state.resetWorkspaceSettings);

  const [menu, setMenu] = useState<MenuName>(null);
  const [customThemeOpen, setCustomThemeOpen] = useState(false);
  const [searchDialog, setSearchDialog] = useState<{ mode: SearchDialogMode } | null>(null);
  const [toolDialog, setToolDialog] = useState<ToolDialogId | null>(null);
  const [extensionsOpen, setExtensionsOpen] = useState(false);
  const [workspaceSettingsOpen, setWorkspaceSettingsOpen] = useState(false);
  const [storageSettingsOpen, setStorageSettingsOpen] = useState(false);
  const [workspaceForm, setWorkspaceForm] = useState<WorkspaceFormState | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!menu) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setMenu(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menu]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (toolDialog !== null || extensionsOpen || workspaceSettingsOpen || storageSettingsOpen) return;
      if (!(event.ctrlKey || event.metaKey) || event.altKey || !event.shiftKey) return;
      const key = event.key.toLowerCase();
      if (key !== 'f' && key !== 'h') return;
      event.preventDefault();
      setMenu(null);
      setSearchDialog({ mode: key === 'h' ? 'replace' : 'search' });
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toolDialog, extensionsOpen, workspaceSettingsOpen, storageSettingsOpen]);

  const activeEnv = workspace?.environments.find((env) => env.id === workspace.activeEnvironmentId) ?? null;
  const activeRequestId = focusedRequestId(workspace);
  const activeRequest = activeRequestId ? workspace?.requests[activeRequestId] : undefined;
  const splitPane = workspace?.splitPane ?? null;
  const requestCount = workspace ? Object.keys(workspace.requests).length : 0;
  const workspaceOverrides = workspace?.settings
    ? [
        workspace.settings.theme !== 'inherit',
        workspace.settings.uiFontId !== null || workspace.settings.monoFontId !== null,
        workspace.settings.network.timeoutMs !== null ||
          workspace.settings.network.followRedirects !== null ||
          workspace.settings.network.maxResponseBytes !== null,
        workspace.settings.defaultHeaders.some((header) => header.enabled && header.key.trim() !== ''),
      ].filter(Boolean).length
    : 0;

  const handleImportFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = parseImportText(text);
      const message = applyImport(parsed);
      toast(message, 'success');
    } catch (error) {
      toast(`导入失败：${error instanceof Error ? error.message : String(error)}`, 'error');
    }
  };

  const handleExportWorkspace = () => {
    if (!workspace) return;
    downloadJson(`${safeFilename(workspace.name)}.egret.json`, buildWorkspaceExport(workspace));
    setMenu(null);
    toast(`已导出工作区「${workspace.name}」`, 'success');
  };

  const handleExportRequest = () => {
    if (!activeRequest) return;
    downloadJson(`${safeFilename(activeRequest.name)}.egret-request.json`, buildRequestExport(activeRequest));
    setMenu(null);
    toast(`已导出请求「${activeRequest.name}」`, 'success');
  };

  const submitWorkspaceForm = () => {
    if (!workspaceForm) return;
    const name = workspaceForm.name.trim();
    if (!name) {
      toast('工作区名称不能为空', 'warning');
      return;
    }
    if (workspaceForm.mode === 'create') {
      createWorkspace(name, workspaceForm.description, workspaceForm.color);
      toast(`已创建工作区「${name}」`, 'success');
    } else {
      updateWorkspace(activeWorkspaceId, { name, description: workspaceForm.description, color: workspaceForm.color });
    }
    setWorkspaceForm(null);
  };

  const handleNewRequest = () => {
    setMenu(null);
    const requestId = addRequest(null, { open: true });
    requestInlineRename(requestId, 'request');
  };

  const handleCloseRequest = () => {
    setMenu(null);
    if (activeRequestId) closeTab(activeRequestId);
  };

  const handleNewFolder = () => {
    setMenu(null);
    const folderId = addFolder(null);
    requestInlineRename(folderId, 'folder');
  };

  const handleNewBrowserTab = () => {
    setMenu(null);
    if (typeof chrome !== 'undefined' && chrome.tabs?.create && chrome.runtime?.getURL) {
      void chrome.tabs.create({ url: chrome.runtime.getURL('index.html') });
      return;
    }
    window.open(window.location.href, '_blank', 'noopener');
  };

  const runEditAction = async (action: () => EditActionResult | Promise<EditActionResult>) => {
    setMenu(null);
    const result = await action();
    if (!result.ok && result.message) toast(result.message, 'warning');
  };

  const keepFocusOnMouseDown = (event: MouseEvent) => event.preventDefault();

  return (
    <header className="titlebar">
      <div className="brand" title="Egret API Studio">
        <span className="brand-mark">
          <Feather size={15} strokeWidth={2.2} />
        </span>
      </div>

      <nav className="app-menubar" aria-label="应用菜单栏">
        <div className="menu-anchor">
          <button
            type="button"
            className={`menubar-btn ${menu === 'app' ? 'active' : ''}`}
            onClick={() => setMenu(menu === 'app' ? null : 'app')}
            aria-haspopup="menu"
          >
            应用
          </button>
          {menu === 'app' && (
            <>
              <div className="menu-scrim" onMouseDown={() => setMenu(null)} />
              <div className="dropdown app-menu" role="menu">
                <button
                  type="button"
                  className="dropdown-item"
                  onClick={() => {
                    setMenu(null);
                    openSidePanel('settings');
                  }}
                >
                  <Settings2 size={13} />
                  <span className="flex-1">打开设置…</span>
                </button>
                <div className="dropdown-sep" />
                <button type="button" className="dropdown-item" onClick={handleNewRequest}>
                  <FilePlus size={13} />
                  <span className="flex-1">新建请求</span>
                  <span className="dropdown-shortcut">Ctrl+N</span>
                </button>
                <button
                  type="button"
                  className="dropdown-item"
                  onClick={handleCloseRequest}
                  disabled={!activeRequestId}
                  title={activeRequestId ? '关闭当前请求' : '当前没有打开的请求'}
                >
                  <FileX size={13} />
                  <span className="flex-1">关闭请求</span>
                </button>
                <button type="button" className="dropdown-item" onClick={handleNewFolder}>
                  <FolderPlus size={13} />
                  <span className="flex-1">新建文件夹</span>
                </button>
                <div className="dropdown-sep" />
                <button type="button" className="dropdown-item" onClick={handleNewBrowserTab}>
                  <SquarePlus size={13} />
                  <span className="flex-1">新建标签页</span>
                  <span className="dropdown-meta">浏览器</span>
                </button>
              </div>
            </>
          )}
        </div>

        <div className="menu-anchor">
          <button
            type="button"
            className={`menubar-btn ${menu === 'edit' ? 'active' : ''}`}
            onMouseDown={keepFocusOnMouseDown}
            onClick={() => setMenu(menu === 'edit' ? null : 'edit')}
            aria-haspopup="menu"
          >
            编辑
          </button>
          {menu === 'edit' && (
            <>
              <div className="menu-scrim" onMouseDown={() => setMenu(null)} />
              <div className="dropdown edit-menu" role="menu">
                <button
                  type="button"
                  className="dropdown-item"
                  onMouseDown={keepFocusOnMouseDown}
                  onClick={() => void runEditAction(editUndo)}
                >
                  <Undo2 size={13} />
                  <span className="flex-1">撤销</span>
                  <span className="dropdown-shortcut">Ctrl+Z</span>
                </button>
                <button
                  type="button"
                  className="dropdown-item"
                  onMouseDown={keepFocusOnMouseDown}
                  onClick={() => void runEditAction(editRedo)}
                >
                  <Redo2 size={13} />
                  <span className="flex-1">恢复</span>
                  <span className="dropdown-shortcut">Ctrl+Y</span>
                </button>
                <div className="dropdown-sep" />
                <button
                  type="button"
                  className="dropdown-item"
                  onMouseDown={keepFocusOnMouseDown}
                  onClick={() => void runEditAction(editCopy)}
                >
                  <Copy size={13} />
                  <span className="flex-1">复制</span>
                  <span className="dropdown-shortcut">Ctrl+C</span>
                </button>
                <button
                  type="button"
                  className="dropdown-item"
                  onMouseDown={keepFocusOnMouseDown}
                  onClick={() => void runEditAction(editPaste)}
                >
                  <ClipboardPaste size={13} />
                  <span className="flex-1">粘贴</span>
                  <span className="dropdown-shortcut">Ctrl+V</span>
                </button>
              </div>
            </>
          )}
        </div>

        <div className="menu-anchor">
          <button
            type="button"
            className={`menubar-btn ${menu === 'view' ? 'active' : ''}`}
            onClick={() => setMenu(menu === 'view' ? null : 'view')}
            aria-haspopup="menu"
            data-menu="view"
          >
            视图
          </button>
          {menu === 'view' && (
            <>
              <div className="menu-scrim" onMouseDown={() => setMenu(null)} />
              <div className="dropdown view-menu" role="menu" aria-label="视图菜单">
                <div className="dropdown-caption">主题</div>
                {THEME_PRESETS.map((preset) => {
                  const Icon = THEME_ICONS[preset.id];
                  const selected = theme.mode === preset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={selected}
                      className={`dropdown-item theme-menu-item ${selected ? 'selected' : ''}`}
                      data-theme-option={preset.id}
                      onClick={() => {
                        setThemeMode(preset.id);
                        setMenu(null);
                      }}
                    >
                      <span className="dropdown-check">{selected && <Check size={12} />}</span>
                      <span className="theme-menu-swatches" aria-hidden="true">
                        {preset.swatches.map((color) => (
                          <span key={color} className="theme-menu-swatch" style={{ background: color }} />
                        ))}
                      </span>
                      <Icon size={13} />
                      <span className="flex-1">{preset.label}</span>
                      <span className="dropdown-meta">{preset.hint}</span>
                    </button>
                  );
                })}
                <button
                  type="button"
                  role="menuitem"
                  className={`dropdown-item theme-menu-item ${theme.mode === 'custom' ? 'selected' : ''}`}
                  data-theme-option="custom"
                  onClick={() => {
                    setThemeMode('custom');
                    setMenu(null);
                    setCustomThemeOpen(true);
                  }}
                >
                  <span className="dropdown-check">{theme.mode === 'custom' && <Check size={12} />}</span>
                  <span className="theme-menu-swatches" aria-hidden="true">
                    <span className="theme-menu-swatch" style={{ background: theme.custom.background }} />
                    <span className="theme-menu-swatch" style={{ background: theme.custom.surface }} />
                    <span className="theme-menu-swatch" style={{ background: theme.custom.text }} />
                    <span className="theme-menu-swatch" style={{ background: theme.custom.accent }} />
                  </span>
                  <Palette size={13} />
                  <span className="flex-1">自定义主题…</span>
                  <span className="dropdown-meta">调色板</span>
                </button>
                <div className="dropdown-sep" />
                <div className="dropdown-caption">编辑器布局</div>
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={splitPane?.orientation === 'horizontal'}
                  className={`dropdown-item ${splitPane?.orientation === 'horizontal' ? 'selected' : ''}`}
                  data-layout-option="horizontal"
                  onClick={() => {
                    splitEditor('horizontal');
                    setMenu(null);
                  }}
                >
                  <span className="dropdown-check">{splitPane?.orientation === 'horizontal' && <Check size={12} />}</span>
                  <Columns2 size={13} />
                  <span className="flex-1">左右拆分</span>
                  <span className="dropdown-meta">{splitPane ? '调整方向' : '独立标签栏'}</span>
                </button>
                <button
                  type="button"
                  role="menuitemradio"
                  aria-checked={splitPane?.orientation === 'vertical'}
                  className={`dropdown-item ${splitPane?.orientation === 'vertical' ? 'selected' : ''}`}
                  data-layout-option="vertical"
                  onClick={() => {
                    splitEditor('vertical');
                    setMenu(null);
                  }}
                >
                  <span className="dropdown-check">{splitPane?.orientation === 'vertical' && <Check size={12} />}</span>
                  <Rows2 size={13} />
                  <span className="flex-1">上下拆分</span>
                  <span className="dropdown-meta">{splitPane ? '调整方向' : '独立标签栏'}</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  data-layout-option="merge"
                  disabled={!splitPane}
                  title={splitPane ? '将拆分窗格的标签合并回单页' : '当前没有拆分窗格'}
                  onClick={() => {
                    mergeEditors();
                    setMenu(null);
                  }}
                >
                  <span className="dropdown-check" />
                  <Combine size={13} />
                  <span className="flex-1">合并拆分</span>
                  <span className="dropdown-meta">{splitPane ? `${splitPane.openTabs.length} 个标签` : '单页'}</span>
                </button>
              </div>
            </>
          )}
        </div>

        <div className="menu-anchor">
          <button
            type="button"
            className={`menubar-btn ${menu === 'search' ? 'active' : ''}`}
            onClick={() => setMenu(menu === 'search' ? null : 'search')}
            aria-haspopup="menu"
            data-menu="search"
          >
            搜索
          </button>
          {menu === 'search' && (
            <>
              <div className="menu-scrim" onMouseDown={() => setMenu(null)} />
              <div className="dropdown search-menu" role="menu" aria-label="搜索菜单">
                <div className="dropdown-caption">当前工作区</div>
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  data-search-action="search"
                  onClick={() => {
                    setMenu(null);
                    setSearchDialog({ mode: 'search' });
                  }}
                >
                  <Search size={13} />
                  <span className="flex-1">搜索请求…</span>
                  <span className="dropdown-shortcut">Ctrl+Shift+F</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  data-search-action="replace"
                  onClick={() => {
                    setMenu(null);
                    setSearchDialog({ mode: 'replace' });
                  }}
                >
                  <Replace size={13} />
                  <span className="flex-1">搜索并替换…</span>
                  <span className="dropdown-shortcut">Ctrl+Shift+H</span>
                </button>
                <div className="dropdown-sep" />
                <div className="search-menu-hint">
                  搜索请求标题、URL、参数、请求头、认证 Token 与环境变量，并支持批量替换
                </div>
              </div>
            </>
          )}
        </div>

        <div className="menu-anchor">
          <button
            type="button"
            className={`menubar-btn ${menu === 'tools' ? 'active' : ''}`}
            onClick={() => setMenu(menu === 'tools' ? null : 'tools')}
            aria-haspopup="menu"
            data-menu="tools"
          >
            工具
          </button>
          {menu === 'tools' && (
            <>
              <div className="menu-scrim" onMouseDown={() => setMenu(null)} />
              <div className="dropdown tools-menu" role="menu" aria-label="工具菜单">
                <div className="dropdown-caption">开发工具</div>
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  data-tool="json"
                  onClick={() => {
                    setMenu(null);
                    setToolDialog('json');
                  }}
                >
                  <Braces size={13} />
                  <span className="flex-1">JSON 格式化…</span>
                  <span className="dropdown-meta">校验 / 压缩</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  data-tool="regex"
                  onClick={() => {
                    setMenu(null);
                    setToolDialog('regex');
                  }}
                >
                  <Regex size={13} />
                  <span className="flex-1">正则测试…</span>
                  <span className="dropdown-meta">捕获组</span>
                </button>
                <div className="dropdown-sep" />
                <div className="dropdown-caption">工作区与效率</div>
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  data-tool="docs"
                  onClick={() => {
                    setMenu(null);
                    openDialog({ type: 'docs', scope: { type: 'workspace' } });
                  }}
                >
                  <BookOpen size={13} />
                  <span className="flex-1">生成 Markdown 文档…</span>
                  <span className="dropdown-meta">API 文档</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  data-tool="batch"
                  onClick={() => {
                    setMenu(null);
                    setToolDialog('batch');
                  }}
                >
                  <ListChecks size={13} />
                  <span className="flex-1">批量请求…</span>
                  <span className="dropdown-meta">{requestCount} 个请求</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  data-tool="alarm"
                  onClick={() => {
                    setMenu(null);
                    setToolDialog('alarm');
                  }}
                >
                  <AlarmClock size={13} />
                  <span className="flex-1">闹钟…</span>
                  <span className="dropdown-meta">倒计时 / 定点</span>
                </button>
                <div className="dropdown-sep" />
                <div className="tools-menu-hint">
                  JSON 格式化、正则测试与闹钟在本地运行；批量请求会通过后台发送并写入调用历史。
                </div>
              </div>
            </>
          )}
        </div>

        <button
          type="button"
          className={`menubar-btn ${extensionsOpen ? 'active' : ''}`}
          onClick={() => {
            setMenu(null);
            setExtensionsOpen(true);
          }}
          data-menu="extensions"
          title="打开扩展中心"
        >
          扩展
        </button>

        <div className="menu-anchor">
          <button
            type="button"
            className={`menubar-btn ${menu === 'workspaceSettings' ? 'active' : ''}`}
            onClick={() => setMenu(menu === 'workspaceSettings' ? null : 'workspaceSettings')}
            aria-haspopup="menu"
            data-menu="workspace-settings"
          >
            工作区
          </button>
          {menu === 'workspaceSettings' && (
            <>
              <div className="menu-scrim" onMouseDown={() => setMenu(null)} />
              <div
                className="dropdown workspace-settings-menu"
                role="menu"
                aria-label="工作区菜单"
                data-workspace-menu
              >
                <div className="dropdown-caption">
                  当前工作区：{workspace?.name ?? '未选择'}
                </div>
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  data-workspace-action="settings"
                  onClick={() => {
                    setMenu(null);
                    setWorkspaceSettingsOpen(true);
                  }}
                >
                  <Settings2 size={13} />
                  <span className="flex-1">工作区设置…</span>
                  <span className="dropdown-meta">{workspaceOverrides > 0 ? `${workspaceOverrides} 项覆盖` : '跟随应用'}</span>
                </button>
                <div className="dropdown-sep" />
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  data-workspace-action="new"
                  onClick={() => {
                    setMenu(null);
                    setWorkspaceForm({ mode: 'create', name: '', description: '', color: DEFAULT_WORKSPACE_COLOR });
                  }}
                >
                  <Plus size={13} />
                  <span className="flex-1">新建工作区…</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  data-workspace-action="edit"
                  onClick={() => {
                    setMenu(null);
                    setWorkspaceForm({
                      mode: 'rename',
                      name: workspace?.name ?? '',
                      description: workspace?.description ?? '',
                      color: normalizeWorkspaceColor(workspace?.color),
                    });
                  }}
                >
                  <Pencil size={13} />
                  <span className="flex-1">重命名 / 编辑当前工作区…</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  data-workspace-action="duplicate"
                  onClick={() => {
                    const id = duplicateWorkspace(activeWorkspaceId);
                    setMenu(null);
                    if (id) toast('已复制当前工作区（含工作区设置）', 'success');
                  }}
                >
                  <Copy size={13} />
                  <span className="flex-1">复制当前工作区</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  data-workspace-action="reset-settings"
                  onClick={() => {
                    resetWorkspaceSettings();
                    setMenu(null);
                    toast('已恢复当前工作区的默认设置', 'success');
                  }}
                >
                  <Undo2 size={13} />
                  <span className="flex-1">重置工作区设置</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item danger"
                  data-workspace-action="delete"
                  disabled={workspaces.length <= 1}
                  title={workspaces.length <= 1 ? '至少保留一个工作区' : undefined}
                  onClick={() => {
                    setMenu(null);
                    setConfirmDelete(true);
                  }}
                >
                  <Trash2 size={13} />
                  <span className="flex-1">删除当前工作区</span>
                </button>
                <div className="dropdown-sep" />
                <div className="workspace-settings-menu-hint">
                  工作区可单独设置主题、界面 / 代码字体、网络默认值与默认请求头，未覆盖项跟随「应用 → 打开设置…」。
                </div>
              </div>
            </>
          )}
        </div>

        <div className="menu-anchor">
          <button
            type="button"
            className={`menubar-btn ${menu === 'advanced' ? 'active' : ''}`}
            onClick={() => setMenu(menu === 'advanced' ? null : 'advanced')}
            aria-haspopup="menu"
            data-menu="advanced"
          >
            高级
          </button>
          {menu === 'advanced' && (
            <>
              <div className="menu-scrim" onMouseDown={() => setMenu(null)} />
              <div className="dropdown advanced-menu" role="menu" aria-label="高级菜单" data-advanced-menu>
                <button
                  type="button"
                  role="menuitem"
                  className="dropdown-item"
                  data-advanced-action="storage"
                  onClick={() => {
                    setMenu(null);
                    setStorageSettingsOpen(true);
                  }}
                >
                  <HardDrive size={13} />
                  <span className="flex-1">存储设置…</span>
                  <span className="dropdown-meta">本地存储</span>
                </button>
                <div className="dropdown-sep" />
                <div className="advanced-menu-hint">
                  查看扩展在浏览器本地占用的存储空间，并在二次确认与 10 秒等待后清空全部数据、重启应用。
                </div>
              </div>
            </>
          )}
        </div>

        <div className="menu-anchor">
          <button
            type="button"
            className={`menubar-btn ${menu === 'help' ? 'active' : ''}`}
            onClick={() => setMenu(menu === 'help' ? null : 'help')}
            aria-haspopup="menu"
          >
            帮助
          </button>
          {menu === 'help' && (
            <>
              <div className="menu-scrim" onMouseDown={() => setMenu(null)} />
              <div className="dropdown help-menu" role="menu">
                <button
                  type="button"
                  className="dropdown-item"
                  onClick={() => {
                    setMenu(null);
                    openSidePanel('about');
                  }}
                >
                  <Info size={13} />
                  <span className="flex-1">关于</span>
                </button>
              </div>
            </>
          )}
        </div>
      </nav>

      <div className="titlebar-divider" />

      <div className="menu-anchor">
        <button
          type="button"
          className={`titlebar-btn workspace-switch ${menu === 'workspace' ? 'active' : ''}`}
          onClick={() => setMenu(menu === 'workspace' ? null : 'workspace')}
          title="切换 / 管理工作区"
        >
          <Folder size={13} style={{ color: normalizeWorkspaceColor(workspace?.color) }} />
          <span className="titlebar-btn-label ellipsis">{workspace?.name ?? '工作区'}</span>
          <ChevronDown size={12} />
        </button>
        {menu === 'workspace' && (
          <>
            <div className="menu-scrim" onMouseDown={() => setMenu(null)} />
            <div className="dropdown workspace-menu">
              <div className="dropdown-caption">工作区</div>
              <div className="dropdown-scroll">
                {workspaces.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    className={`dropdown-item ${item.id === activeWorkspaceId ? 'selected' : ''}`}
                    onClick={() => {
                      setActiveWorkspace(item.id);
                      setMenu(null);
                    }}
                  >
                    <span className="dropdown-check">{item.id === activeWorkspaceId && <Check size={12} />}</span>
                    <span
                      className="workspace-color-dot"
                      style={{ backgroundColor: normalizeWorkspaceColor(item.color) }}
                      aria-hidden="true"
                    />
                    <span className="ellipsis flex-1">{item.name}</span>
                    <span className="dropdown-meta">{Object.keys(item.requests).length}</span>
                  </button>
                ))}
              </div>
              <div className="dropdown-sep" />
              <button
                type="button"
                className="dropdown-item"
                onClick={() => {
                  setMenu(null);
                  setWorkspaceForm({ mode: 'create', name: '', description: '', color: DEFAULT_WORKSPACE_COLOR });
                }}
              >
                <Plus size={13} /> 新建工作区…
              </button>
              <button
                type="button"
                className="dropdown-item"
                onClick={() => {
                  setMenu(null);
                  setWorkspaceForm({
                    mode: 'rename',
                    name: workspace?.name ?? '',
                    description: workspace?.description ?? '',
                    color: normalizeWorkspaceColor(workspace?.color),
                  });
                }}
              >
                <Pencil size={13} /> 重命名 / 编辑当前工作区…
              </button>
              <button
                type="button"
                className="dropdown-item"
                onClick={() => {
                  const id = duplicateWorkspace(activeWorkspaceId);
                  setMenu(null);
                  if (id) toast('已复制当前工作区', 'success');
                }}
              >
                <Copy size={13} /> 复制当前工作区
              </button>
              <button
                type="button"
                className="dropdown-item danger"
                disabled={workspaces.length <= 1}
                title={workspaces.length <= 1 ? '至少保留一个工作区' : undefined}
                onClick={() => {
                  setMenu(null);
                  setConfirmDelete(true);
                }}
              >
                <Trash2 size={13} /> 删除当前工作区
              </button>
            </div>
          </>
        )}
      </div>

      <div className="titlebar-sep" />

      <div className="menu-anchor">
        <button
          type="button"
          className={`titlebar-btn env-switch ${menu === 'environment' ? 'active' : ''}`}
          onClick={() => setMenu(menu === 'environment' ? null : 'environment')}
          title="切换当前环境"
        >
          <Globe size={13} />
          <span className="titlebar-btn-label ellipsis">{activeEnv?.name ?? '无环境'}</span>
          <span className="env-var-count" title="已启用变量数量">
            {activeEnv ? activeEnv.variables.filter((v) => v.enabled && v.key.trim()).length : 0}
          </span>
          <ChevronDown size={12} />
        </button>
        {menu === 'environment' && (
          <>
            <div className="menu-scrim" onMouseDown={() => setMenu(null)} />
            <div className="dropdown env-menu">
              <div className="dropdown-caption">当前环境</div>
              <div className="dropdown-scroll">
                <button
                  type="button"
                  className={`dropdown-item ${workspace?.activeEnvironmentId == null ? 'selected' : ''}`}
                  onClick={() => {
                    setActiveEnvironment(null);
                    setMenu(null);
                  }}
                >
                  <span className="dropdown-check">{workspace?.activeEnvironmentId == null && <Check size={12} />}</span>
                  <span className="flex-1 muted">不使用环境</span>
                </button>
                {workspace?.environments.map((env) => (
                  <button
                    key={env.id}
                    type="button"
                    className={`dropdown-item ${env.id === workspace.activeEnvironmentId ? 'selected' : ''}`}
                    onClick={() => {
                      setActiveEnvironment(env.id);
                      setMenu(null);
                    }}
                  >
                    <span className="dropdown-check">{env.id === workspace.activeEnvironmentId && <Check size={12} />}</span>
                    <span className="ellipsis flex-1">{env.name}</span>
                    <span className="dropdown-meta">{env.variables.filter((v) => v.enabled && v.key.trim()).length} 变量</span>
                  </button>
                ))}
              </div>
              <div className="dropdown-sep" />
              <button
                type="button"
                className="dropdown-item"
                onClick={() => {
                  setMenu(null);
                  openDialog({ type: 'environments', envId: workspace?.activeEnvironmentId ?? undefined });
                }}
              >
                <Settings2 size={13} /> 管理环境变量…
              </button>
            </div>
          </>
        )}
      </div>

      <div className="titlebar-spacer" />

      <button
        type="button"
        className="titlebar-btn"
        onClick={() => openDialog({ type: 'docs', scope: { type: 'workspace' } })}
        title="根据当前工作区自动生成 Markdown API 文档"
      >
        <BookOpen size={13} />
        <span className="titlebar-btn-label">API 文档</span>
      </button>

      <button type="button" className="titlebar-btn" onClick={() => fileInputRef.current?.click()} title="导入工作区 / 集合 / 请求 / Postman 文件">
        <Upload size={13} />
        <span className="titlebar-btn-label">导入</span>
      </button>
      <input
        ref={fileInputRef}
        type="file"
        accept=".json,application/json"
        className="visually-hidden"
        onChange={handleImportFile}
        tabIndex={-1}
      />

      <div className="menu-anchor">
        <button
          type="button"
          className={`titlebar-btn ${menu === 'export' ? 'active' : ''}`}
          onClick={() => setMenu(menu === 'export' ? null : 'export')}
          title="导出当前工作区或请求"
        >
          <Download size={13} />
          <span className="titlebar-btn-label">导出</span>
          <ChevronDown size={11} />
        </button>
        {menu === 'export' && (
          <>
            <div className="menu-scrim" onMouseDown={() => setMenu(null)} />
            <div className="dropdown export-menu dropdown-right">
              <div className="dropdown-caption">导出</div>
              <button type="button" className="dropdown-item" onClick={handleExportWorkspace}>
                <FileJson size={13} />
                <span className="flex-1">导出当前工作区</span>
                <span className="dropdown-meta">.egret.json</span>
              </button>
              <button type="button" className="dropdown-item" onClick={handleExportRequest} disabled={!activeRequest}>
                <FileText size={13} />
                <span className="flex-1">导出当前请求</span>
                <span className="dropdown-meta">.json</span>
              </button>
              <div className="dropdown-sep" />
              <button
                type="button"
                className="dropdown-item"
                onClick={() => {
                  setMenu(null);
                  openDialog({ type: 'docs', scope: { type: 'workspace' } });
                }}
              >
                <BookOpen size={13} />
                <span className="flex-1">生成 API 文档</span>
                <span className="dropdown-meta">Markdown</span>
              </button>
            </div>
          </>
        )}
      </div>

      <Modal
        open={workspaceForm !== null}
        title={workspaceForm?.mode === 'create' ? '新建工作区' : '编辑工作区'}
        icon={<Folder size={15} style={{ color: workspaceForm ? workspaceForm.color : undefined }} />}
        onClose={() => setWorkspaceForm(null)}
        width={460}
        footer={
          <>
            <button type="button" className="btn" onClick={() => setWorkspaceForm(null)}>
              取消
            </button>
            <button type="button" className="btn btn-primary" onClick={submitWorkspaceForm}>
              保存
            </button>
          </>
        }
      >
        {workspaceForm && (
          <div className="form-grid">
            <label className="field">
              <span className="field-label">工作区名称</span>
              <input
                className="text-input"
                value={workspaceForm.name}
                autoFocus
                placeholder="例如：订单服务调试"
                onChange={(event) => setWorkspaceForm({ ...workspaceForm, name: event.target.value })}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') submitWorkspaceForm();
                }}
              />
            </label>
            <label className="field">
              <span className="field-label">描述（可选，将写入 API 文档）</span>
              <textarea
                className="text-input textarea"
                rows={3}
                value={workspaceForm.description}
                placeholder="这个工作区用于…"
                onChange={(event) => setWorkspaceForm({ ...workspaceForm, description: event.target.value })}
              />
            </label>
            <div className="field">
              <span className="field-label">主题颜色（状态栏工作区标签背景）</span>
              <div className="workspace-color-field">
                <div className="workspace-color-swatches" role="radiogroup" aria-label="工作区主题颜色">
                  {WORKSPACE_COLOR_PRESETS.map((preset) => {
                    const selected = normalizeWorkspaceColor(workspaceForm.color) === preset.value;
                    return (
                      <button
                        key={preset.value}
                        type="button"
                        className={`color-swatch ${selected ? 'selected' : ''}`}
                        style={{ backgroundColor: preset.value, color: contrastTextColor(preset.value) }}
                        title={preset.name}
                        aria-label={preset.name}
                        aria-pressed={selected}
                        data-color={preset.value}
                        onClick={() => setWorkspaceForm({ ...workspaceForm, color: preset.value })}
                      >
                        {selected && <Check size={11} strokeWidth={2.6} />}
                      </button>
                    );
                  })}
                </div>
                <label className="workspace-color-custom" title="自定义主题颜色">
                  <input
                    type="color"
                    value={normalizeWorkspaceColor(workspaceForm.color)}
                    aria-label="自定义主题颜色"
                    onChange={(event) =>
                      setWorkspaceForm({ ...workspaceForm, color: normalizeWorkspaceColor(event.target.value) })
                    }
                  />
                  <span className="workspace-color-value">{normalizeWorkspaceColor(workspaceForm.color).toUpperCase()}</span>
                </label>
              </div>
              <div className="workspace-color-preview">
                <span className="workspace-color-preview-label">状态栏预览</span>
                <span
                  className="workspace-brand-preview"
                  style={{
                    backgroundColor: normalizeWorkspaceColor(workspaceForm.color),
                    color: contrastTextColor(workspaceForm.color),
                  }}
                >
                  <GitBranch size={11} />
                  <span className="ellipsis">{workspaceForm.name.trim() || '未命名工作区'}</span>
                </span>
              </div>
            </div>
          </div>
        )}
      </Modal>

      <ThemeDialog open={customThemeOpen} onClose={() => setCustomThemeOpen(false)} />

      <SearchDialog
        open={searchDialog !== null}
        initialMode={searchDialog?.mode ?? 'search'}
        onClose={() => setSearchDialog(null)}
      />

      <JsonToolDialog open={toolDialog === 'json'} onClose={() => setToolDialog(null)} />
      <RegexToolDialog open={toolDialog === 'regex'} onClose={() => setToolDialog(null)} />
      <AlarmDialog open={toolDialog === 'alarm'} onClose={() => setToolDialog(null)} />
      <BatchRequestDialog open={toolDialog === 'batch'} onClose={() => setToolDialog(null)} />
      <ExtensionsDialog open={extensionsOpen} onClose={() => setExtensionsOpen(false)} />
      <StorageSettingsDialog open={storageSettingsOpen} onClose={() => setStorageSettingsOpen(false)} />
      <WorkspaceSettingsDialog open={workspaceSettingsOpen} onClose={() => setWorkspaceSettingsOpen(false)} />

      <ConfirmDialog
        open={confirmDelete}
        title="删除工作区"
        message={`确定删除工作区「${workspace?.name ?? ''}」吗？其中的 ${requestCount} 个请求和 ${workspace?.environments.length ?? 0} 个环境将一并删除，操作无法撤销。`}
        confirmLabel="删除工作区"
        danger
        onCancel={() => setConfirmDelete(false)}
        onConfirm={() => {
          const ok = deleteWorkspace(activeWorkspaceId);
          setConfirmDelete(false);
          toast(ok ? '工作区已删除' : '至少保留一个工作区', ok ? 'info' : 'warning');
        }}
      />
    </header>
  );
}
