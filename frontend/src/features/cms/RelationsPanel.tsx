import { useState } from 'react';
import { Link } from 'react-router-dom';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import type { Relation } from './api';
import { ItemPicker } from './ItemPicker';
import { NEEDS_SOURCE, sidesOf, type RelationSide } from './model';
import { useLabel } from './msg';
import { useTitles } from './useTitles';
import { Icon } from '../../components/ui/Icon';
import { X } from '../../components/ui/icons';

const SHOWN = 40;

/** «Əlaqələr»: what the item is tied to, by name and in both directions. */
export function RelationsPanel({ kind, id, own, incoming, disabled, onOwn, onIncoming }: {
  kind: string;
  id: string;
  own: Relation[];
  incoming: Relation[];
  disabled: boolean;
  onOwn: (r: Relation[]) => void;
  onIncoming: (r: Relation[]) => void;
}) {
  const { t } = useI18n();
  const sides = sidesOf(kind);
  if (sides.length === 0) return null;
  return (
    <section className="cms-rels" data-field="relations" aria-label={t('cms.relations')}>
      <h2>{t('cms.relations')}</h2>
      {sides.map((s) => (
        <Side
          key={`${s.type}.${s.dir}.${s.other}`}
          side={s}
          self={{ kind, id }}
          all={s.dir === 'out' ? own : incoming}
          disabled={disabled}
          onChange={s.dir === 'out' ? onOwn : onIncoming}
        />
      ))}
    </section>
  );
}

function Side({ side, self, all, disabled, onChange }: { side: RelationSide; self: { kind: string; id: string }; all: Relation[]; disabled: boolean; onChange: (r: Relation[]) => void }) {
  const { t } = useI18n();
  const lbl = useLabel();
  const other = (r: Relation) => (side.dir === 'out' ? r.to : r.from);
  const mine = all.filter((r) => r.type === side.type && other(r).kind === side.other);
  // A place has thousands: only the first ones are drawn (and asked for by name).
  const [shown, setShown] = useState(SHOWN);
  const list = mine.slice(0, shown);
  const title = useTitles(list.flatMap((r) => [`${other(r).kind}:${other(r).id}`, ...(r.sourceId ? [`source:${r.sourceId}`] : [])]));
  const [adding, setAdding] = useState(false);
  const [waiting, setWaiting] = useState<{ id: string; title: string } | null>(null);
  const needs = NEEDS_SOURCE.has(side.type);
  const name = `cms.side.${side.type}.${side.dir}`;
  const label = lbl(`${name}.${side.other}`, lbl(name, side.type));

  const add = (item: string, sourceId: string | null) => {
    const there = { kind: side.other, id: item };
    onChange([...all, { id: '', type: side.type, from: side.dir === 'out' ? self : there, to: side.dir === 'out' ? there : self, sourceId, status: 'checking', note: null }]);
  };
  const has = new Set(mine.map((r) => other(r).id));
  return (
    <div className="cms-refs" role="group" aria-label={label} data-field={side.type === 'author_of' && side.dir === 'in' ? 'ashiqId' : undefined}>
      <span className="cms-refs-label">
        {label} {mine.length > 0 && <small>{mine.length}</small>}
      </span>
      <ul className="cms-chips">
        {list.map((r) => {
          const o = other(r);
          const text = title(o.kind, o.id) ?? o.id;
          return (
            <li key={`${o.id}-${r.id}`}>
              <Link to={`${paths.cms()}/material/${o.kind}/${encodeURIComponent(o.id)}`}>{text}</Link>
              {needs && <small className={r.sourceId ? undefined : 'bad'}>{r.sourceId ? (title('source', r.sourceId) ?? r.sourceId) : t('cms.side.noSource')}</small>}
              {!disabled && (
                <button type="button" aria-label={`${t('cms.remove')}: ${text}`} onClick={() => { onChange(all.filter((x) => x !== r)); }}>
                  <Icon of={X} />
                </button>
              )}
            </li>
          );
        })}
        {mine.length > shown && (
          <li className="add">
            <button type="button" onClick={() => { setShown(shown + 100); }}>
              {t('cms.more')} ({mine.length - shown})
            </button>
          </li>
        )}
        {!disabled && (
          <li className="add">
            <button type="button" aria-expanded={adding} onClick={() => { setAdding(!adding); setWaiting(null); }}>
              + {t('cms.pick.add')}
            </button>
          </li>
        )}
      </ul>
      {adding && !waiting && (
        <ItemPicker
          kind={side.other}
          label={`${label}: ${t('cms.pick.find')}`}
          only={(x) => !has.has(x.id) && !(x.kind === self.kind && x.id === self.id)}
          onPick={(x) => {
            if (needs) setWaiting({ id: x.id, title: x.title });
            else add(x.id, null);
          }}
        />
      )}
      {adding && waiting && (
        <>
          <p className="muted">{t('cms.side.source').replace('{title}', waiting.title)}</p>
          <ItemPicker
            kind="source"
            label={`${waiting.title}: ${t('cms.kind.source')}`}
            onPick={(x) => {
              add(waiting.id, x.id);
              setWaiting(null);
            }}
          />
        </>
      )}
    </div>
  );
}
