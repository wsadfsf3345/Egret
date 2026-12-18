import { useState, type MouseEvent } from 'react';
import clsx from 'clsx';
import { FilePlus, Loader2, Plus, X } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';
import { useActiveWorkspace } from '../store/selectors';
import { ContextMenu } from './ContextMenu';
import { MethodBadge } from './MethodBadge';

interface TabMenuState {
  requestId: string;
  x: number;
  y: number;
}

export function RequestTabs() {
  const workspace = useActiveWorkspace();
  const responses = useAppStore((state) => state.responses);
  const setActiveTab = useAppStore((state) => state.setActiveTab);
  const closeTab = useAppStore((state) => state.closeTab);
  const closeOtherTabs = useAppStore((state) => state.closeOtherTabs);
  const openDialog = useAppStore((state) => state.openDialog);
  const addRequest = useAppStore((state) => state.addRequest);
  const [menu, setMenu] = useState<TabMenuState | null>(null);

  if (!workspace) return null;

  const tabs = workspace.openTabs
    .map((id) => ({ id, request: workspace.requests[id] }))
    .filter((tab): tab is { id: string; request: NonNullable<typeof tab.request> } => Boolean(tab.request));

  const openMenu = (event: MouseEvent, requestId: string) => {
    event.preventDefault();
    setMenu({ requestId, x: event.clientX, y: event.clientY });
  };

  const closeMany = (id: string) => {
    const others = workspace.openTabs.filter((tabId) => tabId !== id);
    for (const tabId of others) closeTab(tabId);
  };

  return (
    <div className="request-tabs-bar" role="tablist" aria-label="已打开的请求">
      <div className="request-tabs-scroll">
        {tabs.map(({ id, request }) => {
          const active = workspace.activeTabId === id;
          const loading = responses[id]?.loading;
          const hasError = Boolean(responses[id]?.error);
          const hasData = Boolean(responses[id]?.data);
          return (
            <div
              key={id}
              role="tab"
              aria-selected={active}
              tabIndex={0}
              className={clsx('editor-tab', active && 'active')}
              title={`${request.method} ${request.name}`}
              onClick={() => setActiveTab(id)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  setActiveTab(id);
                }
              }}
              onAuxClick={(event) => {
                if (event.button === 1) {
                  event.preventDefault();
                  closeTab(id);
                }
              }}
              onContextMenu={(event) => openMenu(event, id)}
            >
              <MethodBadge method={request.method} />
              <span className="editor-tab-label ellipsis">{request.name || '未命名请求'}</span>
              {loading ? (
                <Loader2 size={12} className="spin editor-tab-spinner" />
              ) : (
                (hasData || hasError) && <span className={clsx('editor-tab-dot', hasError ? 'error' : 'success')} title={hasError ? '请求失败' : '已有响应'} />
              )}
              <button
                type="button"
                className="editor-tab-close"
                title="关闭标签页"
                aria-label={`关闭 ${request.name}`}
                onClick={(event) => {
                  event.stopPropagation();
                  closeTab(id);
                }}
              >
                <X size={12} />
              </button>
            </div>
          );
        })}
      </div>
      <button
        type="button"
        className="editor-tab-add"
        title="新建请求"
        onClick={() => addRequest(null, { open: true })}
      >
        <Plus size={14} />
      </button>
      {tabs.length === 0 && (
        <div className="request-tabs-empty">
          <FilePlus size={12} /> 没有打开的请求
        </div>
      )}

      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          items={[
            { key: 'close', label: '关闭', onSelect: () => closeTab(menu.requestId) },
            { key: 'close-others', label: '关闭其他标签页', disabled: tabs.length <= 1, onSelect: () => closeOtherTabs(menu.requestId) },
            { key: 'close-all', label: '关闭全部标签页', disabled: tabs.length === 0, onSelect: () => closeMany(menu.requestId) },
            { key: 'divider', divider: true },
            {
              key: 'docs',
              label: '生成此接口的 API 文档',
              onSelect: () => openDialog({ type: 'docs', scope: { type: 'request', id: menu.requestId } }),
            },
          ]}
        />
      )}
    </div>
  );
}
