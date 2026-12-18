export const RENAME_NODE_EVENT = 'egret:rename-node';

export type RenameNodeKind = 'folder' | 'request';

/** Ask the Explorer to start inline renaming for a freshly created node. */
export function requestInlineRename(id: string, kind: RenameNodeKind): void {
  window.dispatchEvent(new CustomEvent(RENAME_NODE_EVENT, { detail: { id, kind } }));
}
