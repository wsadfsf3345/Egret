import { useEffect, useState } from 'react';
import clsx from 'clsx';
import { Group, Panel, Separator, useDefaultLayout } from 'react-resizable-panels';
import { Feather } from 'lucide-react';
import { DocsModal } from './components/DocsModal';
import { EditorPane } from './components/EditorPane';
import { EnvironmentModal } from './components/EnvironmentModal';
import { Explorer } from './components/Explorer';
import { SidePanel } from './components/SidePanel';
import { StatusBar } from './components/StatusBar';
import { TitleBar } from './components/TitleBar';
import { ToastHost } from './components/ToastHost';
import { useMediaQuery } from './hooks/useMediaQuery';
import { layoutStorage } from './lib/layoutStorage';
import { applyAppearanceToDocument } from './lib/settings';
import { applyThemeToDocument } from './lib/theme';
import { useAppStore } from './store/useAppStore';
import { useActiveWorkspace, useEffectiveTheme } from './store/selectors';

export default function App() {
  const hydrated = useAppStore((state) => state.hydrated);
  const workspace = useActiveWorkspace();
  const appSettings = useAppStore((state) => state.appSettings);
  const effectiveTheme = useEffectiveTheme();
  const isNarrow = useMediaQuery('(max-width: 1024px)');
  const [bootTimedOut, setBootTimedOut] = useState(false);

  // Apply the effective theme palette (app theme + workspace override) on <html>.
  useEffect(() => {
    applyThemeToDocument(effectiveTheme);
  }, [effectiveTheme]);

  // Apply typography (font family / font size scale) from app + workspace settings.
  useEffect(() => {
    applyAppearanceToDocument(appSettings, workspace?.settings);
  }, [appSettings, workspace?.settings]);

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

  const explorerLayout = useDefaultLayout({ id: 'egret-layout-explorer', storage: layoutStorage, panelIds: ['explorer', 'main'] });
  const splitHorizontalLayout = useDefaultLayout({
    id: 'egret-layout-editors-horizontal',
    storage: layoutStorage,
    panelIds: ['editor-primary', 'editor-split'],
  });
  const splitVerticalLayout = useDefaultLayout({
    id: 'egret-layout-editors-vertical',
    storage: layoutStorage,
    panelIds: ['editor-primary', 'editor-split'],
  });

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

  const splitPane = workspace?.splitPane ?? null;
  const splitLayout = splitPane?.orientation === 'vertical' ? splitVerticalLayout : splitHorizontalLayout;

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
                {splitPane && workspace ? (
                  <Group
                    key={`split-${workspace.id}-${splitPane.orientation}`}
                    id={`egret-editors-${splitPane.orientation}`}
                    orientation={splitPane.orientation}
                    className={clsx('main-split', 'split-editors', `split-${splitPane.orientation}`)}
                    defaultLayout={splitLayout.defaultLayout}
                    onLayoutChanged={splitLayout.onLayoutChanged}
                  >
                    <Panel id="editor-primary" defaultSize="50%" minSize={200} className="editor-pane-panel">
                      <EditorPane paneId="primary" isNarrow={isNarrow} forceVerticalInner={splitPane.orientation === 'horizontal'} />
                    </Panel>
                    <Separator
                      className={clsx(
                        'resize-separator',
                        splitPane.orientation === 'horizontal' ? 'vertical' : 'horizontal',
                      )}
                    />
                    <Panel id="editor-split" defaultSize="50%" minSize={200} className="editor-pane-panel">
                      <EditorPane paneId="split" isNarrow={isNarrow} forceVerticalInner={splitPane.orientation === 'horizontal'} />
                    </Panel>
                  </Group>
                ) : (
                  <EditorPane paneId="primary" isNarrow={isNarrow} />
                )}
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
