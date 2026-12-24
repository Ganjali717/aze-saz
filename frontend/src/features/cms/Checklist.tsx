import { useState } from 'react';
import { useI18n } from '../../i18n/context';
import type { Readiness } from './api';
import { useFieldLabel } from './msg';

// Opens what hides the field and puts the cursor into it.
function goTo(name: string) {
  const box = document.querySelector<HTMLElement>(`.cms-editor [data-field="${CSS.escape(name)}"]`) ?? document.querySelector<HTMLElement>('.cms-editor [data-field="editorial"]');
  if (!box) return;
  box.closest('details')?.setAttribute('open', '');
  box.scrollIntoView({ block: 'center' });
  box.querySelector<HTMLElement>('input, textarea, select, [contenteditable=true], button')?.focus({ preventScroll: true });
}

/** What is still to do (mockup V2Redaktor): required fields block the
 * publishing, recommended ones only count in the percentage. */
export function Checklist({ readiness: r }: { readiness: Readiness }) {
  const { t } = useI18n();
  const field = useFieldLabel();
  const [all, setAll] = useState(false);
  const chip = (name: string, must: boolean) => (
    <li key={name}>
      <button type="button" className={must ? 'must' : undefined} onClick={() => { goTo(name); }}>
        <span aria-hidden="true">☐ </span>
        {field(name)}
      </button>
    </li>
  );
  return (
    <section className="cms-check" aria-label={t('cms.check.title')}>
      {r.missingRequired.length === 0 ? <p className="ok">✓ {t('cms.check.ready')}</p> : <p>{t('cms.check.required')}</p>}
      <ul>
        {r.missingRequired.map((n) => chip(n, true))}
        {all && r.missingRecommended.map((n) => chip(n, false))}
        {r.missingRecommended.length > 0 && (
          <li>
            <button type="button" className="more" aria-expanded={all} onClick={() => { setAll(!all); }}>
              {t(all ? 'cms.check.less' : 'cms.check.more').replace('{n}', String(r.missingRecommended.length))}
            </button>
          </li>
        )}
      </ul>
    </section>
  );
}
