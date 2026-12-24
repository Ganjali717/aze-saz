import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { queries } from '../../api/queries';
import { paths } from '../../app/paths';
import { Card } from '../../components/ui/Card';
import { ErrorBlock } from '../../components/ui/ErrorBlock';
import { toneAt } from '../../components/ui/tone';
import { useI18n } from '../../i18n/context';
import { Icon } from '../../components/ui/Icon';
import { ArrowRight, Music } from '../../components/ui/icons';

// «Mədəni mühit»: the havas tied to Göyçə, as cards — saz tuning, verse
// form and the linked ashiq — with a link to the full catalogue.
export function GoyceHavas() {
  const { t } = useI18n();
  const q = useQuery(queries.goyceHavas());
  return (
    <section className="goyce-havas" aria-labelledby="goyce-havas">
      <div className="sec-row">
        <h3 id="goyce-havas">{t('goyce.havasTitle')}</h3>
        <Link className="link" to={paths.havas()}>
          {t('goyce.toCatalog')}<Icon of={ArrowRight} size={16} side="after" />
        </Link>
      </div>
      {q.isPending ? (
        <div className="grid g3" aria-busy="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="card-skeleton skeleton" />
          ))}
        </div>
      ) : q.isError ? (
        <ErrorBlock onRetry={() => void q.refetch()} />
      ) : q.data.length === 0 ? (
        <p className="muted">{t('profile.emptyTab')}</p>
      ) : (
        <div className="grid g3">
          {q.data.map((h, i) => (
            <Card
              key={h.id}
              to={paths.hava(h.slug)}
              glyph={<Icon of={Music} />}
              tone={toneAt(i)}
              tags={[h.tuning ?? t('hava.tuningUnknown'), h.poemForm ?? t('hava.poemFormUnknown')]}
              status={h.sourceStatus}
              isSample={h.isSample}
              isDraft={h.isDraft}
              title={h.name}
              text={
                <p>
                  {h.ashiqs.length > 0
                    ? h.ashiqs.map((a, j) => (
                        <span key={a.slug}>
                          {j > 0 && ', '}
                          {a.displayName}
                        </span>
                      ))
                    : t('goyce.noAshiqLink')}
                </p>
              }
              action={t('card.passport')}
            />
          ))}
        </div>
      )}
    </section>
  );
}
