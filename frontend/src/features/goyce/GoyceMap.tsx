import { useQuery } from '@tanstack/react-query';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { queries } from '../../api/queries';
import type { Place } from '../../api/types';
import { paths } from '../../app/paths';
import { useI18n } from '../../i18n/context';
import { useVision } from '../vision/vision';
import { mapColours } from './colours';
import { arrange, type Box, type Label } from './labels';
import { isPlaced, names, type Placed } from './onMap';
import type { View } from './view';
import './map.css';
import { Icon } from '../../components/ui/Icon';
import { ArrowRight, Maximize } from '../../components/ui/icons';

const LAKE = { lat: 40.31, lon: 45.4 };
const LAKE_ID = '~lake';
const OSM = 'https://www.openstreetmap.org/copyright';

interface Props {
  /** Chosen from outside: by the list or the search. */
  found?: string;
  onChoose?: (slug: string) => void;
  /** Ashiqs of each place under a filter: places without any are left out. */
  only?: Map<string, number>;
  /** The page of one village: the map opens on it, without the card. */
  focus?: string;
  /** The villages are listed beside the map. */
  listed?: boolean;
}

/** «Göyçə xəritəsi»: the land from OpenStreetMap and SRTM (view.ts, loaded
 * when the map is seen), the villages from the portal. The names are buttons
 * over the picture, so the keyboard and a screen reader have them too. */
