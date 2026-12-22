import { useI18n } from '../../i18n/context';
import type { Seo } from './api';
import { publicPath } from './seoPaths';

// Search engines show about 60 characters of a title and 160 of a
// description; longer text is allowed (up to the server limits) but cut.
const TITLE_HINT = 60;
const DESC_HINT = 160;

// SEO of one item: overrides of the generated <title>, description and
// Open Graph image, and noindex. Empty fields keep the generated values.
export function SeoPanel({
  kind,
  slug,
  title,
  value,
  disabled,
  onChange,
}: {
  kind: string;
  slug: string;
  title: string;
  value: Seo;
  disabled: boolean;
  onChange: (v: Seo) => void;
}) {
  const { t } = useI18n();
  const page = publicPath(kind, slug);
  if (!page) return null;
  const set = (k: keyof Seo, v: string | boolean) => {
    onChange({ ...value, [k]: typeof v === 'string' ? v || null : v });
  };
  const shownTitle = value.title ?? title;
  return (
    <div className="panel form">
      <h3>{t('cms.seo.title')}</h3>
      <div className="cms-snippet" aria-label={t('cms.seo.preview')}>
        <span className="url">{page}</span>
        <span className="t">{shownTitle.length > TITLE_HINT ? `${shownTitle.slice(0, TITLE_HINT)}…` : shownTitle}</span>
        <span className="d">{value.description ?? t('cms.seo.generated')}</span>
      </div>
      <label>
        {t('cms.seo.metaTitle')}
        <input value={value.title ?? ''} maxLength={120} disabled={disabled} placeholder={title} onChange={(e) => { set('title', e.target.value); }} />
        <span className={`count${(value.title ?? '').length > TITLE_HINT ? ' over' : ''}`}>
          {(value.title ?? '').length} / {TITLE_HINT}
        </span>
      </label>
      <label>
        {t('cms.seo.description')}
        <textarea rows={3} maxLength={300} value={value.description ?? ''} disabled={disabled} onChange={(e) => { set('description', e.target.value); }} />
        <span className={`count${(value.description ?? '').length > DESC_HINT ? ' over' : ''}`}>
          {(value.description ?? '').length} / {DESC_HINT}
        </span>
      </label>
      <label>
        {t('cms.seo.ogImage')}
        <input value={value.ogImage ?? ''} maxLength={500} disabled={disabled} placeholder="https://… / /assets/…" onChange={(e) => { set('ogImage', e.target.value); }} />
      </label>
      <label className="chk">
        <input type="checkbox" checked={value.noindex} disabled={disabled} onChange={(e) => { set('noindex', e.target.checked); }} />
        {t('cms.seo.noindex')}
      </label>
    </div>
  );
}
