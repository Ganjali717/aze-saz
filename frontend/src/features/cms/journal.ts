import type { AuditEntry } from './api';

/** One line for a run of autosaves: the same person at the same item. */
export function grouped(list: AuditEntry[]): (AuditEntry & { times: number })[] {
  const out: (AuditEntry & { times: number })[] = [];
  for (const e of list) {
    const last = out[out.length - 1];
    if (last && e.action === 'item_autosaved' && last.action === e.action && last.actor === e.actor && last.entityId === e.entityId && last.entityKind === e.entityKind) last.times += 1;
    else out.push({ ...e, times: 1 });
  }
  return out;
}
