import { useI18n } from '../../i18n/context';
import { formatDuration } from '../../lib/format';
import { Icon } from './Icon';
import { Play } from './icons';

// Placeholder until media playback lands in M3.5: same footprint as the
// prototype player (no layout shift later), play button disabled.
export function PlayerStub({ title, subtitle, durationSec }: { title: string; subtitle?: string; durationSec: number | null }) {
  const { t } = useI18n();
  return (
    <div className="player" role="group" aria-label={t('player.label')}>
      <button type="button" className="pbtn" disabled aria-label={t('player.play')} title={t('player.soon')}>
        <Icon of={Play} solid />
      </button>
      <div className="ptrack">
        <b>{title}</b>
        <small>{subtitle ? `${subtitle} · ${t('player.soon')}` : t('player.soon')}</small>
        <div className="pbar" aria-hidden="true">
          <span />
        </div>
      </div>
      <span className="ptime">{formatDuration(durationSec) ?? '—:—'}</span>
    </div>
  );
}
