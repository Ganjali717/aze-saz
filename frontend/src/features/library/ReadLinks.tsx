import { Link } from 'react-router-dom';
import type { Publication } from '../../api/types';
import { paths } from '../../app/paths';
import { Icon } from '../../components/ui/Icon';
import { BookOpen, Download } from '../../components/ui/icons';
import { useI18n } from '../../i18n/context';

const mb = (n: number, lang: string) => `${new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(Math.max(n / 1024 / 1024, 0.1))} MB`;

/** «Oxu»: opens the reader. Only where the rights let the text be read. */
export function ReadLink({ of: p, className = 'btn gold' }: { of: Publication; className?: string }) {
  const { t } = useI18n();
  if (!p.pdf) return null;
  return <Link className={className} to={paths.read(p.slug)} aria-label={`${t('reader.read')}: ${p.title}`}><Icon of={BookOpen} size={20} side="before" />{t('reader.read')}</Link>;
}

/** «Yüklə»: only where the rights let the file be taken away. */
export function DownloadLink({ of: p }: { of: Publication }) {
  const { t, lang } = useI18n();
  if (!p.pdf?.download) return null;
  return (
    <a className="btn light" href={`/api/v1/publications/${encodeURIComponent(p.slug)}/pdf?download=1`} download>
      <Icon of={Download} size={20} side="before" />{t('reader.download')} · PDF, {mb(p.pdf.bytes, lang)}
    </a>
  );
}
