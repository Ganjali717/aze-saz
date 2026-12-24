import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from './Icon';
import { ArrowRight } from './icons';

/** A part of a detail page with its heading (mockups S02–S16). */
export function Part({ id, title, more, children }: { id: string; title: string; more?: { to: string; label: string }; children: ReactNode }) {
  return (
    <section className="part" id={id} aria-labelledby={`${id}-t`}>
      <div className="part-head">
        <h2 id={`${id}-t`}>{title}</h2>
        {more && (
          <Link className="link" to={more.to}>
            {more.label}<Icon of={ArrowRight} size={16} side="after" />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}

/** A white card of the right column. */
export function SideCard({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="side-card">
      <h2>{title}</h2>
      {children}
    </section>
  );
}
