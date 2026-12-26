import { useQuery } from '@tanstack/react-query';
import { useId, useState, type ReactNode } from 'react';
import { queries } from '../../api/queries';
import { Icon } from '../../components/ui/Icon';
import { ArrowRight } from '../../components/ui/icons';
import { useI18n } from '../../i18n/context';
import type { Model } from '../saz3d/model';
import { ModelSwitch, PartPicture, PartTabs } from '../saz3d/PartTabs';
import type { StudioProps } from '../saz3d/Studio';
import { useModel, type Lazy } from '../saz3d/useModel';
import { modelAuthor } from './models';

export interface AnatomyProps<K extends string> {
  slug: string;
  eyebrow: string;
  title: string;
  text: string;
  /** The picture and where its parts are, in % of it. */
  picture: ReactNode;
  marks: Record<K, { x: number; y: number }>;
  load: (m: Lazy) => Promise<Model<K>>;
  studio: (m: Lazy, props: StudioProps<K>) => ReactNode;
  /** The picture can be changed for the 3D model. */
  model: boolean;
  /** What the card of a part offers besides the next part. */
  action?: ReactNode;
}

/** How an instrument is made: its parts as a tab list (arrow keys move
 * between them), numbers on the picture select the same part. Hidden when the
 * instrument or its parts are missing. The model loads on demand (EM 24.12). */
export function Anatomy<K extends string>({ slug, eyebrow, title, text, picture, marks, load, studio, model, action }: AnatomyProps<K>) {
  const { t } = useI18n();
  const thing = useQuery(queries.instrument(slug));
  const [selected, setSelected] = useState(0);
  const [asked, setAsked] = useState(0);
  const base = useId();
  const { open, state, start, back } = useModel(load);

  // Reserve the block's height while loading (no layout shift).
  if (thing.isPending) return <div className="anat-placeholder" aria-hidden="true" />;
  const parts = thing.data?.parts ?? [];
  if (parts.length === 0) return null;
  const author = model ? modelAuthor(slug) : null;
  const current = parts[Math.min(selected, parts.length - 1)];
  if (!current) return null;

  const select = (i: number) => {
    setSelected(i % parts.length);
    setAsked((x) => x + 1);
  };

  const tabs = (id: string) => <PartTabs base={id} label={title} parts={parts} selected={selected} onSelect={select} />;
  const info = (id: string) => (
    <div className="part-info" id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-tab-${current.key}`}>
      <p className="eyebrow eyebrow--gold">
        {t('home.saz.part')} {selected + 1} / {parts.length}
      </p>
      <h3>{current.name}</h3>
      <p>{current.description ?? t('home.saz.noDescription')}</p>
      <div className="actions">
        {action}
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
      {author && <p className="part-note">{t('instruments.modelAuthor').replace('{name}', author)}</p>}
    </div>
  );

  return (
    <section className="blk blk--flush" aria-labelledby={`${base}-title`}>
      <div className="wrap">
        <div className="sec-head">
          <div>
            <p className="eyebrow">{eyebrow}</p>
            <h2 id={`${base}-title`}>{title}</h2>
          </div>
          <p>{text}</p>
        </div>
        <div className="anat">
          {tabs(base)}
          <div className={open ? 'anat-fig studio' : 'anat-fig'}>
            {open ? (
              studio(open.kit, { model: open.model, parts, selected, asked, onSelect: select, onFail: () => { back(true); }, onBack: () => { back(); }, panel: <>{tabs(`${base}-full`)}{info(`${base}-full`)}</> })
            ) : (
              <PartPicture parts={parts} marks={marks} selected={selected} onSelect={select}>
                {picture}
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
