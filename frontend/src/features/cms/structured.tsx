import { useState } from 'react';
import { useMeta } from '../../api/meta';
import { useI18n } from '../../i18n/context';
import { lines } from './lines';
import { PUB_META } from './model';
import { useFieldLabel, useLabel } from './msg';
import { RefChips } from './RefChips';
import { taxOptions } from './taxOptions';
import { Icon } from '../../components/ui/Icon';
import { ArrowDown, ArrowUp, X } from '../../components/ui/icons';

// Editors of the fields that are lists and records: no JSON anywhere.

const text = (v: unknown) => (typeof v === 'string' ? v : '');
const orNull = (v: string) => (v === '' ? null : v);

/** Short values as chips: other names, authors. Enter or a comma adds. */
export function WordChips({ label, value, options, onChange }: { label: string; value: string[]; options?: string[]; onChange: (v: string[]) => void }) {
  const { t } = useI18n();
  const [typed, setTyped] = useState('');
  const add = () => {
    const word = typed.trim().replace(/\s+/g, ' ');
    setTyped('');
    if (word && !value.includes(word)) onChange([...value, word]);
  };
  return (
    <div className="cms-refs" role="group" aria-label={label}>
      <span className="cms-refs-label">{label}</span>
      <ul className="cms-chips">
        {value.map((v) => (
          <li key={v}>
            <span>{v}</span>
            <button type="button" aria-label={`${t('cms.remove')}: ${v}`} onClick={() => { onChange(value.filter((x) => x !== v)); }}>
              <Icon of={X} />
            </button>
          </li>
        ))}
        <li className="type">
          <input
            aria-label={`${label}: ${t('cms.pick.add')}`}
            placeholder={`+ ${t('cms.pick.add')}`}
            value={typed}
            list={options ? `cms-words-${label}` : undefined}
            onChange={(e) => { setTyped(e.target.value); }}
            onBlur={add}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || (e.key === ',' && !options)) {
                e.preventDefault();
                add();
              } else if (e.key === 'Backspace' && typed === '' && value.length > 0) {
                onChange(value.slice(0, -1));
              }
            }}
          />
        </li>
      </ul>
      {options && (
        <datalist id={`cms-words-${label}`}>
          {options.filter((o) => !value.includes(o)).map((o) => (
            <option key={o} value={o} />
          ))}
        </datalist>
      )}
    </div>
  );
}

/** Several values of a closed list, as switches. */
export function Checks({ label, value, options, onChange }: { label: string; value: string[]; options: { value: string; label: string }[]; onChange: (v: string[]) => void }) {
  return (
    <fieldset className="cms-checks">
      <legend>{label}</legend>
      {options.map((o) => (
        <label key={o.value} className="chk">
          <input
            type="checkbox"
            checked={value.includes(o.value)}
            onChange={(e) => { onChange(e.target.checked ? [...value, o.value] : value.filter((x) => x !== o.value)); }}
          />{' '}
          {o.label}
        </label>
      ))}
    </fieldset>
  );
}

function Row({ label, value, rows, onChange }: { label: string; value: unknown; rows?: number; onChange: (v: string) => void }) {
  return (
    <label>
      {label}
      {rows ? (
        <textarea rows={rows} value={text(value)} onChange={(e) => { onChange(e.target.value); }} />
      ) : (
        <input value={text(value)} onChange={(e) => { onChange(e.target.value); }} />
      )}
    </label>
  );
}

