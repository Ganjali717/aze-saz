import plainUrl from '@assets/geyim.webp';
import withSazUrl from '@assets/geyim-sazla.webp';
import { useId, useState } from 'react';
import { Link } from 'react-router-dom';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { ModelSwitch, PartPicture, PartTabs } from '../saz3d/PartTabs';
import { useModel } from '../saz3d/useModel';
import { DRESS, DRESS_MARKS, DRESS_SAZ, DRESS_SAZ_MARKS } from './pieces';
import '../home/home.css';
import { Icon } from '../../components/ui/Icon';
import { ArrowRight } from '../../components/ui/icons';

/** «Aşıq geyimi»: the dress of the ashiq, piece by piece, alone or with the
 * saz in hand (the models of the owner, 24.12). Only names are given: what is
 * said about each piece is for the editors. `alone`: the page is about it and
 * has said its name already. */
export function Dress({ alone = false }: { alone?: boolean }) {
  const { t } = useI18n();
  const base = useId();
  const [withSaz, setWithSaz] = useState(false);
  const [selected, setSelected] = useState(0);
  const [asked, setAsked] = useState(0);
  const { open, state, start, back } = useModel((m) => m.loadDress(withSaz));
  const setup = withSaz ? DRESS_SAZ : DRESS;
  const parts = setup.parts.map((key) => ({ key, name: t(`dress.${key}`) }));
  const at = Math.min(selected, parts.length - 1);
  const current = parts[at];
  if (!current) return null;

  const select = (i: number) => {
    setSelected(i);
    setAsked((x) => x + 1);
  };
  const change = (saz: boolean) => {
    if (saz === withSaz) return;
    setWithSaz(saz);
    // The saz is shown at once when it is asked for; without it the first piece.
    setSelected(saz ? DRESS_SAZ.parts.length - 1 : selected >= DRESS.parts.length ? 0 : selected);
    if (open !== null || state === 'loading') {
      back();
      start((m) => m.loadDress(saz));
    }
  };

  return (
    <section className="wrap dress" {...(alone ? { 'aria-label': t('dress.title') } : { 'aria-labelledby': `${base}-title` })}>
      <div className="part-head">
        {alone ? <p className="dress-lead">{t('dress.text')}</p> : <h2 id={`${base}-title`}>{t('dress.title')}</h2>}
        <div className="dress-pose" role="group" aria-label={t('dress.pose')}>
          <button type="button" className={withSaz ? 'chip' : 'chip on'} aria-pressed={!withSaz} onClick={() => { change(false); }}>{t('dress.alone')}</button>
          <button type="button" className={withSaz ? 'chip on' : 'chip'} aria-pressed={withSaz} onClick={() => { change(true); }}>{t('dress.withSaz')}</button>
        </div>
      </div>
      {!alone && <p className="dress-lead">{t('dress.text')}</p>}
      <div className="anat">
        <PartTabs base={base} label={t('dress.title')} parts={parts} selected={at} onSelect={select} />
        <div className="anat-fig">
          {open ? (
            <open.View key={String(withSaz)} model={open.model} setup={setup} label={t('dress.model')} parts={parts} selected={at} asked={asked} onSelect={select} onFail={() => { back(true); }} />
          ) : (
            <PartPicture parts={parts} marks={withSaz ? DRESS_SAZ_MARKS : DRESS_MARKS} selected={at} onSelect={select}>
              <img src={withSaz ? withSazUrl : plainUrl} alt={t(withSaz ? 'dress.altSaz' : 'dress.alt')} width={840} height={1280} loading="lazy" />
            </PartPicture>
          )}
          <ModelSwitch open={open !== null} state={state} onOpen={() => { start(); }} onBack={() => { back(); }} />
        </div>
        <div className="part-info" id={`${base}-panel`} role="tabpanel" aria-labelledby={`${base}-tab-${current.key}`}>
          <p className="eyebrow eyebrow--gold">{t('home.saz.part')} {at + 1} / {parts.length}</p>
          {alone ? <h2 className="part-name">{current.name}</h2> : <h3>{current.name}</h3>}
          <div className="actions">
            {current.key === 'saz' && <Link className="btn gold sm" to={paths.instrument('saz')}>{t('dress.aboutSaz')}<Icon of={ArrowRight} size={16} side="after" /></Link>}
            <button type="button" className="btn ghost sm" onClick={() => { select((at + 1) % parts.length); }}>{t('home.saz.next')}<Icon of={ArrowRight} size={16} side="after" /></button>
          </div>
          <p className="part-note">{t('dress.note')}</p>
        </div>
      </div>
    </section>
  );
}
