import { Link } from 'react-router-dom';
import type { HavaCard as HavaCardData } from '../../api/types';
import { paths } from '../../app/paths';
import { CardMarks } from '../../components/ui/CardMarks';
import { useHeadingLevel } from '../../components/ui/headingLevel';
import type { ArtTone } from '../../components/ui/tone';
import { useI18n } from '../../i18n/context';
import { formatDuration } from '../../lib/format';
import { Icon } from '../../components/ui/Icon';
import { Play } from '../../components/ui/icons';
import { useTerm } from '../../lib/terms';

// A hava of mockup S03: a coloured tile; the round mark is there only when
// there is something to hear.
export function HavaCard({ hava, tone }: { hava: HavaCardData; tone: ArtTone }) {
  const term = useTerm();
  const { t } = useI18n();
  const Title = `h${String(useHeadingLevel())}` as 'h2' | 'h3' | 'h4';
  const sound = hava.features.includes('audio') || hava.features.includes('video');
  return (
    <article className={`tile tile-${tone}`}>
      <div className="tile-top" aria-hidden="true">
        <span className="bars">
          {[12, 24, 16, 20].map((h) => <i key={h} style={{ height: h }} />)}
        </span>
        {sound && (
          <span className="play">
            <Icon of={Play} size={16} solid />
          </span>
        )}
      </div>
      <div>
        <Title>
          <Link className="card-link" to={paths.hava(hava.slug)}>
            {hava.name}
          </Link>
        </Title>
        <p>{[term(hava.group), hava.ashiqs[0]?.displayName, formatDuration(hava.durationSec)].filter(Boolean).join(' · ') || t('home.tunes.hava')}</p>
        <CardMarks of={hava} />
      </div>
    </article>
  );
}
