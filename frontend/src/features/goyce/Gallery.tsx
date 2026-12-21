import { useQuery } from '@tanstack/react-query';
import { queries } from '../../api/queries';
import { Marks } from '../../components/ui/Badges';
import { ErrorBlock } from '../../components/ui/ErrorBlock';
import { useI18n } from '../../i18n/context';

// «Tarixi fotoşəkillər»: licensed Wikimedia pictures (usable=true from the
// research package), always captioned «müəllif · lisenziya · mənbə». The
// files stay on upload.wikimedia.org until the media pipeline (M3.5).
export function Gallery() {
  const { t } = useI18n();
  const q = useQuery(queries.images());
  if (q.isPending)
    return (
      <div className="gallery" aria-busy="true">
        {[0, 1, 2].map((i) => (
          <div key={i} className="gallery-skeleton skeleton" />
        ))}
      </div>
    );
  if (q.isError) return <ErrorBlock onRetry={() => void q.refetch()} />;
  if (q.data.length === 0) return <p className="muted">{t('profile.emptyTab')}</p>;
  return (
    <div className="gallery">
      {q.data.map((im) => (
        <figure key={im.id} className="gallery-item">
          <div className="gallery-img">
            <img src={im.url} alt={im.title} loading="lazy" decoding="async" referrerPolicy="no-referrer" />
          </div>
          <figcaption>
            <b>{im.title}</b> <Marks of={im} />
            <span className="gallery-credit">
              {im.author ?? t('image.authorUnknown')} · {im.licenses.join(', ') || t('image.licenseUnknown')}
              {im.pageUrl && (
                <>
                  {' · '}
                  <a href={im.pageUrl} target="_blank" rel="noopener noreferrer">
                    {t('image.source')}
                  </a>
                </>
              )}
            </span>
          </figcaption>
        </figure>
      ))}
    </div>
  );
}