// A list of records: add, move, remove. `one` draws a record.
function Records<T>({ label, items, blank, one, onChange }: { label: string; items: T[]; blank: () => T; one: (x: T, set: (x: T) => void, i: number) => React.ReactNode; onChange: (v: T[]) => void }) {
  const { t } = useI18n();
  const move = (i: number, by: number) => {
    const out = [...items];
    const [x] = out.splice(i, 1);
    if (x !== undefined) out.splice(i + by, 0, x);
    onChange(out);
  };
  return (
    <fieldset className="cms-records">
      <legend>{label}</legend>
      <ol>
        {items.map((x, i) => (
          <li key={i}>
            <div className="fields">{one(x, (y) => { onChange(items.map((z, j) => (j === i ? y : z))); }, i)}</div>
            <div className="acts">
              <button type="button" disabled={i === 0} aria-label={`${t('cms.move.up')}: ${label} ${String(i + 1)}`} onClick={() => { move(i, -1); }}>
                <Icon of={ArrowUp} />
              </button>
              <button type="button" disabled={i === items.length - 1} aria-label={`${t('cms.move.down')}: ${label} ${String(i + 1)}`} onClick={() => { move(i, 1); }}>
                <Icon of={ArrowDown} />
              </button>
              <button type="button" aria-label={`${t('cms.remove')}: ${label} ${String(i + 1)}`} onClick={() => { onChange(items.filter((_, j) => j !== i)); }}>
                <Icon of={X} />
              </button>
            </div>
          </li>
        ))}
      </ol>
      <button type="button" className="cms-btn" onClick={() => { onChange([...items, blank()]); }}>
        + {t('cms.pick.add')}
      </button>
    </fieldset>
  );
}

const list = <T,>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const record = (v: unknown): Record<string, unknown> => (v !== null && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : {});

/** Steps of a lesson, chapters of an epic. */
export function TextList({ label, value, onChange }: { label: string; value: unknown; onChange: (v: unknown) => void }) {
  return <Records label={label} items={list<string>(value)} blank={() => ''} onChange={onChange} one={(x, set, i) => <Row label={`${label} ${String(i + 1)}`} value={x} rows={2} onChange={set} />} />;
}

/** Bibliographic details; a key the form does not know is kept. */
export function PubMeta({ value, onChange }: { value: unknown; onChange: (v: unknown) => void }) {
  const lbl = useLabel();
  const meta = record(value);
  const set = (k: string, v: string) => {
    const rest = Object.fromEntries(Object.entries(meta).filter(([x]) => x !== k));
    onChange(v === '' ? rest : { ...rest, [k]: v });
  };
  return (
    <fieldset className="cms-records">
      <legend>{lbl('cms.f.meta', 'meta')}</legend>
      <div className="cms-facts">
        {[...PUB_META, ...Object.keys(meta).filter((k) => !(PUB_META as readonly string[]).includes(k) && typeof meta[k] === 'string')].map((k) => (
          <Row key={k} label={lbl(`cms.pub.${k}`, k)} value={meta[k]} onChange={(v) => { set(k, v); }} />
        ))}
      </div>
    </fieldset>
  );
}

const LAYERS = ['original', 'transcription', 'normalized', 'published'] as const;

/** The text of a poem: its layers and the versions of other sources. Line
 * breaks are verses, an empty line parts the stanzas. */
export function PoemText({ value, onChange }: { value: unknown; onChange: (v: unknown) => void }) {
  const { t } = useI18n();
  const field = useFieldLabel();
  const v = record(value);
  const [more, setMore] = useState(LAYERS.slice(1).some((k) => text(v[k]) !== ''));
  const variants = list<{ sourceId: string; text: string }>(v.variants);
  return (
    <fieldset className="cms-poem">
      <legend>{field('text')}</legend>
      <p className="muted">{t('cms.poem.hint')}</p>
      {LAYERS.slice(0, more ? 4 : 1).map((k) => (
        <label key={k}>
          {t(`cms.poem.${k}`)}
          <textarea className="verse" rows={k === 'original' ? 12 : 8} value={text(v[k])} onChange={(e) => { onChange({ ...v, [k]: orNull(e.target.value) }); }} />
        </label>
      ))}
      {!more && (
        <button type="button" className="cms-btn" onClick={() => { setMore(true); }}>
          + {t('cms.poem.layers')}
        </button>
      )}
      <Records
        label={field('variants')}
        items={variants}
        blank={() => ({ sourceId: '', text: '' })}
        onChange={(x) => { onChange({ ...v, variants: x }); }}
        one={(x, set) => (
          <>
            <RefChips one kind="source" label={field('source')} ids={x.sourceId ? [x.sourceId] : []} onChange={(ids) => { set({ ...x, sourceId: ids[0] ?? '' }); }} />
            <Row label={field('text')} value={x.text} rows={6} onChange={(s) => { set({ ...x, text: s }); }} />
          </>
        )}
      />
    </fieldset>
  );
}

