export const RENAME_NODE_EVENT = 'egret:rename-node';

export type RenameNodeKind = 'folder' | 'request';

/** Ask the Explorer to start inline renaming for a freshly created node. */
export function requestInlineRename(id: string, kind: RenameNodeKind): void {
  window.dispatchEvent(new CustomEvent(RENAME_NODE_EVENT, { detail: { id, kind } }));
}

export const FOCUS_REQUEST_SECTION_EVENT = 'egret:focus-request-section';

export type RequestEditorSection = 'params' | 'headers' | 'body' | 'auth' | 'docs';

/** Ask the request editor showing `requestId` to switch to a specific tab. */
export function focusRequestSection(requestId: string, section: RequestEditorSection): void {
  window.dispatchEvent(
    new CustomEvent(FOCUS_REQUEST_SECTION_EVENT, { detail: { requestId, section } }),
  );
}
