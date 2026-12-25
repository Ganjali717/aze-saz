import type { MediaCard, RichNode, Source } from '../../api/types';
import type { L10n, NavLinkDoc } from '../nav/applyMenu';

// Pages made of blocks (backend internal/cms/blocks.go).
export type BlockType =
  | 'main' | 'home-hero' | 'home-search' | 'home-quick' | 'home-week' | 'home-ashiq' | 'home-tunes' | 'home-verse' | 'saz' | 'lineage' | 'map' | 'submit'
  | 'hero' | 'text' | 'gallery' | 'video' | 'quote' | 'featured' | 'list' | 'news' | 'cta' | 'line' | 'banner';

export interface Block {
  id: string;
  type: BlockType;
  hidden?: boolean;
  tinted?: boolean;
  eyebrow?: L10n;
  heading?: L10n;
  text?: L10n;
  author?: L10n;
  rich?: Record<string, RichNode>;
  media?: string[];
  kind?: string;
  items?: string[];
  limit?: number;
  sort?: 'new' | 'title';
  buttons?: NavLinkDoc[];
  level?: 'info' | 'warning';
  lines?: { text: string; poemId: string }[];
}

export interface PageDoc {
  title?: L10n;
  description?: L10n;
  blocks: Block[];
}

export interface BlockData {
  items?: unknown[];
  media?: MediaCard[];
  poems?: { id: string; slug: string; title: string; author: { displayName: string } | null }[];
  richMedia?: MediaCard[];
  richSources?: Source[];
}

/** A page with what its blocks show (GET /site/page). */
export interface PageView extends PageDoc {
  data: Record<string, BlockData>;
}
