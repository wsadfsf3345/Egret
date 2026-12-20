import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { createPortal } from 'react-dom';
import clsx from 'clsx';
import { ChevronsRight, FilePlus, Loader2, Plus, X } from 'lucide-react';
import type { EditorPaneId } from '../types';
import { useAppStore } from '../store/useAppStore';
import { useActiveWorkspace } from '../store/selectors';
import { ContextMenu } from './ContextMenu';
import { MethodBadge } from './MethodBadge';

interface TabMenuState {
  requestId: string;
  x: number;
  y: number;
}

interface OverflowState {
  hasOverflow: boolean;
  hiddenIds: string[];
}

interface OverflowMenuState {
  left: number;
  top: number;
  width: number;
  maxHeight: number;
}

export function RequestTabs({ paneId = 'primary' }: { paneId?: EditorPaneId }) {
  const workspace = useActiveWorkspace();
  const pane = workspace ? (paneId === 'split' ? workspace.splitPane : workspace) : null;
  const responses = useAppStore((state) => state.responses);
  const setActiveTab = useAppStore((state) => state.setActiveTab);
  const closeTab = useAppStore((state) => state.closeTab);
  const closeOtherTabs = useAppStore((state) => state.closeOtherTabs);
  const openDialog = useAppStore((state) => state.openDialog);
  const addRequest = useAppStore((state) => state.addRequest);
  const [menu, setMenu] = useState<TabMenuState | null>(null);
  const [overflowOpen, setOverflowOpen] = useState(false);
  const [overflowMenu, setOverflowMenu] = useState<OverflowMenuState | null>(null);
  const [overflow, setOverflow] = useState<OverflowState>({ hasOverflow: false, hiddenIds: [] });
  const barRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  const tabs = useMemo(() => {
    if (!workspace || !pane) return [];
    return pane.openTabs
      .map((id) => ({ id, request: workspace.requests[id] }))
      .filter((tab): tab is { id: string; request: NonNullable<typeof tab.request> } => Boolean(tab.request));
  }, [workspace, pane]);
  const tabsRef = useRef(tabs);
  tabsRef.current = tabs;
  const activeTabId = pane?.activeTabId ?? null;
  const tabsSignature = tabs.map(({ id, request }) => `${id}:${request.method}:${request.name}`).join('\u0001');

  const measureOverflow = useCallback(() => {
    const scroller = scrollRef.current;
    if (!scroller) return;
    const scRect = scroller.getBoundingClientRect();
    const elements = new Map<string, HTMLElement>();
    scroller.querySelectorAll<HTMLElement>('[data-tab-id]').forEach((element) => {
      const id = element.dataset.tabId;
      if (id) elements.set(id, element);
    });
    const hiddenIds: string[] = [];
    for (const { id } of tabsRef.current) {
      const element = elements.get(id);
      if (!element) continue;
      const rect = element.getBoundingClientRect();
      if (rect.width <= 0 || rect.left < scRect.left - 1 || rect.right > scRect.right + 1) {
        hiddenIds.push(id);
      }
    }
    const hasOverflow = hiddenIds.length > 0;
    setOverflow((prev) => {
      if (
        prev.hasOverflow === hasOverflow &&
        prev.hiddenIds.length === hiddenIds.length &&
        prev.hiddenIds.every((id, index) => id === hiddenIds[index])
      ) {
        return prev;
      }
      return { hasOverflow, hiddenIds };
    });
  }, []);

  const ensureActiveVisible = useCallback(() => {
    const scroller = scrollRef.current;
    if (!scroller || !activeTabId) return;
    const activeElement = Array.from(scroller.querySelectorAll<HTMLElement>('[data-tab-id]')).find(
      (element) => element.dataset.tabId === activeTabId,
    );
    if (!activeElement) return;
    const scRect = scroller.getBoundingClientRect();
    const rect = activeElement.getBoundingClientRect();
    if (rect.right > scRect.right + 1) {
      scroller.scrollLeft += rect.right - scRect.right;
    } else if (rect.left < scRect.left - 1) {
      scroller.scrollLeft -= scRect.left - rect.left;
    }
  }, [activeTabId]);

  useLayoutEffect(() => {
    ensureActiveVisible();
    measureOverflow();
    const frame = window.requestAnimationFrame(() => {
      ensureActiveVisible();
      measureOverflow();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [tabsSignature, activeTabId, ensureActiveVisible, measureOverflow]);

  useEffect(() => {
    const scroller = scrollRef.current;
    const bar = barRef.current;
    if (!scroller || !bar) return;
    const observer = new ResizeObserver(() => {
      ensureActiveVisible();
      measureOverflow();
    });
    observer.observe(scroller);
    observer.observe(bar);
    scroller.querySelectorAll<HTMLElement>('[data-tab-id]').forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [tabsSignature, ensureActiveVisible, measureOverflow]);

  useEffect(() => {
    if (!overflowOpen) return;
    if (!overflow.hasOverflow || overflow.hiddenIds.length === 0) {
      setOverflowOpen(false);
    }
  }, [overflowOpen, overflow.hasOverflow, overflow.hiddenIds.length]);

  useEffect(() => {
    if (!overflowOpen) return;
    const close = () => setOverflowOpen(false);
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        close();
      }
    };
    window.addEventListener('resize', close);
    window.addEventListener('blur', close);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('resize', close);
      window.removeEventListener('blur', close);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [overflowOpen]);

  if (!workspace || !pane) return null;

  const openMenu = (event: MouseEvent, requestId: string) => {
    event.preventDefault();
    setOverflowOpen(false);
    setMenu({ requestId, x: event.clientX, y: event.clientY });
  };

  const closeMany = (id: string) => {
    const others = pane.openTabs.filter((tabId) => tabId !== id);
    for (const tabId of others) closeTab(tabId, paneId);
  };

  const openOverflowMenu = (event: MouseEvent<HTMLButtonElement>) => {
    event.preventDefault();
    setMenu(null);
    if (overflowOpen) {
      setOverflowOpen(false);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const width = 286;
    setOverflowMenu({
      left: Math.max(6, Math.min(rect.right - width, window.innerWidth - width - 6)),
      top: rect.bottom + 4,
      width,
      maxHeight: Math.max(140, window.innerHeight - rect.bottom - 14),
    });
    setOverflowOpen(true);
  };

  const hiddenTabs = overflow.hiddenIds
    .map((id) => tabs.find((tab) => tab.id === id))
    .filter((tab): tab is { id: string; request: NonNullable<(typeof tabs)[number]['request']> } => Boolean(tab));

  return (
    <div
      className="request-tabs-bar"
      role="tablist"
      aria-label={paneId === 'split' ? '已打开的请求（拆分窗格）' : '已打开的请求'}
      data-pane={paneId}
      ref={barRef}
    >
      <div className="request-tabs-scroll" ref={scrollRef} onScroll={measureOverflow}>
        {tabs.map(({ id, request }) => {
          const active = pane.activeTabId === id;
          const loading = responses[id]?.loading;
          const hasError = Boolean(responses[id]?.error);
          const hasData = Boolean(responses[id]?.data);
          return (
            <div
              key={id}
              role="tab"
              aria-selected={active}
              tabIndex={0}
              data-tab-id={id}
              className={clsx('editor-tab', active && 'active')}
              title={`${request.method} ${request.name}`}
              onClick={() => setActiveTab(id, paneId)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  setActiveTab(id, paneId);
                }
              }}
              onAuxClick={(event) => {
                if (event.button === 1) {
                  event.preventDefault();
                  closeTab(id, paneId);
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
                  closeTab(id, paneId);
                }}
              >
                <X size={12} />
              </button>
            </div>
          );
        })}
      </div>
      {overflow.hasOverflow && (
        <button
          type="button"
          className={clsx('editor-tab-overflow', overflowOpen && 'active')}
          title={`显示未显示的标签页（${overflow.hiddenIds.length}）`}
          aria-label={`显示未显示的标签页（${overflow.hiddenIds.length}）`}
          aria-haspopup="menu"
          aria-expanded={overflowOpen}
          data-overflow-count={overflow.hiddenIds.length}
          onClick={openOverflowMenu}
        >
          <ChevronsRight size={14} />
        </button>
      )}
      <button
        type="button"
        className="editor-tab-add"
        title="新建请求"
        onClick={() => addRequest(null, { open: true, pane: paneId })}
      >
        <Plus size={14} />
      </button>
      {tabs.length === 0 && (
        <div className="request-tabs-empty">
          <FilePlus size={12} /> 没有打开的请求
        </div>
      )}

      {overflowOpen &&
        overflowMenu &&
        createPortal(
          <>
            <div
              className="tabs-overflow-scrim"
              onMouseDown={(event) => {
                event.preventDefault();
                setOverflowOpen(false);
              }}
              onContextMenu={(event) => {
                event.preventDefault();
                setOverflowOpen(false);
              }}
            />
            <div
              className="tabs-overflow-popover"
              style={{
                left: overflowMenu.left,
                top: overflowMenu.top,
                width: overflowMenu.width,
                maxHeight: overflowMenu.maxHeight,
              }}
              role="menu"
              aria-label="未显示的标签页"
            >
              <div className="tabs-overflow-header">
                <span>未显示的标签页</span>
                <span className="tabs-overflow-count">{hiddenTabs.length}</span>
              </div>
              <div className="tabs-overflow-list">
                {hiddenTabs.map(({ id, request }) => {
                  const loading = responses[id]?.loading;
                  const hasError = Boolean(responses[id]?.error);
                  const hasData = Boolean(responses[id]?.data);
                  return (
                    <div key={id} className="tabs-overflow-row">
                      <button
                        type="button"
                        role="menuitem"
                        className="tabs-overflow-item"
                        title={`${request.method} ${request.name}`}
                        onClick={() => {
                          setActiveTab(id, paneId);
                          setOverflowOpen(false);
                        }}
                      >
                        <MethodBadge method={request.method} />
                        <span className="editor-tab-label ellipsis">{request.name || '未命名请求'}</span>
                        {loading ? (
                          <Loader2 size={12} className="spin editor-tab-spinner" />
                        ) : (
                          (hasData || hasError) && (
                            <span className={clsx('editor-tab-dot', hasError ? 'error' : 'success')} title={hasError ? '请求失败' : '已有响应'} />
                          )
                        )}
                      </button>
                      <button
                        type="button"
                        className="tabs-overflow-close"
                        title="关闭标签页"
                        aria-label={`关闭 ${request.name}`}
                        onClick={() => closeTab(id, paneId)}
                      >
                        <X size={12} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          </>,
          document.body,
        )}

      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          onClose={() => setMenu(null)}
          items={[
            { key: 'close', label: '关闭', onSelect: () => closeTab(menu.requestId, paneId) },
            { key: 'close-others', label: '关闭其他标签页', disabled: tabs.length <= 1, onSelect: () => closeOtherTabs(menu.requestId, paneId) },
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
