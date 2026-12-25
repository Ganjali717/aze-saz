import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { SazSettings, SiteBanner, SiteContacts, SiteSocial } from '../../api/site';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { cms, cmsKeys, type Featured, type Principal } from './api';
import { errorText } from './errors';
import { personName, when } from './hello';
import { canPublish } from './model';
import { QueryError } from './QueryError';
import { AshiqWeekCard } from './AshiqWeekCard';
import { RefChips } from './RefChips';
import { useToast } from './toastContext';
import { Icon } from '../../components/ui/Icon';
import { ArrowRight, Check, X } from '../../components/ui/icons';

interface SiteSettings {
  general: { topline: string | null; slogan: string | null };
  contacts: SiteContacts;
  socials: SiteSocial[];
  banner: SiteBanner;
  maintenance: { on: boolean; message: string | null };
  saz: SazSettings;
  lineage: { hideUnproven: boolean };
}
interface Loaded {
  value: SiteSettings;
  updatedAt: string;
  actorEmail: string;
  networks: string[];
}

/** «Ayarlar» (mockup A17). Sign-in rules, limits and keys are not here on
 * purpose: they live in the server's configuration. */
export function SettingsPage({ user }: { user: Principal }) {
  const { t } = useI18n();
  const boss = user.role === 'super_admin';
  const site = useQuery({ queryKey: cmsKeys.siteSettings, queryFn: () => cms<Loaded>('GET', '/cms/settings/site'), enabled: boss });
  const featured = useQuery({ queryKey: cmsKeys.featured, queryFn: () => cms<Featured>('GET', '/cms/featured') });
  const error = site.error ?? featured.error;
  if (error) return <QueryError error={error} />;
  if (!featured.data || (boss && !site.data)) return <p role="status">{t('page.loading')}</p>;
  return <Form key={site.data?.updatedAt} loaded={site.data} featured={featured.data} editable={canPublish(user.role)} />;
}

