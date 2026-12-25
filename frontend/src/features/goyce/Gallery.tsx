import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { queries } from '../../api/queries';
import { Marks } from '../../components/ui/Badges';
import { ErrorBlock } from '../../components/ui/ErrorBlock';
import { useI18n } from '../../i18n/context';

// «Tarixi fotoşəkillər»: licensed Wikimedia pictures (usable=true from the
// research package), always captioned «müəllif · lisenziya · mənbə». The
// files are our own copies in the public bucket: the CSP lets no other host
// in. A picture without its copy yet says so in words, not as an empty frame.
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
            <Picture key={im.url} url={im.url} title={im.title} />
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

function Picture({ url, title }: { url: string; title: string }) {
  const { t } = useI18n();
  const [failed, setFailed] = useState(false);
  if (failed) return <p className="gallery-none">{t('image.none')}</p>;
  return <img src={url} alt={title} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={() => { setFailed(true); }} />;
}
