import { Fragment, type ReactNode } from 'react';

/** Links one after another: «A, B»; nothing for none. */
export function commas(items: readonly { key: string; node: ReactNode }[]): ReactNode {
  return items.length === 0 ? null : items.map((x, i) => (
    <Fragment key={x.key}>
      {i > 0 && ', '}
      {x.node}
    </Fragment>
  ));
}