function Form({ loaded, featured, editable }: { loaded?: Loaded; featured: Featured; editable: boolean }) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const toast = useToast();
  const [v, setV] = useState(loaded?.value);
  const [f, setF] = useState(featured);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const str = (s: string) => s || null;
  const siteChanged = v !== loaded?.value;
  const featuredChanged = f !== featured;
  const save = async () => {
    setError('');
    setBusy(true);
    try {
      if (v && siteChanged) await cms('PUT', '/cms/settings/site', v);
      if (featuredChanged) await cms('PUT', '/cms/featured', f);
      await Promise.all([qc.invalidateQueries({ queryKey: cmsKeys.siteSettings }), qc.invalidateQueries({ queryKey: cmsKeys.featured }), qc.invalidateQueries({ queryKey: ['site'] })]);
      toast({ text: t('cms.saved') });
    } catch (e) {
      setError(errorText(e, t));
    }
    setBusy(false);
  };
  const setSocial = (i: number, s: Partial<SiteSocial>) => {
    if (v) setV({ ...v, socials: v.socials.map((x, j) => (j === i ? { ...x, ...s } : x)) });
  };
  return (
    <form onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <div className="cms-site-head">
        <div>
          {loaded?.actorEmail && <p>{t('cms.site.updated')} {when(loaded.updatedAt)} · {personName(loaded.actorEmail)}</p>}
          <h1 className="cms-title">{t('cms.nav.settings')}</h1>
        </div>
        <button className="cms-btn primary" disabled={busy || !(siteChanged || featuredChanged)}>{t('cms.save')}</button>
        {error && <p className="cms-site-msg" role="alert">{error}</p>}
      </div>
      <div className="cms-me-grid cms-settings">
        <div>
          {v && loaded && (
            <>
              <section className="cms-side-card form" aria-labelledby="a-sayt">
                <h2 id="a-sayt">{t('cms.set.site')}</h2>
                <div className="cms-two">
                  <label>
                    {t('cms.set.slogan')}
                    <input maxLength={80} value={v.general.slogan ?? ''} onChange={(e) => { setV({ ...v, general: { ...v.general, slogan: str(e.target.value) } }); }} />
                  </label>
                  <label>
                    {t('cms.set.topline')}
                    <input maxLength={80} value={v.general.topline ?? ''} onChange={(e) => { setV({ ...v, general: { ...v.general, topline: str(e.target.value) } }); }} />
                  </label>
                </div>
                <p className="muted">{t('cms.set.empty')}</p>
              </section>
              <section className="cms-side-card form cms-saz-one" aria-labelledby="a-secere">
                <h2 id="a-secere">{t('cms.lineage.title')}</h2>
                <label className="check">
                  <input type="checkbox" checked={v.lineage.hideUnproven} onChange={(e) => { setV({ ...v, lineage: { hideUnproven: e.target.checked } }); }} />
                  {t('cms.lineage.hide')}
                </label>
                <p className="muted">{t('cms.lineage.note')}</p>
              </section>
              <SazCard value={v.saz} onChange={(saz) => { setV({ ...v, saz }); }} />
              <section className="cms-side-card form" aria-labelledby="a-elaqe">
                <h2 id="a-elaqe">{t('cms.set.contacts')}</h2>
                <div className="cms-two">
                  <label>
                    {t('form.contact.email')}
                    <input type="email" value={v.contacts.email ?? ''} onChange={(e) => { setV({ ...v, contacts: { ...v.contacts, email: str(e.target.value) } }); }} />
                  </label>
                  <label>
                    {t('form.contact.phone')}
                    <input type="tel" value={v.contacts.phone ?? ''} onChange={(e) => { setV({ ...v, contacts: { ...v.contacts, phone: str(e.target.value) } }); }} />
                  </label>
                </div>
                <label>
                  {t('form.contact.address')}
                  <input maxLength={200} value={v.contacts.address ?? ''} onChange={(e) => { setV({ ...v, contacts: { ...v.contacts, address: str(e.target.value) } }); }} />
                </label>
                <fieldset className="cms-buttons">
                  <legend>{t('cms.site.socials')}</legend>
                  {v.socials.map((s, i) => (
                    <div key={i}>
                      <label>
                        {t('cms.site.network')} {i + 1}
                        <select value={s.network} onChange={(e) => { setSocial(i, { network: e.target.value }); }}>
                          {loaded.networks.map((n) => <option key={n} value={n}>{n}</option>)}
                        </select>
                      </label>
                      <label>
                        {t('cms.menus.to')} {i + 1}
                        <input type="url" required value={s.url} placeholder="https://" onChange={(e) => { setSocial(i, { url: e.target.value }); }} />
                      </label>
                      <button type="button" className="cms-btn plain" aria-label={`${t('cms.remove')}: ${s.network}`} onClick={() => { setV({ ...v, socials: v.socials.filter((_, j) => j !== i) }); }}><Icon of={X} /></button>
                    </div>
                  ))}
                  {v.socials.length < 10 && <button type="button" className="cms-btn" onClick={() => { setV({ ...v, socials: [...v.socials, { network: loaded.networks[0] ?? 'website', url: '' }] }); }}>+ {t('cms.site.addSocial')}</button>}
                </fieldset>
              </section>
              <section className="cms-side-card form" aria-labelledby="a-elan">
                <h2 id="a-elan">{t('cms.site.banner')}</h2>
                <label className="chk">
                  <input type="checkbox" checked={v.banner.active} onChange={(e) => { setV({ ...v, banner: { ...v.banner, active: e.target.checked } }); }} />
                  {t('cms.site.bannerOn')}
                </label>
                <div className="cms-two">
                  <label>
                    {t('cms.site.bannerText')}
                    <input maxLength={200} required={v.banner.active} value={v.banner.text} onChange={(e) => { setV({ ...v, banner: { ...v.banner, text: e.target.value } }); }} />
                  </label>
                  <label>
                    {t('cms.site.bannerLink')}
                    <input value={v.banner.link ?? ''} placeholder="/xeberler/… · https://…" onChange={(e) => { setV({ ...v, banner: { ...v.banner, link: str(e.target.value) } }); }} />
                  </label>
                  <label>
                    {t('cms.site.bannerLevel')}
                    <select value={v.banner.level} onChange={(e) => { setV({ ...v, banner: { ...v.banner, level: e.target.value === 'warning' ? 'warning' : 'info' } }); }}>
                      <option value="info">{t('cms.site.levelInfo')}</option>
                      <option value="warning">{t('cms.site.levelWarning')}</option>
                    </select>
                  </label>
                  <label>
                    {t('cms.site.bannerUntil')}
                    <input type="datetime-local" value={v.banner.until ? toLocal(v.banner.until) : ''} onChange={(e) => { setV({ ...v, banner: { ...v.banner, until: e.target.value ? new Date(e.target.value).toISOString() : null } }); }} />
                  </label>
                </div>
              </section>
            </>
          )}
          <section className="cms-side-card form" aria-labelledby="a-secilmis">
            <h2 id="a-secilmis">{t('cms.featured.title')}</h2>
            {!editable && <p className="note">{t('cms.readOnly')}</p>}
            <RefChips kind="hava" label={t('cms.featured.havas')} ids={f.havaIds} disabled={!editable} onChange={(havaIds) => { setF({ ...f, havaIds }); }} />
            <RefChips kind="hava" one label={t('cms.featured.week')} ids={f.havaOfWeek ? [f.havaOfWeek.havaId] : []} disabled={!editable} onChange={([havaId]) => { setF({ ...f, havaOfWeek: havaId ? { havaId, from: f.havaOfWeek?.from ?? null, to: f.havaOfWeek?.to ?? null } : null }); }} />
          </section>
          <AshiqWeekCard editable={editable} />
        </div>
        <div>
          <section className="cms-side-card">
            <h2>{t('cms.set.security')}</h2>
            <ul className="cms-set-list">
              <li><Icon of={Check} size={16} side="before" />{t('cms.set.twoFactor')}</li>
              <li><Icon of={Check} size={16} side="before" />{t('cms.set.scan')}</li>
              <li>{t('cms.set.backup')}</li>
            </ul>
            <p className="muted">{t('cms.site.securityNote')}</p>
          </section>
          <section className="cms-side-card">
            <h2>{t('cms.rail.media')}</h2>
            <ul className="cms-set-list">
              <li>{t('cms.set.youtube')}</li>
              <li>{t('cms.set.maxFile')}</li>
            </ul>
            <Link className="cms-btn" to={`${paths.cms()}/media`}>{t('cms.set.library')}<Icon of={ArrowRight} size={16} side="after" /></Link>
          </section>
          {v && (
            <section className="cms-side-card form" aria-labelledby="a-texniki">
              <h2 id="a-texniki">{t('cms.site.maintenance')}</h2>
              <label className="chk">
                <input type="checkbox" checked={v.maintenance.on} onChange={(e) => { setV({ ...v, maintenance: { ...v.maintenance, on: e.target.checked } }); }} />
                {t('cms.site.maintenanceOn')}
              </label>
              {v.maintenance.on && <p className="cms-missing">{t('cms.site.maintenanceWarn')}</p>}
              <label>
                {t('cms.site.maintenanceMsg')}
                <textarea rows={2} maxLength={300} value={v.maintenance.message ?? ''} onChange={(e) => { setV({ ...v, maintenance: { ...v.maintenance, message: str(e.target.value) } }); }} />
              </label>
            </section>
          )}
        </div>
      </div>
    </form>
  );
}

