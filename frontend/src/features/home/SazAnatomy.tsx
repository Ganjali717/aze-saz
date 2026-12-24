import sazUrl from '@assets/saz.webp';
import { useQuery } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { queries } from '../../api/queries';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { ModelSwitch, PartPicture, PartTabs } from '../saz3d/PartTabs';
import { HOTSPOTS } from '../saz3d/parts';
import { useModel } from '../saz3d/useModel';
import { Icon } from '../../components/ui/Icon';
import { ArrowRight } from '../../components/ui/icons';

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
  const base = useId();
  const { open, state, start, back } = useModel((m) => m.loadSaz());

  // Reserve the block's height while loading (no layout shift).
  if (saz.isPending) return <div className="anat-placeholder" aria-hidden="true" />;
  const parts = saz.data?.parts ?? [];
  if (parts.length === 0) return null;
  const current = parts[Math.min(selected, parts.length - 1)];
  if (!current) return null;

  const select = (i: number) => {
    setSelected(i % parts.length);
    setAsked((x) => x + 1);
  };

  const tabs = (id: string) => <PartTabs base={id} label={t('home.saz.title')} parts={parts} selected={selected} onSelect={select} />;
  const info = (id: string) => (
    <div className="part-info" id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${current.key}`}>
      <p className="eyebrow eyebrow--gold">
        {t('home.saz.part')} {selected + 1} / {parts.length}
      </p>
      <h3>{current.name}</h3>
      <p>{current.description ?? t('home.saz.noDescription')}</p>
      <div className="actions">
        <Link className="btn gold sm" to={paths.lessons({ category: 'sazin-esaslari' })}>
          {t('home.saz.lesson')}<Icon of={ArrowRight} size={16} side="after" />
        </Link>
        <button
          type="button"
          className="btn ghost sm"
          onClick={() => {
            select(selected + 1);
          }}
        >
          {t('home.saz.next')}<Icon of={ArrowRight} size={16} side="after" />
        </button>
      </div>
      <p className="part-note">{t('home.saz.note')}</p>
    </div>
  );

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
          {tabs(base)}
          <div className={open ? 'anat-fig studio' : 'anat-fig'}>
            {open ? (
              <open.Studio model={open.model} parts={parts} selected={selected} asked={asked} onSelect={select} onFail={() => { back(true); }} onBack={() => { back(); }} panel={<>{tabs(`${base}-full`)}{info(`${base}-full`)}</>} />
            ) : (
              <PartPicture parts={parts} marks={HOTSPOTS} selected={selected} onSelect={select}>
                <img src={sazUrl} alt={t('home.sazAlt')} width={158} height={640} loading="lazy" />
              </PartPicture>
            )}
            {model && !open && <ModelSwitch open={false} state={state} onOpen={() => { start(); }} onBack={() => { back(); }} />}
          </div>
          {info(base)}
        </div>
      </div>
    </section>
  );
}
