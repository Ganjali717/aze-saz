import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useSite } from '../../../api/site';
import { paths } from '../../../app/paths';
import { useI18n } from '../../../i18n/context';
import type { PageDoc } from '../../blocks/types';
import { cms, type Principal } from '../api';
import { errorText } from '../errors';
import { when } from '../hello';
import { SITE_PAGES, TEMPLATES, cleanPage, newBlock, slugOf, type Template } from './blockModel';
import { siteKeys, sitePath, type SiteDoc } from './useSiteDoc';

/** «Səhifələr»: every page of the site and the owner's own ones. */
export function PagesScreen({ user }: { user: Principal }) {
  const { t } = useI18n();
  const site = useSite();
  const docs = useQuery({ queryKey: siteKeys.all, queryFn: () => cms<{ items: SiteDoc[] }>('GET', '/cms/site'), enabled: user.role === 'super_admin' });
  const [making, setMaking] = useState(false);
  if (user.role !== 'super_admin') return <p className="note">{t('cms.noAccess')}</p>;
  if (docs.isError) return <p className="note pom" role="alert">{errorText(docs.error, t)}</p>;
  const by = new Map((docs.data?.items ?? []).map((d) => [d.key, d]));
  const own = [...by.values()].filter((d) => d.key.startsWith('page:s/'));
  const row = (key: string, name: string, at: string) => {
    const d = by.get(`page:${key}`);
    return (
      <li key={key}>
        <Link to={`${paths.cms()}/sehifeler/${key}`}>
          <b>{name}</b>
          <small>{at}</small>
        </Link>
        <span className="cms-page-state">
          {d?.hasDraft && <span className="cms-tag gold">{t('cms.site.hasDraft')}</span>}
          {d?.published ? <span className="cms-tag ok">{t('cms.site.version')} {d.published} · {when(d.updatedAt)}</span> : !d?.hasDraft && <span className="cms-tag">{t('cms.site.builtin')}</span>}
        </span>
      </li>
    );
  };
  return (
    <>
      <div className="cms-pages-head">
        <p className="muted">{t('cms.site.pagesNote')}</p>
        <button type="button" className="cms-btn primary" aria-expanded={making} onClick={() => { setMaking(!making); }}>
          + {t('cms.site.newPage')}
        </button>
      </div>
      {making && <NewPageForm taken={own.map((d) => d.key.slice(7))} />}
      {own.length > 0 && (
        <section>
          <h2>{t('cms.site.ownPages')}</h2>
          <ul className="cms-pages">{own.map((d) => row(d.key.slice(5), site?.pages?.[d.key.slice(5)]?.az ?? d.key.slice(7), `/sehife/${d.key.slice(7)}`))}</ul>
        </section>
      )}
      <section>
        <h2>{t('cms.site.sitePages')}</h2>
        <ul className="cms-pages">{SITE_PAGES.map((p) => row(p.key, t(p.label), p.to))}</ul>
      </section>
    </>
  );
}

function NewPageForm({ taken }: { taken: string[] }) {
  const { t } = useI18n();
  const go = useNavigate();
  const [title, setTitle] = useState('');
  const [slug, setSlug] = useState<string | null>(null);
  const [template, setTemplate] = useState<Template>('article');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const address = slug ?? slugOf(title);
  const create = async () => {
    if (!title.trim() || !address) return;
    if (taken.includes(address)) {
      setError(t('cms.site.taken'));
      return;
    }
    setBusy(true);
    const page: PageDoc = { title: { az: title.trim() }, blocks: TEMPLATES[template].map((x) => (x === 'hero' ? { ...newBlock(x), heading: { az: title.trim() } } : newBlock(x))) };
    try {
      await cms('PUT', sitePath(`page:s/${address}`), { value: cleanPage(page), rev: 0 });
      await go(`${paths.cms()}/sehifeler/s/${address}`);
    } catch (e) {
      setError(errorText(e, t));
      setBusy(false);
    }
  };
  return (
    <form className="cms-side-card form cms-new-page" onSubmit={(e) => { e.preventDefault(); void create(); }}>
      <h2>{t('cms.site.newPage')}</h2>
      <label>
        {t('cms.site.pageTitle')}
        <input autoFocus required maxLength={120} value={title} onChange={(e) => { setTitle(e.target.value); setError(''); }} />
      </label>
      <label>
        {t('cms.site.address')} · /sehife/…
        <input required maxLength={60} pattern="[a-z0-9]+(-[a-z0-9]+)*" title={t('cms.site.addressHelp')} value={address} onChange={(e) => { setSlug(e.target.value); setError(''); }} />
      </label>
      <fieldset className="cms-templates">
        <legend>{t('cms.site.template')}</legend>
        {(Object.keys(TEMPLATES) as Template[]).map((x) => (
          <label key={x} className={template === x ? 'on' : undefined}>
            <input type="radio" name="template" checked={template === x} onChange={() => { setTemplate(x); }} />
            <b>{t(`cms.site.t.${x}`)}</b>
            <small>{TEMPLATES[x].map((b) => t(`cms.block.${b}`)).join(' · ') || t('cms.site.t.none')}</small>
          </label>
        ))}
      </fieldset>
      {error && <p className="err" role="alert">{error}</p>}
      <button className="cms-btn primary" disabled={busy}>{t('cms.create')}</button>
    </form>
  );
}
