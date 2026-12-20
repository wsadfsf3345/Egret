import type { ApiRequest, ResponseRecord, Workspace } from '../types';
import { focusedRequestId } from '../lib/panes';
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
