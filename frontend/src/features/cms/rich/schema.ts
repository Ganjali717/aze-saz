import { mergeAttributes, Node, type AnyExtension } from '@tiptap/core';
import { Blockquote } from '@tiptap/extension-blockquote';
import { Bold } from '@tiptap/extension-bold';
import { Document } from '@tiptap/extension-document';
import { HardBreak } from '@tiptap/extension-hard-break';
import { Heading } from '@tiptap/extension-heading';
import { Italic } from '@tiptap/extension-italic';
import { Link } from '@tiptap/extension-link';
import { BulletList, ListItem, ListKeymap, OrderedList } from '@tiptap/extension-list';
import { Paragraph } from '@tiptap/extension-paragraph';
import { Text } from '@tiptap/extension-text';
import { Gapcursor, Placeholder, UndoRedo } from '@tiptap/extensions';

/** An http(s) address or a page of the site: the rule of cms/urls.go. */
export function safeLink(raw: string): boolean {
  const s = raw.trim();
  if (/[\\\t\n\r]/.test(s)) return false;
  return s.startsWith('/') ? !s.startsWith('//') : /^https?:\/\/[^/\s]+/.test(s);
}

// A stanza keeps its lines: Enter is a new line, Enter on an empty last
// line leaves it. No bold and no footnotes inside (cms/richtext.go).
const Stanza = Node.create({
  name: 'stanza',
  group: 'block',
  content: '(text|hardBreak)*',
  marks: '',
  defining: true,
  parseHTML: () => [{ tag: 'p.rich-stanza', priority: 60 }],
  renderHTML: ({ HTMLAttributes }) => ['p', mergeAttributes(HTMLAttributes, { class: 'rich-stanza' }), 0],
  addKeyboardShortcuts() {
    return {
      Enter: ({ editor }) => {
        const { $from, empty } = editor.state.selection;
        if ($from.parent.type.name !== this.name) return false;
        const atEnd = empty && $from.parentOffset === $from.parent.content.size;
        if (atEnd && $from.nodeBefore?.type.name === 'hardBreak') {
          return editor.chain().deleteRange({ from: $from.pos - 1, to: $from.pos }).insertContentAt($from.after() - 1, { type: 'paragraph' }).focus().run();
        }
        return editor.commands.setHardBreak();
      },
    };
  },
});

const attr = (name: string, fallback: string) => ({
  default: fallback,
  parseHTML: (el: HTMLElement) => el.getAttribute(`data-${name}`) ?? fallback,
  renderHTML: (a: Record<string, unknown>) => ({ [`data-${name}`]: a[name] }),
});

export const Footnote = Node.create({
  name: 'footnote',
  group: 'inline',
  inline: true,
  atom: true,
  addAttributes: () => ({ sourceId: attr('source-id', ''), text: attr('text', '') }),
  parseHTML: () => [{ tag: 'sup[data-footnote]' }],
  renderHTML: ({ HTMLAttributes }) => ['sup', mergeAttributes(HTMLAttributes, { 'data-footnote': '' })],
});

export const Media = Node.create({
  name: 'media',
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes: () => ({ id: attr('id', ''), size: attr('size', 'normal'), caption: attr('caption', '') }),
  parseHTML: () => [{ tag: 'figure[data-media]' }],
  renderHTML: ({ HTMLAttributes }) => ['figure', mergeAttributes(HTMLAttributes, { 'data-media': '' })],
});

/** The same blocks and styles the server lets through, nothing else. */
export const extensions = (placeholder: string, mediaNode: AnyExtension = Media, footnoteNode: AnyExtension = Footnote): AnyExtension[] => [
  Document.extend({ content: '(paragraph|heading|bulletList|orderedList|blockquote|stanza|media)+' }),
  Paragraph,
  Text,
  Heading.configure({ levels: [2, 3] }),
  BulletList,
  OrderedList,
  ListItem.extend({ content: 'paragraph (paragraph|bulletList|orderedList)*' }),
  ListKeymap,
  Blockquote.extend({ content: 'paragraph+' }),
  Stanza,
  HardBreak,
  Bold,
  Italic,
  Link.configure({ openOnClick: false, autolink: true, isAllowedUri: (url) => safeLink(url) }),
  mediaNode,
  footnoteNode,
  UndoRedo,
  Gapcursor,
  Placeholder.configure({ placeholder }),
];