export function GoyceMap({ found, onChoose, only, focus, listed = false }: Props) {
  const { t, tn } = useI18n();
  const vision = useVision();
  const places = useQuery(queries.places());
  const perPlace = useQuery(queries.ashiqsPerPlace());
  const counts = only ?? perPlace.data;
  const [chosen, setChosen] = useState<string | null>(null);
  const [state, setState] = useState<'wait' | 'open' | 'off'>('wait');
  const frame = useRef<HTMLDivElement>(null);
  const ground = useRef<HTMLDivElement>(null);
  const view = useRef<View | null>(null);

  const all = places.data?.items;
  const dots = useMemo(() => {
    const n = (p: Place) => counts?.get(p.slug) ?? 0;
    return (all ?? [])
      .filter(isPlaced)
      .filter((p) => !only || n(p) > 0 || p.slug === focus)
      .sort((a, b) => n(b) - n(a) || a.name.localeCompare(b.name, 'az'));
  }, [all, counts, only, focus]);
  // A rayon is named in the middle of its villages that are on the map.
  const regions = useMemo(
    () =>
      (all ?? []).flatMap((r) => {
        const own = r.level === 'rayon' ? dots.filter((p) => p.parentId === r.id) : [];
        const mean = (f: (p: Placed) => number) => own.reduce((s, p) => s + f(p), 0) / own.length;
        return own.length > 1 ? [{ id: `~${r.slug}`, name: names(r).main, lat: mean((p) => p.lat), lon: mean((p) => p.lon) }] : [];
      }),
    [all, dots],
  );
  const now = dots.find((p) => p.slug === (found ?? chosen ?? focus)) ?? dots[0];

  const place = useCallback(() => {
    const v = view.current;
    const f = frame.current;
    if (!v || !f) return;
    const box = f.getBoundingClientRect();
    const items = new Map([...f.querySelectorAll<HTMLLIElement>('li[data-id]')].map((li) => [li.dataset.id ?? '', li]));
    const label = (id: string, at: { lat: number; lon: number }, area = false): Label[] => {
      const el = items.get(id);
      const text = el?.querySelector<HTMLElement>('[data-name]');
      if (!el || !text) return [];
      const p = v.project(at.lat, at.lon);
      el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
      return [{ id, x: p.x, y: p.y, w: text.offsetWidth, h: text.offsetHeight, area }];
    };
    // What floats over the map keeps its place: no name goes under it.
    const taken: Box[] = [...(f.parentElement ?? f).querySelectorAll('[data-over]')].map((e) => {
      const r = e.getBoundingClientRect();
      return { x: r.x - box.x, y: r.y - box.y, w: r.width, h: r.height };
    });
    const key = now?.slug;
    const labels = [
      ...dots.filter((p) => p.slug === key).flatMap((p) => label(p.slug, p)),
      ...label(LAKE_ID, LAKE, true),
      ...dots.filter((p) => p.slug !== key && (counts?.get(p.slug) ?? 0) > 0).flatMap((p) => label(p.slug, p)),
      ...regions.flatMap((r) => label(r.id, r, true)),
      ...dots.filter((p) => p.slug !== key && !(counts?.get(p.slug) ?? 0)).flatMap((p) => label(p.slug, p)),
    ];
    const sides = arrange(labels, { w: f.clientWidth, h: f.clientHeight }, taken);
    for (const [id, el] of items) {
      const side = sides.get(id);
      el.dataset.side = side ?? '';
      el.style.visibility = side ? 'visible' : 'hidden';
    }
  }, [dots, regions, counts, now?.slug]);
  const latest = useRef(place);
  useEffect(() => {
    latest.current = place;
    place();
  });

  const ready = dots.length > 0;
  useEffect(() => {
    const el = frame.current;
    const g = ground.current;
    if (!el || !g || !ready) return;
    let gone = false;
    const start = () => {
      if (gone) return;
      const at = dots.find((p) => p.slug === focus);
      const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('v-still');
      const fail = () => { if (!gone) { view.current = null; setState('off'); } };
      import('./view')
        .then((m) =>
          gone
            ? null
            : m.openMap(g, {
                colours: mapColours(el),
                still,
                words: { map: t('map.name'), wheel: t('map.wheel'), wheelMac: t('map.wheelMac'), touch: t('map.touch') },
                focus: at && { lat: at.lat, lon: at.lon },
                onMove: () => { latest.current(); },
                onFail: fail,
              }),
        )
        .then((v) => {
          if (!v) return;
          if (gone) { v.close(); return; }
          view.current = v;
          setState('open');
          if ('fonts' in document) void document.fonts.ready.then(() => { latest.current(); });
        })
        .catch(fail);
    };
    if (!('IntersectionObserver' in window)) { start(); return () => { gone = true; view.current?.close(); view.current = null; }; }
    const seen = new IntersectionObserver((e) => {
      if (e.some((x) => x.isIntersecting)) {
        seen.disconnect();
        // The page itself first.
        if ('requestIdleCallback' in window) window.requestIdleCallback(start, { timeout: 2000 });
        else start();
      }
    }, { rootMargin: '200px' });
    seen.observe(el);
    return () => {
      gone = true;
      seen.disconnect();
      view.current?.close();
      view.current = null;
    };
    // The map is opened once; what changes later is drawn by place().
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, t]);

  useEffect(() => {
    if (view.current && frame.current) view.current.recolour(mapColours(frame.current));
  }, [vision]);

  // Chosen in the list: the map goes there.
  const target = dots.find((p) => p.slug === found);
  useEffect(() => {
    if (target) view.current?.show(target);
  }, [target]);

  if (places.isPending) return <div className="goyce-map skeleton" aria-busy="true" />;
  if (!ready && !only) return null;
  const choose = (p: Placed) => {
    setChosen(p.slug);
    onChoose?.(p.slug);
  };
  const count = (p: Place) => tn(counts?.get(p.slug) ?? 0, 'goyce.ashiqWord');

  if (state === 'off') {
    return (
      <div className="goyce-map-off">
        <p role="status">{t(listed ? 'map.offList' : 'map.off')}</p>
        {!listed && (
          <ul>
            {dots.map((p) => (
              <li key={p.id}>
                <Link to={paths.place(p.slug)}>{names(p).main}</Link> · {count(p)}
              </li>
            ))}
          </ul>
        )}
      </div>
    );
  }
  return (
    <div className="goyce-map-box">
      <div ref={frame} className="goyce-map" data-state={state} aria-busy={state === 'wait'}>
        <div ref={ground} className="ground" />
        {state === 'wait' && <p className="goyce-map-wait">{t('page.loading')}</p>}
        <ul aria-label={t('map.label')}>
          {dots.map((p) => {
            const n = names(p);
            return (
              <li key={p.id} data-id={p.slug} data-many={(counts?.get(p.slug) ?? 0) > 0 || undefined}>
                <button type="button" aria-pressed={p === now} onClick={() => { choose(p); }} onFocus={() => { choose(p); }} onPointerEnter={(e) => { if (e.pointerType === 'mouse') choose(p); }}>
                  <span data-name>
                    {n.main}
                    {n.today && <small>{n.today}</small>}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
        <ul aria-hidden="true" className="areas">
          <li data-id={LAKE_ID} className="lake"><span data-name>{t('map.lake')}</span></li>
          {regions.map((r) => <li key={r.id} data-id={r.id}><span data-name>{r.name}</span></li>)}
        </ul>
        {state === 'open' && (
          <div className="goyce-map-zoom" data-over>
            <button type="button" aria-label={t('map.in')} onClick={() => view.current?.zoom(1)}>+</button>
            <button type="button" aria-label={t('map.out')} onClick={() => view.current?.zoom(-1)}>−</button>
            <button type="button" aria-label={t('map.whole')} onClick={() => view.current?.show(null)}>
              <Icon of={Maximize} />
            </button>
          </div>
        )}
        <small className="goyce-map-by" data-over>
          <a href={OSM} target="_blank" rel="noopener">© OpenStreetMap contributors</a> · {t('map.relief')}
        </small>
      </div>
      {now && !focus && (
        <p className="goyce-map-card" data-over role="status">
          <b>{names(now).main}</b>
          <span>{[names(now).today && t('map.today').replace('{name}', names(now).today ?? ''), count(now)].filter(Boolean).join(' · ')}</span>
          <Link to={paths.place(now.slug)}>{t('map.page')}<Icon of={ArrowRight} size={16} side="after" /></Link>
        </p>
      )}
    </div>
  );
}
