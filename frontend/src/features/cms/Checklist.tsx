import { useState } from 'react';
import { useI18n } from '../../i18n/context';
import type { Readiness } from './api';
import { goTo } from './goTo';
import { useFieldLabel } from './msg';
import { Icon } from '../../components/ui/Icon';
import { Check, Square } from '../../components/ui/icons';

/** What is still to do (mockup V2Redaktor): required fields block the
 * publishing, recommended ones only count in the percentage. */
export function Checklist({ readiness: r }: { readiness: Readiness }) {
  const { t } = useI18n();
  const field = useFieldLabel();
  const [all, setAll] = useState(false);
  const chip = (name: string, must: boolean) => (
    <li key={name}>
      <button type="button" className={must ? 'must' : undefined} onClick={() => { goTo(name); }}>
        <Icon of={Square} size={16} side="before" />
        {field(name)}
      </button>
    </li>
  );
  return (
    <section className="cms-check" aria-label={t('cms.check.title')}>
      {r.missingRequired.length === 0 ? <p className="ok"><Icon of={Check} size={16} side="before" />{t('cms.check.ready')}</p> : <p>{t('cms.check.required')}</p>}
      <ul>
        {r.missingRequired.map((n) => chip(n, true))}
        {all && r.missingRecommended.map((n) => chip(n, false))}
        {r.missingRecommended.length > 0 && (
          <li>
            <button type="button" className="rest" aria-expanded={all} onClick={() => { setAll(!all); }}>
              {t(all ? 'cms.check.less' : 'cms.check.more').replace('{n}', String(r.missingRecommended.length))}
            </button>
          </li>
        )}
      </ul>
    </section>
  );
}
