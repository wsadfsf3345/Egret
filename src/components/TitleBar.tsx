import { useRef, useState, type ChangeEvent } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  Copy,
  Download,
  Feather,
  FileJson,
  FileText,
  Folder,
  Globe,
  Pencil,
  Plus,
  Settings2,
  Trash2,
  Upload,
} from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { useActiveWorkspace } from '../store/selectors';
import { downloadJson, safeFilename } from '../lib/download';
import { buildRequestExport, buildWorkspaceExport, parseImportText } from '../lib/importExport';
import { Modal } from './Modal';
import { ConfirmDialog } from './ConfirmDialog';

type MenuName = 'workspace' | 'environment' | 'export' | null;

interface WorkspaceFormState {
  mode: 'create' | 'rename';
  name: string;
  description: string;
}

export function TitleBar() {
  const workspace = useActiveWorkspace();
  const workspaces = useAppStore((state) => state.workspaces);
  const activeWorkspaceId = useAppStore((state) => state.activeWorkspaceId);
  const openDialog = useAppStore((state) => state.openDialog);
  const createWorkspace = useAppStore((state) => state.createWorkspace);
  const updateWorkspace = useAppStore((state) => state.updateWorkspace);
  const deleteWorkspace = useAppStore((state) => state.deleteWorkspace);
  const duplicateWorkspace = useAppStore((state) => state.duplicateWorkspace);
  const setActiveWorkspace = useAppStore((state) => state.setActiveWorkspace);
  const setActiveEnvironment = useAppStore((state) => state.setActiveEnvironment);
  const applyImport = useAppStore((state) => state.applyImport);
  const toast = useAppStore((state) => state.toast);

  const [menu, setMenu] = useState<MenuName>(null);
  const [workspaceForm, setWorkspaceForm] = useState<WorkspaceFormState | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeEnv = workspace?.environments.find((env) => env.id === workspace.activeEnvironmentId) ?? null;
  const activeRequest = workspace?.activeTabId ? workspace.requests[workspace.activeTabId] : undefined;
  const requestCount = workspace ? Object.keys(workspace.requests).length : 0;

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
      createWorkspace(name, workspaceForm.description);
      toast(`已创建工作区「${name}」`, 'success');
    } else {
      updateWorkspace(activeWorkspaceId, { name, description: workspaceForm.description });
    }
    setWorkspaceForm(null);
  };

  return (
    <header className="titlebar">
      <div className="brand" title="Egret API Studio">
        <span className="brand-mark">
          <Feather size={15} strokeWidth={2.2} />
        </span>
        <span className="brand-name">EGRET</span>
        <span className="brand-sub">API STUDIO</span>
      </div>

      <div className="titlebar-divider" />

      <div className="menu-anchor">
        <button
          type="button"
          className={`titlebar-btn workspace-switch ${menu === 'workspace' ? 'active' : ''}`}
          onClick={() => setMenu(menu === 'workspace' ? null : 'workspace')}
          title="切换 / 管理工作区"
        >
          <Folder size={13} />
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
                  setWorkspaceForm({ mode: 'create', name: '', description: '' });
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
        icon={<Folder size={15} />}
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
          </div>
        )}
      </Modal>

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
