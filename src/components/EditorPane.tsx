import { useCallback, useEffect, useState } from 'react';
import clsx from 'clsx';
import { Group, Panel, Separator, useDefaultLayout, usePanelRef } from 'react-resizable-panels';
import type { EditorPaneId } from '../types';
import { layoutStorage } from '../lib/layoutStorage';
import { useAppStore } from '../store/useAppStore';
import { useActiveWorkspace } from '../store/selectors';
import { RequestEditor } from './RequestEditor';
import { RequestTabs } from './RequestTabs';
import { ResponsePanel } from './ResponsePanel';
import { WorkspaceOverview } from './WorkspaceOverview';

export interface EditorPaneProps {
  paneId: EditorPaneId;
  isNarrow: boolean;
  /** Force the request/response split to stack vertically (used inside left/right pane splits). */
  forceVerticalInner?: boolean;
}

/**
 * A single editor pane with its own tab bar, request editor and response panel.
 * Shown once in single-page mode or twice inside a split layout.
 */
export function EditorPane({ paneId, isNarrow, forceVerticalInner = false }: EditorPaneProps) {
  const workspace = useActiveWorkspace();
  const hydrated = useAppStore((state) => state.hydrated);
  const setFocusedPane = useAppStore((state) => state.setFocusedPane);
  const mergeEditors = useAppStore((state) => state.mergeEditors);
  const pane = paneId === 'split' ? workspace?.splitPane : workspace;
  const activeRequestId = pane?.activeTabId ?? null;
  const activeRequest = activeRequestId ? workspace?.requests[activeRequestId] : undefined;
  const focused = paneId === 'split' ? workspace?.focusedPane === 'split' && Boolean(workspace?.splitPane) : workspace?.focusedPane !== 'split' || !workspace?.splitPane;

  const innerOrientation = forceVerticalInner || isNarrow ? 'vertical' : 'horizontal';
  const horizontalLayout = useDefaultLayout({
    id: `egret-layout-pane-${paneId}-h`,
    storage: layoutStorage,
    panelIds: [`${paneId}-request`, `${paneId}-response`],
  });
  const verticalLayout = useDefaultLayout({
    id: `egret-layout-pane-${paneId}-v`,
    storage: layoutStorage,
    panelIds: [`${paneId}-request`, `${paneId}-response`],
  });
  const mainLayout = innerOrientation === 'vertical' ? verticalLayout : horizontalLayout;

  const responsePanelRef = usePanelRef();
  const [responseCollapsed, setResponseCollapsed] = useState(false);

  const toggleResponsePanel = useCallback(() => {
    const panel = responsePanelRef.current;
    if (!panel) return;
    const collapsed = panel.isCollapsed();
    if (collapsed) panel.expand();
    else panel.collapse();
    setResponseCollapsed(!collapsed);
  }, [responsePanelRef]);

  // Keep the arrow in sync with drag-collapse and restored layouts.
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const panel = responsePanelRef.current;
      if (panel) setResponseCollapsed(panel.isCollapsed());
    });
    return () => window.cancelAnimationFrame(frame);
  }, [innerOrientation, workspace?.id, activeRequestId, paneId, hydrated, responsePanelRef]);

  if (!workspace) return null;

  return (
    <div
      className={clsx('editor-pane', focused ? 'focused' : 'is-unfocused')}
      data-pane={paneId}
      data-focused={focused ? 'true' : 'false'}
      onMouseDownCapture={() => {
        if (!focused) setFocusedPane(paneId);
      }}
      onFocusCapture={() => {
        if (!focused) setFocusedPane(paneId);
      }}
    >
      <RequestTabs paneId={paneId} />
      <div className="main-body">
        {activeRequest ? (
          <Group
            key={`${innerOrientation}-${workspace.id}-${paneId}`}
            id={`egret-pane-${paneId}-${innerOrientation}`}
            orientation={innerOrientation}
            className="main-split"
            defaultLayout={mainLayout.defaultLayout}
            onLayoutChanged={mainLayout.onLayoutChanged}
          >
            <Panel
              id={`${paneId}-request`}
              defaultSize="50%"
              minSize={innerOrientation === 'vertical' ? 140 : 220}
              className="split-panel request-panel"
            >
              <RequestEditor
                key={`${workspace.id}:${paneId}:${activeRequest.id}`}
                requestId={activeRequest.id}
                responseCollapsed={responseCollapsed}
                onToggleResponse={toggleResponsePanel}
              />
            </Panel>
            <Separator
              className={clsx(
                'resize-separator',
                innerOrientation === 'vertical' ? 'horizontal' : 'vertical',
                responseCollapsed && 'collapsed',
              )}
            />
            <Panel
              id={`${paneId}-response`}
              defaultSize="50%"
              minSize={innerOrientation === 'vertical' ? 100 : 180}
              collapsible
              collapsedSize="0%"
              panelRef={responsePanelRef}
              onResize={(panelSize) => setResponseCollapsed(panelSize.inPixels <= 0)}
              className="split-panel response-panel-wrap"
            >
              <ResponsePanel requestId={activeRequest.id} />
            </Panel>
          </Group>
        ) : paneId === 'split' ? (
          <div className="editor-pane-empty">
            <div className="editor-pane-empty-title">此拆分窗格没有打开的请求</div>
            <div className="editor-pane-empty-desc">在资源管理器中点击请求即可在此窗格打开，也可以合并拆分回到单页。</div>
            <button type="button" className="btn" onClick={mergeEditors}>
              合并拆分
            </button>
          </div>
        ) : (
          <WorkspaceOverview />
        )}
      </div>
    </div>
  );
}
