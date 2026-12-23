import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { useMeta } from '../../api/meta';
import { useI18n } from '../../i18n/context';
import type { FooterDoc, L10n, MenuDoc, MenuSectionDoc, NavLinkDoc, TopbarDoc } from '../nav/applyMenu';
import { buildNav } from '../nav/navModel';
import { cms, cmsKeys, type Principal } from './api';
import { errorText } from './errors';
import { useToast } from './toastContext';

type Key = 'menu' | 'footer' | 'topbar';

interface Stored {
  value: unknown;
  updatedAt: string;
  actorEmail: string;
}

// «Menyu»: the header menu with its mega menus, the footer and the topbar
// (super_admin). The built-in navigation stays underneath: sections not
// listed keep their place, and an empty document changes nothing.
export function NavEditor({ user }: { user: Principal }) {
  const { t } = useI18n();
  const [tab, setTab] = useState<Key>('menu');
  if (user.role !== 'super_admin') return <p className="note">{t('cms.noAccess')}</p>;
  return (
    <div className="panel form">
      <div className="cms-tabs" role="tablist">
        {(['menu', 'footer', 'topbar'] as const).map((k) => (
          <button key={k} type="button" role="tab" aria-selected={tab === k} className={tab === k ? 'btn sm' : 'btn light sm'} onClick={() => { setTab(k); }}>
            {t(`cms.menus.${k}`)}
          </button>
        ))}
      </div>
      <Loader key={tab} docKey={tab} />
    </div>
  );
}

function Loader({ docKey }: { docKey: Key }) {
  const { t } = useI18n();
  const q = useQuery({ queryKey: cmsKeys.doc(docKey), queryFn: () => cms<Stored>('GET', `/cms/settings/${docKey}`) });
  if (q.isError) return <p className="note pom" role="alert">{errorText(q.error, t)}</p>;
  if (!q.data) return <p role="status">{t('page.loading')}</p>;
  if (docKey === 'menu') return <MenuForm key={q.data.updatedAt} initial={q.data.value as MenuDoc} />;
  if (docKey === 'footer') return <FooterForm key={q.data.updatedAt} initial={q.data.value as FooterDoc} />;
  return <TopbarForm key={q.data.updatedAt} initial={q.data.value as TopbarDoc} />;
}

function useSave(docKey: Key) {
  const { t } = useI18n();
  const qc = useQueryClient();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const toast = useToast();
  const save = async (value: unknown) => {
    setMsg(null);
    setBusy(true);
    try {
      await cms('PUT', `/cms/settings/${docKey}`, value);
      await qc.invalidateQueries({ queryKey: cmsKeys.doc(docKey) });
      await qc.invalidateQueries({ queryKey: ['site'] });
      toast({ text: t('cms.saved') });
    } catch (e) {
      setMsg({ ok: false, text: errorText(e, t) });
    }
    setBusy(false);
  };
  const footer = (value: unknown) => (
    <>
      {msg && (
        <p className={msg.ok ? 'ok' : 'err'} role={msg.ok ? 'status' : 'alert'}>
          {msg.text}
        </p>
      )}
      <button type="button" className="btn" disabled={busy} onClick={() => void save(value)}>
        {t('cms.save')}
      </button>
    </>
  );
  return footer;
}

function move<T>(list: T[], i: number, d: -1 | 1): T[] {
  const j = i + d;
  if (j < 0 || j >= list.length) return list;
  const out = [...list];
  [out[i], out[j]] = [out[j] as T, out[i] as T];
  return out;
}

function LabelInputs({ value, onChange, placeholder, legend }: { value: L10n | undefined; onChange: (v: L10n | undefined) => void; placeholder?: string; legend: string }) {
  const v = value ?? { az: '' };
  const set = (lang: 'az' | 'en' | 'ru', s: string) => {
    const next: L10n = { ...v, [lang]: s || undefined, az: lang === 'az' ? s : v.az };
    onChange(next.az || next.en || next.ru ? next : undefined);
  };
  return (
    <div className="cms-l10n">
      {(['az', 'en', 'ru'] as const).map((l) => (
        <label key={l}>
          {legend} · {l.toUpperCase()}
          <input value={v[l] ?? ''} maxLength={60} placeholder={l === 'az' ? placeholder : undefined} onChange={(e) => { set(l, e.target.value); }} />
        </label>
      ))}
    </div>
  );
}

