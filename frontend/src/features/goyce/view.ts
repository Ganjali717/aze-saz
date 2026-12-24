import { Map as LibreMap, setWorkerUrl, type LayerSpecification } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import 'maplibre-gl/dist/maplibre-gl.css';
import baseUrl from '@assets/map/base.json?url';
import contoursUrl from '@assets/map/contours.json?url';
import reliefUrl from '@assets/map/relief.webp';
import reliefSmallUrl from '@assets/map/relief-small.webp';
import { EAST, NORTH, SOUTH, WEST } from './frame';
import { shade, type Rgb } from './relief';

// MapLibre and the data of the map: this file loads when the map is seen.
setWorkerUrl(workerUrl);

export interface Colours {
  land: Rgb;
  water: Rgb;
  shore: Rgb;
  road: Rgb;
  contour: Rgb;
  dark: Rgb;
  light: Rgb;
  /** High contrast: water and roads only. */
  plain: boolean;
}

export interface View {
  project: (lat: number, lon: number) => { x: number; y: number };
  zoom: (by: number) => void;
  /** Moves the map only as far as needed: to the point, or to the whole. */
  show: (at: { lat: number; lon: number } | null, closer?: boolean) => void;
  recolour: (c: Colours) => void;
  close: () => void;
}

const rgb = (c: Rgb, a = 1) => `rgba(${c.join(',')},${String(a)})`;
const CONTOURS_FROM = 9;
/** The lake with its shores: what the map opens on. */
const HOME: [[number, number], [number, number]] = [[44.86, 40.05], [45.98, 40.69]];

const layers = (c: Colours): LayerSpecification[] => {
  const line = { 'line-join': 'round', 'line-cap': 'round' } as const;
  return [
    { id: 'land', type: 'background', paint: { 'background-color': rgb(c.land) } },
    { id: 'relief', type: 'raster', source: 'relief', layout: { visibility: c.plain ? 'none' : 'visible' }, paint: { 'raster-fade-duration': 0 } },
    {
      id: 'contours', type: 'line', source: 'contours', minzoom: CONTOURS_FROM, layout: { ...line, visibility: c.plain ? 'none' : 'visible' },
      paint: {
        'line-color': rgb(c.contour),
        'line-width': ['case', ['==', ['%', ['get', 'h'], 500], 0], 1, 0.5],
        'line-opacity': ['interpolate', ['linear'], ['zoom'], 9, 0, 10, 0.35],
      },
    },
    { id: 'river', type: 'line', source: 'base', filter: ['==', ['get', 'k'], 'river'], layout: line, paint: { 'line-color': rgb(c.water), 'line-width': ['interpolate', ['linear'], ['zoom'], 8, 0.8, 12, 2.4] } },
    { id: 'water', type: 'fill', source: 'base', filter: ['in', ['get', 'k'], ['literal', ['lake', 'water']]], paint: { 'fill-color': rgb(c.water) } },
    { id: 'shore', type: 'line', source: 'base', filter: ['==', ['get', 'k'], 'lake'], layout: line, paint: { 'line-color': rgb(c.shore), 'line-width': 1.2 } },
    { id: 'road-edge', type: 'line', source: 'base', filter: ['==', ['get', 'k'], 'road'], layout: line, paint: { 'line-color': rgb(c.land), 'line-width': ['interpolate', ['linear'], ['zoom'], 8, ['case', ['==', ['get', 'c'], 1], 2.6, 1.8], 12, ['case', ['==', ['get', 'c'], 1], 6, 4]] } },
    { id: 'road', type: 'line', source: 'base', filter: ['==', ['get', 'k'], 'road'], layout: line, paint: { 'line-color': rgb(c.road), 'line-width': ['interpolate', ['linear'], ['zoom'], 8, ['case', ['==', ['get', 'c'], 1], 1.3, 0.8], 12, ['case', ['==', ['get', 'c'], 1], 3.4, 2]] } },
  ];
};

/** The grey hills, decoded off the main thread. */
async function grey(url: string): Promise<ImageBitmap> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`relief: ${String(res.status)}`);
  return createImageBitmap(await res.blob());
}

function paint(canvas: HTMLCanvasElement, img: ImageBitmap, c: Colours) {
  canvas.width = img.width;
  canvas.height = img.height;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('no 2d canvas');
  g.drawImage(img, 0, 0);
  const px = g.getImageData(0, 0, canvas.width, canvas.height);
  shade(px.data, c.dark, c.light);
  g.putImageData(px, 0, 0);
}

