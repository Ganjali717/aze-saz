import { useEffect, useRef } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { paths } from '../../app/paths';
import { FileDrop } from '../../components/ui/FileDrop';
import { useI18n } from '../../i18n/context';
import type { Principal } from './api';
import { canEdit, type Kind } from './model';
import { UnfinishedUploads } from './UnfinishedUploads';
import { MEDIA_ACCEPT, MEDIA_MAX } from './upload';
import { useMediaDrop } from './useMediaDrop';

// The cards of mockup A02 in its order, then the two types it leaves out.
const CARDS: readonly { kind: Kind; tone?: 'teal' | 'gold' | 'dark' | 'sand' }[] = [
  { kind: 'ashiq', tone: 'teal' },
  { kind: 'hava', tone: 'gold' },
  { kind: 'poem' },
  { kind: 'publication' },
  { kind: 'media', tone: 'dark' },
  { kind: 'news' },
  { kind: 'place', tone: 'sand' },
  { kind: 'lesson' },
  { kind: 'page' },
  { kind: 'instrument' },
  { kind: 'glossary' },
  { kind: 'notation' },
  { kind: 'archive' },
  { kind: 'source' },
];

// «Nə əlavə edirik?»: choose a type, or drop files and get a draft for
// each. 
export function NewPage({ user }: { user: Principal }) {
  const { t } = useI18n();
  const { hash } = useLocation();
  const drop = useRef<HTMLElement>(null);
  const { files, add, remove } = useMediaDrop();

  useEffect(() => {
    if (hash !== '#fayl') return;
    drop.current?.scrollIntoView({ block: 'center' });
    drop.current?.querySelector('input')?.focus();
  }, [hash]);
  const made = files.filter((f) => f.itemId).length;
  return (
    <>
      <div className="cms-page-head">
        <div>
          <p>
            <Link to={`${paths.cms()}/material`}>{t('cms.nav.material')}</Link> / {t('cms.new.crumb')}
          </p>
          <h1 className="cms-title">{t('cms.new.title')}</h1>
        </div>
      </div>
      <div className="cms-cards">
        {CARDS.filter((c) => canEdit(user.role, c.kind)).map(({ kind, tone }) => (
          <Link key={kind} to={`${paths.cms()}/yeni/${kind}`} className={tone ? `cms-card ${tone}` : 'cms-card'}>
            <span>{t(`cms.new.hint.${kind}`)}</span>
            <b>{t(`cms.kind.${kind}`)}</b>
          </Link>
        ))}
      </div>
      {canEdit(user.role, 'media') && (
        <section ref={drop} className="cms-drop" aria-labelledby="cms-drop-title">
          <h2 id="cms-drop-title">{t('cms.new.drop')}</h2>
          <p>{t('cms.new.dropNote')}</p>
          <UnfinishedUploads busy={files.some((f) => f.status === 'uploading')} />
          <FileDrop
            accept={MEDIA_ACCEPT}
            types={t('cms.media.types')}
            maxSize={MEDIA_MAX}
            multiple
            files={files}
            onFiles={(f) => { add(f); }}
            onRemove={remove}
          />
          {made > 0 && (
            <p role="status">
              {t('cms.new.made').replace('{n}', String(made))} <Link to={`${paths.cms()}/material?kind=media&workflow=draft`}>{t('cms.new.open')}</Link>
            </p>
          )}
        </section>
      )}
    </>
  );
}
