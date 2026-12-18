import type { HttpMethod } from '../types';

export function MethodBadge({ method, className = '' }: { method: HttpMethod | string; className?: string }) {
  return <span className={`method-badge method-${String(method).toLowerCase()} ${className}`}>{method}</span>;
}
