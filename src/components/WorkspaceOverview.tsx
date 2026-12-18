import {
  BookOpen,
  Feather,
  FilePlus,
  FolderPlus,
  Globe,
  Keyboard,
  Layers,
  Upload,
} from 'lucide-react';
import { flattenFolders, orderedRequests } from '../lib/tree';
import { useAppStore } from '../store/useAppStore';
import { useActiveWorkspace } from '../store/selectors';
import { MethodBadge } from './MethodBadge';

export function WorkspaceOverview() {
  const workspace = useActiveWorkspace();
  const addRequest = useAppStore((state) => state.addRequest);
  const addFolder = useAppStore((state) => state.addFolder);
  const openRequest = useAppStore((state) => state.openRequest);
  const openDialog = useAppStore((state) => state.openDialog);

  if (!workspace) return null;

  const folderCount = flattenFolders(workspace.tree, workspace.requests).length;
  const requests = orderedRequests(workspace.tree, workspace.requests);
  const activeEnv = workspace.environments.find((env) => env.id === workspace.activeEnvironmentId) ?? null;
  const envVarCount = activeEnv ? activeEnv.variables.filter((v) => v.enabled && v.key.trim()).length : 0;

  return (
    <div className="overview scroll-pane">
      <div className="overview-hero">
        <div className="overview-hero-mark">
          <Feather size={26} strokeWidth={1.8} />
        </div>
        <div className="overview-hero-text">
          <div className="overview-eyebrow">WORKSPACE</div>
          <h1 className="overview-title">{workspace.name}</h1>
          <p className="overview-desc">{workspace.description.trim() || '还没有工作区描述。点击左上角工作区菜单可以重命名或编辑描述，描述会写入自动生成的 API 文档。'}</p>
        </div>
      </div>

      <div className="overview-stats">
        <div className="stat-card">
          <div className="stat-icon tone-blue">
            <Layers size={15} />
          </div>
          <div>
            <div className="stat-value">{requests.length}</div>
            <div className="stat-label">请求</div>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-icon tone-amber">
            <FolderPlus size={15} />
          </div>
          <div>
            <div className="stat-value">{folderCount}</div>
            <div className="stat-label">文件夹</div>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-icon tone-green">
            <Globe size={15} />
          </div>
          <div>
            <div className="stat-value">{workspace.environments.length}</div>
            <div className="stat-label">环境</div>
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-icon tone-purple">
            <Keyboard size={15} />
          </div>
          <div>
            <div className="stat-value">{envVarCount}</div>
            <div className="stat-label">生效变量{activeEnv ? ` · ${activeEnv.name}` : ''}</div>
          </div>
        </div>
      </div>

      <div className="overview-actions">
        <button type="button" className="overview-action primary" onClick={() => addRequest(null, { open: true })}>
          <FilePlus size={15} />
          <span>
            <strong>新建请求</strong>
            <em>Ctrl + N · 创建并打开空白请求</em>
          </span>
        </button>
        <button type="button" className="overview-action" onClick={() => addFolder(null)}>
          <FolderPlus size={15} />
          <span>
            <strong>新建文件夹</strong>
            <em>用多级文件夹组织接口</em>
          </span>
        </button>
        <button type="button" className="overview-action" onClick={() => openDialog({ type: 'docs', scope: { type: 'workspace' } })}>
          <BookOpen size={15} />
          <span>
            <strong>生成 API 文档</strong>
            <em>自动输出带目录与 cURL 的 Markdown</em>
          </span>
        </button>
        <div className="overview-action static">
          <Upload size={15} />
          <span>
            <strong>导入已有集合</strong>
            <em>点击顶部「导入」支持 Egret / Postman Collection / 环境文件</em>
          </span>
        </div>
      </div>

      <div className="overview-section">
        <div className="overview-section-head">
          <span>快速打开</span>
          <span className="muted">按树中的顺序列出当前工作区全部请求</span>
        </div>
        {requests.length === 0 ? (
          <div className="overview-empty">当前工作区还没有请求。点击「新建请求」或左侧资源管理器中的按钮开始。</div>
        ) : (
          <div className="overview-request-list">
            {requests.map((req, index) => (
              <button key={req.id} type="button" className="overview-request-row" onClick={() => openRequest(req.id)}>
                <span className="overview-request-index">{String(index + 1).padStart(2, '0')}</span>
                <MethodBadge method={req.method} />
                <span className="overview-request-name ellipsis">{req.name}</span>
                <span className="overview-request-url ellipsis mono">{req.url || '未填写 URL'}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="overview-shortcuts">
        <span><kbd>Ctrl</kbd> + <kbd>Enter</kbd> 发送当前请求</span>
        <span><kbd>Ctrl</kbd> + <kbd>Space</kbd> 在 JSON 请求体中触发字段补全</span>
        <span><kbd>Esc</kbd> 关闭弹窗 / 菜单</span>
      </div>
    </div>
  );
}
