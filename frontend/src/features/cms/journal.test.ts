import { describe, expect, it } from 'vitest';
import type { AuditEntry } from './api';
import { daysLeft } from './hello';
import { grouped } from './journal';

const e = (id: number, action: string, actor = 'a@x.az', entityId = 'n1'): AuditEntry => ({ id, at: '2026-12-24T10:00:00Z', actor, action, entityKind: 'news', entityId });

describe('the journal', () => {
  it('shows a run of autosaves once, and nothing else is joined', () => {
    const list = grouped([e(9, 'item_autosaved'), e(8, 'item_autosaved'), e(7, 'item_autosaved', 'b@x.az'), e(6, 'item_autosaved', 'b@x.az', 'n2'), e(5, 'login'), e(4, 'login')]);
    expect(list.map((x) => [x.id, x.times])).toEqual([[9, 2], [7, 1], [6, 1], [5, 1], [4, 1]]);
  });
  it('counts the days in the trash', () => {
    const now = new Date('2026-12-24T12:00:00Z');
    expect(daysLeft('2026-12-24T11:00:00Z', now)).toBe(30);
    expect(daysLeft('2026-12-22T11:00:00Z', now)).toBe(28);
    expect(daysLeft('2026-10-01T00:00:00Z', now)).toBe(0);
  });
});
