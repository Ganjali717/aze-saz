import { NodeViewWrapper, ReactNodeViewRenderer, EditorContent, useEditor, useEditorState, type Editor, type NodeViewProps } from '@tiptap/react';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useId, useRef, useState, type ComponentProps, type ReactNode } from 'react';
import type { RichNode } from '../../../api/types';
import type { MessageKey } from '../../../i18n/az';
import { useI18n } from '../../../i18n/context';
import { azFold } from '../../../lib/azNormalize';
import { cms, cmsKeys, type ItemDoc } from '../api';
import { ItemPicker } from '../ItemPicker';
import { docOf, plainOf, words } from './plain';
import { extensions, Footnote, Media, safeLink } from './schema';
import { fromWord } from './word';
import { Icon } from '../../../components/ui/Icon';
import { Image, Link, Play, Redo2, Undo2 } from '../../../components/ui/icons';

type Ask = 'image' | 'media' | 'footnote' | 'link' | null;

interface Slash {
  from: number;
  query: string;
  left: number;
  top: number;
}

const SIZES = ['normal', 'wide', 'left', 'right'] as const;

// «/şə…» at the start of a line or after a space.
function slashAt(editor: Editor): Slash | null {
  const { $from, empty } = editor.state.selection;
  if (!empty || !editor.isFocused || $from.parent.type.name !== 'paragraph') return null;
  const before = $from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc');
  const m = /(?:^|\s)\/([^\s/]{0,20})$/.exec(before);
  if (!m) return null;
  const from = $from.pos - (m[1] ?? '').length - 1;
  const c = editor.view.coordsAtPos(from);
  const box = editor.view.dom.getBoundingClientRect();
  return { from, query: m[1] ?? '', left: Math.max(0, Math.min(c.left - box.left, box.width - 320)), top: c.bottom - box.top + 6 };
}

function useTitle(kind: string, id: string) {
  const q = useQuery({ queryKey: cmsKeys.item(kind, id), queryFn: () => cms<ItemDoc>('GET', `/cms/items/${kind}/${encodeURIComponent(id)}`), enabled: id !== '', staleTime: 60_000 });
  const title = q.data?.fields.title;
  return { title: typeof title === 'string' && title ? title : id, gone: q.isError };
}

