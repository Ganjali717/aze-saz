import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { SourceStatus } from '../../api/types';
import { DraftBadge, SampleBadge, StatusBadge } from './Badges';
import type { ArtTone } from './tone';


export interface CardProps {
  to: string;
  glyph: string;
  tone: ArtTone;
  // Card standard (EM, M2): exactly two descriptive tags, then the source
  // status; plus «Nümunə» for sample records.
  tags: [string, string];
  status: SourceStatus;
  isSample: boolean;
  isDraft?: boolean;
  title: string;
  titleLevel?: 'h3' | 'h4';
  text?: ReactNode;
  foot?: ReactNode;
  action?: string;
  artExtra?: ReactNode;
}

export function Card({ to, glyph, tone, tags, status, isSample, isDraft = false, title, titleLevel = 'h3', text, foot, action, artExtra }: CardProps) {
  const Title = titleLevel;
  return (
    <article className="card">
      <div className={`card-art art-${tone} pattern`} aria-hidden="true">
        <span className="glyph">{glyph}</span>
        {artExtra}
      </div>
      <div className="card-body">
        <ul className="card-meta">
          <li>{tags[0]}</li>
          <li>{tags[1]}</li>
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
        <Title>
          {/* The title link covers the whole card (see .card-link in ui.css). */}
          <Link className="card-link" to={to}>
            {title}
          </Link>
        </Title>
        {text && <div className="card-text">{text}</div>}
        {(foot ?? action) && (
          <div className="card-foot">
            <span>{foot}</span>
            {action && (
              <span className="link" aria-hidden="true">
                {action}
              </span>
            )}
          </div>
        )}
      </div>
    </article>
  );
}
