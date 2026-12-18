let counter = 0;

/** Short, collision-resistant id. Uses crypto.randomUUID when available. */
export function newId(prefix = 'id'): string {
  const uuid =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}-${(counter++).toString(36)}`;
  return `${prefix}_${uuid.replace(/-/g, '').slice(0, 16)}`;
}

export function now(): number {
  return Date.now();
}