function MediaView({ node, updateAttributes, deleteNode, selected, editor }: NodeViewProps) {
  const { t } = useI18n();
  const id = String(node.attrs.id);
  const { title, gone } = useTitle('media', id);
  return (
    <NodeViewWrapper as="figure" className={`cms-rich-media${selected ? ' on' : ''}`} data-drag-handle="">
      <b><Icon of={Image} size={16} side="before" />{title}</b> {gone && <span className="cms-save bad">{t('cms.rich.gone')}</span>}
      <div className="cms-rich-media-row">
        <label>
          {t('cms.f.caption')}
          <input value={String(node.attrs.caption)} maxLength={500} disabled={!editor.isEditable} onChange={(e) => { updateAttributes({ caption: e.target.value }); }} />
        </label>
        <label>
          {t('cms.rich.size')}
          <select className="sel" value={String(node.attrs.size)} disabled={!editor.isEditable} onChange={(e) => { updateAttributes({ size: e.target.value }); }}>
            {SIZES.map((s) => (
              <option key={s} value={s}>
                {t(`cms.rich.size.${s}`)}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn light sm" onClick={deleteNode}>
          {t('cms.remove')}
        </button>
      </div>
    </NodeViewWrapper>
  );
}

function FootnoteView({ node, deleteNode, editor }: NodeViewProps) {
  const { t } = useI18n();
  const { title } = useTitle('source', String(node.attrs.sourceId));
  const text = [title, String(node.attrs.text)].filter(Boolean).join('. ');
  return (
    <NodeViewWrapper as="sup" className="cms-rich-note" title={text}>
      <button type="button" aria-label={`${t('cms.rich.footnote')}: ${text}. ${t('cms.remove')}`} disabled={!editor.isEditable} onClick={() => { if (window.confirm(`${text}\n\n${t('cms.rich.noteRemove')}`)) deleteNode(); }} />
    </NodeViewWrapper>
  );
}

const MediaNode = Media.extend({ addNodeView: () => ReactNodeViewRenderer(MediaView, { stopEvent: ({ event }) => event.target instanceof HTMLElement && event.target.closest('input, select, button') !== null }) });
const FootnoteNode = Footnote.extend({ addNodeView: () => ReactNodeViewRenderer(FootnoteView) });

interface Block {
  key: string;
  icon: ReactNode;
  run: (e: Editor, ask: (a: Ask) => void) => void;
}

const BLOCKS: Block[] = [
  { key: 'stanza', icon: '¶', run: (e) => e.chain().focus().setNode('stanza').run() },
  { key: 'h2', icon: 'H2', run: (e) => e.chain().focus().setNode('heading', { level: 2 }).run() },
  { key: 'h3', icon: 'H3', run: (e) => e.chain().focus().setNode('heading', { level: 3 }).run() },
  { key: 'bullets', icon: '•', run: (e) => e.chain().focus().toggleBulletList().run() },
  { key: 'numbers', icon: '1.', run: (e) => e.chain().focus().toggleOrderedList().run() },
  { key: 'quote', icon: '“', run: (e) => e.chain().focus().toggleBlockquote().run() },
  { key: 'image', icon: <Icon of={Image} />, run: (_, ask) => { ask('image'); } },
  { key: 'media', icon: <Icon of={Play} />, run: (_, ask) => { ask('media'); } },
  { key: 'footnote', icon: '¹', run: (_, ask) => { ask('footnote'); } },
];

const name = (k: string) => `cms.rich.${k}` as MessageKey;

// The long text of an item (mockup V2Redaktor): styles in the bar, blocks
// behind «/». What it makes is checked again by the server.
export default function RichEditor({ label, doc, plain, disabled, onChange }: { label: string; doc: RichNode | undefined; plain: string; disabled: boolean; onChange: (doc: RichNode, plain: string) => void }) {
  const { t } = useI18n();
  const id = useId();
  const [ask, setAsk] = useState<Ask>(null);
  const [slash, setSlash] = useState<Slash | null>(null);
  const [at, setAt] = useState(0);
  const [closed, setClosed] = useState(-1);
  const matching = (s: Slash | null) => (s && s.from !== closed ? BLOCKS.filter((b) => azFold(`${t(name(b.key))} ${b.key}`).includes(azFold(s.query))) : []);
  const found = matching(slash);
  const keys = useRef<(e: KeyboardEvent) => boolean>(() => false);

  const editor = useEditor({
    extensions: extensions(t('cms.rich.placeholder'), MediaNode, FootnoteNode),
    content: doc ?? docOf(plain),
    editable: !disabled,
    injectCSS: false, // the page's CSP allows no inline <style>
    editorProps: {
      attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': label, class: 'cms-rich-text' },
      handleKeyDown: (_, e) => keys.current(e),
      transformPastedHTML: fromWord,
    },
    onUpdate: ({ editor: e }) => {
      const json = e.getJSON() as RichNode;
      onChange(json, plainOf(json));
    },
    onTransaction: ({ editor: e }) => { setSlash(slashAt(e)); },
    onBlur: () => { setSlash(null); },
  });

  const take = (b: Block | undefined, s = slash) => {
    if (!b || !s) return;
    editor.chain().focus().deleteRange({ from: s.from, to: s.from + s.query.length + 1 }).run();
    setAt(0);
    b.run(editor, setAsk);
  };
  const active = found.length ? at % found.length : 0;
  useEffect(() => {
    keys.current = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyK') {
        e.preventDefault();
        e.stopPropagation();
        setAsk('link');
        return true;
      }
      // From the text itself: a quick Enter comes before the menu is drawn.
      const now = slashAt(editor);
      const list = matching(now);
      if (!now || list.length === 0) return false;
      const i = at % list.length;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') setAt((i + (e.key === 'ArrowDown' ? 1 : -1) + list.length) % list.length);
      else if (e.key === 'Enter' || e.key === 'Tab') take(list[i], now);
      else if (e.key === 'Escape') setClosed(now.from);
      else return false;
      return true;
    };
  });

  const on = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'), italic: e.isActive('italic'), link: e.isActive('link'), h2: e.isActive('heading', { level: 2 }), h3: e.isActive('heading', { level: 3 }),
      bullets: e.isActive('bulletList'), numbers: e.isActive('orderedList'), quote: e.isActive('blockquote'), stanza: e.isActive('stanza'),
      undo: e.can().undo(), redo: e.can().redo(), count: words(plainOf(e.getJSON() as RichNode)), href: String(e.getAttributes('link').href ?? ''),
    }),
  });
  const tool = (key: string, icon: string | ComponentProps<typeof Icon>['of'], run: () => void, pressed?: boolean, off = false) => (
    <button key={key} type="button" data-icon={typeof icon === 'string' ? icon : undefined} title={t(name(key))} aria-label={t(name(key))} aria-pressed={pressed} disabled={disabled || off} onMouseDown={(e) => { e.preventDefault(); }} onClick={run}>
      {typeof icon !== 'string' && <Icon of={icon} size={16} />}
    </button>
  );
  const chain = () => editor.chain().focus();

  return (
    <div className="cms-rich">
      <span className="cms-rich-label">{label}</span>
      <div className="cms-rich-bar" role="toolbar" aria-label={`${label}: ${t('cms.rich.tools')}`}>
        {tool('bold', 'B', () => chain().toggleBold().run(), on.bold)}
        {tool('italic', 'İ', () => chain().toggleItalic().run(), on.italic)}
        {tool('link', Link, () => { setAsk('link'); }, on.link)}
        {tool('h2', 'H2', () => chain().toggleHeading({ level: 2 }).run(), on.h2)}
        {tool('h3', 'H3', () => chain().toggleHeading({ level: 3 }).run(), on.h3)}
        {tool('bullets', '•', () => chain().toggleBulletList().run(), on.bullets)}
        {tool('numbers', '1.', () => chain().toggleOrderedList().run(), on.numbers)}
        {tool('quote', '“', () => chain().toggleBlockquote().run(), on.quote)}
        {tool('stanza', '¶', () => chain().toggleNode('stanza', 'paragraph').run(), on.stanza)}
        {tool('image', Image, () => { setAsk('image'); })}
        {tool('media', Play, () => { setAsk('media'); })}
        {tool('footnote', '¹', () => { setAsk('footnote'); }, undefined, on.stanza)}
        {tool('undo', Undo2, () => chain().undo().run(), undefined, !on.undo)}
        {tool('redo', Redo2, () => chain().redo().run(), undefined, !on.redo)}
      </div>
      <div className="cms-rich-box">
        <EditorContent editor={editor} />
        {slash && found.length > 0 && (
          <div className="cms-slash" style={{ left: slash.left, top: slash.top }}>
            <p id={`${id}-t`}>{t('cms.rich.add')}</p>
            <ul role="listbox" aria-labelledby={`${id}-t`}>
              {found.map((b, i) => (
                <li key={b.key} role="option" aria-selected={i === active} onMouseEnter={() => { setAt(i); }} onMouseDown={(e) => { e.preventDefault(); take(b); }}>
                  <span aria-hidden="true">{b.icon}</span>
                  <span>
                    <b>{t(name(b.key))}</b>
                    <small>{t(name(`${b.key}.hint`))}</small>
                  </span>
                </li>
              ))}
            </ul>
            <p>{t('cms.rich.keys')}</p>
          </div>
        )}
      </div>
      <p className="cms-rich-foot" role="status">
        {slash && found.length > 0 ? `${t('cms.rich.add')}: ${t(name(found[active]?.key ?? ''))}` : t('cms.rich.words').replace('{n}', String(on.count))}
      </p>
      {ask && <AskDialog what={ask} href={on.href} onClose={() => { setAsk(null); editor.view.focus(); }} editor={editor} />}
    </div>
  );
}

