import type { FacetValue } from '../../api/types';
import { useI18n } from '../../i18n/context';

// The 32 letters of the Azerbaijani alphabet (from /meta, in alphabet
// order); letters with no entries are disabled.
export function AlphabetBar({
  alphabet,
  counts,
  selected,
  onChange,
}: {
  alphabet: string[];
  counts: FacetValue[];
  selected: string | undefined;
  onChange: (letter: string | undefined) => void;
}) {
  const { t } = useI18n();
  const has = new Map(counts.map((c) => [c.value, c.count]));
  // Rendered even before /meta arrives: the bar keeps its height (no CLS).
  return (
    <div className="alphabet" role="group" aria-label={t('list.alphabet')}>
      <button
        type="button"
        className={selected ? 'abc' : 'abc on'}
        aria-pressed={!selected}
        onClick={() => {
          onChange(undefined);
        }}
      >
        {t('search.all')}
      </button>
      {alphabet.map((l) => {
        const on = l === selected;
        const n = has.get(l) ?? 0;
        return (
          <button
            key={l}
            type="button"
            className={on ? 'abc on' : 'abc'}
            aria-pressed={on}
            disabled={!on && n === 0}
            aria-label={`${l} (${n})`}
            onClick={() => {
              onChange(on ? undefined : l);
            }}
          >
            {l}
          </button>
        );
      })}
    </div>
  );
}
