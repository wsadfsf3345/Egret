import { useEffect, useRef, useState, type DragEvent, type ReactNode } from 'react';
import clsx from 'clsx';
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronsDownUp,
  Copy,
  Download,
  FileCode2,
  FilePlus,
  Folder,
  FolderOpen,
  FolderPlus,
  Globe,
  History,
  MoreHorizontal,
  Pencil,
  Plus,
  Settings2,
  Trash2,
} from 'lucide-react';
import type { TreeNode } from '../types';
import { downloadJson, safeFilename } from '../lib/download';
import { buildCollectionExport, buildRequestExport } from '../lib/importExport';
import {
  canMoveNode,
  collectRequestIds,
  findNodeLocation,
  flattenFolders,
  moveNode,
} from '../lib/tree';
import { RENAME_NODE_EVENT, type RenameNodeKind } from '../lib/uiEvents';
import { focusedRequestId } from '../lib/panes';
import { useAppStore } from '../store/useAppStore';
import { useActiveWorkspace } from '../store/selectors';
import { ContextMenu, type ContextMenuItem } from './ContextMenu';
import { ConfirmDialog } from './ConfirmDialog';
import { MethodBadge } from './MethodBadge';
import { SidebarEnvironments } from './SidebarEnvironments';
import { SidebarHistory } from './SidebarHistory';

type SidebarView = 'explorer' | 'environments' | 'history';

const SIDEBAR_VIEWS: { id: SidebarView; label: string; icon: typeof FolderOpen }[] = [
  { id: 'explorer', label: '资源管理器', icon: FolderOpen },
  { id: 'environments', label: '环境', icon: Globe },
  { id: 'history', label: '历史', icon: History },
];

interface RenameState {
  id: string;
  kind: 'folder' | 'request';
  value: string;
}

interface MenuState {
  nodeId: string;
  x: number;
  y: number;
}

interface PendingDelete {
  nodeId: string;
  name: string;
  isFolder: boolean;
  requestCount: number;
}

/** Counts requests inside a node (including folders). */
function countRequests(node: TreeNode): number {
  return collectRequestIds(node).length;
}

