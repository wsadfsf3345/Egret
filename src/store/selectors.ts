import { useMemo } from 'react';
import type { ApiRequest, ResponseRecord, Workspace } from '../types';
import { focusedRequestId } from '../lib/panes';
import {
  resolveEffectiveAppearance,
  resolveEffectiveNetwork,
  resolveEffectiveTheme,
  type EffectiveAppearance,
} from '../lib/settings';
import type { NetworkSettings } from '../lib/settings';
import type { ThemeSettings } from '../lib/theme';
import { useAppStore } from './useAppStore';

export function useActiveWorkspace(): Workspace {
  return useAppStore((state) => state.workspaces.find((ws) => ws.id === state.activeWorkspaceId) ?? state.workspaces[0]);
}

export function useActiveRequest(): ApiRequest | undefined {
  const workspace = useActiveWorkspace();
  const requestId = focusedRequestId(workspace);
  if (!workspace || !requestId) return undefined;
  return workspace.requests[requestId];
}

const EMPTY_RESPONSE: ResponseRecord = { loading: false, startedAt: null, data: null, error: null };

export function useResponse(requestId: string | null | undefined): ResponseRecord {
  return useAppStore((state) => (requestId ? state.responses[requestId] : undefined) ?? EMPTY_RESPONSE);
}

/** Theme after applying the active workspace override (or the app theme when inheriting). */
export function useEffectiveTheme(): ThemeSettings {
  const appTheme = useAppStore((state) => state.theme);
  const workspace = useActiveWorkspace();
  return useMemo(
    () => resolveEffectiveTheme(appTheme, workspace?.settings),
    [appTheme, workspace?.settings],
  );
}

/** Typography after applying workspace font overrides on top of app preferences. */
export function useEffectiveAppearance(): EffectiveAppearance {
  const appSettings = useAppStore((state) => state.appSettings);
  const workspace = useActiveWorkspace();
  return useMemo(
    () => resolveEffectiveAppearance(appSettings, workspace?.settings),
    [appSettings, workspace?.settings],
  );
}

/** Network defaults after merging app settings with workspace overrides. */
export function useEffectiveNetwork(): NetworkSettings {
  const appSettings = useAppStore((state) => state.appSettings);
  const workspace = useActiveWorkspace();
  return useMemo(
    () => resolveEffectiveNetwork(appSettings, workspace?.settings),
    [appSettings, workspace?.settings],
  );
}
