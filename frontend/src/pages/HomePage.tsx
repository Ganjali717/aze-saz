import sazUrl from '@assets/saz.webp';
import { useHealth } from '../api/health';
import { brand } from '../config/brand';
import { useI18n } from '../i18n/context';

export function HomePage() {
  const { t } = useI18n();
  const health = useHealth();

  const apiStatus = health.isPending ? t('api.checking') : health.isError ? t('api.down') : t('api.ok');

  return (
    <main className="page wrap shell">
      <img className="shell-saz" src={sazUrl} alt={t('home.sazAlt')} width={140} />
      <div>
        <p className="eyebrow">{t('home.eyebrow')}</p>
        <h1>{brand.name}</h1>
        <p className="shell-tagline">{brand.tagline}</p>
        <p className="muted">{t('home.lead')}</p>
        <p className="shell-status" role="status" data-state={health.isError ? 'down' : health.isPending ? 'pending' : 'ok'}>
          {apiStatus}
          {health.data && ` · ${health.data.version} (${health.data.commit})`}
        </p>
      </div>
    </main>
  );
}
