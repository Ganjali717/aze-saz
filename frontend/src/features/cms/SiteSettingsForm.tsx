import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { SiteBanner, SiteContacts, SiteSocial } from '../../api/site';
import { useI18n } from '../../i18n/context';
import { cms, cmsKeys } from './api';
import { when } from './hello';
import { errorText } from './errors';
import { useToast } from './toastContext';

interface SiteSettings {
  contacts: SiteContacts;
  socials: SiteSocial[];
  banner: SiteBanner;
  maintenance: { on: boolean; message: string | null };
}

interface Loaded {
  value: SiteSettings;
  updatedAt: string;
  actorEmail: string;
  networks: string[];
}

// Contacts, socials, the announcement banner and maintenance mode
// (super_admin). Security settings are not here on purpose: they live in
// the server configuration.
export function SiteSettingsForm() {
  const { t } = useI18n();
  const q = useQuery({ queryKey: cmsKeys.siteSettings, queryFn: () => cms<Loaded>('GET', '/cms/settings/site') });
  if (q.isError) return <p className="note pom" role="alert">{errorText(q.error, t)}</p>;
  if (!q.data) return <p role="status">{t('page.loading')}</p>;
  return <Form key={q.data.updatedAt} loaded={q.data} />;
}

function Form({ loaded }: { loaded: Loaded }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [v, setV] = useState<SiteSettings>(loaded.value);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const str = (s: string) => s || null;
  const save = async () => {
    setMsg(null);
    setBusy(true);
    try {
      await cms('PUT', '/cms/settings/site', v);
      await qc.invalidateQueries({ queryKey: cmsKeys.siteSettings });
      await qc.invalidateQueries({ queryKey: ['site'] });
      toast({ text: t('cms.saved') });
    } catch (e) {
      setMsg({ ok: false, text: errorText(e, t) });
    } finally {
      setBusy(false);
    }
  };
  const setSocial = (i: number, s: Partial<SiteSocial>) => {
    setV({ ...v, socials: v.socials.map((x, j) => (j === i ? { ...x, ...s } : x)) });
  };
  return (
    <div className="panel form">
      <h2>{t('cms.site.title')}</h2>
      {loaded.actorEmail && (
        <p className="muted">
          {t('cms.site.updated')} {when(loaded.updatedAt)} · {loaded.actorEmail}
        </p>
      )}
      <fieldset>
        <legend>{t('form.contacts')}</legend>
        <label>
          {t('form.contact.email')}
          <input type="email" value={v.contacts.email ?? ''} onChange={(e) => { setV({ ...v, contacts: { ...v.contacts, email: str(e.target.value) } }); }} />
        </label>
        <label>
          {t('form.contact.phone')}
          <input type="tel" value={v.contacts.phone ?? ''} onChange={(e) => { setV({ ...v, contacts: { ...v.contacts, phone: str(e.target.value) } }); }} />
        </label>
        <label>
          {t('form.contact.address')}
          <input maxLength={200} value={v.contacts.address ?? ''} onChange={(e) => { setV({ ...v, contacts: { ...v.contacts, address: str(e.target.value) } }); }} />
        </label>
      </fieldset>
      <fieldset>
        <legend>{t('cms.site.socials')}</legend>
        {v.socials.map((s, i) => (
          <div className="cms-social" key={i}>
            <label>
              {t('cms.site.network')}
              <select className="sel" value={s.network} onChange={(e) => { setSocial(i, { network: e.target.value }); }}>
                {loaded.networks.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </label>
            <label>
              URL
              <input type="url" value={s.url} placeholder="https://" onChange={(e) => { setSocial(i, { url: e.target.value }); }} />
            </label>
            <button type="button" className="btn light sm" onClick={() => { setV({ ...v, socials: v.socials.filter((_, j) => j !== i) }); }}>
              {t('cms.seo.remove')}
            </button>
          </div>
        ))}
        {v.socials.length < 10 && (
          <button type="button" className="btn light sm" onClick={() => { setV({ ...v, socials: [...v.socials, { network: loaded.networks[0] ?? 'website', url: '' }] }); }}>
            + {t('cms.site.addSocial')}
          </button>
        )}
      </fieldset>
      <fieldset>
        <legend>{t('cms.site.banner')}</legend>
        <label className="chk">
          <input type="checkbox" checked={v.banner.active} onChange={(e) => { setV({ ...v, banner: { ...v.banner, active: e.target.checked } }); }} />
          {t('cms.site.bannerOn')}
        </label>
        <label>
          {t('cms.site.bannerText')}
          <input maxLength={200} value={v.banner.text} onChange={(e) => { setV({ ...v, banner: { ...v.banner, text: e.target.value } }); }} />
        </label>
        <label>
          {t('cms.site.bannerLink')}
          <input value={v.banner.link ?? ''} placeholder="/xeberler/… · https://…" onChange={(e) => { setV({ ...v, banner: { ...v.banner, link: str(e.target.value) } }); }} />
        </label>
        <label>
          {t('cms.site.bannerLevel')}
          <select className="sel" value={v.banner.level} onChange={(e) => { setV({ ...v, banner: { ...v.banner, level: e.target.value === 'warning' ? 'warning' : 'info' } }); }}>
            <option value="info">{t('cms.site.levelInfo')}</option>
            <option value="warning">{t('cms.site.levelWarning')}</option>
          </select>
        </label>
        <label>
          {t('cms.site.bannerUntil')}
          <input
            type="datetime-local"
            value={v.banner.until ? toLocal(v.banner.until) : ''}
            onChange={(e) => { setV({ ...v, banner: { ...v.banner, until: e.target.value ? new Date(e.target.value).toISOString() : null } }); }}
          />
        </label>
      </fieldset>
      <fieldset>
        <legend>{t('cms.site.maintenance')}</legend>
        <label className="chk">
          <input type="checkbox" checked={v.maintenance.on} onChange={(e) => { setV({ ...v, maintenance: { ...v.maintenance, on: e.target.checked } }); }} />
          {t('cms.site.maintenanceOn')}
        </label>
        {v.maintenance.on && <p className="note pom">{t('cms.site.maintenanceWarn')}</p>}
        <label>
          {t('cms.site.maintenanceMsg')}
          <textarea rows={2} maxLength={300} value={v.maintenance.message ?? ''} onChange={(e) => { setV({ ...v, maintenance: { ...v.maintenance, message: str(e.target.value) } }); }} />
        </label>
      </fieldset>
      <p className="muted">{t('cms.site.securityNote')}</p>
      {msg && (
        <p className={msg.ok ? 'ok' : 'err'} role={msg.ok ? 'status' : 'alert'}>
          {msg.text}
        </p>
      )}
      <button type="button" className="btn" disabled={busy} onClick={() => void save()}>
        {t('cms.save')}
      </button>
    </div>
  );
}

function toLocal(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
