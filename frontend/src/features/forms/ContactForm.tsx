import type { MessageKey } from '../../i18n/az';
import { useSite } from '../../api/site';
import { SideCard } from '../../components/ui/Part';
import { useI18n } from '../../i18n/context';
import { Choice, FormError, Honeypot } from './fields';
import { Turnstile } from './Turnstile';
import { field, useSubmit } from './useSubmit';
import './forms.css';
import { Icon } from '../../components/ui/Icon';
import { ArrowRight } from '../../components/ui/icons';
import { validityIn } from './validity';

const topics = ['form.topic.general', 'form.topic.fix', 'form.topic.science', 'form.topic.legal'] as const;

/** «Bizə yazın» (mockup S22). */
export function ContactForm() {
  const { t } = useI18n();
  const s = useSubmit('/contact');
  return (
    <div className="pform-cols">
      <div className="pform-card">
        {s.done ? (
          <div role="status">
            <h2>{t('form.done.contact')}</h2>
            <p>{t('form.done.contactText')}</p>
            <button type="button" className="btn light" onClick={() => { s.setDone(false); }}>
              {t('form.done.again')}
            </button>
          </div>
        ) : (
          <form
            className="pform"
        {...validityIn(t)}
            aria-label={t('form.contactTitle')}
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              void s.submit({
                name: field(f, 'ad'),
                email: field(f, 'email'),
                subject: field(f, 'movzu'),
                message: field(f, 'mesaj'),
                consent: f.get('consent') === 'on',
                website: field(f, 'website'),
              });
            }}
          >
            <label>
              {t('form.yourName')}
              <input name="ad" required maxLength={120} autoComplete="name" />
            </label>
            <label>
              {t('form.email')}
              <input name="email" type="email" required maxLength={254} autoComplete="email" />
            </label>
            <Choice name="movzu" legend={t('form.topic')} options={topics} />
            <label>
              {t('form.message')}
              <textarea name="mesaj" rows={6} required maxLength={5000} />
            </label>
            <Honeypot />
            <label className="pform-check">
              <input type="checkbox" name="consent" required /> <span>{t('form.consent')}</span>
            </label>
            <Turnstile onToken={s.onToken} />
            <FormError text={s.error} />
            <button className="btn" disabled={s.busy || !s.ready}>
              {t('form.sendContact')}<Icon of={ArrowRight} size={16} side="after" />
            </button>
          </form>
        )}
      </div>
      <aside aria-label={t('form.contacts')}>
        <SideCard title={t('form.contacts')}>
          <Contacts />
        </SideCard>
      </aside>
    </div>
  );
}

// «Kontaktlar»: values from the CMS settings; «Əlavə olunacaq» until set.
function Contacts() {
  const { t } = useI18n();
  const site = useSite();
  const c = site?.contacts;
  const rows: [MessageKey, string | null | undefined, string | null][] = [
    ['form.contact.email', c?.email, c?.email ? `mailto:${c.email}` : null],
    ['form.contact.phone', c?.phone, c?.phone ? `tel:${c.phone.replace(/[^+0-9]/g, '')}` : null],
    ['form.contact.address', c?.address, null],
  ];
  return (
    <dl className="kv">
      {rows.map(([k, v, href]) => (
        <div key={k}>
          <dt>{t(k)}</dt>
          <dd>{v ? href ? <a href={href}>{v}</a> : v : <span className="muted">{t('form.contact.later')}</span>}</dd>
        </div>
      ))}
      {(site?.socials ?? []).map((s) => (
        <div key={s.url}>
          <dt>{t(`social.${s.network}` as MessageKey)}</dt>
          <dd>
            <a href={s.url} rel="noopener me" target="_blank">
              {s.url.replace(/^https:\/\/(www\.)?/, '')}
            </a>
          </dd>
        </div>
      ))}
    </dl>
  );
}
