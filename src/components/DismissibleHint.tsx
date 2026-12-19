import type { ReactNode } from 'react';
import { Info } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

export function DismissibleHint({ hintKey, children }: { hintKey: string; children: ReactNode }) {
  const dismissed = useAppStore(
    (state) => state.dismissedHints.includes(hintKey) || state.sessionDismissedHints.includes(hintKey),
  );
  const dismissHint = useAppStore((state) => state.dismissHint);
  if (dismissed) return null;
  return (
    <div className="tab-hint tab-hint-dismissible">
      <Info size={12} />
      <span className="tab-hint-text">{children}</span>
      <span className="tab-hint-actions">
        <button type="button" className="tab-hint-action" onClick={() => dismissHint(hintKey)}>
          关闭
        </button>
        <button type="button" className="tab-hint-action" onClick={() => dismissHint(hintKey, true)}>
          关闭且不再提示
        </button>
      </span>
    </div>
  );
}
