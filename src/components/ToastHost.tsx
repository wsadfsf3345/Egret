import { AlertTriangle, CheckCircle2, Info, X, XCircle } from 'lucide-react';
import { useAppStore } from '../store/useAppStore';

export function ToastHost() {
  const toasts = useAppStore((state) => state.toasts);
  const removeToast = useAppStore((state) => state.removeToast);

  return (
    <div className="toast-host" aria-live="polite">
      {toasts.map((toast) => {
        const Icon =
          toast.kind === 'success'
            ? CheckCircle2
            : toast.kind === 'warning'
              ? AlertTriangle
              : toast.kind === 'error'
                ? XCircle
                : Info;
        return (
          <div key={toast.id} className={`toast toast-${toast.kind}`} role="status">
            <Icon size={14} className="toast-icon" />
            <span className="toast-message">{toast.message}</span>
            <button type="button" className="toast-close" onClick={() => removeToast(toast.id)} aria-label="关闭通知">
              <X size={12} />
            </button>
          </div>
        );
      })}
    </div>
  );
}
