import { CloudOff, Database, Globe, GitBranch, Loader2, ShieldCheck, WrapText } from 'lucide-react';
import clsx from 'clsx';
import { contrastTextColor, normalizeWorkspaceColor } from '../lib/workspaceColors';
import { useAppStore } from '../store/useAppStore';
import { useActiveRequest, useActiveWorkspace } from '../store/selectors';

export function StatusBar() {
  const workspace = useActiveWorkspace();
  const request = useActiveRequest();
  const hydrated = useAppStore((state) => state.hydrated);
  const responses = useAppStore((state) => state.responses);
  const wordWrap = useAppStore((state) => state.wordWrap);
  const toggleWordWrap = useAppStore((state) => state.toggleWordWrap);
  const activeEnv = workspace?.environments.find((env) => env.id === workspace.activeEnvironmentId) ?? null;
  const loading = request ? Boolean(responses[request.id]?.loading) : false;
  const workspaceColor = normalizeWorkspaceColor(workspace?.color);
  const brandInk = contrastTextColor(workspaceColor);

  return (
    <footer className="statusbar">
      <div
        className="statusbar-brand"
        title={`当前工作区：${workspace?.name ?? 'Egret'}`}
        data-workspace-color={workspaceColor}
        style={{ backgroundColor: workspaceColor, color: brandInk }}
      >
        <GitBranch size={12} />
        <span>{workspace?.name ?? 'Egret'}</span>
      </div>
      <div className="statusbar-item" title="当前环境">
        <Globe size={12} />
        <span>{activeEnv ? activeEnv.name : '无环境'}</span>
      </div>
      <div className="statusbar-item" title="当前请求">
        {request ? (
          <>
            <span className="statusbar-method">{request.method}</span>
            <span className="statusbar-request ellipsis">{request.name || '未命名请求'}</span>
          </>
        ) : (
          <span className="muted">未打开请求</span>
        )}
      </div>
      <div className="statusbar-spacer" />
      {loading && (
        <div className="statusbar-item statusbar-loading">
          <Loader2 size={12} className="spin" />
          <span>请求中…</span>
        </div>
      )}
      <div className="statusbar-item" title={hydrated ? '工作区修改会自动保存到本地存储' : '正在读取本地数据…'}>
        {hydrated ? <ShieldCheck size={12} /> : <Database size={12} />}
        <span>{hydrated ? '已自动保存 · 本地存储' : '加载中…'}</span>
      </div>
      <div className="statusbar-item" title="所有请求通过扩展后台 Service Worker 发送">
        <CloudOff size={12} />
        <span>后台代理</span>
      </div>
      <button
        type="button"
        className={clsx('statusbar-item statusbar-toggle', wordWrap && 'active')}
        onClick={toggleWordWrap}
        title={`自动换行：${wordWrap ? '开' : '关'}（Alt+Z 切换）`}
        aria-pressed={wordWrap}
        data-word-wrap={wordWrap ? 'on' : 'off'}
      >
        <WrapText size={12} />
        <span>自动换行：{wordWrap ? '开' : '关'}</span>
      </button>
      <div className="statusbar-version">Egret v{__APP_VERSION__}</div>
    </footer>
  );
}
