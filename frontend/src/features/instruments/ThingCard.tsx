import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../../components/ui/Icon';
import { ArrowRight, Rotate3d } from '../../components/ui/icons';
import { useI18n } from '../../i18n/context';
import './things.css';

/** A large card of «Aşıq alətləri»: the whole of it is the link. */
export function ThingCard({ to, title, line, art, model, marks, level = 2, className = '' }: { to: string; title: string; line?: string; art: ReactNode; model: boolean; marks?: ReactNode; level?: number; className?: string }) {
  const { t } = useI18n();
  const Title = `h${String(level)}` as 'h2' | 'h3' | 'h4';
  return (
    <article className={`thing ${className}`}>
      <div className="thing-art">
        {art}
        {model && <span className="thing-3d"><Icon of={Rotate3d} size={16} side="before" />3D</span>}
      </div>
      <div className="thing-body">
        <Title><Link className="card-link" to={to}>{title}</Link></Title>
        {line && <p>{line}</p>}
        {marks}
        <span className="link" aria-hidden="true">{t('card.view')}<Icon of={ArrowRight} size={16} side="after" /></span>
      </div>
    </article>
  );
}
