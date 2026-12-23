import type { RichNode } from '../../../api/types';

/** A plain text as a document: an empty line parts paragraphs. */
export function docOf(plain: string): RichNode {
  const blocks = plain.split(/\n{2,}/).filter((x) => x.trim() !== '');
  return {
    type: 'doc',
    content: (blocks.length ? blocks : ['']).map((b) => ({
      type: 'paragraph',
      content: b.split('\n').flatMap((line, i) => [...(i ? [{ type: 'hardBreak' }] : []), ...(line ? [{ type: 'text', text: line }] : [])]),
    })),
  };
}

/** The plain text of a document, as the server derives it. */
export function plainOf(root: RichNode): string {
  let out = '';
  const walk = (n: RichNode) => {
    if (n.type === 'text') out += n.text ?? '';
    else if (n.type === 'hardBreak') out += '\n';
    n.content?.forEach(walk);
    if (['paragraph', 'heading', 'stanza'].includes(n.type)) out += '\n\n';
  };
  walk(root);
  return out.trim();
}

export const words = (plain: string) => plain.split(/\s+/).filter(Boolean).length;
