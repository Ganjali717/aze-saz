import { Link } from 'react-router-dom';
import type { HavaCard } from '../../api/types';
import { paths } from '../../app/paths';
import { Marks, StatusBadge } from '../../components/ui/Badges';
import { PlayerStub } from '../../components/ui/PlayerStub';
import { useI18n } from '../../i18n/context';
import { Icon } from '../../components/ui/Icon';
import { ArrowRight, Music } from '../../components/ui/icons';
import { useTerm } from '../../lib/terms';

// «Həftənin havası»: chosen by the editors (featured slot `hava_of_week`).
// Hidden when the slot is empty.
export function HavaOfWeek({ hava }: { hava: HavaCard }) {
  const term = useTerm();
  const { t } = useI18n();
  const performers = hava.ashiqs.map((a) => a.displayName).join(', ');
  return (
    <section className="feature f2" aria-labelledby="home-how">
      <span className="bgglyph" aria-hidden="true">
        <Icon of={Music} />
      </span>
      <p className="eyebrow eyebrow--gold">{t('home.how.eyebrow')}</p>
      <h2 id="home-how">{hava.name}</h2>
      <div className="feature-meta">
        {hava.group && <span>{term(hava.group)}</span>}
        <StatusBadge status={hava.sourceStatus} />
        <Marks of={hava} />
      </div>
      <PlayerStub title={`${hava.name} — ${t('home.how.sample')}`} subtitle={performers || undefined} durationSec={hava.durationSec} />
      <div className="actions">
        <Link className="btn gold" to={paths.hava(hava.slug)}>
          {t('home.how.passport')}<Icon of={ArrowRight} size={16} side="after" />
        </Link>
        {hava.features.includes('notation') && (
          <Link className="btn ghost" to={`${paths.hava(hava.slug)}#not`}>
            {t('nav.havas.notations')}
          </Link>
        )}
      </div>
    </section>
  );
}
