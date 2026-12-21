import sazUrl from '@assets/saz.webp';
import { useQuery } from '@tanstack/react-query';
import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { apiGet } from '../../api/client';
import type { Instrument } from '../../api/types';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';

// Hotspot positions on assets/saz.webp, in % of the image box. Layout data
// for this one picture (from prototype v2), not facts: part names and
// descriptions come from GET /instruments/saz.
const HOTSPOTS: Record<string, { x: number; y: number }> = {
  qulaq: { x: 62, y: 11 },
  perde: { x: 66, y: 30 },
  qol: { x: 66, y: 46 },
  qapaq: { x: 74, y: 76 },
  canaq: { x: 28, y: 84 },
  xerek: { x: 79, y: 91 },
};

function useSaz() {
  return useQuery({
    queryKey: ['instrument', 'saz'],
    queryFn: ({ signal }) => apiGet<Instrument>('/instruments/saz', signal),
    staleTime: Infinity,
  });
}

// «Saz necə qurulub?»: parts as a tab list (arrow keys move between them),
// numbered hotspots on the picture select the same part. Hidden when the
// instrument or its parts are missing.
export function SazAnatomy() {
  const { t } = useI18n();
  const saz = useSaz();
  const [selected, setSelected] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const base = useId();

  // Reserve the block's height while loading (no layout shift).
  if (saz.isPending) return <div className="anat-placeholder" aria-hidden="true" />;
  const parts = saz.data?.parts ?? [];
  if (parts.length === 0) return null;
  const current = parts[Math.min(selected, parts.length - 1)];
  if (!current) return null;

  const select = (i: number, focus = false) => {
    const n = (i + parts.length) % parts.length;
    setSelected(n);
    if (focus) tabs.current[n]?.focus();
  };
  const onKey = (e: KeyboardEvent) => {
    const moves: Record<string, number> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };
    if (e.key in moves) {
      e.preventDefault();
      select(selected + (moves[e.key] ?? 0), true);
    } else if (e.key === 'Home' || e.key === 'End') {
      e.preventDefault();
      select(e.key === 'Home' ? 0 : parts.length - 1, true);
    }
  };

  return (
    <section className="blk blk--flush" aria-labelledby="home-saz">
      <div className="wrap">
        <div className="sec-head">
          <div>
            <p className="eyebrow">{t('home.saz.eyebrow')}</p>
            <h2 id="home-saz">{t('home.saz.title')}</h2>
          </div>
          <p>{t('home.saz.text')}</p>
        </div>
        <div className="anat">
          <div className="parts" role="tablist" aria-orientation="vertical" aria-label={t('home.saz.title')} onKeyDown={onKey}>
            {parts.map((p, i) => (
              <button
                key={p.key}
                ref={(el) => {
                  tabs.current[i] = el;
                }}
                id={`${base}-tab-${p.key}`}
                type="button"
                role="tab"
                aria-selected={i === selected}
                aria-controls={`${base}-panel`}
                tabIndex={i === selected ? 0 : -1}
                className={i === selected ? 'part on' : 'part'}
                onClick={() => {
                  select(i);
                }}
              >
                <i aria-hidden="true">{i + 1}</i>
                <b>{p.name}</b>
              </button>
            ))}
          </div>
          <div className="anat-fig">
            <div className="anat-in">
              <img src={sazUrl} alt={t('home.sazAlt')} width={158} height={640} loading="lazy" />
              {parts.map((p, i) => {
                const pos = HOTSPOTS[p.key];
                return (
                  pos && (
                    <button
                      key={p.key}
                      type="button"
                      tabIndex={-1}
                      aria-hidden="true"
                      className={i === selected ? 'hs on' : 'hs'}
                      style={{ left: `${pos.x}%`, top: `${pos.y}%` }}
                      onClick={() => {
                        select(i);
                      }}
                    >
                      {i + 1}
                    </button>
                  )
                );
              })}
            </div>
          </div>
          <div className="part-info" id={`${base}-panel`} role="tabpanel" aria-labelledby={`${base}-tab-${current.key}`}>
            <p className="eyebrow eyebrow--gold">
              {t('home.saz.part')} {selected + 1} / {parts.length}
            </p>
            <h3>{current.name}</h3>
            <p>{current.description ?? t('home.saz.noDescription')}</p>
            <div className="actions">
              <Link className="btn gold sm" to={paths.lessons({ category: 'sazin-esaslari' })}>
                {t('home.saz.lesson')} →
              </Link>
              <button
                type="button"
                className="btn ghost sm"
                onClick={() => {
                  select(selected + 1);
                }}
              >
                {t('home.saz.next')} →
              </button>
            </div>
            <p className="part-note">{t('home.saz.note')}</p>
          </div>
        </div>
      </div>
    </section>
  );
}
