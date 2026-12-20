import { useEffect, useState } from 'react';
import clsx from 'clsx';
import {
  CheckCircle2,
  ChevronRight,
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
import { useAppStore } from '../store/useAppStore';
import { useActiveWorkspace } from '../store/selectors';
import { ConfirmDialog } from './ConfirmDialog';
import { useVariableRenamePrompt } from './VariableRenamePrompt';

/** Sidebar view for managing the active workspace's environments and variables. */
export function SidebarEnvironments() {
  const workspace = useActiveWorkspace();
  const addEnvironment = useAppStore((state) => state.addEnvironment);
  const updateEnvironment = useAppStore((state) => state.updateEnvironment);
  const deleteEnvironment = useAppStore((state) => state.deleteEnvironment);
  const duplicateEnvironment = useAppStore((state) => state.duplicateEnvironment);
  const setActiveEnvironment = useAppStore((state) => state.setActiveEnvironment);
  const setEnvVariables = useAppStore((state) => state.setEnvVariables);
  const toast = useAppStore((state) => state.toast);
  const { trackKeyFocus, trackKeyBlur, prompt: renamePrompt } = useVariableRenamePrompt();

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const [pendingDelete, setPendingDelete] = useState<{ id: string; name: string } | null>(null);

  const workspaceId = workspace?.id;
  useEffect(() => {
    if (!workspace) return;
    setExpandedId(workspace.activeEnvironmentId ?? workspace.environments[0]?.id ?? null);
    setRevealed(new Set());
    setPendingDelete(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workspaceId]);

  useEffect(() => {
    if (!workspace) return;
    if (expandedId && workspace.environments.some((env) => env.id === expandedId)) return;
    setExpandedId(workspace.environments[0]?.id ?? null);
  }, [workspace, expandedId]);

  if (!workspace) return null;

  const environments = workspace.environments;
  const activeEnv = environments.find((env) => env.id === workspace.activeEnvironmentId) ?? null;

  const updateVariable = (envId: string, variableId: string, patch: Partial<EnvVariable>) => {
    const env = environments.find((item) => item.id === envId);
    if (!env) return;
    setEnvVariables(
      envId,
      env.variables.map((item) => (item.id === variableId ? { ...item, ...patch } : item)),
    );
  };

  const addVariable = (envId: string) => {
    const env = environments.find((item) => item.id === envId);
    if (!env) return;
    setEnvVariables(envId, [...env.variables, createVariable({ key: '', value: '', enabled: true, secret: false })]);
  };

  const removeVariable = (envId: string, variableId: string) => {
    const env = environments.find((item) => item.id === envId);
    if (!env) return;
    setEnvVariables(
      envId,
      env.variables.filter((item) => item.id !== variableId),
    );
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
    const id = addEnvironment(`环境 ${environments.length + 1}`);
    setExpandedId(id);
    toast('已新建环境，请修改名称并添加变量', 'success');
  };

  const handleDuplicate = (envId: string, envName: string) => {
    const id = duplicateEnvironment(envId);
    if (id) {
      setExpandedId(id);
      toast(`已复制环境「${envName}」`, 'success');
    }
  };

  const handleToggleActive = (envId: string, envName: string) => {
    if (workspace.activeEnvironmentId === envId) {
      setActiveEnvironment(null);
      toast('已停用当前环境', 'info');
    } else {
      setActiveEnvironment(envId);
      toast(`当前环境已切换为「${envName}」`, 'success');
    }
  };

  return (
    <>
      <div className="tree-scroll sidebar-list-scroll">
        {environments.length === 0 ? (
          <div className="tree-empty sidebar-empty">
            <div className="tree-empty-icon">
              <Globe size={26} strokeWidth={1.4} />
            </div>
            <div className="tree-empty-title">还没有环境</div>
            <div className="tree-empty-desc">环境用于保存 baseUrl、Token 等变量，在不同服务地址之间快速切换。</div>
            <div className="tree-empty-actions">
              <button type="button" className="btn btn-primary btn-sm" onClick={handleAddEnvironment}>
                <Plus size={12} /> 新建环境
              </button>
            </div>
          </div>
        ) : (
          environments.map((env) => {
            const expanded = expandedId === env.id;
            const isActive = env.id === workspace.activeEnvironmentId;
            const validCount = env.variables.filter((variable) => variable.enabled && variable.key.trim() !== '').length;
            return (
              <div key={env.id} className="sidebar-env-branch">
                <div
                  className={clsx('sidebar-env-row', expanded && 'expanded', isActive && 'active-env')}
                  onClick={(event) => {
                    if ((event.target as HTMLElement).closest('input, button')) return;
                    setExpandedId((current) => (current === env.id ? null : env.id));
                  }}
                >
                  <button
                    type="button"
                    className={clsx('sidebar-env-check', isActive && 'active')}
                    title={isActive ? '当前环境（点击停用）' : '设为当前环境'}
                    aria-label={isActive ? '停用当前环境' : '设为当前环境'}
                    aria-pressed={isActive}
                    onClick={() => handleToggleActive(env.id, env.name || '未命名环境')}
                  >
                    {isActive ? <CheckCircle2 size={13} /> : <span className="env-list-dot" />}
                  </button>
                  <button
                    type="button"
                    className="tree-chevron sidebar-env-toggle"
                    tabIndex={-1}
                    aria-label={expanded ? '折叠变量' : '展开变量'}
                    onClick={() => setExpandedId((current) => (current === env.id ? null : env.id))}
                  >
                    <ChevronRight size={12} className={expanded ? 'rotated' : ''} />
                  </button>
                  <Globe size={13} className={clsx('tree-folder-icon', expanded && 'open')} />
                  <input
                    className="sidebar-env-name"
                    value={env.name}
                    placeholder="环境名称"
                    spellCheck={false}
                    aria-label="环境名称"
                    onFocus={() => setExpandedId(env.id)}
                    onChange={(event) => updateEnvironment(env.id, { name: event.target.value })}
                    onBlur={() => {
                      if (!env.name.trim()) updateEnvironment(env.id, { name: '未命名环境' });
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') event.currentTarget.blur();
                    }}
                  />
                  <span className="tree-count" title="启用变量数">
                    {validCount}
                  </span>
                  <span className="sidebar-row-actions">
                    <button
                      type="button"
                      className="tree-action"
                      title="复制环境"
                      onClick={() => handleDuplicate(env.id, env.name || '未命名环境')}
                    >
                      <Copy size={12} />
                    </button>
                    <button
                      type="button"
                      className="tree-action danger-hover"
                      title="删除环境"
                      onClick={() => setPendingDelete({ id: env.id, name: env.name || '未命名环境' })}
                    >
                      <Trash2 size={12} />
                    </button>
                  </span>
                </div>
                {expanded && (
                  <div className="sidebar-env-vars">
                    {env.variables.length === 0 && (
                      <div className="sidebar-vars-empty">暂无变量，点击下方按钮添加环境变量。</div>
                    )}
                    {env.variables.map((variable) => {
                      const shown = !variable.secret || revealed.has(variable.id);
                      return (
                        <div key={variable.id} className={clsx('sidebar-var-row', !variable.enabled && 'disabled')}>
                          <span className="sidebar-var-check">
                            <input
                              type="checkbox"
                              className="checkbox"
                              checked={variable.enabled}
                              onChange={(event) => updateVariable(env.id, variable.id, { enabled: event.target.checked })}
                              aria-label="启用变量"
                            />
                          </span>
                          <input
                            className="kv-input kv-input-key mono sidebar-var-key"
                            value={variable.key}
                            placeholder="变量名"
                            spellCheck={false}
                            autoComplete="off"
                            aria-label="变量名"
                            onFocus={(event) => trackKeyFocus(variable.id, event.currentTarget.value)}
                            onBlur={(event) => trackKeyBlur(variable.id, event.currentTarget.value)}
                            onKeyDown={(event) => {
                              if (event.key === 'Enter') event.currentTarget.blur();
                            }}
                            onChange={(event) => updateVariable(env.id, variable.id, { key: event.target.value })}
                          />
                          <button
                            type="button"
                            className={clsx('secret-toggle sidebar-var-secret', variable.secret && 'active')}
                            title={variable.secret ? '敏感变量：文档中会脱敏，点击取消' : '标记为敏感变量（文档中脱敏）'}
                            onClick={() => updateVariable(env.id, variable.id, { secret: !variable.secret })}
                          >
                            {variable.secret ? <Lock size={11} /> : <KeyRound size={11} />}
                          </button>
                          <button
                            type="button"
                            className="kv-remove sidebar-var-remove"
                            title="删除变量"
                            onClick={() => removeVariable(env.id, variable.id)}
                          >
                            <Trash2 size={11} />
                          </button>
                          <span className="sidebar-var-value input-with-action">
                            <input
                              className="kv-input mono"
                              type={shown ? 'text' : 'password'}
                              value={variable.value}
                              placeholder="变量值"
                              spellCheck={false}
                              autoComplete="off"
                              aria-label="变量值"
                              onChange={(event) => updateVariable(env.id, variable.id, { value: event.target.value })}
                            />
                            {variable.secret && (
                              <button
                                type="button"
                                className="input-action"
                                title={shown ? '隐藏值' : '显示值'}
                                onClick={() => toggleReveal(variable.id)}
                              >
                                {shown ? <EyeOff size={12} /> : <Eye size={12} />}
                              </button>
                            )}
                          </span>
                        </div>
                      );
                    })}
                    <button type="button" className="sidebar-add-row" onClick={() => addVariable(env.id)}>
                      <Plus size={12} /> 添加变量
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <div className="explorer-footer">
        <span>
          {environments.length} 个环境 · 当前：{activeEnv?.name || '无'}
        </span>
        <span className="explorer-footer-hint">修改自动保存</span>
      </div>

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
          toast(`已删除环境「${pendingDelete.name}」`, 'info');
          setPendingDelete(null);
        }}
      />

      {renamePrompt}
    </>
  );
}
