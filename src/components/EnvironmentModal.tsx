import { useEffect, useMemo, useState } from 'react';
import clsx from 'clsx';
import {
  Braces,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  EyeOff,
  Globe,
  KeyRound,
  Lock,
  Plus,
  Trash2,
} from 'lucide-react';
import type { EnvVariable } from '../types';
import { createVariable } from '../lib/defaults';
import { DYNAMIC_VARIABLES } from '../lib/request';
import { useAppStore } from '../store/useAppStore';
import { useActiveWorkspace } from '../store/selectors';
import { ConfirmDialog } from './ConfirmDialog';
import { Modal } from './Modal';
import { useVariableRenamePrompt } from './VariableRenamePrompt';

export function EnvironmentModal() {
  const workspace = useActiveWorkspace();
  const dialog = useAppStore((state) => state.dialog);
  const closeDialog = useAppStore((state) => state.closeDialog);
  const addEnvironment = useAppStore((state) => state.addEnvironment);
  const updateEnvironment = useAppStore((state) => state.updateEnvironment);
  const deleteEnvironment = useAppStore((state) => state.deleteEnvironment);
  const duplicateEnvironment = useAppStore((state) => state.duplicateEnvironment);
  const setActiveEnvironment = useAppStore((state) => state.setActiveEnvironment);
  const setEnvVariables = useAppStore((state) => state.setEnvVariables);
  const toast = useAppStore((state) => state.toast);
  const { trackKeyFocus, trackKeyBlur, prompt: renamePrompt } = useVariableRenamePrompt();

  const open = dialog?.type === 'environments';
  const requestedEnvId = dialog?.type === 'environments' ? dialog.envId : undefined;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const [pendingDelete, setPendingDelete] = useState<{ id: string; name: string } | null>(null);

  // Choose the initial environment whenever the dialog opens.
  useEffect(() => {
    if (!open || !workspace) return;
    const envs = workspace.environments;
    const candidate = requestedEnvId && envs.some((env) => env.id === requestedEnvId)
      ? requestedEnvId
      : workspace.activeEnvironmentId && envs.some((env) => env.id === workspace.activeEnvironmentId)
        ? workspace.activeEnvironmentId
        : envs[0]?.id ?? null;
    setSelectedId(candidate);
    setRevealed(new Set());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, requestedEnvId, workspace?.id]);

  // Keep selection valid when environments are added/removed.
  useEffect(() => {
    if (!open || !workspace) return;
    if (selectedId && workspace.environments.some((env) => env.id === selectedId)) return;
    setSelectedId(workspace.environments[0]?.id ?? null);
  }, [open, workspace, selectedId]);

  const env = useMemo(
    () => (workspace && selectedId ? workspace.environments.find((item) => item.id === selectedId) ?? null : null),
    [workspace, selectedId],
  );

  if (!workspace) return null;

  const isActive = env !== null && workspace.activeEnvironmentId === env.id;

  const updateVariable = (variableId: string, patch: Partial<EnvVariable>) => {
    if (!env) return;
    setEnvVariables(
      env.id,
      env.variables.map((item) => (item.id === variableId ? { ...item, ...patch } : item)),
    );
  };

  const addVariable = () => {
    if (!env) return;
    setEnvVariables(env.id, [...env.variables, createVariable({ key: '', value: '', enabled: true, secret: false })]);
  };

  const removeVariable = (variableId: string) => {
    if (!env) return;
    setEnvVariables(env.id, env.variables.filter((item) => item.id !== variableId));
  };

  const toggleReveal = (variableId: string) => {
    setRevealed((previous) => {
      const next = new Set(previous);
      if (next.has(variableId)) next.delete(variableId);
      else next.add(variableId);
      return next;
    });
  };

  const handleAddEnvironment = () => {
    const id = addEnvironment(`环境 ${workspace.environments.length + 1}`);
    setSelectedId(id);
    toast('已新建环境，请修改名称并添加变量', 'success');
  };

  const handleDuplicate = () => {
    if (!env) return;
    const id = duplicateEnvironment(env.id);
    if (id) {
      setSelectedId(id);
      toast(`已复制环境「${env.name}」`, 'success');
    }
  };

  const handleSetActive = () => {
    if (!env) return;
    setActiveEnvironment(env.id);
    toast(`当前环境已切换为「${env.name}」`, 'success');
  };

  const handleRenameBlur = () => {
    if (!env) return;
    if (!env.name.trim()) updateEnvironment(env.id, { name: '未命名环境' });
  };

  const validCount = env ? env.variables.filter((v) => v.enabled && v.key.trim() !== '').length : 0;

  return (
    <>
      <Modal
        open={open}
        title="环境变量"
        subtitle="变量使用 {{变量名}} 语法在 URL、参数、请求头、请求体、认证中引用"
        icon={<Globe size={15} />}
        onClose={closeDialog}
        width={900}
        height="min(640px, 86vh)"
        className="env-modal"
        footer={
          <>
            <span className="modal-footer-hint">
              当前环境：<strong>{workspace.environments.find((item) => item.id === workspace.activeEnvironmentId)?.name ?? '无'}</strong>
              <span className="muted"> · 修改会立即自动保存</span>
            </span>
            <div className="toolbar-spacer" />
            <button type="button" className="btn btn-primary" onClick={closeDialog}>
              完成
            </button>
          </>
        }
      >
        <div className="env-layout">
          <aside className="env-sidebar">
            <div className="env-sidebar-head">
              <span>环境列表</span>
              <button type="button" className="icon-btn" title="新建环境" onClick={handleAddEnvironment}>
                <Plus size={14} />
              </button>
            </div>
            <div className="env-list scroll-pane">
              {workspace.environments.length === 0 && <div className="env-list-empty">还没有环境，点击右上角 + 新建。</div>}
              {workspace.environments.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={clsx('env-list-item', item.id === selectedId && 'selected')}
                  onClick={() => setSelectedId(item.id)}
                >
                  <span className="env-list-check">
                    {item.id === workspace.activeEnvironmentId ? <CheckCircle2 size={12} /> : <span className="env-list-dot" />}
                  </span>
                  <span className="ellipsis flex-1">{item.name || '未命名环境'}</span>
                  <span className="env-list-count">{item.variables.filter((v) => v.key.trim()).length}</span>
                </button>
              ))}
            </div>
            <div className="env-sidebar-foot">
              <div className="env-sidebar-caption">
                <Braces size={12} /> 内置动态变量
              </div>
              <div className="dynamic-var-list">
                {DYNAMIC_VARIABLES.map((variable) => (
                  <div key={variable.name} className="dynamic-var-row" title={variable.description}>
                    <code>{`{{${variable.name}}}`}</code>
                    <span>{variable.description}</span>
                  </div>
                ))}
              </div>
            </div>
          </aside>

          <section className="env-main">
            {!env ? (
              <div className="env-empty">
                <Globe size={28} strokeWidth={1.4} />
                <div className="env-empty-title">还没有环境</div>
                <div className="env-empty-desc">环境用于保存 baseUrl、Token 等变量，在不同服务地址之间快速切换。</div>
                <button type="button" className="btn btn-primary btn-sm" onClick={handleAddEnvironment}>
                  <Plus size={13} /> 新建环境
                </button>
              </div>
            ) : (
              <>
                <div className="env-main-head">
                  <div className="env-name-wrap">
                    <Globe size={14} className="muted" />
                    <input
                      className="env-name-input"
                      value={env.name}
                      placeholder="环境名称"
                      spellCheck={false}
                      aria-label="环境名称"
                      onChange={(event) => updateEnvironment(env.id, { name: event.target.value })}
                      onBlur={handleRenameBlur}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') event.currentTarget.blur();
                      }}
                    />
                    {isActive && (
                      <span className="badge badge-blue">
                        <Check size={11} /> 当前环境
                      </span>
                    )}
                  </div>
                  <div className="env-head-actions">
                    {!isActive && (
                      <button type="button" className="btn btn-sm btn-primary-ghost" onClick={handleSetActive}>
                        设为当前环境
                      </button>
                    )}
                    <button type="button" className="icon-btn" title="复制环境" onClick={handleDuplicate}>
                      <Copy size={14} />
                    </button>
                    <button
                      type="button"
                      className="icon-btn danger-hover"
                      title="删除环境"
                      onClick={() => setPendingDelete({ id: env.id, name: env.name || '未命名环境' })}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>

                <div className="env-table-head">
                  <span className="kv-col-check" title="启用">启用</span>
                  <span className="env-col-key">变量名</span>
                  <span className="env-col-value">值</span>
                  <span className="env-col-secret" title="标记为 Secret 后，在 API 文档中脱敏">敏感</span>
                  <span className="kv-col-remove" />
                </div>

                <div className="env-rows scroll-pane">
                  {env.variables.length === 0 && (
                    <div className="kv-empty">暂无变量。点击下方「添加变量」，例如变量名 <code>baseUrl</code>、值 <code>https://api.example.com</code>。</div>
                  )}
                  {env.variables.map((variable) => {
                    const shown = !variable.secret || revealed.has(variable.id);
                    return (
                      <div key={variable.id} className={clsx('env-row', !variable.enabled && 'disabled')}>
                        <span className="kv-col-check">
                          <input
                            type="checkbox"
                            className="checkbox"
                            checked={variable.enabled}
                            onChange={(event) => updateVariable(variable.id, { enabled: event.target.checked })}
                            aria-label="启用变量"
                          />
                        </span>
                        <span className="env-col-key">
                          <input
                            className="kv-input kv-input-key mono"
                            value={variable.key}
                            placeholder="变量名，如 baseUrl"
                            spellCheck={false}
                            autoComplete="off"
                            onFocus={(event) => trackKeyFocus(variable.id, event.currentTarget.value)}
                            onBlur={(event) => trackKeyBlur(variable.id, event.currentTarget.value)}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter') event.currentTarget.blur();
                            }}
                            onChange={(event) => updateVariable(variable.id, { key: event.target.value })}
                          />
                        </span>
                        <span className="env-col-value">
                          <span className="input-with-action">
                            <input
                              className="kv-input mono"
                              type={shown ? 'text' : 'password'}
                              value={variable.value}
                              placeholder="变量值，可在其他变量中用 {{变量名}} 引用"
                              spellCheck={false}
                              autoComplete="off"
                              onChange={(event) => updateVariable(variable.id, { value: event.target.value })}
                            />
                            {variable.secret && (
                              <button
                                type="button"
                                className="input-action"
                                title={shown ? '隐藏值' : '显示值'}
                                onClick={() => toggleReveal(variable.id)}
                              >
                                {shown ? <EyeOff size={13} /> : <Eye size={13} />}
                              </button>
                            )}
                          </span>
                        </span>
                        <span className="env-col-secret">
                          <button
                            type="button"
                            className={clsx('secret-toggle', variable.secret && 'active')}
                            title={variable.secret ? '敏感变量：文档中会脱敏，点击取消' : '标记为敏感变量（文档中脱敏）'}
                            onClick={() => updateVariable(variable.id, { secret: !variable.secret })}
                          >
                            {variable.secret ? <Lock size={12} /> : <KeyRound size={12} />}
                          </button>
                        </span>
                        <span className="kv-col-remove">
                          <button type="button" className="kv-remove" title="删除变量" onClick={() => removeVariable(variable.id)}>
                            <Trash2 size={12} />
                          </button>
                        </span>
                      </div>
                    );
                  })}
                </div>

                <div className="env-main-foot">
                  <button type="button" className="kv-add" onClick={addVariable}>
                    <Plus size={13} /> 添加变量
                  </button>
                  <div className="toolbar-spacer" />
                  <span className="env-valid-count">
                    {validCount} 个生效变量 · 当前环境最终生效 {workspace.activeEnvironmentId === env.id ? validCount : 0} 个
                  </span>
                </div>
              </>
            )}
          </section>
        </div>
      </Modal>

      <ConfirmDialog
        open={pendingDelete !== null}
        title="删除环境"
        message={`确定删除环境「${pendingDelete?.name ?? ''}」吗？其中的变量会一并删除，使用这些变量的请求将无法解析。`}
        confirmLabel="删除环境"
        danger
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (!pendingDelete) return;
          deleteEnvironment(pendingDelete.id);
          setSelectedId(null);
          toast(`已删除环境「${pendingDelete.name}」`, 'info');
          setPendingDelete(null);
        }}
      />

      {renamePrompt}
    </>
  );
}
