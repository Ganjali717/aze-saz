import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { ItemPicker } from './ItemPicker';
import type { Kind } from './model';
import { useTitles } from './useTitles';
import { Icon } from '../../components/ui/Icon';
import { X } from '../../components/ui/icons';

/** Items chosen by name, as chips; a click on a chip opens the item. */
export function RefChips({ label, kind, ids, one, disabled, onChange }: { label: string; kind: Kind; ids: string[]; one?: boolean; disabled?: boolean; onChange: (ids: string[]) => void }) {
  const { t } = useI18n();
  const title = useTitles(ids.map((id) => `${kind}:${id}`));
  const [open, setOpen] = useState(false);
  const add = useRef<HTMLButtonElement>(null);
  return (
    <div className="cms-refs" role="group" aria-label={label}>
      <span className="cms-refs-label">{label}</span>
      <ul className="cms-chips">
        {ids.map((id) => {
          const name = title(kind, id) ?? id;
          return (
            <li key={id}>
              <Link to={`${paths.cms()}/material/${kind}/${encodeURIComponent(id)}`}>{name}</Link>
              {!disabled && (
                <button type="button" aria-label={`${t('cms.remove')}: ${name}`} onClick={() => { onChange(ids.filter((x) => x !== id)); add.current?.focus(); }}>
                  <Icon of={X} />
                </button>
              )}
            </li>
          );
        })}
        {!disabled && (
          <li className="add">
            <button ref={add} type="button" aria-expanded={open} onClick={() => { setOpen(!open); }}>
              {one && ids.length > 0 ? t('cms.pick.change') : `+ ${t('cms.pick.add')}`}
            </button>
          </li>
        )}
      </ul>
      {open && !disabled && (
        <ItemPicker
          kind={kind}
          label={`${label}: ${t('cms.pick.find')}`}
          only={(x) => !ids.includes(x.id)}
          onPick={(x) => {
            onChange(one ? [x.id] : [...ids, x.id]);
            if (one) {
              setOpen(false);
              add.current?.focus();
            }
          }}
        />
      )}
    </div>
  );
}