function LinkList({ links, onChange, max }: { links: NavLinkDoc[]; onChange: (l: NavLinkDoc[]) => void; max: number }) {
  const { t } = useI18n();
  return (
    <div className="cms-links">
      {links.map((l, i) => (
        <div className="cms-link-row" key={i}>
          <LabelInputs legend={t('cms.menus.label')} value={l.label} onChange={(v) => { onChange(links.map((x, j) => (j === i ? { ...x, label: v ?? { az: '' } } : x))); }} />
          <label>
            {t('cms.menus.to')}
            <input value={l.to} placeholder="/… · https://…" onChange={(e) => { onChange(links.map((x, j) => (j === i ? { ...x, to: e.target.value } : x))); }} />
          </label>
          <div className="cms-row-actions">
            <button type="button" className="btn light sm" aria-label={t('cms.menus.up')} onClick={() => { onChange(move(links, i, -1)); }}>↑</button>
            <button type="button" className="btn light sm" aria-label={t('cms.menus.down')} onClick={() => { onChange(move(links, i, 1)); }}>↓</button>
            <button type="button" className="btn light sm" onClick={() => { onChange(links.filter((_, j) => j !== i)); }}>{t('cms.seo.remove')}</button>
          </div>
        </div>
      ))}
      {links.length < max && (
        <button type="button" className="btn light sm" onClick={() => { onChange([...links, { label: { az: '' }, to: '' }]); }}>
          + {t('cms.menus.addLink')}
        </button>
      )}
    </div>
  );
}

function MenuForm({ initial }: { initial: MenuDoc }) {
  const { t, lang } = useI18n();
  const meta = useMeta();
  const builtin = useMemo(() => buildNav(meta.data, lang), [meta.data, lang]);
  // Every built-in section appears, in the document's order first.
  const [sections, setSections] = useState<MenuSectionDoc[]>(() => {
    const listed = initial.sections ?? [];
    const ids = new Set(listed.map((s) => s.id));
    return [...listed, ...builtin.filter((s) => !ids.has(s.id)).map((s) => ({ id: s.id }))];
  });
  const footer = useSave('menu');
  const set = (i: number, s: Partial<MenuSectionDoc>) => {
    setSections(sections.map((x, j) => (j === i ? { ...x, ...s } : x)));
  };
  const clean = (): MenuDoc => ({
    sections: sections.map((s) => {
      const out: MenuSectionDoc = { id: s.id };
      if (s.hidden) out.hidden = true;
      if (s.label?.az) out.label = s.label;
      if (s.to) out.to = s.to;
      if (s.hide?.length) out.hide = s.hide;
      if (s.add?.length) out.add = s.add;
      return out;
    }),
  });
  return (
    <>
      <p className="muted">{t('cms.menus.menuNote')}</p>
      {sections.map((s, i) => {
        const base = builtin.find((b) => b.id === s.id);
        return (
          <fieldset key={s.id} className="cms-menu-section">
            <legend>
              {s.label?.az ?? (base ? t(base.label) : s.id)} {s.hidden && <span className="muted">({t('cms.menus.hidden')})</span>}
            </legend>
            <div className="cms-row-actions">
              <button type="button" className="btn light sm" aria-label={t('cms.menus.up')} onClick={() => { setSections(move(sections, i, -1)); }}>↑</button>
              <button type="button" className="btn light sm" aria-label={t('cms.menus.down')} onClick={() => { setSections(move(sections, i, 1)); }}>↓</button>
              <label className="chk">
                <input type="checkbox" checked={!!s.hidden} onChange={(e) => { set(i, { hidden: e.target.checked }); }} />
                {t('cms.menus.hide')}
              </label>
              {!base && (
                <button type="button" className="btn light sm" onClick={() => { setSections(sections.filter((_, j) => j !== i)); }}>{t('cms.seo.remove')}</button>
              )}
            </div>
            <LabelInputs legend={t('cms.menus.label')} value={s.label} placeholder={base ? t(base.label) : ''} onChange={(v) => { set(i, { label: v }); }} />
            <label>
              {t('cms.menus.to')}
              <input value={s.to ?? ''} placeholder={base?.to ?? '/… · https://…'} onChange={(e) => { set(i, { to: e.target.value || undefined }); }} />
            </label>
            {base && base.links.length > 0 && (
              <div className="cms-builtin-links">
                <p className="muted">{t('cms.menus.builtinLinks')}</p>
                {base.links.map((l) => (
                  <label key={l.to} className="chk">
                    <input
                      type="checkbox"
                      checked={!(s.hide ?? []).includes(l.to)}
                      onChange={(e) => {
                        const hide = new Set(s.hide ?? []);
                        if (e.target.checked) hide.delete(l.to);
                        else hide.add(l.to);
                        set(i, { hide: [...hide] });
                      }}
                    />
                    {'key' in l.label ? t(l.label.key) : l.label.text} <code>{l.to}</code>
                  </label>
                ))}
              </div>
            )}
            <p className="muted">{t('cms.menus.addedLinks')}</p>
            <LinkList links={s.add ?? []} max={20} onChange={(add) => { set(i, { add }); }} />
          </fieldset>
        );
      })}
      {sections.length < 16 && (
        <button type="button" className="btn light sm" onClick={() => { setSections([...sections, { id: `bolme-${Date.now().toString(36)}`, label: { az: '' }, to: '' }]); }}>
          + {t('cms.menus.addSection')}
        </button>
      )}
      {footer(clean())}
    </>
  );
}