function toLocal(iso: string): string {
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${String(d.getFullYear())}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** The tunings of the playable 3D saz: semitones from the first course. */
function SazCard({ value, onChange }: { value: SazSettings; onChange: (v: SazSettings) => void }) {
  const { t } = useI18n();
  const set = (i: number, x: Partial<SazSettings['tunings'][number]>) => { onChange({ ...value, tunings: value.tunings.map((y, j) => (j === i ? { ...y, ...x } : y)) }); };
  return (
    <section className="cms-side-card form" aria-labelledby="a-saz">
      <h2 id="a-saz">{t('cms.saz.title')}</h2>
      <p className="muted">{t('cms.saz.note')}</p>
      <label>
        {t('cms.saz.base')}
        <input type="number" min={40} max={76} required value={value.base} onChange={(e) => { onChange({ ...value, base: Number(e.target.value) }); }} />
      </label>
      {value.tunings.map((x, i) => (
        <fieldset key={i} className="cms-buttons cms-saz">
          <legend>{x.name || t('cms.saz.new')}</legend>
          <label>
            {t('cms.saz.name')}
            <input required maxLength={40} value={x.name} onChange={(e) => { set(i, { name: e.target.value }); }} />
          </label>
          {x.steps.map((n, c) => (
            <label key={c}>
              {t((['saz.string1', 'saz.string2', 'saz.string3'] as const)[c] ?? 'saz.string1')}
              <input type="number" min={-24} max={24} required value={n} onChange={(e) => { const steps: [number, number, number] = [...x.steps]; steps[c] = Number(e.target.value); set(i, { steps }); }} />
            </label>
          ))}
          <label className="check">
            <input type="checkbox" checked={x.confirmed} onChange={(e) => { set(i, { confirmed: e.target.checked }); }} />
            {t('cms.saz.confirmed')}
          </label>
          {value.tunings.length > 1 && <button type="button" className="cms-btn plain" aria-label={`${t('cms.remove')}: ${x.name}`} onClick={() => { onChange({ ...value, tunings: value.tunings.filter((_, j) => j !== i) }); }}><Icon of={X} /></button>}
        </fieldset>
      ))}
      {value.tunings.length < 12 && <button type="button" className="cms-btn" onClick={() => { onChange({ ...value, tunings: [...value.tunings, { name: '', steps: [0, 0, 0], confirmed: false }] }); }}>+ {t('cms.saz.add')}</button>}
    </section>
  );
}