interface Options {
  colours: Colours;
  still: boolean;
  /** Names of the map itself and of its gestures. */
  words: { map: string; wheel: string; wheelMac: string; touch: string };
  focus?: { lat: number; lon: number };
  /** Every time the points have moved on the screen. */
  onMove: () => void;
  onFail: () => void;
}

export async function openMap(box: HTMLElement, o: Options): Promise<View> {
  // A phone gets half the size: a quarter of the points to colour and keep.
  const img = await grey(box.clientWidth < 600 ? reliefSmallUrl : reliefUrl);
  const hills = document.createElement('canvas');
  paint(hills, img, o.colours);
  const map = new LibreMap({
    container: box,
    style: {
      version: 8,
      sources: {
        base: { type: 'geojson', data: baseUrl, tolerance: 0.2 },
      },
      layers: layers(o.colours).filter((l) => l.id !== 'relief' && l.id !== 'contours'),
    },
    bounds: HOME,
    fitBoundsOptions: { padding: 12 },
    maxBounds: [[WEST, SOUTH], [EAST, NORTH]],
    maxZoom: 13,
    attributionControl: false, // our own line under the map
    cooperativeGestures: true, // one finger and a plain wheel scroll the page
    dragRotate: false,
    pitchWithRotate: false,
    touchPitch: false,
    fadeDuration: 0,
    pixelRatio: Math.min(window.devicePixelRatio, 2),
    locale: {
      'Map.Title': o.words.map,
      'CooperativeGesturesHandler.WindowsHelpText': o.words.wheel,
      'CooperativeGesturesHandler.MacHelpText': o.words.wheelMac,
      'CooperativeGesturesHandler.MobileHelpText': o.words.touch,
    },
  });
  map.touchZoomRotate.disableRotation();
  map.keyboard.disableRotation();
  if (o.focus) map.jumpTo({ center: [o.focus.lon, o.focus.lat], zoom: 11 });
  map.on('move', o.onMove);
  map.on('resize', o.onMove);
  map.getCanvas().addEventListener('webglcontextlost', o.onFail);
  const move = (f: { center?: [number, number]; zoom?: number }) => {
    if (o.still) map.jumpTo(f);
    else map.easeTo({ ...f, duration: 500 });
  };
  await new Promise<void>((done, fail) => {
    map.once('load', () => { done(); });
    map.once('error', (e) => { fail(e.error instanceof Error ? e.error : new Error('map')); });
  }).catch((e: unknown) => {
    map.remove();
    throw e;
  });
  map.addSource('relief', { type: 'canvas', canvas: hills, animate: false, coordinates: [[WEST, NORTH], [EAST, NORTH], [EAST, SOUTH], [WEST, SOUTH]] });
  for (const l of layers(o.colours)) if (l.id === 'relief') map.addLayer(l, 'river');
  // The contour lines are the largest file: read once the map is close enough
  // to show them, and after the rest is drawn.
  let now = o.colours;
  const lines = () => {
    if (now.plain || map.getZoom() < CONTOURS_FROM || map.getSource('contours')) return;
    map.addSource('contours', { type: 'geojson', data: contoursUrl, tolerance: 0.3 });
    for (const l of layers(now)) if (l.id === 'contours') map.addLayer(l, 'river');
  };
  map.on('idle', lines);
  return {
    project: (lat, lon) => map.project([lon, lat]),
    zoom: (by) => { move({ zoom: map.getZoom() + by }); },
    show: (at, closer = false) => {
      if (!at) {
        map.fitBounds(HOME, { padding: 12, duration: o.still ? 0 : 500 });
        return;
      }
      const p = map.project([at.lon, at.lat]);
      const { clientWidth: w, clientHeight: h } = box;
      const seen = p.x > w * 0.12 && p.x < w * 0.88 && p.y > h * 0.12 && p.y < h * 0.88;
      if (!seen || closer) move({ center: [at.lon, at.lat], zoom: Math.max(map.getZoom(), closer ? 10.5 : 0) });
    },
    recolour: (c) => {
      now = c;
      paint(hills, img, c);
      for (const l of layers(c)) {
        if (!map.getLayer(l.id)) continue;
        for (const [k, v] of Object.entries(l.paint ?? {})) map.setPaintProperty(l.id, k as never, v as never);
        map.setLayoutProperty(l.id, 'visibility', l.layout?.visibility ?? 'visible');
      }
      // A canvas that does not animate is read again only when played.
      const s = map.getSource('relief') as unknown as { play: () => void; pause: () => void };
      s.play();
      map.once('render', () => { s.pause(); });
    },
    close: () => {
      map.remove();
      img.close();
    },
  };
}
