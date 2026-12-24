import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../../components/ui/Icon';
import { ArrowRight } from '../../components/ui/icons';

// A home block: eyebrow, heading, "all" link and content.
export function Section({
  id,
  eyebrow,
  title,
  more,
  tinted = false,
  children,
}: {
  id: string;
  eyebrow: string;
  title: string;
  more?: { to: string; label: string };
  tinted?: boolean;
  children: ReactNode;
}) {
  return (
    <section className={tinted ? 'blk blk--tinted' : 'blk'} aria-labelledby={id}>
      <div className="wrap">
        <div className="sec-head">
          <div>
            <p className="eyebrow">{eyebrow}</p>
            <h2 id={id}>{title}</h2>
          </div>
          {more && (
            <Link className="link" to={more.to}>
              {more.label}<Icon of={ArrowRight} size={16} side="after" />
            </Link>
          )}
        </div>
        {children}
      </div>
    </section>
  );
}
