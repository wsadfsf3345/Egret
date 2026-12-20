import { useRef, useState } from 'react';
import { useAppStore } from '../store/useAppStore';
import { ConfirmDialog } from './ConfirmDialog';

interface PendingVariableRename {
  oldKey: string;
  newKey: string;
}

/**
 * Tracks edits to a variable name input. When a rename is committed (blur or
 * Enter), prompts the user to optionally replace all `{{oldName}}` references
 * throughout the active workspace.
 */
export function useVariableRenamePrompt() {
  const replaceVariableReferences = useAppStore((state) => state.replaceVariableReferences);
  const toast = useAppStore((state) => state.toast);
  const originalKeys = useRef(new Map<string, string>());
  const [pending, setPending] = useState<PendingVariableRename | null>(null);

  const trackKeyFocus = (variableId: string, key: string) => {
    originalKeys.current.set(variableId, key);
  };

  const trackKeyBlur = (variableId: string, key: string) => {
    const original = originalKeys.current.get(variableId);
    originalKeys.current.delete(variableId);
    if (original === undefined) return;
    const oldKey = original.trim();
    const newKey = key.trim();
    if (!oldKey || !newKey || oldKey === newKey) return;
    setPending({ oldKey, newKey });
  };

  const prompt = (
    <ConfirmDialog
      open={pending !== null}
      title="修改变量名称"
      message={
        pending
          ? `变量名已从 {{${pending.oldKey}}} 修改为 {{${pending.newKey}}}。是否自动将当前工作区中所有 {{${pending.oldKey}}} 引用替换为 {{${pending.newKey}}}？`
          : ''
      }
      confirmLabel="是，自动替换"
      cancelLabel="否，不替换"
      onConfirm={() => {
        if (!pending) return;
        const count = replaceVariableReferences(pending.oldKey, pending.newKey);
        toast(
          count > 0
            ? `已将 ${count} 处 {{${pending.oldKey}}} 引用替换为 {{${pending.newKey}}}`
            : `工作区中没有找到 {{${pending.oldKey}}} 引用`,
          count > 0 ? 'success' : 'info',
        );
        setPending(null);
      }}
      onCancel={() => setPending(null)}
    />
  );

  return { trackKeyFocus, trackKeyBlur, prompt };
}
