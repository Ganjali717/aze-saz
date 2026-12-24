import { useMemo, useState } from 'react';
import { useMeta } from '../../../api/meta';
import { useI18n } from '../../../i18n/context';
import type { FooterDoc, MenuDoc, MenuSectionDoc, NavLinkDoc, TopbarDoc } from '../../nav/applyMenu';
import { buildNav, type NavSection } from '../../nav/navModel';
import type { Principal } from '../api';
import { QueryError } from '../QueryError';
import { links } from './blockModel';
import { Buttons } from './BlockForm';
import { L10nInput, LangSwitch, type FormLang } from './L10nInput';
import { SiteHead } from './SiteHead';
import { Sortable } from './Sortable';
import { useSiteDoc } from './useSiteDoc';
import { Icon } from '../../../components/ui/Icon';
import { ArrowLeft } from '../../../components/ui/icons';

export type MenuKey = 'menu' | 'footer' | 'topbar';

/** «Sayt quruluşu» (mockup A10): the main menu, the footer and the top bar.
 * What is not mentioned keeps its built-in place, so an empty document
 * changes nothing. */
export function MenusScreen({ user, what }: { user: Principal; what: MenuKey }) {
  const { t } = useI18n();
  if (user.role !== 'super_admin') return <p className="note">{t('cms.noAccess')}</p>;
  if (what === 'menu') return <MainMenu />;
  return what === 'footer' ? <Footer /> : <Topbar />;
}

const label = (l: { az: string; en?: string; ru?: string } | undefined) => links([{ label: l ?? { az: '' }, to: '/' }])[0]?.label;

const cleanMenu = (d: MenuDoc): MenuDoc => ({
  sections: (d.sections ?? []).map((s) => {
    const name = label(s.label);
    const add = links(s.add);
    return { id: s.id, ...(s.hidden ? { hidden: true } : {}), ...(name ? { label: name } : {}), ...(s.to?.trim() ? { to: s.to.trim() } : {}), ...(s.hide?.length ? { hide: s.hide } : {}), ...(add.length ? { add } : {}) };
  }),
});

// Every built-in section is in the list, the document's order first.
const complete = (d: MenuDoc, nav: NavSection[]): MenuSectionDoc[] => {
  const listed = d.sections ?? [];
  return [...listed, ...nav.filter((s) => !listed.some((x) => x.id === s.id)).map((s) => ({ id: s.id }))];
};

function MainMenu() {
  const { t, lang } = useI18n();
  const meta = useMeta();
  const nav = useMemo(() => buildNav(meta.data, lang), [meta.data, lang]);
  const s = useSiteDoc<MenuDoc>('menu', EMPTY, cleanMenu);
  const [picked, setPicked] = useState('ashiqs');
  const [form, setForm] = useState<FormLang>('az');
  if (s.loadError) return <QueryError error={s.loadError} />;
  if (!s.ready) return <p role="status">{t('page.loading')}</p>;
  const sections = complete(s.value, nav);
  const was = complete(s.live, nav);
  const set = (list: MenuSectionDoc[]) => { s.edit(() => ({ sections: list })); };
  const put = (x: MenuSectionDoc) => { set(sections.map((y) => (y.id === x.id ? x : y))); };
  const base = (x: MenuSectionDoc) => nav.find((b) => b.id === x.id);
  const name = (x: MenuSectionDoc) => { const b = base(x); return x.label?.az || (b ? t(b.label) : t('cms.menus.newSection')); };
  const cur = sections.find((x) => x.id === picked) ?? sections[0];
  const curBase = cur && base(cur);
  const count = sections.filter((x, i) => JSON.stringify(x) !== JSON.stringify(was[i])).length + Math.max(0, was.length - sections.length);
  return (
    <>
      <SiteHead state={s} title={t('cms.menus.menu')} count={Math.max(1, count)} />
      <div className="cms-site-grid">
        <div>
          <Sortable items={sections} idOf={(x) => x.id} nameOf={name} label={t('cms.menus.menu')} onChange={set}>
            {(x) => (
              <div className={`cms-block${x === cur ? ' on' : ''}${x.hidden ? ' off' : ''}`}>
                <button type="button" className="cms-block-name" aria-pressed={x === cur} onClick={() => { setPicked(x.id); }}>
                  <b>{name(x)}</b>
                  <small>{x.to ?? base(x)?.to}</small>
                </button>
                <label className="chk">
                  <input type="checkbox" checked={!x.hidden} onChange={(e) => { put({ ...x, hidden: !e.target.checked }); }} />
                  {t('cms.block.visible')}
                </label>
              </div>
            )}
          </Sortable>
          {sections.length < 16 && (
            <button
              type="button"
              className="cms-add-row"
              onClick={() => {
                const id = `bolme-${Date.now().toString(36)}`;
                set([...sections, { id, label: { az: '' }, to: '' }]);
                setPicked(id);
              }}
            >
              + {t('cms.menus.addSection')}
            </button>
          )}
        </div>
        {cur && (
          <section className="cms-side-card form" key={cur.id} aria-labelledby="menyu-forma">
            <div className="cms-side-head">
              <h2 id="menyu-forma">{t('cms.menus.picked')}: {name(cur)}</h2>
              <LangSwitch lang={form} onLang={setForm} />
            </div>
            <L10nInput label={t('cms.menus.label')} lang={form} max={60} value={cur.label} placeholder={curBase ? t(curBase.label) : undefined} onChange={(v) => { put({ ...cur, label: v }); }} />
            <label>
              {t('cms.menus.to')}
              <input value={cur.to ?? ''} maxLength={300} placeholder={curBase?.to ?? '/… · https://…'} onChange={(e) => { put({ ...cur, to: e.target.value || undefined }); }} />
            </label>
            {curBase && curBase.links.length > 0 && (
              <fieldset className="cms-buttons">
                <legend>{t('cms.menus.sub')}</legend>
                {curBase.links.map((l) => (
                  <label key={l.to} className="chk">
                    <input
                      type="checkbox"
                      checked={!(cur.hide ?? []).includes(l.to)}
                      onChange={(e) => { put({ ...cur, hide: e.target.checked ? (cur.hide ?? []).filter((x) => x !== l.to) : [...(cur.hide ?? []), l.to] }); }}
                    />
                    {'key' in l.label ? t(l.label.key) : l.label.text} <code>{l.to}</code>
                  </label>
                ))}
              </fieldset>
            )}
            <Buttons label={t('cms.menus.addedLinks')} lang={form} max={20} value={cur.add ?? []} onChange={(add) => { put({ ...cur, add }); }} />
            {!curBase && (
              <button type="button" className="cms-btn plain" onClick={() => { set(sections.filter((x) => x.id !== cur.id)); }}>{t('cms.menus.dropSection')}</button>
            )}
          </section>
        )}
      </div>
    </>
  );
}
const EMPTY = {};

