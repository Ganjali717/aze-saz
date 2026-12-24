import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { cms, cmsKeys, type ItemSummary, type Person, type Workflow } from './api';

export interface BoardCard extends ItemSummary {
  stageAt: string;
  comments: number;
  late: boolean;
  next: Workflow[];
}

export interface BoardData {
  columns: { workflow: Workflow; total: number; items: BoardCard[] }[];
  publishedWeek: number;
  online: Person[];
}

export type Filter = 'all' | 'mine' | 'late';
const QUERY: Record<Filter, string> = { all: '', mine: '?mine=1', late: '?late=1' };

export const useBoard = (filter: Filter) =>
  useQuery({ queryKey: cmsKeys.board(filter), queryFn: () => cms<BoardData>('GET', `/cms/board${QUERY[filter]}`), refetchInterval: 30_000, placeholderData: keepPreviousData });

export const key = (c: ItemSummary) => `${c.kind}/${c.id}`;
export const daysIn = (c: BoardCard) => Math.floor((Date.now() - new Date(c.stageAt).getTime()) / 86_400_000);

/** The board with the card in its new column: shown until the server answers. */
export function moved(b: BoardData, card: BoardCard, to: Workflow): BoardData {
  return {
    ...b,
    columns: b.columns.map((c) => {
      const rest = c.items.filter((x) => key(x) !== key(card));
      if (c.workflow === card.workflow) return { ...c, total: c.total - 1, items: rest };
      return c.workflow === to ? { ...c, total: c.total + 1, items: [{ ...card, workflow: to, late: false, next: [] }, ...rest] } : c;
    }),
  };
}
