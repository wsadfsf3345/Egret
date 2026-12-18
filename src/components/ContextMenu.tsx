import { useEffect, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export interface ContextMenuItem {
  key: string;
  label?: string;
  icon?: ReactNode;
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
  divider?: boolean;
  onSelect?: () => void;
}

export interface ContextMenuProps {
  x: number;
  y: number;
  items: ContextMenuItem[];
  onClose: () => void;
  minWidth?: number;
}

export function ContextMenu({ x, y, items, onClose, minWidth = 196 }: ContextMenuProps) {
  useEffect(() => {
    const close = () => onClose();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('resize', close);
    window.addEventListener('blur', close);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('resize', close);
      window.removeEventListener('blur', close);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onClose]);

  const menuWidth = Math.max(minWidth, 210);
  const estimatedHeight = items.reduce((sum, item) => sum + (item.divider ? 9 : 28), 12);
  const left = Math.max(6, Math.min(x, window.innerWidth - menuWidth - 6));
  const top = Math.max(6, Math.min(y, window.innerHeight - estimatedHeight - 6));

  return createPortal(
    <>
      <div
        className="ctx-scrim"
        onMouseDown={(event) => {
          event.preventDefault();
          onClose();
        }}
        onContextMenu={(event) => {
          event.preventDefault();
          onClose();
        }}
      />
      <div className="ctx-menu" style={{ left, top, minWidth: menuWidth }} role="menu">
        {items.map((item, index) =>
          item.divider ? (
            <div key={item.key} className="ctx-divider" />
          ) : (
            <button
              key={item.key}
              type="button"
              role="menuitem"
              className={`ctx-item ${item.danger ? 'danger' : ''}`}
              disabled={item.disabled}
              onClick={() => {
                onClose();
                item.onSelect?.();
              }}
              autoFocus={index === 0 && !item.disabled ? false : undefined}
            >
              <span className="ctx-icon">{item.icon}</span>
              <span className="ctx-label">{item.label}</span>
              {item.hint && <span className="ctx-hint">{item.hint}</span>}
            </button>
          ),
        )}
      </div>
    </>,
    document.body,
  );
}
