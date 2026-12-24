import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { SourceStatus } from '../../api/types';
import { useI18n } from '../../i18n/context';
import { DraftBadge, SampleBadge, StatusBadge } from './Badges';
import { useHeadingLevel } from './headingLevel';
import type { ArtTone } from './tone';
import { Icon } from './Icon';
import { ArrowRight } from './icons';

export interface CardProps {
  to: string;
  /** A letter or an icon of ./icons. */
  glyph: ReactNode;
  tone: ArtTone;
  // Card standard (EM, M2): up to two descriptive tags (an unknown one is
  // left out), then the source
  // status; plus «Nümunə» for sample records.
  tags: [string, string];
  status: SourceStatus;
  isSample: boolean;
  isDraft?: boolean;
  title: string;
  /** Visual size of the title; the heading level comes from HeadingLevelContext. */
  titleLevel?: 'h3' | 'h4';
  text?: ReactNode;
  foot?: ReactNode;
  action?: string;
  artExtra?: ReactNode;
}

export function Card({ to, glyph, tone, tags, status, isSample, isDraft = false, title, titleLevel = 'h3', text, foot, action, artExtra }: CardProps) {
  const { t } = useI18n();
  const Title = `h${String(useHeadingLevel())}` as 'h2' | 'h3' | 'h4';
  return (
    <article className="card">
      <div className={`card-art art-${tone} strung`} aria-hidden="true">
        <span className="glyph">{glyph}</span>
        {artExtra}
      </div>
      <div className="card-body">
        <ul className="card-meta">
          {tags.filter(Boolean).map((x) => <li key={x}>{x}</li>)}
          <li>
            <StatusBadge status={status} />
          </li>
          {isSample && (
            <li>
              <SampleBadge />
            </li>
          )}
          {isDraft && (
            <li>
              <DraftBadge />
            </li>
          )}
        </ul>
        <Title className={`card-title size-${titleLevel}`}>
          {/* The title link covers the whole card (see .card-link in ui.css). */}
          <Link className="card-link" to={to}>
            {title.trim() || t('card.untitled')}
          </Link>
        </Title>
        {text && <div className="card-text">{text}</div>}
        {(foot ?? action) && (
          <div className="card-foot">
            <span>{foot}</span>
            {action && (
              <span className="link" aria-hidden="true">
                {action}<Icon of={ArrowRight} size={16} />
              </span>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