export function Explorer() {
  const workspace = useActiveWorkspace();
  const responses = useAppStore((state) => state.responses);
  const addRequest = useAppStore((state) => state.addRequest);
  const addFolder = useAppStore((state) => state.addFolder);
  const toggleFolder = useAppStore((state) => state.toggleFolder);
  const renameFolder = useAppStore((state) => state.renameFolder);
  const renameRequest = useAppStore((state) => state.renameRequest);
  const deleteNode = useAppStore((state) => state.deleteNode);
  const duplicateNode = useAppStore((state) => state.duplicateNode);
  const moveNodeAction = useAppStore((state) => state.moveNode);
  const openRequest = useAppStore((state) => state.openRequest);
  const setSelectedNodeId = useAppStore((state) => state.setSelectedNodeId);
  const openDialog = useAppStore((state) => state.openDialog);
  const toast = useAppStore((state) => state.toast);
  const selectedNodeId = useAppStore((state) => state.selectedNodeId);
  const addEnvironment = useAppStore((state) => state.addEnvironment);
  const clearHistory = useAppStore((state) => state.clearHistory);
  const history = useAppStore((state) => state.history);

  const [view, setView] = useState<SidebarView>('explorer');
  const [viewMenuOpen, setViewMenuOpen] = useState(false);
  const [renaming, setRenaming] = useState<RenameState | null>(null);
  const [menu, setMenu] = useState<MenuState | null>(null);
  const [pendingDelete, setPendingDelete] = useState<PendingDelete | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);
  const cancelRenameRef = useRef(false);

  const workspaceId = workspace?.id;
  useEffect(() => {
    setRenaming(null);
    setMenu(null);
    setViewMenuOpen(false);
    setDragId(null);
    setDropTarget(null);
  }, [workspaceId]);

  useEffect(() => {
    if (!viewMenuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      setViewMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [viewMenuOpen]);

  useEffect(() => {
    const onRenameRequest = (event: Event) => {
      const detail = (event as CustomEvent<{ id: string; kind: RenameNodeKind }>).detail;
      if (!detail) return;
      cancelRenameRef.current = false;
      setRenaming({
        id: detail.id,
        kind: detail.kind,
        value: detail.kind === 'folder' ? '新建文件夹' : '新建请求',
      });
    };
    window.addEventListener(RENAME_NODE_EVENT, onRenameRequest);
    return () => window.removeEventListener(RENAME_NODE_EVENT, onRenameRequest);
  }, []);

  if (!workspace) return <aside className="panel-explorer" />;

  const folderCount = flattenFolders(workspace.tree, workspace.requests).length;
  const requestCount = Object.keys(workspace.requests).length;
  const historyCount = history.filter((entry) => entry.workspaceId === workspace.id).length;
  const activeView = SIDEBAR_VIEWS.find((item) => item.id === view) ?? SIDEBAR_VIEWS[0];

  const startRename = (state: RenameState) => {
    cancelRenameRef.current = false;
    setRenaming(state);
  };

  const commitRename = () => {
    if (!renaming) return;
    const value = renaming.value.trim();
    if (value) {
      if (renaming.kind === 'folder') renameFolder(renaming.id, value);
      else renameRequest(renaming.id, value);
    }
    setRenaming(null);
  };

  const createRequestIn = (parentId: string | null) => {
    const requestId = addRequest(parentId);
    startRename({ id: requestId, kind: 'request', value: '新建请求' });
  };

  const createFolderIn = (parentId: string | null) => {
    const folderId = addFolder(parentId);
    startRename({ id: folderId, kind: 'folder', value: '新建文件夹' });
  };

  const collapseAll = () => {
    const expandedIds: string[] = [];
    const walk = (nodes: TreeNode[]) => {
      for (const node of nodes) {
        if (node.kind === 'folder') {
          if (node.expanded !== false) expandedIds.push(node.id);
          walk(node.children);
        }
      }
    };
    walk(workspace.tree);
    for (const id of expandedIds) toggleFolder(id);
  };

  const askDelete = (nodeId: string) => {
    const loc = findNodeLocation(workspace.tree, nodeId);
    if (!loc) return;
    const { node } = loc;
    const name = node.kind === 'folder' ? node.name : workspace.requests[node.requestId]?.name ?? '未命名请求';
    setPendingDelete({
      nodeId,
      name,
      isFolder: node.kind === 'folder',
      requestCount: countRequests(node),
    });
  };

  const exportNode = (node: TreeNode) => {
    if (node.kind === 'folder') {
      downloadJson(
        `${safeFilename(node.name)}.egret-collection.json`,
        buildCollectionExport(node.name, [node], workspace.requests),
      );
      toast(`已导出文件夹「${node.name}」`, 'success');
    } else {
      const req = workspace.requests[node.requestId];
      if (!req) return;
      downloadJson(`${safeFilename(req.name)}.egret-request.json`, buildRequestExport(req));
      toast(`已导出请求「${req.name}」`, 'success');
    }
  };

  const openNodeMenu = (node: TreeNode, x: number, y: number) => {
    setSelectedNodeId(node.kind === 'request' ? node.requestId : node.id);
    setMenu({ nodeId: node.id, x, y });
  };

  const buildMenuItems = (node: TreeNode): ContextMenuItem[] => {
    if (node.kind === 'folder') {
      return [
        { key: 'new-request', label: '新建请求', icon: <FilePlus size={13} />, onSelect: () => createRequestIn(node.id) },
        { key: 'new-folder', label: '新建子文件夹', icon: <FolderPlus size={13} />, onSelect: () => createFolderIn(node.id) },
        {
          key: 'rename',
          label: '重命名',
          icon: <Pencil size={13} />,
          onSelect: () => startRename({ id: node.id, kind: 'folder', value: node.name }),
        },
        { key: 'duplicate', label: '复制文件夹', icon: <Copy size={13} />, onSelect: () => duplicateNode(node.id) },
        { key: 'export', label: '导出为 JSON', icon: <Download size={13} />, onSelect: () => exportNode(node) },
        {
          key: 'docs',
          label: '生成 API 文档',
          icon: <BookOpen size={13} />,
          onSelect: () => openDialog({ type: 'docs', scope: { type: 'folder', id: node.id } }),
        },
        { key: 'divider', divider: true },
        { key: 'delete', label: '删除', icon: <Trash2 size={13} />, danger: true, onSelect: () => askDelete(node.id) },
      ];
    }
    const request = workspace.requests[node.requestId];
    return [
      { key: 'open', label: '打开', icon: <FileCode2 size={13} />, onSelect: () => openRequest(node.requestId) },
      {
        key: 'rename',
        label: '重命名',
        icon: <Pencil size={13} />,
        onSelect: () => startRename({ id: node.requestId, kind: 'request', value: request?.name ?? '' }),
      },
      { key: 'duplicate', label: '复制请求', icon: <Copy size={13} />, onSelect: () => duplicateNode(node.id) },
      { key: 'export', label: '导出为 JSON', icon: <Download size={13} />, onSelect: () => exportNode(node) },
      {
        key: 'docs',
        label: '生成 API 文档',
        icon: <BookOpen size={13} />,
        onSelect: () => openDialog({ type: 'docs', scope: { type: 'request', id: node.requestId } }),
      },
      { key: 'divider', divider: true },
      { key: 'delete', label: '删除', icon: <Trash2 size={13} />, danger: true, onSelect: () => askDelete(node.id) },
    ];
  };

  /* ----------------------------- drag & drop ----------------------------- */

  const startDrag = (event: DragEvent, nodeId: string) => {
    if (renaming) return;
    event.stopPropagation();
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', nodeId);
    setDragId(nodeId);
  };

  const endDrag = () => {
    setDragId(null);
    setDropTarget(null);
  };

  const handleFolderDragOver = (event: DragEvent, folderId: string) => {
    if (!dragId || !canMoveNode(workspace.tree, dragId, folderId)) return;
    event.preventDefault();
    event.stopPropagation();
    event.dataTransfer.dropEffect = 'move';
    if (dropTarget !== folderId) setDropTarget(folderId);
  };

  const handleFolderDrop = (event: DragEvent, folderId: string) => {
    event.preventDefault();
    event.stopPropagation();
    const id = dragId || event.dataTransfer.getData('text/plain');
    if (id && canMoveNode(workspace.tree, id, folderId)) moveNodeAction(id, folderId);
    endDrag();
  };

  const handleRootDragOver = (event: DragEvent) => {
    if (!dragId || !canMoveNode(workspace.tree, dragId, null)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    if (dropTarget !== '__root__') setDropTarget('__root__');
  };

  const handleRootDrop = (event: DragEvent) => {
    event.preventDefault();
    const id = dragId || event.dataTransfer.getData('text/plain');
    if (id && canMoveNode(workspace.tree, id, null)) moveNodeAction(id, null);
    endDrag();
  };

  /* ------------------------------- rendering ----------------------------- */

  const renderNameOrInput = (state: RenameState): ReactNode => (
    <input
      className="tree-rename-input"
      value={state.value}
      autoFocus
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => setRenaming({ ...state, value: event.target.value })}
      onClick={(event) => event.stopPropagation()}
      onMouseDown={(event) => event.stopPropagation()}
      onDragStart={(event) => event.preventDefault()}
      onBlur={() => {
        if (cancelRenameRef.current) {
          cancelRenameRef.current = false;
          setRenaming(null);
          return;
        }
        commitRename();
      }}
      onKeyDown={(event) => {
        event.stopPropagation();
        if (event.key === 'Enter') {
          event.preventDefault();
          event.currentTarget.blur();
        } else if (event.key === 'Escape') {
          event.preventDefault();
          cancelRenameRef.current = true;
          event.currentTarget.blur();
        }
      }}
    />
  );

  const renderNode = (node: TreeNode, depth: number): ReactNode => {
    if (node.kind === 'folder') {
      const expanded = node.expanded !== false;
      const isSelected = selectedNodeId === node.id;
      const isDropTarget = dropTarget === node.id;
      const isRenaming = renaming?.id === node.id;
      const count = countRequests(node);
      return (
        <div key={node.id} className="tree-branch">
          <div
            className={clsx('tree-row tree-folder-row', isSelected && 'selected', isDropTarget && 'drop-target', dragId === node.id && 'dragging')}
            style={{ paddingLeft: 6 + depth * 14 }}
            draggable={!isRenaming}
            onClick={() => {
              setSelectedNodeId(node.id);
              toggleFolder(node.id);
            }}
            onContextMenu={(event) => {
              event.preventDefault();
              openNodeMenu(node, event.clientX, event.clientY);
            }}
            onDragStart={(event) => startDrag(event, node.id)}
            onDragEnd={endDrag}
            onDragOver={(event) => handleFolderDragOver(event, node.id)}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null) && dropTarget === node.id) setDropTarget(null);
            }}
            onDrop={(event) => handleFolderDrop(event, node.id)}
          >
            <button
              type="button"
              className="tree-chevron"
              tabIndex={-1}
              onClick={(event) => {
                event.stopPropagation();
                toggleFolder(node.id);
              }}
              aria-label={expanded ? '折叠文件夹' : '展开文件夹'}
            >
              <ChevronRight size={12} className={expanded ? 'rotated' : ''} />
            </button>
            {expanded ? <FolderOpen size={13} className="tree-folder-icon open" /> : <Folder size={13} className="tree-folder-icon" />}
            {isRenaming ? (
              renderNameOrInput(renaming)
            ) : (
              <span className="tree-label ellipsis" title={node.name}>
                {node.name}
              </span>
            )}
            {!isRenaming && count > 0 && <span className="tree-count">{count}</span>}
            <span className="tree-actions">
              <button
                type="button"
                className="tree-action"
                title="新建请求"
                onClick={(event) => {
                  event.stopPropagation();
                  createRequestIn(node.id);
                }}
              >
                <FilePlus size={12} />
              </button>
              <button
                type="button"
                className="tree-action"
                title="新建子文件夹"
                onClick={(event) => {
                  event.stopPropagation();
                  createFolderIn(node.id);
                }}
              >
                <FolderPlus size={12} />
              </button>
              <button
                type="button"
                className="tree-action"
                title="更多操作"
                onClick={(event) => {
                  event.stopPropagation();
                  const rect = event.currentTarget.getBoundingClientRect();
                  openNodeMenu(node, rect.left - 170, rect.bottom + 2);
                }}
              >
                <MoreHorizontal size={13} />
              </button>
            </span>
          </div>
          {expanded && node.children.length > 0 && (
            <div className="tree-children">{node.children.map((child) => renderNode(child, depth + 1))}</div>
          )}
        </div>
      );
    }

    const request = workspace.requests[node.requestId];
    if (!request) return null;
    const isActive = focusedRequestId(workspace) === node.requestId;
    const isRenaming = renaming?.id === node.requestId;
    const response = responses[node.requestId];
    const statusTone = response?.loading ? 'loading' : response?.error ? 'error' : response?.data ? 'success' : null;
    return (
      <div
        key={node.id}
        className={clsx('tree-row tree-request-row', isActive && 'active', dragId === node.id && 'dragging')}
        style={{ paddingLeft: 6 + depth * 14 }}
        draggable={!isRenaming}
        onClick={() => openRequest(node.requestId)}
        onContextMenu={(event) => {
          event.preventDefault();
          openNodeMenu(node, event.clientX, event.clientY);
        }}
        onDragStart={(event) => startDrag(event, node.id)}
        onDragEnd={endDrag}
        onDragOver={(event) => event.stopPropagation()}
        onDrop={(event) => {
          event.preventDefault();
          event.stopPropagation();
          endDrag();
        }}
      >
        <span className="tree-chevron tree-chevron-placeholder" />
        <MethodBadge method={request.method} />
        {isRenaming ? (
          renderNameOrInput(renaming)
        ) : (
          <span className="tree-label ellipsis" title={request.name}>
            {request.name}
          </span>
        )}
        {!isRenaming && statusTone && <span className={clsx('tree-status-dot', statusTone)} title="最近一次请求状态" />}
        {!isRenaming && (
          <span className="tree-actions">
            <button
              type="button"
              className="tree-action"
              title="更多操作"
              onClick={(event) => {
                event.stopPropagation();
                const rect = event.currentTarget.getBoundingClientRect();
                openNodeMenu(node, rect.left - 170, rect.bottom + 2);
              }}
            >
              <MoreHorizontal size={13} />
            </button>
          </span>
        )}
      </div>
    );
  };

  const menuLoc = menu ? findNodeLocation(workspace.tree, menu.nodeId) : null;

  return (
    <aside className="panel-explorer">
      <div className="panel-header">
        <div className="sidebar-view-anchor">
          <button
            type="button"
            className={clsx('panel-title sidebar-view-btn', viewMenuOpen && 'active')}
            onClick={() => setViewMenuOpen((open) => !open)}
            aria-haspopup="menu"
            aria-expanded={viewMenuOpen}
            title="切换侧边栏视图"
          >
            <span>{activeView.label}</span>
            <ChevronDown size={11} />
          </button>
          {viewMenuOpen && (
            <>
              <div className="menu-scrim" onMouseDown={() => setViewMenuOpen(false)} />
              <div className="dropdown sidebar-view-menu" role="menu" aria-label="侧边栏视图">
                {SIDEBAR_VIEWS.map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      role="menuitemradio"
                      aria-checked={view === item.id}
                      className={clsx('dropdown-item', view === item.id && 'selected')}
                      onClick={() => {
                        setView(item.id);
                        setViewMenuOpen(false);
                      }}
                    >
                      <span className="dropdown-check">{view === item.id && <Check size={12} />}</span>
                      <Icon size={13} />
                      <span className="flex-1">{item.label}</span>
                      {item.id === 'environments' && <span className="dropdown-meta">{workspace.environments.length} 个</span>}
                      {item.id === 'history' && <span className="dropdown-meta">{historyCount} 条</span>}
                    </button>
                  );
                })}
              </div>
            </>
          )}
        </div>
        <div className="panel-header-actions">
          {view === 'explorer' && (
            <>
              <button type="button" className="icon-btn" title="新建请求" onClick={() => createRequestIn(null)}>
                <FilePlus size={14} />
              </button>
              <button type="button" className="icon-btn" title="新建根文件夹" onClick={() => createFolderIn(null)}>
                <FolderPlus size={14} />
              </button>
              <button type="button" className="icon-btn" title="折叠全部文件夹" onClick={collapseAll}>
                <ChevronsDownUp size={14} />
              </button>
            </>
          )}
          {view === 'environments' && (
            <>
              <button
                type="button"
                className="icon-btn"
                title="新建环境"
                onClick={() => {
                  addEnvironment(`环境 ${workspace.environments.length + 1}`);
                  toast('已新建环境，请修改名称并添加变量', 'success');
                }}
              >
                <Plus size={14} />
              </button>
              <button
                type="button"
                className="icon-btn"
                title="管理环境变量…"
                onClick={() => openDialog({ type: 'environments', envId: workspace.activeEnvironmentId ?? undefined })}
              >
                <Settings2 size={14} />
              </button>
            </>
          )}
          {view === 'history' && (
            <button
              type="button"
              className="icon-btn"
              title="清空当前工作区历史"
              disabled={historyCount === 0}
              onClick={() => {
                clearHistory();
                toast('已清空当前工作区的调用历史', 'info');
              }}
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </div>

      {view === 'explorer' && (
        <>
          <div
            className={clsx('tree-scroll', dropTarget === '__root__' && 'drop-root')}
            onDragOver={handleRootDragOver}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null) && dropTarget === '__root__') setDropTarget(null);
            }}
            onDrop={handleRootDrop}
            onContextMenu={(event) => {
              if (event.target === event.currentTarget) event.preventDefault();
            }}
          >
            {workspace.tree.length === 0 ? (
              <div className="tree-empty">
                <div className="tree-empty-icon">
                  <FolderPlus size={26} strokeWidth={1.4} />
                </div>
                <div className="tree-empty-title">工作区还是空的</div>
                <div className="tree-empty-desc">新建一个请求开始调试，或在顶部点击「导入」载入已有集合。</div>
                <div className="tree-empty-actions">
                  <button type="button" className="btn btn-primary btn-sm" onClick={() => createRequestIn(null)}>
                    <Plus size={12} /> 新建请求
                  </button>
                  <button type="button" className="btn btn-sm" onClick={() => createFolderIn(null)}>
                    <FolderPlus size={12} /> 新建文件夹
                  </button>
                </div>
              </div>
            ) : (
              workspace.tree.map((node) => renderNode(node, 0))
            )}
          </div>

          <div className="explorer-footer">
            <span>
              {requestCount} 个请求 · {folderCount} 个文件夹
            </span>
            <span className="explorer-footer-hint" title="拖动条目可移动到文件夹或工作区根目录">
              拖拽可移动
            </span>
          </div>
        </>
      )}

      {view === 'environments' && <SidebarEnvironments />}
      {view === 'history' && <SidebarHistory />}

      {menu && menuLoc && (
        <ContextMenu x={menu.x} y={menu.y} items={buildMenuItems(menuLoc.node)} onClose={() => setMenu(null)} />
      )}

      <ConfirmDialog
        open={pendingDelete !== null}
        title={pendingDelete?.isFolder ? '删除文件夹' : '删除请求'}
        message={
          pendingDelete?.isFolder
            ? `确定删除文件夹「${pendingDelete.name}」吗？${pendingDelete.requestCount > 0 ? `其中包含 ${pendingDelete.requestCount} 个请求，` : ''}此操作无法撤销。`
            : `确定删除请求「${pendingDelete?.name ?? ''}」吗？此操作无法撤销。`
        }
        confirmLabel="删除"
        danger
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) {
            deleteNode(pendingDelete.nodeId);
            toast(`已删除「${pendingDelete.name}」`, 'info');
          }
          setPendingDelete(null);
        }}
      />
    </aside>
  );
}
