import { Pending } from '../components/ui/Pending';
import { useI18n } from '../i18n/context';

// Placeholder for sections whose UI lands in M2.2–M2.6. Keeps every menu
// link resolvable so the layout can be reviewed end to end.
export function SectionStubPage() {
  const { t } = useI18n();
  return (
    <div className="page wrap stub">
      <p className="eyebrow">{t('nav.soon')}</p>
      <h1>{t('page.stubTitle')}</h1>
      <Pending>{t('page.stubText')}</Pending>
    </div>
  );
}
