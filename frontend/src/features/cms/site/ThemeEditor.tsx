import { QueryClient, useQuery } from '@tanstack/react-query';
import { useDeferredValue, useMemo, useState } from 'react';
import { useRoutes } from 'react-router-dom';
import { routes } from '../../../app/routes';
import { useI18n } from '../../../i18n/context';
import type { Principal } from '../api';
import { PreviewFrame } from '../PreviewFrame';
import { QueryError } from '../QueryError';
import { useToast } from '../toastContext';
import { SiteHead } from './SiteHead';
import { PRESETS, STANDARD, badPairs, contrast, full, themeVars, type Theme, type ThemeRules } from './themeModel';
import { rulesQuery } from './useLiveTheme';
import { useSiteDoc } from './useSiteDoc';
import { Icon } from '../../../components/ui/Icon';
import { Check, TriangleAlert } from '../../../components/ui/icons';

const MAIN = ['night', 'teal', 'gold', 'pom', 'paper', 'ink'];
const REST = ['link', 'card', 'parch', 'parch2', 'line', 'ink2', 'muted', 'teal2', 'pom2', 'gold2', 'ok', 'on'];
const HEX = /^#[0-9a-f]{6}$/;
const pages = routes[1]?.children ?? [];
const Site = () => useRoutes(pages);

/** «Görünüş və rənglər» (mockup A21). */
export function ThemeEditor({ user }: { user: Principal }) {
  const { t } = useI18n();
  const rules = useQuery({ ...rulesQuery, enabled: user.role === 'super_admin' });
  if (user.role !== 'super_admin') return <p className="note">{t('cms.noAccess')}</p>;
  if (rules.isError) return <QueryError error={rules.error} />;
  if (!rules.data) return <p role="status">{t('page.loading')}</p>;
  return <Editor rules={rules.data} />;
}

const clean = (v: Theme) => ({ preset: v.preset, colors: Object.fromEntries(Object.entries(v.colors).filter(([, x]) => HEX.test(x)).sort(([a], [b]) => a.localeCompare(b))), fonts: { heading: v.fonts.heading, body: v.fonts.body }, size: v.size, radius: v.radius });

