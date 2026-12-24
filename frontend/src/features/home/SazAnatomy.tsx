import sazUrl from '@assets/saz.webp';
import { useQuery } from '@tanstack/react-query';
import { useId, useRef, useState, type ComponentType, type KeyboardEvent } from 'react';
import type { Saz3D } from '../saz3d/Saz3D';
import type { Saz } from '../saz3d/model';
import { Link } from 'react-router-dom';
import { queries } from '../../api/queries';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { hasWebGL, HOTSPOTS, isPart, isWeak } from '../saz3d/parts';

function useSaz() {
  return useQuery(queries.instrument('saz'));
}

// «Saz necə qurulub?»: parts as a tab list (arrow keys move between them),
// numbered hotspots on the picture select the same part. Hidden when the
// instrument or its parts are missing. `model`: the picture can be changed
// for the 3D model, which loads on demand (EM 24.12).
export function SazAnatomy({ model = false }: { model?: boolean }) {
  const { t } = useI18n();
  const saz = useSaz();
  const [selected, setSelected] = useState(0);
  const [asked, setAsked] = useState(0);
  const tabs = useRef<(HTMLButtonElement | null)[]>([]);
  const base = useId();
  const [Model, setModel] = useState<{ View: ComponentType<Parameters<typeof Saz3D>[0]>; saz: Saz } | null>(null);
  const [state, setState] = useState<'picture' | 'loading' | 'failed'>('picture');

  const back = (failed: boolean) => {
    setModel(null);
    setState(failed ? 'failed' : 'picture');
  };
  const open = () => {
    if (isWeak(navigator) || !hasWebGL()) {
      back(true);
      return;
    }
    setState('loading');
    import('../saz3d/view3d')
      .then(async (m) => {
        setModel({ View: m.Saz3D, saz: await m.loadSaz() });
        setState('picture');
      })
      .catch(() => { back(true); });
  };

  // Reserve the block's height while loading (no layout shift).
  if (saz.isPending) return <div className="anat-placeholder" aria-hidden="true" />;
  const parts = saz.data?.parts ?? [];
  if (parts.length === 0) return null;
  const current = parts[Math.min(selected, parts.length - 1)];
  if (!current) return null;

  const select = (i: number, focus = false) => {
    const n = (i + parts.length) % parts.length;
    setSelected(n);
    setAsked((x) => x + 1);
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
            {Model ? (
              <Model.View saz={Model.saz} parts={parts} selected={selected} asked={asked} onSelect={(i) => { select(i); }} onFail={() => { back(true); }} />
            ) : (
              <div className="anat-in">
                <img src={sazUrl} alt={t('home.sazAlt')} width={158} height={640} loading="lazy" />
                {parts.map((p, i) => {
                  const pos = isPart(p.key) ? HOTSPOTS[p.key] : undefined;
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
            )}
            {model && (
              <div className="anat-switch">
                <button type="button" className="btn light sm" disabled={state === 'loading'} onClick={() => { if (Model) back(false); else open(); }}>
                  {t(state === 'loading' ? 'page.loading' : Model ? 'home.saz.2d' : 'home.saz.3d')}
                </button>
                <p role="status">{state === 'failed' ? t('home.saz.3d.failed') : Model ? t('home.saz.3d.hint') : ''}</p>
              </div>
            )}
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
