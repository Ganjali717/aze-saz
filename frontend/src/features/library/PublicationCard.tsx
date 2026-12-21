import type { Publication } from '../../api/types';
import { paths } from '../../app/paths';
import { RightsBadge } from '../../components/ui/Badges';
import { Card } from '../../components/ui/Card';
import type { ArtTone } from '../../components/ui/tone';
import { useI18n } from '../../i18n/context';
import { useLabels } from '../../lib/labels';

// Tags: type · year · source status. Rights in the footer: they decide
// whether the full text is available.
export function PublicationCard({ pub, tone }: { pub: Publication; tone: ArtTone }) {
  const { t } = useI18n();
  const { taxonomy } = useLabels();
  return (
    <Card
      to={paths.publication(pub.slug)}
      glyph="§"
      tone={tone}
      tags={[taxonomy('pub_type', pub.type), pub.year === null ? t('meta.yearUnknown') : String(pub.year)]}
      status={pub.sourceStatus}
      isSample={pub.isSample}
      isDraft={pub.isDraft}
      title={pub.title}
      titleLevel="h4"
      text={<p>{[pub.authors.join(', '), pub.field].filter(Boolean).join(' · ')}</p>}
      foot={<RightsBadge rights={pub.rights} />}
      action={t('card.view')}
    />
  );
}