function Editor({ rules }: { rules: ThemeRules }) {
  const { t, lang } = useI18n();
  const toast = useToast();
  const s = useSiteDoc<Theme>('theme', STANDARD, clean);
  const [preview, setPreview] = useState(true);
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: Infinity } } }));
  const shown = useDeferredValue(s.value);
  const vars = useMemo(() => themeVars(clean(shown), rules), [shown, rules]);
  const view = useMemo(() => <Site />, []);
  if (s.loadError) return <QueryError error={s.loadError} />;
  if (!s.ready) return <p role="status">{t('page.loading')}</p>;
  const theme = clean(s.value);
  const colors = full(theme, rules);
  const bad = badPairs(theme, rules);
  const name = (k: string) => t(`cms.theme.c.${k}` as 'cms.theme.c.night');
  const setColor = (k: string, v: string) => {
    s.edit((x) => {
      const next = { ...x.colors, [k]: v };
      // One pomegranate for buttons and links until somebody parts them.
      if (k === 'pom' && HEX.test(v) && colors.link === colors.pom) next.link = v;
      return { ...x, preset: '', colors: next };
    });
  };
  const count = [...new Set([...Object.keys(theme.colors), ...Object.keys(clean(s.live).colors)])].filter((k) => theme.colors[k] !== clean(s.live).colors[k]).length + (['size', 'radius'] as const).filter((k) => theme[k] !== s.live[k]).length + (['heading', 'body'] as const).filter((k) => theme.fonts[k] !== s.live.fonts[k]).length;
  const row = (k: string) => {
    const typed = s.value.colors[k] ?? rules.colors[k] ?? '';
    return (
      <li key={k}>
        <input type="color" value={colors[k]} aria-label={`${name(k)}: ${t('cms.theme.pick')}`} onChange={(e) => { setColor(k, e.target.value); }} />
        <span>
          <b>{name(k)}</b>
          <small>{t(`cms.theme.d.${k}` as 'cms.theme.d.night')}</small>
        </span>
        <input value={typed} maxLength={7} spellCheck={false} aria-label={`${name(k)}: ${t('cms.theme.code')}`} aria-invalid={!HEX.test(typed)} onChange={(e) => { setColor(k, e.target.value.trim().toLowerCase()); }} />
      </li>
    );
  };
  return (
    <>
      <SiteHead
        state={s}
        title={t('cms.theme.title')}
        note={t('cms.theme.note')}
        count={Math.max(1, count)}
        preview={preview}
        onPreview={() => { setPreview(!preview); }}
        blocked={() => { if (bad.length === 0) return false; toast({ text: t('cms.theme.refused'), error: true }); return true; }}
      />
      <div className="cms-site-grid theme">
        <div>
          <section className="cms-side-card">
            <h2>{t('cms.theme.presets')} <small>{t('cms.theme.presetsNote')}</small></h2>
            <div className="cms-presets" role="group" aria-label={t('cms.theme.presets')}>
              {PRESETS.map((p) => (
                <button key={p.id} type="button" aria-pressed={theme.preset === p.id} onClick={() => { s.edit((x) => ({ ...x, preset: p.id, colors: { ...p.colors } })); }}>
                  <span aria-hidden="true">
                    {['night', 'teal', 'gold', 'pom', 'paper'].map((k) => <i key={k} style={{ backgroundColor: p.colors[k] ?? rules.colors[k] }} />)}
                  </span>
                  <b>{t(`cms.theme.p.${p.id}` as 'cms.theme.p.goyce')}</b>
                </button>
              ))}
            </div>
          </section>
          <section className="cms-side-card">
            <h2>{t('cms.theme.colors')} <small>{t('cms.theme.colorsNote')}</small></h2>
            <ul className="cms-colors">{MAIN.map(row)}</ul>
            <details>
              <summary>{t('cms.theme.more')}</summary>
              <ul className="cms-colors">{REST.map(row)}</ul>
            </details>
            <div className="cms-contrast" role="status">
              {bad.length === 0 ? (
                <span className="cms-tag ok">{t('cms.theme.allAA')}<Icon of={Check} size={16} side="after" /></span>
              ) : (
                <>
                  <b>{t('cms.theme.bad')}</b>
                  {bad.map((p) => (
                    <span key={`${p.text}-${p.on}`} className="cms-tag bad">
                      <Icon of={TriangleAlert} size={16} side="before" />«{name(p.text)}» / «{name(p.on)}» {(Math.floor(p.ratio * 10) / 10).toFixed(1).replace('.', ',')}:1
                    </span>
                  ))}
                </>
              )}
              <span className="cms-tag">{t('cms.theme.links')} {(Math.floor(contrast(colors.link ?? '#000000', colors.paper ?? '#ffffff') * 10) / 10).toFixed(1).replace('.', ',')}:1</span>
            </div>
          </section>
          <section className="cms-side-card form cms-shape">
            <h2>{t('cms.theme.shape')}</h2>
            {(['heading', 'body'] as const).map((k) => (
              <label key={k}>
                {t(`cms.theme.font.${k}`)}
                <select value={theme.fonts[k]} onChange={(e) => { s.edit((x) => ({ ...x, fonts: { ...x.fonts, [k]: e.target.value } })); }}>
                  {Object.keys(rules.fonts).sort().map((f) => <option key={f} value={f}>{t(`cms.theme.f.${f}` as 'cms.theme.f.inter')}</option>)}
                </select>
              </label>
            ))}
            <label>
              {t('cms.theme.size')}
              <select value={theme.size} onChange={(e) => { s.edit((x) => ({ ...x, size: Number(e.target.value) })); }}>
                {[14, 15, 16, 17, 18, 19, 20].map((n) => <option key={n} value={n}>{n} px</option>)}
              </select>
            </label>
            <label>
              {t('cms.theme.radius')}
              <select value={theme.radius} onChange={(e) => { s.edit((x) => ({ ...x, radius: Number(e.target.value) })); }}>
                {[...new Set([0, 6, 14, 20, 28, theme.radius])].sort((a, b) => a - b).map((n) => <option key={n} value={n}>{t(n === 0 ? 'cms.theme.r.sharp' : n < 14 ? 'cms.theme.r.small' : n < 20 ? 'cms.theme.r.soft' : 'cms.theme.r.round')} ({n} px)</option>)}
              </select>
            </label>
          </section>
        </div>
        {preview && (
          <aside className="cms-preview" aria-label={t('cms.preview.title')}>
            <PreviewFrame client={client} at="/" lang={lang} vars={vars} start="desktop">
              {view}
            </PreviewFrame>
            <p className="muted">{t('cms.theme.previewNote')}</p>
          </aside>
        )}
      </div>
    </>
  );
}
