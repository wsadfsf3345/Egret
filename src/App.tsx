import { useCallback, useEffect, useState } from 'react';
import clsx from 'clsx';
import { Group, Panel, Separator, useDefaultLayout, usePanelRef } from 'react-resizable-panels';
import { Feather } from 'lucide-react';
import { DocsModal } from './components/DocsModal';
import { EnvironmentModal } from './components/EnvironmentModal';
import { Explorer } from './components/Explorer';
import { RequestEditor } from './components/RequestEditor';
import { RequestTabs } from './components/RequestTabs';
import { ResponsePanel } from './components/ResponsePanel';
import { SidePanel } from './components/SidePanel';
import { StatusBar } from './components/StatusBar';
import { TitleBar } from './components/TitleBar';
import { ToastHost } from './components/ToastHost';
import { WorkspaceOverview } from './components/WorkspaceOverview';
import { useMediaQuery } from './hooks/useMediaQuery';
import { useAppStore } from './store/useAppStore';
import { useActiveWorkspace } from './store/selectors';

const layoutStorage = {
  getItem: (name: string) => {
    try {
      return window.localStorage.getItem(name);
    } catch {
      return null;
    }
  },
  setItem: (name: string, value: string) => {
    try {
      window.localStorage.setItem(name, value);
    } catch {
      // layout persistence is best-effort
    }
  },
};

export default function App() {
  const hydrated = useAppStore((state) => state.hydrated);
  const workspace = useActiveWorkspace();
  const activeRequestId = workspace?.activeTabId ?? null;
  const activeRequest = activeRequestId ? workspace?.requests[activeRequestId] : undefined;
  const isNarrow = useMediaQuery('(max-width: 1024px)');
  const [bootTimedOut, setBootTimedOut] = useState(false);

  // Safety net: never leave the studio stuck on the boot screen if storage hangs.
  useEffect(() => {
    if (hydrated) return;
    const timer = window.setTimeout(() => setBootTimedOut(true), 2500);
    return () => window.clearTimeout(timer);
  }, [hydrated]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const state = useAppStore.getState();
      if (event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && event.code === 'KeyZ') {
        event.preventDefault();
        if (!event.repeat) state.toggleWordWrap();
        return;
      }
      if (state.dialog) return;
      if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'n') {
        const target = event.target as HTMLElement | null;
        if (target && (target.closest('.cm-editor') || target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
          // Inside editors Ctrl+N would be unusual; still allow creating a request.
        }
        event.preventDefault();
        state.addRequest(null, { open: true });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const responsePanelRef = usePanelRef();
  const [responseCollapsed, setResponseCollapsed] = useState(false);

  const explorerLayout = useDefaultLayout({ id: 'egret-layout-explorer', storage: layoutStorage, panelIds: ['explorer', 'main'] });
  const horizontalLayout = useDefaultLayout({ id: 'egret-layout-main-h', storage: layoutStorage, panelIds: ['request', 'response'] });
  const verticalLayout = useDefaultLayout({ id: 'egret-layout-main-v', storage: layoutStorage, panelIds: ['request', 'response'] });

  const toggleResponsePanel = useCallback(() => {
    const panel = responsePanelRef.current;
    if (!panel) return;
    const collapsed = panel.isCollapsed();
    if (collapsed) panel.expand();
    else panel.collapse();
    setResponseCollapsed(!collapsed);
  }, [responsePanelRef]);

  const mainOrientation = isNarrow ? 'vertical' : 'horizontal';

  // Keep the arrow in sync with drag-collapse and restored layouts.
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const panel = responsePanelRef.current;
      if (panel) setResponseCollapsed(panel.isCollapsed());
    });
    return () => window.cancelAnimationFrame(frame);
  }, [mainOrientation, workspace?.id, hydrated, responsePanelRef]);

  if (!hydrated && !bootTimedOut) {
    return (
      <div className="boot-screen">
        <div className="boot-mark">
          <Feather size={20} />
        </div>
        <div className="boot-title">Egret API Studio</div>
        <div className="boot-sub">正在恢复工作区…</div>
      </div>
    );
  }

  const mainLayout = isNarrow ? verticalLayout : horizontalLayout;

  return (
    <div className="app">
      <TitleBar />

      <div className="app-body">
        <div className="workbench">
          <Group
            id="egret-explorer-group"
            orientation="horizontal"
            className="workbench-group"
            defaultLayout={explorerLayout.defaultLayout}
            onLayoutChanged={explorerLayout.onLayoutChanged}
          >
            <Panel id="explorer" defaultSize={272} minSize={200} maxSize={480} className="explorer-panel">
              <Explorer />
            </Panel>
            <Separator className="resize-separator" />
            <Panel id="main" minSize={460} className="main-panel">
              <main className="main-area">
                <RequestTabs />
                <div className="main-body">
                  {activeRequest ? (
                    <Group
                      key={`${mainOrientation}-${workspace?.id ?? ''}`}
                      id={`egret-main-group-${mainOrientation}`}
                      orientation={mainOrientation}
                      className="main-split"
                      defaultLayout={mainLayout.defaultLayout}
                      onLayoutChanged={mainLayout.onLayoutChanged}
                    >
                      <Panel
                        id="request"
                        defaultSize="50%"
                        minSize={isNarrow ? 190 : 340}
                        className="split-panel request-panel"
                      >
                        <RequestEditor
                          key={`${workspace?.id ?? ''}:${activeRequest.id}`}
                          requestId={activeRequest.id}
                          responseCollapsed={responseCollapsed}
                          onToggleResponse={toggleResponsePanel}
                        />
                      </Panel>
                      <Separator
                        className={clsx(
                          'resize-separator',
                          isNarrow ? 'horizontal' : 'vertical',
                          responseCollapsed && 'collapsed',
                        )}
                      />
                      <Panel
                        id="response"
                        defaultSize="50%"
                        minSize={isNarrow ? 170 : 280}
                        collapsible
                        collapsedSize="0%"
                        panelRef={responsePanelRef}
                        onResize={(panelSize) => setResponseCollapsed(panelSize.inPixels <= 0)}
                        className="split-panel response-panel-wrap"
                      >
                        <ResponsePanel requestId={activeRequest.id} />
                      </Panel>
                    </Group>
                  ) : (
                    <WorkspaceOverview />
                  )}
                </div>
              </main>
            </Panel>
          </Group>
        </div>
        <SidePanel />
      </div>

      <StatusBar />
      <EnvironmentModal />
      <DocsModal />
      <ToastHost />
    </div>
  );
}