const cleanFooter = (d: FooterDoc): FooterDoc => {
  const about = label(d.about);
  const columns = (d.columns ?? []).flatMap((c) => { const title = label(c.title); return title ? [{ title, links: links(c.links) }] : []; });
  return { ...(about ? { about } : {}), ...(columns.length ? { columns } : {}) };
};

function Footer() {
  const { t } = useI18n();
  const s = useSiteDoc<FooterDoc>('footer', EMPTY, cleanFooter);
  const [form, setForm] = useState<FormLang>('az');
  if (s.loadError) return <QueryError error={s.loadError} />;
  if (!s.ready) return <p role="status">{t('page.loading')}</p>;
  const columns = s.value.columns ?? [];
  const set = (c: typeof columns) => { s.edit((v) => ({ ...v, columns: c })); };
  return (
    <>
      <SiteHead state={s} title={t('cms.menus.footer')} note={t('cms.menus.footerNote')} count={1} />
      <section className="cms-side-card form">
        <div className="cms-side-head">
          <h2>{t('cms.menus.about')}</h2>
          <LangSwitch lang={form} onLang={setForm} />
        </div>
        <L10nInput label={t('cms.menus.about')} lang={form} max={400} long value={s.value.about} placeholder={t('footer.about')} onChange={(about) => { s.edit((v) => ({ ...v, about })); }} />
      </section>
      <div className="cms-columns">
        {columns.map((c, i) => (
          <section key={i} className="cms-side-card form" aria-label={c.title.az || `${t('cms.menus.column')} ${String(i + 1)}`}>
            <L10nInput label={`${t('cms.menus.columnTitle')} ${String(i + 1)}`} lang={form} max={60} value={c.title} onChange={(v) => { set(columns.map((x, j) => (j === i ? { ...x, title: v ?? { az: '' } } : x))); }} />
            <Buttons label={t('cms.menus.colLinks')} lang={form} max={12} value={c.links} onChange={(l: NavLinkDoc[]) => { set(columns.map((x, j) => (j === i ? { ...x, links: l } : x))); }} />
            <div>
              {i > 0 && <button type="button" className="cms-btn" onClick={() => { set(columns.flatMap((x, j) => (j === i - 1 ? [c, x] : j === i ? [] : [x]))); }}><Icon of={ArrowLeft} size={16} side="before" />{t('cms.menus.left')}</button>}{' '}
              <button type="button" className="cms-btn plain" onClick={() => { set(columns.filter((_, j) => j !== i)); }}>{t('cms.remove')}</button>
            </div>
          </section>
        ))}
      </div>
      {columns.length < 5 && <button type="button" className="cms-add-row" onClick={() => { set([...columns, { title: { az: '' }, links: [] }]); }}>+ {t('cms.menus.addColumn')}</button>}
    </>
  );
}

const cleanTopbar = (d: TopbarDoc): TopbarDoc => { const l = links(d.links); return l.length ? { links: l } : {}; };

function Topbar() {
  const { t } = useI18n();
  const s = useSiteDoc<TopbarDoc>('topbar', EMPTY, cleanTopbar);
  const [form, setForm] = useState<FormLang>('az');
  if (s.loadError) return <QueryError error={s.loadError} />;
  if (!s.ready) return <p role="status">{t('page.loading')}</p>;
  return (
    <>
      <SiteHead state={s} title={t('cms.menus.topbar')} note={t('cms.menus.topbarNote')} count={1} />
      <section className="cms-side-card form">
        <div className="cms-side-head">
          <h2>{t('cms.menus.colLinks')}</h2>
          <LangSwitch lang={form} onLang={setForm} />
        </div>
        <Buttons label={t('cms.menus.topbar')} lang={form} max={6} value={s.value.links ?? []} onChange={(l) => { s.edit(() => ({ links: l })); }} />
      </section>
    </>
  );
}