function FooterForm({ initial }: { initial: FooterDoc }) {
  const { t } = useI18n();
  const [about, setAbout] = useState<L10n | undefined>(initial.about);
  const [cols, setCols] = useState(initial.columns ?? []);
  const footer = useSave('footer');
  const value: FooterDoc = {};
  if (about?.az) value.about = about;
  if (cols.length) value.columns = cols;
  return (
    <>
      <p className="muted">{t('cms.menus.footerNote')}</p>
      <LabelInputs legend={t('cms.menus.about')} value={about} onChange={setAbout} />
      {cols.map((c, i) => (
        <fieldset key={i} className="cms-menu-section">
          <legend>{c.title.az || `${t('cms.menus.column')} ${i + 1}`}</legend>
          <LabelInputs legend={t('cms.menus.columnTitle')} value={c.title} onChange={(v) => { setCols(cols.map((x, j) => (j === i ? { ...x, title: v ?? { az: '' } } : x))); }} />
          <LinkList links={c.links} max={12} onChange={(links) => { setCols(cols.map((x, j) => (j === i ? { ...x, links } : x))); }} />
          <div className="cms-row-actions">
            <button type="button" className="btn light sm" aria-label={t('cms.menus.up')} onClick={() => { setCols(move(cols, i, -1)); }}>↑</button>
            <button type="button" className="btn light sm" aria-label={t('cms.menus.down')} onClick={() => { setCols(move(cols, i, 1)); }}>↓</button>
            <button type="button" className="btn light sm" onClick={() => { setCols(cols.filter((_, j) => j !== i)); }}>{t('cms.seo.remove')}</button>
          </div>
        </fieldset>
      ))}
      {cols.length < 5 && (
        <button type="button" className="btn light sm" onClick={() => { setCols([...cols, { title: { az: '' }, links: [] }]); }}>
          + {t('cms.menus.addColumn')}
        </button>
      )}
      {footer(value)}
    </>
  );
}

function TopbarForm({ initial }: { initial: TopbarDoc }) {
  const { t } = useI18n();
  const [links, setLinks] = useState(initial.links ?? []);
  const footer = useSave('topbar');
  return (
    <>
      <p className="muted">{t('cms.menus.topbarNote')}</p>
      <LinkList links={links} max={6} onChange={setLinks} />
      {footer(links.length ? { links } : {})}
    </>
  );
}
