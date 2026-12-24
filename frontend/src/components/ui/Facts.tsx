import { Fragment, type ReactNode } from 'react';
import { SideCard } from './Part';

/** A name and what is known; null, '' and [] are not known. */
export type Fact = readonly [label: string, value: ReactNode];

const known = (v: ReactNode) => v !== null && v !== undefined && v !== '' && v !== false && !(Array.isArray(v) && v.length === 0);

/** Facts of a record. What is not known is left out: a column of «Məlum
 * deyil» tells the reader nothing (EM 24.12). Without any, the card is gone. */
export function FactsCard({ title, facts }: { title: string; facts: readonly Fact[] }) {
  const shown = facts.filter(([, v]) => known(v));
  if (shown.length === 0) return null;
  return (
    <SideCard title={title}>
      <dl className="kv">
        {shown.map(([label, value]) => (
          <Fragment key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </Fragment>
        ))}
      </dl>
    </SideCard>
  );
}