function AskDialog({ what, href, editor, onClose: closed }: { what: Exclude<Ask, null>; href: string; editor: Editor; onClose: () => void }) {
  const { t } = useI18n();
  const box = useRef<HTMLDialogElement>(null);
  const [url, setUrl] = useState(href);
  const [source, setSource] = useState<{ id: string; title: string } | null>(null);
  const [text, setText] = useState('');
  const [bad, setBad] = useState(false);
  useEffect(() => {
    if (box.current && !box.current.open) box.current.showModal();
  }, []);
  // The text has the focus again before the next key: the command focus()
  // waits a frame, and an open modal dialog would refuse it.
  const onClose = () => {
    box.current?.close();
    closed();
  };
  const media = (id: string) => {
    editor.chain().insertContent({ type: 'media', attrs: { id } }).run();
    onClose();
  };
  const link = () => {
    if (url.trim() === '') editor.chain().extendMarkRange('link').unsetLink().run();
    else if (!safeLink(url)) { setBad(true); return; }
    else if (editor.state.selection.empty && !href) editor.chain().insertContent({ type: 'text', text: url.trim(), marks: [{ type: 'link', attrs: { href: url.trim() } }] }).run();
    else editor.chain().extendMarkRange('link').setLink({ href: url.trim() }).run();
    onClose();
  };
  const note = () => {
    if (!source && !text.trim()) { setBad(true); return; }
    editor.chain().insertContent({ type: 'footnote', attrs: { sourceId: source?.id ?? '', text: text.trim() } }).run();
    onClose();
  };
  // A portal is not needed: a modal dialog is in the top layer. Its keys and
  // submits must not reach the item's form around it.
  return (
    <dialog ref={box} className="cms-ask form" aria-label={t(name(what))} onClose={closed} onKeyDown={(e) => { if (e.key === 'Enter' && e.target instanceof HTMLInputElement) { e.preventDefault(); if (what === 'link') link(); } }}>
      <h2>{t(name(what))}</h2>
      {what === 'image' && <ItemPicker kind="media" label={t('cms.rich.pickImage')} only={(x) => x.detail.mediaKind === 'image'} onPick={(x) => { media(x.id); }} />}
      {what === 'media' && <ItemPicker kind="media" label={t('cms.rich.pickMedia')} only={(x) => ['audio', 'video'].includes(x.detail.mediaKind ?? '')} onPick={(x) => { media(x.id); }} />}
      {what === 'link' && (
        <label>
          {t('cms.f.href')}
          <input value={url} maxLength={2000} placeholder="https://… / /asiqlar/…" aria-invalid={bad} onChange={(e) => { setUrl(e.target.value); setBad(false); }} />
        </label>
      )}
      {what === 'footnote' && (
        <>
          {source ? (
            <p>
              <b>{source.title}</b>{' '}
              <button type="button" className="btn light sm" onClick={() => { setSource(null); }}>
                {t('cms.remove')}
              </button>
            </p>
          ) : (
            <ItemPicker kind="source" label={t('cms.rich.pickSource')} onPick={(x) => { setSource({ id: x.id, title: x.title }); setBad(false); }} />
          )}
          <label>
            {t('cms.rich.noteText')}
            <textarea rows={2} maxLength={500} value={text} onChange={(e) => { setText(e.target.value); setBad(false); }} />
          </label>
        </>
      )}
      {bad && <p className="note pom" role="alert">{t(what === 'link' ? 'cms.rich.badLink' : 'cms.rich.badNote')}</p>}
      <div className="cms-clash-acts">
        {(what === 'link' || what === 'footnote') && (
          <button type="button" className="cms-btn primary" onClick={what === 'link' ? link : note}>
            {t('cms.add')}
          </button>
        )}
        <button type="button" className="cms-btn" onClick={onClose}>
          {t('cms.cancel')}
        </button>
      </div>
    </dialog>
  );
}
