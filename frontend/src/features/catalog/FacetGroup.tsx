import { useId } from 'react';
import type { FacetValue } from '../../api/types';
import { useFilterChip } from './filterContext';

// One single-select filter (the API takes one value per parameter). Values
// with zero hits stay visible but disabled, so the list of options is stable.
export function FacetGroup({
  title,
  values,
  selected,
  label,
  onChange,
}: {
  title: string;
  values: FacetValue[];
  selected: string | undefined;
  label: (value: string) => string;
  onChange: (value: string | undefined) => void;
}) {
  const id = useId();
  useFilterChip(selected ? { title, label: label(selected), clear: () => { onChange(undefined); } } : undefined);
  // Keep the selected value even if the API reports it with 0 hits.
  const list = selected && !values.some((v) => v.value === selected) ? [...values, { value: selected, count: 0 }] : values;
  if (list.length === 0) return null;
  return (
    <div className="facet" role="group" aria-labelledby={id}>
      <h3 id={id} className="facet-title">
        {title}
      </h3>
      <ul>
        {list.map((v) => {
          const on = v.value === selected;
          return (
            <li key={v.value}>
              <button
                type="button"
                className={on ? 'facet-opt on' : 'facet-opt'}
                aria-pressed={on}
                disabled={!on && v.count === 0}
                onClick={() => {
                  onChange(on ? undefined : v.value);
                }}
              >
                <span>{label(v.value)}</span>
                <span className="facet-count">{v.count}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
