import { createContext, useContext, useEffect, useId, useRef } from 'react';

export interface FilterChip {
  title: string;
  label: string;
  clear: () => void;
}

// Facet groups announce their selected value, so the filter layout can show
// it as a removable chip above the results and count it on the drawer
// button (EM M2.9 rule 5).
export const FilterContext = createContext<((id: string, chip: FilterChip | undefined) => void) | null>(null);

export function useFilterChip(chip: FilterChip | undefined) {
  const register = useContext(FilterContext);
  const id = useId();
  const title = chip?.title;
  const label = chip?.label;
  // The latest clear callback, read when the chip is clicked: callers pass
  // a new function on every render, which must not re-register the chip.
  const clearRef = useRef(chip?.clear);
  useEffect(() => {
    clearRef.current = chip?.clear;
  });
  useEffect(() => {
    if (!register) return;
    register(
      id,
      title !== undefined && label !== undefined
        ? {
            title,
            label,
            clear: () => {
              clearRef.current?.();
            },
          }
        : undefined,
    );
    return () => {
      register(id, undefined);
    };
  }, [register, id, title, label]);
}