interface Fact {
  topic: string | null;
  text: string;
  sources: string[];
}

/** Short statements of a page, each with its own sources. */
export function Facts({ value, onChange }: { value: unknown; onChange: (v: unknown) => void }) {
  const field = useFieldLabel();
  const { t } = useI18n();
  return (
    <Records<Fact>
      label={field('facts')}
      items={list<Fact>(value)}
      blank={() => ({ topic: null, text: '', sources: [] })}
      onChange={onChange}
      one={(x, set) => (
        <>
          <Row label={field('topic')} value={x.topic} onChange={(v) => { set({ ...x, topic: orNull(v) }); }} />
          <Row label={field('text')} value={x.text} rows={2} onChange={(v) => { set({ ...x, text: v }); }} />
          <Row label={t('cms.fact.sources')} value={x.sources.join('\n')} rows={2} onChange={(v) => { set({ ...x, sources: lines(v) }); }} />
        </>
      )}
    />
  );
}

interface Named {
  key: string;
  title: string;
  items: string[];
  source: string | null;
}

/** Named lists of a page, such as the villages of a census. */
export function NamedLists({ value, onChange }: { value: unknown; onChange: (v: unknown) => void }) {
  const field = useFieldLabel();
  const { t } = useI18n();
  return (
    <Records<Named>
      label={field('lists')}
      items={list<Named>(value)}
      blank={() => ({ key: `siyahi-${String(Date.now())}`, title: '', items: [], source: null })}
      onChange={onChange}
      one={(x, set) => (
        <>
          <Row label={field('title')} value={x.title} onChange={(v) => { set({ ...x, title: v }); }} />
          <Row label={`${field('items')} (${t('cms.onePerLine')})`} value={x.items.join('\n')} rows={6} onChange={(v) => { set({ ...x, items: lines(v) }); }} />
          <Row label={field('source')} value={x.source} onChange={(v) => { set({ ...x, source: orNull(v) }); }} />
        </>
      )}
    />
  );
}

interface Part {
  key: string;
  name: string;
  description: string | null;
}

/** Parts of an instrument; the key ties one to the drawing on the site. */
export function Parts({ value, onChange }: { value: unknown; onChange: (v: unknown) => void }) {
  const field = useFieldLabel();
  return (
    <Records<Part>
      label={field('parts')}
      items={list<Part>(value)}
      blank={() => ({ key: '', name: '', description: null })}
      onChange={onChange}
      one={(x, set) => (
        <>
          <Row label={field('name')} value={x.name} onChange={(v) => { set({ ...x, name: v }); }} />
          <Row label={field('key')} value={x.key} onChange={(v) => { set({ ...x, key: v }); }} />
          <Row label={field('description')} value={x.description} rows={2} onChange={(v) => { set({ ...x, description: orNull(v) }); }} />
        </>
      )}
    />
  );
}

/** A value the editors may type or take from what is already in use. */
export function Suggest({ label, name, value, onChange }: { label: string; name: string; value: unknown; onChange: (v: unknown) => void }) {
  const meta = useMeta();
  const known = name === 'period' ? meta.data?.periods : name === 'group' ? meta.data?.havaGroups : name === 'poemForm' ? taxOptions(meta.data?.taxonomies.poem_genre).map((o) => o.label) : undefined;
  return (
    <label>
      {label}
      <input value={text(value)} list={`cms-suggest-${name}`} onChange={(e) => { onChange(e.target.value === '' && value === null ? null : e.target.value); }} />
      <datalist id={`cms-suggest-${name}`}>
        {(known ?? []).map((x) => (
          <option key={x} value={x} />
        ))}
      </datalist>
    </label>
  );
}
